import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const contracts = require("../src/evolutionReleaseContracts.js");
const { approvalDigest } = require("../src/evolutionApprovalTrust.js");
const { createEvolutionBaselineSnapshot } = require("../src/evolutionBaselineSnapshot.js");

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (value !== null && typeof value === "object") {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [
      key, canonicalize(value[key]),
    ]));
  }
  return value;
}

function checksum(value) {
  return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");
}

const scope = {
  contractVersion: "1.0.0",
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "environment.alpha",
  actorId: "evolution-producer-001",
  actorRole: "evolution-producer",
  requestId: "phase6-request-001",
};

function candidateRecords() {
  const previousSnapshotLineage = ["snapshot-base", "snapshot-000"];
  const previousSnapshot = {
    snapshotId: "snapshot-000",
    checksum: "0".repeat(64),
    lineageChecksum: checksum({
      previousSnapshotChecksum: "f".repeat(64),
      contentsChecksum: "0".repeat(64),
      lineage: previousSnapshotLineage,
    }),
    producerActorId: scope.actorId,
    producerRequestId: scope.requestId,
  };
  const payload = {
    ...scope,
    releaseId: "release-001",
    state: "signed",
    diffRef: "audit://diff/release-001",
    artifactRefs: ["audit://artifact/release-001"],
    sourceCommitRefs: ["candidate-source-commit-001"],
    proposalIds: ["proposal-001"],
    previousSnapshot,
    activationAuthority: "Aro Management",
    liveMutation: false,
  };
  const payloadDigest = checksum(payload);
  const signature = {
    owner: "Aro Evolution",
    backend: "KMS/HSM",
    state: "signed",
    algorithm: "fixture-signature-v1",
    keyId: "release-key-v1",
    signatureRef: "audit://signature/release-001",
    value: "fixture-signature",
    payloadDigest,
    signedAt: "2026-12-19T20:00:00.000Z",
    trustMaxDays: 180,
    revalidationDays: 30,
    revocationRequired: true,
  };
  const release = { ...payload, payloadDigest, signature };
  release.bundleChecksum = checksum(release);
  const snapshot = {
    ...scope,
    snapshotId: previousSnapshot.snapshotId,
    releaseId: release.releaseId,
    contentsChecksum: previousSnapshot.checksum,
    checksumAlgorithm: "SHA-256",
    previousSnapshot: {
      snapshotId: "snapshot-base",
      checksum: "f".repeat(64),
    },
    lineage: previousSnapshotLineage,
    createdBy: "Aro Evolution",
    restoreOwner: "Aro Management",
    state: "checksum_verified",
    liveMutation: false,
  };
  snapshot.lineageChecksum = createHash("sha256")
    .update(JSON.stringify(canonicalize({
      previousSnapshotChecksum: snapshot.previousSnapshot.checksum,
      contentsChecksum: snapshot.contentsChecksum,
      lineage: snapshot.lineage,
    })))
    .digest("hex");
  const rollback = {
    ...scope,
    actorId: "management-validator-001",
    actorRole: "management-validator",
    requestId: "rollback-contract-001",
    releaseId: release.releaseId,
    snapshotId: previousSnapshot.snapshotId,
    checksum: previousSnapshot.checksum,
    trigger: "failed-canary-health",
    automaticRollback: true,
    atomicScope: scope.workspaceId,
    evidenceRef: "audit://rollback/release-001",
    smokePlan: {
      timeout: "PT10M",
      steps: ["verify-snapshot-checksum", "verify-routing-health", "verify-baseline"],
      evidenceRef: "audit://rollback-smoke/release-001",
    },
    failureBehavior: "disable_candidate_keep_baseline_active",
    restoreOwner: "Aro Management",
    executionRequested: false,
    liveMutation: false,
  };
  const request = {
    ...scope,
    actorId: "management-validator-001",
    actorRole: "management-validator",
    requestId: "activation-request-001",
    activationRequestId: "activation-001",
    state: "pending",
    releaseId: release.releaseId,
    target: {
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      environmentId: scope.environmentId,
    },
    diffRef: release.diffRef,
    evidence: {
      baselineMetrics: { passRate: 0.98 },
      candidateMetrics: { passRate: 0.99 },
      dataset: { version: "2026-12-19", manifestRef: "audit://dataset/release-001" },
      heldOut: { evidenceRef: "audit://held-out/release-001", passed: true },
      securityPrivacy: {
        securityRef: "audit://security/release-001",
        privacyRef: "audit://privacy/release-001",
        passed: true,
      },
    },
    approver: {
      actorId: "human-approver-001",
      role: "named activation approver",
      mfa: true,
      approvedAt: "2026-12-19T20:05:00.000Z",
      identityProofRef: "audit://identity/human-approver-001",
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      environmentId: scope.environmentId,
      target: scope.workspaceId,
    },
    signature: { ...signature },
    previousSnapshot,
    rollback,
    revalidationScheduleRef: "audit://revalidation/release-001",
    revalidationIntervalDays: 30,
    executionRequested: false,
    liveMutation: false,
  };
  request.approver.signature = {
    owner: request.approver.actorId,
    backend: "human-signature-verifier",
    state: "signed",
    algorithm: "fixture-approval-signature-v1",
    keyId: "human-approval-key-v1",
    signatureRef: "audit://signature/human-approver-001",
    value: "fixture-human-approval-signature",
    payloadDigest: "",
    signedAt: request.approver.approvedAt,
  };
  const { signature: ignoredApprovalSignature, ...approverWithoutSignature } = request.approver;
  request.approver.signature.payloadDigest = checksum({
    contractVersion: request.contractVersion,
    tenantId: request.tenantId,
    workspaceId: request.workspaceId,
    releaseId: request.releaseId,
    activationRequestId: request.activationRequestId,
    target: request.target,
    diffRef: request.diffRef,
    evidence: request.evidence,
    approver: approverWithoutSignature,
    previousSnapshot: request.previousSnapshot,
    rollback: request.rollback,
    revalidationScheduleRef: request.revalidationScheduleRef,
    revalidationIntervalDays: request.revalidationIntervalDays,
  });
  release.authorization = {
    activationRequestId: request.activationRequestId,
    target: structuredClone(request.target),
    evidence: structuredClone(request.evidence),
    approver: structuredClone(request.approver),
    previousSnapshot: structuredClone(request.previousSnapshot),
    rollback: structuredClone(request.rollback),
    revalidationScheduleRef: request.revalidationScheduleRef,
    revalidationIntervalDays: request.revalidationIntervalDays,
  };
  const {
    signature: releaseSignature,
    bundleChecksum: ignoredBundleChecksum,
    payloadDigest: ignoredPayloadDigest,
    ...unsignedRelease
  } = release;
  release.payloadDigest = checksum(unsignedRelease);
  releaseSignature.payloadDigest = release.payloadDigest;
  release.signature = releaseSignature;
  delete release.bundleChecksum;
  release.bundleChecksum = checksum(release);
  request.signature = { ...release.signature };
  const registry = {
    keys: [
      {
        keyId: "release-key-v1",
        purpose: "release-signing",
        subjectId: scope.actorId,
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        algorithm: "fixture-signature-v1",
        state: "active",
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-01-01T00:00:00.000Z",
        successorKeyId: null,
      },
      {
        keyId: "human-approval-key-v1",
        purpose: "human-approval",
        subjectId: "human-approver-001",
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        algorithm: "fixture-approval-signature-v1",
        state: "active",
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-01-01T00:00:00.000Z",
        successorKeyId: null,
      },
      {
        keyId: "kill-switch-key-v1",
        purpose: "kill-switch-state",
        subjectId: "safety-operator-001",
        tenantId: scope.tenantId,
        workspaceId: scope.workspaceId,
        algorithm: "fixture-kill-switch-signature-v1",
        state: "active",
        validFrom: "2026-01-01T00:00:00.000Z",
        validUntil: "2027-01-01T00:00:00.000Z",
        successorKeyId: null,
      },
    ],
  };
  const killSwitch = {
    ...scope,
    actorId: "safety-operator-001",
    actorRole: "safety-operator",
    authority: "Safety Operator",
    activated: false,
    stops: [
      "proposal_activation", "canary_expansion", "fine_tuning_promotion",
      "mcp_activation", "cross_workspace_retrieval", "automatic_revalidation",
      "scheduled_revalidation", "rollback",
    ],
    revision: 0,
    issuedAt: "2026-12-20T00:00:00.000Z",
    liveMutation: false,
    signature: {
      owner: "Safety Operator",
      backend: "safety-operator-signature-verifier",
      state: "signed",
      algorithm: "fixture-kill-switch-signature-v1",
      keyId: "kill-switch-key-v1",
      signatureRef: "audit://signature/kill-switch-000",
      value: "fixture-kill-switch-signature",
      payloadDigest: "",
      signedAt: "2026-12-20T00:00:00.000Z",
    },
  };
  const { signature: ignoredKillSignature, ...killSwitchPayload } = killSwitch;
  killSwitch.signature.payloadDigest = checksum(killSwitchPayload);
  return { release, request, snapshot, rollback, registry, killSwitch };
}

