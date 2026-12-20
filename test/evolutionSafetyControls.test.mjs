import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

import { createFakeEvolutionAdapter } from "./fixtures/fakeEvolutionAdapter.mjs";

const require = createRequire(import.meta.url);
const {
  EVIDENCE_ELIGIBLE_STATE,
  createEvolutionSafetyControls,
  createKillSwitchRefresh,
  createTelemetryPolicy,
  enforceTelemetryPolicy,
  validateCanaryEvidence,
} = require("../src/evolutionSafetyControls.js");
const contracts = require("../src/evolutionReleaseContracts.js");
const {
  createEvolutionBaselineSnapshot,
} = require("../src/evolutionBaselineSnapshot.js");

const now = "2026-12-20T20:00:00.000Z";
const scope = {
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "production",
};
const baseline = createEvolutionBaselineSnapshot({
  snapshotId: "baseline-safety-001",
  scope,
  modelId: "model-alpha",
  releaseId: "release-baseline-001",
  generation: "generation-001",
  payload: { state: "verified" },
  lineage: ["snapshot-root", "baseline-safety-001"],
  healthyEvidence: {
    verified: true,
    evidenceRef: "audit://health/baseline-safety-001",
    checks: { routing: true },
  },
  createdAt: "2026-12-20T19:00:00.000Z",
}).snapshot;
const trustRegistry = {
  keys: [{
    keyId: "kill-switch-key-001",
    purpose: "kill-switch-state",
    algorithm: "fixture-kill-switch-v1",
    subjectId: "safety-operator-001",
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    state: "active",
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
  }],
};

function verifier({ signature, key, payloadDigest }) {
  return signature === "fixture-kill-switch-signature"
    && key.keyId === "kill-switch-key-001"
    && payloadDigest.length === 64;
}

function killSwitch() {
  const state = {
    contractVersion: "1.0.0",
    ...scope,
    actorId: "safety-operator-001",
    actorRole: "safety-operator",
    requestId: "kill-switch-request-001",
    authority: "Safety Operator",
    activated: false,
    stops: [
      "proposal_activation",
      "canary_expansion",
      "fine_tuning_promotion",
      "mcp_activation",
      "cross_workspace_retrieval",
      "automatic_revalidation",
      "scheduled_revalidation",
      "rollback",
    ],
    revision: 7,
    issuedAt: now,
    liveMutation: false,
  };
  state.signature = {
    owner: "Safety Operator",
    backend: "safety-operator-signature-verifier",
    state: "signed",
    algorithm: "fixture-kill-switch-v1",
    keyId: "kill-switch-key-001",
    signatureRef: "audit://signature/kill-switch-007",
    value: "fixture-kill-switch-signature",
    signedAt: now,
    payloadDigest: contracts.immutableDigest(state),
  };
  return state;
}

function activeKillSwitch() {
  const state = killSwitch();
  state.activated = true;
  state.signature.payloadDigest = contracts.immutableDigest(
    Object.fromEntries(Object.entries(state).filter(([key]) => key !== "signature")),
  );
  return state;
}

function policy() {
  const result = createTelemetryPolicy({
    policyId: "telemetry-policy-001",
    contractVersion: "1.0.0",
    scope,
    maxAgeSeconds: 120,
    thresholds: {
      minSampleCount: 100,
      maxErrorDelta: 0.01,
      maxErrorRate: 0.03,
      minPassDelta: -0.01,
      minPassRate: 0.95,
      maxLatencyMs: 250,
      maxDriftScore: 0.1,
    },
  });
  assert.equal(result.valid, true);
  return result.policy;
}

function telemetry(policyValue = policy()) {
  const record = {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    observedAt: "2026-12-20T19:59:00.000Z",
    policyChecksum: policyValue.checksum,
    checksumAlgorithm: "SHA-256",
    baselineMetrics: {
      sampleCount: 200,
      errorRate: 0.01,
      passRate: 0.98,
      latencyMs: 180,
      driftScore: 0.02,
    },
    candidateMetrics: {
      sampleCount: 150,
      errorRate: 0.015,
      passRate: 0.975,
      latencyMs: 220,
      driftScore: 0.04,
    },
    liveMutation: false,
  };
  record.checksum = contracts.immutableDigest(record);
  return record;
}

function cohort() {
  return {
    ...scope,
    startedAt: "2026-12-19T20:00:00.000Z",
    endedAt: "2026-12-20T20:00:00.000Z",
    durationHours: 24,
    manualExpansion: true,
    automaticPromotion: false,
    selfPromotion: false,
    state: "candidate",
    liveMutation: false,
  };
}

