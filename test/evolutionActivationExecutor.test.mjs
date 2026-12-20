import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { createFakeEvolutionAdapter } from "./fixtures/fakeEvolutionAdapter.mjs";

const require = createRequire(import.meta.url);
const {
  createEvolutionActivationExecutor,
  TERMINAL_RECOVERY_STATES,
} = require("../src/evolutionActivationExecutor.js");
const { createEvolutionBaselineSnapshot } = require("../src/evolutionBaselineSnapshot.js");
const { approvalDigest } = require("../src/evolutionApprovalTrust.js");

const now = "2026-12-20T20:00:00.000Z";
const scope = {
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "production",
};
const trustRegistry = {
  keys: [{
    keyId: "approval-key-001",
    purpose: "evolution-execution-approval",
    algorithm: "fixture-approval-v1",
    subjectId: "operator-001",
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    state: "active",
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
  }],
};
const baseline = createEvolutionBaselineSnapshot({
  snapshotId: "baseline-001",
  scope,
  modelId: "model-alpha",
  releaseId: "release-baseline-001",
  generation: "generation-001",
  payload: { feature: "baseline" },
  lineage: ["snapshot-root", "baseline-001"],
  healthyEvidence: {
    verified: true,
    evidenceRef: "audit://health/baseline-001",
    checks: { routing: true },
  },
  createdAt: "2026-12-20T19:00:00.000Z",
}).snapshot;

function createApproval(operation, idempotencyKey, candidate) {
  const approval = {
    purpose: operation,
    scope: structuredClone(scope),
    actor: {
      id: "operator-001",
      role: operation === "activate"
        ? "management-activator"
        : operation === "rollback"
          ? "management-rollback"
          : "management-recovery",
      authority: "Aro Management",
    },
    release: {
      releaseId: candidate?.releaseId ?? baseline.releaseId,
      modelId: baseline.modelId,
      payloadChecksum: candidate?.payloadChecksum ?? baseline.payloadChecksum,
    },
    baseline: {
      snapshotId: baseline.snapshotId,
      checksum: baseline.checksum,
      lineageChecksum: baseline.lineageChecksum,
    },
    health: { verified: true, checksum: baseline.healthChecksum },
    issuedAt: "2026-12-20T19:59:00.000Z",
    expiresAt: "2026-12-20T20:01:00.000Z",
    nonce: `nonce-${operation}-${idempotencyKey}`,
    idempotencyKey,
  };
  if (candidate) {
    approval.candidate = {
      generation: candidate.generation,
      payloadChecksum: candidate.payloadChecksum,
    };
  }
  approval.signature = {
    keyId: "approval-key-001",
    algorithm: "fixture-approval-v1",
    value: "fixture-signature",
    signedAt: approval.issuedAt,
    payloadDigest: approvalDigest(approval),
  };
  return approval;
}

function candidate() {
  const payload = { feature: "candidate" };
  return {
    modelId: baseline.modelId,
    releaseId: "release-candidate-001",
    generation: "generation-002",
    payload,
    payloadChecksum: approvalDigest(payload),
  };
}

function executionInput(operation, idempotencyKey, candidateValue) {
  return {
    scope,
    actorId: "operator-001",
    releaseId: candidateValue?.releaseId ?? baseline.releaseId,
    modelId: baseline.modelId,
    idempotencyKey,
    baseline,
    approval: createApproval(operation, idempotencyKey, candidateValue),
    ...(candidateValue ? { candidate: candidateValue } : {}),
    killSwitch: { activated: false },
  };
}

function verifier({ signature, key, payloadDigest }) {
  return signature === "fixture-signature"
    && key.keyId === "approval-key-001"
    && payloadDigest.length === 64;
}

function executor(adapter, extra = {}) {
  return createEvolutionActivationExecutor({
    enabled: true,
    adapter,
    trustRegistry,
    verifier,
    clock: () => new Date(now),
    ...extra,
  });
}

