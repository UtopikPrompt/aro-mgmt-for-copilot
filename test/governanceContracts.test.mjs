import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  immutableDigest,
  normalizeCatalogTopK,
  validateNewCatalogPersistence,
  validateModelBinding,
  transitionContractLifecycle,
  validateProposalLiveEvidence,
} = require("../src/governanceContracts.js");

const scope = {
  tenantId: "tenant.alpha",
  workspaceId: "workspace.alpha",
  environmentId: "production",
  requestId: "governance-request-001",
  actorId: "management-validator-001",
  actorRole: "management-validator",
};

test("catalog top-k defaults to 5 and migrates legacy 6-10 without new persistence", () => {
  assert.deepEqual(normalizeCatalogTopK(undefined), {
    requestedTopK: 5,
    effectiveTopK: 5,
    migrationWarning: null,
  });
  assert.deepEqual(normalizeCatalogTopK(10), {
    requestedTopK: 10,
    effectiveTopK: 5,
    migrationWarning: "legacy-top-k-clamped",
  });
  assert.equal(validateNewCatalogPersistence({ topK: 5 }).valid, true);
  assert.equal(validateNewCatalogPersistence({ topK: 10 }).valid, false);
});

test("model binding rejects inventory or dispatch mismatches", () => {
  const binding = {
    ...scope,
    contractVersion: "1.0.0",
    vendor: "copilot",
    id: "model-a",
    dispatchArgument: "model-a",
    policyRef: "audit://policy/model-a",
    verificationState: "verified",
    inventoryRef: "audit://inventory/model-a",
  };
  const inventory = [{ vendor: "copilot", id: "model-a" }];
  assert.equal(validateModelBinding(binding, inventory).valid, true);
  assert.equal(validateModelBinding({ ...binding, id: "model-b" }, inventory).valid, false);
  assert.equal(validateModelBinding(
    { ...binding, dispatchArgument: "model-b" },
    inventory,
  ).valid, false);
  assert.equal(validateModelBinding(
    { ...binding, requestId: "" },
    inventory,
  ).valid, false);
  assert.equal(validateModelBinding(
    { ...binding, contractVersion: "2.0.0" },
    inventory,
  ).valid, false);
});

test("contract lifecycle accepts only exact forward transitions", () => {
  const record = {
    ...scope,
    contractVersion: "1.0.0",
    contractId: "catalog-contract",
    state: "announced",
    auditRef: "audit://contract/catalog-announced",
    compatibility: "preserved",
  };
  const compatible = transitionContractLifecycle(record, "compatible", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    requestId: scope.requestId,
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/catalog-compatible",
  });
  assert.equal(compatible.valid, true);
  assert.equal(compatible.record.state, "compatible");
  assert.equal(transitionContractLifecycle(record, "restricted", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    requestId: scope.requestId,
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/skipped",
  }).valid, false);
  assert.equal(transitionContractLifecycle({
    ...record,
    contractVersion: "1.2.0",
  }, "compatible", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    requestId: scope.requestId,
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/catalog-compatible-minor",
  }).valid, true);
  assert.equal(transitionContractLifecycle({
    ...record,
    contractVersion: "2.0.0",
  }, "compatible", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    requestId: scope.requestId,
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/catalog-compatible-major",
  }).valid, false);
  assert.match(transitionContractLifecycle(record, "compatible", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/catalog-compatible-missing-request",
  }).reason, /exact Management decision authority/);
  assert.match(transitionContractLifecycle(record, "compatible", {
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
    requestId: "governance-request-other",
    actorId: scope.actorId,
    actorRole: "management-validator",
    auditRef: "audit://contract/catalog-compatible-mismatched-request",
  }).reason, /exact Management decision authority/);
});

test("Management owns digest-bound application and restore evidence", () => {
  const scopeDigest = immutableDigest({
    tenantId: scope.tenantId,
    workspaceId: scope.workspaceId,
    environmentId: scope.environmentId,
  });
  const applied = {
    ...scope,
    state: "applied",
    proposalDigest: "a".repeat(64),
    scopeDigest,
    decisionRef: "audit://decision/applied",
    evidenceRef: "audit://evidence/applied",
  };
  assert.equal(validateProposalLiveEvidence(applied).valid, true);
  assert.equal(validateProposalLiveEvidence({
    ...applied,
    actorId: "management-rollback-001",
    actorRole: "management-rollback",
    state: "rolledBack",
    decisionRef: "audit://decision/rolled-back",
    evidenceRef: "audit://evidence/restored",
  }, true).valid, true);
  assert.equal(validateProposalLiveEvidence({
    ...applied,
    actorRole: "evolution-producer",
  }).valid, false);
  const recovered = {
    ...applied,
    actorId: "management-recovery-001",
    actorRole: "management-recovery",
    state: "recovered",
    proposalDigest: "b".repeat(64),
    decisionRef: "audit://decision/recovery",
    evidenceRef: "audit://evidence/recovery",
  };
  assert.equal(validateProposalLiveEvidence(recovered).valid, true);
  assert.equal(validateProposalLiveEvidence({
    ...recovered,
    actorRole: "management-rollback",
  }).valid, false);
});
