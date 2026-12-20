import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  COMMAND_NAMES,
  EVOLUTION_COMMAND_BOUNDARY_CATALOG,
  createEvolutionCommandBoundaryClient,
  validateBoundaryResponse,
  validateCatalogMetadata,
  validateCommandEnvelope,
} = require("../src/evolutionCommandBoundary.js");

const now = "2026-12-20T19:32:00.000Z";

function envelope(command = "validateCommandBoundary", overrides = {}) {
  const kinds = {
    validateCommandBoundary: "command-boundary",
    validateCompatibility: "compatibility",
    inspectProposalReadiness: "proposal-readiness",
    inspectFailureDisposition: "failure-disposition",
  };
  return {
    boundaryVersion: "1.0.0",
    command,
    scope: {
      tenantId: "tenant-p2",
      workspaceId: "workspace-p2",
      environmentId: "development",
    },
    actorId: "management-validator-001",
    actorRole: "management-validator",
    requestId: "request-p2-001",
    idempotencyKey: "idempotency-p2-001",
    evidence: { refs: ["audit://evidence/p2/001"] },
    target: {
      kind: kinds[command],
      tenantId: "tenant-p2",
      workspaceId: "workspace-p2",
      environmentId: "development",
      activationRequested: false,
    },
    expiresAt: "2026-12-20T19:34:00.000Z",
    nonce: "nonce-p2-000000001",
    identity: {
      mode: "structural-only",
      identityVerified: false,
    },
    ...overrides,
  };
}

function response(overrides = {}) {
  return {
    valid: true,
    accepted: true,
    code: "VALIDATED",
    reason: null,
    command: "validateCommandBoundary",
    requestId: "request-p2-001",
    replayed: false,
    mutation: false,
    activationAllowed: false,
    baselinePreserved: true,
    identityVerified: false,
    ...overrides,
  };
}

test("P2 catalog metadata is exact, structural-only, and default-disabled", () => {
  assert.deepEqual([...COMMAND_NAMES], [
    "validateCommandBoundary",
    "validateCompatibility",
    "inspectProposalReadiness",
    "inspectFailureDisposition",
  ]);
  assert.deepEqual([...EVOLUTION_COMMAND_BOUNDARY_CATALOG.commands], COMMAND_NAMES);
  assert.equal(validateCatalogMetadata(EVOLUTION_COMMAND_BOUNDARY_CATALOG, {
    now,
  }).valid, true);
  const client = createEvolutionCommandBoundaryClient({ now: () => now });
  assert.equal(client.inspect().code, "BOUNDARY_DISABLED");
  assert.equal(client.inspect().enabled, false);
  assert.equal(client.inspect().autoCall, false);
  assert.equal(client.inspect().baselinePreserved, true);
});

test("Mgmt mirrors exact envelope validation and rejects activation-oriented targets", () => {
  for (const command of COMMAND_NAMES) {
    assert.equal(validateCommandEnvelope(envelope(command), { now }).valid, true);
  }
  const activation = envelope("validateCommandBoundary", {
    target: {
      ...envelope().target,
      kind: "activation",
      activationRequested: true,
    },
  });
  assert.equal(
    validateCommandEnvelope(activation, { now }).code,
    "INDEPENDENT_IDENTITY_REQUIRED",
  );
});

test("Mgmt exact validation rejects unknown fields and non-structural identity", () => {
  const cases = [
    [{ extra: true }, "INVALID_FIELDS"],
    [{ actorRole: "evolution-producer" }, "INVALID_ACTOR_OR_REQUEST"],
    [{ scope: { ...envelope().scope, extra: true } }, "INVALID_SCOPE"],
    [{ evidence: { refs: ["https://example.invalid/evidence"] } }, "INVALID_EVIDENCE"],
    [{ expiresAt: "2026-12-20T20:00:00.000Z" }, "INVALID_EXPIRY"],
    [{ nonce: "short" }, "INVALID_NONCE"],
    [{ identity: { mode: "structural-only", identityVerified: true } }, "INDEPENDENT_IDENTITY_REQUIRED"],
  ];
  for (const [override, code] of cases) {
    assert.equal(validateCommandEnvelope(envelope("validateCommandBoundary", override), {
      now,
    }).code, code);
  }
});

test("unavailable incompatible and stale metadata preserve baseline", () => {
  const unavailable = createEvolutionCommandBoundaryClient({
    enabled: true,
    metadata: null,
    now: () => now,
  }).inspect();
  assert.equal(unavailable.code, "BOUNDARY_UNAVAILABLE");
  assert.equal(unavailable.baselinePreserved, true);
  assert.equal(unavailable.enabled, false);

  const incompatible = createEvolutionCommandBoundaryClient({
    enabled: true,
    metadata: { ...EVOLUTION_COMMAND_BOUNDARY_CATALOG, boundaryVersion: "2.0.0" },
    now: () => now,
  }).inspect();
  assert.equal(incompatible.code, "INCOMPATIBLE_BOUNDARY");
  assert.equal(incompatible.baselinePreserved, true);

  const stale = createEvolutionCommandBoundaryClient({
    enabled: true,
    maxMetadataAgeMs: 1,
    now: () => "2026-12-20T20:00:00.000Z",
  }).inspect();
  assert.equal(stale.code, "STALE_BOUNDARY_METADATA");
  assert.equal(stale.baselinePreserved, true);
});

test("feature-gated client prepares no request by default and never auto-calls", () => {
  const disabled = createEvolutionCommandBoundaryClient({ now: () => now });
  assert.equal(disabled.prepare(envelope()).code, "BOUNDARY_DISABLED");
  assert.equal(disabled.prepare(envelope()).autoCall, false);

  const enabled = createEvolutionCommandBoundaryClient({
    enabled: true,
    now: () => now,
  });
  const prepared = enabled.prepare(envelope());
  assert.equal(prepared.valid, true);
  assert.match(prepared.digest, /^[a-f0-9]{64}$/);
  assert.equal(prepared.autoCall, false);
});

test("client accepts only exact read-only responses", () => {
  assert.equal(validateBoundaryResponse(response()).valid, true);
  assert.equal(
    validateBoundaryResponse(response({ extra: true })).code,
    "INVALID_BOUNDARY_RESPONSE",
  );
  assert.equal(validateBoundaryResponse(response({ mutation: true })).valid, false);

  const client = createEvolutionCommandBoundaryClient({
    enabled: true,
    now: () => now,
  });
  assert.equal(client.consume(response()).valid, true);
  assert.equal(client.consume(response()).mutation, false);
  assert.equal(client.consume(response({ activationAllowed: true })).valid, false);
});
