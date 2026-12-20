const { createHash } = require("node:crypto");

const CONTRACT_LIFECYCLE_STATES = Object.freeze([
  "announced",
  "compatible",
  "restricted",
  "retired",
  "withdrawn",
]);
const CONTRACT_LIFECYCLE_TRANSITIONS = Object.freeze({
  announced: Object.freeze(["compatible"]),
  compatible: Object.freeze(["restricted"]),
  restricted: Object.freeze(["retired"]),
  retired: Object.freeze(["withdrawn"]),
  withdrawn: Object.freeze([]),
});
const CATALOG_DISCOVERY_TOP_K = 5;
const SUPPORTED_CONTRACT_VERSION = "1.0.0";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function auditRef(value) {
  return nonBlank(value) && /^audit:\/\/[A-Za-z0-9._~:/?%-]+$/.test(value);
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(Object.entries(value)
      .filter(([, child]) => child !== undefined)
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([key, child]) => [key, canonicalize(child)]));
  }
  return value;
}

function immutableDigest(value) {
  return createHash("sha256").update(JSON.stringify(canonicalize(value))).digest("hex");
}

function valid() {
  return { valid: true, reason: null };
}

function invalid(reason) {
  return { valid: false, reason };
}

function isCompatibleContractVersion(value) {
  if (!/^\d+\.\d+\.\d+$/.test(value ?? "")) return false;
  return Number(value.split(".")[0]) === Number(SUPPORTED_CONTRACT_VERSION.split(".")[0]);
}

function validateCanonicalScope(record, options = {}) {
  if (!isRecord(record)
      || !nonBlank(record.tenantId)
      || !nonBlank(record.workspaceId)
      || !nonBlank(record.environmentId)) {
    return invalid("Canonical scope requires exact tenantId, workspaceId, and environmentId.");
  }
  if (options.requestIdentity && (!nonBlank(record.requestId)
      || !nonBlank(record.actorId) || !nonBlank(record.actorRole))) {
    return invalid("Canonical scope lacks request and actor identity.");
  }
  return valid();
}

function normalizeCatalogTopK(topK) {
  const requested = Number.isInteger(topK) && topK >= 1 ? topK : CATALOG_DISCOVERY_TOP_K;
  if (requested > 10) {
    throw new TypeError("Catalog topK must be bounded between 1 and 10.");
  }
  const effective = Math.min(requested, CATALOG_DISCOVERY_TOP_K);
  return {
    requestedTopK: requested,
    effectiveTopK: effective,
    migrationWarning: requested > CATALOG_DISCOVERY_TOP_K
      ? "legacy-top-k-clamped"
      : null,
  };
}

function validateNewCatalogPersistence(record) {
  if (!isRecord(record) || !Number.isInteger(record.topK)
      || record.topK < 1 || record.topK > CATALOG_DISCOVERY_TOP_K) {
    return invalid("New catalog persistence must use an integer topK between 1 and 5.");
  }
  return valid();
}

function validateModelBinding(binding, inventory) {
  const scope = validateCanonicalScope(binding, { requestIdentity: true });
  if (!scope.valid) return scope;
  if (!nonBlank(binding.vendor) || !nonBlank(binding.id)
      || !nonBlank(binding.dispatchArgument)
      || !auditRef(binding.policyRef)
      || !auditRef(binding.inventoryRef)
      || binding.verificationState !== "verified"
      || !isCompatibleContractVersion(binding.contractVersion)
      || !(binding.vendor === "copilot"
        ? binding.dispatchArgument === binding.id
        : binding.dispatchArgument === `${binding.vendor}/${binding.id}`
          || binding.vendor === "customendpoint"
            && binding.dispatchArgument.startsWith(`${binding.vendor}/`)
            && binding.dispatchArgument.endsWith(`/${binding.id}`))) {
    return invalid("Model binding requires exact vendor, id, dispatch argument, policy, and verified inventory evidence.");
  }
  const models = Array.isArray(inventory) ? inventory : inventory?.models;
  if (!Array.isArray(models) || !models.some((model) =>
    model?.vendor === binding.vendor && model?.id === binding.id)) {
    return invalid("Model binding does not match the exact current inventory identity.");
  }
  return valid();
}

