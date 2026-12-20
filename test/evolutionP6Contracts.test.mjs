import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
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
} = require("../src/evolutionReleaseContracts.js");

const baseScope = {
  contractVersion: "1.0.0",
  tenantId: "tenant.p6",
  workspaceId: "workspace.p6",
  environmentId: "candidate",
  requestId: "p6-request-001",
};

const controls = {
  executionRequested: false,
  liveMutation: false,
  activation: false,
};

function adapter() {
  return {
    ...baseScope,
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    adapterId: "memory-adapter-001",
    state: "disabled",
    realAdapter: false,
    durableStorage: false,
    persist: "unavailable",
    restore: "unavailable",
    sync: "unavailable",
    ...controls,
  };
}

function tombstone() {
  return {
    ...baseScope,
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    tombstoneId: "memory-tombstone-001",
    memoryId: "memory-001",
    state: "tombstoned",
    reason: "deleted",
    scopeRef: "audit://memory/scope-001",
    consentRef: "audit://memory/consent-001",
    classification: "private",
    retentionRef: "audit://memory/retention-001",
    provenanceRef: "audit://memory/provenance-001",
    redactionRef: "audit://memory/redaction-001",
    exportRef: "audit://memory/export-001",
    deleteRef: "audit://memory/delete-001",
    expiryRef: "audit://memory/expiry-001",
    invalidationRef: "audit://memory/invalidation-001",
    contentExcluded: true,
    ...controls,
  };
}

function memoryLifecycle() {
  return {
    ...baseScope,
    actorId: "evolution-memory-001",
    actorRole: "evolution-memory",
    adapter: adapter(),
    tombstones: [tombstone()],
    realAdapter: false,
    durableStorage: false,
    persist: "unavailable",
    restore: "unavailable",
    sync: "unavailable",
    contentExcluded: true,
    ...controls,
  };
}

function knowledgePolicy() {
  return {
    ...baseScope,
    actorId: "evolution-knowledge-001",
    actorRole: "evolution-knowledge",
    policyId: "knowledge-policy-001",
    knowledgeId: "knowledge-001",
    state: "candidate",
    policyRef: "audit://knowledge/policy-001",
    provenanceRef: "audit://knowledge/provenance-001",
    consentRef: "audit://knowledge/consent-001",
    classification: "sanitized",
    sameScope: true,
    inProcess: true,
    liveService: false,
    crossTenant: false,
    sharedService: false,
    rawContentExcluded: true,
    redacted: true,
    ...controls,
  };
}

function knowledgeInvalidation() {
  return {
    ...baseScope,
    actorId: "evolution-knowledge-001",
    actorRole: "evolution-knowledge",
    invalidationId: "knowledge-invalidation-001",
    knowledgeId: "knowledge-001",
    state: "withdrawn",
    withdrawalRef: "audit://knowledge/withdrawal-001",
    invalidationRef: "audit://knowledge/invalidation-001",
    sameScope: true,
    inProcess: true,
    withdrawn: true,
    cacheInvalidated: true,
    rawContentExcluded: true,
    ...controls,
  };
}

const disabledCapabilities = {
  compute: false,
  job: false,
  modelProvider: false,
  storage: false,
  upload: false,
  training: false,
  promotion: false,
};

function governance() {
  return {
    ...baseScope,
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    candidateId: "candidate-001",
    state: "disabled",
    policyRef: "audit://training/policy-001",
    consentRef: "audit://training/consent-001",
    manifestRef: "audit://training/manifest-001",
    manifestChecksum: "a".repeat(64),
    datasetChecksum: "b".repeat(64),
    ...disabledCapabilities,
    ...controls,
  };
}

function evaluation() {
  return {
    ...baseScope,
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    candidateId: "candidate-001",
    evaluationId: "evaluation-001",
    state: "candidate",
    manifestRef: "audit://training/manifest-001",
    manifestChecksum: "a".repeat(64),
    baselineRef: "audit://training/baseline-001",
    baselineChecksum: "c".repeat(64),
    heldOutRef: "audit://training/held-out-001",
    heldOutChecksum: "d".repeat(64),
    baselinePassed: true,
    heldOutPassed: true,
    evaluationChecksum: "e".repeat(64),
    ...controls,
  };
}

function artifact() {
  return {
    ...baseScope,
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    candidateId: "candidate-001",
    artifactId: "artifact-001",
    state: "candidate",
    manifestRef: "audit://training/manifest-001",
    manifestChecksum: "a".repeat(64),
    evaluationRef: "audit://training/evaluation-001",
    evaluationChecksum: "e".repeat(64),
    artifactRef: "audit://training/artifact-001",
    artifactChecksum: "f".repeat(64),
    stored: false,
    published: false,
    uploaded: false,
    ...controls,
  };
}

