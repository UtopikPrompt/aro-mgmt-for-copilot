"use strict";

const { createHash } = require("node:crypto");

const APPROVAL_PURPOSES = Object.freeze([
  "activate",
  "rollback",
  "recovery-to-verified-baseline",
]);
const MAX_APPROVAL_AGE_MS = 5 * 60 * 1000;

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim() === value && value.length > 0;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(Object.keys(value).sort().map((key) => [
      key,
      canonicalize(value[key]),
    ]));
  }
  return value;
}

function approvalDigest(value) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

function invalid(reason) {
  return { valid: false, reason, replayed: false };
}

function exactScope(left, right) {
  return left?.tenantId === right?.tenantId
    && left?.workspaceId === right?.workspaceId
    && left?.environmentId === right?.environmentId;
}

function unsignedApproval(approval) {
  const { signature, ...unsigned } = approval;
  return unsigned;
}

function nowMs(clock) {
  const value = typeof clock === "function" ? clock() : clock ?? Date.now();
  const ms = value instanceof Date ? value.getTime() : Date.parse(value);
  return Number.isFinite(ms) ? ms : NaN;
}

function validateTrustRegistry(registry) {
  if (!isRecord(registry) || !Array.isArray(registry.keys) || registry.keys.length === 0) {
    return invalid("Approval trust registry must contain a non-empty key list.");
  }
  const seen = new Set();
  let executionKeys = 0;
  for (const key of registry.keys) {
    if (!isRecord(key) || !nonBlank(key.keyId) || seen.has(key.keyId)
        || !nonBlank(key.algorithm) || !nonBlank(key.subjectId)
        || !nonBlank(key.tenantId) || !nonBlank(key.workspaceId)
        || !nonBlank(key.purpose)
        || !["active", "rotated", "revoked"].includes(key.state)
        || !Number.isFinite(Date.parse(key.validFrom))
        || !Number.isFinite(Date.parse(key.validUntil))
        || Date.parse(key.validUntil) <= Date.parse(key.validFrom)) {
      return invalid("Approval trust registry contains an invalid or untrusted key.");
    }
    if (key.purpose === "evolution-execution-approval"
        || key.purpose === "human-approval") executionKeys += 1;
    if (key.state === "revoked"
        && (!Number.isFinite(Date.parse(key.revokedAt))
          || Date.parse(key.revokedAt) < Date.parse(key.validFrom)
          || Date.parse(key.revokedAt) > Date.parse(key.validUntil))) {
      return invalid("Approval trust registry has invalid revocation evidence.");
    }
    if (key.state === "rotated"
        && (!Number.isFinite(Date.parse(key.rotatedAt))
          || !nonBlank(key.successorKeyId))) {
      return invalid("Approval trust registry has invalid rotation evidence.");
    }
    seen.add(key.keyId);
  }
  if (executionKeys === 0) {
    return invalid("Approval trust registry has no execution-approval trust chain.");
  }
  for (const key of registry.keys) {
    if (!key.successorKeyId) continue;
    const successor = registry.keys.find((item) => item.keyId === key.successorKeyId);
    if (key.state !== "rotated" || !successor
        || successor.state !== "active"
        || successor.purpose !== key.purpose
        || successor.algorithm !== key.algorithm
        || Date.parse(successor.validFrom) > Date.parse(key.rotatedAt)) {
      return invalid("Approval trust registry rotation chain is invalid.");
    }
  }
  return { valid: true, reason: null, replayed: false };
}

function validateApprovalShape(approval) {
  if (!isRecord(approval)
      || !APPROVAL_PURPOSES.includes(approval.purpose)
      || !isRecord(approval.scope)
      || !nonBlank(approval.scope.tenantId)
      || !nonBlank(approval.scope.workspaceId)
      || !nonBlank(approval.scope.environmentId)
      || !isRecord(approval.actor)
      || !nonBlank(approval.actor.id)
      || !nonBlank(approval.actor.role)
      || !nonBlank(approval.actor.authority)
      || !isRecord(approval.release)
      || !nonBlank(approval.release.releaseId)
      || !nonBlank(approval.release.modelId)
      || !/^[a-f0-9]{64}$/i.test(approval.release.payloadChecksum ?? "")
      || !isRecord(approval.baseline)
      || !nonBlank(approval.baseline.snapshotId)
      || !/^[a-f0-9]{64}$/i.test(approval.baseline.checksum ?? "")
      || !/^[a-f0-9]{64}$/i.test(approval.baseline.lineageChecksum ?? "")
      || !isRecord(approval.health)
      || approval.health.verified !== true
      || !/^[a-f0-9]{64}$/i.test(approval.health.checksum ?? "")
      || !nonBlank(approval.nonce)
      || !nonBlank(approval.idempotencyKey)
      || !Number.isFinite(Date.parse(approval.issuedAt))
      || !Number.isFinite(Date.parse(approval.expiresAt))
      || !isRecord(approval.signature)) {
    return invalid("Execution approval lacks exact purpose, scope, identity, payload, baseline, health, freshness, or replay fields.");
  }
  const roles = {
    activate: "management-activator",
    rollback: "management-rollback",
    "recovery-to-verified-baseline": "management-recovery",
  };
  if (approval.actor.role !== roles[approval.purpose]
      || approval.actor.authority !== "Aro Management") {
    return invalid("Execution approval actor role or authority is not authorized for its operation purpose.");
  }
  if (approval.purpose === "activate"
      && (!isRecord(approval.candidate)
        || !nonBlank(approval.candidate.generation)
        || !/^[a-f0-9]{64}$/i.test(approval.candidate.payloadChecksum ?? ""))) {
    return invalid("Activation approval does not bind the exact candidate payload and generation.");
  }
  if (approval.purpose !== "activate"
      && (Object.hasOwn(approval, "candidate")
        || Object.hasOwn(approval, "alternate"))) {
    return invalid("Rollback and recovery approvals cannot authorize a candidate or alternate payload.");
  }
  return { valid: true, reason: null, replayed: false };
}

