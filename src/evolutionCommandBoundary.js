"use strict";

const { createHash } = require("node:crypto");

const BOUNDARY_VERSION = "1.0.0";
const CATALOG_MAX_AGE_MS = 24 * 60 * 60 * 1000;
const MAXIMUM_REQUEST_LIFETIME_MS = 5 * 60 * 1000;
const COMMAND_TARGETS = Object.freeze({
  validateCommandBoundary: "command-boundary",
  validateCompatibility: "compatibility",
  inspectProposalReadiness: "proposal-readiness",
  inspectFailureDisposition: "failure-disposition",
});
const COMMAND_NAMES = Object.freeze(Object.keys(COMMAND_TARGETS));
const ENVELOPE_FIELDS = Object.freeze([
  "boundaryVersion", "command", "scope", "actorId", "actorRole", "requestId",
  "idempotencyKey", "evidence", "target", "expiresAt", "nonce", "identity",
]);
const CATALOG_FIELDS = Object.freeze([
  "catalogVersion", "boundaryVersion", "provider", "publishedAt", "defaultEnabled",
  "mode", "commands", "identityMode", "identityVerified", "mutation",
  "activationAllowed", "baselinePreserved",
]);
const RESPONSE_FIELDS = Object.freeze([
  "valid", "accepted", "code", "reason", "command", "requestId", "replayed",
  "mutation", "activationAllowed", "baselinePreserved", "identityVerified",
]);

const EVOLUTION_COMMAND_BOUNDARY_CATALOG = Object.freeze({
  catalogVersion: "1.0.0",
  boundaryVersion: BOUNDARY_VERSION,
  provider: "aro-evolution-for-copilot",
  publishedAt: "2026-12-20T19:30:00.000Z",
  defaultEnabled: false,
  mode: "validation-only",
  commands: Object.freeze([
    "validateCommandBoundary",
    "validateCompatibility",
    "inspectProposalReadiness",
    "inspectFailureDisposition",
  ]),
  identityMode: "structural-only",
  identityVerified: false,
  mutation: false,
  activationAllowed: false,
  baselinePreserved: true,
});

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function exactFields(record, fields, label) {
  if (!isRecord(record)) return `${label} must be an object`;
  if (JSON.stringify(Object.keys(record).sort()) !== JSON.stringify([...fields].sort())) {
    return `${label} has missing or unknown fields`;
  }
  return null;
}

function nonBlank(value, maximum = 128) {
  return typeof value === "string"
    && value.trim() === value
    && value.length > 0
    && value.length <= maximum;
}

function identifier(value) {
  return nonBlank(value) && value.length >= 8
    && /^[A-Za-z0-9][A-Za-z0-9._:-]*$/.test(value);
}

function auditRef(value) {
  return nonBlank(value, 300) && /^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value);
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

function commandDigest(envelope) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(envelope)))
    .digest("hex");
}

function parseNow(now) {
  const value = now instanceof Date ? now.getTime() : Date.parse(now);
  return Number.isFinite(value) ? value : Date.now();
}

function result(valid, code, reason = null, extra = {}) {
  return Object.freeze({ valid, code, reason, ...extra });
}