function disabledJob() {
  return {
    ...baseScope,
    actorId: "evolution-training-001",
    actorRole: "evolution-fine-tuning",
    jobId: "job-001",
    candidateId: "candidate-001",
    state: "disabled",
    governanceRef: "audit://training/governance-001",
    evaluationRef: "audit://training/evaluation-001",
    ...disabledCapabilities,
    ...controls,
  };
}

function p6Evidence() {
  return {
    ...baseScope,
    actorId: "evolution-p6-001",
    actorRole: "evolution-p6",
    memoryLifecycle: memoryLifecycle(),
    knowledgePolicies: [knowledgePolicy()],
    knowledgeInvalidations: [knowledgeInvalidation()],
    fineTuningGovernance: [governance()],
    fineTuningEvaluations: [evaluation()],
    fineTuningArtifacts: [artifact()],
    disabledFineTuningJobs: [disabledJob()],
    ...controls,
  };
}

test("P6 memory evidence is non-durable and tombstones contain no content", () => {
  assert.equal(validateMemoryAdapterEvidence(adapter()).valid, true);
  assert.equal(validateMemoryTombstoneEvidence(tombstone()).valid, true);
  assert.equal(validateMemoryLifecycleAggregate(memoryLifecycle()).valid, true);
  assert.equal(validateMemoryAdapterEvidence({
    ...adapter(),
    durableStorage: true,
  }).valid, false);
  assert.equal(validateMemoryAdapterEvidence({
    ...adapter(),
    persist: "available",
  }).valid, false);
  assert.equal(validateMemoryTombstoneEvidence({
    ...tombstone(),
    content: "forbidden",
  }).valid, false);
});

test("P6 knowledge evidence remains same-scope, in-process, and withdraws locally", () => {
  assert.equal(validateKnowledgePolicyEvidence(knowledgePolicy()).valid, true);
  assert.equal(validateKnowledgeInvalidationEvidence(knowledgeInvalidation()).valid, true);
  for (const field of ["liveService", "crossTenant", "sharedService"]) {
    assert.equal(validateKnowledgePolicyEvidence({
      ...knowledgePolicy(),
      [field]: true,
    }).valid, false);
  }
  assert.equal(validateKnowledgePolicyEvidence({
    ...knowledgePolicy(),
    endpoint: "service.invalid",
  }).valid, false);
  assert.equal(validateKnowledgeInvalidationEvidence({
    ...knowledgeInvalidation(),
    withdrawalRef: undefined,
  }).valid, false);
});

test("P6 fine-tuning evidence is lineage-bound and all jobs are disabled", () => {
  assert.equal(validateFineTuningGovernanceEvidence(governance()).valid, true);
  assert.equal(validateFineTuningEvaluationEvidence(evaluation()).valid, true);
  assert.equal(validateFineTuningArtifactEvidence(artifact()).valid, true);
  assert.equal(validateDisabledFineTuningJobEvidence(disabledJob()).valid, true);
  for (const field of Object.keys(disabledCapabilities)) {
    assert.equal(validateDisabledFineTuningJobEvidence({
      ...disabledJob(),
      [field]: true,
    }).valid, false);
  }
  assert.equal(validateFineTuningEvaluationEvidence({
    ...evaluation(),
    heldOutChecksum: "not-a-checksum",
  }).valid, false);
  assert.equal(validateDisabledFineTuningJobEvidence({
    ...disabledJob(),
    providerCallback() {},
  }).valid, false);
});

test("P6 aggregate uses strict schemas and fails closed on omitted real flags or secrets", () => {
  assert.equal(validateP6Evidence(p6Evidence()).valid, true);
  const omitted = adapter();
  delete omitted.realAdapter;
  assert.equal(validateMemoryAdapterEvidence(omitted).valid, false);
  assert.equal(validateP6Evidence({
    ...p6Evidence(),
    unsupported: true,
  }).valid, false);
  assert.equal(validateP6Evidence({
    ...p6Evidence(),
    fineTuningArtifacts: [{ ...artifact(), secret: "forbidden" }],
  }).valid, false);
  assert.equal(validateP6Evidence({
    ...p6Evidence(),
    knowledgePolicies: [{ ...knowledgePolicy(), workspaceId: "workspace.other" }],
  }).valid, false);
});
