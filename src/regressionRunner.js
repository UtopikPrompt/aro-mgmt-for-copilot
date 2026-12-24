const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const {
  REGRESSION_SCHEMA_VERSION,
  REGRESSION_STATES,
  REGRESSION_TERMINAL_OUTCOMES,
  REGRESSION_CALLBACK_TTL_MS,
  RESULT_FIELDS,
  parseRegressionCatalog,
  normalizeObservedResult,
  compareRegressionResult,
} = require("./regressionSchema");

const REGRESSION_STORE_KEY_V2 = "aro-mgmt.regressionRuns.v2";
const REGRESSION_STORE_KEY = "aro-mgmt.regressionRuns.v3";
const REGRESSION_ENABLED_SETTING = "aroMgmt.regression.enabled";
const COMPLETION_TOOL_ID = "UtopikPrompt.aro-mgmt-for-copilot/aroCompleteRegressionAttempt";
const PLAN_METADATA = Object.freeze({
  planId: "regression-batch-orchestration-v3-preflight-1",
  owner: "GeneralCodingSpecialist",
  route: "Code/complex",
  fingerprint: "2171063da25065e894ede2667c8efe17e4971566deac1f86d659740f6ec02d62",
});
const CALLBACK_ATTESTATIONS = Object.freeze({
  source: "management-completion-tool",
  method: "coordinator-attested",
  hostObserved: false,
});
const CONTINUABLE_OUTCOMES = Object.freeze(["PASS", "FAIL"]);

function clone(value) {
  return JSON.parse(JSON.stringify(value));
}

