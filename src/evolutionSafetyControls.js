"use strict";

const {
  CANARY_DURATION_HOURS,
  KILL_SWITCH_MAX_AGE_SECONDS,
  REVALIDATION_DAYS,
  immutableDigest,
  validateKillSwitch,
  validateRecoveryException,
} = require("./evolutionReleaseContracts.js");
const {
  validateEvolutionBaselineSnapshot,
} = require("./evolutionBaselineSnapshot.js");
const {
  createEvolutionApprovalTrustValidator,
} = require("./evolutionApprovalTrust.js");

const TELEMETRY_CHECKSUM_ALGORITHM = "SHA-256";
const RECOVERY_OPERATION = "recovery-to-verified-baseline";
const EVIDENCE_ELIGIBLE_STATE = "expansion_evidence_eligible";

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim() === value && value.length > 0;
}

function finiteNonNegative(value) {
  return typeof value === "number" && Number.isFinite(value) && value >= 0;
}

function sameScope(left, right) {
  return left?.tenantId === right?.tenantId
    && left?.workspaceId === right?.workspaceId
    && left?.environmentId === right?.environmentId;
}

function invalid(reason) {
  return Object.freeze({ valid: false, allowed: false, reason });
}

function allowed(reason = null, extra = {}) {
  return freezeDeep({
    valid: true,
    allowed: true,
    reason,
    mutation: false,
    ...extra,
  });
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function nowMs(clock) {
  try {
    const current = clock ?? (() => new Date());
    const value = current();
    const milliseconds = value instanceof Date ? value.getTime() : Date.parse(value);
    return Number.isFinite(milliseconds) ? milliseconds : null;
  } catch {
    return null;
  }
}

function policyPayload(policy) {
  const { checksum, ...payload } = policy;
  return payload;
}

function validateTelemetryPolicy(policy) {
  if (!isRecord(policy) || !isRecord(policy.scope)
      || !nonBlank(policy.policyId) || !sameScope(policy, policy.scope)
      || !Object.isFrozen(policy) || !isDeepFrozen(policy)
      || policy.checksumAlgorithm !== TELEMETRY_CHECKSUM_ALGORITHM
      || policy.liveMutation !== false
      || policy.activation !== false
      || policy.promotion !== false
      || !/^[a-f0-9]{64}$/i.test(policy.checksum ?? "")
      || policy.checksum !== immutableDigest(policyPayload(policy))) {
    return invalid("Telemetry policy must be immutable, exact-scope, and checksum verified.");
  }
  const thresholds = policy.thresholds;
  if (!isRecord(thresholds)
      || !Number.isSafeInteger(policy.maxAgeSeconds)
      || policy.maxAgeSeconds < 0
      || !Number.isSafeInteger(thresholds.minSampleCount)
      || thresholds.minSampleCount <= 0
      || !finiteNonNegative(thresholds.maxErrorDelta)
      || !finiteNonNegative(thresholds.maxErrorRate)
      || typeof thresholds.minPassDelta !== "number"
      || !Number.isFinite(thresholds.minPassDelta)
      || !finiteNonNegative(thresholds.minPassRate)
      || !finiteNonNegative(thresholds.maxLatencyMs)
      || !finiteNonNegative(thresholds.maxDriftScore)
      || thresholds.maxErrorRate > 1
      || thresholds.maxErrorDelta > 1
      || thresholds.minPassRate > 1
      || thresholds.minPassDelta < -1
      || thresholds.minPassDelta > 1) {
    return invalid("Telemetry policy thresholds are incomplete or invalid.");
  }
  return { valid: true, reason: null, policy };
}

function isDeepFrozen(value) {
  if (!isRecord(value) && !Array.isArray(value)) return true;
  return Object.isFrozen(value) && Object.values(value).every(isDeepFrozen);
}

function createTelemetryPolicy(input = {}) {
  if (!isRecord(input.scope)) return invalid("Telemetry policy exact scope is required.");
  const policy = {
    policyId: input.policyId,
    contractVersion: input.contractVersion,
    tenantId: input.scope.tenantId,
    workspaceId: input.scope.workspaceId,
    environmentId: input.scope.environmentId,
    scope: structuredClone(input.scope),
    maxAgeSeconds: input.maxAgeSeconds,
    thresholds: structuredClone(input.thresholds),
    liveMutation: false,
    activation: false,
    promotion: false,
    checksumAlgorithm: TELEMETRY_CHECKSUM_ALGORITHM,
  };
  policy.checksum = immutableDigest(policy);
  const frozen = freezeDeep(policy);
  return validateTelemetryPolicy(frozen);
}

function validateTelemetryChecksum(telemetry, policy, options = {}) {
  const policyResult = validateTelemetryPolicy(policy);
  if (!policyResult.valid) return policyResult;
  if (!isRecord(telemetry)
      || !sameScope(telemetry, policy.scope)
      || telemetry.policyChecksum !== policy.checksum
      || telemetry.checksumAlgorithm !== TELEMETRY_CHECKSUM_ALGORITHM
      || telemetry.liveMutation !== false
      || !/^[a-f0-9]{64}$/i.test(telemetry.checksum ?? "")) {
    return invalid("Telemetry is missing exact policy binding or checksum evidence.");
  }
  const { checksum, ...payload } = telemetry;
  if (immutableDigest(payload) !== checksum) {
    return invalid("Telemetry checksum does not match its exact evidence.");
  }
  const observedAt = Date.parse(telemetry.observedAt);
  const clock = nowMs(options.clock);
  if (!Number.isFinite(observedAt) || clock === null
      || observedAt > clock
      || clock - observedAt > policy.maxAgeSeconds * 1000) {
    return invalid("Telemetry evidence is stale, future-dated, or unverifiable.");
  }
  return { valid: true, reason: null, policy, telemetry };
}

function metric(metrics, name) {
  return isRecord(metrics) && finiteNonNegative(metrics[name])
    ? metrics[name]
    : null;
}

function enforceTelemetryPolicy(telemetry, policy, options = {}) {
  const checksumResult = validateTelemetryChecksum(telemetry, policy, options);
  if (!checksumResult.valid) return checksumResult;
  const { thresholds } = policy;
  const baseline = telemetry.baselineMetrics;
  const candidate = telemetry.candidateMetrics;
  if (!isRecord(baseline) || !isRecord(candidate)) {
    return invalid("Telemetry must include exact baseline and candidate aggregate metrics.");
  }
  const baselineSampleCount = baseline.sampleCount;
  const candidateSampleCount = candidate.sampleCount;
  const baselineErrorRate = metric(baseline, "errorRate");
  const candidateErrorRate = metric(candidate, "errorRate");
  const baselinePassRate = metric(baseline, "passRate");
  const candidatePassRate = metric(candidate, "passRate");
  const candidateLatency = metric(candidate, "latencyMs");
  const candidateDrift = metric(candidate, "driftScore");
  if (!Number.isSafeInteger(baselineSampleCount)
      || !Number.isSafeInteger(candidateSampleCount)
      || [baselineErrorRate,
    candidateErrorRate, baselinePassRate, candidatePassRate,
    candidateLatency, candidateDrift].some((value) => value === null)
      || baselineErrorRate > 1 || candidateErrorRate > 1
      || baselinePassRate > 1 || candidatePassRate > 1) {
    return invalid("Telemetry aggregate metrics are incomplete or out of range.");
  }
  if (baselineSampleCount < thresholds.minSampleCount
      || candidateSampleCount < thresholds.minSampleCount) {
    return invalid("Telemetry sample count is below the immutable minimum.");
  }
  if (candidateErrorRate - baselineErrorRate > thresholds.maxErrorDelta) {
    return invalid("Telemetry candidate error delta breaches policy.");
  }
  if (candidateErrorRate > thresholds.maxErrorRate) {
    return invalid("Telemetry candidate error rate breaches policy.");
  }
  if (candidatePassRate - baselinePassRate < thresholds.minPassDelta) {
    return invalid("Telemetry candidate pass delta breaches policy.");
  }
  if (candidatePassRate < thresholds.minPassRate) {
    return invalid("Telemetry candidate pass rate breaches policy.");
  }
  if (candidateLatency > thresholds.maxLatencyMs) {
    return invalid("Telemetry candidate latency breaches policy.");
  }
  if (candidateDrift > thresholds.maxDriftScore) {
    return invalid("Telemetry candidate drift breaches policy.");
  }
  return allowed(null, { policyChecksum: policy.checksum, telemetryChecksum: telemetry.checksum });
}

function validateCanaryEvidence(cohort, evidence, policy, options = {}) {
  if (!isRecord(cohort) || cohort.durationHours !== CANARY_DURATION_HOURS
      || cohort.manualExpansion !== true || cohort.automaticPromotion !== false
      || cohort.selfPromotion !== false || cohort.liveMutation !== false
      || cohort.state !== "candidate" || !validEvidenceWindow(cohort, options.clock)) {
    return invalid("Canary evidence must cover the complete 24-hour candidate cohort.");
  }
  if (!sameScope(cohort, evidence) || !sameScope(cohort, policy?.scope)) {
    return invalid("Canary, telemetry, and policy scopes must agree exactly.");
  }
  const telemetryResult = enforceTelemetryPolicy(evidence, policy, options);
  if (!telemetryResult.valid) return telemetryResult;
  return allowed(null, {
    state: EVIDENCE_ELIGIBLE_STATE,
    evidenceOnly: true,
    liveMutation: false,
    automaticPromotion: false,
    selfPromotion: false,
  });
}

function validEvidenceWindow(cohort, clock) {
  const startedAt = Date.parse(cohort.startedAt);
  const observedAt = Date.parse(cohort.endedAt);
  return Number.isFinite(startedAt) && Number.isFinite(observedAt)
    && observedAt - startedAt === CANARY_DURATION_HOURS * 60 * 60 * 1000
    && observedAt <= nowMs(clock);
}

function validateDriftEvidence(drift) {
  if (!isRecord(drift) || drift.state !== "none" || drift.liveMutation !== false) {
    return invalid("Drift evidence is missing or indicates an unresolved drift breach.");
  }
  return allowed();
}

function validateRevalidationEvidence(revalidation) {
  if (!isRecord(revalidation) || revalidation.intervalDays !== REVALIDATION_DAYS
      || revalidation.automatic !== false || revalidation.state !== "scheduled"
      || revalidation.liveMutation !== false) {
    return invalid("Revalidation must remain an explicit non-mutating 30-day schedule.");
  }
  return allowed();
}

function validateRecoverySafety(operation, input, options) {
  if (operation !== RECOVERY_OPERATION) return null;
  const recoveryInputs = [
    input,
    input?.approval,
    options?.recoveryApproval,
    options?.recovery,
  ];
  if (recoveryInputs.some((record) => isRecord(record)
      && (Object.hasOwn(record, "candidate") || Object.hasOwn(record, "alternate")))) {
    return invalid("Recovery cannot contain a candidate or alternate payload.");
  }
  if (isRecord(input?.scope) && isRecord(input?.approval)) {
    const baselineResult = validateEvolutionBaselineSnapshot(input.baseline);
    if (!baselineResult.valid) return baselineResult;
    if (!sameScope(input.scope, input.baseline.scope)
        || input.releaseId !== input.baseline.releaseId
        || input.modelId !== input.baseline.modelId
        || input.idempotencyKey !== input.approval.idempotencyKey
        || input.baseline.healthyEvidence?.verified !== true) {
      return invalid("Executor recovery must identify only the exact healthy verified baseline.");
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
    const approval = trust.validate(input.approval, {
      purpose: RECOVERY_OPERATION,
      scope: input.scope,
      actorId: input.actorId,
      release: {
        releaseId: input.baseline.releaseId,
        modelId: input.baseline.modelId,
        payloadChecksum: input.baseline.payloadChecksum,
      },
      baseline: {
        snapshotId: input.baseline.snapshotId,
        checksum: input.baseline.checksum,
        lineageChecksum: input.baseline.lineageChecksum,
      },
      health: { checksum: input.baseline.healthChecksum },
    });
    if (!approval.valid) return approval;
    return allowed();
  }
  if (!Object.hasOwn(options, "baselineSnapshot")
      || !Object.hasOwn(options, "recoveryApproval")
      || !Object.hasOwn(options, "recoveryEvidence")) {
    return invalid("Recovery requires independently verified baseline approval and health evidence.");
  }
  const baselineResult = validateEvolutionBaselineSnapshot(options.baselineSnapshot);
  if (!baselineResult.valid) return baselineResult;
  const recovery = validateRecoveryException(input, options.killSwitch, options);
  if (!recovery.valid) return recovery;
  return allowed();
}

async function createKillSwitchRefresh({ adapter, scope, expectedRevision, options = {} }) {
  if (!adapter || typeof adapter.refreshKillSwitch !== "function") {
    return invalid("Kill-switch refresh adapter is unavailable.");
  }
  let state;
  try {
    state = await adapter.refreshKillSwitch(structuredClone(scope), expectedRevision);
  } catch (error) {
    return invalid(`Kill-switch refresh failed safely: ${error.message}`);
  }
  if (!isRecord(state) || !sameScope(state, scope)) {
    return invalid("Kill-switch refresh did not return the exact requested scope.");
  }
  const result = validateKillSwitch(state, {
    ...options,
    expectedKillSwitchRevision: expectedRevision,
  });
  if (!result.valid) return result;
  return freezeDeep({
    ...result,
    allowed: state.activated !== true,
    state,
    expectedRevision,
    freshnessSeconds: KILL_SWITCH_MAX_AGE_SECONDS,
  });
}

function createEvolutionSafetyControls(options = {}) {
  const enabled = options.enabled === true;
  const clock = options.clock ?? (() => new Date());
  const adapter = options.adapter;
  const policy = options.telemetryPolicy;

  async function refreshKillSwitch(scope, expectedRevision) {
    if (!enabled) return invalid("Operational safety controls are disabled.");
    const observedAt = nowMs(clock);
    if (observedAt === null) {
      return invalid("Operational safety clock is unavailable or invalid.");
    }
    return createKillSwitchRefresh({
      adapter,
      scope,
      expectedRevision,
      options: {
        trustRegistry: options.trustRegistry,
        verifier: options.verifier,
        now: new Date(observedAt),
      },
    });
  }

  async function enforceOperation(context = {}) {
    if (!enabled) return invalid("Operational safety controls are disabled.");
    if (!isRecord(context.scope)) return invalid("Safety enforcement requires exact scope.");
    const kill = await refreshKillSwitch(
      context.scope,
      context.expectedKillSwitchRevision,
    );
    if (!kill.valid) return kill;
    const operation = context.operation;
    if (kill.state.activated === true && operation !== RECOVERY_OPERATION) {
      return invalid("Current kill switch blocks normal execution.");
    }
    if (kill.state.activated !== true && operation === RECOVERY_OPERATION) {
      return invalid("Recovery exception requires an active exact-scope kill switch.");
    }
    const recovery = validateRecoverySafety(operation, context.input ?? context, {
      ...options,
      ...context,
      killSwitch: kill.state,
      expectedKillSwitchRevision: context.expectedKillSwitchRevision,
    });
    if (recovery && !recovery.valid) return recovery;
    if (operation === "canary" && context.cohort === undefined) {
      return invalid("Canary enforcement requires complete 24-hour cohort evidence.");
    }
    if (operation === "revalidation" && context.revalidation === undefined) {
      return invalid("Revalidation enforcement requires an explicit 30-day schedule.");
    }

    const telemetryResult = enforceTelemetryPolicy(
      context.telemetry,
      policy,
      { clock },
    );
    if (!telemetryResult.valid) return telemetryResult;
    if (!sameScope(context.scope, policy?.scope)) {
      return invalid("Telemetry policy is not bound to the exact operation scope.");
    }
    const driftResult = validateDriftEvidence(context.drift);
    if (!driftResult.valid) return driftResult;
    if (!sameScope(context.scope, context.drift)) {
      return invalid("Drift evidence is not bound to the exact operation scope.");
    }

    let revalidation = null;
    if (context.revalidation !== undefined) {
      revalidation = validateRevalidationEvidence(context.revalidation);
      if (!revalidation.valid) return revalidation;
      if (!sameScope(context.scope, context.revalidation)) {
        return invalid("Revalidation is not bound to the exact operation scope.");
      }
    }
    let canary = null;
    if (context.cohort !== undefined) {
      canary = validateCanaryEvidence(context.cohort, context.telemetry, policy, { clock });
      if (!canary.valid) return canary;
    }
    return allowed(null, {
      killSwitch: kill.state,
      killSwitchRevision: kill.expectedRevision,
      telemetry: telemetryResult,
      drift: driftResult,
      revalidation,
      canary,
      recovery: recovery ?? null,
      evidenceState: canary?.state ?? "validated",
    });
  }

  return Object.freeze({
    enabled,
    refreshKillSwitch,
    enforceOperation,
    validateTelemetryPolicy,
    enforceTelemetryPolicy,
    validateCanaryEvidence,
  });
}

module.exports = {
  TELEMETRY_CHECKSUM_ALGORITHM,
  RECOVERY_OPERATION,
  EVIDENCE_ELIGIBLE_STATE,
  createTelemetryPolicy,
  validateTelemetryPolicy,
  validateTelemetryChecksum,
  enforceTelemetryPolicy,
  validateCanaryEvidence,
  validateDriftEvidence,
  validateRevalidationEvidence,
  createKillSwitchRefresh,
  createEvolutionSafetyControls,
};