function options(registry, expectedKillSwitchRevision = 0) {
  return {
    trustRegistry: registry,
    now: new Date("2026-12-20T00:00:00.000Z"),
    expectedKillSwitchRevision,
    verifier: ({ key, signature, payloadDigest }) =>
      payloadDigest.length === 64
      && (
        key.keyId === "release-key-v1" && signature === "fixture-signature"
        || key.keyId === "human-approval-key-v1"
          && signature === "fixture-human-approval-signature"
        || key.keyId === "kill-switch-key-v1"
          && signature === "fixture-kill-switch-signature"
        || key.keyId === "recovery-approval-key-v1"
          && signature === "fixture-recovery-approval-signature"
      ),
  };
}

function setKillSwitchActivated(state, activated) {
  state.activated = activated;
  state.signature.payloadDigest = checksum(
    Object.fromEntries(Object.entries(state).filter(([key]) => key !== "signature")),
  );
}

function recoveryFixture() {
  const records = candidateRecords();
  const baselineResult = createEvolutionBaselineSnapshot({
    snapshotId: "baseline-recovery-001",
    scope: {
      tenantId: scope.tenantId,
      workspaceId: scope.workspaceId,
      environmentId: scope.environmentId,
    },
    modelId: "model-alpha",
    releaseId: records.release.releaseId,
    generation: "generation-baseline-001",
    payload: { feature: "verified-baseline" },
    lineage: ["snapshot-root", "baseline-recovery-001"],
    healthyEvidence: {
      verified: true,
      evidenceRef: "audit://health/baseline-recovery-001",
      checks: { routing: true },
    },
    createdAt: "2026-12-19T20:00:00.000Z",
  });
  assert.equal(baselineResult.valid, true);
  const baselineSnapshot = baselineResult.snapshot;
  records.registry.keys.push({
    keyId: "recovery-approval-key-v1",
    purpose: "human-approval",
    subjectId: "recovery-operator-001",
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    algorithm: "fixture-recovery-approval-v1",
    state: "active",
    validFrom: "2026-01-01T00:00:00.000Z",
    validUntil: "2027-01-01T00:00:00.000Z",
    successorKeyId: null,
  });
  setKillSwitchActivated(records.killSwitch, true);
  const request = {
    ...records.rollback,
    operation: "recovery-to-verified-baseline",
    releaseId: baselineSnapshot.releaseId,
    snapshotId: baselineSnapshot.snapshotId,
    checksum: baselineSnapshot.checksum,
  };
  const recoveryApproval = {
    purpose: "recovery-to-verified-baseline",
    scope: structuredClone(baselineSnapshot.scope),
    actor: {
      id: "recovery-operator-001",
      role: "management-recovery",
      authority: "Aro Management",
    },
    release: {
      releaseId: baselineSnapshot.releaseId,
      modelId: baselineSnapshot.modelId,
      payloadChecksum: baselineSnapshot.payloadChecksum,
    },
    baseline: {
      snapshotId: baselineSnapshot.snapshotId,
      checksum: baselineSnapshot.checksum,
      lineageChecksum: baselineSnapshot.lineageChecksum,
    },
    health: {
      verified: true,
      checksum: baselineSnapshot.healthChecksum,
    },
    issuedAt: "2026-12-19T23:59:00.000Z",
    expiresAt: "2026-12-20T00:01:00.000Z",
    nonce: "recovery-nonce-001",
    idempotencyKey: "recovery-idempotency-001",
  };
  recoveryApproval.signature = {
    keyId: "recovery-approval-key-v1",
    algorithm: "fixture-recovery-approval-v1",
    value: "fixture-recovery-approval-signature",
    signedAt: recoveryApproval.issuedAt,
    payloadDigest: approvalDigest(recoveryApproval),
  };
  const recoveryEvidence = {
    tenantId: request.tenantId,
    workspaceId: request.workspaceId,
    environmentId: request.environmentId,
    requestId: request.requestId,
    actorId: recoveryApproval.actor.id,
    actorRole: "management-recovery",
    state: "recovered",
    proposalDigest: baselineSnapshot.payloadChecksum,
    scopeDigest: contracts.immutableDigest(baselineSnapshot.scope),
    decisionRef: "audit://decision/recovery-001",
    evidenceRef: "audit://evidence/recovery-001",
  };
  return {
    request,
    killSwitch: records.killSwitch,
    options: {
      ...options(records.registry),
      clock: () => new Date("2026-12-20T00:00:00.000Z"),
      recoveryActorId: recoveryApproval.actor.id,
      recoveryApproval,
      baselineSnapshot,
      recoveryEvidence,
    },
  };
}