test("kill-switch refresh validates exact signature revision scope and 300-second freshness", async () => {
  const state = killSwitch();
  const adapter = createFakeEvolutionAdapter({ baseline, killSwitch: state });
  const refreshed = await createKillSwitchRefresh({
    adapter,
    scope,
    expectedRevision: 7,
    options: {
      trustRegistry,
      verifier,
      now: new Date(now),
    },
  });
  assert.equal(refreshed.valid, true);
  assert.equal(refreshed.allowed, true);
  assert.equal(refreshed.state.revision, 7);

  assert.match((await createKillSwitchRefresh({
    adapter,
    scope,
    expectedRevision: 8,
    options: { trustRegistry, verifier, now: new Date(now) },
  })).reason, /exact requested scope|revision/);

  const stale = killSwitch();
  stale.issuedAt = "2026-12-20T19:54:59.000Z";
  stale.signature.signedAt = stale.issuedAt;
  stale.signature.payloadDigest = contracts.immutableDigest(
    Object.fromEntries(Object.entries(stale).filter(([key]) => key !== "signature")),
  );
  adapter.setKillSwitch(stale);
  assert.match((await createKillSwitchRefresh({
    adapter,
    scope,
    expectedRevision: 7,
    options: { trustRegistry, verifier, now: new Date(now) },
  })).reason, /stale/);

  const wrongScope = { ...scope, workspaceId: "workspace.other" };
  assert.match((await createKillSwitchRefresh({
    adapter,
    scope: wrongScope,
    expectedRevision: 7,
    options: { trustRegistry, verifier, now: new Date(now) },
  })).reason, /exact requested scope/);
});

test("telemetry policy is immutable and checksum-bound with all thresholds explicit", () => {
  const value = policy();
  assert.ok(Object.isFrozen(value));
  assert.ok(Object.isFrozen(value.thresholds));
  const enforced = enforceTelemetryPolicy(telemetry(value), value, {
    clock: () => new Date(now),
  });
  assert.equal(enforced.valid, true);

  for (const [name, mutate, reason] of [
    ["sample count", (record) => { record.baselineMetrics.sampleCount = 99; }, /sample count/],
    ["error delta", (record) => { record.candidateMetrics.errorRate = 0.021; }, /error delta/],
    ["error rate", (record) => {
      record.candidateMetrics.errorRate = 0.04;
      record.baselineMetrics.errorRate = 0.039;
    }, /error rate/],
    ["pass delta", (record) => { record.candidateMetrics.passRate = 0.96; }, /pass delta/],
    ["pass rate", (record) => {
      record.candidateMetrics.passRate = 0.94;
      record.baselineMetrics.passRate = 0.94;
    }, /pass rate/],
    ["latency", (record) => { record.candidateMetrics.latencyMs = 251; }, /latency/],
    ["drift", (record) => { record.candidateMetrics.driftScore = 0.11; }, /drift/],
  ]) {
    const record = telemetry(value);
    mutate(record);
    record.checksum = contracts.immutableDigest(
      Object.fromEntries(Object.entries(record).filter(([key]) => key !== "checksum")),
    );
    assert.match(enforceTelemetryPolicy(record, value, {
      clock: () => new Date(now),
    }).reason, reason, name);
  }
});

test("telemetry missing policy checksum stale state or unverifiable evidence blocks", () => {
  const value = policy();
  const missingPolicy = telemetry(value);
  delete missingPolicy.policyChecksum;
  missingPolicy.checksum = contracts.immutableDigest(
    Object.fromEntries(Object.entries(missingPolicy).filter(([key]) => key !== "checksum")),
  );
  assert.match(enforceTelemetryPolicy(
    missingPolicy, value, { clock: () => new Date(now) },
  ).reason, /policy binding/);

  const stale = telemetry(value);
  stale.observedAt = "2026-12-20T19:57:59.000Z";
  stale.checksum = contracts.immutableDigest(
    Object.fromEntries(Object.entries(stale).filter(([key]) => key !== "checksum")),
  );
  assert.match(enforceTelemetryPolicy(stale, value, {
    clock: () => new Date(now),
  }).reason, /stale/);

  const tampered = telemetry(value);
  tampered.candidateMetrics.latencyMs = 1;
  assert.match(enforceTelemetryPolicy(tampered, value, {
    clock: () => new Date(now),
  }).reason, /checksum/);
});