function validateExpectedBindings(approval, expected) {
  if (!isRecord(expected)
      || expected.purpose !== approval.purpose
      || !exactScope(approval.scope, expected.scope)
      || approval.release.releaseId !== expected.release?.releaseId
      || approval.release.modelId !== expected.release?.modelId
      || approval.release.payloadChecksum !== expected.release?.payloadChecksum
      || approval.baseline.snapshotId !== expected.baseline?.snapshotId
      || approval.baseline.checksum !== expected.baseline?.checksum
      || approval.baseline.lineageChecksum !== expected.baseline?.lineageChecksum
      || approval.health.checksum !== expected.health?.checksum) {
    return invalid("Execution approval does not exactly bind the requested operation, scope, model, release, payload, snapshot, or health evidence.");
  }
  if (approval.purpose === "activate"
      && (approval.candidate.generation !== expected.candidate?.generation
        || approval.candidate.payloadChecksum !== expected.candidate?.payloadChecksum)) {
    return invalid("Activation approval candidate binding is not exact.");
  }
  if (expected.actorId && approval.actor.id !== expected.actorId) {
    return invalid("Execution approval actor does not match the exact authorized actor.");
  }
  return { valid: true, reason: null, replayed: false };
}

function createEvolutionApprovalTrustValidator(options = {}) {
  if (typeof options.verifier !== "function") {
    throw new TypeError("Evolution approval verifier is required.");
  }
  const trustResult = validateTrustRegistry(options.trustRegistry);
  if (!trustResult.valid) throw new TypeError(trustResult.reason);
  const clock = options.clock ?? (() => Date.now());
  const replayEntries = new Map();

  function validate(approval, expected) {
    const shape = validateApprovalShape(approval);
    if (!shape.valid) return shape;
    const bindings = validateExpectedBindings(approval, expected);
    if (!bindings.valid) return bindings;
    const currentTime = nowMs(clock);
    const issuedAt = Date.parse(approval.issuedAt);
    const expiresAt = Date.parse(approval.expiresAt);
    if (!Number.isFinite(currentTime)
        || issuedAt > currentTime
        || expiresAt <= currentTime
        || expiresAt <= issuedAt
        || currentTime - issuedAt > MAX_APPROVAL_AGE_MS
        || expiresAt - issuedAt > MAX_APPROVAL_AGE_MS) {
      return invalid("Execution approval is stale, expired, or not yet valid.");
    }
    const signature = approval.signature;
    if (!nonBlank(signature.keyId) || !nonBlank(signature.algorithm)
        || !nonBlank(signature.value) || !Number.isFinite(Date.parse(signature.signedAt))
        || signature.signedAt !== approval.issuedAt
        || signature.payloadDigest !== approvalDigest(unsignedApproval(approval))) {
      return invalid("Execution approval signature is incomplete or does not bind the exact envelope.");
    }
    const key = options.trustRegistry.keys.find((candidate) =>
      candidate.keyId === signature.keyId);
    if (!key || !["evolution-execution-approval", "human-approval"].includes(key.purpose)
        || key.state !== "active"
        || key.algorithm !== signature.algorithm
        || key.subjectId !== approval.actor.id
        || key.tenantId !== approval.scope.tenantId
        || key.workspaceId !== approval.scope.workspaceId
        || issuedAt < Date.parse(key.validFrom)
        || issuedAt > Date.parse(key.validUntil)) {
      return invalid("Execution approval key is not trusted for the exact actor and scope.");
    }
    let verification;
    try {
      verification = options.verifier({
        algorithm: signature.algorithm,
        key,
        signature: signature.value,
        payloadDigest: signature.payloadDigest,
        approval: unsignedApproval(approval),
      });
    } catch (error) {
      return invalid(`Execution approval verifier failed safely: ${error.message}`);
    }
    if (!(verification === true || verification?.valid === true)) {
      return invalid(verification?.reason || "Execution approval verification failed.");
    }
    const fingerprint = approvalDigest(unsignedApproval(approval));
    const replayKey = `${approval.scope.tenantId}:${approval.scope.workspaceId}:${approval.nonce}:${approval.idempotencyKey}`;
    const previous = replayEntries.get(replayKey);
    if (previous && previous !== fingerprint) {
      return invalid("Approval nonce/idempotency key has been replayed for different content.");
    }
    replayEntries.set(replayKey, fingerprint);
    return {
      valid: true,
      reason: null,
      replayed: Boolean(previous),
      fingerprint,
      purpose: approval.purpose,
    };
  }

  return Object.freeze({ validate });
}

module.exports = {
  APPROVAL_PURPOSES,
  MAX_APPROVAL_AGE_MS,
  approvalDigest,
  canonicalize,
  validateApprovalShape,
  validateTrustRegistry,
  createEvolutionApprovalTrustValidator,
};
