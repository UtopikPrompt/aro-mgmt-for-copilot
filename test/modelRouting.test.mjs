import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  recommendDomainModel,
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
  { vendor: "provider", id: "alpha", domain: "Code" },
  { vendor: "provider", id: "beta", domain: "Code" },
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

test("live price does not reorder candidates without domain evaluation evidence", () => {
  const result = recommendDomainModel({
    eligibleModels: liveModels,
    capabilities,
    domain: "Code",
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "declared-capability");
  assert.ok(result.candidates.every(({ qualityScore }) => qualityScore === null));
});

test("external suitability research does not score or order candidates", () => {
  const result = recommendDomainModel({
    eligibleModels: liveModels,
    capabilities,
    domain: "Code",
    domainEvaluations: [{
      vendor: "provider", id: "beta", domain: "Code", score: 99,
    }],
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.candidates[1].qualityScore, null);
});

test("explicit configured candidate order is preserved", () => {
  const policy = {
    mode: "auto",
    domains: {
      Code: [
        { vendor: "provider", id: "alpha" },
        { vendor: "provider", id: "beta" },
      ],
    },
  };
  const result = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code" },
    capabilities,
    eligibleModels: liveModels,
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(result.rankBasis, "manual");
  assert.equal(result.recommended?.id, undefined);
  assert.equal(result.id, "alpha");
});

test("fresh identity-only snapshots and reacquired live inventory share one order", () => {
  const snapshot = createModelInventorySnapshot(
    liveModels.map(({ vendor, id }) => ({ vendor, id })),
    1_000,
  );
  const restartedInventory = readFreshModelInventorySnapshot(snapshot, 2_000);
  assert.equal(restartedInventory.inventoryStatus, "cached-fresh");
  assert.equal(restartedInventory.modelsSource, "identity-snapshot");
  assert.equal(isLiveModelInventory(restartedInventory), false);

  const restarted = recommendDomainModel({
    eligibleModels: restartedInventory.models,
    capabilities,
    domain: "Code",
  });
  assert.deepEqual(restarted.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(restarted.rankBasis, "declared-capability");

  const reacquiredInventory = {
    ...restartedInventory,
    modelsSource: "live",
    models: liveModels,
  };
  assert.equal(isLiveModelInventory(reacquiredInventory), true);
  const reacquired = recommendDomainModel({
    eligibleModels: reacquiredInventory.models,
    capabilities,
    domain: "Code",
  });
  assert.deepEqual(reacquired.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(reacquired.rankBasis, "declared-capability");
});

test("degraded fallback retains eligibility and exclusion without inferred cost", () => {
  const result = resolveConfiguredMatrixAssignment({
    policy: {
      mode: "auto",
      disabledModels: [{ vendor: "provider", id: "beta" }],
    },
    target: { domain: "Code" },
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
