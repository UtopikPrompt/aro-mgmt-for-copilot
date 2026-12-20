"use strict";

const { createHash } = require("node:crypto");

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
      key, canonicalize(value[key]),
    ]));
  }
  return value;
}

function snapshotDigest(value) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function invalid(reason) {
  return { valid: false, reason };
}

function createEvolutionBaselineSnapshot(input = {}) {
  if (!isRecord(input.scope)
      || !nonBlank(input.scope.tenantId)
      || !nonBlank(input.scope.workspaceId)
      || !nonBlank(input.scope.environmentId)
      || !nonBlank(input.snapshotId)
      || !nonBlank(input.modelId)
      || !nonBlank(input.releaseId)
      || !nonBlank(input.generation)
      || !isRecord(input.payload)
      || !Array.isArray(input.lineage)
      || input.lineage.length === 0
      || !input.lineage.every(nonBlank)
      || new Set(input.lineage).size !== input.lineage.length
      || input.lineage.at(-1) !== input.snapshotId
      || !isRecord(input.healthyEvidence)
      || input.healthyEvidence.verified !== true
      || !nonBlank(input.healthyEvidence.evidenceRef)
      || !nonBlank(input.createdAt)) {
    return invalid("Baseline snapshot requires exact scope, model, release, generation, payload, lineage, healthy evidence, and creation time.");
  }
  if (!Number.isFinite(Date.parse(input.createdAt))) {
    return invalid("Baseline snapshot creation time is invalid.");
  }
  const contents = canonicalize({
    scope: input.scope,
    modelId: input.modelId,
    releaseId: input.releaseId,
    generation: input.generation,
    payload: input.payload,
    lineage: input.lineage,
    healthyEvidence: input.healthyEvidence,
    createdAt: input.createdAt,
  });
  const payloadChecksum = snapshotDigest(input.payload);
  const healthChecksum = snapshotDigest(input.healthyEvidence);
  const lineageChecksum = snapshotDigest({
    lineage: input.lineage,
    payloadChecksum,
  });
  const checksum = snapshotDigest({
    ...contents,
    payloadChecksum,
    healthChecksum,
    lineageChecksum,
  });
  const snapshot = freezeDeep({
    snapshotId: input.snapshotId,
    scope: structuredClone(input.scope),
    modelId: input.modelId,
    releaseId: input.releaseId,
    generation: input.generation,
    payload: structuredClone(input.payload),
    payloadChecksum,
    lineage: [...input.lineage],
    lineageChecksum,
    healthyEvidence: structuredClone(input.healthyEvidence),
    healthChecksum,
    createdAt: input.createdAt,
    checksumAlgorithm: "SHA-256",
    checksum,
    state: "verified-healthy-baseline",
  });
  return { valid: true, reason: null, snapshot };
}

function validateEvolutionBaselineSnapshot(snapshot) {
  if (!isRecord(snapshot)
      || snapshot.checksumAlgorithm !== "SHA-256"
      || snapshot.state !== "verified-healthy-baseline"
      || !/^[a-f0-9]{64}$/i.test(snapshot.checksum ?? "")
      || !/^[a-f0-9]{64}$/i.test(snapshot.payloadChecksum ?? "")
      || !/^[a-f0-9]{64}$/i.test(snapshot.healthChecksum ?? "")
      || !/^[a-f0-9]{64}$/i.test(snapshot.lineageChecksum ?? "")
      || snapshot.payloadChecksum !== snapshotDigest(snapshot.payload)
      || snapshot.healthChecksum !== snapshotDigest(snapshot.healthyEvidence)
      || snapshot.healthyEvidence?.verified !== true) {
    return invalid("Baseline snapshot lacks immutable checksum, lineage, or healthy evidence.");
  }
  const contents = {
    scope: snapshot.scope,
    modelId: snapshot.modelId,
    releaseId: snapshot.releaseId,
    generation: snapshot.generation,
    payload: snapshot.payload,
    lineage: snapshot.lineage,
    healthyEvidence: snapshot.healthyEvidence,
    createdAt: snapshot.createdAt,
  };
  const expectedLineage = snapshotDigest({
    lineage: snapshot.lineage,
    payloadChecksum: snapshot.payloadChecksum,
  });
  const expectedChecksum = snapshotDigest({
    ...canonicalize(contents),
    payloadChecksum: snapshot.payloadChecksum,
    healthChecksum: snapshot.healthChecksum,
    lineageChecksum: snapshot.lineageChecksum,
  });
  if (snapshot.lineageChecksum !== expectedLineage
      || snapshot.checksum !== expectedChecksum
      || !isRecord(snapshot.scope)
      || !nonBlank(snapshot.scope.tenantId)
      || !nonBlank(snapshot.scope.workspaceId)
      || !nonBlank(snapshot.scope.environmentId)
      || !nonBlank(snapshot.snapshotId)
      || !nonBlank(snapshot.modelId)
      || !nonBlank(snapshot.releaseId)
      || !nonBlank(snapshot.generation)
      || !Array.isArray(snapshot.lineage)
      || snapshot.lineage.length === 0
      || !snapshot.lineage.every(nonBlank)
      || new Set(snapshot.lineage).size !== snapshot.lineage.length
      || snapshot.lineage.at(-1) !== snapshot.snapshotId
      || !Number.isFinite(Date.parse(snapshot.createdAt))) {
    return invalid("Baseline snapshot checksum, lineage, or exact identity is invalid.");
  }
  return { valid: true, reason: null, snapshot };
}

module.exports = {
  createEvolutionBaselineSnapshot,
  validateEvolutionBaselineSnapshot,
  snapshotDigest,
};