function resignRecoveryApproval(approval) {
  const { signature, ...unsigned } = approval;
  approval.signature.payloadDigest = approvalDigest(unsigned);
}

test("cryptographic signature uses injectable verifier and trust registry", () => {
  const records = candidateRecords();
  assert.equal(contracts.validateSignedRelease(
    records.release, options(records.registry),
  ).valid, true);
  assert.match(contracts.verifyReleaseSignature(
    records.release, records.registry, () => ({ valid: false, reason: "bad signature" }),
    "2026-12-20T00:00:00.000Z",
  ).reason, /bad signature/);
  assert.match(contracts.validateSignedRelease(records.release).reason, /Trust registry/);
});

test("trust registry rejects revocation, invalid rotation, and expired trust", () => {
  const records = candidateRecords();
  const revoked = structuredClone(records.registry);
  revoked.keys[0].state = "revoked";
  revoked.keys[0].revokedAt = "2026-12-19T21:00:00.000Z";
  assert.match(contracts.validateSignedRelease(
    records.release, options(revoked),
  ).reason, /revoked/);

  const expiredByKeyWindow = structuredClone(records.registry);
  expiredByKeyWindow.keys[0].validUntil = "2026-12-20T01:00:00.000Z";
  assert.match(contracts.validateSignedRelease(records.release, {
    ...options(expiredByKeyWindow),
    now: new Date("2026-12-20T02:00:00.000Z"),
  }).reason, /trust window/);

  const rotated = structuredClone(records.registry);
  rotated.keys[0].state = "rotated";
  rotated.keys[0].rotatedAt = "2026-12-01T00:00:00.000Z";
  rotated.keys[0].successorKeyId = "release-key-v2";
  rotated.keys.push({
    keyId: "release-key-v2",
    purpose: "release-signing",
    subjectId: scope.actorId,
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    algorithm: "fixture-signature-v1",
    state: "active",
    validFrom: "2026-12-01T00:00:00.000Z",
    validUntil: "2027-12-01T00:00:00.000Z",
  });
  assert.match(contracts.validateSignedRelease(
    records.release, options(rotated),
  ).reason, /rotation boundary/);

  assert.match(contracts.validateSignedRelease(records.release, {
    ...options(records.registry),
    now: new Date("2027-12-20T00:00:00.000Z"),
  }).reason, /trust window/);
});

