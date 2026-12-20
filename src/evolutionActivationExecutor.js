"use strict";

const { createEvolutionApprovalTrustValidator } = require("./evolutionApprovalTrust.js");
const {
  validateEvolutionBaselineSnapshot,
  snapshotDigest,
} = require("./evolutionBaselineSnapshot.js");

const TERMINAL_RECOVERY_STATES = Object.freeze(["baseline_verified", "explicit_blocked"]);
const REQUIRED_ADAPTER_METHODS = Object.freeze([
  "getOutcome",
  "acquireFence",
  "getActive",
  "captureBaseline",
  "appendJournal",
  "stage",
  "commit",
  "restore",
  "verifyHealth",
  "writeEvidence",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim() === value && value.length > 0;
}

function frozenResult(value) {
  return Object.freeze(value);
}

function scopeDigest(scope) {
  return snapshotDigest(scope);
}

function blocked(operation, reason, extra = {}) {
  return frozenResult({
    valid: false,
    operation,
    state: operation === "recovery-to-verified-baseline"
      ? "explicit_blocked"
      : "blocked",
    reason,
    mutation: false,
    ...extra,
  });
}

function failureReason(error, fallback) {
  try {
    return typeof error?.message === "string" && error.message.length > 0
      ? error.message
      : fallback;
  } catch {
    return fallback;
  }
}

function crash(adapter, point, activePoint) {
  if (point === activePoint) {
    adapter.crash?.({ point });
    const error = new Error(`Simulated crash at ${point}`);
    error.code = "EVOLUTION_CRASH";
    throw error;
  }
}

function createEvolutionActivationExecutor(options = {}) {
  const enabled = options.enabled === true;
  if (!options.adapter || typeof options.adapter !== "object") {
    throw new TypeError("Evolution execution adapter is required.");
  }
  if (!isRecord(options.trustRegistry)) {
    throw new TypeError("Evolution execution trust registry is required.");
  }
  if (typeof options.verifier !== "function") {
    throw new TypeError("Evolution execution approval verifier is required.");
  }
  const missing = REQUIRED_ADAPTER_METHODS.filter(
    (name) => typeof options.adapter[name] !== "function",
  );
  if (missing.length > 0) {
    throw new TypeError(`Evolution execution adapter lacks: ${missing.join(", ")}.`);
  }
  const trust = createEvolutionApprovalTrustValidator(options);
  const adapter = options.adapter;
  const operationalSafety = options.operationalSafety;
  const clock = options.clock ?? (() => Date.now());
  const crashPoint = options.crashPoint ?? null;

  function disabled(operation) {
    return blocked(operation, "Evolution activation execution is disabled.", {
      enabled: false,
      mutation: false,
    });
  }

  function validateEnvelope(input, purpose) {
    if (!isRecord(input)
        || !isRecord(input.scope)
        || !nonBlank(input.releaseId)
        || !nonBlank(input.modelId)
        || !nonBlank(input.actorId)
        || !nonBlank(input.idempotencyKey)
        || !isRecord(input.approval)
        || !isRecord(input.baseline)) {
      return { valid: false, reason: "Execution input is incomplete." };
    }
    const baselineResult = validateEvolutionBaselineSnapshot(input.baseline);
    if (!baselineResult.valid) return baselineResult;
    if (scopeDigest(input.scope) !== scopeDigest(input.baseline.scope)
        || input.modelId !== input.baseline.modelId
        || purpose !== "activate" && input.baseline.releaseId !== input.releaseId) {
      return {
        valid: false,
        reason: "Execution scope, model, release, and baseline do not agree.",
      };
    }
    if (purpose === "activate") {
      if (!isRecord(input.candidate)
          || !nonBlank(input.candidate.generation)
          || input.candidate.releaseId !== input.releaseId
          || input.candidate.modelId !== input.modelId
          || !isRecord(input.candidate.payload)
          || snapshotDigest(input.candidate.payload)
            !== input.candidate.payloadChecksum) {
        return {
          valid: false,
          reason: "Candidate generation and payload checksum are invalid.",
        };
      }
    } else if ([input, input.approval].some((record) =>
      Object.hasOwn(record, "candidate") || Object.hasOwn(record, "alternate"))) {
      return {
        valid: false,
        reason: `${purpose} cannot restore a candidate or alternate payload.`,
      };
    }
    const expected = {
      purpose,
      scope: input.scope,
      actorId: input.actorId,
      release: {
        releaseId: input.releaseId,
        modelId: input.modelId,
        payloadChecksum: purpose === "activate"
          ? input.candidate.payloadChecksum
          : input.baseline.payloadChecksum,
      },
      baseline: {
        snapshotId: input.baseline.snapshotId,
        checksum: input.baseline.checksum,
        lineageChecksum: input.baseline.lineageChecksum,
      },
      health: {
        checksum: input.baseline.healthChecksum,
      },
      candidate: purpose === "activate"
        ? {
            generation: input.candidate.generation,
            payloadChecksum: input.candidate.payloadChecksum,
          }
        : undefined,
    };
    const approvalResult = trust.validate(input.approval, expected);
    if (!approvalResult.valid) return approvalResult;
    if (input.approval.idempotencyKey !== input.idempotencyKey) {
      return { valid: false, reason: "Execution approval idempotency key mismatch." };
    }
    return { valid: true, reason: null, replayed: approvalResult.replayed };
  }

  function sameBaseline(active, baseline) {
    return active?.generation === baseline.generation
      && active?.releaseId === baseline.releaseId
      && active?.modelId === baseline.modelId
      && snapshotDigest(active?.payload) === baseline.payloadChecksum;
  }

  async function runRestore(operation, input, recovery) {
    const validation = validateEnvelope(input, operation);
    if (!validation.valid) return blocked(operation, validation.reason);
    const safetyResult = await enforceOperationalSafety(operation, input);
    if (!safetyResult.valid) return blocked(operation, safetyResult.reason);
    let previousOutcome;
    try {
      previousOutcome = await adapter.getOutcome(input.idempotencyKey, operation);
    } catch (error) {
      return blocked(operation, failureReason(
        error,
        "Recovery outcome lookup failed safely.",
      ));
    }
    if (previousOutcome?.state === "baseline_verified"
        && previousOutcome.baselineChecksum === input.baseline.checksum) {
      return frozenResult({
        valid: true,
        operation,
        state: "baseline_verified",
        reason: null,
        mutation: false,
        replayed: true,
        baselineChecksum: input.baseline.checksum,
      });
    }
    if (!recovery && input.killSwitch?.activated === true) {
      return blocked(operation, "Kill switch blocks normal rollback.");
    }
    let fence;
    try {
      crash(adapter, "before-baseline", crashPoint);
      fence = await adapter.acquireFence(input.scope, input.idempotencyKey, operation);
      const captured = await adapter.captureBaseline(input.scope, fence);
      if (captured?.checksum !== input.baseline.checksum
          || captured?.snapshotId !== input.baseline.snapshotId) {
        return blocked(operation, "Adapter baseline does not match the approved immutable baseline.");
      }
      crash(adapter, "after-baseline", crashPoint);
      await adapter.appendJournal({
        fence,
        operation,
        idempotencyKey: input.idempotencyKey,
        phase: "prepared",
        baselineChecksum: input.baseline.checksum,
      });
      crash(adapter, "after-journal-prepare", crashPoint);
      const expected = await adapter.getActive(input.scope);
      await adapter.restore(fence, input.baseline, {
        expectedRevision: expected.revision,
        approvedBaselineOnly: true,
      });
      crash(adapter, "during-restore", crashPoint);
      const health = await adapter.verifyHealth(input.scope, input.baseline);
      crash(adapter, "after-restore-before-evidence", crashPoint);
      if (!sameBaseline(await adapter.getActive(input.scope), input.baseline)
          || health?.verified !== true
          || health?.checksum !== input.baseline.healthChecksum) {
        return blocked(operation, "Restored baseline could not be verified with exact health evidence.");
      }
      await adapter.writeEvidence({
        fence,
        operation,
        idempotencyKey: input.idempotencyKey,
        state: "baseline_verified",
        baselineChecksum: input.baseline.checksum,
        healthChecksum: input.baseline.healthChecksum,
      });
      return frozenResult({
        valid: true,
        operation,
        state: "baseline_verified",
        reason: null,
        mutation: true,
        replayed: false,
        baselineChecksum: input.baseline.checksum,
      });
    } catch (error) {
      if (error?.code === "CAS_CONFLICT") {
        return blocked(operation, "Fencing or compare-and-set generation conflict.");
      }
      return blocked(operation, error.message, {
        mutation: true,
        interrupted: error?.code === "EVOLUTION_CRASH",
      });
    }
  }

  async function activate(input) {
    if (!enabled) return disabled("activate");
    const validation = validateEnvelope(input, "activate");
    if (!validation.valid) return blocked("activate", validation.reason);
    const safetyResult = await enforceOperationalSafety("activate", input);
    if (!safetyResult.valid) return blocked("activate", safetyResult.reason);
    const previousOutcome = await adapter.getOutcome(input?.idempotencyKey, "activate");
    if (previousOutcome?.state === "applied"
        && previousOutcome.releaseId === input?.releaseId) {
      return frozenResult({
        valid: true, operation: "activate", state: "applied", reason: null,
        mutation: false, replayed: true,
      });
    }
    if (input.killSwitch?.activated === true) {
      return blocked("activate", "Kill switch blocks forward activation.");
    }
    let fence;
    try {
      crash(adapter, "before-baseline", crashPoint);
      fence = await adapter.acquireFence(input.scope, input.idempotencyKey, "activate");
      const captured = await adapter.captureBaseline(input.scope, fence);
      if (captured?.checksum !== input.baseline.checksum) {
        return blocked("activate", "Adapter baseline does not match the approved baseline.");
      }
      crash(adapter, "after-baseline", crashPoint);
      await adapter.appendJournal({
        fence,
        operation: "activate",
        idempotencyKey: input.idempotencyKey,
        phase: "prepared",
        baselineChecksum: input.baseline.checksum,
      });
      crash(adapter, "after-journal-prepare", crashPoint);
      await adapter.stage(fence, input.candidate);
      crash(adapter, "after-stage", crashPoint);
      const active = await adapter.getActive(input.scope);
      crash(adapter, "before-commit", crashPoint);
      await adapter.commit(fence, {
        expectedRevision: active.revision,
        candidate: input.candidate,
        atomicActiveGeneration: true,
      });
      crash(adapter, "after-commit", crashPoint);
      const committed = await adapter.getActive(input.scope);
      if (committed.generation !== input.candidate.generation
          || committed.revision <= active.revision
          || snapshotDigest(committed.payload) !== input.candidate.payloadChecksum) {
        return blocked("activate", "Atomic active generation commit could not be verified.");
      }
      await adapter.writeEvidence({
        fence,
        operation: "activate",
        idempotencyKey: input.idempotencyKey,
        state: "applied",
        releaseId: input.releaseId,
        baselineChecksum: input.baseline.checksum,
        candidateChecksum: input.candidate.payloadChecksum,
      });
      return frozenResult({
        valid: true,
        operation: "activate",
        state: "applied",
        reason: null,
        mutation: true,
        replayed: false,
      });
    } catch (error) {
      if (error?.code === "CAS_CONFLICT") {
        return blocked("activate", "Fencing or compare-and-set generation conflict.");
      }
      return blocked("activate", error.message, {
        mutation: true,
        interrupted: error?.code === "EVOLUTION_CRASH",
      });
    }
  }

  async function enforceOperationalSafety(operation, input) {
    if (operationalSafety === undefined) {
      return operation === "recovery-to-verified-baseline"
        ? {
            valid: false,
            reason: "Recovery requires independently injected operational safety.",
          }
        : { valid: true, reason: null };
    }
    try {
      const evidence = {
        operation,
        input,
        scope: input.scope,
        expectedKillSwitchRevision: input.expectedKillSwitchRevision,
        telemetry: input.telemetry,
        drift: input.drift,
        cohort: input.cohort,
        revalidation: input.revalidation,
        baselineSnapshot: input.baseline,
      };
      const result = typeof operationalSafety === "function"
        ? await operationalSafety(operation, evidence)
        : isRecord(operationalSafety)
          && typeof operationalSafety.enforceOperation === "function"
          ? await operationalSafety.enforceOperation(evidence)
          : { valid: false, reason: "Operational safety interface is invalid." };
      if (!isRecord(result) || result.valid !== true) {
        return {
          valid: false,
          reason: result?.reason || "Operational safety enforcement blocked execution.",
        };
      }
      return result;
    } catch (error) {
      return {
        valid: false,
        reason: failureReason(error, "Operational safety enforcement failed safely."),
      };
    }
  }

  async function rollback(input) {
    if (!enabled) return disabled("rollback");
    return runRestore("rollback", input, false);
  }

  async function recover(input) {
    const operation = "recovery-to-verified-baseline";
    if (!enabled) return disabled(operation);
    try {
      const result = await runRestore(operation, input, true);
      if (TERMINAL_RECOVERY_STATES.includes(result?.state)) return result;
      return blocked(operation, "Recovery did not produce an allowed terminal state.");
    } catch (error) {
      return blocked(operation, failureReason(
        error,
        "Recovery execution failed safely.",
      ));
    }
  }

  return Object.freeze({
    enabled,
    clock,
    activate,
    rollback,
    recover,
  });
}

module.exports = {
  TERMINAL_RECOVERY_STATES,
  REQUIRED_ADAPTER_METHODS,
  createEvolutionActivationExecutor,
};