test("canary produces evidence eligibility only after 24 hours and never promotes", () => {
  const policyValue = policy();
  const result = validateCanaryEvidence(
    cohort(),
    telemetry(policyValue),
    policyValue,
    { clock: () => new Date(now) },
  );
  assert.equal(result.valid, true);
  assert.equal(result.state, EVIDENCE_ELIGIBLE_STATE);
  assert.equal(result.liveMutation, false);
  assert.equal(result.automaticPromotion, false);

  const short = cohort();
  short.startedAt = "2026-12-20T00:00:00.000Z";
  assert.equal(validateCanaryEvidence(
    short, telemetry(policyValue), policyValue,
    { clock: () => new Date(now) },
  ).valid, false);
  assert.notEqual(result.state, "promoted");
});

test("enabled controls fail closed on missing adapter telemetry or unresolved drift", async () => {
  const controls = createEvolutionSafetyControls({
    enabled: true,
    adapter: createFakeEvolutionAdapter({ baseline, killSwitch: killSwitch() }),
    trustRegistry,
    verifier,
    clock: () => new Date(now),
    telemetryPolicy: policy(),
  });
  const base = {
    operation: "activate",
    scope,
    expectedKillSwitchRevision: 7,
    telemetry: telemetry(),
    drift: { ...scope, state: "none", liveMutation: false },
  };
  assert.equal((await controls.enforceOperation(base)).valid, true);
  assert.match((await controls.enforceOperation({
    ...base, telemetry: undefined,
  })).reason, /policy binding/);
  assert.match((await controls.enforceOperation({
    ...base, drift: { ...scope, state: "drift", liveMutation: false },
  })).reason, /drift/);

  const missingAdapter = createEvolutionSafetyControls({
    enabled: true,
    adapter: {},
    trustRegistry,
    verifier,
    clock: () => new Date(now),
    telemetryPolicy: policy(),
  });
  assert.match((await missingAdapter.enforceOperation(base)).reason, /adapter is unavailable/);
});

test("recovery safety rejects any present candidate or alternate payload", async () => {
  const adapter = createFakeEvolutionAdapter({
    baseline,
    killSwitch: activeKillSwitch(),
  });
  let restoreCalls = 0;
  const restore = adapter.restore;
  adapter.restore = async (...args) => {
    restoreCalls += 1;
    return restore(...args);
  };
  const controls = createEvolutionSafetyControls({
    enabled: true,
    adapter,
    trustRegistry,
    verifier,
    clock: () => new Date(now),
    telemetryPolicy: policy(),
  });
  const base = {
    operation: "recovery-to-verified-baseline",
    scope,
    expectedKillSwitchRevision: 7,
    telemetry: telemetry(),
    drift: { ...scope, state: "none", liveMutation: false },
    input: {
      scope,
      releaseId: baseline.releaseId,
      modelId: baseline.modelId,
      idempotencyKey: "recovery-safety-payload",
      baseline,
      approval: {},
    },
  };

  for (const [property, value] of [
    ["candidate", null],
    ["candidate", {}],
    ["alternate", null],
    ["alternate", {}],
    ["candidate", undefined],
    ["alternate", undefined],
  ]) {
    const input = structuredClone(base);
    Object.defineProperty(input.input, property, {
      value,
      enumerable: true,
      configurable: true,
    });
    const result = await controls.enforceOperation(input);

    assert.equal(result.valid, false, property);
    assert.match(result.reason, /candidate|alternate/, property);
    assert.equal(adapter.snapshot().mutationCount, 0, property);
    assert.equal(restoreCalls, 0, property);
  }
});

test("recovery safety fails closed when required recovery safety input is missing", async () => {
  const adapter = createFakeEvolutionAdapter({
    baseline,
    killSwitch: activeKillSwitch(),
  });
  let restoreCalls = 0;
  const restore = adapter.restore;
  adapter.restore = async (...args) => {
    restoreCalls += 1;
    return restore(...args);
  };
  const controls = createEvolutionSafetyControls({
    enabled: true,
    adapter,
    trustRegistry,
    verifier,
    clock: () => new Date(now),
    telemetryPolicy: policy(),
  });
  const result = await controls.enforceOperation({
    operation: "recovery-to-verified-baseline",
    scope,
    expectedKillSwitchRevision: 7,
    telemetry: telemetry(),
    drift: { ...scope, state: "none", liveMutation: false },
  });

  assert.equal(result.valid, false);
  assert.match(result.reason, /baseline approval|health evidence/);
  assert.equal(adapter.snapshot().mutationCount, 0);
  assert.equal(restoreCalls, 0);
});