test("complete activation evidence is content-checked and exactly scope-bound", () => {
  const records = candidateRecords();
  assert.equal(contracts.validateActivationRequest(
    records.request, records.release, records.snapshot, records.killSwitch,
    options(records.registry),
  ).valid, true);
  const applicationEvidence = {
    tenantId: records.request.tenantId,
    workspaceId: records.request.workspaceId,
    environmentId: records.request.environmentId,
    requestId: records.request.requestId,
    actorId: "management-validator-001",
    actorRole: "management-validator",
    state: "applied",
    proposalDigest: records.release.payloadDigest,
    scopeDigest: contracts.immutableDigest({
      tenantId: records.request.tenantId,
      workspaceId: records.request.workspaceId,
      environmentId: records.request.environmentId,
    }),
    decisionRef: "audit://decision/application",
    evidenceRef: "audit://evidence/application",
  };
  assert.equal(contracts.validateActivationRequest(
    records.request,
    records.release,
    records.snapshot,
    records.killSwitch,
    { ...options(records.registry), applicationEvidence },
  ).valid, true);
  assert.match(contracts.validateActivationRequest(
    records.request,
    records.release,
    records.snapshot,
    records.killSwitch,
    {
      ...options(records.registry),
      applicationEvidence: { ...applicationEvidence, actorRole: "evolution-producer" },
    },
  ).reason, /evidence lacks exact scope/);
  assert.match(contracts.validateActivationRequest(
    records.request,
    records.release,
    records.snapshot,
    records.killSwitch,
    {
      ...options(records.registry),
      applicationEvidence: {
        ...applicationEvidence,
        proposalDigest: "a".repeat(64),
      },
    },
  ).reason, /Application evidence is not bound/);
  const missingApplicationDigest = { ...applicationEvidence };
  delete missingApplicationDigest.proposalDigest;
  assert.match(contracts.validateActivationRequest(
    records.request,
    records.release,
    records.snapshot,
    records.killSwitch,
    {
      ...options(records.registry),
      applicationEvidence: missingApplicationDigest,
    },
  ).reason, /evidence lacks exact scope/);

  const restoreEvidence = {
    tenantId: records.rollback.tenantId,
    workspaceId: records.rollback.workspaceId,
    environmentId: records.rollback.environmentId,
    requestId: records.rollback.requestId,
    actorId: "management-rollback-001",
    actorRole: "management-rollback",
    state: "rolledBack",
    proposalDigest: records.release.payloadDigest,
    scopeDigest: applicationEvidence.scopeDigest,
    decisionRef: "audit://decision/restore",
    evidenceRef: "audit://evidence/restore",
  };
  assert.equal(contracts.validateRollback(
    records.rollback,
    records.killSwitch,
    { ...options(records.registry), release: records.release, restoreEvidence },
  ).valid, true);
  assert.match(contracts.validateRollback(
    records.rollback,
    records.killSwitch,
    {
      ...options(records.registry),
      release: records.release,
      restoreEvidence: { ...restoreEvidence, proposalDigest: "b".repeat(64) },
    },
  ).reason, /Restore evidence is not bound/);
  const missingRestoreDigest = { ...restoreEvidence };
  delete missingRestoreDigest.proposalDigest;
  assert.match(contracts.validateRollback(
    records.rollback,
    records.killSwitch,
    {
      ...options(records.registry),
      release: records.release,
      restoreEvidence: missingRestoreDigest,
    },
  ).reason, /evidence lacks exact scope/);

  const empty = structuredClone(records);
  empty.request.evidence.baselineMetrics = {};
  assert.match(contracts.validateActivationRequest(
    empty.request, empty.release, empty.snapshot, empty.killSwitch, options(empty.registry),
  ).reason, /Baseline and candidate metrics/);

  const mismatch = structuredClone(records);
  mismatch.request.target.workspaceId = "workspace.other";
  assert.match(contracts.validateActivationRequest(
    mismatch.request, mismatch.release, mismatch.snapshot, mismatch.killSwitch,
    options(mismatch.registry),
  ).reason, /exactly equal/);
});

test("activation signature, snapshot checksum, and rollback smoke plan must agree", () => {
  const records = candidateRecords();
  const signatureMismatch = structuredClone(records);
  signatureMismatch.request.signature.signatureRef = "audit://signature/other";
  assert.match(contracts.validateActivationRequest(
    signatureMismatch.request,
    signatureMismatch.release,
    signatureMismatch.snapshot,
    signatureMismatch.killSwitch,
    options(signatureMismatch.registry),
  ).reason, /exactly match/);

  const checksumMismatch = structuredClone(records);
  checksumMismatch.request.rollback.checksum = "2".repeat(64);
  assert.match(contracts.validateActivationRequest(
    checksumMismatch.request,
    checksumMismatch.release,
    checksumMismatch.snapshot,
    checksumMismatch.killSwitch,
    options(checksumMismatch.registry),
  ).reason, /Rollback contract scope and checksum/);

  const noSmoke = structuredClone(records);
  noSmoke.rollback.smokePlan.steps = [];
  assert.match(contracts.validateRollback(
    noSmoke.rollback, noSmoke.killSwitch, options(noSmoke.registry),
  ).reason, /smoke plan/);

  const ancestryTamper = structuredClone(records);
  ancestryTamper.snapshot.lineage.unshift("snapshot-root");
  ancestryTamper.snapshot.lineageChecksum = checksum({
    previousSnapshotChecksum: ancestryTamper.snapshot.previousSnapshot.checksum,
    contentsChecksum: ancestryTamper.snapshot.contentsChecksum,
    lineage: ancestryTamper.snapshot.lineage,
  });
  ancestryTamper.snapshot.lineage[0] = "snapshot-tampered";
  assert.match(contracts.validateSnapshotLineage(
    ancestryTamper.snapshot, ancestryTamper.release.previousSnapshot,
  ).reason, /checksum lineage/);

  for (const invalidEntry of ["", "   ", 42, null]) {
    const malformedAncestry = structuredClone(records);
    malformedAncestry.snapshot.lineage = [
      invalidEntry,
      malformedAncestry.snapshot.previousSnapshot.snapshotId,
      malformedAncestry.snapshot.snapshotId,
    ];
    malformedAncestry.snapshot.lineageChecksum = checksum({
      previousSnapshotChecksum: malformedAncestry.snapshot.previousSnapshot.checksum,
      contentsChecksum: malformedAncestry.snapshot.contentsChecksum,
      lineage: malformedAncestry.snapshot.lineage,
    });
    assert.match(contracts.validateSnapshotLineage(
      malformedAncestry.snapshot,
      malformedAncestry.release.previousSnapshot,
    ).reason, /empty, blank, or non-string ancestry/);
  }
});