function recoveryExecutor(adapter, extra = {}) {
  return executor(adapter, {
    operationalSafety: async () => ({ valid: true, reason: null }),
    ...extra,
  });
}

test("executor is disabled by default and performs zero adapter mutations", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  const disabled = createEvolutionActivationExecutor({
    adapter,
    trustRegistry,
    verifier,
  });
  const result = await disabled.activate({});
  assert.equal(result.valid, false);
  assert.equal(adapter.snapshot().mutationCount, 0);
  assert.match(result.reason, /disabled/);
});

test("activation uses independent approval fencing CAS atomic reference and journal evidence", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  const value = candidate();
  const result = await executor(adapter).activate(
    executionInput("activate", "activation-001", value),
  );
  assert.equal(result.state, "applied");
  const state = adapter.snapshot();
  assert.equal(state.active.generation, value.generation);
  assert.equal(state.active.revision, 1);
  assert.equal(state.journal[0].phase, "prepared");
  assert.equal(state.evidence[0].state, "applied");
  assert.ok(state.mutationCount >= 5);

  const replay = await executor(adapter).activate(
    executionInput("activate", "activation-001", value),
  );
  assert.equal(replay.replayed, true);
  assert.equal(adapter.snapshot().active.revision, 1);
});

test("kill switch blocks activation and rollback but permits separately approved recovery only", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  adapter.forceActive(candidate());
  const activeBefore = adapter.snapshot().active;
  const rollback = executionInput("rollback", "rollback-001");
  rollback.killSwitch.activated = true;
  assert.match((await executor(adapter).rollback(rollback)).reason, /Kill switch/);

  const recovery = executionInput(
    "recovery-to-verified-baseline",
    "recovery-001",
  );
  recovery.killSwitch.activated = true;
  const recovered = await recoveryExecutor(adapter).recover(recovery);
  assert.equal(recovered.state, "baseline_verified");
  assert.equal(adapter.snapshot().active.generation, baseline.generation);
  assert.ok(!Object.hasOwn(recovery, "candidate"));

  const candidateRecovery = structuredClone(recovery);
  candidateRecovery.candidate = candidate();
  assert.match((await executor(adapter).recover(candidateRecovery)).reason, /candidate|alternate/);
  assert.equal(adapter.snapshot().active.revision, activeBefore.revision + 1);
});

test("activation crash points stop safely and a separate recovery restores the baseline", async () => {
  for (const point of [
    "before-baseline",
    "after-baseline",
    "after-journal-prepare",
    "after-stage",
    "before-commit",
    "after-commit",
  ]) {
    const adapter = createFakeEvolutionAdapter({ baseline });
    const value = candidate();
    const failed = await executor(adapter, { crashPoint: point }).activate(
      executionInput("activate", `activation-${point}`, value),
    );
    assert.equal(failed.interrupted, true);
    const recovery = executionInput(
      "recovery-to-verified-baseline",
      `recovery-${point}`,
    );
    recovery.killSwitch.activated = true;
    const recovered = await recoveryExecutor(adapter).recover(recovery);
    assert.equal(recovered.state, "baseline_verified");
    assert.equal(adapter.snapshot().active.generation, baseline.generation);
  }
});

test("recovery is idempotent across interruptions and ends in only permitted terminal states", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  adapter.forceActive(candidate());
  const firstInput = executionInput(
    "recovery-to-verified-baseline",
    "recovery-interrupted",
  );
  const interrupted = await recoveryExecutor(adapter, {
    crashPoint: "after-restore-before-evidence",
  }).recover(firstInput);
  assert.equal(interrupted.state, "explicit_blocked");

  const completed = await recoveryExecutor(adapter).recover(firstInput);
  const repeated = await recoveryExecutor(adapter).recover(firstInput);
  assert.equal(completed.state, "baseline_verified");
  assert.equal(repeated.state, "baseline_verified");
  assert.equal(repeated.replayed, true);
  assert.ok(TERMINAL_RECOVERY_STATES.includes(completed.state));
  assert.ok(TERMINAL_RECOVERY_STATES.includes(repeated.state));
});

