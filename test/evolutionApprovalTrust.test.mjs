import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  approvalDigest,
  createEvolutionApprovalTrustValidator,
} = require("../src/evolutionApprovalTrust.js");

const now = "2026-12-20T20:00:00.000Z";
const scope = {
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "production",
};
const registry = {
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

function expected(purpose = "activate") {
  const value = {
    purpose,
    scope,
    actorId: "operator-001",
    release: {
      releaseId: "release-001",
      modelId: "model-alpha",
      payloadChecksum: "a".repeat(64),
    },
    baseline: {
      snapshotId: "baseline-001",
      checksum: "b".repeat(64),
      lineageChecksum: "c".repeat(64),
    },
    health: { verified: true, checksum: "d".repeat(64) },
  };
  if (purpose === "activate") {
    value.candidate = {
      generation: "generation-002",
      payloadChecksum: "e".repeat(64),
    };
  }
  return value;
}

function approval(purpose = "activate") {
  const expectedValue = expected(purpose);
  const value = {
    purpose,
    scope: structuredClone(scope),
    actor: {
      id: "operator-001",
      role: purpose === "activate"
        ? "management-activator"
        : purpose === "rollback"
          ? "management-rollback"
          : "management-recovery",
      authority: "Aro Management",
    },
    release: structuredClone(expectedValue.release),
    baseline: structuredClone(expectedValue.baseline),
    health: structuredClone(expectedValue.health),
    issuedAt: "2026-12-20T19:59:00.000Z",
    expiresAt: "2026-12-20T20:01:00.000Z",
    nonce: "nonce-0000000000000001",
    idempotencyKey: `idempotency-${purpose}`,
  };
  if (purpose === "activate") value.candidate = structuredClone(expectedValue.candidate);
  value.signature = {
    keyId: "approval-key-001",
    algorithm: "fixture-approval-v1",
    value: "fixture-signature",
    signedAt: value.issuedAt,
    payloadDigest: approvalDigest(value),
  };
  return value;
}

function validator() {
  return createEvolutionApprovalTrustValidator({
    trustRegistry: registry,
    clock: () => new Date(now),
    verifier: ({ signature, key, payloadDigest }) =>
      signature === "fixture-signature"
      && key.keyId === "approval-key-001"
      && payloadDigest.length === 64,
  });
}

test("approval trust independently binds operation identity scope and payload", () => {
  const trust = validator();
  const result = trust.validate(approval(), expected());
  assert.equal(result.valid, true);
  assert.equal(result.replayed, false);
  assert.equal(trust.validate(approval(), expected()).replayed, true);

  const wrongModel = approval();
  wrongModel.release.modelId = "model-other";
  wrongModel.signature.payloadDigest = approvalDigest({
    ...wrongModel,
    signature: undefined,
  });
  assert.match(trust.validate(wrongModel, expected()).reason, /exactly bind/);
});

test("approval trust rejects expiry authority nonce replay and verifier failures", () => {
  const expired = approval();
  expired.expiresAt = "2026-12-20T19:59:30.000Z";
  expired.signature.payloadDigest = approvalDigest({
    ...expired,
    signature: undefined,
  });
  assert.match(validator().validate(expired, expected()).reason, /stale|expired/);

  const wrongRole = approval("rollback");
  wrongRole.actor.role = "management-activator";
  assert.match(validator().validate(wrongRole, expected("rollback")).reason, /not authorized/);

  const original = approval();
  const different = structuredClone(original);
  different.release.releaseId = "release-other";
  different.signature.payloadDigest = approvalDigest({
    ...different,
    signature: undefined,
  });
  const trust = validator();
  assert.equal(trust.validate(original, expected()).valid, true);
  assert.match(trust.validate(different, {
    ...expected(),
    release: { ...expected().release, releaseId: "release-other" },
  }).reason, /replayed/);

  const denied = createEvolutionApprovalTrustValidator({
    trustRegistry: registry,
    clock: () => new Date(now),
    verifier: () => false,
  });
  assert.match(denied.validate(approval(), expected()).reason, /verification failed/);
});

test("non-activation approvals reject any own candidate or alternate before trust calls", () => {
  const presentValues = [
    ["undefined", undefined],
    ["null", null],
    ["empty", ""],
    ["object", {}],
  ];

  for (const purpose of ["rollback", "recovery-to-verified-baseline"]) {
    for (const property of ["candidate", "alternate"]) {
      for (const [label, value] of presentValues) {
        let verifierCalls = 0;
        let trustLookupCalls = 0;
        const keys = registry.keys.map((key) => ({ ...key }));
        const find = keys.find.bind(keys);
        keys.find = (...args) => {
          trustLookupCalls += 1;
          return find(...args);
        };
        const trust = createEvolutionApprovalTrustValidator({
          trustRegistry: { keys },
          clock: () => new Date(now),
          verifier: () => {
            verifierCalls += 1;
            return true;
          },
        });
        const valueToReject = approval(purpose);
        Object.defineProperty(valueToReject, property, {
          value,
          enumerable: true,
          configurable: true,
        });

        const result = trust.validate(valueToReject, expected(purpose));

        assert.equal(result.valid, false, `${purpose} ${property} ${label}`);
        assert.match(result.reason, /candidate or alternate/, `${purpose} ${property} ${label}`);
        assert.equal(verifierCalls, 0, `${purpose} ${property} ${label} verifier`);
        assert.equal(trustLookupCalls, 0, `${purpose} ${property} ${label} trust lookup`);
      }
    }
  }
});

test("activation approvals retain their existing behavior for alternate properties", () => {
  for (const value of [undefined, null, "", {}]) {
    const activation = approval();
    Object.defineProperty(activation, "alternate", {
      value,
      enumerable: true,
      configurable: true,
    });
    activation.signature.payloadDigest = approvalDigest({
      ...activation,
      signature: undefined,
    });

    assert.equal(validator().validate(activation, expected()).valid, true);
  }
});

test("structural actor records are insufficient without exact trusted signature", () => {
  const unsigned = approval();
  unsigned.signature.value = "not-trusted";
  unsigned.signature.payloadDigest = approvalDigest({
    ...unsigned,
    signature: undefined,
  });
  assert.equal(validator().validate(unsigned, expected()).valid, false);
});