test("kill switch blocks activation, canary, revalidation, and rollback paths", () => {
  const records = candidateRecords();
  assert.equal(contracts.validateRollback(
    records.rollback, records.killSwitch, options(records.registry),
  ).valid, true);
  setKillSwitchActivated(records.killSwitch, true);
  assert.match(contracts.validateActivationRequest(
    records.request, records.release, records.snapshot, records.killSwitch,
    options(records.registry),
  ).reason, /Kill switch blocks activation/);
  const cohort = {
    ...scope, releaseId: "release-001", selection: "100", durationHours: 24,
    manualExpansion: true, automaticPromotion: false, state: "candidate",
    liveMutation: false,
  };
  assert.match(contracts.validateCohort(
    cohort, records.killSwitch, {
      ...options(records.registry),
      release: records.release,
    },
  ).reason, /Kill switch/);
  const revalidation = {
    ...scope, releaseId: "release-001", resourceId: "agent:Aro",
    scheduleRef: "audit://revalidation/release-001", intervalDays: 30,
    automatic: false, state: "scheduled", liveMutation: false,
  };
  assert.match(contracts.validateRevalidation(
    revalidation, records.killSwitch, {
      ...options(records.registry),
      release: records.release,
    },
  ).reason, /Kill switch/);
  assert.match(contracts.validateRollback(
    records.rollback, records.killSwitch, options(records.registry),
  ).reason, /Kill switch blocks rollback/);
  records.killSwitch.stops = records.killSwitch.stops.filter((item) => item !== "rollback");
  assert.match(contracts.validateKillSwitch(records.killSwitch).reason, /every required/);
});

test("kill switch has no broad rollback boolean bypass", () => {
  const records = candidateRecords();
  setKillSwitchActivated(records.killSwitch, true);
  assert.match(contracts.validateRollback(
    records.rollback,
    records.killSwitch,
    { ...options(records.registry), recoveryAllowed: true, recovery: true },
  ).reason, /Kill switch blocks rollback/);
  assert.equal(contracts.validateRecoveryException(
    records.rollback,
    records.killSwitch,
    { ...options(records.registry), recoveryAllowed: true },
  ).valid, false);
});

test("recovery exception requires an independently verified exact approval and baseline", () => {
  const fixture = recoveryFixture();
  const result = contracts.validateRecoveryException(
    fixture.request,
    fixture.killSwitch,
    fixture.options,
  );
  assert.equal(result.valid, true);

  const independentlyDenied = recoveryFixture();
  assert.match(contracts.validateRecoveryException(
    independentlyDenied.request,
    independentlyDenied.killSwitch,
    { ...independentlyDenied.options, verifier: () => false },
  ).reason, /verification failed/);

  const candidate = recoveryFixture();
  candidate.options.recoveryApproval.candidate = {
    generation: "generation-candidate-001",
    payloadChecksum: "c".repeat(64),
  };
  resignRecoveryApproval(candidate.options.recoveryApproval);
  assert.match(contracts.validateRecoveryException(
    candidate.request,
    candidate.killSwitch,
    candidate.options,
  ).reason, /cannot authorize a candidate/);

  const authority = recoveryFixture();
  authority.options.recoveryApproval.actor.authority = "Candidate Operator";
  resignRecoveryApproval(authority.options.recoveryApproval);
  assert.match(contracts.validateRecoveryException(
    authority.request,
    authority.killSwitch,
    authority.options,
  ).reason, /not authorized/);
});

test("recovery exception rejects scope baseline health and operation tampering", () => {
  const cases = [
    ["scope", (fixture) => {
      fixture.options.recoveryApproval.scope.workspaceId = "workspace.other";
    }, /exactly bind/],
    ["baseline checksum", (fixture) => {
      fixture.options.recoveryApproval.baseline.checksum = "d".repeat(64);
    }, /exactly bind/],
    ["baseline lineage", (fixture) => {
      fixture.options.recoveryApproval.baseline.lineageChecksum = "e".repeat(64);
    }, /exactly bind/],
    ["health checksum", (fixture) => {
      fixture.options.recoveryApproval.health.checksum = "f".repeat(64);
    }, /exactly bind/],
    ["health verification", (fixture) => {
      fixture.options.recoveryApproval.health.verified = false;
    }, /health/],
    ["operation purpose", (fixture) => {
      fixture.options.recoveryApproval.purpose = "rollback";
      fixture.options.recoveryApproval.actor.role = "management-rollback";
    }, /exactly bind/],
    ["release", (fixture) => {
      fixture.options.recoveryApproval.release.releaseId = "release-other";
    }, /exactly bind/],
    ["snapshot", (fixture) => {
      fixture.options.recoveryApproval.baseline.snapshotId = "snapshot-other";
    }, /exactly bind/],
  ];
  for (const [name, tamper, reason] of cases) {
    const fixture = recoveryFixture();
    tamper(fixture);
    resignRecoveryApproval(fixture.options.recoveryApproval);
    assert.match(
      contracts.validateRecoveryException(
        fixture.request,
        fixture.killSwitch,
        fixture.options,
      ).reason,
      reason,
      name,
    );
  }

  const requestChecksum = recoveryFixture();
  requestChecksum.request.checksum = "a".repeat(64);
  assert.match(contracts.validateRecoveryException(
    requestChecksum.request,
    requestChecksum.killSwitch,
    requestChecksum.options,
  ).reason, /exact verified baseline/);

  const invalidOperation = recoveryFixture();
  invalidOperation.request.operation = "rollback";
  assert.match(contracts.validateRecoveryException(
    invalidOperation.request,
    invalidOperation.killSwitch,
    invalidOperation.options,
  ).reason, /separately constrained verified-baseline operation/);
});

test("activation decisions are immutable, replay-safe, and idempotent", () => {
  const records = candidateRecords();
  const first = contracts.createActivationDecision({
    ...records,
    options: options(records.registry),
  });
  assert.equal(first.valid, true);
  assert.equal(first.replayed, false);
  assert.equal(first.decision.executionRequested, false);
  assert.ok(Object.isFrozen(first.decision));
  const replay = contracts.createActivationDecision({
    ...records,
    existingDecision: first.decision,
    options: options(records.registry),
  });
  assert.equal(replay.valid, true);
  assert.equal(replay.replayed, true);
  assert.deepEqual(replay.decision, first.decision);
  assert.throws(() => {
    first.decision.state = "rejected";
  }, TypeError);

  const forgedDecision = { ...first.decision, state: "executed", liveMutation: true };
  assert.match(contracts.createActivationDecision({
    ...records,
    existingDecision: forgedDecision,
    options: options(records.registry),
  }).reason, /stale, tampered/);

  setKillSwitchActivated(records.killSwitch, true);
  const policyChangedReplay = contracts.createActivationDecision({
    ...records,
    existingDecision: first.decision,
    options: options(records.registry),
  });
  assert.equal(policyChangedReplay.valid, true);
  assert.equal(policyChangedReplay.replayed, true);
  assert.deepEqual(policyChangedReplay.decision, first.decision);
  setKillSwitchActivated(records.killSwitch, false);

  records.request.diffRef = "audit://diff/different";
  assert.match(contracts.createActivationDecision({
    ...records,
    existingDecision: first.decision,
    options: options(records.registry),
  }).reason, /conflicts/);
});