test("recovery converts outcome lookup failure into explicit_blocked without rejecting", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  adapter.getOutcome = async () => {
    throw new Error("Outcome store unavailable");
  };
  const input = executionInput(
    "recovery-to-verified-baseline",
    "recovery-outcome-failure",
  );

  const result = await recoveryExecutor(adapter).recover(input);

  assert.equal(result.state, "explicit_blocked");
  assert.ok(TERMINAL_RECOVERY_STATES.includes(result.state));
  assert.match(result.reason, /Outcome store unavailable/);
  assert.equal(adapter.snapshot().mutationCount, 0);
});

test("executor rejects missing mandatory dependencies and P2-shaped approvals", async () => {
  assert.throws(() => createEvolutionActivationExecutor({
    adapter: createFakeEvolutionAdapter({ baseline }),
    trustRegistry,
  }), /verifier is required/);

  const adapter = createFakeEvolutionAdapter({ baseline });
  const input = executionInput("rollback", "rollback-structural");
  delete input.approval.signature;
  assert.equal((await executor(adapter).rollback(input)).valid, false);
});

test("optional injected operational safety blocks before any adapter mutation", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  const value = candidate();
  const guarded = executor(adapter, {
    operationalSafety: async () => ({
      valid: false,
      reason: "Refreshed safety state is unavailable.",
    }),
  });
  const result = await guarded.activate(
    executionInput("activate", "activation-safety-blocked", value),
  );

  assert.equal(result.valid, false);
  assert.match(result.reason, /safety state/);
  assert.equal(adapter.snapshot().mutationCount, 0);
});

test("recovery rejects every present candidate or alternate payload before restore", async () => {
  const payloads = [
    ["candidate", null],
    ["candidate", candidate()],
    ["alternate", null],
    ["alternate", {}],
    ["candidate", undefined],
    ["alternate", undefined],
  ];

  for (const [property, value] of payloads) {
    const adapter = createFakeEvolutionAdapter({ baseline });
    adapter.forceActive(candidate());
    let restoreCalls = 0;
    const restore = adapter.restore;
    adapter.restore = async (...args) => {
      restoreCalls += 1;
      return restore(...args);
    };
    const input = executionInput(
      "recovery-to-verified-baseline",
      `recovery-reject-${property}-${String(value)}`,
    );
    Object.defineProperty(input, property, {
      value,
      enumerable: true,
      configurable: true,
    });

    const result = await recoveryExecutor(adapter).recover(input);

    assert.equal(result.valid, false, property);
    assert.equal(result.state, "explicit_blocked", property);
    assert.match(result.reason, /candidate|alternate/, property);
    assert.equal(adapter.snapshot().mutationCount, 1, property);
    assert.equal(restoreCalls, 0, property);
    assert.equal(adapter.snapshot().active.generation, candidate().generation, property);
  }
});

test("recovery fails closed when operational safety is absent before adapter restore", async () => {
  const adapter = createFakeEvolutionAdapter({ baseline });
  adapter.forceActive(candidate());
  let restoreCalls = 0;
  const restore = adapter.restore;
  adapter.restore = async (...args) => {
    restoreCalls += 1;
    return restore(...args);
  };
  const before = adapter.snapshot().mutationCount;
  const input = executionInput(
    "recovery-to-verified-baseline",
    "recovery-missing-safety",
  );

  const result = await executor(adapter).recover(input);

  assert.equal(result.valid, false);
  assert.equal(result.state, "explicit_blocked");
  assert.match(result.reason, /operational safety/);
  assert.equal(adapter.snapshot().mutationCount, before);
  assert.equal(restoreCalls, 0);
  assert.equal(adapter.snapshot().active.generation, candidate().generation);
});