function hash(value) {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function createId(prefix) {
  return `${prefix}-${crypto.randomUUID()}`;
}

function isObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function validV2Store(value) {
  return isObject(value) && value.schemaVersion === 2
    && Array.isArray(value.runs)
    && value.runs.every((run) =>
      isObject(run) && typeof run.id === "string"
      && typeof run.catalogId === "string"
      && Array.isArray(run.attempts) && Array.isArray(run.events)
      && run.attempts.every((attempt) =>
        isObject(attempt) && typeof attempt.id === "string"
        && typeof attempt.correlationId === "string"));
}

function validV3Store(value) {
  const allowedRootKeys = [
    "schemaVersion",
    "planMetadata",
    "activeCorrelationId",
    "batches",
    "runs",
    "migratedFromV2",
  ];
  if (!isObject(value) || value.schemaVersion !== REGRESSION_SCHEMA_VERSION
    || Object.keys(value).some((key) => !allowedRootKeys.includes(key))
    || (Object.hasOwn(value, "migratedFromV2") && value.migratedFromV2 !== true)
    || !Array.isArray(value.runs) || !Array.isArray(value.batches)
    || !(value.activeCorrelationId === null
      || typeof value.activeCorrelationId === "string")
    || !isObject(value.planMetadata)
    || Object.keys(value.planMetadata).sort().join(",")
      !== Object.keys(PLAN_METADATA).sort().join(",")
    || Object.keys(PLAN_METADATA).some((key) =>
      value.planMetadata[key] !== PLAN_METADATA[key])) {
    return false;
  }
  const runsValid = value.runs.every((run) =>
    isObject(run) && typeof run.id === "string" && typeof run.catalogId === "string"
    && Array.isArray(run.attempts) && Array.isArray(run.events)
    && run.attempts.every((attempt) =>
      isObject(attempt) && typeof attempt.id === "string"
      && typeof attempt.correlationId === "string"
      && REGRESSION_STATES.includes(attempt.state))
  );
  const batchesValid = value.batches.every((batch) =>
    isObject(batch) && typeof batch.id === "string"
    && Array.isArray(batch.catalogIds) && batch.catalogIds.every((id) =>
      typeof id === "string")
    && Array.isArray(batch.selectedCatalogIds)
    && batch.selectedCatalogIds.every((id) => batch.catalogIds.includes(id))
    && REGRESSION_STATES.includes(batch.state)
    && batch.state !== "CANCELLING");
  const activeAttempts = value.runs.flatMap((run) =>
    run.attempts.filter((attempt) =>
      ["PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING"]
        .includes(attempt.state)));
  return runsValid && batchesValid
    && activeAttempts.length === (value.activeCorrelationId === null ? 0 : 1)
    && (value.activeCorrelationId === null
      || activeAttempts[0]?.correlationId === value.activeCorrelationId);
}

function migrateV2(value) {
  const runs = clone(value.runs).map((run) => {
    run.planMetadata = { ...PLAN_METADATA };
    run.attempts = run.attempts.map((attempt) => {
      const outcome = terminalOutcomeFromLegacy(attempt, run.events);
      return {
        ...attempt,
        state: outcome ?? "AWAITING_CALLBACK",
        ...(outcome ? { terminalOutcome: outcome } : {}),
      };
    });
    return run;
  });
  return {
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    planMetadata: { ...PLAN_METADATA },
    activeCorrelationId: runs.flatMap((run) => run.attempts)
      .find((attempt) => !attempt.terminalOutcome)?.correlationId ?? null,
    batches: [],
    runs,
    migratedFromV2: true,
  };
}

function terminalOutcomeFromLegacy(attempt, events) {
  const terminal = [...events].reverse().find((event) =>
    event.correlationId === attempt.correlationId
    && ["completion", "cancelled", "finalized-unknown"].includes(event.type));
  if (terminal?.type === "completion") return terminal.outcome;
  if (terminal?.type === "cancelled") return "CANCELLED";
  if (terminal?.type === "finalized-unknown") return "UNKNOWN";
  return null;
}

function emptyStore() {
  return {
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    planMetadata: { ...PLAN_METADATA },
    activeCorrelationId: null,
    batches: [],
    runs: [],
  };
}

function summarizeAttempt(attempt) {
  return attempt.terminalOutcome ?? attempt.state ?? "NOT_STARTED";
}

function publicRun(run) {
  const attempts = run.attempts.map((attempt) => ({
    ...clone(attempt),
    handoffAccepted: attempt.handoffAccepted === true,
    recoverable: attempt.state === "CANCELLING"
      || (attempt.state === "PREFLIGHT" && attempt.handoffAccepted !== true),
    outcome: summarizeAttempt(attempt),
    terminalState: attempt.terminalOutcome
      ? ["PASS", "FAIL"].includes(attempt.terminalOutcome)
        ? "COMPLETED"
        : attempt.terminalOutcome
      : "ACTIVE",
  }));
  return {
    ...clone(run),
    attempts,
    outcome: attempts.at(-1)?.outcome ?? "NOT_STARTED",
  };
}

function validateCompletionEvidence(evidence) {
  if (!evidence || typeof evidence !== "object" || Array.isArray(evidence)
    || Object.keys(evidence).sort().join(",") !== "attestation,checks,profile,worktree") {
    return false;
  }
  const attestation = evidence.attestation;
  if (!attestation || typeof attestation !== "object" || Array.isArray(attestation)
    || Object.keys(attestation).sort().join(",") !== "hostObserved,method,source"
    || attestation.source !== CALLBACK_ATTESTATIONS.source
    || attestation.method !== CALLBACK_ATTESTATIONS.method
    || attestation.hostObserved !== CALLBACK_ATTESTATIONS.hostObserved) {
    return false;
  }
  if (!["preserved", "no-mutation", "stop-and-report", "not-applicable"]
    .includes(evidence.worktree?.status)
    || evidence.worktree?.source !== "coordinator-attested"
    || Object.keys(evidence.worktree ?? {}).sort().join(",") !== "source,status") {
    return false;
  }
  if (evidence.profile?.extensionMode !== "development"
    || evidence.profile?.isolation !== "user-attested"
    || Object.keys(evidence.profile ?? {}).sort().join(",") !== "extensionMode,isolation") {
    return false;
  }
  return Array.isArray(evidence.checks) && evidence.checks.length <= 20
    && evidence.checks.every((check) =>
      check && typeof check === "object" && !Array.isArray(check)
      && Object.keys(check).sort().join(",") === "name,outcome"
      && typeof check.name === "string" && check.name.length > 0
      && check.name.length <= 120
      && ["passed", "failed", "unknown", "not-applicable"].includes(check.outcome));
}

function createRegressionRunner({ stateStore, catalogPath, handoff, clock = () => new Date() }) {
  let queue = Promise.resolve();
  const pendingHandoffs = new Map();
  let memory = emptyStore();
  let readOnly = null;
  let readOnlyEvidence = null;
  const transact = (operation) => {
    const task = queue.catch(() => {}).then(operation);
    queue = task.catch(() => {});
    return task;
  };

  function preserveRawState(rawState) {
    try {
      const serialized = JSON.stringify(rawState);
      return serialized === undefined
        ? { type: typeof rawState, value: String(rawState) }
        : JSON.parse(serialized);
    } catch (error) {
      return {
        type: typeof rawState,
        value: (() => {
          try {
            return String(rawState);
          } catch {
            return "[unprintable]";
          }
        })(),
        serializationError: error.message,
      };
    }
  }

  function blockReadOnly(reason, evidence) {
    if (readOnly) return readOnly;
    readOnlyEvidence = {
      ...evidence,
      rawState: preserveRawState(evidence.rawState),
    };
    readOnly = `${reason} Preserved evidence: ${JSON.stringify(readOnlyEvidence)}`;
    return readOnly;
  }

  function ensureWritable() {
    if (readOnly) throw new Error(readOnly);
  }

  try {
    const v3 = stateStore.get(REGRESSION_STORE_KEY);
    if (v3 !== undefined) {
      if (validV3Store(v3)) memory = clone(v3);
      else {
        blockReadOnly("The v3 regression store is malformed; regression state is blocked read-only.", {
          kind: "v3-initial-read-validation-mismatch",
          rawState: v3,
        });
      }
    } else {
      const v2 = stateStore.get(REGRESSION_STORE_KEY_V2);
      if (v2 !== undefined) {
        if (validV2Store(v2)) memory = migrateV2(v2);
        else {
          blockReadOnly("The legacy v2 regression store is malformed. It is preserved read-only.", {
            kind: "v2-initial-read-validation-mismatch",
            rawState: v2,
          });
        }
      }
    }
  } catch (error) {
    blockReadOnly("Regression state could not be read; regression state is blocked read-only.", {
      kind: "initial-read-error",
      error: error.message,
      rawState: undefined,
    });
  }

  let migrationNeeded = false;
  try {
    migrationNeeded = !readOnly && stateStore.get(REGRESSION_STORE_KEY) === undefined;
  } catch (error) {
    blockReadOnly("Regression state could not be re-read; regression state is blocked read-only.", {
      kind: "initial-reread-error",
      error: error.message,
      rawState: undefined,
    });
  }
  const initialization = migrationNeeded
    ? transact(() => writeStore(memory)).catch((error) => {
      blockReadOnly("Regression state could not be initialized atomically; regression state is blocked read-only.", {
        kind: "initial-write-error",
        error: error.message,
        rawState: undefined,
      });
    })
    : Promise.resolve();

  const readStore = () => {
    ensureWritable();
    let raw;
    try {
      raw = stateStore.get(REGRESSION_STORE_KEY);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be parsed on read; regression state is blocked read-only.", {
        kind: "v3-read-parse-mismatch",
        error: error.message,
        rawState: undefined,
      });
      throw new Error(readOnly);
    }
    let rawIsValid = true;
    try {
      rawIsValid = raw === undefined || validV3Store(raw);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be validated on read; regression state is blocked read-only.", {
        kind: "v3-read-validation-error",
        error: error.message,
        rawState: raw,
      });
      throw new Error(readOnly);
    }
    if (!rawIsValid) {
      blockReadOnly("The v3 regression store became malformed; regression state is blocked read-only.", {
        kind: "v3-read-validation-mismatch",
        rawState: raw,
      });
      throw new Error(readOnly);
    }
    try {
      memory = clone(raw ?? memory);
      return clone(memory);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be cloned on read; regression state is blocked read-only.", {
        kind: "v3-read-clone-mismatch",
        error: error.message,
        rawState: raw,
      });
      throw new Error(readOnly);
    }
  };

  async function writeStore(store) {
    ensureWritable();
    if (!validV3Store(store)) throw new Error("Refusing to persist malformed v3 regression state.");
    await stateStore.update(REGRESSION_STORE_KEY, clone(store));
    let readBack;
    try {
      readBack = stateStore.get(REGRESSION_STORE_KEY);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be parsed after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-parse-mismatch",
        error: error.message,
        rawState: undefined,
      });
      throw new Error(readOnly);
    }
    let readBackIsValid;
    try {
      readBackIsValid = validV3Store(readBack);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be validated after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-validation-error",
        error: error.message,
        rawState: readBack,
      });
      throw new Error(readOnly);
    }
    if (!readBackIsValid) {
      blockReadOnly("Regression v3 state failed validation after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-validation-mismatch",
        rawState: readBack,
      });
      throw new Error(readOnly);
    }
    let expectedHash;
    let actualHash;
    try {
      expectedHash = hash(store);
      actualHash = hash(readBack);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be hashed after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-hash-error",
        error: error.message,
        rawState: readBack,
      });
      throw new Error(readOnly);
    }
    if (actualHash !== expectedHash) {
      blockReadOnly("Regression v3 state write/readback hash mismatch; regression state is blocked read-only.", {
        kind: "v3-write-readback-hash-mismatch",
        expectedHash,
        actualHash,
        rawState: readBack,
      });
      throw new Error(readOnly);
    }
    memory = clone(readBack);
  }

  const readCatalog = () => {
    ensureWritable();
    return parseRegressionCatalog(fs.readFileSync(path.resolve(catalogPath), "utf8"));
  };

  function batchProgress(batch, store) {
    const outcomes = batch.catalogIds.map((catalogId) => {
      const run = store.runs.find((candidate) =>
        candidate.catalogId === catalogId && candidate.batchId === batch.id);
      const attempt = run?.attempts.at(-1);
      const outcome = attempt ? summarizeAttempt(attempt) : "NOT_STARTED";
      return {
        catalogId,
        outcome,
        ...(attempt?.outcomeScope ? { scope: attempt.outcomeScope } : {}),
      };
    });
    const completed = outcomes.filter(({ outcome }) =>
      REGRESSION_TERMINAL_OUTCOMES.includes(outcome)).length;
    const stopped = outcomes.find((item) =>
      ["CANCELLING", "UNKNOWN", "BLOCKED", "CANCELLED"].includes(item.outcome)
      || (item.outcome === "NOT_EXECUTABLE" && item.scope !== "scenario"));
    const activeCorrelationIds = store.runs.flatMap((run) =>
      run.attempts.filter((attempt) =>
        ["PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING"]
          .includes(attempt.state))
        .map((attempt) => attempt.correlationId));
    const nextCatalogId = stopped || activeCorrelationIds.length
      ? null
      : outcomes.find(({ outcome }) => outcome === "NOT_STARTED")?.catalogId ?? null;
    const canContinue = !stopped && activeCorrelationIds.length === 0
      && outcomes.every(({ outcome }) =>
        ["NOT_STARTED", "PASS", "FAIL", "NOT_EXECUTABLE"].includes(outcome));
    const handoffReason = activeCorrelationIds.length
      ? `Handoff blocked while an active regression correlation is awaiting settlement (${activeCorrelationIds.join(", ")}).`
      : stopped
        ? `Handoff blocked because ${stopped.catalogId} is ${stopped.outcome}.`
        : nextCatalogId
          ? "Handoff is eligible."
          : "Handoff blocked because the batch has no pending scenario.";
    return {
      completed,
      total: outcomes.length,
      outcomes,
      nextCatalogId,
      canContinue,
      handoffEligibility: {
        eligible: canContinue && nextCatalogId !== null,
        canContinue,
        activeCorrelationIds,
        reason: handoffReason,
      },
    };
  }

  async function createBatch({ catalogIds } = {}) {
    await initialization;
    ensureWritable();
    const catalog = readCatalog();
    if (!catalog.executable) {
      return { outcome: "NOT_EXECUTABLE", scope: "global", errors: catalog.errors };
    }
    const requested = Array.isArray(catalogIds)
      ? [...new Set(catalogIds)]
      : catalog.entries.map(({ id }) => id);
    if (!requested.length || requested.some((id) =>
      !catalog.entries.some((entry) => entry.id === id))) {
      return { outcome: "NOT_EXECUTABLE", scope: "global", errors: ["Batch selection is invalid."] };
    }
    return transact(async () => {
      const store = readStore();
      const now = clock().toISOString();
      const batch = {
        id: createId("batch"),
        schemaVersion: REGRESSION_SCHEMA_VERSION,
        planMetadata: { ...PLAN_METADATA },
        catalogFingerprint: catalog.fingerprint,
        catalogIds: requested,
        selectedCatalogIds: requested,
        state: "PREFLIGHT",
        createdAt: now,
        updatedAt: now,
      };
      store.batches.push(batch);
      await writeStore(store);
      return clone(batch);
    });
  }

  async function setSelection(batchId, catalogIds) {
    await initialization;
    return transact(async () => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch) return { outcome: "NOT_EXECUTABLE", errors: ["Batch not found."] };
      const requested = [...new Set(catalogIds ?? [])];
      if (!requested.length || requested.some((id) => !batch.catalogIds.includes(id))) {
        return { outcome: "NOT_EXECUTABLE", errors: ["Batch selection is invalid."] };
      }
      batch.selectedCatalogIds = requested;
      batch.updatedAt = clock().toISOString();
      await writeStore(store);
      return clone(batch);
    });
  }

  async function begin({ catalogId, runId, batchId, preflight, explicitConfirmation }) {
    await initialization;
    ensureWritable();
    if (explicitConfirmation !== true && preflight?.confirmed !== true) {
      return { outcome: "NOT_EXECUTABLE", errors: ["Explicit user handoff confirmation is required."] };
    }
    const catalog = readCatalog();
    if (!catalog.executable) {
      return { outcome: "NOT_EXECUTABLE", scope: "global", errors: catalog.errors, storeUnchanged: true };
    }
    const entry = catalog.entries.find((candidate) => candidate.id === catalogId);
    if (!entry) return { outcome: "NOT_EXECUTABLE", scope: "scenario", errors: ["Unknown catalog ID."] };
    if (!preflight || preflight.confirmed !== true
      || preflight.worktree !== "preserved"
      || preflight.profileIsolation !== "user-attested") {
      return { outcome: "NOT_EXECUTABLE", scope: "scenario", errors: ["Preflight confirmation and attestations are required."] };
    }
    const correlationId = createId("correlation");
    const requestId = createId("request");
    const operationRunId = runId || createId("run");
    const startedAt = clock();
    const now = startedAt.toISOString();
    const expiresAt = new Date(startedAt.getTime() + REGRESSION_CALLBACK_TTL_MS).toISOString();
    const prompt = [
      "Run one Aro regression scenario using real Chat execution only. Do not mock tools, models, routing, callbacks, or results.",
      `Plan ID: ${PLAN_METADATA.planId}`,
      `Plan fingerprint: ${PLAN_METADATA.fingerprint}`,
      `Run ID: ${operationRunId}`,
      `Correlation ID: ${correlationId}`,
      `Request ID: ${requestId}`,
      `Catalog ID: ${entry.id}`,
      `Scenario: ${entry.title}`,
      entry.prompt,
      "Record only structured result evidence. Never include credentials, secrets, raw prompts, raw transcripts, or absolute user paths.",
      "After the invocation returns, call the language-model completion tool",
      COMPLETION_TOOL_ID,
      `with runId=${operationRunId}, correlationId=${correlationId}, requestId=${requestId}, the seven observed rubric fields, and coordinator-attested worktree/profile/check evidence.`,
      "These IDs are non-secret workflow linkage only. The extension validates one globally active exact Management-owned tuple and expiry; they do not authenticate the Chat caller.",
      `Submit before ${expiresAt}. Late, cancelled, duplicate, or unknown correlations are rejected.`,
      "HANDOFF_ACCEPTED is not execution proof, a PASS, or a terminal outcome.",
    ].join("\n\n");
    const prepared = await transact(async () => {
      const store = readStore();
      if (store.activeCorrelationId !== null) {
        return { outcome: "BLOCKED", errors: ["Another regression correlation is already active."], storeUnchanged: true };
      }
      const batch = batchId ? store.batches.find((candidate) => candidate.id === batchId) : null;
      if (batchId && !batch) {
        return { outcome: "NOT_EXECUTABLE", scope: "global", errors: ["Batch not found."] };
      }
      if (batch && !batch.selectedCatalogIds.includes(entry.id)) {
        return { outcome: "NOT_EXECUTABLE", scope: "scenario", errors: ["Scenario is not selected in this batch."] };
      }
      const existing = store.runs.find((run) => run.id === operationRunId);
      if (runId && (!existing || existing.catalogId !== entry.id)) {
        return { outcome: "NOT_EXECUTABLE", scope: "scenario", errors: ["The rerun target is missing or belongs to another scenario."] };
      }
      const attempt = {
        id: correlationId,
        correlationId,
        requestId,
        number: existing ? existing.attempts.length + 1 : 1,
        catalogId: entry.id,
        catalogFingerprint: catalog.fingerprint,
        startedAt: now,
        expiresAt,
        handoffOutcome: "PREFLIGHT",
        handoffAccepted: false,
        recoverable: true,
        state: "PREFLIGHT",
        completionMethod: "coordinator-attested",
        planMetadata: { ...PLAN_METADATA },
      };
      if (existing) {
        existing.attempts.push(clone(attempt));
        existing.updatedAt = now;
      } else {
        store.runs.push({
          id: operationRunId,
          ...(batchId ? { batchId } : {}),
          catalogId: entry.id,
          title: entry.title,
          planMetadata: { ...PLAN_METADATA },
          createdAt: now,
          updatedAt: now,
          preflight: {
            confirmed: true,
            worktree: "preserved",
            worktreeSource: "user-attested",
            profileIsolation: "user-attested",
            extensionMode: "development",
          },
          attempts: [clone(attempt)],
          events: [],
        });
      }
      if (batch) {
        batch.state = "PREFLIGHT";
        batch.updatedAt = now;
      }
      store.activeCorrelationId = correlationId;
      await writeStore(store);
      return { outcome: "PREFLIGHT", runId: operationRunId, correlationId, requestId };
    });
    if (prepared.outcome !== "PREFLIGHT") return prepared;
    const handoffPromise = Promise.resolve().then(() => handoff(prompt));
    pendingHandoffs.set(correlationId, handoffPromise);
    try {
      try {
        await handoffPromise;
      } catch (error) {
        await finalizeFailure(operationRunId, correlationId, "handoff-command-failed", "UNKNOWN");
        throw error;
      }
      return await transact(async () => {
        const store = readStore();
        const run = store.runs.find((candidate) => candidate.id === operationRunId);
        const attempt = run?.attempts.find((candidate) => candidate.id === correlationId);
        if (!attempt || store.activeCorrelationId !== correlationId
          || !["PREFLIGHT", "CANCELLING"].includes(attempt.state)) {
          return { outcome: "NOT_EXECUTABLE", errors: ["Prepared correlation is no longer active."] };
        }
        const cancellationPending = attempt.state === "CANCELLING";
        const settledAt = clock().toISOString();
        if (cancellationPending) {
          attempt.state = "CANCELLED";
          attempt.terminalOutcome = "CANCELLED";
          attempt.terminalAt = settledAt;
          attempt.recoverable = false;
          run.events.push({
            id: createId("event"),
            type: "cancelled",
            correlationId,
            recordedAt: settledAt,
            reason: "user-cancelled-before-handoff-settled",
            hostObserved: false,
          });
          store.activeCorrelationId = null;
          run.updatedAt = settledAt;
          const batch = run.batchId
            ? store.batches.find((candidate) => candidate.id === run.batchId)
            : null;
          if (batch) {
            batch.state = "CANCELLED";
            batch.updatedAt = settledAt;
          }
          await writeStore(store);
          return {
            outcome: "CANCELLED",
            runId: operationRunId,
            correlationId,
            requestId,
          };
        }
        run.events.push({
          id: createId("event"),
          type: "handoff-accepted",
          correlationId,
          recordedAt: settledAt,
        });
        attempt.handoffOutcome = "HANDOFF_ACCEPTED";
        attempt.handoffAccepted = true;
        attempt.recoverable = false;
        attempt.state = "AWAITING_CALLBACK";
        run.events.push({
          id: createId("event"),
          type: "awaiting-callback",
          correlationId,
          recordedAt: settledAt,
        });
        run.updatedAt = settledAt;
        await writeStore(store);
        return { outcome: "HANDOFF_ACCEPTED", runId: operationRunId, correlationId, requestId };
      });
    } finally {
      if (handoffPromise === pendingHandoffs.get(correlationId)) {
        pendingHandoffs.delete(correlationId);
      }
    }
  }

  async function finalizeFailure(runId, correlationId, reason, outcome) {
    return transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === runId);
      const attempt = run?.attempts.find((candidate) => candidate.correlationId === correlationId);
      if (!attempt || !["PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING"].includes(attempt.state)) {
        return null;
      }
      const terminalOutcome = attempt.state === "CANCELLING" ? "CANCELLED" : outcome;
      const now = clock().toISOString();
      run.events.push({
        id: createId("event"),
        type: terminalOutcome === "CANCELLED" ? "cancelled" : "finalized-unknown",
        correlationId,
        recordedAt: now,
        reason,
        hostObserved: false,
      });
      attempt.terminalOutcome = terminalOutcome;
      attempt.state = terminalOutcome;
      attempt.terminalAt = now;
      attempt.recoverable = false;
      if (store.activeCorrelationId === correlationId) store.activeCorrelationId = null;
      run.updatedAt = now;
      await writeStore(store);
      return publicRun(run);
    });
  }

  async function complete(input) {
    await initialization;
    ensureWritable();
    if (!input || typeof input !== "object" || Array.isArray(input)
      || Object.keys(input).sort().join(",")
        !== "correlationId,evidence,requestId,result,runId"
      || typeof input.runId !== "string" || typeof input.correlationId !== "string"
      || typeof input.requestId !== "string"
      || !normalizeObservedResult(input.result)
      || !validateCompletionEvidence(input.evidence)) {
      return { accepted: false, reason: "invalid-input" };
    }
    return transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === input.runId);
      const attempt = run?.attempts.find((candidate) =>
        candidate.correlationId === input.correlationId
        && candidate.requestId === input.requestId);
      if (!attempt) return { accepted: false, reason: "active-correlation-not-found" };
      if (attempt.terminalOutcome) {
        return { accepted: false, reason: "attempt-already-finalized" };
      }
      if (store.activeCorrelationId !== input.correlationId) {
        return { accepted: false, reason: "active-correlation-not-found" };
      }
      if (attempt.state !== "AWAITING_CALLBACK"
        || attempt.handoffAccepted !== true) {
        return { accepted: false, reason: "correlation-not-active" };
      }
      const callbackAt = clock();
      if (callbackAt.getTime() >= Date.parse(attempt.expiresAt)) {
        const now = callbackAt.toISOString();
        attempt.state = "UNKNOWN";
        attempt.terminalOutcome = "UNKNOWN";
        attempt.terminalAt = now;
        run.events.push({
          id: createId("event"),
          type: "finalized-unknown",
          correlationId: attempt.correlationId,
          recordedAt: now,
          reason: "callback-window-expired",
          hostObserved: false,
        });
        store.activeCorrelationId = null;
        run.updatedAt = now;
        await writeStore(store);
        return { accepted: false, reason: "callback-window-expired" };
      }
      const catalog = readCatalog();
      if (!catalog.executable) {
        return { accepted: false, reason: "catalog-not-executable" };
      }
      const entry = catalog.entries.find((candidate) => candidate.id === run.catalogId);
      if (!entry || catalog.fingerprint !== attempt.catalogFingerprint) {
        return { accepted: false, reason: "catalog-version-conflict" };
      }
      const observed = normalizeObservedResult(input.result);
      const outcome = compareRegressionResult(observed, entry.expected);
      const now = callbackAt.toISOString();
      run.events.push({
        id: createId("event"),
        type: "completion",
        correlationId: input.correlationId,
        completedAt: now,
        outcome,
        result: observed,
        evidence: clone(input.evidence),
      });
      attempt.state = outcome;
      attempt.terminalOutcome = outcome;
      attempt.terminalAt = now;
      store.activeCorrelationId = null;
      run.updatedAt = now;
      await writeStore(store);
      return {
        accepted: true,
        outcome,
        correlationId: input.correlationId,
        requestId: input.requestId,
        runId: run.id,
        recorded: true,
        continuation: CONTINUABLE_OUTCOMES.includes(outcome) || outcome === "NOT_EXECUTABLE",
      };
    });
  }

  async function finalizeAttempt({ runId, correlationId, action, scope = "global" }) {
    if (!["cancel", "unknown", "blocked", "not-executable"].includes(action)) return null;
    await initialization;
    return transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === runId);
      const attempt = run?.attempts.find((candidate) => candidate.correlationId === correlationId);
      if (!attempt || !["PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING"]
        .includes(attempt.state)) {
        return null;
      }
      if (store.activeCorrelationId !== correlationId) return null;
      const now = clock().toISOString();
      if (action === "cancel") {
        if (attempt.state === "PREFLIGHT" && pendingHandoffs.has(correlationId)) {
          attempt.state = "CANCELLING";
          attempt.recoverable = true;
          run.events.push({
            id: createId("event"),
            type: "cancellation-requested",
            correlationId,
            recordedAt: now,
            reason: "user-cancelled-before-handoff-settled",
            hostObserved: false,
          });
          run.updatedAt = now;
          const batch = run.batchId
            ? store.batches.find((candidate) => candidate.id === run.batchId)
            : null;
          if (batch) batch.updatedAt = now;
          await writeStore(store);
          return publicRun(run);
        }
        if (attempt.state === "CANCELLING" && pendingHandoffs.has(correlationId)) {
          return publicRun(run);
        }
        const cancellationWasQueued = attempt.state === "CANCELLING";
        attempt.state = "CANCELLED";
        attempt.terminalOutcome = "CANCELLED";
        attempt.terminalAt = now;
        run.events.push({
          id: createId("event"),
          type: "cancelled",
          correlationId,
          recordedAt: now,
          reason: cancellationWasQueued
            ? "user-completed-cancellation-recovery"
            : "user-cancelled-local-tracking",
          hostObserved: false,
        });
      } else {
        if (attempt.state === "CANCELLING") return null;
        const outcome = action === "blocked" ? "BLOCKED"
          : action === "not-executable" ? "NOT_EXECUTABLE" : "UNKNOWN";
        attempt.state = outcome;
        attempt.terminalOutcome = outcome;
        attempt.terminalAt = now;
        if (action === "not-executable") attempt.outcomeScope = scope;
        run.events.push({
          id: createId("event"),
          type: "finalized-unknown",
          correlationId,
          recordedAt: now,
          reason: action === "unknown" ? "no-management-completion-callback"
            : `user-finalized-${scope}-${outcome.toLowerCase()}`,
          hostObserved: false,
          scope,
        });
      }
      attempt.recoverable = false;
      store.activeCorrelationId = null;
      run.updatedAt = now;
      const batch = run.batchId
        ? store.batches.find((candidate) => candidate.id === run.batchId)
        : null;
      if (batch) batch.updatedAt = now;
      await writeStore(store);
      return publicRun(run);
    });
  }

  async function markScenarioNotExecutable(batchId, catalogId, reason = "scenario-not-executable") {
    await initialization;
    return transact(async () => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch || !batch.selectedCatalogIds.includes(catalogId)) {
        return { outcome: "NOT_EXECUTABLE", scope: "global", errors: ["Selected batch scenario not found."] };
      }
      const existing = store.runs.find((run) =>
        run.batchId === batchId && run.catalogId === catalogId);
      if (existing && existing.attempts.some((attempt) =>
        ["PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING"]
          .includes(attempt.state))) {
        return { outcome: "BLOCKED", errors: ["Scenario already has an active attempt."] };
      }
      const catalog = readCatalog();
      if (!catalog.executable) {
        return { outcome: "NOT_EXECUTABLE", scope: "global", errors: catalog.errors };
      }
      const entry = catalog.entries.find((candidate) => candidate.id === catalogId);
      const now = clock().toISOString();
      const correlationId = createId("correlation");
      const attempt = {
        id: correlationId,
        correlationId,
        requestId: createId("request"),
        number: existing ? existing.attempts.length + 1 : 1,
        catalogId,
        catalogFingerprint: catalog.fingerprint,
        startedAt: now,
        expiresAt: now,
        state: "NOT_EXECUTABLE",
        terminalOutcome: "NOT_EXECUTABLE",
        outcomeScope: "scenario",
        terminalAt: now,
        completionMethod: "user-attested-control",
        planMetadata: { ...PLAN_METADATA },
      };
      const run = existing ?? {
        id: createId("run"),
        batchId,
        catalogId,
        title: entry?.title ?? catalogId,
        planMetadata: { ...PLAN_METADATA },
        createdAt: now,
        updatedAt: now,
        attempts: [],
        events: [],
      };
      run.attempts.push(attempt);
      run.events.push({
        id: createId("event"),
        type: "scenario-not-executable",
        correlationId,
        recordedAt: now,
        reason,
        scope: "scenario",
        hostObserved: false,
      });
      run.updatedAt = now;
      if (!existing) store.runs.push(run);
      batch.updatedAt = now;
      await writeStore(store);
      return publicRun(run);
    });
  }

  function list() {
    try {
      const store = readStore();
      return store.runs.map(publicRun).sort((a, b) =>
        b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return [];
    }
  }

  function get(runId) {
    try {
      const run = readStore().runs.find((candidate) => candidate.id === runId);
      return run ? publicRun(run) : null;
    } catch {
      return null;
    }
  }

  function getBatch(batchId) {
    try {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      return batch ? { ...clone(batch), progress: batchProgress(batch, store) } : null;
    } catch {
      return null;
    }
  }

  function listBatches() {
    try {
      const store = readStore();
      return store.batches.map((batch) =>
        ({ ...clone(batch), progress: batchProgress(batch, store) }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
    } catch {
      return [];
    }
  }

  function exportAll() {
    if (readOnly) {
      return {
        schemaVersion: REGRESSION_SCHEMA_VERSION,
        planMetadata: { ...PLAN_METADATA },
        privacy: {
          credentialsIncluded: false,
          rawSecretsIncluded: false,
          rawTranscriptsIncluded: false,
          callbackAuthenticationClaimed: false,
          callbackSource: CALLBACK_ATTESTATIONS.method,
        },
        readOnlyReason: readOnly,
        readOnlyEvidence: clone(readOnlyEvidence),
        batches: [],
        runs: [],
      };
    }
    return {
      schemaVersion: REGRESSION_SCHEMA_VERSION,
      planMetadata: { ...PLAN_METADATA },
      privacy: {
        credentialsIncluded: false,
        rawSecretsIncluded: false,
        rawTranscriptsIncluded: false,
        callbackAuthenticationClaimed: false,
        callbackSource: CALLBACK_ATTESTATIONS.method,
      },
      readOnlyReason: readOnly,
      readOnlyEvidence,
      batches: listBatches(),
      runs: list(),
    };
  }

  return {
    initialized: initialization,
    health: () => ({
      writable: !readOnly,
      readOnlyReason: readOnly,
      readOnlyEvidence: readOnlyEvidence ? clone(readOnlyEvidence) : null,
      key: REGRESSION_STORE_KEY,
    }),
    readCatalog,
    createBatch,
    setSelection,
    begin,
    complete,
    cancel: (runId, correlationId) =>
      finalizeAttempt({ runId, correlationId, action: "cancel" }),
    finalizeUnknown: (runId, correlationId) =>
      finalizeAttempt({ runId, correlationId, action: "unknown" }),
    block: (runId, correlationId) =>
      finalizeAttempt({ runId, correlationId, action: "blocked" }),
    notExecutable: (runId, correlationId, scope = "scenario") =>
      finalizeAttempt({ runId, correlationId, action: "not-executable", scope }),
    markScenarioNotExecutable,
    list,
    get,
    getBatch,
    listBatches,
    exportAll,
  };
}

module.exports = {
  PLAN_METADATA,
  REGRESSION_STORE_KEY,
  REGRESSION_STORE_KEY_V2,
  REGRESSION_ENABLED_SETTING,
  COMPLETION_TOOL_ID,
  CALLBACK_ATTESTATIONS,
  REGRESSION_CALLBACK_TTL_MS,
  RESULT_FIELDS,
  CONTINUABLE_OUTCOMES,
  validateCompletionEvidence,
  createRegressionRunner,
};