test("kill-switch state rejects stale authoritative revisions", () => {
  const records = candidateRecords();
  assert.equal(contracts.validateKillSwitch(
    records.killSwitch, options(records.registry),
  ).valid, true);
  assert.match(contracts.validateKillSwitch(
    records.killSwitch, options(records.registry, 1),
  ).reason, /authoritative current revision/);
});

test("human approval signature binds the complete activation authorization envelope", () => {
  const records = candidateRecords();
  assert.equal(contracts.verifyApprovalSignature(
    records.request, options(records.registry),
  ).valid, true);

  const tampered = structuredClone(records);
  tampered.request.evidence.dataset.version = "different-dataset";
  assert.match(contracts.validateActivationRequest(
    tampered.request, tampered.release, tampered.snapshot, tampered.killSwitch,
    options(tampered.registry),
  ).reason, /signed release authorization/);

  const revoked = structuredClone(records);
  revoked.registry.keys.find((key) => key.keyId === "human-approval-key-v1").state = "revoked";
  revoked.registry.keys.find(
    (key) => key.keyId === "human-approval-key-v1",
  ).revokedAt = "2026-12-19T21:00:00.000Z";
  assert.match(contracts.verifyApprovalSignature(
    revoked.request, options(revoked.registry),
  ).reason, /revoked/);

  const wrongSubject = structuredClone(records);
  wrongSubject.registry.keys.find(
    (key) => key.keyId === "human-approval-key-v1",
  ).subjectId = "human-approver-002";
  assert.match(contracts.verifyApprovalSignature(
    wrongSubject.request, options(wrongSubject.registry),
  ).reason, /exact approver and scope/);
});

test("state transitions never expose execution or rolled-back states", () => {
  const records = candidateRecords();
  const transition = contracts.transitionActivationRequest(
    records.request,
    "validated",
    {
      actorId: "management-validator-001",
      actorRole: "management-validator",
      tenantId: records.request.tenantId,
      workspaceId: records.request.workspaceId,
      decidedAt: "2026-12-20T00:00:00.000Z",
      release: records.release,
      snapshot: records.snapshot,
      killSwitch: records.killSwitch,
      options: options(records.registry),
    },
  );
  assert.equal(transition.valid, true);
  assert.equal(transition.state.liveMutation, false);
  assert.ok(Object.isFrozen(transition.state));
  assert.ok(Object.isFrozen(transition.state.decision));
  assert.match(contracts.transitionActivationRequest(
    transition.state, "executed", {
      actorId: "management-validator-001",
      actorRole: "management-validator",
      tenantId: records.request.tenantId,
      workspaceId: records.request.workspaceId,
      decidedAt: "2026-12-20T00:00:00.000Z",
    },
  ).reason, /Invalid activation transition/);
  assert.match(contracts.transitionActivationRequest(
    records.request, "validated", {
      actorId: "management-validator-001",
      actorRole: "management-validator",
      tenantId: records.request.tenantId,
      workspaceId: records.request.workspaceId,
      decidedAt: "2026-12-20T00:00:00.000Z",
    },
  ).reason, /cannot transition to validated/);
});

test("Management owns candidate activation-request and rollback production", () => {
  const records = candidateRecords();
  const rollback = contracts.createRollbackContract(records.rollback);
  assert.equal(rollback.valid, true);
  assert.equal(rollback.contract.restoreOwner, "Aro Management");
  assert.equal(rollback.contract.executionRequested, false);
  assert.ok(Object.isFrozen(rollback.contract.smokePlan.steps));

  const request = contracts.createActivationRequest(records.request);
  assert.equal(request.valid, true);
  assert.equal(request.request.state, "pending");
  assert.equal(request.request.liveMutation, false);
  assert.ok(Object.isFrozen(request.request.evidence));

  const wrongAtomicScope = {
    ...records.rollback,
    atomicScope: "workspace.other",
  };
  assert.match(
    contracts.createRollbackContract(wrongAtomicScope).reason,
    /exact-scope/,
  );
  const duplicateSmokeSteps = {
    ...records.rollback,
    smokePlan: {
      ...records.rollback.smokePlan,
      steps: ["verify-routing-health", "verify-routing-health"],
    },
  };
  assert.match(
    contracts.createRollbackContract(duplicateSmokeSteps).reason,
    /ordered, non-empty, unique/,
  );
  const malformedNested = structuredClone(records.request);
  malformedNested.signature = {};
  malformedNested.approver.signature = {};
  malformedNested.rollback.executionRequested = true;
  assert.equal(contracts.createActivationRequest(malformedNested).valid, false);
  const incompleteSnapshot = structuredClone(records.request);
  incompleteSnapshot.previousSnapshot = {
    snapshotId: records.request.previousSnapshot.snapshotId,
    checksum: records.request.previousSnapshot.checksum,
  };
  assert.equal(contracts.createActivationRequest(incompleteSnapshot).valid, false);
});

test("release contracts optionally fail closed through injected operational safety", () => {
  const records = candidateRecords();
  const blocked = contracts.validateActivationRequest(
    records.request,
    records.release,
    records.snapshot,
    records.killSwitch,
    {
      ...options(records.registry),
      operationalSafety(operation, evidence) {
        assert.equal(operation, "activate");
        assert.equal(evidence.release.releaseId, records.release.releaseId);
        return { valid: false, reason: "Operational safety blocked." };
      },
    },
  );
  assert.match(blocked.reason, /Operational safety blocked/);
});

