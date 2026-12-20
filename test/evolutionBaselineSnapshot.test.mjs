import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  createEvolutionBaselineSnapshot,
  validateEvolutionBaselineSnapshot,
} = require("../src/evolutionBaselineSnapshot.js");

function input() {
  return {
    snapshotId: "baseline-001",
    scope: {
      tenantId: "tenant.alpha",
      workspaceId: "workspace.alpha",
      environmentId: "production",
    },
    modelId: "model.alpha",
    releaseId: "release-baseline-001",
    generation: "generation-001",
    payload: { routing: { model: "model.alpha" }, feature: "baseline" },
    lineage: ["snapshot-root", "baseline-001"],
    healthyEvidence: {
      verified: true,
      evidenceRef: "audit://health/baseline-001",
      checks: { routing: true },
    },
    createdAt: "2026-12-20T20:00:00.000Z",
  };
}

test("baseline snapshots are checksum-bound and deeply immutable", () => {
  const result = createEvolutionBaselineSnapshot(input());
  assert.equal(result.valid, true);
  assert.equal(validateEvolutionBaselineSnapshot(result.snapshot).valid, true);
  assert.equal(result.snapshot.healthyEvidence.verified, true);
  assert.ok(Object.isFrozen(result.snapshot));
  assert.ok(Object.isFrozen(result.snapshot.payload));
  assert.ok(Object.isFrozen(result.snapshot.lineage));
  assert.throws(() => {
    result.snapshot.payload.routing.model = "changed";
  }, TypeError);
});

test("baseline validation rejects tampered payload, lineage, and health", () => {
  const result = createEvolutionBaselineSnapshot(input());
  const payloadTamper = structuredClone(result.snapshot);
  payloadTamper.payload.routing.model = "changed";
  assert.match(validateEvolutionBaselineSnapshot(payloadTamper).reason, /checksum/);

  const lineageTamper = structuredClone(result.snapshot);
  lineageTamper.lineage[0] = "alternate";
  assert.match(validateEvolutionBaselineSnapshot(lineageTamper).reason, /checksum|lineage/);

  const unhealthy = structuredClone(result.snapshot);
  unhealthy.healthyEvidence.verified = false;
  assert.match(validateEvolutionBaselineSnapshot(unhealthy).reason, /healthy evidence/);
});

test("baseline creation rejects missing exact healthy evidence", () => {
  const incomplete = input();
  delete incomplete.healthyEvidence;
  assert.match(createEvolutionBaselineSnapshot(incomplete).reason, /healthy evidence/);
  incomplete.healthyEvidence = { verified: false };
  assert.match(createEvolutionBaselineSnapshot(incomplete).reason, /healthy evidence/);
});
