const { createHash } = require("node:crypto");
const governance = require("./governanceContracts.js");
const {
  createEvolutionApprovalTrustValidator,
} = require("./evolutionApprovalTrust.js");
const {
  validateEvolutionBaselineSnapshot,
} = require("./evolutionBaselineSnapshot.js");

const CONTRACT_VERSION = "1.0.0";
const TRUST_MAX_DAYS = 180;
const REVALIDATION_DAYS = 30;
const CANARY_DURATION_HOURS = 24;
const KILL_SWITCH_MAX_AGE_SECONDS = 300;
const MEMORY_MAX_TTL_MS = 30 * 24 * 60 * 60 * 1000;
const MEMORY_STATES = Object.freeze([
  "active",
  "withdrawn",
  "deleted",
  "expired",
]);
const ACTIVATION_TRANSITIONS = Object.freeze({
  pending: Object.freeze(["validated", "rejected"]),
  validated: Object.freeze(["rejected"]),
  rejected: Object.freeze([]),
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function auditRef(value) {
  return nonBlank(value) && value.startsWith("audit://");
}

function immutableAuditRef(value) {
  return nonBlank(value)
    && /^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value);
}

function sha256(value) {
  return typeof value === "string" && /^[a-f0-9]{64}$/i.test(value);
}

function validDate(value) {
  return nonBlank(value) && Number.isFinite(Date.parse(value));
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

function digest(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function invalid(reason) {
  return { valid: false, reason };
}

function valid() {
  return { valid: true, reason: null };
}

function validateInjectedOperationalSafety(operation, evidence, options = {}) {
  const injected = options.operationalSafety;
  if (injected === undefined) return valid();
  let result;
  try {
    if (typeof injected === "function") {
      result = injected(operation, evidence, options);
    } else if (isRecord(injected)
        && typeof injected.validateOperation === "function") {
      result = injected.validateOperation(operation, evidence, options);
    } else {
      return invalid("Operational safety interface is invalid.");
    }
  } catch (error) {
    return invalid(`Operational safety validation failed safely: ${error.message}`);
  }
  if (!isRecord(result) || typeof result.then === "function"
      || result.valid !== true) {
    return invalid(result?.reason || "Operational safety validation blocked the operation.");
  }
  return valid();
}

function validateScope(record) {
  return governance.isCompatibleContractVersion(record?.contractVersion)
    && governance.validateCanonicalScope(record, { requestIdentity: true }).valid;
}

function sameScope(left, right) {
  return left?.tenantId === right?.tenantId &&
    left?.workspaceId === right?.workspaceId &&
    left?.environmentId === right?.environmentId;
}

function releasePayload(release) {
  const { signature, bundleChecksum, payloadDigest, ...payload } = release;
  return payload;
}

function validateTrustRegistry(registry) {
  if (!isRecord(registry) || !Array.isArray(registry.keys) || registry.keys.length === 0) {
    return invalid("Trust registry must contain a non-empty key list.");
  }
  const ids = new Set();
  for (const key of registry.keys) {
    if (!isRecord(key) || !nonBlank(key.keyId) || ids.has(key.keyId)
        || !nonBlank(key.algorithm)
        || !["release-signing", "human-approval", "kill-switch-state"].includes(key.purpose)
        || !["active", "rotated", "revoked"].includes(key.state)
        || !validDate(key.validFrom) || !validDate(key.validUntil)
        || Date.parse(key.validUntil) <= Date.parse(key.validFrom)
        || (key.state === "rotated" && (!validDate(key.rotatedAt)
          || Date.parse(key.rotatedAt) < Date.parse(key.validFrom)
          || Date.parse(key.rotatedAt) > Date.parse(key.validUntil)
          || !nonBlank(key.successorKeyId)))
        || (key.state === "revoked" && (!validDate(key.revokedAt)
          || Date.parse(key.revokedAt) < Date.parse(key.validFrom)
          || Date.parse(key.revokedAt) > Date.parse(key.validUntil)))
        || !nonBlank(key.subjectId) || !nonBlank(key.tenantId)
        || !nonBlank(key.workspaceId)) {
      return invalid("Trust registry contains invalid, duplicate, revoked, or rotated key metadata.");
    }
    ids.add(key.keyId);
  }
  for (const key of registry.keys) {
    if (key.successorKeyId && !ids.has(key.successorKeyId)) {
      return invalid("Trust registry rotation references an unknown successor.");
    }
    if (key.successorKeyId) {
      const successor = registry.keys.find((candidate) =>
        candidate.keyId === key.successorKeyId);
      if (key.state !== "rotated" || successor.state !== "active"
          || successor.purpose !== key.purpose || successor.algorithm !== key.algorithm
          || Date.parse(successor.validFrom) > Date.parse(key.rotatedAt)) {
        return invalid("Trust registry rotation successor is invalid or outside its boundary.");
      }
    }
  }
  return valid();
}

function verifyReleaseSignature(release, registry, verifier, now = new Date()) {
  const registryResult = validateTrustRegistry(registry);
  if (!registryResult.valid) return registryResult;
  if (typeof verifier !== "function") return invalid("Signature verifier is required and must be injected.");
  if (!validateScope(release) || release.actorRole !== "evolution-producer") {
    return invalid("Signed release lacks a supported correlated envelope.");
  }
  const signature = release.signature;
  if (!isRecord(signature) || signature.owner !== "Aro Evolution"
      || signature.backend !== "KMS/HSM" || signature.state !== "signed"
      || signature.trustMaxDays !== TRUST_MAX_DAYS
      || signature.revalidationDays !== REVALIDATION_DAYS
      || signature.revocationRequired !== true
      || !nonBlank(signature.algorithm) || !nonBlank(signature.keyId)
      || !nonBlank(signature.value) || !auditRef(signature.signatureRef)
      || !validDate(signature.signedAt) || !sha256(signature.payloadDigest)) {
    return invalid("Signed release signature evidence is incomplete or violates trust policy.");
  }
  const computedDigest = digest(releasePayload(release));
  if (computedDigest !== release.payloadDigest || computedDigest !== signature.payloadDigest) {
    return invalid("Release signature or bundle payload digest does not match canonical content.");
  }
  const withoutChecksum = { ...release, bundleChecksum: undefined };
  if (!sha256(release.bundleChecksum) || digest(withoutChecksum) !== release.bundleChecksum) {
    return invalid("Release bundle checksum is invalid.");
  }
  const key = registry.keys.find((candidate) => candidate.keyId === signature.keyId);
  if (!key) return invalid("Signature key is not in the trust registry.");
  if (key.purpose !== "release-signing") {
    return invalid("Signature key does not have release-signing purpose.");
  }
  if (key.subjectId !== release.actorId || key.tenantId !== release.tenantId
      || key.workspaceId !== release.workspaceId) {
    return invalid("Release signing key is not trusted for the exact producer and scope.");
  }
  if (key.state === "revoked") return invalid("Signature key is revoked.");
  if (key.algorithm !== signature.algorithm) return invalid("Signature algorithm does not match trust registry.");
  const signedAt = Date.parse(signature.signedAt);
  const nowMs = now instanceof Date ? now.getTime() : Date.parse(now);
  if (!Number.isFinite(nowMs) || signedAt > nowMs || signedAt < Date.parse(key.validFrom)
      || signedAt > Date.parse(key.validUntil) || nowMs < Date.parse(key.validFrom)
      || nowMs > Date.parse(key.validUntil)
      || nowMs - signedAt > TRUST_MAX_DAYS * 86400000) {
    return invalid("Signature is outside its key or 180-day trust window.");
  }
  if (key.state === "rotated" && signedAt > Date.parse(key.rotatedAt)) {
    return invalid("Rotated signature key cannot sign after its rotation boundary.");
  }
  let verification;
  try {
    verification = verifier({
      algorithm: signature.algorithm,
      key,
      signature: signature.value,
      payloadDigest: signature.payloadDigest,
      release,
    });
  } catch (error) {
    return invalid(`Signature verifier failed safely: ${error.message}`);
  }
  if (verification === true || verification?.valid === true) return valid();
  return invalid(verification?.reason || "Cryptographic signature verification failed.");
}

function validateSignedRelease(release, options = {}) {
  if (!isRecord(release)) return invalid("Signed release must be a record.");
  if (release.state !== "signed" || !nonBlank(release.releaseId)
      || !auditRef(release.diffRef)
      || !Array.isArray(release.artifactRefs) || release.artifactRefs.length === 0
      || !release.artifactRefs.every(auditRef)
      || !Array.isArray(release.sourceCommitRefs) || release.sourceCommitRefs.length === 0
      || !release.sourceCommitRefs.every(nonBlank)
      || !Array.isArray(release.proposalIds) || release.proposalIds.length === 0
      || !release.proposalIds.every(nonBlank)
      || release.activationAuthority !== "Aro Management"
      || release.liveMutation !== false) {
    return invalid("Signed release is incomplete or claims live authority.");
  }
  if (!isRecord(release.authorization) || Object.keys(release.authorization).length === 0
      || !isRecord(release.authorization.evidence)
      || Object.keys(release.authorization.evidence).length === 0
      || !isRecord(release.authorization.approver)
      || Object.keys(release.authorization.approver).length === 0
      || !isRecord(release.authorization.rollback)
      || Object.keys(release.authorization.rollback).length === 0) {
    return invalid("Signed release must bind complete activation authorization evidence.");
  }
  if (!isRecord(release.previousSnapshot) || !nonBlank(release.previousSnapshot.snapshotId)
      || !sha256(release.previousSnapshot.checksum)
      || !sha256(release.previousSnapshot.lineageChecksum)
      || release.previousSnapshot.producerActorId !== release.actorId
      || release.previousSnapshot.producerRequestId !== release.requestId) {
    return invalid("Signed release must identify exactly one checksum-bound previous snapshot.");
  }
  return verifyReleaseSignature(
    release,
    options.trustRegistry,
    options.verifier,
    options.now,
  );
}

function validateSnapshotLineage(snapshot, expectedPreviousSnapshot) {
  if (!validateScope(snapshot) || snapshot.actorRole !== "evolution-producer") {
    return invalid("Snapshot lacks a supported correlated envelope.");
  }
  if (!nonBlank(snapshot.snapshotId) || !nonBlank(snapshot.releaseId)
      || !sha256(snapshot.contentsChecksum) || snapshot.checksumAlgorithm !== "SHA-256"
      || !sha256(snapshot.lineageChecksum) || snapshot.createdBy !== "Aro Evolution"
      || snapshot.restoreOwner !== "Aro Management" || snapshot.liveMutation !== false
      || snapshot.state !== "checksum_verified") {
    return invalid("Snapshot lacks verified checksum, lineage, or ownership evidence.");
  }
  if (!isRecord(snapshot.previousSnapshot) || !nonBlank(snapshot.previousSnapshot.snapshotId)
      || !sha256(snapshot.previousSnapshot.checksum)
      || !Array.isArray(snapshot.lineage) || snapshot.lineage.length < 2) {
    return invalid("Snapshot lineage must terminate at the verified parent and current snapshot.");
  }
  if (!snapshot.lineage.every((id) =>
    typeof id === "string" && id.trim().length > 0)) {
    return invalid("Snapshot lineage contains empty, blank, or non-string ancestry entries.");
  }
  if (snapshot.lineage.at(-2) !== snapshot.previousSnapshot.snapshotId
      || snapshot.lineage.at(-1) !== snapshot.snapshotId) {
    return invalid("Snapshot lineage must terminate at the verified parent and current snapshot.");
  }
  if (new Set(snapshot.lineage).size !== snapshot.lineage.length) {
    return invalid("Snapshot lineage contains a duplicate identity.");
  }
  const lineageChecksum = createHash("sha256")
    .update(canonicalJson({
      previousSnapshotChecksum: snapshot.previousSnapshot.checksum,
      contentsChecksum: snapshot.contentsChecksum,
      lineage: snapshot.lineage,
    }))
    .digest("hex");
  if (snapshot.lineageChecksum !== lineageChecksum) return invalid("Snapshot checksum lineage is invalid.");
  if (expectedPreviousSnapshot && (
    snapshot.snapshotId !== expectedPreviousSnapshot.snapshotId ||
    snapshot.contentsChecksum !== expectedPreviousSnapshot.checksum ||
    snapshot.lineageChecksum !== expectedPreviousSnapshot.lineageChecksum ||
    snapshot.actorId !== expectedPreviousSnapshot.producerActorId ||
    snapshot.requestId !== expectedPreviousSnapshot.producerRequestId
  )) {
    return invalid("Snapshot does not match the exact prior snapshot required by the release.");
  }
  return valid();
}

function nonEmptyMetricRecord(value) {
  return isRecord(value) && Object.keys(value).length > 0 &&
    Object.values(value).every((metric) =>
      typeof metric === "number" && Number.isFinite(metric) ||
      typeof metric === "boolean" ||
      typeof metric === "string" && nonBlank(metric));
}

function cloneRecord(value) {
  return isRecord(value) ? JSON.parse(JSON.stringify(value)) : value;
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function isDeepFrozen(value) {
  if (!isRecord(value) && !Array.isArray(value)) return true;
  if (!Object.isFrozen(value)) return false;
  return Object.values(value).every(isDeepFrozen);
}

function hasOnlyKeys(value, allowedKeys) {
  return isRecord(value) && Object.keys(value).every((key) => allowedKeys.includes(key));
}

function validateEvidence(evidence) {
  if (!isRecord(evidence)) return invalid("Activation evidence is required.");
  if (!nonEmptyMetricRecord(evidence.baselineMetrics)
      || !nonEmptyMetricRecord(evidence.candidateMetrics)) {
    return invalid("Baseline and candidate metrics must contain concrete values.");
  }
  if (!isRecord(evidence.dataset) || !nonBlank(evidence.dataset.version)
      || !auditRef(evidence.dataset.manifestRef)) {
    return invalid("Evaluation dataset version and immutable manifest are required.");
  }
  if (!isRecord(evidence.heldOut) || !auditRef(evidence.heldOut.evidenceRef)
      || evidence.heldOut.passed !== true) {
    return invalid("Held-out evidence must be immutable and passing.");
  }
  if (!isRecord(evidence.securityPrivacy)
      || !auditRef(evidence.securityPrivacy.securityRef)
      || !auditRef(evidence.securityPrivacy.privacyRef)
      || evidence.securityPrivacy.passed !== true) {
    return invalid("Security and privacy evidence must be immutable and passing.");
  }
  return valid();
}

function approvalPayload(request) {
  const { signature, ...approver } = request.approver;
  return {
    contractVersion: request.contractVersion,
    tenantId: request.tenantId,
    workspaceId: request.workspaceId,
    releaseId: request.releaseId,
    activationRequestId: request.activationRequestId,
    target: request.target,
    diffRef: request.diffRef,
    evidence: request.evidence,
    approver,
    previousSnapshot: request.previousSnapshot,
    rollback: request.rollback,
    revalidationScheduleRef: request.revalidationScheduleRef,
    revalidationIntervalDays: request.revalidationIntervalDays,
  };
}

function verifyApprovalSignature(request, options = {}) {
  const signature = request.approver?.signature;
  if (!isRecord(signature) || signature.owner !== request.approver?.actorId
      || signature.backend !== "human-signature-verifier" || signature.state !== "signed"
      || !nonBlank(signature.algorithm) || !nonBlank(signature.keyId)
      || !nonBlank(signature.value) || !auditRef(signature.signatureRef)
      || !validDate(signature.signedAt) || signature.signedAt !== request.approver.approvedAt
      || !sha256(signature.payloadDigest)) {
    return invalid("Human approval signature evidence is incomplete.");
  }
  const registryResult = validateTrustRegistry(options.trustRegistry);
  if (!registryResult.valid) return registryResult;
  const key = options.trustRegistry.keys.find((candidate) =>
    candidate.keyId === signature.keyId);
  if (!key) return invalid("Human approval signing key is not in the trust registry.");
  if (key.purpose !== "human-approval" || key.state === "revoked"
      || key.algorithm !== signature.algorithm) {
    return invalid("Human approval signing key is revoked or has the wrong purpose or algorithm.");
  }
  if (key.subjectId !== request.approver.actorId
      || key.tenantId !== request.tenantId
      || key.workspaceId !== request.workspaceId) {
    return invalid("Human approval signing key is not trusted for the exact approver and scope.");
  }
  const signedAt = Date.parse(signature.signedAt);
  const currentTime = options.now === undefined ? new Date() : options.now;
  const nowMs = currentTime instanceof Date
    ? currentTime.getTime()
    : Date.parse(currentTime);
  if (!Number.isFinite(nowMs) || signedAt > nowMs
      || signedAt < Date.parse(key.validFrom) || signedAt > Date.parse(key.validUntil)
      || nowMs < Date.parse(key.validFrom) || nowMs > Date.parse(key.validUntil)
      || nowMs - signedAt > TRUST_MAX_DAYS * 86400000
      || key.state === "rotated" && signedAt > Date.parse(key.rotatedAt)) {
    return invalid("Human approval signature is outside its key or trust window.");
  }
  if (signature.payloadDigest !== digest(approvalPayload(request))) {
    return invalid("Human approval signature does not bind the complete activation envelope.");
  }
  if (typeof options.verifier !== "function") {
    return invalid("Signature verifier is required for human approval.");
  }
  let verification;
  try {
    verification = options.verifier({
      algorithm: signature.algorithm,
      key,
      signature: signature.value,
      payloadDigest: signature.payloadDigest,
      approval: approvalPayload(request),
    });
  } catch (error) {
    return invalid(`Human approval verifier failed safely: ${error.message}`);
  }
  if (verification === true || verification?.valid === true) return valid();
  return invalid(verification?.reason || "Human approval signature verification failed.");
}

function validateRollback(request, killSwitch, options = {}) {
  if (!validateScope(request) || request.actorRole !== "management-validator") {
    return invalid("Rollback lacks a supported correlated envelope.");
  }
  if (!nonBlank(request.releaseId) || !nonBlank(request.snapshotId)
      || !sha256(request.checksum) || !nonBlank(request.trigger)
      || typeof request.automaticRollback !== "boolean"
      || !nonBlank(request.atomicScope) || !auditRef(request.evidenceRef)
      || request.restoreOwner !== "Aro Management"
      || request.executionRequested !== false || request.liveMutation !== false
      || request.failureBehavior !== "disable_candidate_keep_baseline_active") {
    return invalid("Rollback contract lacks scope, checksum, trigger, ownership, or no-live-mutation guarantees.");
  }
  const plan = request.smokePlan;
  if (!isRecord(plan) || !Array.isArray(plan.steps) || plan.steps.length === 0
      || !plan.steps.every(nonBlank)
      || new Set(plan.steps).size !== plan.steps.length
      || !nonBlank(plan.timeout)
      || !auditRef(plan.evidenceRef)) {
    return invalid("Rollback smoke plan must contain ordered steps, a timeout, and evidence reference.");
  }
  const killResult = validateKillSwitch(killSwitch, options);
  if (!killResult.valid) return invalid("Current kill-switch state is required.");
  if (!sameScope(request, killSwitch)) return invalid("Rollback and kill-switch scope mismatch.");
  if (request.atomicScope !== request.workspaceId) {
    return invalid("Rollback atomic scope must exactly equal the correlated workspace.");
  }
  if (killSwitch.activated === true) {
    const recovery = validateRecoveryException(request, killSwitch, options);
    if (!recovery.valid) {
      return invalid(recovery.reason === "Recovery approval is not present."
        ? "Kill switch blocks rollback."
        : `Kill switch blocks normal rollback; recovery exception failed: ${recovery.reason}`);
    }
    return valid();
  }
  if (options.restoreEvidence !== undefined) {
    if (!isRecord(options.release)) {
      return invalid("Restore evidence requires authoritative approved release evidence.");
    }
    const releaseResult = validateSignedRelease(options.release, options);
    if (!releaseResult.valid) {
      return invalid(`Restore release validation failed: ${releaseResult.reason}`);
    }
    if (options.release.releaseId !== request.releaseId
        || !sameScope(options.release, request)) {
      return invalid("Restore evidence release is not bound to the rollback request.");
    }
    const restoreResult = governance.validateProposalLiveEvidence(
      options.restoreEvidence,
      true,
    );
    if (!restoreResult.valid) return restoreResult;
    if (!sameScope(options.restoreEvidence, request)
      || options.restoreEvidence.requestId !== request.requestId
      || options.restoreEvidence.proposalDigest !== options.release.payloadDigest) {
      return invalid("Restore evidence is not bound to the rollback request.");
    }
  }
  return valid();
}

function validateRecoveryException(request, killSwitch, options = {}) {
  if (!Object.hasOwn(options, "recoveryApproval")
      || !Object.hasOwn(options, "baselineSnapshot")) {
    return invalid("Recovery approval is not present.");
  }
  if (!isRecord(request)
      || request.operation !== "recovery-to-verified-baseline"
      || request.executionRequested !== false
      || request.liveMutation !== false
      || request.restoreOwner !== "Aro Management"
      || !nonBlank(request.releaseId)
      || !nonBlank(request.snapshotId)
      || !sha256(request.checksum)) {
    return invalid("Recovery operation is not the separately constrained verified-baseline operation.");
  }
  if (!nonBlank(options.recoveryActorId)) {
    return invalid("Recovery requires an exact independently approved actor.");
  }
  const baselineResult = validateEvolutionBaselineSnapshot(options.baselineSnapshot);
  if (!baselineResult.valid) return baselineResult;
  const baseline = options.baselineSnapshot;
  if (!sameScope(request, baseline.scope)
      || request.releaseId !== baseline.releaseId
      || request.snapshotId !== baseline.snapshotId
      || request.checksum !== baseline.checksum) {
    return invalid("Recovery approval does not identify the exact verified baseline.");
  }
  if (killSwitch.activated !== true || !sameScope(killSwitch, request)) {
    return invalid("Recovery exception is valid only under the exact scoped active kill switch.");
  }
  let trust;
  try {
    trust = createEvolutionApprovalTrustValidator({
      trustRegistry: options.trustRegistry,
      verifier: options.verifier,
      clock: options.clock,
    });
  } catch (error) {
    return invalid(error.message);
  }
  const expected = {
    purpose: "recovery-to-verified-baseline",
    scope: {
      tenantId: request.tenantId,
      workspaceId: request.workspaceId,
      environmentId: request.environmentId,
    },
    actorId: options.recoveryActorId,
    release: {
      releaseId: baseline.releaseId,
      modelId: baseline.modelId,
      payloadChecksum: baseline.payloadChecksum,
    },
    baseline: {
      snapshotId: baseline.snapshotId,
      checksum: baseline.checksum,
      lineageChecksum: baseline.lineageChecksum,
    },
    health: { checksum: baseline.healthChecksum },
  };
  const approval = trust.validate(options.recoveryApproval, expected);
  if (!approval.valid) return approval;
  if (options.recoveryEvidence === undefined) {
    return invalid("Recovery verification evidence is required.");
  }
  const evidence = governance.validateProposalLiveEvidence(options.recoveryEvidence, "recovery");
  if (!evidence.valid) return evidence;
  if (!sameScope(options.recoveryEvidence, request)
      || options.recoveryEvidence.requestId !== request.requestId
      || options.recoveryEvidence.proposalDigest !== baseline.payloadChecksum) {
    return invalid("Recovery evidence does not bind the exact request and verified baseline.");
  }
  return valid();
}

function validateKillSwitch(state, options = {}) {
  if (!validateScope(state) || state.actorRole !== "safety-operator"
      || state.authority !== "Safety Operator"
      || typeof state.activated !== "boolean"
      || state.liveMutation !== false
      || !Array.isArray(state.stops)
      || !Number.isSafeInteger(state.revision) || state.revision < 0
      || !validDate(state.issuedAt) || !isRecord(state.signature)) {
    return invalid("Kill-switch state is invalid.");
  }
  const required = [
    "proposal_activation",
    "canary_expansion",
    "fine_tuning_promotion",
    "mcp_activation",
    "cross_workspace_retrieval",
    "automatic_revalidation",
    "scheduled_revalidation",
    "rollback",
  ];
  if (!required.every((operation) => state.stops.includes(operation))) {
    return invalid("Kill switch does not block every required activation and recovery path.");
  }
  if (state.stops.length !== required.length) {
    return invalid("Kill switch contains unexpected blocked operations.");
  }
  if (!Number.isSafeInteger(options.expectedKillSwitchRevision)
      || state.revision !== options.expectedKillSwitchRevision) {
    return invalid("Kill-switch revision does not match the authoritative current revision.");
  }
  const signature = state.signature;
  if (signature.owner !== "Safety Operator"
      || signature.backend !== "safety-operator-signature-verifier"
      || signature.state !== "signed"
      || signature.signedAt !== state.issuedAt
      || !nonBlank(signature.algorithm) || !nonBlank(signature.keyId)
      || !nonBlank(signature.value) || !auditRef(signature.signatureRef)
      || !sha256(signature.payloadDigest)) {
    return invalid("Kill-switch signature evidence is incomplete.");
  }
  const registryResult = validateTrustRegistry(options.trustRegistry);
  if (!registryResult.valid) return registryResult;
  const key = options.trustRegistry.keys.find((candidate) =>
    candidate.keyId === signature.keyId);
  if (!key || key.purpose !== "kill-switch-state"
      || key.subjectId !== state.actorId || key.tenantId !== state.tenantId
      || key.workspaceId !== state.workspaceId || key.state === "revoked"
      || key.algorithm !== signature.algorithm) {
    return invalid("Kill-switch signing key is revoked or not trusted for the exact operator and scope.");
  }
  const currentTime = options.now === undefined ? new Date() : options.now;
  const nowMs = currentTime instanceof Date
    ? currentTime.getTime()
    : Date.parse(currentTime);
  const issuedAt = Date.parse(state.issuedAt);
  if (!Number.isFinite(nowMs) || issuedAt > nowMs
      || nowMs - issuedAt > KILL_SWITCH_MAX_AGE_SECONDS * 1000
      || issuedAt < Date.parse(key.validFrom) || issuedAt > Date.parse(key.validUntil)
      || nowMs < Date.parse(key.validFrom) || nowMs > Date.parse(key.validUntil)
      || key.state === "rotated" && issuedAt > Date.parse(key.rotatedAt)) {
    return invalid("Kill-switch state is stale or outside its signing-key trust window.");
  }
  const { signature: ignoredSignature, ...unsignedState } = state;
  if (signature.payloadDigest !== digest(unsignedState)) {
    return invalid("Kill-switch signature does not bind the exact current state.");
  }
  if (typeof options.verifier !== "function") {
    return invalid("Signature verifier is required for kill-switch state.");
  }
  let verification;
  try {
    verification = options.verifier({
      algorithm: signature.algorithm,
      key,
      signature: signature.value,
      payloadDigest: signature.payloadDigest,
      killSwitch: unsignedState,
    });
  } catch (error) {
    return invalid(`Kill-switch verifier failed safely: ${error.message}`);
  }
  if (verification === true || verification?.valid === true) return valid();
  return invalid(verification?.reason || "Kill-switch signature verification failed.");
}

function validateActivationRequest(request, release, snapshot, killSwitch, options = {}) {
  if (!validateScope(request) || request.actorRole !== "management-validator") {
    return invalid("Activation request lacks a supported correlated identity.");
  }
  if (!["pending", "validated", "rejected"].includes(request.state)
      || request.executionRequested !== false || request.liveMutation !== false) {
    return invalid("Activation foundation permits no live-execution state or mutation.");
  }
  const releaseResult = validateSignedRelease(release, options);
  if (!releaseResult.valid) return invalid(`Release validation failed: ${releaseResult.reason}`);
  const snapshotResult = validateSnapshotLineage(snapshot, release.previousSnapshot);
  if (!snapshotResult.valid) return invalid(`Snapshot validation failed: ${snapshotResult.reason}`);
  const killResult = validateKillSwitch(killSwitch, options);
  if (!killResult.valid) return invalid("Current kill-switch state is required for activation.");
  if (!sameScope(request, killSwitch)) return invalid("Activation and kill-switch scope mismatch.");
  if (killSwitch.activated === true) return invalid("Kill switch blocks activation.");
  if (!sameScope(request, release) || !sameScope(request, snapshot)
      || request.releaseId !== release.releaseId
      || snapshot.releaseId !== request.releaseId
      || request.diffRef !== release.diffRef
      || !nonBlank(request.activationRequestId)
      || !isRecord(request.target)
      || request.target.tenantId !== request.tenantId
      || request.target.workspaceId !== request.workspaceId
      || request.target.environmentId !== request.environmentId) {
    return invalid("Activation, release, snapshot, and target scopes must be exactly equal.");
  }
  const evidenceResult = validateEvidence(request.evidence);
  if (!evidenceResult.valid) return evidenceResult;
  const approver = request.approver;
  if (!isRecord(approver) || !nonBlank(approver.actorId)
      || approver.role !== "named activation approver" || approver.mfa !== true
      || !validDate(approver.approvedAt) || !auditRef(approver.identityProofRef)
      || !sameScope(approver, request) || approver.target !== request.workspaceId) {
    return invalid("Activation approval requires named identity, MFA, time, proof, and exact scope.");
  }
  if (!isRecord(request.signature)
      || canonicalJson(request.signature) !== canonicalJson(release.signature)) {
    return invalid("Activation signature evidence does not exactly match the signed release.");
  }
  if (!isRecord(request.previousSnapshot)
      || request.previousSnapshot.snapshotId !== release.previousSnapshot.snapshotId
      || request.previousSnapshot.checksum !== release.previousSnapshot.checksum
      || request.previousSnapshot.lineageChecksum !==
        release.previousSnapshot.lineageChecksum
      || request.previousSnapshot.producerActorId !==
        release.previousSnapshot.producerActorId
      || request.previousSnapshot.producerRequestId !==
        release.previousSnapshot.producerRequestId
      || snapshot.snapshotId !== request.previousSnapshot.snapshotId
      || snapshot.contentsChecksum !== request.previousSnapshot.checksum
      || snapshot.lineageChecksum !== request.previousSnapshot.lineageChecksum
      || snapshot.actorId !== request.previousSnapshot.producerActorId
      || snapshot.requestId !== request.previousSnapshot.producerRequestId) {
    return invalid("Activation previous snapshot does not match release and lineage checksums.");
  }
  const rollback = request.rollback;
  const rollbackResult = validateRollback(rollback, killSwitch, {
    ...options,
    release,
  });
  if (!rollbackResult.valid) return rollbackResult;
  if (!sameScope(rollback, request) || rollback.releaseId !== request.releaseId
      || rollback.snapshotId !== request.previousSnapshot.snapshotId
      || rollback.checksum !== request.previousSnapshot.checksum) {
    return invalid("Rollback contract scope and checksum do not match the activation request.");
  }
  if (!auditRef(request.revalidationScheduleRef)
      || request.revalidationIntervalDays !== REVALIDATION_DAYS) {
    return invalid("Activation requires an immutable 30-day revalidation schedule.");
  }
  const authorization = release.authorization;
  if (authorization.activationRequestId !== request.activationRequestId
      || canonicalJson(authorization.target) !== canonicalJson(request.target)
      || canonicalJson(authorization.evidence) !== canonicalJson(request.evidence)
      || canonicalJson(authorization.approver) !== canonicalJson(request.approver)
      || canonicalJson(authorization.previousSnapshot) !==
        canonicalJson(request.previousSnapshot)
      || canonicalJson(authorization.rollback) !== canonicalJson(request.rollback)
      || authorization.revalidationScheduleRef !== request.revalidationScheduleRef
      || authorization.revalidationIntervalDays !== request.revalidationIntervalDays) {
    return invalid("Activation evidence is not identical to the signed release authorization.");
  }
  const approvalResult = verifyApprovalSignature(request, options);
  if (!approvalResult.valid) return approvalResult;
  if (options.applicationEvidence !== undefined) {
    const applicationResult = governance.validateProposalLiveEvidence(
      options.applicationEvidence,
    );
    if (!applicationResult.valid) return applicationResult;
    if (!sameScope(options.applicationEvidence, request)
      || options.applicationEvidence.requestId !== request.requestId
      || options.applicationEvidence.proposalDigest !== release.payloadDigest) {
      return invalid("Application evidence is not bound to the activation request.");
    }
  }
  const safety = validateInjectedOperationalSafety("activate", {
    scope: {
      tenantId: request.tenantId,
      workspaceId: request.workspaceId,
      environmentId: request.environmentId,
    },
    request,
    release,
    snapshot,
    killSwitch,
  }, options);
  if (!safety.valid) return safety;
  return valid();
}

function validateCohort(cohort, killSwitch, options = {}) {
  if (!validateScope(cohort) || cohort.actorRole !== "evolution-producer"
      || !nonBlank(cohort.releaseId) || !["100", "10-percent"].includes(cohort.selection)
      || cohort.durationHours !== CANARY_DURATION_HOURS || cohort.manualExpansion !== true
      || cohort.automaticPromotion !== false || cohort.state !== "candidate"
      || cohort.liveMutation !== false) {
    return invalid("Cohort must be candidate-only, 100 or 10 percent, and exactly 24 hours.");
  }
  const stateAuthority = validateEvolutionStateAuthority(cohort, options);
  if (!stateAuthority.valid) return stateAuthority;
  const killResult = validateKillSwitch(killSwitch, options);
  if (!killResult.valid) return invalid("Current kill-switch state is required for canary validation.");
  if (!sameScope(cohort, killSwitch)) return invalid("Cohort and kill-switch scope mismatch.");
  if (killSwitch.activated === true) return invalid("Kill switch blocks canary expansion.");
  return validateInjectedOperationalSafety("canary", {
    scope: {
      tenantId: cohort.tenantId,
      workspaceId: cohort.workspaceId,
      environmentId: cohort.environmentId,
    },
    cohort,
    killSwitch,
  }, options);
}

function validateEvolutionStateAuthority(state, options) {
  if (!isRecord(options.release)) {
    return invalid("Evolution state requires signed release authority.");
  }
  const releaseResult = validateSignedRelease(options.release, options);
  if (!releaseResult.valid) return invalid(`Release validation failed: ${releaseResult.reason}`);
  if (options.release.releaseId !== state.releaseId
      || options.release.tenantId !== state.tenantId
      || options.release.workspaceId !== state.workspaceId
      || options.release.actorId !== state.actorId
      || options.release.actorRole !== state.actorRole
      || options.release.requestId !== state.requestId) {
    return invalid("Evolution state is not bound to its signed producer release scope.");
  }
  return valid();
}

function validateTelemetry(telemetry, options = {}) {
  const allowedMetrics = new Set([
    "latencyMs", "durationMs", "passRate", "errorRate", "driftScore",
    "passedChecks", "failedChecks", "sampleCount", "candidateCount",
  ]);
  if (!validateScope(telemetry) || telemetry.actorRole !== "evolution-producer"
      || telemetry.recordType !== "telemetry"
      || !hasOnlyKeys(telemetry, [
        "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole",
        "requestId", "recordType", "releaseId", "resourceId", "metrics",
        "observedAt", "liveMutation",
      ])
      || !nonBlank(telemetry.releaseId) || !nonBlank(telemetry.resourceId)
      || !validDate(telemetry.observedAt) || !isRecord(telemetry.metrics)
      || Object.keys(telemetry.metrics).length === 0
      || !Object.entries(telemetry.metrics).every(([name, value]) =>
        allowedMetrics.has(name)
        && (typeof value === "boolean"
          || typeof value === "number" && Number.isFinite(value)))
      || telemetry.liveMutation !== false) {
    return invalid("Telemetry must be release-bound, privacy-minimized, complete, and non-mutating.");
  }
  const authority = validateEvolutionStateAuthority(telemetry, options);
  if (!authority.valid) return authority;
  return validateInjectedOperationalSafety("telemetry", telemetry, options);
}

function validateDrift(drift, options = {}) {
  if (!validateScope(drift) || drift.actorRole !== "evolution-producer"
      || drift.recordType !== "drift"
      || !hasOnlyKeys(drift, [
        "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole",
        "requestId", "recordType", "releaseId", "resourceId", "observedAt",
        "state", "liveMutation",
      ])
      || !nonBlank(drift.releaseId) || !nonBlank(drift.resourceId)
      || !validDate(drift.observedAt)
      || !["none", "within_threshold", "drift"].includes(drift.state)
      || drift.liveMutation !== false) {
    return invalid("Drift record lacks a complete immutable resource observation.");
  }
  const authority = validateEvolutionStateAuthority(drift, options);
  if (!authority.valid) return authority;
  return validateInjectedOperationalSafety("drift", drift, options);
}

function validateRevalidation(revalidation, killSwitch, options = {}) {
  if (!validateScope(revalidation) || revalidation.actorRole !== "evolution-producer"
      || !nonBlank(revalidation.releaseId) || !nonBlank(revalidation.resourceId)
      || !auditRef(revalidation.scheduleRef) || revalidation.intervalDays !== REVALIDATION_DAYS
      || revalidation.automatic !== false || revalidation.state !== "scheduled"
      || revalidation.liveMutation !== false) {
    return invalid("Revalidation must be an explicit 30-day, non-mutating schedule.");
  }
  const stateAuthority = validateEvolutionStateAuthority(revalidation, options);
  if (!stateAuthority.valid) return stateAuthority;
  const killResult = validateKillSwitch(killSwitch, options);
  if (!killResult.valid) {
    return invalid("Current kill-switch state is required for revalidation.");
  }
  if (!sameScope(revalidation, killSwitch)) {
    return invalid("Revalidation and kill-switch scope mismatch.");
  }
  if (killSwitch.activated === true) return invalid("Kill switch blocks revalidation.");
  return validateInjectedOperationalSafety("revalidation", {
    revalidation,
    killSwitch,
  }, options);
}

function createRollbackContract(input = {}) {
  if (!validateScope(input) || input.actorRole !== "management-validator"
      || input.executionRequested !== false || input.liveMutation !== false) {
    return invalid("Rollback authority requires a supported candidate-only envelope.");
  }
  if (!nonBlank(input.releaseId) || !nonBlank(input.snapshotId)
      || !sha256(input.checksum) || !nonBlank(input.trigger)
      || typeof input.automaticRollback !== "boolean"
      || input.atomicScope !== input.workspaceId || !auditRef(input.evidenceRef)) {
    return invalid("Rollback authority requires complete exact-scope restoration evidence.");
  }
  const plan = input.smokePlan;
  if (!isRecord(plan) || !Array.isArray(plan.steps) || plan.steps.length === 0
      || !plan.steps.every(nonBlank) || new Set(plan.steps).size !== plan.steps.length
      || !nonBlank(plan.timeout) || !auditRef(plan.evidenceRef)) {
    return invalid("Rollback authority requires an ordered, non-empty, unique smoke plan.");
  }
  return {
    valid: true,
    reason: null,
    contract: freezeDeep({
      contractVersion: CONTRACT_VERSION,
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      environmentId: input.environmentId,
      requestId: input.requestId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      releaseId: input.releaseId,
      snapshotId: input.snapshotId,
      checksum: input.checksum,
      trigger: input.trigger,
      automaticRollback: input.automaticRollback,
      atomicScope: input.atomicScope,
      evidenceRef: input.evidenceRef,
      smokePlan: cloneRecord(plan),
      restoreOwner: "Aro Management",
      failureBehavior: "disable_candidate_keep_baseline_active",
      executionRequested: false,
      liveMutation: false,
    }),
  };
}

function createActivationRequest(input = {}) {
  if (!validateScope(input) || input.actorRole !== "management-validator"
      || input.executionRequested !== false || input.liveMutation !== false) {
    return invalid("Activation authority requires a supported candidate-only envelope.");
  }
  const evidence = cloneRecord(input.evidence);
  const evidenceResult = validateEvidence(evidence);
  if (!evidenceResult.valid) return evidenceResult;
  if (!nonBlank(input.activationRequestId) || !nonBlank(input.releaseId)
      || !isRecord(input.target) || input.target.tenantId !== input.tenantId
      || input.target.workspaceId !== input.workspaceId
      || input.target.environmentId !== input.environmentId
      || !auditRef(input.diffRef) || !isRecord(input.approver)
      || !isRecord(input.signature) || !isRecord(input.previousSnapshot)
      || !nonBlank(input.previousSnapshot.snapshotId)
      || !sha256(input.previousSnapshot.checksum)
      || !sha256(input.previousSnapshot.lineageChecksum)
      || !nonBlank(input.previousSnapshot.producerActorId)
      || !nonBlank(input.previousSnapshot.producerRequestId)
      || !isRecord(input.rollback)
      || !auditRef(input.revalidationScheduleRef)
      || input.revalidationIntervalDays !== REVALIDATION_DAYS) {
    return invalid("Activation authority requires complete checksum-bound evidence.");
  }
  const signature = input.signature;
  const approvalSignature = input.approver.signature;
  if (!isRecord(signature) || signature.owner !== "Aro Evolution"
      || signature.backend !== "KMS/HSM" || signature.state !== "signed"
      || signature.trustMaxDays !== TRUST_MAX_DAYS
      || signature.revalidationDays !== REVALIDATION_DAYS
      || signature.revocationRequired !== true
      || !nonBlank(signature.algorithm) || !nonBlank(signature.keyId)
      || !nonBlank(signature.value) || !auditRef(signature.signatureRef)
      || !validDate(signature.signedAt) || !sha256(signature.payloadDigest)
      || !isRecord(approvalSignature)
      || approvalSignature.owner !== input.approver.actorId
      || approvalSignature.backend !== "human-signature-verifier"
      || approvalSignature.state !== "signed"
      || !nonBlank(approvalSignature.algorithm)
      || !nonBlank(approvalSignature.keyId)
      || !nonBlank(approvalSignature.value)
      || !auditRef(approvalSignature.signatureRef)
      || !validDate(approvalSignature.signedAt)
      || approvalSignature.signedAt !== input.approver.approvedAt
      || !sha256(approvalSignature.payloadDigest)) {
    return invalid("Activation authority requires complete release and approval signatures.");
  }
  const rollbackResult = createRollbackContract(input.rollback);
  if (!rollbackResult.valid) return rollbackResult;
  if (input.approver.role !== "named activation approver"
      || input.approver.mfa !== true || !nonBlank(input.approver.actorId)
      || !validDate(input.approver.approvedAt)
      || !auditRef(input.approver.identityProofRef)
      || !sameScope(input.approver, input)
      || input.approver.target !== input.workspaceId
      || !sameScope(input.rollback, input)
      || input.rollback.releaseId !== input.releaseId
      || input.rollback.snapshotId !== input.previousSnapshot.snapshotId
      || input.rollback.checksum !== input.previousSnapshot.checksum) {
    return invalid("Activation authority requires exact approver and rollback scope.");
  }
  return {
    valid: true,
    reason: null,
    request: freezeDeep({
      contractVersion: CONTRACT_VERSION,
      tenantId: input.tenantId,
      workspaceId: input.workspaceId,
      environmentId: input.environmentId,
      requestId: input.requestId,
      actorId: input.actorId,
      actorRole: input.actorRole,
      activationRequestId: input.activationRequestId,
      releaseId: input.releaseId,
      state: "pending",
      target: cloneRecord(input.target),
      diffRef: input.diffRef,
      evidence,
      approver: cloneRecord(input.approver),
      signature: cloneRecord(input.signature),
      previousSnapshot: cloneRecord(input.previousSnapshot),
      rollback: rollbackResult.contract,
      revalidationScheduleRef: input.revalidationScheduleRef,
      revalidationIntervalDays: REVALIDATION_DAYS,
      executionRequested: false,
      liveMutation: false,
    }),
  };
}

function transitionActivationRequest(request, nextState, actorContext) {
  if (!validateScope(request) || request.liveMutation !== false ||
      request.executionRequested !== false) {
    return invalid("Activation transition input is invalid or requests live mutation.");
  }
  if (!isRecord(actorContext) || actorContext.actorRole !== "management-validator"
      || actorContext.tenantId !== request.tenantId
      || actorContext.workspaceId !== request.workspaceId
      || !nonBlank(actorContext.actorId) || !validDate(actorContext.decidedAt)) {
    return invalid("Only Management may validate or reject an activation request in exact scope.");
  }
  if (!(ACTIVATION_TRANSITIONS[request.state] ?? []).includes(nextState)) {
    return invalid(`Invalid activation transition: ${request.state} -> ${nextState}.`);
  }
  if (nextState === "validated") {
    const validation = validateActivationRequest(
      request,
      actorContext.release,
      actorContext.snapshot,
      actorContext.killSwitch,
      actorContext.options,
    );
    if (!validation.valid) {
      return invalid(`Activation cannot transition to validated: ${validation.reason}`);
    }
  }
  return {
    valid: true,
    reason: null,
    state: freezeDeep({
      ...request,
      state: nextState,
      decision: {
        actorId: actorContext.actorId,
        actorRole: "management-validator",
        decidedAt: actorContext.decidedAt,
        executionRequested: false,
        liveMutation: false,
      },
    }),
  };
}

function activationFingerprint(request, release, snapshot) {
  return digest({ request, release, snapshot });
}

function hasSecretBearingField(value) {
  if (Array.isArray(value)) return value.some(hasSecretBearingField);
  if (!isRecord(value)) return false;
  const forbiddenKeys = /^(password|secret|secretref|secretvalue|credential|credentials|authorization|auth|token|accesstoken|sessiontoken|authtoken|apikey|privatekey|rawargs|rawmemory|memorycontent|prompt|response|authorizationheader|content)$/i;
  return Object.entries(value).some(([key, child]) => {
    const normalizedKey = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
    return forbiddenKeys.test(normalizedKey) || hasSecretBearingField(child);
  });
}

function hasSecretBearingText(value) {
  const text = typeof value === "string"
    ? value
    : canonicalJson(value);
  return /(-----BEGIN|password\s*[:=]|secret\s*[:=]|credential\s*[:=]|authorization\s*[:=]|bearer\s+[A-Za-z0-9._~+/=-]+|api[_-]?key\s*[:=]|private[_-]?key\s*[:=]|access[_-]?key\s*[:=]|session[_-]?token\s*[:=]|auth[_-]?token\s*[:=]|(?:gh[pousr]_[A-Za-z0-9]+)|(?:AKIA[A-Z0-9]{16})|(?:sk-[A-Za-z0-9_-]+))/i.test(text);
}

function validateMcpCredentialReference(record) {
  if (!validateScope(record) || record.actorRole !== "evolution-mcp"
      || !nonBlank(record.mcpCredentialId)
      || !["disabled", "allowlisted", "rotated", "revoked"].includes(record.state)
      || !nonBlank(record.credentialRef)
      || !/^(opaque:\/\/|secret-ref:)[A-Za-z0-9._~:/?-]+$/.test(record.credentialRef)
      || !auditRef(record.allowlistRef)
      || record.secretValueExcluded !== true
      || record.liveMutation !== false
      || record.activation !== false) {
    return invalid("MCP credential reference must be opaque, exact-scope, and non-activating.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("MCP credential reference contains secret-bearing fields or text.");
  }
  if (record.credentialRef.startsWith("secret-ref:")) {
    const canonicalPrefix = `secret-ref:${record.tenantId}.${record.workspaceId}.`;
    if (!record.credentialRef.startsWith(canonicalPrefix)
        || record.credentialRef.slice(canonicalPrefix.length).length === 0) {
      return invalid("MCP secret-ref is not bound to the exact tenant and workspace scope.");
    }
  }
  return valid();
}

function validateWorkspaceMemoryLifecycleRecord(record, options = {}) {
  if (!validateScope(record) || record.actorRole !== "evolution-memory"
      || !nonBlank(record.memoryId)
      || !MEMORY_STATES.includes(record.state)
      || !auditRef(record.consentRef) || !auditRef(record.provenanceRef)
      || record.contentExcluded !== true
      || record.liveMutation !== false
      || record.activation !== false
      || (record.persistence !== undefined && record.persistence !== "none")
      || (record.sessionEndTransient !== undefined && record.sessionEndTransient !== true)
      || (record.state === "active" && (!validDate(record.expiresAt)))) {
    return invalid("Workspace memory record lacks exact scope, lifecycle, consent, or retention evidence.");
  }
  if (record.ttlMs !== undefined &&
      (!Number.isSafeInteger(record.ttlMs) || record.ttlMs <= 0 ||
       record.ttlMs > MEMORY_MAX_TTL_MS)) {
    return invalid("Workspace memory TTL exceeds the 30-day maximum.");
  }
  if (record.ttlDays !== undefined &&
      (!Number.isSafeInteger(record.ttlDays) || record.ttlDays <= 0 ||
       record.ttlDays > 30)) {
    return invalid("Workspace memory TTL exceeds the 30-day maximum.");
  }
  if (record.retentionDays !== undefined &&
      (!Number.isSafeInteger(record.retentionDays) || record.retentionDays <= 0 ||
       record.retentionDays > 30)) {
    return invalid("Workspace memory retention exceeds the 30-day maximum.");
  }
  if (record.createdAtMs !== undefined || record.expiresAtMs !== undefined) {
    if (!Number.isSafeInteger(record.createdAtMs) ||
        !Number.isSafeInteger(record.expiresAtMs) ||
        record.expiresAtMs <= record.createdAtMs ||
        record.expiresAtMs - record.createdAtMs > MEMORY_MAX_TTL_MS) {
      return invalid("Workspace memory numeric TTL exceeds the 30-day maximum.");
    }
  }
  if (record.createdAt !== undefined || record.expiresAt !== undefined) {
    if (record.createdAt !== undefined && record.expiresAt !== undefined
        && validDate(record.createdAt) && validDate(record.expiresAt)) {
      const duration = Date.parse(record.expiresAt) - Date.parse(record.createdAt);
      if (duration <= 0 || duration > MEMORY_MAX_TTL_MS) {
        return invalid("Workspace memory ISO TTL exceeds the 30-day maximum.");
      }
    }
  }
  if (record.state === "active" && validDate(record.expiresAt)) {
    const nowMs = options.now === undefined
      ? Date.now()
      : (options.now instanceof Date ? options.now.getTime() : Date.parse(options.now));
    const expiresAtMs = Date.parse(record.expiresAt);
    if (!Number.isFinite(nowMs) || expiresAtMs <= nowMs ||
        expiresAtMs - nowMs > MEMORY_MAX_TTL_MS) {
      return invalid("Workspace memory active TTL exceeds the 30-day maximum.");
    }
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("Workspace memory record contains forbidden secret-bearing fields or text.");
  }
  return valid();
}

function validateMcpCallAudit(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "serverId", "toolName", "transport", "outcome", "argsRef", "liveMutation", "activation",
  ];
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("MCP call audit contains credential, raw argument, or secret-bearing fields/text.");
  }
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record) || record.actorRole !== "evolution-mcp"
      || !nonBlank(record.serverId) || !nonBlank(record.toolName)
      || !["stdio", "loopback", "network"].includes(record.transport)
      || !["success", "failure", "denied", "retrying"].includes(record.outcome)
      || record.liveMutation !== false
      || record.activation !== false
      || !immutableAuditRef(record.argsRef)) {
    return invalid("MCP call audit lacks complete exact-scope candidate-only evidence.");
  }
  return valid();
}

function validateMcpSandboxEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "sandboxId", "serverId", "toolName", "transport",
    "credentialRef", "allowlistRef", "policyRef", "resourcePolicyRef",
    "terminationRef", "auditRef", "cleanupState", "terminationState",
    "realFilesystemIsolation", "realProcessIsolation", "realNetworkIsolation",
    "productionSecretProvider", "executionRequested", "liveMutation", "activation",
  ];
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record) || record.actorRole !== "evolution-mcp"
      || !nonBlank(record.sandboxId) || !nonBlank(record.serverId)
      || !nonBlank(record.toolName)
      || !["stdio", "loopback", "network"].includes(record.transport)
      || !/^opaque:\/\/[A-Za-z0-9._~:/?%-]+$/.test(record.credentialRef ?? "")
      || !immutableAuditRef(record.allowlistRef) || !immutableAuditRef(record.policyRef)
      || !immutableAuditRef(record.resourcePolicyRef) || !immutableAuditRef(record.terminationRef)
      || !immutableAuditRef(record.auditRef)
      || record.cleanupState !== "completed"
      || record.terminationState !== "terminated"
      || record.realFilesystemIsolation !== false
      || record.realProcessIsolation !== false
      || record.realNetworkIsolation !== false
      || record.productionSecretProvider !== false
      || record.executionRequested !== false
      || record.liveMutation !== false
      || record.activation !== false) {
    return invalid("MCP sandbox evidence lacks exact scope, opaque references, policy boundaries, termination evidence, or candidate-only controls.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("MCP sandbox evidence contains secret-bearing fields or text.");
  }
  return valid();
}

function validateMcpSecretResolutionEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "resolutionId", "sandboxId", "credentialRef", "providerRef",
    "policyRef", "cleanupRef", "terminationRef", "auditRef",
    "cleanupState", "terminationState",
    "secretValueExcluded", "secretReleased", "rawSecretExcluded",
    "productionSecretProvider", "executionRequested", "liveMutation", "activation",
  ];
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record) || record.actorRole !== "evolution-mcp"
      || !nonBlank(record.resolutionId) || !nonBlank(record.sandboxId)
      || !/^opaque:\/\/[A-Za-z0-9._~:/?%-]+$/.test(record.credentialRef ?? "")
      || !/^opaque:\/\/[A-Za-z0-9._~:/?%-]+$/.test(record.providerRef ?? "")
      || !immutableAuditRef(record.policyRef) || !immutableAuditRef(record.cleanupRef)
      || !immutableAuditRef(record.terminationRef) || !immutableAuditRef(record.auditRef)
      || record.cleanupState !== "completed"
      || record.terminationState !== "terminated"
      || record.secretValueExcluded !== true
      || record.secretReleased !== true
      || record.rawSecretExcluded !== true
      || record.productionSecretProvider !== false
      || record.executionRequested !== false
      || record.liveMutation !== false
      || record.activation !== false) {
    return invalid("MCP secret-resolution evidence lacks exact scope, cleanup and termination evidence, or fail-closed exclusions.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("MCP secret-resolution evidence contains a raw secret, error, output, credential, or secret-bearing field/text.");
  }
  return valid();
}