test("telemetry and drift remain evidence-only", () => {
  const records = candidateRecords();
  const stateOptions = {
    ...options(records.registry),
    release: records.release,
  };
  assert.equal(contracts.validateTelemetry({
    ...scope, recordType: "telemetry",
    releaseId: records.release.releaseId, resourceId: "agent:Aro",
    metrics: { latencyMs: 12 }, observedAt: "2026-12-20T00:00:00.000Z",
    liveMutation: false,
  }, stateOptions).valid, true);
  assert.equal(contracts.validateDrift({
    ...scope, recordType: "drift",
    releaseId: records.release.releaseId, resourceId: "agent:Aro",
    observedAt: "2026-12-20T00:00:00.000Z", state: "drift",
    liveMutation: false,
  }, stateOptions).valid, true);
  assert.match(contracts.validateTelemetry({
    ...scope, actorRole: "management-validator", recordType: "telemetry",
    releaseId: "release-001", resourceId: "agent:Aro",
    metrics: { latencyMs: 12 }, observedAt: "2026-12-20T00:00:00.000Z",
    liveMutation: false,
  }, stateOptions).reason, /privacy-minimized/);
  assert.match(contracts.validateTelemetry({
    ...scope, recordType: "telemetry",
    releaseId: records.release.releaseId, resourceId: "agent:Aro",
    metrics: { rawMemory: "secret memory" },
    observedAt: "2026-12-20T00:00:00.000Z",
    liveMutation: false,
  }, stateOptions).reason, /privacy-minimized/);
  assert.match(contracts.validateTelemetry({
    ...scope, recordType: "telemetry",
    releaseId: records.release.releaseId, resourceId: "agent:Aro",
    metrics: { latencyMs: 12 }, rawMemory: "secret memory",
    observedAt: "2026-12-20T00:00:00.000Z",
    liveMutation: false,
  }, stateOptions).reason, /privacy-minimized/);
});

test("Phase 4 MCP and workspace-memory evidence remains scoped and non-activating", () => {
  const scope = {
    contractVersion: "1.0.0",
    tenantId: "tenant.phase4",
    workspaceId: "workspace.phase4",
    environmentId: "environment.phase4",
    actorId: "evolution-phase4",
    actorRole: "evolution-mcp",
    requestId: "phase4-evidence-001",
  };
  const mcp = {
    ...scope,
    mcpCredentialId: "mcp-credential-001",
    state: "disabled",
    credentialRef: "opaque://mcp/credential-001",
    allowlistRef: "audit://mcp/allowlist-001",
    secretValueExcluded: true,
    liveMutation: false,
    activation: false,
  };
  const memory = {
    ...scope,
    actorId: "evolution-memory",
    actorRole: "evolution-memory",
    memoryId: "memory-001",
    state: "active",
    consentRef: "audit://memory/consent-001",
    provenanceRef: "audit://memory/provenance-001",
    expiresAt: "2027-01-19T13:19:06Z",
    persistence: "none",
    sessionEndTransient: true,
    contentExcluded: true,
    liveMutation: false,
    activation: false,
  };
  const audit = {
    ...scope,
    actorId: "evolution-mcp",
    actorRole: "evolution-mcp",
    serverId: "local-tools",
    toolName: "read",
    transport: "stdio",
    outcome: "success",
    argsRef: "audit://mcp/args/read-001",
    liveMutation: false,
    activation: false,
  };
  assert.equal(contracts.validatePhase4Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    mcpCredentialReferences: [mcp],
    memoryRecords: [memory],
    mcpCallAudits: [audit],
  }).valid, true);
  assert.match(contracts.validateMcpCredentialReference({
    ...mcp,
    credentialRef: "secret-ref:tenant-b.workspace-b.local-tools",
    tenantId: "tenant-b",
  }).reason, /tenant|workspace|exact-scope|opaque|supported/);
  assert.match(contracts.validateMcpCredentialReference({
    ...mcp,
    tenantId: "tenant-a",
    workspaceId: "workspace-a",
    credentialRef: "secret-ref:tenant-a.workspace-b.workspace-a.x",
  }).reason, /exact tenant and workspace scope/);
  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord({
    ...memory,
    contentExcluded: false,
  }).reason, /exact scope|lifecycle|consent|retention/);
  assert.match(contracts.validateMcpCallAudit({
    ...audit,
    secretRef: "secret-ref:tenant.phase4.workspace.phase4.local-tools",
  }).reason, /secret-bearing|credential|raw argument|secret/);

  const omittedMcpLiveMutation = { ...mcp };
  delete omittedMcpLiveMutation.liveMutation;
  assert.match(contracts.validateMcpCredentialReference(omittedMcpLiveMutation).reason, /non-activating/);
  const omittedMcpActivation = { ...mcp };
  delete omittedMcpActivation.activation;
  assert.match(contracts.validateMcpCredentialReference(omittedMcpActivation).reason, /non-activating/);
  const omittedMemoryActivation = { ...memory };
  delete omittedMemoryActivation.activation;
  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord(omittedMemoryActivation).reason, /retention|lifecycle|consent/);

  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord({
    ...memory,
    ttlMs: 31 * 24 * 60 * 60 * 1000,
  }).reason, /30-day maximum/);
  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord({
    ...memory,
    secretValue: "do-not-store",
  }).reason, /secret-bearing|secret|field/);
  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord({
    ...memory,
    api_key: "do-not-store",
  }).reason, /secret-bearing|secret|field/);
  assert.match(contracts.validateWorkspaceMemoryLifecycleRecord({
    ...memory,
    provenanceRef: "audit://memory/password=super-secret",
  }).reason, /secret-bearing|secret|text/);
  assert.match(contracts.validateMcpCallAudit({
    ...audit,
    reason: "execution threw password=super-secret",
  }).reason, /secret-bearing|secret|text|credential/);
  assert.equal(contracts.validatePhase4Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    mcpCredentialReferences: [{ ...mcp, requestId: "phase4-evidence-other" }],
    memoryRecords: [memory],
    mcpCallAudits: [audit],
  }).valid, false);
});

