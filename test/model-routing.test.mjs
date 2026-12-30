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
  createChatFacingModelPolicyResult,
  changeModelCapabilityDomain,
} = require("../dist/host/agent-manager.cjs");
const {
  BENCHMARK_SUITES,
  QUALITY_RUBRIC,
} = require("../dist/host/domain-score.cjs");
const {
  createModelInventorySnapshot,
  getModelHostInvocationArgument,
  readFreshModelInventorySnapshot,
  isLiveModelInventory,
  reconcileLiveModelInventory,
  createRoutingMatrixCache,
  readRoutingMatrixCache,
} = require("../dist/host/model-inventory-snapshot.cjs");

test("model host invocation arguments use live qualified names", () => {
  assert.equal(
    getModelHostInvocationArgument({
      vendor: "Copilot",
      id: "copilot-dictation-cleanup-luna",
      name: "GPT-5.6 Luna",
    }),
    "GPT-5.6 Luna (copilot)",
  );
  assert.equal(
    getModelHostInvocationArgument({
      vendor: "ollama-models",
      id: "qwen:latest",
      name: "Qwen",
    }),
    "Qwen (ollama-models)",
  );
  assert.equal(
    getModelHostInvocationArgument({
      vendor: "copilot",
      id: "claude-haiku-5.5",
    }),
    "claude-haiku-5.5",
  );
});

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

const now = new Date("2026-06-01T00:00:00Z");

test("chat-facing model policy output is concise while preserving routing identity", () => {
  const candidates = Array.from({ length: 20 }, (_, index) => ({
    vendor: "provider",
    id: `model-${index}`,
    name: `Model ${index}`,
    modelArgument: `model${index}`,
    eligible: true,
    inputCost: 1,
    outputCost: 2,
    qualityScore: 80,
  }));
  const policy = createChatFacingModelPolicyResult({
    domain: "Code",
    configured: true,
    eligible: true,
    inventoryStatus: "pending",
    inventoryState: "PENDING_LATE_ALLOWED",
    lateAllowed: true,
    source: "auto",
    modelId: "model-0",
    vendor: "provider",
    modelName: "Model 0",
    modelArgument: "model0",
    candidates,
    moreCandidatesAvailable: true,
    candidateDiagnostics: candidates.map(({ vendor, id }) => ({ vendor, id, status: "not-eligible" })),
  });

  assert.equal(policy.candidateCount, 20);
  assert.equal(policy.candidates.length, 1);
  assert.deepEqual(policy.candidates[0], {
    vendor: "provider",
    id: "model-0",
    name: "Model 0",
    modelArgument: "model0",
    eligible: true,
  });
  assert.equal(policy.moreCandidatesAvailable, true);
  assert.deepEqual(policy.diagnostics, { candidateDiagnosticCount: 20 });
  assert.equal(policy.inventoryState, "PENDING_LATE_ALLOWED");
  assert.equal(policy.modelArgument, "model0");
});

function evaluationRecord(model, quality) {
  const suite = BENCHMARK_SUITES.Code;
  let remaining = quality;
  const criteria = Object.fromEntries(QUALITY_RUBRIC.criteria.map(({ id, max }) => {
    const score = Math.min(max, remaining);
    remaining -= score;
    return [id, score];
  }));
  return {
    vendor: model.vendor,
    id: model.id,
    domain: "Code",
    suiteId: suite.suiteId,
    suiteVersion: suite.suiteVersion,
    protocol: suite.protocol,
    results: suite.tasks.map((task) => ({
      taskId: task.taskId,
      result: "Synthetic test result.",
      criteria,
      quality,
      inputTokens: 10,
      outputTokens: 20,
      costUsd: 0.01,
      latencyMs: 100,
    })),
    provenance: {
      source: "unit-test",
      evaluator: "test",
      reference: "synthetic",
    },
    evaluatedAt: "2026-05-20T00:00:00.000Z",
  };
}