function validateP5SandboxEvidence(input = {}) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "mcpSandboxEvidence", "mcpSecretResolutionEvidence", "mcpCallAudits",
    "realFilesystemIsolation", "realProcessIsolation", "realNetworkIsolation",
    "productionSecretProvider", "secretValueExcluded", "secretReleased", "rawSecretExcluded",
    "executionRequested", "liveMutation", "activation",
  ];
  if (!isRecord(input) || !hasOnlyKeys(input, allowedKeys)
      || !validateScope(input)
      || input.actorRole !== "evolution-mcp"
      || input.realFilesystemIsolation !== false
      || input.realProcessIsolation !== false
      || input.realNetworkIsolation !== false
      || input.productionSecretProvider !== false
      || input.secretValueExcluded !== true
      || input.secretReleased !== true
      || input.rawSecretExcluded !== true
      || input.executionRequested !== false
      || input.liveMutation !== false
      || input.activation !== false) {
    return invalid("Phase 5 sandbox evidence requires an exact candidate-only scope and all real isolation/provider flags to be false.");
  }
  if (!Array.isArray(input.mcpSandboxEvidence)
      || !Array.isArray(input.mcpSecretResolutionEvidence)
      || !Array.isArray(input.mcpCallAudits)
      || input.mcpSandboxEvidence.length === 0
      || input.mcpSecretResolutionEvidence.length === 0
      || input.mcpCallAudits.length === 0) {
    return invalid("Phase 5 sandbox evidence requires non-empty sandbox, secret-resolution, and immutable call-audit arrays.");
  }
  const nestedRecords = [
    ...input.mcpSandboxEvidence,
    ...input.mcpSecretResolutionEvidence,
    ...input.mcpCallAudits,
  ];
  for (const record of nestedRecords) {
    if (!sameScope(record, input) || record.requestId !== input.requestId
        || record.actorId !== input.actorId || record.actorRole !== input.actorRole) {
      return invalid("Phase 5 sandbox record scope, actor, or request identity mismatch.");
    }
  }
  for (const record of input.mcpSandboxEvidence) {
    const result = validateMcpSandboxEvidence(record);
    if (!result.valid) return result;
  }
  for (const record of input.mcpSecretResolutionEvidence) {
    const result = validateMcpSecretResolutionEvidence(record);
    if (!result.valid) return result;
  }
  for (const record of input.mcpCallAudits) {
    const result = validateMcpCallAudit(record);
    if (!result.valid) return result;
  }
  const sandboxIds = new Set(input.mcpSandboxEvidence.map((sandbox) => sandbox.sandboxId));
  const resolutionIds = new Set(input.mcpSecretResolutionEvidence.map((record) =>
    record.resolutionId));
  if (sandboxIds.size !== input.mcpSandboxEvidence.length
      || resolutionIds.size !== input.mcpSecretResolutionEvidence.length) {
    return invalid("Phase 5 sandbox and secret-resolution identifiers must be unique.");
  }
  if (input.mcpSandboxEvidence.some((sandbox) =>
    !input.mcpSecretResolutionEvidence.some((resolution) =>
      resolution.sandboxId === sandbox.sandboxId))
      || input.mcpSecretResolutionEvidence.some((resolution) =>
        !sandboxIds.has(resolution.sandboxId))) {
    return invalid("Every MCP sandbox requires correlated secret-resolution evidence.");
  }
  if (hasSecretBearingField(input) || hasSecretBearingText(input)) {
    return invalid("Phase 5 sandbox evidence contains secret-bearing fields or text.");
  }
  return valid();
}

