import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  adaptiveModelRecommendation,
  resolveConfiguredMatrixAssignment,
  resolveEffectiveModelAssignment,
  modelRoutingPresentationState,
  runtimeStatusPresentation,
} = require("../src/agentManager.js");
const {
  createModelInventorySnapshot,
  readFreshModelInventorySnapshot,
  isLiveModelInventory,
} = require("../src/modelInventorySnapshot.js");

const capabilities = [
  { vendor: "provider", id: "alpha", domain: "Code", difficulty: "standard" },
  { vendor: "provider", id: "beta", domain: "Code", difficulty: "standard" },
];

const liveModels = [
  {
    vendor: "provider",
    id: "alpha",
    name: "Alpha",
    inputCost: 4,
    outputCost: 8,
  },
  {
    vendor: "provider",
    id: "beta",
    name: "Beta",
    inputCost: 2,
    outputCost: 3,
  },
];

function benchmark(model, score) {
  return {
    vendor: model.vendor,
    id: model.id,
    domain: "Code",
    difficulty: "standard",
    benchmark: "Exact benchmark",
    version: "1",
    metric: "score",
    scale: "points",
    direction: "higher",
    score,
    evidence: "Comparable exact evidence.",
    sources: [
      { title: "Official", url: "https://example.test/official", type: "official" },
      {
        title: "Independent",
        url: "https://example.test/independent",
        type: "independent",
      },
    ],
  };
}