test("auto-managed candidates without evaluation evidence order by credits", () => {
  const result = recommendDomainModel({
    eligibleModels: liveModels,
    domain: "Code",
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(result.rankBasis, "credits");
  assert.ok(result.candidates.every(({ qualityScore }) => qualityScore === null));
});

test("external suitability research does not score or order candidates", () => {
  const result = recommendDomainModel({
    eligibleModels: liveModels,
    domain: "Code",
    domainEvaluations: [{
      vendor: "provider", id: "alpha", domain: "Code", score: 99,
    }],
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(result.candidates[1].qualityScore, null);
});

test("Aro dynamically ranks eligible candidates", () => {
  const policy = {
    mode: "auto",
  };
  const result = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code" },
    capabilities,
    eligibleModels: liveModels,
  });

  assert.deepEqual(result.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(result.rankBasis, "credits");
  assert.equal(result.id, "beta");
});

test("persisted candidate order controls the fallback tie-break after evidence routing", () => {
  const ordered = recommendDomainModel({
    eligibleModels: liveModels,
    domain: "Code",
    candidateOrder: [
      { vendor: "provider", id: "alpha" },
      { vendor: "provider", id: "beta" },
    ],
  });
  assert.deepEqual(ordered.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.equal(ordered.rankBasis, "configured");

  const evidenced = recommendDomainModel({
    eligibleModels: liveModels,
    domain: "Code",
    candidateOrder: [
      { vendor: "provider", id: "alpha" },
      { vendor: "provider", id: "beta" },
    ],
    evaluationRecords: [
      evaluationRecord(liveModels[0], 40),
      evaluationRecord(liveModels[1], 90),
    ],
    now,
  });
  assert.deepEqual(evidenced.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(evidenced.rankBasis, "evidence");
});

test("workspace candidate order overrides Global per domain without mutating inheritance", () => {
  const policy = {
    candidateOrder: {
      Code: [
        { vendor: "provider", id: "beta" },
        { vendor: "provider", id: "alpha" },
      ],
      Data: [
        { vendor: "provider", id: "beta" },
        { vendor: "provider", id: "alpha" },
      ],
    },
    workspacePolicy: {
      version: 3,
      candidateOrder: {
        Code: [
          { vendor: "provider", id: "alpha" },
          { vendor: "provider", id: "beta" },
        ],
      },
    },
  };
  const workspaceCode = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code" },
    eligibleModels: liveModels,
  });
  assert.deepEqual(workspaceCode.candidates.map(({ id }) => id), ["alpha", "beta"]);

  const inheritedData = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Data" },
    eligibleModels: liveModels,
  });
  assert.deepEqual(inheritedData.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.deepEqual(policy.workspacePolicy.candidateOrder.Code, [
    { vendor: "provider", id: "alpha" },
    { vendor: "provider", id: "beta" },
  ]);
});

test("identity-only snapshots order unknown credits by name until live prices return", () => {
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
    domain: "Code",
  });
  assert.deepEqual(restarted.candidates.map(({ id }) => id), ["alpha", "beta"]);
  assert.ok(restarted.candidates.every(({ credits }) => credits === null));

  const reacquiredInventory = {
    ...restartedInventory,
    modelsSource: "live",
    models: liveModels,
  };
  assert.equal(isLiveModelInventory(reacquiredInventory), true);
  const reacquired = recommendDomainModel({
    eligibleModels: reacquiredInventory.models,
    domain: "Code",
  });
  assert.deepEqual(reacquired.candidates.map(({ id }) => id), ["beta", "alpha"]);
  assert.equal(reacquired.rankBasis, "credits");
});

test("successful terminal live inventory remains live after snapshot TTL expiry", () => {
  const snapshot = createModelInventorySnapshot(
    liveModels.map(({ vendor, id }) => ({ vendor, id })),
    1_000,
  );
  const terminal = {
    state: "SUCCEEDED",
    result: {
      models: liveModels,
      snapshot,
    },
  };

  const reconciled = reconcileLiveModelInventory(snapshot, terminal, 62_000);
  assert.equal(reconciled.inventoryStatus, "cached-fresh");
  assert.equal(reconciled.inventoryState, "SUCCEEDED");
  assert.equal(reconciled.modelsSource, "live");
  assert.deepEqual(reconciled.models, liveModels);
  assert.equal(isLiveModelInventory(reconciled), true);

  const mismatched = reconcileLiveModelInventory(
    snapshot,
    {
      state: "SUCCEEDED",
      result: {
        models: liveModels,
        snapshot: createModelInventorySnapshot(
          liveModels.map(({ vendor, id }) => ({ vendor, id })),
          61_000,
        ),
      },
    },
    62_000,
  );
  assert.equal(mismatched, null);
});