function hasP6ForbiddenFieldOrTransport(value) {
  if (Array.isArray(value)) {
    return value.some(hasP6ForbiddenFieldOrTransport);
  }
  if (!isRecord(value)) {
    return typeof value === "string"
      && /https?:\/\/|wss?:\/\/|file:\/\//i.test(value);
  }
  return Object.entries(value).some(([key, child]) => {
    const normalizedKey = key.replace(/[^a-z0-9]/gi, "").toLowerCase();
    return /^(rawcontent|content|sourcecontent|url|uri|transport|endpoint|callback|callbacks|provider|providers)$/.test(
      normalizedKey,
    ) || hasP6ForbiddenFieldOrTransport(child);
  });
}

function validateP6Record(record, allowedKeys, actorRole) {
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record)
      || actorRole !== undefined && record.actorRole !== actorRole
      || record.executionRequested !== false
      || record.liveMutation !== false
      || record.activation !== false) {
    return invalid("P6 evidence must use the exact scope and candidate-only schema.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)
      || hasP6ForbiddenFieldOrTransport(record)) {
    return invalid("P6 evidence contains raw, secret-bearing, transport, provider, or URL fields.");
  }
  return valid();
}

function validateMemoryAdapterEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "adapterId", "state", "realAdapter", "durableStorage",
    "persist", "restore", "sync",
    "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-memory");
  if (!base.valid) return base;
  if (!nonBlank(record.adapterId)
      || record.state !== "disabled"
      || record.realAdapter !== false
      || record.durableStorage !== false
      || record.persist !== "unavailable"
      || record.restore !== "unavailable"
      || record.sync !== "unavailable") {
    return invalid("Memory adapter must be disabled, non-real, non-durable, and unavailable for persist, restore, and sync.");
  }
  return valid();
}

function validateMemoryTombstoneEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "tombstoneId", "memoryId", "state", "reason",
    "scopeRef", "consentRef", "classification", "retentionRef", "provenanceRef",
    "redactionRef", "exportRef", "deleteRef", "expiryRef", "invalidationRef",
    "contentExcluded", "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-memory");
  if (!base.valid) return base;
  if (!nonBlank(record.tombstoneId) || !nonBlank(record.memoryId)
      || record.state !== "tombstoned"
      || !["withdrawn", "deleted", "expired"].includes(record.reason)
      || !immutableAuditRef(record.scopeRef)
      || !immutableAuditRef(record.consentRef)
      || record.classification !== "private"
      || !immutableAuditRef(record.retentionRef)
      || !immutableAuditRef(record.provenanceRef)
      || !immutableAuditRef(record.redactionRef)
      || !immutableAuditRef(record.exportRef)
      || !immutableAuditRef(record.deleteRef)
      || !immutableAuditRef(record.expiryRef)
      || !immutableAuditRef(record.invalidationRef)
      || record.contentExcluded !== true) {
    return invalid("Memory tombstone requires exact lifecycle evidence and no memory content.");
  }
  return valid();
}

function validateMemoryLifecycleAggregate(input) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "adapter", "tombstones",
    "realAdapter", "durableStorage", "persist", "restore", "sync",
    "contentExcluded", "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(input, allowedKeys, "evolution-memory");
  if (!base.valid) return base;
  if (input.realAdapter !== false || input.durableStorage !== false
      || input.persist !== "unavailable" || input.restore !== "unavailable"
      || input.sync !== "unavailable" || input.contentExcluded !== true
      || !Array.isArray(input.tombstones) || input.tombstones.length === 0) {
    return invalid("Memory lifecycle aggregate must fail closed without real or durable persistence.");
  }
  const adapterResult = validateMemoryAdapterEvidence(input.adapter);
  if (!adapterResult.valid) return adapterResult;
  if (!sameScope(input.adapter, input) || input.adapter.requestId !== input.requestId
      || input.adapter.actorId !== input.actorId || input.adapter.actorRole !== input.actorRole) {
    return invalid("Memory adapter identity is not bound to the aggregate.");
  }
  if (input.adapter.realAdapter !== input.realAdapter
      || input.adapter.durableStorage !== input.durableStorage
      || input.adapter.persist !== input.persist
      || input.adapter.restore !== input.restore
      || input.adapter.sync !== input.sync) {
    return invalid("Memory adapter and lifecycle aggregate durability controls disagree.");
  }
  const ids = new Set();
  for (const tombstone of input.tombstones) {
    const result = validateMemoryTombstoneEvidence(tombstone);
    if (!result.valid) return result;
    if (!sameScope(tombstone, input) || tombstone.requestId !== input.requestId
        || tombstone.actorId !== input.actorId || tombstone.actorRole !== input.actorRole) {
      return invalid("Memory tombstone identity is not bound to the aggregate.");
    }
    if (ids.has(tombstone.tombstoneId)) return invalid("Duplicate memory tombstone identity.");
    ids.add(tombstone.tombstoneId);
  }
  return valid();
}

function validateKnowledgePolicyEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "policyId", "knowledgeId", "state", "policyRef", "provenanceRef", "consentRef",
    "classification", "sameScope", "inProcess", "liveService", "crossTenant",
    "sharedService", "rawContentExcluded", "redacted",
    "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-knowledge");
  if (!base.valid) return base;
  if (!nonBlank(record.policyId) || !nonBlank(record.knowledgeId)
      || record.state !== "candidate"
      || !immutableAuditRef(record.policyRef)
      || !immutableAuditRef(record.provenanceRef)
      || !immutableAuditRef(record.consentRef)
      || record.classification !== "sanitized"
      || record.sameScope !== true
      || record.inProcess !== true
      || record.liveService !== false
      || record.crossTenant !== false
      || record.sharedService !== false
      || record.rawContentExcluded !== true
      || record.redacted !== true) {
    return invalid("Knowledge policy must be same-scope, in-process, sanitized, and non-service-backed.");
  }
  return valid();
}

function validateKnowledgeInvalidationEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "invalidationId", "knowledgeId", "state", "withdrawalRef", "invalidationRef",
    "sameScope", "inProcess", "withdrawn", "cacheInvalidated", "rawContentExcluded",
    "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-knowledge");
  if (!base.valid) return base;
  if (!nonBlank(record.invalidationId) || !nonBlank(record.knowledgeId)
      || record.state !== "withdrawn"
      || !immutableAuditRef(record.withdrawalRef)
      || !immutableAuditRef(record.invalidationRef)
      || record.sameScope !== true
      || record.inProcess !== true
      || record.withdrawn !== true
      || record.cacheInvalidated !== true
      || record.rawContentExcluded !== true) {
    return invalid("Knowledge invalidation requires same-scope withdrawal and in-process cache removal evidence.");
  }
  return valid();
}

function validateFineTuningGovernanceEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "candidateId", "state", "policyRef", "consentRef", "manifestRef", "manifestChecksum",
    "datasetChecksum", "compute", "job", "modelProvider", "storage", "upload", "training",
    "promotion", "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-fine-tuning");
  if (!base.valid) return base;
  if (!nonBlank(record.candidateId) || record.state !== "disabled"
      || !immutableAuditRef(record.policyRef)
      || !immutableAuditRef(record.consentRef)
      || !immutableAuditRef(record.manifestRef)
      || !sha256(record.manifestChecksum)
      || !sha256(record.datasetChecksum)
      || record.compute !== false || record.job !== false
      || record.modelProvider !== false || record.storage !== false
      || record.upload !== false || record.training !== false
      || record.promotion !== false) {
    return invalid("Fine-tuning governance requires exact manifest checksums and every external or compute capability disabled.");
  }
  return valid();
}

function validateFineTuningEvaluationEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "candidateId", "evaluationId", "state", "manifestRef", "manifestChecksum",
    "baselineRef", "baselineChecksum", "heldOutRef", "heldOutChecksum",
    "baselinePassed", "heldOutPassed", "evaluationChecksum",
    "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-fine-tuning");
  if (!base.valid) return base;
  if (!nonBlank(record.candidateId) || !nonBlank(record.evaluationId)
      || record.state !== "candidate"
      || !immutableAuditRef(record.manifestRef)
      || !sha256(record.manifestChecksum)
      || !immutableAuditRef(record.baselineRef)
      || !sha256(record.baselineChecksum)
      || !immutableAuditRef(record.heldOutRef)
      || !sha256(record.heldOutChecksum)
      || record.baselinePassed !== true
      || record.heldOutPassed !== true
      || !sha256(record.evaluationChecksum)) {
    return invalid("Fine-tuning evaluation requires exact manifest, baseline, and held-out references and checksums.");
  }
  return valid();
}

function validateFineTuningArtifactEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "candidateId", "artifactId", "state", "manifestRef", "manifestChecksum",
    "evaluationRef", "evaluationChecksum", "artifactRef", "artifactChecksum",
    "stored", "published", "uploaded", "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-fine-tuning");
  if (!base.valid) return base;
  if (!nonBlank(record.candidateId) || !nonBlank(record.artifactId)
      || record.state !== "candidate"
      || !immutableAuditRef(record.manifestRef)
      || !sha256(record.manifestChecksum)
      || !immutableAuditRef(record.evaluationRef)
      || !sha256(record.evaluationChecksum)
      || !immutableAuditRef(record.artifactRef)
      || !sha256(record.artifactChecksum)
      || record.stored !== false || record.published !== false
      || record.uploaded !== false) {
    return invalid("Fine-tuning artifact must retain exact lineage references without storage, publication, or upload.");
  }
  return valid();
}

function validateDisabledFineTuningJobEvidence(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "jobId", "candidateId", "state", "governanceRef", "evaluationRef",
    "compute", "job", "modelProvider", "storage", "upload", "training", "promotion",
    "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(record, allowedKeys, "evolution-fine-tuning");
  if (!base.valid) return base;
  if (!nonBlank(record.jobId) || !nonBlank(record.candidateId)
      || record.state !== "disabled"
      || !immutableAuditRef(record.governanceRef)
      || !immutableAuditRef(record.evaluationRef)
      || record.compute !== false || record.job !== false
      || record.modelProvider !== false || record.storage !== false
      || record.upload !== false || record.training !== false
      || record.promotion !== false) {
    return invalid("Fine-tuning job must remain disabled with no compute, provider, storage, upload, training, or promotion.");
  }
  return valid();
}

function validateP6Evidence(input) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "memoryLifecycle", "knowledgePolicies", "knowledgeInvalidations",
    "fineTuningGovernance", "fineTuningEvaluations", "fineTuningArtifacts",
    "disabledFineTuningJobs", "executionRequested", "liveMutation", "activation",
  ];
  const base = validateP6Record(input, allowedKeys);
  if (!base.valid) return base;
  const groups = [
    [input.knowledgePolicies, "knowledge policy"],
    [input.knowledgeInvalidations, "knowledge invalidation"],
    [input.fineTuningGovernance, "fine-tuning governance"],
    [input.fineTuningEvaluations, "fine-tuning evaluation"],
    [input.fineTuningArtifacts, "fine-tuning artifact"],
    [input.disabledFineTuningJobs, "disabled fine-tuning job"],
  ];
  if (groups.some(([records]) =>
    !Array.isArray(records) || records.length === 0)) {
    return invalid("P6 evidence requires every persistence, knowledge, and training evidence group.");
  }
  const memory = validateMemoryLifecycleAggregate(input.memoryLifecycle);
  if (!memory.valid) return memory;
  if (!sameScope(input.memoryLifecycle, input)
      || input.memoryLifecycle.requestId !== input.requestId) {
    return invalid("P6 memory lifecycle scope mismatch.");
  }
  const validators = [
    [input.knowledgePolicies, validateKnowledgePolicyEvidence, "knowledge policy"],
    [input.knowledgeInvalidations, validateKnowledgeInvalidationEvidence, "knowledge invalidation"],
    [input.fineTuningGovernance, validateFineTuningGovernanceEvidence, "fine-tuning governance"],
    [input.fineTuningEvaluations, validateFineTuningEvaluationEvidence, "fine-tuning evaluation"],
    [input.fineTuningArtifacts, validateFineTuningArtifactEvidence, "fine-tuning artifact"],
    [input.disabledFineTuningJobs, validateDisabledFineTuningJobEvidence, "disabled fine-tuning job"],
  ];
  for (const [records, validator, label] of validators) {
    for (const record of records) {
      if (!sameScope(record, input) || record.requestId !== input.requestId) {
        return invalid(`P6 ${label} scope mismatch.`);
      }
      const result = validator(record);
      if (!result.valid) return result;
    }
  }
  const policyIds = new Set(input.knowledgePolicies.map((record) => record.knowledgeId));
  const invalidationIds = new Set(input.knowledgeInvalidations.map((record) =>
    record.knowledgeId));
  if (policyIds.size !== input.knowledgePolicies.length
      || invalidationIds.size !== input.knowledgeInvalidations.length
      || [...policyIds].some((id) => !invalidationIds.has(id))
      || [...invalidationIds].some((id) => !policyIds.has(id))) {
    return invalid("P6 knowledge policy and invalidation identities must match exactly.");
  }
  const trainingGroups = [
    input.fineTuningGovernance,
    input.fineTuningEvaluations,
    input.fineTuningArtifacts,
    input.disabledFineTuningJobs,
  ];
  const candidateSets = trainingGroups.map((records) =>
    new Set(records.map((record) => record.candidateId)));
  if (candidateSets.some((ids, index) => ids.size !== trainingGroups[index].length)) {
    return invalid("P6 fine-tuning candidate identities must be unique in each evidence group.");
  }
  const expectedCandidates = [...candidateSets[0]].sort();
  if (candidateSets.slice(1).some((ids) =>
    [...ids].sort().join("\0") !== expectedCandidates.join("\0"))) {
    return invalid("P6 fine-tuning governance, evaluation, artifact, and job candidates must match exactly.");
  }
  for (const evaluation of input.fineTuningEvaluations) {
    const governanceRecord = input.fineTuningGovernance.find((record) =>
      record.candidateId === evaluation.candidateId);
    if (evaluation.manifestRef !== governanceRecord.manifestRef
        || evaluation.manifestChecksum !== governanceRecord.manifestChecksum) {
      return invalid("Fine-tuning evaluation does not match the exact governed manifest.");
    }
  }
  for (const artifactRecord of input.fineTuningArtifacts) {
    const evaluationRecord = input.fineTuningEvaluations.find((record) =>
      record.candidateId === artifactRecord.candidateId);
    if (artifactRecord.manifestRef !== evaluationRecord.manifestRef
        || artifactRecord.manifestChecksum !== evaluationRecord.manifestChecksum
        || artifactRecord.evaluationChecksum !== evaluationRecord.evaluationChecksum) {
      return invalid("Fine-tuning artifact does not match the exact evaluated manifest and checksum.");
    }
  }
  return valid();
}

function validateSanitizedKnowledgeExchangeRecord(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "knowledgeId", "recordId", "state", "sourceRef", "provenanceRef",
    "tenantAllowlistRef", "contentRef", "classification", "withdrawalRef",
    "rawSourceExcluded", "redacted", "liveMutation", "activation",
    "withdrawn", "cacheInvalidated",
  ];
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record)
      || record.actorRole !== "evolution-knowledge"
      || !nonBlank(record.knowledgeId)
      || !nonBlank(record.recordId)
      || !["candidate", "contributed", "withdrawn", "rejected", "expired"].includes(record.state)
      || !auditRef(record.sourceRef)
      || !auditRef(record.provenanceRef)
      || !auditRef(record.tenantAllowlistRef)
      || !auditRef(record.contentRef)
      || !["sanitized", "public", "internal"].includes(record.classification)
      || record.rawSourceExcluded !== true
      || record.redacted !== true
      || record.liveMutation !== false
      || record.activation !== false
      || typeof record.withdrawn !== "boolean"
      || typeof record.cacheInvalidated !== "boolean"
      || (record.withdrawalRef != null && !auditRef(record.withdrawalRef))) {
    return invalid("Sanitized knowledge record lacks exact scope, provenance, redaction, or allowlist evidence.");
  }
  if (record.withdrawn && !auditRef(record.withdrawalRef)) {
    return invalid("Withdrawn knowledge requires an immutable withdrawal reference.");
  }
  if (record.state === "withdrawn") {
    if (record.withdrawn !== true
        || record.cacheInvalidated !== true
        || !auditRef(record.withdrawalRef)) {
      return invalid("Withdrawn knowledge requires cacheInvalidated=true and consistent withdrawal state.");
    }
  }
  if (record.withdrawn === true
      && (record.state !== "withdrawn"
        || record.cacheInvalidated !== true
        || !auditRef(record.withdrawalRef))) {
    return invalid("Withdrawn knowledge state and cache lifecycle evidence disagree.");
  }
  if (record.withdrawalRef !== null && record.withdrawn !== true) {
    return invalid("Non-withdrawn knowledge cannot carry withdrawal evidence.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("Sanitized knowledge record contains secret-bearing fields or text.");
  }
  return valid();
}