test("automatic routing ranks comparable lower live cost first", () => {
  const result = adaptiveModelRecommendation({
    eligibleModels: liveModels,
    capabilities,
    domain: "Code",
    difficulty: "standard",
    costRankingAllowed: true,
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(result.rankBasis, "cost");
  assert.equal(result.recommended.id, "beta");
});

test("comparable Aro Learning benchmark evidence overrides cost order", () => {
  const result = adaptiveModelRecommendation({
    eligibleModels: liveModels,
    capabilities,
    capabilityRankings: [benchmark(liveModels[0], 95), benchmark(liveModels[1], 70)],
    domain: "Code",
    difficulty: "standard",
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "benchmark");
  assert.equal(result.candidates[0].capabilityBenchmarkRank, 1);
});

test("explicit configured candidate order is preserved", () => {
  const policy = {
    mode: "auto",
    domains: {
      Code: {
        standard: [
          { vendor: "provider", id: "alpha" },
          { vendor: "provider", id: "beta" },
        ],
      },
    },
  };
  const result = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code", difficulty: "standard" },
    capabilities,
    eligibleModels: liveModels,
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "manual");
  assert.equal(result.recommended?.id, undefined);
  assert.equal(result.id, "alpha");
});

test("unknown, incomparable, and tradeoff prices retain stable order", () => {
  const unknown = adaptiveModelRecommendation({
    eligibleModels: [
      { vendor: "provider", id: "beta", name: "Beta" },
      { vendor: "provider", id: "alpha", name: "Alpha" },
    ],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.deepEqual(unknown.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(unknown.rankBasis, "declared-capability");

  const tradeoff = adaptiveModelRecommendation({
    eligibleModels: [
      {
        vendor: "provider",
        id: "alpha",
        name: "Alpha",
        pricing: {
          input: { value: 1, unit: "credits-per-1m-tokens" },
          output: { value: 9, unit: "credits-per-1m-tokens" },
        },
      },
      {
        vendor: "provider",
        id: "beta",
        name: "Beta",
        pricing: {
          input: { value: 2, unit: "credits-per-1m-tokens" },
          output: { value: 3, unit: "credits-per-1m-tokens" },
        },
      },
    ],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.deepEqual(tradeoff.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(tradeoff.rankBasis, "declared-capability");

  const incomparable = adaptiveModelRecommendation({
    eligibleModels: [
      {
        vendor: "provider",
        id: "alpha",
        name: "Alpha",
        pricing: { input: { value: 1, unit: "usd-per-1m-tokens" } },
      },
      {
        vendor: "provider",
        id: "beta",
        name: "Beta",
        pricing: { input: { value: 0.5, unit: "credits-per-1m-tokens" } },
      },
    ],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.deepEqual(incomparable.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(incomparable.rankBasis, "declared-capability");
});

test("partial profiles do not reorder candidates with unrelated complete dimensions", () => {
  const result = adaptiveModelRecommendation({
    eligibleModels: [
      {
        vendor: "provider",
        id: "alpha",
        name: "Alpha",
        pricing: { input: 1 },
      },
      {
        vendor: "provider",
        id: "beta",
        name: "Beta",
        pricing: { input: 2, output: 3 },
      },
    ],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "declared-capability");
  assert.ok(result.candidates.every(({ comparableCostRank }) =>
    comparableCostRank === undefined));
});

test("identical input-only profiles retain stable order without a price rank basis", () => {
  const result = adaptiveModelRecommendation({
    eligibleModels: [
      {
        vendor: "provider",
        id: "beta",
        name: "Beta",
        pricing: {
          input: { value: 1, unit: "credits-per-1m-tokens" },
        },
      },
      {
        vendor: "provider",
        id: "alpha",
        name: "Alpha",
        pricing: {
          input: { value: 1, unit: "credits-per-1m-tokens" },
        },
      },
    ],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "declared-capability");
  assert.ok(result.candidates.every(({ comparableCostRank }) =>
    comparableCostRank === undefined));
});

test("fresh identity-only snapshots are not treated as live cost evidence after restart", () => {
  const snapshot = createModelInventorySnapshot(
    liveModels.map(({ vendor, id }) => ({ vendor, id })),
    1_000,
  );
  const restartedInventory = readFreshModelInventorySnapshot(snapshot, 2_000);
  assert.equal(restartedInventory.inventoryStatus, "cached-fresh");
  assert.equal(restartedInventory.modelsSource, "identity-snapshot");
  assert.equal(isLiveModelInventory(restartedInventory), false);

  const restarted = adaptiveModelRecommendation({
    eligibleModels: restartedInventory.models,
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.deepEqual(restarted.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(restarted.rankBasis, "declared-capability");

  const reacquiredInventory = {
    ...restartedInventory,
    modelsSource: "live",
    models: liveModels,
  };
  assert.equal(isLiveModelInventory(reacquiredInventory), true);
  const reacquired = adaptiveModelRecommendation({
    eligibleModels: reacquiredInventory.models,
    capabilities,
    domain: "Code",
    difficulty: "standard",
    costRankingAllowed: true,
  });
  assert.deepEqual(reacquired.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(reacquired.rankBasis, "cost");
});

test("stale enriched inventory and identity-only runtime fallback share a non-cost order", () => {
  const staleEnrichedUi = adaptiveModelRecommendation({
    eligibleModels: liveModels,
    capabilities,
    domain: "Code",
    difficulty: "standard",
    costRankingAllowed: false,
  });
  const identityOnlyRuntime = resolveConfiguredMatrixAssignment({
    policy: { mode: "auto" },
    target: { domain: "Code", difficulty: "standard" },
    capabilities,
  });

  assert.deepEqual(
    staleEnrichedUi.candidates.map(({ id }) => id),
    ["alpha", "beta"],
  );
  assert.deepEqual(
    identityOnlyRuntime.candidates.map(({ id }) => id),
    ["alpha", "beta"],
  );
  assert.equal(staleEnrichedUi.rankBasis, "declared-capability");
  assert.equal(identityOnlyRuntime.rankBasis, "declared-capability");
  assert.ok(staleEnrichedUi.candidates.every(({ comparableCostRank }) =>
    comparableCostRank === undefined));
  assert.ok(identityOnlyRuntime.candidates.every(({ comparableCostRank }) =>
    comparableCostRank === undefined));
});

test("any pairwise tradeoff preserves the entire mixed three-model baseline", () => {
  const result = adaptiveModelRecommendation({
    eligibleModels: [
      {
        vendor: "provider",
        id: "alpha",
        name: "Alpha",
        pricing: {
          input: { value: 1, unit: "credits-per-1m-tokens" },
          output: { value: 9, unit: "credits-per-1m-tokens" },
        },
      },
      {
        vendor: "provider",
        id: "beta",
        name: "Beta",
        pricing: {
          input: { value: 2, unit: "credits-per-1m-tokens" },
          output: { value: 3, unit: "credits-per-1m-tokens" },
        },
      },
      {
        vendor: "provider",
        id: "gamma",
        name: "Gamma",
        pricing: {
          input: { value: 3, unit: "credits-per-1m-tokens" },
          output: { value: 2, unit: "credits-per-1m-tokens" },
        },
      },
    ],
    capabilities: [
      ...capabilities,
      { vendor: "provider", id: "gamma", domain: "Code", difficulty: "standard" },
    ],
    domain: "Code",
    difficulty: "standard",
    costRankingAllowed: true,
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), [
    "alpha", "beta", "gamma",
  ]);
  assert.equal(result.rankBasis, "declared-capability");
  assert.ok(result.candidates.every(({ comparableCostRank }) =>
    comparableCostRank === undefined));
});

test("degraded fallback retains eligibility and exclusion without inferred cost", () => {
  const result = resolveConfiguredMatrixAssignment({
    policy: {
      mode: "auto",
      disabledModels: [{ vendor: "provider", id: "beta" }],
    },
    target: { domain: "Code", difficulty: "standard" },
    capabilities,
    excludeModels: [{ vendor: "provider", id: "alpha" }],
  });

  assert.equal(result.source, "none");
  assert.equal(result.eligible, false);
  assert.deepEqual(result.candidates, []);
});

test("runtime status presentation covers disabled, loading, live, degraded, error, and unknown states", () => {
  const disabled = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "loaded",
    disabled: true,
  }));
  const loading = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "loading",
  }));
  const live = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "loaded",
    candidateCount: 1,
    eligibleCandidateCount: 1,
    liveDetected: true,
  }));
  const degraded = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "loaded",
    candidateCount: 1,
    eligibleCandidateCount: 1,
    modelRoutable: true,
  }));
  const error = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "error",
  }));
  const unknown = runtimeStatusPresentation(modelRoutingPresentationState({
    inventoryStatus: "unknown",
  }));

  assert.equal(disabled.tone, "disabled");
  assert.equal(loading.tone, "pending");
  assert.equal(live.tone, "live");
  assert.equal(degraded.tone, "degraded");
  assert.equal(error.tone, "error");
  assert.equal(unknown.tone, "unknown");
});