function validateCommandEnvelope(envelope, options = {}) {
  const rootError = exactFields(envelope, ENVELOPE_FIELDS, "Command envelope");
  if (rootError) return result(false, "INVALID_FIELDS", rootError);
  if (envelope.boundaryVersion !== BOUNDARY_VERSION) {
    return result(false, "INCOMPATIBLE_VERSION", "Unsupported command boundary version");
  }
  if (!COMMAND_NAMES.includes(envelope.command)) {
    return result(false, "UNKNOWN_COMMAND", "Unsupported validation-only command");
  }

  const scopeError = exactFields(
    envelope.scope, ["tenantId", "workspaceId", "environmentId"], "scope",
  );
  if (scopeError) return result(false, "INVALID_SCOPE", scopeError);
  if (!["tenantId", "workspaceId", "environmentId"]
    .every((field) => identifier(envelope.scope[field]))) {
    return result(false, "INVALID_SCOPE", "Scope identifiers are invalid");
  }
  if (!identifier(envelope.actorId)
      || envelope.actorRole !== "management-validator"
      || !identifier(envelope.requestId)
      || !identifier(envelope.idempotencyKey)) {
    return result(false, "INVALID_ACTOR_OR_REQUEST",
      "Exact Management actor, role, request, and idempotency identifiers are required");
  }

  const evidenceError = exactFields(envelope.evidence, ["refs"], "evidence");
  if (evidenceError) return result(false, "INVALID_EVIDENCE", evidenceError);
  if (!Array.isArray(envelope.evidence.refs)
      || envelope.evidence.refs.length < 1
      || envelope.evidence.refs.length > 8
      || new Set(envelope.evidence.refs).size !== envelope.evidence.refs.length
      || !envelope.evidence.refs.every(auditRef)) {
    return result(false, "INVALID_EVIDENCE", "Evidence refs must be unique bounded audit refs");
  }

  const targetError = exactFields(envelope.target, [
    "kind", "tenantId", "workspaceId", "environmentId", "activationRequested",
  ], "target");
  if (targetError) return result(false, "INVALID_TARGET", targetError);
  if (envelope.target.kind === "activation" || envelope.target.activationRequested === true) {
    return result(false, "INDEPENDENT_IDENTITY_REQUIRED",
      "Activation-oriented targets require independent identity verification");
  }
  if (envelope.target.activationRequested !== false
      || envelope.target.kind !== COMMAND_TARGETS[envelope.command]) {
    return result(false, "INVALID_TARGET", "Target is not exact for the requested command");
  }
  if (!["tenantId", "workspaceId", "environmentId"]
    .every((field) => envelope.target[field] === envelope.scope[field])) {
    return result(false, "INVALID_TARGET", "Target must exactly match command scope");
  }

  const expiry = Date.parse(envelope.expiresAt);
  const now = parseNow(options.now ?? Date.now());
  if (typeof envelope.expiresAt !== "string"
      || !Number.isFinite(expiry)
      || new Date(expiry).toISOString() !== envelope.expiresAt
      || expiry <= now
      || expiry - now > MAXIMUM_REQUEST_LIFETIME_MS) {
    return result(false, "INVALID_EXPIRY",
      "Expiry must be a future canonical instant within five minutes");
  }
  if (!nonBlank(envelope.nonce) || envelope.nonce.length < 16
      || !/^[A-Za-z0-9._:-]+$/.test(envelope.nonce)) {
    return result(false, "INVALID_NONCE", "Nonce must be a bounded replay nonce");
  }

  const identityError = exactFields(envelope.identity, ["mode", "identityVerified"], "identity");
  if (identityError) return result(false, "INVALID_IDENTITY", identityError);
  if (envelope.identity.mode !== "structural-only"
      || envelope.identity.identityVerified !== false) {
    return result(false, "INDEPENDENT_IDENTITY_REQUIRED",
      "Identity is structural-only and must remain unverified");
  }
  return result(true, "VALIDATED");
}

function validateCatalogMetadata(metadata, options = {}) {
  if (!metadata) return result(false, "BOUNDARY_UNAVAILABLE", "Evolution boundary metadata is unavailable");
  const fieldError = exactFields(metadata, CATALOG_FIELDS, "Boundary catalog metadata");
  if (fieldError) return result(false, "INVALID_BOUNDARY_METADATA", fieldError);
  if (metadata.catalogVersion !== "1.0.0"
      || metadata.boundaryVersion !== BOUNDARY_VERSION) {
    return result(false, "INCOMPATIBLE_BOUNDARY",
      "Evolution boundary metadata version is unsupported");
  }
  const publishedAt = Date.parse(metadata.publishedAt);
  const now = parseNow(options.now ?? Date.now());
  const maxAge = Number.isInteger(options.maxAgeMs) && options.maxAgeMs > 0
    ? options.maxAgeMs
    : CATALOG_MAX_AGE_MS;
  if (!Number.isFinite(publishedAt)
      || new Date(publishedAt).toISOString() !== metadata.publishedAt
      || publishedAt > now
      || now - publishedAt > maxAge) {
    return result(false, "STALE_BOUNDARY_METADATA",
      "Evolution boundary metadata is stale or from the future");
  }
  if (metadata.provider !== "aro-evolution-for-copilot"
      || metadata.defaultEnabled !== false
      || metadata.mode !== "validation-only"
      || JSON.stringify(metadata.commands) !== JSON.stringify(COMMAND_NAMES)
      || metadata.identityMode !== "structural-only"
      || metadata.identityVerified !== false
      || metadata.mutation !== false
      || metadata.activationAllowed !== false
      || metadata.baselinePreserved !== true) {
    return result(false, "INVALID_BOUNDARY_METADATA",
      "Evolution boundary catalog does not satisfy the exact read-only contract");
  }
  return result(true, "METADATA_VALID");
}