function validateFineTuningCandidateRecord(record) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "candidateId", "state", "datasetManifestRef", "datasetChecksum",
    "manifestChecksumRef", "consentRef", "baselineRef", "heldOutRef", "artifactRef",
    "tenantAllowlist", "baselinePassed", "heldOutPassed", "isolated", "killSwitch",
    "promotionAllowed", "executionRequested", "liveRoutingMutationAllowed",
    "liveMutation", "activation", "selfPromotion",
  ];
  if (!isRecord(record) || !hasOnlyKeys(record, allowedKeys)
      || !validateScope(record)
      || record.actorRole !== "evolution-fine-tuning"
      || !nonBlank(record.candidateId)
      || !sha256(record.datasetChecksum)
      || !auditRef(record.datasetManifestRef)
      || !auditRef(record.consentRef)
      || !auditRef(record.baselineRef)
      || !auditRef(record.heldOutRef)
      || record.baselinePassed !== true
      || record.heldOutPassed !== true
      || record.isolated !== true
      || !["inactive", "candidate", "evaluated"].includes(record.state)
      || !["armed", "activated"].includes(record.killSwitch)
      || record.promotionAllowed !== false
      || record.executionRequested !== false
      || record.liveRoutingMutationAllowed !== false
      || record.liveMutation !== false
      || record.activation !== false
      || record.selfPromotion !== false
      || (record.artifactRef != null && !auditRef(record.artifactRef))
      || (record.manifestChecksumRef != null && !auditRef(record.manifestChecksumRef))) {
    return invalid("Fine-tuning candidate lacks isolated lineage, passing evaluation, or candidate-only controls.");
  }
  if (!Array.isArray(record.tenantAllowlist)
      || record.tenantAllowlist.length === 0
      || !record.tenantAllowlist.includes(record.tenantId)) {
    return invalid("Fine-tuning candidate tenant is not allowlisted.");
  }
  if (hasSecretBearingField(record) || hasSecretBearingText(record)) {
    return invalid("Fine-tuning candidate contains secret-bearing fields or text.");
  }
  return valid();
}

function validatePhase5Evidence(input = {}) {
  const allowedKeys = [
    "contractVersion", "tenantId", "workspaceId", "environmentId", "actorId", "actorRole", "requestId",
    "liveMutation", "activation", "knowledgeRecords", "fineTuningCandidates",
  ];
  if (!isRecord(input) || !hasOnlyKeys(input, allowedKeys) || !validateScope(input)
      || input.liveMutation !== false
      || input.activation !== false) {
    return invalid("Phase 5 evidence requires a candidate-only correlated scope.");
  }
  if (!Array.isArray(input.knowledgeRecords)
      || !Array.isArray(input.fineTuningCandidates)) {
    return invalid("Phase 5 evidence requires knowledge and fine-tuning candidate arrays.");
  }
  if (input.knowledgeRecords.length === 0 && input.fineTuningCandidates.length === 0) {
    return invalid("Phase 5 evidence requires at least one knowledge record or fine-tuning candidate.");
  }
  if (hasSecretBearingField(input) || hasSecretBearingText(input)) {
    return invalid("Phase 5 evidence contains secret-bearing fields or text.");
  }
  const knowledgeIds = new Set();
  for (const record of input.knowledgeRecords) {
    if (!sameScope(record, input)) return invalid("Knowledge record scope mismatch.");
    if (record.requestId !== input.requestId) return invalid("Knowledge record requestId mismatch.");
    const result = validateSanitizedKnowledgeExchangeRecord(record);
    if (!result.valid) return result;
    if (record.knowledgeId !== record.recordId) {
      return invalid("Knowledge knowledgeId must equal recordId.");
    }
    if (knowledgeIds.has(record.knowledgeId)) {
      return invalid("Duplicate knowledge ID in Phase 5 evidence.");
    }
    knowledgeIds.add(record.knowledgeId);
  }
  const candidateIds = new Set();
  for (const record of input.fineTuningCandidates) {
    if (!sameScope(record, input)) return invalid("Fine-tuning candidate scope mismatch.");
    if (record.requestId !== input.requestId) return invalid("Fine-tuning candidate requestId mismatch.");
    const result = validateFineTuningCandidateRecord(record);
    if (!result.valid) return result;
    if (candidateIds.has(record.candidateId)) {
      return invalid("Duplicate candidate ID in Phase 5 evidence.");
    }
    candidateIds.add(record.candidateId);
  }
  return valid();
}

function validatePhase4Evidence(input = {}, options = {}) {
  if (!isRecord(input) || !validateScope(input)
      || input.liveMutation !== false
      || input.activation !== false) {
    return invalid("Phase 4 evidence requires a candidate-only correlated scope.");
  }
  if (!Array.isArray(input.mcpCredentialReferences)
      || !Array.isArray(input.memoryRecords)
      || !Array.isArray(input.mcpCallAudits)) {
    return invalid("Phase 4 evidence requires MCP credential, memory lifecycle, and audit arrays.");
  }
  if (hasSecretBearingField(input) || hasSecretBearingText(input)) {
    return invalid("Phase 4 evidence contains secret-bearing fields or text.");
  }
  for (const record of input.mcpCredentialReferences) {
    if (!sameScope(record, input)) return invalid("MCP credential reference scope mismatch.");
    if (record.requestId !== input.requestId) return invalid("MCP credential reference requestId mismatch.");
    const result = validateMcpCredentialReference(record);
    if (!result.valid) return result;
  }
  for (const record of input.memoryRecords) {
    if (!sameScope(record, input)) return invalid("Workspace memory lifecycle scope mismatch.");
    if (record.requestId !== input.requestId) return invalid("Workspace memory lifecycle requestId mismatch.");
    const result = validateWorkspaceMemoryLifecycleRecord(record, options);
    if (!result.valid) return result;
  }
  for (const record of input.mcpCallAudits) {
    if (!sameScope(record, input)) return invalid("MCP call audit scope mismatch.");
    if (record.requestId !== input.requestId) return invalid("MCP call audit requestId mismatch.");
    const result = validateMcpCallAudit(record);
    if (!result.valid) return result;
  }
  return valid();
}

function createActivationDecision(input = {}) {
  const requestId = input.request?.activationRequestId;
  if (!isRecord(input.request) || !nonBlank(requestId)) {
    return invalid("Activation decision requires an immutable activation request identifier.");
  }
  const fingerprint = activationFingerprint(input.request, input.release, input.snapshot);
  if (input.existingDecision) {
    if (!nonBlank(requestId) || input.existingDecision.requestId !== requestId) {
      return invalid("Replay request identifier does not match the existing decision.");
    }
    if (input.existingDecision.fingerprint !== fingerprint) {
      return invalid("Replay conflicts with the immutable request fingerprint.");
    }
    const existing = input.existingDecision;
    const {
      integrityChecksum,
      ...decisionFields
    } = existing;
    const validStoredDecision = existing.contractVersion === CONTRACT_VERSION
      && existing.tenantId === input.request.tenantId
      && existing.workspaceId === input.request.workspaceId
      && ["validated", "rejected"].includes(existing.state)
      && existing.executionRequested === false
      && existing.liveMutation === false
      && sha256(integrityChecksum)
      && digest(decisionFields) === integrityChecksum
      && isDeepFrozen(existing)
      && (existing.state === "validated" && existing.reason === null
        || existing.state === "rejected" && nonBlank(existing.reason));
    if (!validStoredDecision) {
      return invalid("Replay decision is stale, tampered, or not a valid candidate decision.");
    }
    return {
      valid: existing.state === "validated",
      reason: existing.reason,
      replayed: true,
      decision: existing,
    };
  }
  const validation = validateActivationRequest(
    input.request,
    input.release,
    input.snapshot,
    input.killSwitch,
    input.options,
  );
  const decisionFields = {
    contractVersion: CONTRACT_VERSION,
    tenantId: input.request.tenantId,
    workspaceId: input.request.workspaceId,
    requestId,
    fingerprint,
    state: validation.valid ? "validated" : "rejected",
    reason: validation.reason,
    executionRequested: false,
    liveMutation: false,
  };
  const expectedDecision = freezeDeep({
    ...decisionFields,
    integrityChecksum: digest(decisionFields),
  });
  return {
    valid: validation.valid,
    reason: validation.reason,
    replayed: false,
    decision: expectedDecision,
  };
}

module.exports = {
  CONTRACT_VERSION,
  TRUST_MAX_DAYS,
  REVALIDATION_DAYS,
  CANARY_DURATION_HOURS,
  KILL_SWITCH_MAX_AGE_SECONDS,
  MEMORY_STATES,
  ACTIVATION_TRANSITIONS,
  validateTrustRegistry,
  verifyReleaseSignature,
  verifyApprovalSignature,
  validateSignedRelease,
  validateSnapshotLineage,
  validateActivationRequest,
  validateCohort,
  validateTelemetry,
  validateDrift,
  validateRevalidation,
  validateRollback,
  validateRecoveryException,
  validateKillSwitch,
  validateInjectedOperationalSafety,
  createRollbackContract,
  createActivationRequest,
  transitionActivationRequest,
  createActivationDecision,
  activationFingerprint,
  validateSanitizedKnowledgeExchangeRecord,
  validateFineTuningCandidateRecord,
  validatePhase5Evidence,
  validateMcpCredentialReference,
  validateWorkspaceMemoryLifecycleRecord,
  validateMcpCallAudit,
  validateMcpSandboxEvidence,
  validateMcpSecretResolutionEvidence,
  validateP5SandboxEvidence,
  validateMemoryAdapterEvidence,
  validateMemoryTombstoneEvidence,
  validateMemoryLifecycleAggregate,
  validateKnowledgePolicyEvidence,
  validateKnowledgeInvalidationEvidence,
  validateFineTuningGovernanceEvidence,
  validateFineTuningEvaluationEvidence,
  validateFineTuningArtifactEvidence,
  validateDisabledFineTuningJobEvidence,
  validateP6Evidence,
  validatePhase4Evidence,
  ...governance,
};