test("Phase 5 knowledge and fine-tuning evidence is isolated and non-promoting", () => {
  const scope = {
    contractVersion: "1.0.0",
    tenantId: "tenant.phase5",
    workspaceId: "workspace.phase5",
    environmentId: "environment.phase5",
    actorId: "evolution-phase5",
    actorRole: "evolution-knowledge",
    requestId: "phase5-evidence-001",
  };
  const knowledge = {
    ...scope,
    knowledgeId: "knowledge-001",
    recordId: "knowledge-001",
    state: "contributed",
    sourceRef: "audit://knowledge/source-001",
    provenanceRef: "audit://knowledge/provenance-001",
    tenantAllowlistRef: "audit://knowledge/allowlist-001",
    contentRef: "audit://knowledge/content-001",
    classification: "sanitized",
    withdrawalRef: null,
    withdrawn: false,
    cacheInvalidated: false,
    rawSourceExcluded: true,
    redacted: true,
    liveMutation: false,
    activation: false,
  };
  const candidate = {
    ...scope,
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    candidateId: "candidate-001",
    state: "inactive",
    datasetManifestRef: "audit://dataset/manifest-001",
    datasetChecksum: "a".repeat(64),
    manifestChecksumRef: "audit://dataset/checksum-001",
    consentRef: "audit://dataset/consent-001",
    baselineRef: "audit://evaluation/baseline-001",
    heldOutRef: "audit://evaluation/held-out-001",
    artifactRef: "audit://artifact/candidate-001",
    tenantAllowlist: ["tenant.phase5"],
    baselinePassed: true,
    heldOutPassed: true,
    isolated: true,
    killSwitch: "armed",
    promotionAllowed: false,
    executionRequested: false,
    liveRoutingMutationAllowed: false,
    liveMutation: false,
    activation: false,
    selfPromotion: false,
  };

  assert.equal(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [knowledge],
    fineTuningCandidates: [candidate],
  }).valid, true);
  assert.match(contracts.validateSanitizedKnowledgeExchangeRecord({
    ...knowledge,
    rawSourceExcluded: false,
  }).reason, /exact scope|provenance|redaction|allowlist/);
  assert.match(contracts.validateFineTuningCandidateRecord({
    ...candidate,
    heldOutPassed: false,
  }).reason, /isolated lineage|passing evaluation|candidate-only/);
  assert.match(contracts.validateFineTuningCandidateRecord({
    ...candidate,
    liveRoutingMutationAllowed: true,
  }).reason, /candidate-only|candidate|lineage/);
  assert.match(contracts.validateFineTuningCandidateRecord({
    ...candidate,
    tenantAllowlist: [],
  }).reason, /tenant|allowlist/);
  assert.equal(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [{ ...knowledge, tenantId: "tenant.other" }],
    fineTuningCandidates: [candidate],
  }).valid, false);
  assert.match(contracts.validateSanitizedKnowledgeExchangeRecord({
    ...knowledge,
    secretValue: "do-not-store",
  }).reason, /secret-bearing|secret|field|exact|scope|redaction|allowlist/);
  assert.match(contracts.validateSanitizedKnowledgeExchangeRecord({
    ...knowledge,
    state: "withdrawn",
    withdrawn: true,
    cacheInvalidated: false,
    withdrawalRef: "audit://knowledge/withdrawal-001",
  }).reason, /cacheInvalidated|withdrawal|withdrawn|consistent/);
  assert.match(contracts.validateSanitizedKnowledgeExchangeRecord({
    ...knowledge,
    state: "contributed",
    withdrawn: true,
    cacheInvalidated: true,
    withdrawalRef: "audit://knowledge/withdrawal-001",
  }).reason, /withdrawn|state|cache|disagree/);
  assert.match(contracts.validateSanitizedKnowledgeExchangeRecord({
    ...knowledge,
    training: false,
  }).reason, /unsupported|exact|field|schema/);
  assert.match(contracts.validateFineTuningCandidateRecord({
    ...candidate,
    publish: false,
  }).reason, /unsupported|exact|field|schema|lacks|candidate|isolated|lineage/);
  assert.match(contracts.validateFineTuningCandidateRecord({
    ...candidate,
    baselineRef: "",
  }).reason, /isolated lineage|passing evaluation|candidate-only/);
  assert.equal(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [],
    fineTuningCandidates: [],
  }).valid, false);
  assert.match(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [{ ...knowledge, knowledgeId: "knowledge-other", recordId: "knowledge-001" }],
    fineTuningCandidates: [candidate],
  }).reason, /knowledgeId|recordId|equal/);
  assert.match(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [knowledge, { ...knowledge }],
    fineTuningCandidates: [candidate],
  }).reason, /Duplicate knowledge ID/);
  assert.match(contracts.validatePhase5Evidence({
    ...scope,
    liveMutation: false,
    activation: false,
    knowledgeRecords: [knowledge],
    fineTuningCandidates: [candidate, { ...candidate }],
  }).reason, /Duplicate candidate ID/);
});

test("P5 sandbox validators are exported as pure candidate-only Management contracts", () => {
  assert.equal(typeof contracts.validateMcpSandboxEvidence, "function");
  assert.equal(typeof contracts.validateMcpSecretResolutionEvidence, "function");
  assert.equal(typeof contracts.validateP5SandboxEvidence, "function");
  assert.equal(contracts.validateP5SandboxEvidence({
    unsupported: true,
    mcpSandboxEvidence: [],
  }).valid, false);
});