function createModelBinding(input, inventory) {
  const binding = {
    contractVersion: input.contractVersion ?? "1.0.0",
    tenantId: input.tenantId,
    workspaceId: input.workspaceId,
    environmentId: input.environmentId,
    requestId: input.requestId,
    actorId: input.actorId,
    actorRole: input.actorRole ?? "management-validator",
    vendor: input.vendor,
    id: input.id,
    dispatchArgument: input.dispatchArgument,
    policyRef: input.policyRef,
    verificationState: input.verificationState ?? "verified",
    inventoryRef: input.inventoryRef,
  };
  const result = validateModelBinding(binding, inventory);
  return result.valid ? { ...result, binding: Object.freeze(binding) } : result;
}

function validateContractLifecycle(record) {
  const scope = validateCanonicalScope(record, { requestIdentity: true });
  if (!scope.valid) return scope;
  if (!isCompatibleContractVersion(record.contractVersion)
      || !nonBlank(record.contractId)
      || !CONTRACT_LIFECYCLE_STATES.includes(record.state)
      || !auditRef(record.auditRef)
      || record.compatibility !== "preserved") {
    return invalid("Contract lifecycle requires supported identity, state, audit reference, and preserved compatibility.");
  }
  return valid();
}

function transitionContractLifecycle(record, nextState, context = {}) {
  const current = validateContractLifecycle(record);
  if (!current.valid) return current;
  if (!CONTRACT_LIFECYCLE_STATES.includes(nextState)
      || !(CONTRACT_LIFECYCLE_TRANSITIONS[record.state] ?? []).includes(nextState)) {
    return invalid(`Invalid contract lifecycle transition: ${record.state} -> ${nextState}.`);
  }
  if (context.actorRole !== "management-validator"
      || !nonBlank(context.actorId)
      || context.tenantId !== record.tenantId
      || context.workspaceId !== record.workspaceId
      || context.environmentId !== record.environmentId
      || context.requestId !== record.requestId
      || !auditRef(context.auditRef)) {
    return invalid("Contract lifecycle transition requires exact Management decision authority.");
  }
  const next = {
    ...record,
    state: nextState,
    decision: {
      actorId: context.actorId,
      actorRole: "management-validator",
      requestId: context.requestId,
      auditRef: context.auditRef,
    },
  };
  const lifecycleDigest = immutableDigest(next);
  return { valid: true, reason: null, record: Object.freeze({ ...next, lifecycleDigest }) };
}

function evidenceOperationMapping(record, restore) {
  if (restore === "recovery") {
    return { role: "management-recovery", state: "recovered" };
  }
  if (restore === true) {
    return { role: "management-rollback", state: "rolledBack" };
  }
  if (restore === false && record?.state === "recovered") {
    return { role: "management-recovery", state: "recovered" };
  }
  return { role: "management-validator", state: "applied" };
}

function validateProposalLiveEvidence(record, restore = false) {
  const mapping = evidenceOperationMapping(record, restore);
  const expectedRole = mapping.role;
  const expectedState = mapping.state;
  const scope = validateCanonicalScope(record, { requestIdentity: true });
  if (!scope.valid) return scope;
  if (record.actorRole !== expectedRole
      || record.state !== expectedState
      || !/^[a-f0-9]{64}$/i.test(record.proposalDigest ?? "")
      || !/^[a-f0-9]{64}$/i.test(record.scopeDigest ?? "")
      || record.scopeDigest !== immutableDigest({
        tenantId: record.tenantId,
        workspaceId: record.workspaceId,
        environmentId: record.environmentId,
      })
      || !auditRef(record.decisionRef)
      || !auditRef(record.evidenceRef)) {
    return invalid(`${expectedState} evidence lacks exact scope, digest, actor, decision, or audit binding.`);
  }
  return valid();
}

module.exports = {
  SUPPORTED_CONTRACT_VERSION,
  CONTRACT_LIFECYCLE_STATES,
  CONTRACT_LIFECYCLE_TRANSITIONS,
  CATALOG_DISCOVERY_TOP_K,
  auditRef,
  immutableDigest,
  isCompatibleContractVersion,
  validateCanonicalScope,
  normalizeCatalogTopK,
  validateNewCatalogPersistence,
  validateModelBinding,
  createModelBinding,
  validateContractLifecycle,
  transitionContractLifecycle,
  evidenceOperationMapping,
  validateProposalLiveEvidence,
};