function validateBoundaryResponse(response) {
  const fieldError = exactFields(response, RESPONSE_FIELDS, "Boundary response");
  if (fieldError) return result(false, "INVALID_BOUNDARY_RESPONSE", fieldError);
  if (typeof response.valid !== "boolean"
      || response.accepted !== response.valid
      || typeof response.code !== "string"
      || !(response.reason === null || typeof response.reason === "string")
      || !(response.command === null || COMMAND_NAMES.includes(response.command))
      || !(response.requestId === null || typeof response.requestId === "string")
      || typeof response.replayed !== "boolean"
      || response.mutation !== false
      || response.activationAllowed !== false
      || response.baselinePreserved !== true
      || response.identityVerified !== false) {
    return result(false, "INVALID_BOUNDARY_RESPONSE",
      "Evolution boundary response violates read-only guarantees");
  }
  return result(true, "RESPONSE_VALID");
}

function createEvolutionCommandBoundaryClient(options = {}) {
  const enabled = options.enabled === true;
  const now = options.now ?? (() => Date.now());
  const metadata = Object.hasOwn(options, "metadata")
    ? options.metadata
    : EVOLUTION_COMMAND_BOUNDARY_CATALOG;

  function inspect() {
    const metadataResult = validateCatalogMetadata(metadata, {
      now: now(),
      maxAgeMs: options.maxMetadataAgeMs,
    });
    return Object.freeze({
      valid: metadataResult.valid,
      code: !metadataResult.valid
        ? metadataResult.code
        : enabled
          ? "BOUNDARY_ENABLED"
          : "BOUNDARY_DISABLED",
      reason: metadataResult.reason,
      enabled: metadataResult.valid && enabled,
      baselinePreserved: true,
      mutation: false,
      activationAllowed: false,
      identityVerified: false,
      autoCall: false,
      mode: "validation-only",
    });
  }

  function prepare(envelope) {
    const inspection = inspect();
    if (!inspection.enabled) return result(false, inspection.code, inspection.reason, {
      enabled: false,
      mutation: false,
      activationAllowed: false,
      baselinePreserved: true,
      autoCall: false,
    });
    const validated = validateCommandEnvelope(envelope, { now: now() });
    return result(validated.valid, validated.code, validated.reason, {
      enabled: true,
      mutation: false,
      activationAllowed: false,
      baselinePreserved: true,
      autoCall: false,
      digest: validated.valid ? commandDigest(envelope) : null,
    });
  }

  function consume(response) {
    const inspection = inspect();
    if (!inspection.enabled) return result(false, inspection.code, inspection.reason, {
      baselinePreserved: true,
    });
    const validated = validateBoundaryResponse(response);
    return result(validated.valid, validated.code, validated.reason, {
      baselinePreserved: true,
      mutation: false,
      activationAllowed: false,
    });
  }

  return Object.freeze({
    enabled,
    inspect,
    prepare,
    consume,
  });
}

module.exports = {
  BOUNDARY_VERSION,
  CATALOG_MAX_AGE_MS,
  COMMAND_NAMES,
  COMMAND_TARGETS,
  EVOLUTION_COMMAND_BOUNDARY_CATALOG,
  commandDigest,
  createEvolutionCommandBoundaryClient,
  validateBoundaryResponse,
  validateCatalogMetadata,
  validateCommandEnvelope,
};