test("Routing Matrix rankings are cached and remain usable while inventory reloads", () => {
  const liveRanking = new Map([
    ["Code", [
      { vendor: "provider", id: "beta", rank: 1, rankOf: 2, rankReason: "credits" },
      { vendor: "provider", id: "alpha", rank: 2, rankOf: 2, rankReason: "credits" },
    ]],
  ]);
  const cached = createRoutingMatrixCache(liveRanking, 2_000);
  assert.equal(cached.schema, 1);
  assert.equal(cached.rankings.Code[0].id, "beta");
  assert.equal(cached.rankings.Code[1].rank, 2);
  assert.equal(cached.rankings.Code[0].score, 50);
  assert.equal(cached.rankings.Code[0].rarity, "uncommon");

  const restarted = readRoutingMatrixCache(cached);
  assert.equal(restarted.cacheStatus, "available");
  assert.deepEqual(restarted.rankings.Code.map(({ id, rank, rankOf }) =>
    ({ id, rank, rankOf })), [
    { id: "beta", rank: 1, rankOf: 2 },
    { id: "alpha", rank: 2, rankOf: 2 },
  ]);

  assert.equal(readRoutingMatrixCache({
    schema: 1,
    checkedAt: "invalid",
    rankings: {},
  }).cacheStatus, "unavailable");
  assert.equal(readRoutingMatrixCache({
    schema: 1,
    checkedAt: "2026-01-01T00:00:00.000Z",
    rankings: {
      Code: [{ vendor: "provider", id: "alpha", rank: 2, rankOf: 1 }],
    },
  }).cacheStatus, "unavailable");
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

test("model task-domain add and remove persist exact assignments with stable no-ops", () => {
  const live = [{ id: "live-model", vendor: "vendor" }];
  const added = changeModelCapabilityDomain({
    action: "add",
    model: { id: "live-model", vendor: "vendor" },
    domain: "Code",
    existing: [],
    models: live,
  });
  assert.equal(added.valid, true);
  assert.equal(added.changed, true);
  assert.deepEqual(added.capabilities, [{ id: "live-model", vendor: "vendor", domain: "Code" }]);

  const duplicate = changeModelCapabilityDomain({
    action: "add",
    model: { id: "live-model", vendor: "vendor" },
    domain: "Code",
    existing: added.capabilities,
    models: live,
  });
  assert.deepEqual(duplicate, { valid: true, changed: false, capabilities: added.capabilities });

  const removed = changeModelCapabilityDomain({
    action: "remove",
    model: { id: "live-model", vendor: "vendor" },
    domain: "Code",
    existing: added.capabilities,
  });
  assert.deepEqual(removed.capabilities, []);
  assert.equal(removed.changed, true);
});

test("model task-domain changes reject unknown domains and malformed model keys", () => {
  const models = [{ id: "live-model", vendor: "vendor" }];
  const base = { model: { id: "live-model", vendor: "vendor" }, models, existing: [] };
  assert.equal(changeModelCapabilityDomain({ ...base, action: "add", domain: "Shadow" }).valid, false);
  assert.equal(changeModelCapabilityDomain({ ...base, action: "remove", domain: "shadow" }).valid, false);
  assert.equal(changeModelCapabilityDomain({
    ...base, action: "add", domain: "Code", model: { id: " ", vendor: "vendor" },
  }).valid, false);
  assert.equal(changeModelCapabilityDomain({
    ...base, action: "remove", domain: "Code", model: { id: "live-model" },
  }).valid, false);
  assert.equal(changeModelCapabilityDomain({ ...base, action: "toggle", domain: "Code" }).valid, false);
});

test("model task-domain add requires live inventory while remove works for stale entries", () => {
  const stale = [{ id: "retired", vendor: "vendor", domain: "Research" }];
  const notLive = changeModelCapabilityDomain({
    action: "add",
    model: { id: "retired", vendor: "vendor" },
    domain: "Code",
    existing: stale,
    models: [],
  });
  assert.equal(notLive.valid, false);

  const removed = changeModelCapabilityDomain({
    action: "remove",
    model: { id: "retired", vendor: "vendor" },
    domain: "Research",
    existing: [...stale, { id: "live-model", vendor: "vendor", domain: "Code" }],
    models: [{ id: "live-model", vendor: "vendor" }],
  });
  assert.deepEqual(removed.capabilities, [{ id: "live-model", vendor: "vendor", domain: "Code" }]);
  assert.equal(removed.changed, true);

  const absent = changeModelCapabilityDomain({
    action: "remove",
    model: { id: "retired", vendor: "vendor" },
    domain: "Research",
    existing: [],
  });
  assert.equal(absent.changed, false);
});

test("model task-domain changes preserve stale entries and drop noncanonical stored domains", () => {
  const existing = [
    { id: "retired", vendor: "vendor", domain: "Research" },
    { id: "live-model", vendor: "vendor", domain: "Shadow" },
  ];
  const result = changeModelCapabilityDomain({
    action: "add",
    model: { id: "live-model", vendor: "vendor" },
    domain: "Data",
    existing,
    models: [{ id: "live-model", vendor: "vendor" }],
  });
  assert.deepEqual(result.capabilities, [
    { id: "retired", vendor: "vendor", domain: "Research" },
    { id: "live-model", vendor: "vendor", domain: "Data" },
  ]);
});
