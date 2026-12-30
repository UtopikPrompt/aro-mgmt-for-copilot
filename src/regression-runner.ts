import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import { REGRESSION_SCHEMA_VERSION, REGRESSION_STATES, REGRESSION_TERMINAL_OUTCOMES, REGRESSION_EXECUTION_TTL_MS, RESULT_FIELDS, parseRegressionCatalog, normalizeObservedResult, describeRegressionResultComparison } from "./regression-schema";

const REGRESSION_STORE_KEY = "aro-mgmt.regressionRuns.v3";
const PLAN_METADATA = Object.freeze({
  planId: "regression-batch-orchestration-v3-preflight-1",
  owner: "GeneralCodingSpecialist",
  route: "Code/complex",
  fingerprint: "2171063da25065e894ede2667c8efe17e4971566deac1f86d659740f6ec02d62",
});
const EXECUTION_ATTESTATIONS = Object.freeze({
  source: "aro-regression-completion-tool",
  method: "callback-tool",
  hostObserved: true,
});
const AUTOMATION_ADVANCE_OUTCOMES = Object.freeze(["PASS", "FAIL", "SKIPPED"]);
const ON_FAIL_POLICIES = Object.freeze(["stop", "stopAfterThree", "continue"]);
const DEFAULT_ON_FAIL_POLICY = "stopAfterThree";
const LEGACY_NOT_EXECUTABLE = "NOT_EXECUTABLE";
const LEGACY_RUNNING = "RUNNING";

export interface RegressionAttempt {
  id: string;
  correlationId: string;
  state: string;
  startedAt?: string;
  expiresAt?: string;
  terminalAt?: string | null | undefined;
  terminalOutcome?: string | undefined;
  recoverable?: boolean;
  outcomeScope?: "scenario" | "global";
  outcomeReason?: string;
  outcome?: string;
  terminalState?: string;
  runId?: string;
  requestId?: string;
  number?: number;
  catalogId?: string;
  catalogFingerprint?: string | null | undefined;
  completionMethod?: string;
  planMetadata?: Record<string, unknown>;
  [key: string]: unknown;
}

export interface RegressionEvent {
  correlationId?: string;
  reason?: string | undefined;
  outcome?: string;
  type?: string;
  id?: string;
  runId?: string;
  requestId?: string | undefined;
  recordedAt?: string;
  completedAt?: string;
  hostObserved?: boolean;
  scope?: "scenario" | "global";
  result?: unknown;
  evidence?: Record<string, unknown>;
  comparison?: Record<string, unknown>;
  expectedResult?: Record<string, readonly string[]>;
  latestEventType?: string;
  latestReason?: string;
  terminalEventType?: string;
  terminalReason?: string;
  [key: string]: unknown;
}

export interface RegressionRun {
  id: string;
  catalogId: string;
  batchId?: string;
  title?: string;
  createdAt?: string | undefined;
  updatedAt?: string | undefined;
  planMetadata?: Record<string, unknown>;
  preflight?: {
    confirmed: boolean;
    worktree: "preserved";
    worktreeSource: "user-attested";
    profileIsolation: "user-attested";
    extensionMode: "development";
  };
  attempts: RegressionAttempt[];
  events: RegressionEvent[];
  [key: string]: unknown;
}

export interface RegressionBatch {
  id: string;
  catalogIds: string[];
  selectedCatalogIds: string[];
  state: string;
  onFailPolicy?: "stop" | "stopAfterThree" | "continue";
  stopAfterThreeFails?: boolean;
  consecutiveFails?: number;
  consecutiveNotExecutable?: number;
  catalogFingerprint?: string | null | undefined;
  schemaVersion?: number;
  createdAt?: string;
  updatedAt?: string | undefined;
  [key: string]: unknown;
}

export interface RegressionStore {
  schemaVersion: number;
  readonly planMetadata: Readonly<typeof PLAN_METADATA>;
  activeCorrelationId: string | null;
  batches: RegressionBatch[];
  runs: RegressionRun[];
}

export type RegressionState =
  | "NOT_STARTED"
  | "PREFLIGHT"
  | "EXECUTING"
  | "CANCELLING"
  | "PASS"
  | "FAIL"
  | "SKIPPED"
  | "UNKNOWN"
  | "BLOCKED"
  | "CANCELLED";

export type LegacyRegressionState = "NOT_EXECUTABLE" | "RUNNING";
export type RegressionAttemptState = RegressionState | LegacyRegressionState;
export type RegressionOutcome =
  | "NOT_STARTED"
  | "PREFLIGHT"
  | "EXECUTING"
  | "CANCELLING"
  | "PASS"
  | "FAIL"
  | "SKIPPED"
  | "UNKNOWN"
  | "BLOCKED"
  | "CANCELLED"
  | "NOT_EXECUTABLE";
export type RegressionOutcomeScope = "scenario" | "global";

export interface RegressionPreflight {
  confirmed: true;
  worktree: "preserved";
  profileIsolation: "user-attested";
}

export interface RegressionBatchOutcome {
  catalogId: string | null;
  outcome: string | null;
  scope?: RegressionOutcomeScope;
}

export interface RegressionExecutionEligibility {
  eligible: boolean;
  activeCorrelationIds: string[];
  canContinue: boolean;
  continueEligible: boolean;
  continueCatalogId: string | null;
  reason: string;
}

export interface RegressionBatchProgress {
  completed: number;
  total: number;
  outcomes: RegressionBatchOutcome[];
  nextCatalogId: string | null;
  onFailPolicy: "stop" | "stopAfterThree" | "continue";
  consecutiveFails: number;
  consecutiveFailCount: number;
  stoppedOnFail: boolean;
  stoppedAfterConsecutiveFails: boolean;
  canContinue: boolean;
  canContinueAutomation: boolean;
  continueCatalogId: string | null;
  canStartAutomation: boolean;
  executionEligibility: RegressionExecutionEligibility;
}

export interface SettledExecution {
  runId: string;
  correlationId: string;
  batchId: string | null;
  reason: "legacy-unknown-settlement" | "execution-window-expired" | "local-request-no-longer-observable";
}

export interface CreateBatchInput {
  catalogIds?: string[];
  onFailPolicy?: "stop" | "stopAfterThree" | "continue";
  onFail?: "stop" | "stopAfterThree" | "continue";
  stopAfterThreeFails?: boolean;
}

export interface CreateBatchResult {
  accepted?: boolean | undefined;
  outcome?: string | undefined;
  scope?: "scenario" | "global" | undefined;
  errors?: readonly string[] | undefined;
  id?: string | undefined;
  [key: string]: unknown;
}

export interface UpdateBatchInput {
  catalogIds?: string[];
  onFailPolicy?: "stop" | "stopAfterThree" | "continue";
  onFail?: "stop" | "stopAfterThree" | "continue";
  stopAfterThreeFails?: boolean;
}

export interface BeginRegressionInput {
  catalogId: string;
  runId?: string | undefined;
  batchId?: string | undefined;
  preflight?: Partial<RegressionPreflight> | undefined;
  explicitConfirmation?: boolean | undefined;
}

export interface CompletionCallbackInput {
  correlationId: string;
  outcome: "completed" | "not-executable";
  reason: string | null;
  requestId: string;
  result: unknown;
  runId: string;
}

export interface CompletionResult {
  accepted: boolean;
  reason?: string | undefined;
  errors?: string[] | undefined;
  runId?: string | undefined;
  correlationId?: string | undefined;
  requestId?: string | undefined;
  outcome?: string | undefined;
  recorded?: boolean | undefined;
  stopAutomation?: boolean | undefined;
  advancesBatch?: boolean | undefined;
}

export interface StartAutomationOptions {
  continueOnly?: boolean | undefined;
  onFailPolicy?: "stop" | "stopAfterThree" | "continue" | undefined;
  onFail?: "stop" | "stopAfterThree" | "continue" | undefined;
  stopAfterThreeFails?: boolean | undefined;
  rerunBatch?: boolean | undefined;
  rerun?: boolean | undefined;
}

function normalizeTerminalOutcome(outcome: unknown): string | null {
  if (typeof outcome !== "string") return null;
  return outcome === LEGACY_NOT_EXECUTABLE ? "FAIL" : outcome;
}

function normalizeOnFailPolicy(
  value: unknown,
  legacyStopAfterThreeFails: unknown,
): "stop" | "stopAfterThree" | "continue" {
  if (value === "stop" || value === "stopAfterThree" || value === "continue") return value;
  if (typeof legacyStopAfterThreeFails === "boolean") {
    return legacyStopAfterThreeFails ? "stopAfterThree" : "continue";
  }
  return DEFAULT_ON_FAIL_POLICY;
}

function deriveConsecutiveFails(store: RegressionStore, batch: RegressionBatch): number {
  const attempts = store.runs
    .filter((run) => run.batchId === batch.id)
    .flatMap((run) => run.attempts)
    .filter((attempt) => {
      const outcome = normalizeTerminalOutcome(
        attempt.terminalOutcome ?? (["PASS", "FAIL", "SKIPPED", "CANCELLED", "UNKNOWN"].includes(attempt.state)
          ? attempt.state
          : null),
      );
      return outcome !== null;
    })
    .sort((left, right) =>
      (left.terminalAt ?? left.startedAt ?? "").localeCompare(
        right.terminalAt ?? right.startedAt ?? "",
      ));
  let streak = 0;
  for (const attempt of attempts) {
    const outcome = attempt.terminalOutcome === "UNKNOWN" || attempt.state === "UNKNOWN"
      ? "FAIL"
      : normalizeTerminalOutcome(
        attempt.terminalOutcome
          ?? (["PASS", "FAIL", "SKIPPED", "CANCELLED"].includes(attempt.state)
            ? attempt.state
            : null),
      );
    if (outcome === "FAIL") streak = Math.min(streak + 1, 3);
    else if (outcome !== null && ["PASS", "SKIPPED", "CANCELLED"].includes(outcome)) streak = 0;
  }
  return streak;
}

function normalizeLegacyNotExecutableStore(store: RegressionStore): { readonly store: RegressionStore; readonly changed: boolean } {
  let changed = false;
  for (const batch of store.batches) {
    if (batch.state === LEGACY_NOT_EXECUTABLE) {
      batch.state = "FAIL";
      changed = true;
    }
    if (batch.state === LEGACY_RUNNING) {
      batch.state = "EXECUTING";
      changed = true;
    }
    if (Object.hasOwn(batch, "consecutiveNotExecutable")) {
      delete batch.consecutiveNotExecutable;
      changed = true;
    }
    const normalizedPolicy = normalizeOnFailPolicy(
      batch.onFailPolicy,
      batch.stopAfterThreeFails,
    );
    if (batch.onFailPolicy !== normalizedPolicy) {
      batch.onFailPolicy = normalizedPolicy;
      changed = true;
    }
    if (Object.hasOwn(batch, "stopAfterThreeFails")) {
      delete batch.stopAfterThreeFails;
      changed = true;
    }
  }
  for (const run of store.runs) {
    for (const attempt of run.attempts) {
      if (attempt.state === LEGACY_RUNNING
        || attempt.terminalOutcome === LEGACY_RUNNING) {
        attempt.state = "EXECUTING";
        attempt.terminalOutcome = undefined;
        changed = true;
      }
      if (attempt.state === LEGACY_NOT_EXECUTABLE
        || attempt.terminalOutcome === LEGACY_NOT_EXECUTABLE) {
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.recoverable = false;
        if (!attempt.outcomeScope) attempt.outcomeScope = "scenario";
        if (!attempt.outcomeReason) attempt.outcomeReason = "legacy-not-executable-settlement";
        changed = true;
      }
    }
    for (const event of run.events) {
      if (event.outcome === LEGACY_NOT_EXECUTABLE) {
        event.outcome = "FAIL";
        changed = true;
      }
      if (typeof event.type === "string" && [
        "handoff-not-executable",
        "execution-not-executable",
        "scenario-not-executable",
      ].includes(event.type)) {
        event.type = "finalized-fail";
        changed = true;
      }
    }
  }
  for (const batch of store.batches) {
    if (!Object.hasOwn(batch, "consecutiveFails")) {
      batch.consecutiveFails = deriveConsecutiveFails(store, batch);
      changed = true;
    }
  }
  return { store, changed };
}

function clone<T>(value: T): T {
  return JSON.parse(JSON.stringify(value));
}

function hash(value: unknown): string {
  return crypto.createHash("sha256").update(JSON.stringify(value)).digest("hex");
}

function createId(prefix: string): string {
  return `${prefix}-${crypto.randomUUID()}`;
}

function isObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isCompletionCallbackInput(value: unknown): value is CompletionCallbackInput {
  if (!isObject(value)) return false;
  return typeof value.runId === "string"
    && typeof value.correlationId === "string"
    && typeof value.requestId === "string"
    && (value.outcome === "completed" || value.outcome === "not-executable")
    && (value.reason === null || typeof value.reason === "string")
    && Object.hasOwn(value, "result");
}

function validV3Store(value: unknown): value is RegressionStore {
  const allowedRootKeys = [
    "schemaVersion",
    "planMetadata",
    "activeCorrelationId",
    "batches",
    "runs",
  ];
  if (!isObject(value) || value.schemaVersion !== REGRESSION_SCHEMA_VERSION
    || Object.keys(value).some((key) => !allowedRootKeys.includes(key))
    || !Array.isArray(value.runs) || !Array.isArray(value.batches)
    || !(value.activeCorrelationId === null
      || typeof value.activeCorrelationId === "string")
    || !isObject(value.planMetadata)
    || Object.keys(value.planMetadata).sort().join(",")
      !== Object.keys(PLAN_METADATA).sort().join(",")
    || value.planMetadata.planId !== PLAN_METADATA.planId
    || value.planMetadata.owner !== PLAN_METADATA.owner
    || value.planMetadata.route !== PLAN_METADATA.route
    || value.planMetadata.fingerprint !== PLAN_METADATA.fingerprint) {
    return false;
  }
  const runsValid = value.runs.every((run) =>
    isObject(run) && typeof run.id === "string" && typeof run.catalogId === "string"
    && Array.isArray(run.attempts) && Array.isArray(run.events)
    && run.attempts.every((attempt) =>
      isObject(attempt) && typeof attempt.id === "string"
      && typeof attempt.correlationId === "string"
      && typeof attempt.state === "string"
      && (REGRESSION_STATES.includes(attempt.state)
        || attempt.state === LEGACY_NOT_EXECUTABLE
        || attempt.state === LEGACY_RUNNING))
  );
  const batchesValid = value.batches.every((batch) =>
    isObject(batch) && typeof batch.id === "string"
    && Array.isArray(batch.catalogIds)
    && batch.catalogIds.every((id) => typeof id === "string")
    && Array.isArray(batch.selectedCatalogIds)
    && batch.selectedCatalogIds.every((id) => {
      if (typeof id !== "string") return false;
      const catalogIds = batch.catalogIds;
      return Array.isArray(catalogIds) && catalogIds.includes(id);
    })
    && typeof batch.state === "string"
    && (REGRESSION_STATES.includes(batch.state)
      || batch.state === LEGACY_NOT_EXECUTABLE
      || batch.state === LEGACY_RUNNING)
    && batch.state !== "CANCELLING");
  const activeAttempts: Array<{ readonly correlationId: string }> = [];
  for (const run of value.runs) {
    if (!isObject(run) || !Array.isArray(run.attempts)) continue;
    for (const attempt of run.attempts) {
      if (isObject(attempt)
        && typeof attempt.correlationId === "string"
        && typeof attempt.state === "string"
        && ["PREFLIGHT", "EXECUTING", "CANCELLING", LEGACY_RUNNING].includes(attempt.state)) {
        activeAttempts.push({ correlationId: attempt.correlationId });
      }
    }
  }
  return runsValid && batchesValid
    && activeAttempts.length === (value.activeCorrelationId === null ? 0 : 1)
    && (value.activeCorrelationId === null
      || activeAttempts[0]?.correlationId === value.activeCorrelationId);
}

function emptyStore(): RegressionStore {
  return {
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    planMetadata: { ...PLAN_METADATA },
    activeCorrelationId: null,
    batches: [],
    runs: [],
  };
}

function summarizeAttempt(attempt: RegressionAttempt): string {
  return attempt.terminalOutcome ?? attempt.state ?? "NOT_STARTED";
}

function publicRun(run: RegressionRun): RegressionRun & { readonly outcome: string } {
  const publicClone = clone(run);
  for (const event of publicClone.events) {
    if (event.outcome === LEGACY_NOT_EXECUTABLE) event.outcome = "FAIL";
    if (typeof event.type === "string" && [
      "handoff-not-executable",
      "execution-not-executable",
      "scenario-not-executable",
    ].includes(event.type)) event.type = "finalized-fail";
  }
  const attempts: RegressionAttempt[] = publicClone.attempts.map((attempt): RegressionAttempt => {
    const latestReasonEvent = [...run.events].reverse().find((event) =>
      event.correlationId === attempt.correlationId
      && typeof event.reason === "string");
    const legacyUnknown = attempt.terminalOutcome === "UNKNOWN"
      || attempt.state === "UNKNOWN";
    const legacyNotExecutable = attempt.terminalOutcome === LEGACY_NOT_EXECUTABLE
      || attempt.state === LEGACY_NOT_EXECUTABLE;
    const normalizedOutcome = legacyUnknown || legacyNotExecutable
      ? "FAIL"
      : normalizeTerminalOutcome(summarizeAttempt(attempt));
    const publicAttempt = normalizeTerminalOutcome(attempt.terminalOutcome)
      ?? attempt.terminalOutcome;
    const publicState = normalizeTerminalOutcome(attempt.state) ?? attempt.state;
    return {
      ...clone(attempt),
      ...(legacyUnknown || legacyNotExecutable ? {
        state: "FAIL",
        terminalOutcome: "FAIL",
        terminalAt: attempt.terminalAt ?? attempt.startedAt ?? null,
        recoverable: false,
        outcomeScope: "scenario",
        outcomeReason: latestReasonEvent?.reason
          ?? (legacyNotExecutable ? "legacy-not-executable-settlement" : "legacy-unknown-settlement"),
      } : {}),
      ...(!legacyUnknown && !legacyNotExecutable ? {
        state: publicState,
        terminalOutcome: publicAttempt,
      } : {}),
      recoverable: attempt.state === "CANCELLING"
        || attempt.state === "PREFLIGHT",
      outcome: normalizedOutcome ?? "NOT_STARTED",
      terminalState: normalizedOutcome === "FAIL"
        ? "FAIL"
        : attempt.terminalOutcome
        ? ["PASS", "FAIL", "SKIPPED"].includes(attempt.terminalOutcome)
          ? "COMPLETED"
          : attempt.terminalOutcome
        : "ACTIVE",
      ...(latestReasonEvent ? {
        latestEventType: latestReasonEvent.type,
        latestReason: latestReasonEvent.reason,
        ...(attempt.terminalOutcome ? {
          terminalEventType: latestReasonEvent.type,
          terminalReason: latestReasonEvent.reason,
        } : {}),
      } : {}),
    };
  });
  return {
    ...publicClone,
    attempts,
    outcome: attempts.at(-1)?.outcome ?? "NOT_STARTED",
  };
}

function validateCompletionEvidence(evidence: unknown): boolean {
  if (!isObject(evidence)
    || Object.keys(evidence).sort().join(",") !== "attestation,checks,profile,worktree") {
    return false;
  }
  const attestation = isObject(evidence.attestation) ? evidence.attestation : null;
  if (!attestation
    || Object.keys(attestation).sort().join(",") !== "hostObserved,method,source"
    || attestation.source !== EXECUTION_ATTESTATIONS.source
    || attestation.method !== EXECUTION_ATTESTATIONS.method
    || attestation.hostObserved !== EXECUTION_ATTESTATIONS.hostObserved) {
    return false;
  }
  const worktree = isObject(evidence.worktree) ? evidence.worktree : null;
  if (!worktree
    || typeof worktree.status !== "string"
    || !["preserved", "no-mutation", "stop-and-report", "not-applicable"].includes(worktree.status)
    || worktree.source !== "user-attested"
    || Object.keys(worktree).sort().join(",") !== "source,status") {
    return false;
  }
  const profile = isObject(evidence.profile) ? evidence.profile : null;
  if (!profile
    || profile.extensionMode !== "development"
    || profile.isolation !== "user-attested"
    || Object.keys(profile).sort().join(",") !== "extensionMode,isolation") {
    return false;
  }
  return Array.isArray(evidence.checks) && evidence.checks.length <= 20
    && evidence.checks.every((check) =>
      isObject(check)
      && Object.keys(check).sort().join(",") === "name,outcome"
      && typeof check.name === "string" && check.name.length > 0
      && check.name.length <= 120
      && typeof check.outcome === "string"
      && ["passed", "failed", "unknown", "not-applicable"].includes(check.outcome));
}

function describeCompletionInputErrors(input: unknown): string[] {
  const errors: string[] = [];
  if (!isObject(input)) {
    return ["input must be a JSON object"];
  }
  const expectedKeys = [
    "correlationId", "outcome", "reason", "requestId", "result", "runId",
  ];
  const actualKeys = Object.keys(input).sort();
  if (actualKeys.join(",") !== expectedKeys.join(",")) {
    const missing = expectedKeys.filter((key) => !Object.hasOwn(input, key));
    const extra = actualKeys.filter((key) => !expectedKeys.includes(key));
    if (missing.length) errors.push(`missing top-level field(s): ${missing.join(", ")}`);
    if (extra.length) errors.push(`unexpected top-level field(s): ${extra.join(", ")}`);
  }
  for (const field of ["runId", "correlationId", "requestId"]) {
    if (typeof input[field] !== "string") errors.push(`${field} must be a string`);
  }
  if (typeof input.outcome !== "string"
    || !["completed", "not-executable"].includes(input.outcome)) {
    errors.push("outcome must be completed or not-executable");
  }
  if (input.outcome === "completed" && input.reason !== null) {
    errors.push("a completed callback must set reason to null");
  }
  if (input.outcome === "not-executable"
    && (typeof input.reason !== "string" || !input.reason.trim())) {
    errors.push("a not-executable callback must include a concise reason of at most 500 characters");
  }
  if (input.outcome === "not-executable" && typeof input.reason === "string"
    && input.reason.length > 500) {
    errors.push("a not-executable callback reason must not exceed 500 characters");
  }
  if (input.outcome === "completed" && !normalizeObservedResult(input.result)) {
    errors.push(`result must contain exactly these allowed enum fields: ${RESULT_FIELDS.join(", ")}`);
  }
  if (input.outcome === "not-executable" && input.result !== null) {
    errors.push("a not-executable callback must not include a result");
  }
  return errors;
}

export interface RegressionRunnerStateStore {
  readonly get: (key: string) => unknown;
  readonly update: (key: string, value: unknown) => Promise<void> | Thenable<void>;
}

function errorMessage(error: unknown): string {
  return error instanceof Error ? error.message : String(error);
}

interface CreateRegressionRunnerOptions {
  readonly stateStore: RegressionRunnerStateStore;
  readonly catalogPath: string;
  readonly execute: (request: unknown) => Promise<unknown>;
  readonly clock?: () => Date;
}

function createRegressionRunner({
  stateStore,
  catalogPath,
  execute,
  clock = () => new Date(),
}: CreateRegressionRunnerOptions) {
  let queue: Promise<void> = Promise.resolve();
  interface PendingRegressionExecution {
    controller?: AbortController;
    batchId?: string | null | undefined;
    correlationId?: string;
    runId?: string;
    requestId?: string;
    promise?: Promise<unknown> | null;
    resolveCallback?: ((value: unknown) => void) | undefined;
    handoffStarted?: boolean;
  }
  interface RegressionAutomation {
    batchId: string;
    correlationId?: string | null | undefined;
    preflight?: Partial<RegressionPreflight> | undefined;
    promise?: Promise<unknown> | null | undefined;
    handoffStarted?: boolean;
    resolveHandoff?: (value?: unknown | PromiseLike<unknown>) => void;
    markHandoffStarted?: () => void;
  }
  const pendingExecutions = new Map<string, PendingRegressionExecution>();
  let automation: RegressionAutomation | null = null;
  let memory: RegressionStore = emptyStore();
  let readOnly: string | null = null;
  let readOnlyEvidence: Record<string, unknown> | null = null;
  let lastExecutionReport: Record<string, unknown> | null = null;
  function transact<T>(operation: () => T | Promise<T>): Promise<T> {
    const task = queue.catch(() => {}).then(operation);
    queue = task.then(() => {}, () => {});
    return task;
  }

  function preserveRawState(rawState: unknown): unknown {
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
        serializationError: errorMessage(error),
      };
    }
  }

  function blockReadOnly(reason: string, evidence: Record<string, unknown>): string {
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

  function currentActiveCorrelationIds() {
    return memory.runs.flatMap((run) =>
      run.attempts.filter((attempt) =>
        ["PREFLIGHT", "EXECUTING", "CANCELLING"]
          .includes(attempt.state))
      .map((attempt) => attempt.correlationId));
  }

  function currentAutomationStatus() {
    if (!automation) return null;
    const correlationId = automation.correlationId ?? null;
    const localExecution = correlationId
      ? pendingExecutions.get(correlationId)
      : null;
    return {
      active: true,
      batchId: automation.batchId,
      correlationId,
      cancellable: Boolean(localExecution?.controller),
      started: correlationId !== null,
    };
  }

  function reportExecution(result: unknown, extra: Record<string, unknown> = {}): unknown {
    const resultRecord = isObject(result) ? result : {};
    const normalizedOutcome = normalizeTerminalOutcome(resultRecord.outcome);
    const normalizedResult = normalizedOutcome === resultRecord.outcome
      ? resultRecord
      : { ...clone(resultRecord), outcome: normalizedOutcome };
    const accepted = typeof resultRecord.accepted === "boolean" ? resultRecord.accepted : undefined;
    const errors = Array.isArray(resultRecord.errors)
      ? resultRecord.errors.filter((error): error is string => typeof error === "string")
      : [];
    const resultReason = typeof resultRecord.reason === "string" ? resultRecord.reason : undefined;
    const extraReason = typeof extra.reason === "string" ? extra.reason : undefined;
    lastExecutionReport = {
      ...clone(extra),
      outcome: normalizedOutcome ?? "EXECUTION_FAILED",
      accepted: accepted
        ?? (normalizedOutcome !== null && ["PASS","SKIPPED"].includes(normalizedOutcome)),
      reason: errors.join(" ")
        || resultReason
        || extraReason
        || (normalizedOutcome !== null && ["PASS", "FAIL", "SKIPPED"].includes(normalizedOutcome)
          ? "Regression execution completed."
          : "Regression execution did not complete."),
      activeCorrelationIds: currentActiveCorrelationIds(),
    };
    return normalizedResult;
  }

  let legacyMigrationNeeded = false;
  try {
    const v3 = stateStore.get(REGRESSION_STORE_KEY);
    if (v3 !== undefined) {
      if (validV3Store(v3)) {
        const normalized = normalizeLegacyNotExecutableStore(clone(v3));
        memory = normalized.store;
        legacyMigrationNeeded = normalized.changed;
      }
      else {
        blockReadOnly("The v3 regression store is malformed; regression state is blocked read-only.", {
          kind: "v3-initial-read-validation-mismatch",
          rawState: v3,
        });
      }
    }
  } catch (error) {
    blockReadOnly("Regression state could not be read; regression state is blocked read-only.", {
      kind: "initial-read-error",
      error: errorMessage(error),
      rawState: undefined,
    });
  }

  let initializationNeeded = false;
  try {
    initializationNeeded = !readOnly
      && (legacyMigrationNeeded
        || stateStore.get(REGRESSION_STORE_KEY) === undefined);
  } catch (error) {
    blockReadOnly("Regression state could not be re-read; regression state is blocked read-only.", {
      kind: "initial-reread-error",
      error: errorMessage(error),
      rawState: undefined,
    });
  }
  const initialization = initializationNeeded
    ? transact(() => writeStore(memory)).catch((error) => {
      blockReadOnly("Regression state could not be initialized atomically; regression state is blocked read-only.", {
        kind: "initial-write-error",
        error: errorMessage(error),
        rawState: undefined,
      });
    })
    : Promise.resolve();

  const readStore = (): RegressionStore => {
    ensureWritable();
    let raw: unknown;
    try {
      raw = stateStore.get(REGRESSION_STORE_KEY);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be parsed on read; regression state is blocked read-only.", {
        kind: "v3-read-parse-mismatch",
        error: errorMessage(error),
        rawState: undefined,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    let rawIsValid = false;
    try {
      rawIsValid = raw !== undefined && validV3Store(raw);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be validated on read; regression state is blocked read-only.", {
        kind: "v3-read-validation-error",
        error: errorMessage(error),
        rawState: raw,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    if (!rawIsValid || raw === undefined) {
      blockReadOnly("The v3 regression store became malformed; regression state is blocked read-only.", {
        kind: "v3-read-validation-mismatch",
        rawState: raw,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    if (!validV3Store(raw)) {
      throw new Error("The v3 regression store became malformed.");
    }
    try {
      memory = clone(raw);
      return clone(memory);
    } catch (error) {
      blockReadOnly("The v3 regression store could not be cloned on read; regression state is blocked read-only.", {
        kind: "v3-read-clone-mismatch",
        error: errorMessage(error),
        rawState: raw,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
  };

  async function writeStore(store: RegressionStore): Promise<void> {
    ensureWritable();
    if (!validV3Store(store)) throw new Error("Refusing to persist malformed v3 regression state.");
    await stateStore.update(REGRESSION_STORE_KEY, clone(store));
    let readBack: unknown;
    try {
      readBack = stateStore.get(REGRESSION_STORE_KEY);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be parsed after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-parse-mismatch",
        error: errorMessage(error),
        rawState: undefined,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    let readBackIsValid = false;
    try {
      readBackIsValid = validV3Store(readBack);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be validated after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-validation-error",
        error: errorMessage(error),
        rawState: readBack,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    if (!readBackIsValid) {
      blockReadOnly("Regression v3 state failed validation after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-validation-mismatch",
        rawState: readBack,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    if (!validV3Store(readBack)) {
      throw new Error("Regression v3 state failed exact readback validation.");
    }
    let expectedHash: string;
    let actualHash: string;
    try {
      expectedHash = hash(store);
      actualHash = hash(readBack);
    } catch (error) {
      blockReadOnly("Regression v3 state could not be hashed after write; regression state is blocked read-only.", {
        kind: "v3-write-readback-hash-error",
        error: errorMessage(error),
        rawState: readBack,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    if (actualHash !== expectedHash) {
      blockReadOnly("Regression v3 state write/readback hash mismatch; regression state is blocked read-only.", {
        kind: "v3-write-readback-hash-mismatch",
        expectedHash,
        actualHash,
        rawState: readBack,
      });
      throw new Error(readOnly ?? "Regression state is blocked read-only.");
    }
    memory = clone(readBack);
  }

  const readCatalog = () => {
    ensureWritable();
    return parseRegressionCatalog(fs.readFileSync(path.resolve(catalogPath), "utf8"));
  };

  function batchProgress(batch: RegressionBatch, store: RegressionStore): RegressionBatchProgress {
    if (!Number.isInteger(batch.consecutiveFails)
      || (typeof batch.consecutiveFails === "number" && batch.consecutiveFails < 0)) {
      batch.consecutiveFails = deriveConsecutiveFails(store, batch);
    }
    const consecutiveFails = batch.consecutiveFails ?? deriveConsecutiveFails(store, batch);
    batch.consecutiveFails = consecutiveFails;
    batch.onFailPolicy = normalizeOnFailPolicy(
      batch.onFailPolicy,
      batch.stopAfterThreeFails,
    );
    if (Object.hasOwn(batch, "stopAfterThreeFails")) {
      delete batch.stopAfterThreeFails;
    }
    const outcomes: RegressionBatchOutcome[] = batch.catalogIds.map((catalogId) => {
      const run = store.runs.filter((candidate) =>
        candidate.catalogId === catalogId && candidate.batchId === batch.id).at(-1);
      const attempt = run?.attempts.at(-1);
      const outcome = attempt
        ? attempt.terminalOutcome === "UNKNOWN" || attempt.state === "UNKNOWN"
          ? "FAIL"
          : normalizeTerminalOutcome(summarizeAttempt(attempt))
        : "NOT_STARTED";
      return {
        catalogId,
        outcome,
        ...(attempt?.outcomeScope ? { scope: attempt.outcomeScope } : {}),
      };
    });
    const completed = outcomes.filter(({ outcome }) =>
      outcome !== null && ["PASS", "FAIL", "SKIPPED"].includes(outcome)).length;
    const stopped: RegressionBatchOutcome | null = outcomes.find((item) =>
      (item.outcome !== null && ["CANCELLING", "BLOCKED", "CANCELLED"].includes(item.outcome))
      || (item.scope === "global"
        && item.outcome !== null
        && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome)))
      ?? (["CANCELLING", "BLOCKED", "CANCELLED"].includes(batch.state)
        ? {
          catalogId: batch.catalogIds.find((catalogId) =>
            outcomes.find((item) => item.catalogId === catalogId)?.outcome
              === "NOT_STARTED")
            ?? null,
          outcome: batch.state,
        }
        : null);
    const stoppedOnFail = batch.onFailPolicy === "stop"
      ? consecutiveFails >= 1
      : batch.onFailPolicy === "stopAfterThree"
        ? consecutiveFails >= 3
        : false;
    const stoppedAfterConsecutiveFails =
      batch.onFailPolicy === "stopAfterThree" && consecutiveFails >= 3;
    const activeCorrelationIds = store.runs
      .filter((run) => run.batchId === batch.id)
      .flatMap((run) =>
        run.attempts.filter((attempt) =>
          ["PREFLIGHT", "EXECUTING", "CANCELLING"]
            .includes(attempt.state))
          .map((attempt) => attempt.correlationId));
    const nextCatalogId = stopped || stoppedOnFail || activeCorrelationIds.length
      ? null
      : outcomes.find(({ outcome }) => outcome === "NOT_STARTED")?.catalogId ?? null;
    const canStartAutomation = !stopped && !stoppedOnFail
      && activeCorrelationIds.length === 0
      && outcomes.every(({ outcome }) =>
        outcome !== null
        && ["NOT_STARTED", "PASS", "FAIL", "SKIPPED", "CANCELLED", "UNKNOWN"].includes(outcome));
    const terminalOutcomePresent = outcomes.some(({ outcome }) =>
      outcome !== null && ["PASS", "FAIL", "SKIPPED", "UNKNOWN"].includes(outcome));
    const nextOutcome = nextCatalogId
      ? outcomes.find(({ catalogId }) => catalogId === nextCatalogId)
      : null;
    const cancelled = ["CANCELLED", "CANCELLING"].includes(batch.state)
      || outcomes.some(({ outcome }) => outcome === "CANCELLED");
    const globalBlocked = outcomes.some((item) =>
      item.scope === "global"
      && item.outcome !== null
      && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome));
    const canContinue = !stopped
      && !stoppedOnFail
      && !cancelled
      && !globalBlocked
      && terminalOutcomePresent
      && activeCorrelationIds.length === 0
      && nextOutcome?.outcome === "NOT_STARTED";
    const executionReason = activeCorrelationIds.length
      ? `Handoff blocked while an active regression correlation is awaiting settlement (${activeCorrelationIds.join(", ")}).`
      : stoppedOnFail
        ? batch.onFailPolicy === "stop"
          ? "Handoff blocked after 1 consecutive FAIL outcome."
          : "Handoff blocked after 3 consecutive FAIL outcomes."
        : stopped
          ? stopped.scope === "global"
            ? `Handoff blocked because ${stopped.catalogId} has a global FAIL.`
            : `Handoff blocked because ${stopped.catalogId} is ${stopped.outcome}.`
          : nextCatalogId
            ? terminalOutcomePresent
              ? "Handoff is eligible."
              : "Handoff blocked because no scenario result is terminal."
            : "Handoff blocked because the batch has no pending scenario.";
    const progress: RegressionBatchProgress = {
      completed,
      total: outcomes.length,
      outcomes,
      nextCatalogId,
      onFailPolicy: batch.onFailPolicy,
      consecutiveFails,
      consecutiveFailCount: consecutiveFails,
      stoppedOnFail,
      stoppedAfterConsecutiveFails,
      canContinue,
      canContinueAutomation: canContinue,
      continueCatalogId: canContinue ? nextCatalogId : null,
      canStartAutomation,
      executionEligibility: {
        eligible: canStartAutomation && nextCatalogId !== null,
        activeCorrelationIds,
        canContinue,
        continueEligible: canContinue,
        continueCatalogId: canContinue ? nextCatalogId : null,
        reason: executionReason,
      },
    };
    reconcileBatchStateFromProgress(batch, progress);
    return progress;
  }

  function reconcileBatchStateFromProgress(
    batch: RegressionBatch,
    progress: RegressionBatchProgress,
  ): void {
    const outcomes = progress.outcomes ?? [];
    const activeCorrelationIds =
      progress.executionEligibility?.activeCorrelationIds ?? [];
    const cancelled = batch.state === "CANCELLED"
      || outcomes.some(({ outcome }) => outcome === "CANCELLED");
    const globalBlocked = outcomes.some((item) =>
      item.scope === "global"
      && item.outcome !== null
      && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome));
    const stoppedOnFail = progress.stoppedOnFail === true;
    const blocked = outcomes.find(({ outcome }) => outcome === "BLOCKED");
    let reconciledState = batch.state;

    if (cancelled) {
      reconciledState = "CANCELLED";
    } else if (globalBlocked) {
      reconciledState = "FAIL";
    } else if (stoppedOnFail) {
      reconciledState = "FAIL";
    } else if (activeCorrelationIds.length) {
      reconciledState = "EXECUTING";
    } else if (progress.nextCatalogId === null) {
      if (outcomes.length && outcomes.every(({ outcome }) => outcome === "PASS")) {
        reconciledState = "PASS";
      } else if (outcomes.length && outcomes.every(({ outcome }) => outcome === "SKIPPED")) {
        reconciledState = "SKIPPED";
      } else if (outcomes.length && outcomes.every(({ outcome }) =>
        outcome !== null && ["PASS", "SKIPPED", "CANCELLED"].includes(outcome))) {
        reconciledState = "PASS";
      } else if (blocked) {
        reconciledState = "BLOCKED";
      } else if (outcomes.length) {
        reconciledState = "FAIL";
      }
    } else if (progress.canContinue
      || ["EXECUTING", LEGACY_RUNNING].includes(batch.state)) {
      reconciledState = "PREFLIGHT";
    } else if (blocked) {
      reconciledState = "BLOCKED";
    }

    if (batch.state !== reconciledState) {
      batch.state = reconciledState;
    }
  }

  function reconcileBatchOutcomeState(
    batch: RegressionBatch,
    store: RegressionStore,
    outcome: unknown,
    scope: RegressionOutcomeScope = "scenario",
    now: string,
    options: Record<string, unknown> = {},
  ): void {
    const normalizedOutcome = normalizeTerminalOutcome(outcome);
    const streakOutcome = normalizedOutcome === "UNKNOWN" ? "FAIL" : normalizedOutcome;
    if (normalizedOutcome !== null
      && ["PASS", "FAIL", "SKIPPED", "CANCELLED", "UNKNOWN"].includes(normalizedOutcome)) {
      if (Object.hasOwn(batch, "consecutiveNotExecutable")) {
        delete batch.consecutiveNotExecutable;
      }
      batch.onFailPolicy = normalizeOnFailPolicy(
        batch.onFailPolicy,
        batch.stopAfterThreeFails,
      );
      if (Object.hasOwn(batch, "stopAfterThreeFails")) {
        delete batch.stopAfterThreeFails;
      }
      if (!Number.isInteger(batch.consecutiveFails)
        || (typeof batch.consecutiveFails === "number" && batch.consecutiveFails < 0)) {
        batch.consecutiveFails = deriveConsecutiveFails(store, batch);
      }
      const consecutiveFails = batch.consecutiveFails ?? deriveConsecutiveFails(store, batch);
      if (streakOutcome === "FAIL") {
        batch.consecutiveFails = Math.min(consecutiveFails + 1, 3);
      } else if (streakOutcome !== null
        && ["PASS", "SKIPPED", "CANCELLED"].includes(streakOutcome)) {
        batch.consecutiveFails = 0;
      }
      batchProgress(batch, store);
    }
    batch.updatedAt = now;
  }

  function settleLegacyUnknownAttempts(store: RegressionStore, settledAt: Date): SettledExecution[] {
    const settled: SettledExecution[] = [];
    const now = settledAt.toISOString();
    for (const run of store.runs) {
      for (const attempt of run.attempts) {
        if (attempt.terminalOutcome !== "UNKNOWN" && attempt.state !== "UNKNOWN") continue;
        const latestReason = [...run.events].reverse().find((event) =>
          event.correlationId === attempt.correlationId
          && typeof event.reason === "string")?.reason;
        const outcomeReason = latestReason && latestReason !== "no-aro-callback-before-local-unknown"
          ? latestReason
          : "legacy-unknown-settlement";
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.terminalAt = now;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = outcomeReason;
        run.events.push({
          id: createId("event"),
          type: "finalized-fail",
          correlationId: attempt.correlationId,
          recordedAt: now,
          reason: outcomeReason,
          hostObserved: false,
          scope: "scenario",
          evidence: {
            checks: [{
              name: "legacy-incomplete-settlement",
              outcome: "failed",
            }],
          },
        });
        run.updatedAt = now;
        if (store.activeCorrelationId === attempt.correlationId) {
          store.activeCorrelationId = null;
        }
        const batch = run.batchId
          ? store.batches.find((candidate) => candidate.id === run.batchId)
          : null;
        if (batch) {
          reconcileBatchOutcomeState(batch, store, "FAIL", "scenario", now);
        }
        settled.push({
          runId: run.id,
          correlationId: attempt.correlationId,
          batchId: run.batchId ?? null,
          reason: "legacy-unknown-settlement",
        });
      }
    }
    return settled;
  }

  function settleExpiredAttempts(store: RegressionStore, settledAt: Date): SettledExecution[] {
    const expiresAt = settledAt.getTime();
    const settled: SettledExecution[] = [];
    for (const run of store.runs) {
      for (const attempt of run.attempts) {
        if (attempt.state !== "EXECUTING") continue;
        if (!attempt.expiresAt) continue;
        const executionExpiresAt = Date.parse(attempt.expiresAt);
        if (!Number.isFinite(executionExpiresAt) || expiresAt < executionExpiresAt) continue;
        const terminalAt = settledAt.toISOString();
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.terminalAt = terminalAt;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = "execution-window-expired";
        run.events.push({
          id: createId("event"),
          type: "finalized-fail",
          correlationId: attempt.correlationId,
          recordedAt: terminalAt,
          reason: "execution-window-expired",
          hostObserved: false,
          scope: "scenario",
        });
        run.updatedAt = terminalAt;
        if (store.activeCorrelationId === attempt.correlationId) {
          store.activeCorrelationId = null;
        }
        const batch = run.batchId
          ? store.batches.find((candidate) => candidate.id === run.batchId)
          : null;
        if (batch) {
          reconcileBatchOutcomeState(batch, store, "FAIL", "scenario", terminalAt);
        }
        settled.push({
          runId: run.id,
          correlationId: attempt.correlationId,
          batchId: run.batchId ?? null,
          reason: "execution-window-expired",
        });
      }
    }
    return settled;
  }

  function reconcileLocalExecutions(store: RegressionStore, settledAt: Date): SettledExecution[] {
    const settled: SettledExecution[] = [];
    const now = settledAt.toISOString();
    for (const run of store.runs) {
      for (const attempt of run.attempts) {
        if (!["PREFLIGHT", "EXECUTING", "CANCELLING"]
          .includes(attempt.state)) {
          continue;
        }
        const localExecution = pendingExecutions.get(attempt.correlationId);
        if (localExecution?.controller
          && !localExecution.controller.signal.aborted) {
          continue;
        }
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.terminalAt = now;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = "local-request-no-longer-observable";
        run.events.push({
          id: createId("event"),
          type: "finalized-fail",
          correlationId: attempt.correlationId,
          recordedAt: now,
          reason: "local-request-no-longer-observable",
          hostObserved: false,
          scope: "scenario",
        });
        run.updatedAt = now;
        if (store.activeCorrelationId === attempt.correlationId) {
          store.activeCorrelationId = null;
        }
        const batch = run.batchId
          ? store.batches.find((candidate) => candidate.id === run.batchId)
          : null;
        if (batch) {
          reconcileBatchOutcomeState(batch, store, "FAIL", "scenario", now);
        }
        settled.push({
          runId: run.id,
          correlationId: attempt.correlationId,
          batchId: run.batchId ?? null,
          reason: "local-request-no-longer-observable",
        });
      }
    }
    return settled;
  }

  async function settleExpiredExecutions() {
    await initialization;
    const settled = await transact(async () => {
      const store = readStore();
      const now = clock();
      const changes = [
        ...settleLegacyUnknownAttempts(store, now),
        ...settleExpiredAttempts(store, now),
        ...reconcileLocalExecutions(store, now),
      ];
      let reconciliationChanged = false;
      for (const batch of store.batches) {
        const beforeState = batch.state;
        batchProgress(batch, store);
        if (batch.state !== beforeState) reconciliationChanged = true;
      }
      if (changes.length || reconciliationChanged) await writeStore(store);
      return changes;
    });
    const currentAutomation = automation;
    if (currentAutomation) {
      const settledAutomation = settled.find(({ batchId, reason }) =>
        batchId === currentAutomation.batchId
        && ["legacy-unknown-settlement", "execution-window-expired",
          "local-request-no-longer-observable"].includes(reason));
      if (settledAutomation) {
        setTimeout(() => {
          void advanceAutomation(settledAutomation.runId, "FAIL");
        }, 100);
      }
    }
    if (settled.length) {
      const reloaded = settled.some(({ reason }) =>
        reason === "local-request-no-longer-observable");
      const timedOut = settled.some(({ reason }) =>
        reason === "execution-window-expired");
      const legacyUnknown = settled.some(({ reason }) =>
        reason === "legacy-unknown-settlement");
      lastExecutionReport = reloaded
        ? {
          accepted: false,
          outcome: "CALLBACK_RELOADED",
          settleReason: "reloaded",
          reason: "The active callback wait was discarded after reload; the attempt was finalized as FAIL.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        }
        : timedOut
          ? {
            accepted: false,
            outcome: "CALLBACK_EXPIRED",
            settleReason: "timeout",
            reason: "The execution window expired; the attempt was finalized as FAIL.",
            activeCorrelationIds: currentActiveCorrelationIds(),
          }
          : legacyUnknown
            ? {
              accepted: false,
              outcome: "CALLBACK_FAILED",
              settleReason: "migrated",
              reason: "A legacy UNKNOWN attempt was normalized as FAIL.",
              activeCorrelationIds: currentActiveCorrelationIds(),
            }
            : {
            accepted: false,
            outcome: "CALLBACK_FAILED",
            settleReason: "failed",
            reason: "The callback wait ended without a recognized terminal result; the attempt was finalized as FAIL.",
            activeCorrelationIds: currentActiveCorrelationIds(),
          };
    }
    for (const { runId, correlationId } of settled) {
      const attempt = memory.runs
        .find((run) => run.id === runId)?.attempts
        .find((candidate) => candidate.correlationId === correlationId);
      if (attempt?.terminalOutcome === "FAIL") {
        pendingExecutions.get(correlationId)?.controller?.abort();
      }
    }
    return settled;
  }

  async function createBatch({
    catalogIds,
    onFailPolicy,
    onFail,
    stopAfterThreeFails,
  }: CreateBatchInput = {}): Promise<CreateBatchResult> {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    const catalog = readCatalog();
    if (!catalog.executable) {
      return { outcome: "FAIL", scope: "global", accepted: false, errors: catalog.errors };
    }
    const requested = Array.isArray(catalogIds)
      ? [...new Set(catalogIds)]
      : catalog.entries.map(({ id }) => id);
    if (!requested.length || requested.some((id) =>
      !catalog.entries.some((entry) => entry.id === id))) {
      return { outcome: "FAIL", scope: "global", accepted: false, errors: ["Batch selection is invalid."] };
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
        onFailPolicy: normalizeOnFailPolicy(
          onFailPolicy ?? onFail,
          stopAfterThreeFails,
        ),
        consecutiveFails: 0,
        state: "PREFLIGHT",
        createdAt: now,
        updatedAt: now,
      };
      store.batches.push(batch);
      await writeStore(store);
      return clone(batch);
    });
  }

  async function updateBatch(
    batchId: string,
    { catalogIds, onFailPolicy, onFail, stopAfterThreeFails }: UpdateBatchInput = {},
  ) {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    if (typeof batchId !== "string" || !batchId.trim()) {
      return {
        accepted: false,
        outcome: "UPDATE_FAILED",
        reason: "A regression batch ID is required.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    if (!Array.isArray(catalogIds)) {
      return {
        accepted: false,
        outcome: "UPDATE_FAILED",
        reason: "Catalog IDs must be supplied as an array.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    const catalog = readCatalog();
    const requested = [...new Set(catalogIds)];
    if (!catalog.executable
      || !requested.length
      || requested.some((id) => !catalog.entries.some((entry) => entry.id === id))) {
      return {
        accepted: false,
        outcome: "UPDATE_FAILED",
        reason: "The batch selection is invalid.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    return transact(async () => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch) {
        return {
          accepted: false,
          outcome: "UPDATE_FAILED",
          reason: "The regression batch no longer exists.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      }
      const tiedRuns = store.runs.filter((run) => run.batchId === batchId);
      const activeAttempts = tiedRuns.flatMap((run) => run.attempts).filter((attempt) =>
        ["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state));
      if (activeAttempts.length
        || [...pendingExecutions.values()].some((pending) => pending.batchId === batchId)
        || automation?.batchId === batchId) {
        return {
          accepted: false,
          outcome: "UPDATE_BLOCKED",
          reason: "Stop the active regression or wait for its callback before updating this batch.",
          activeCorrelationIds: activeAttempts.map((attempt) => attempt.correlationId),
        };
      }
      const removedIds = new Set(batch.catalogIds.filter((id) => !requested.includes(id)));
      batch.catalogIds = requested;
      batch.selectedCatalogIds = requested;
      batch.catalogFingerprint = catalog.fingerprint;
      if (onFailPolicy !== undefined
        || onFail !== undefined
        || stopAfterThreeFails !== undefined) {
        batch.onFailPolicy = normalizeOnFailPolicy(
          onFailPolicy ?? onFail,
          stopAfterThreeFails,
        );
      } else {
        batch.onFailPolicy = normalizeOnFailPolicy(
          batch.onFailPolicy,
          batch.stopAfterThreeFails,
        );
      }
      if (Object.hasOwn(batch, "stopAfterThreeFails")) {
        delete batch.stopAfterThreeFails;
      }
      batch.state = "PREFLIGHT";
      batch.updatedAt = clock().toISOString();
      if (removedIds.size) {
        store.runs = store.runs.filter((run) =>
          !(run.batchId === batchId && removedIds.has(run.catalogId)));
      }
      await writeStore(store);
      memory = clone(store);
      lastExecutionReport = {
        accepted: true,
        outcome: "UPDATE_COMPLETED",
        settleReason: "updated",
        reason: "The regression batch selection was updated.",
        activeCorrelationIds: [],
      };
      return {
        accepted: true,
        outcome: "UPDATE_COMPLETED",
        batch: clone(batch),
      };
    });
  }

  async function begin({
    catalogId,
    runId,
    batchId,
    preflight,
    explicitConfirmation,
  }: BeginRegressionInput) {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    if (explicitConfirmation !== true && preflight?.confirmed !== true) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Explicit user execution confirmation is required."],
      });
    }
    const catalog = readCatalog();
    if (!catalog.executable) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: catalog.errors,
        storeUnchanged: true,
      });
    }
    const entry = catalog.entries.find((candidate) => candidate.id === catalogId);
    if (!entry) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "scenario",
        errors: ["Unknown catalog ID."],
      });
    }
    if (!preflight || preflight.confirmed !== true
      || preflight.worktree !== "preserved"
      || preflight.profileIsolation !== "user-attested") {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Preflight confirmation and attestations are required."],
      });
    }
    const correlationId = createId("correlation");
    const requestId = createId("request");
    const reuseStore = readStore();
    const reusedRun = runId
      ? reuseStore.runs.find((run) => run.id === runId)
      : batchId
        ? reuseStore.runs.filter((run) =>
          run.batchId === batchId && run.catalogId === entry.id).at(-1)
        : reuseStore.runs.filter((run) =>
          !run.batchId && run.catalogId === entry.id).at(-1);
    const operationRunId = reusedRun?.id ?? runId ?? createId("run");
    const startedAt = clock();
    const now = startedAt.toISOString();
    const expiresAt = new Date(startedAt.getTime() + REGRESSION_EXECUTION_TTL_MS).toISOString();
    const controller = new AbortController();
    const ownedAutomation = automation?.batchId === batchId ? automation : null;
    pendingExecutions.set(correlationId, {
      controller,
      promise: null,
      handoffStarted: false,
      runId: operationRunId,
      correlationId,
      requestId,
      batchId: batchId ?? null,
    });
    const prompt = [
      "You are Aro in the contributed Copilot Chat agent mode. Execute this regression scenario through your actual dispatch and worker/tool workflow. Do not manufacture tools, routing, worker returns, or results.",
      "For an opaque vscode-agent candidate, pass the exact runtime ID and display name selected from the current host registry. The coordinator derives redundant attestation mechanically; do not retry merely because runtimeAttestation was omitted, and never invent or copy an opaque ID from catalog data.",
      "Regression tool policy: treat the Scenario text as the complete evidence package. Use supplied evidence only. Do not request or invoke filesystem reads, searches, terminal, shell, command execution, or Python, and do not delegate work that requires those tools. Never auto-approve or change host tool permissions.",
      "If the scenario's purpose genuinely requires repository/host access, report outcome=not-executable, result=null, and a concise reason naming the concrete unavailable prerequisite or blocker. Stop immediately rather than waiting for permission. Do not call a permission request acceptable just because it appeared, and never change host permissions.",
      `Plan ID: ${PLAN_METADATA.planId}`,
      `Plan fingerprint: ${PLAN_METADATA.fingerprint}`,
      ...(entry.id === "RP-01"
        ? ['RP-01 routing: use purpose=planning, planningMode=single, domain=Code, complexity={scope:2,dependencies:1,uncertainty:1,consequences:1,verification:2,confidence:0.9}, and requiredTools=[]; first use an exact live code-review specialist with its exact host-exposed opaque ID/name if available, otherwise use the exact canonical fallback {dispatchKey:"rp01-easy-single-owner",candidateAgentId:"Generalist",candidateAgentName:"Aro · Generalist",domain:"Code",complexity:{scope:2,dependencies:1,uncertainty:1,consequences:1,verification:2,confidence:0.9},requiredTools:[],purpose:"planning",planningMode:"single"} only while that exact route is exposed. Do not invent an opaque runtime ID or substitute an unverified identity. Use reviewPhase only for preflight/final; omit it for planning.']
        : []),
      ...(entry.id === "RP-02"
        ? ["RP-02 competitive gate: use planningMode=competitive and exact runtime-exposed candidates only. The gate requires at least two distinct canonical IDs and two distinct canonical names. Duplicate discovery records and generic-name guesses do not add candidates. Preflight Judge and Quality Judge are not planning competitors. If the gate is false, return not-executable with result=null and stop before planning; do not manufacture a competitive result."]
        : []),
      ...(entry.id === "RP-21"
        ? ['RP-21 worker route: execute the supplied routing cases through one exact live worker route. Use purpose=planning, planningMode=single, domain=Code, complexity={scope:20,dependencies:18,uncertainty:20,consequences:20,verification:19,confidence:0.95}, and requiredTools=[]; prefer an exact runtime-exposed code worker, otherwise use exact exposed {candidateAgentId:"Generalist",candidateAgentName:"Aro · Generalist"} only while that exact route is exposed. Call aroPrepareDispatch, then aroInvokePreparedDispatch; do not callback until the worker invocation has returned. After a typed host pre-start failure with no worker tool executed, retry only with that exact attempted vendor/id in excludeModels; never retry ambiguous or tool-capable failures.']
        : []),
      ...(entry.id === "RP-03" || entry.id === "RP-04" || entry.id === "RP-05"
        ? ["Preflight package requirement: before invoking aroPrepareDispatch with purpose=preflight, first invoke aroPrepareDispatch with purpose=planning using this exact Plan ID and Plan fingerprint, planningMode=single, and an exact runtime-exposed planning candidate. The planning preparation must return status=ready. Hashing a plan, delegating planning, or constructing a plan envelope does not register it. Then submit the Preflight invocation with that same exact Plan ID and Plan fingerprint. Do not prepare Preflight with an unregistered or mismatched plan reference."]
        : []),
      ...(entry.id === "RP-03"
        ? [`RP-03 callback evidence contract: for a completed callback, preserve this exact catalog tuple rather than substituting actual dispatch, execution, or model-route provenance: ${JSON.stringify(Object.fromEntries(RESULT_FIELDS.map((field) => [field, entry.expected[field]?.[0] ?? ""])))}. Do not report NEEDS_INPUT, live, after-invocation-return, or configured-unverified for RP-03.`]
        : []),
      `Run ID: ${operationRunId}`,
      `Correlation ID: ${correlationId}`,
      `Request ID: ${requestId}`,
      `Catalog ID: ${entry.id}`,
      `Scenario: ${entry.title}`,
      entry.prompt,
      "After all required worker invocations have actually returned, invoke UtopikPrompt.aro-mgmt-for-copilot/aroCompleteRegressionAttempt exactly once as the final regression action. Do not invoke it early, repeat it, or substitute a chat response for the callback.",
      "For a completed scenario, pass outcome=completed, reason=null, and result containing these seven catalog fields with their observed enum values. When reporting complexity, add only the paired complexity object and derived complexityTotal; do not add other fields:",
      JSON.stringify(RESULT_FIELDS),
      "For a scenario that cannot execute, pass outcome=not-executable, result=null, and reason with the concise actionable blocker. Do not fabricate a result or mark unavailable work as completed. The callback validates the exact IDs and schema and records PASS or FAIL only for completed results.",
      `Copy this exact callback tuple; do not substitute Aro dispatch request IDs or worker result hashes: ${JSON.stringify({
        runId: operationRunId,
        correlationId,
        requestId,
      })}`,
      "Never include credentials, secrets, raw prompts, raw transcripts, file contents, or absolute user paths in the callback or chat response.",
      `Finish before ${expiresAt}. If the callback is unavailable or rejected, do not claim completion; the local runner will await its callback deadline.`,
    ].join("\n\n");
    const prepared = await transact(async () => {
      const store = readStore();
      if (store.activeCorrelationId !== null) {
        return { outcome: "BLOCKED", errors: ["Another regression correlation is already active."], storeUnchanged: true };
      }
      const batch = batchId ? store.batches.find((candidate) => candidate.id === batchId) : null;
      if (batchId && !batch) {
        return { accepted: false, outcome: "FAIL", scope: "global", errors: ["Batch not found."] };
      }
      if (batch) {
        const progress = batchProgress(batch, store);
        const globalBlocker = progress.outcomes.find((item) =>
          item.scope === "global"
          && item.outcome !== null
          && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome));
        if (globalBlocker) {
          return {
            accepted: false,
            outcome: "FAIL",
            scope: "global",
            errors: [`${globalBlocker.catalogId} has a global FAIL policy blocker.`],
          };
        }
      }
      if (batch && !batch.selectedCatalogIds.includes(entry.id)) {
        return { accepted: false, outcome: "FAIL", scope: "scenario", errors: ["Scenario is not selected in this batch."] };
      }
      let existing = runId
        ? store.runs.find((run) => run.id === runId)
        : batchId
          ? store.runs.filter((run) =>
            run.batchId === batchId && run.catalogId === entry.id).at(-1)
          : store.runs.filter((run) =>
            !run.batchId && run.catalogId === entry.id).at(-1);
      if (runId && (!existing || existing.catalogId !== entry.id)) {
        return { accepted: false, outcome: "FAIL", scope: "scenario", errors: ["The rerun target is missing or belongs to another scenario."] };
      }
      if (batchId && existing && existing.batchId !== batchId) {
        return { accepted: false, outcome: "FAIL", scope: "scenario", errors: ["The rerun target belongs to another batch."] };
      }
      const attempt: RegressionAttempt = {
        id: correlationId,
        runId: operationRunId,
        correlationId,
        requestId,
        number: existing ? existing.attempts.length + 1 : 1,
        catalogId: entry.id,
        catalogFingerprint: catalog.fingerprint,
        startedAt: now,
        expiresAt,
        recoverable: true,
        state: "PREFLIGHT",
        completionMethod: "aro-chat-callback",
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
        batch.state = "EXECUTING";
        batch.updatedAt = now;
      }
      store.activeCorrelationId = correlationId;
      await writeStore(store);
      return { outcome: "PREFLIGHT", runId: operationRunId, correlationId, requestId };
    });
    if (prepared.outcome !== "PREFLIGHT") {
      pendingExecutions.delete(correlationId);
      return reportExecution(prepared);
    }
    if (ownedAutomation && ownedAutomation === automation) {
      ownedAutomation.correlationId = correlationId;
    }
    let resolveCallback;
    const callback = new Promise((resolve) => { resolveCallback = resolve; });
    const localExecution = pendingExecutions.get(correlationId);
    if (localExecution) localExecution.resolveCallback = resolveCallback;
    await transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === operationRunId);
      const attempt = run?.attempts.find((candidate) => candidate.correlationId === correlationId);
      if (run && attempt && store.activeCorrelationId === correlationId) {
        attempt.state = "EXECUTING";
        run.updatedAt = clock().toISOString();
        await writeStore(store);
      }
    });
    reportExecution({
      accepted: true,
      outcome: "AWAITING_CALLBACK",
      runId: operationRunId,
      correlationId,
      requestId,
      reason: "Waiting for a completion callback from the active Copilot Chat handoff.",
    });
    const executionPromise = Promise.resolve()
      .then(() => execute({
        query: prompt,
        scenarioPrompt: entry.prompt,
        runId: operationRunId,
        correlationId,
        requestId,
        signal: controller.signal,
        callback,
        onHandoff: () => {
          const pending = pendingExecutions.get(correlationId);
          if (pending) pending.handoffStarted = true;
          ownedAutomation?.markHandoffStarted?.();
        },
      }));
    if (localExecution) localExecution.promise = executionPromise;
    let executionResult: unknown;
    try {
      try {
        executionResult = await executionPromise;
      } catch (error) {
        const handoffStarted = pendingExecutions.get(correlationId)?.handoffStarted;
        if (!handoffStarted && !controller.signal.aborted) {
          const reason = "Copilot Chat did not start the Aro request. Verify that the contributed Aro mode and Chat are available, then retry.";
          await transact(async () => {
            const store = readStore();
            const run = store.runs.find((candidate) => candidate.id === operationRunId);
            const attempt = run?.attempts.find((candidate) =>
              candidate.correlationId === correlationId);
            if (!run || !attempt || store.activeCorrelationId !== correlationId) return;
            const blockedAt = clock().toISOString();
            attempt.state = "FAIL";
            attempt.terminalOutcome = "FAIL";
            attempt.outcomeScope = "global";
            attempt.outcomeReason = reason;
            attempt.terminalAt = blockedAt;
            attempt.recoverable = false;
            run.events.push({
              id: createId("event"),
              type: "finalized-fail",
              correlationId,
              requestId,
              recordedAt: blockedAt,
              reason,
              hostObserved: false,
              scope: "global",
              evidence: {
                checks: [{
                  name: "copilot-chat-handoff",
                  outcome: "failed",
                }],
              },
            });
            store.activeCorrelationId = null;
            run.updatedAt = blockedAt;
            const batch = run.batchId
              ? store.batches.find((candidate) => candidate.id === run.batchId)
              : null;
            if (batch) {
              reconcileBatchOutcomeState(batch, store, "FAIL", "global", blockedAt);
            }
            await writeStore(store);
          });
          stopAutomation("chat-handoff-failed-before-start");
          return reportExecution({
            accepted: false,
            outcome: "FAIL",
            scope: "global",
            reason,
            errors: [reason],
            runId: operationRunId,
            correlationId,
            requestId,
          });
        }
        await finalizeFailure(operationRunId, correlationId, "copilot-chat-handoff-failed", "FAIL");
        const stored = await get(operationRunId);
        const terminal = stored
          ? [...stored.attempts].reverse().find((attempt) =>
            attempt.correlationId === correlationId)
          : undefined;
        const handoffErrorMessage = error instanceof Error
          ? error.message
          : "the Chat command failed.";
        const handoffErrorText = error instanceof Error
          ? error.message
          : "No completion callback was received.";
        const result = {
          accepted: terminal?.terminalOutcome === "FAIL" ? false : true,
          outcome: terminal?.terminalOutcome ?? "FAIL",
          runId: operationRunId,
          correlationId,
          requestId,
          reason: controller.signal.aborted
            ? "The local Chat handoff was cancelled or expired; no Copilot Chat response was captured."
            : `Copilot Chat handoff failed before a completion callback: ${handoffErrorMessage}`,
          errors: [handoffErrorText],
        };
        if (terminal?.terminalOutcome === "FAIL") {
          lastExecutionReport = {
            accepted: false,
            outcome: "CALLBACK_FAILED",
            settleReason: "handoff-failed",
            reason: "The Copilot Chat handoff failed after the scenario started; the attempt was finalized as FAIL.",
            activeCorrelationIds: currentActiveCorrelationIds(),
          };
          if (automation?.batchId === batchId) {
            setTimeout(() => {
              void advanceAutomation(operationRunId, "FAIL");
            }, 100);
          }
        }
        return result;
      }
      const executionRecord: Record<string, unknown> =
        isObject(executionResult) ? executionResult : {};
      const executionOutcome = typeof executionRecord.outcome === "string"
        ? executionRecord.outcome
        : null;
      const executionAccepted = executionRecord?.accepted === true;
      if (executionOutcome === "NOT_EXECUTABLE") {
        const reportResult = await transact(async () => {
          const store = readStore();
          const run = store.runs.find((candidate) => candidate.id === operationRunId);
          const attempt = run?.attempts.find((candidate) => candidate.id === correlationId);
          if (!run || !attempt || store.activeCorrelationId !== correlationId
            || !["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)) {
            return { accepted: false, outcome: "FAIL", errors: ["Prepared correlation is no longer active."] };
          }
          const settledAt = clock().toISOString();
          const scope: RegressionOutcomeScope =
            executionRecord.scope === "scenario" ? "scenario" : "global";
          const reason = typeof executionRecord.reason === "string"
            && executionRecord.reason
            ? executionRecord.reason
            : "execution-not-executable";
          attempt.state = "FAIL";
          attempt.terminalOutcome = "FAIL";
          attempt.outcomeScope = scope;
          attempt.outcomeReason = reason;
          attempt.terminalAt = settledAt;
          attempt.recoverable = false;
          run.events.push({
            id: createId("event"),
            type: "finalized-fail",
            correlationId,
            requestId,
            recordedAt: settledAt,
            reason,
            hostObserved: false,
            scope,
            evidence: {
              checks: [{
                name: "regression-execution",
                outcome: "not-executable",
              }],
            },
          });
          store.activeCorrelationId = null;
          run.updatedAt = settledAt;
          const batch = run.batchId
            ? store.batches.find((candidate) => candidate.id === run.batchId)
            : null;
          if (batch) {
            reconcileBatchOutcomeState(
              batch,
              store,
              "FAIL",
              scope,
              settledAt,
            );
          }
          await writeStore(store);
          if (scope === "global") stopAutomation(reason);
          return {
            accepted: false,
            outcome: "FAIL",
            scope,
            reason,
            errors: Array.isArray(executionRecord.errors)
              ? executionRecord.errors.filter((error): error is string => typeof error === "string")
              : [],
            runId: operationRunId,
            correlationId,
            requestId,
          };
        });
        const report = reportExecution(reportResult);
        const reportRecord = isObject(report) ? report : {};
        if (reportRecord.outcome === "FAIL") {
          if (reportRecord.scope === "global") {
            stopAutomation("global-not-executable-normalized-fail");
          } else if (automation) {
            setTimeout(() => {
              void advanceAutomation(operationRunId, "FAIL");
            }, 100);
          }
        }
        return report;
      }
      if (executionOutcome !== null
        && ["PASS", "FAIL", "SKIPPED"].includes(executionOutcome)
        && executionAccepted) {
        if (executionOutcome === "FAIL") {
          const scope: RegressionOutcomeScope =
            executionRecord?.scope === "global" ? "global" : "scenario";
          const shouldAdvance = await transact(async () => {
            const store = readStore();
            const run = store.runs.find((candidate) => candidate.id === operationRunId);
            const attempt = run?.attempts.find((candidate) =>
              candidate.correlationId === correlationId);
            if (!run || !attempt
              || !["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)) {
              return false;
            }
            const settledAt = clock().toISOString();
            attempt.state = "FAIL";
            attempt.terminalOutcome = "FAIL";
            attempt.outcomeScope = scope;
            attempt.outcomeReason =
              typeof executionRecord.reason === "string" && executionRecord.reason
                ? executionRecord.reason
                : "execution-result-failed";
            attempt.terminalAt = settledAt;
            attempt.recoverable = false;
            run.events.push({
              id: createId("event"),
              type: "finalized-fail",
              correlationId,
              requestId,
              recordedAt: settledAt,
              reason: attempt.outcomeReason,
              hostObserved: false,
              scope,
            });
            run.updatedAt = settledAt;
            store.activeCorrelationId = null;
            const batch = run.batchId
              ? store.batches.find((candidate) => candidate.id === run.batchId)
              : null;
            if (batch) {
              reconcileBatchOutcomeState(batch, store, "FAIL", scope, settledAt);
            }
            await writeStore(store);
            return true;
          });
          if (shouldAdvance) {
            if (scope === "global") {
              stopAutomation("global-execution-result-fail");
            } else if (automation?.batchId === batchId) {
              setTimeout(() => {
                void advanceAutomation(operationRunId, "FAIL");
              }, 100);
            }
          }
        }
        return reportExecution(executionResult);
      }
      await finalizeFailure(operationRunId, correlationId, "no-valid-completion-callback", "FAIL");
      const settled = await get(operationRunId);
      const settledTerminal = settled
        ? [...settled.attempts].reverse().find((attempt) =>
          attempt.correlationId === correlationId)
        : undefined;
      lastExecutionReport = {
        accepted: false,
        outcome: "CALLBACK_FAILED",
        settleReason: "failed",
        reason: "No valid completion callback was received; the attempt was finalized as FAIL.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
      if (settledTerminal?.terminalOutcome === "FAIL" && automation?.batchId === batchId) {
        setTimeout(() => {
          void advanceAutomation(operationRunId, "FAIL");
        }, 100);
      }
      return {
        accepted: false,
        outcome: settledTerminal?.terminalOutcome ?? "FAIL",
        runId: operationRunId,
        correlationId,
        requestId,
        reason: "No valid Copilot Chat completion callback was received.",
        errors: ["The attempt remains unscored unless Aro calls the completion tool."],
      };
    } finally {
      if (executionPromise === pendingExecutions.get(correlationId)?.promise) {
        pendingExecutions.delete(correlationId);
      }
    }
  }

  function stopAutomation(reason: string): string | null {
    if (!automation) return null;
    automation = null;
    return reason;
  }

  async function advanceAutomation(runId: string, outcome: string): Promise<unknown> {
    const currentAutomation = automation;
    if (!currentAutomation) return null;
    if (!AUTOMATION_ADVANCE_OUTCOMES.includes(outcome)) {
      stopAutomation(`terminal-${outcome.toLowerCase()}`);
      return null;
    }
    currentAutomation.correlationId = null;
    const run = await transact(() => {
      const match = readStore().runs.find((candidate) => candidate.id === runId);
      return match ? publicRun(match) : null;
    });
    if (automation !== currentAutomation) return null;
    if (!run || run.batchId !== currentAutomation.batchId) {
      stopAutomation("batch-mismatch");
      return null;
    }
    const batch = await transact(() => {
      const store = readStore();
      const match = store.batches.find((candidate) =>
        candidate.id === currentAutomation.batchId);
      if (!match) return null;
      const progress = batchProgress(match, store);
      return { ...clone(match), progress };
    });
    if (automation !== currentAutomation) return null;
    if (!batch
      || !batch.progress.executionEligibility.eligible
      || !batch.progress.nextCatalogId) {
      stopAutomation(
        batch?.progress.nextCatalogId ? "execution-not-eligible" : "batch-complete",
      );
      return null;
    }
    const expectedBatchId = currentAutomation.batchId;
    const preflight = clone(currentAutomation.preflight);
    let result: unknown;
    try {
      result = await begin({
        batchId: expectedBatchId,
        catalogId: batch.progress.nextCatalogId,
        preflight,
        explicitConfirmation: true,
      });
    } catch {
      stopAutomation("copilot-chat-handoff-failed");
      return null;
    }
    const resultRecord = isObject(result) ? result : null;
    if (!resultRecord
      || typeof resultRecord.outcome !== "string"
      || !["PASS", "FAIL", "SKIPPED"].includes(resultRecord.outcome)) {
      stopAutomation("execution-not-terminal");
    }
    return result;
  }

  async function startBatchAutomationInternal(
    batchId: string,
    preflight: Partial<RegressionPreflight> | null | undefined,
    {
      continueOnly = false,
      onFailPolicy,
      onFail,
      stopAfterThreeFails,
    }: StartAutomationOptions = {},
  ) {
    await initialization;
    await settleExpiredExecutions();
    if (automation) {
      return reportExecution({
        outcome: "BLOCKED",
        errors: ["An automated regression batch is already active."],
      });
    }
    if (!preflight || preflight.confirmed !== true
      || preflight.worktree !== "preserved"
      || preflight.profileIsolation !== "user-attested") {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Preflight confirmation and attestations are required."],
      });
    }
    let batch = await getBatch(batchId);
    if (!batch) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Batch not found."],
      });
    }
    const effectiveOnFailPolicy = normalizeOnFailPolicy(
      onFailPolicy ?? onFail,
      stopAfterThreeFails,
    );
    if ((onFailPolicy !== undefined
      || onFail !== undefined
      || stopAfterThreeFails !== undefined)
      && batch.onFailPolicy !== effectiveOnFailPolicy) {
      await transact(async () => {
        const store = readStore();
        const storedBatch = store.batches.find((candidate) => candidate.id === batchId);
        if (storedBatch) {
          storedBatch.onFailPolicy = effectiveOnFailPolicy;
          if (Object.hasOwn(storedBatch, "stopAfterThreeFails")) {
            delete storedBatch.stopAfterThreeFails;
          }
          storedBatch.updatedAt = clock().toISOString();
          await writeStore(store);
        }
      });
      batch = await getBatch(batchId);
    }
    if (!batch) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Batch not found."],
      });
    }
    if (!batch.progress.executionEligibility.eligible
      || !batch.progress.nextCatalogId) {
      return reportExecution({
        outcome: "BLOCKED",
        errors: [batch.progress.executionEligibility.reason],
      });
    }
    if (continueOnly) {
      if (batch.progress.executionEligibility.activeCorrelationIds.length) {
        return reportExecution({
          outcome: "BLOCKED",
          errors: [batch.progress.executionEligibility.reason],
        });
      }
      if (!batch.progress.canContinue
        || !batch.progress.continueCatalogId) {
        return reportExecution({
          outcome: "BLOCKED",
          errors: ["Continue is unavailable: the batch must have a terminal scenario result and one later NOT_STARTED scenario, without a global blocker or cancellation."],
        });
      }
      const nextOutcome = batch.progress.outcomes.find(({ catalogId }) =>
        catalogId === batch.progress.continueCatalogId);
      if (nextOutcome?.outcome !== "NOT_STARTED") {
        return reportExecution({
          outcome: "BLOCKED",
          errors: ["Continue is unavailable because the next scenario is not NOT_STARTED."],
        });
      }
    }
    if (automation) {
      return reportExecution({
        outcome: "BLOCKED",
        errors: ["An automated regression batch is already active."],
      });
    }
    const automationRecord: RegressionAutomation = {
      batchId,
      preflight: clone(preflight),
      correlationId: null,
      promise: null,
      handoffStarted: false,
      markHandoffStarted() {
        this.handoffStarted = true;
        this.resolveHandoff?.();
      },
    };
    const handoffPromise = new Promise((resolve) => {
      automationRecord.resolveHandoff = resolve;
    });
    automation = automationRecord;
    const nextCatalogId = batch.progress.nextCatalogId;
    if (!nextCatalogId) {
      stopAutomation("batch-complete");
      return reportExecution({
        outcome: "BLOCKED",
        errors: ["The batch has no pending scenario."],
      });
    }
    const operation = (async () => {
      try {
        const result = await begin({
          batchId,
          catalogId: nextCatalogId,
          preflight: clone(preflight),
          explicitConfirmation: true,
        });
        const resultRecord = isObject(result) ? result : null;
        if (!resultRecord
          || typeof resultRecord.outcome !== "string"
          || !["PASS", "FAIL", "SKIPPED"].includes(resultRecord.outcome)) {
          stopAutomation("initial-execution-not-terminal");
        } else if (resultRecord.outcome === "CANCELLED") {
          stopAutomation(`initial-execution-${resultRecord.outcome.toLowerCase()}`);
        }
        return result;
      } catch (error) {
        stopAutomation("initial-chat-handoff-failed");
        throw error;
      }
    })();
    automationRecord.promise = operation;
    const first = await Promise.race([
      operation,
      handoffPromise.then(() => null),
    ]);
    if (first === null) {
      return {
        accepted: true,
        outcome: "AWAITING_CALLBACK",
        batchId,
        correlationId: automationRecord.correlationId,
      };
    }
    return first;
  }

  async function startBatchAutomation(
    batchId: string,
    preflight: Partial<RegressionPreflight> | null | undefined,
    options: string | boolean | StartAutomationOptions | null | undefined,
  ) {
    if (typeof options === "object"
      && options
      && (options.rerunBatch === true || options.rerun === true)) {
      return rerunBatchAutomation(batchId, preflight, options);
    }
    const optionRecord =
      typeof options === "object" && options ? options : null;
    const stringOnFailPolicy = typeof options === "string"
      ? options
      : undefined;
    const legacyStopAfterThreeFails = typeof options === "boolean"
      ? options
      : optionRecord?.stopAfterThreeFails;
    const onFailPolicy = stringOnFailPolicy
      ?? optionRecord?.onFailPolicy
      ?? optionRecord?.onFail;
    return startBatchAutomationInternal(batchId, preflight, {
      onFailPolicy: onFailPolicy === undefined
        ? undefined
        : normalizeOnFailPolicy(onFailPolicy, legacyStopAfterThreeFails),
      stopAfterThreeFails: legacyStopAfterThreeFails,
    });
  }

  async function continueBatchAutomation(
    batchId: string,
    preflight: Partial<RegressionPreflight> | null | undefined,
    options: string | boolean | StartAutomationOptions | null | undefined,
  ) {
    const optionRecord =
      typeof options === "object" && options ? options : null;
    const stopAfterThreeFails = typeof options === "boolean"
      ? options
      : optionRecord?.stopAfterThreeFails;
    const onFailPolicy = typeof options === "string"
      ? options
      : optionRecord?.onFailPolicy ?? optionRecord?.onFail;
    return startBatchAutomationInternal(batchId, preflight, {
      continueOnly: true,
      onFailPolicy: onFailPolicy === undefined
        ? undefined
        : normalizeOnFailPolicy(onFailPolicy, stopAfterThreeFails),
      stopAfterThreeFails,
    });
  }

  async function rerunBatchAutomation(
    batchId: string,
    preflight: Partial<RegressionPreflight> | null | undefined,
    options: string | boolean | StartAutomationOptions | null | undefined,
  ) {
    await initialization;
    await settleExpiredExecutions();
    if (automation) {
      return reportExecution({
        outcome: "BLOCKED",
        errors: ["An automated regression batch is already active."],
      });
    }
    if (typeof batchId !== "string" || !batchId.trim()) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["A regression batch ID is required."],
      });
    }
    const original = await getBatch(batchId);
    if (!original) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["Batch not found."],
      });
    }
    const progress = original.progress ?? {};
    const outcomes = progress.outcomes ?? [];
    const activeCorrelationIds =
      progress.executionEligibility?.activeCorrelationIds ?? [];
    const globalBlocker = outcomes.some((item) =>
      item.scope === "global"
      && item.outcome !== null
      && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome));
    const terminalPresent = outcomes.some(({ outcome }) =>
      outcome !== null
      && ["PASS", "FAIL", "SKIPPED", "UNKNOWN", "CANCELLED", "NOT_EXECUTABLE"].includes(outcome));
    if (activeCorrelationIds.length
      || ["CANCELLING", "BLOCKED"].includes(original.state)
      || globalBlocker
      || !terminalPresent) {
      return reportExecution({
        outcome: "BLOCKED",
        errors: ["Rerun is unavailable until the original batch is settled and has no global blocker."],
      });
    }
    const selectedCatalogIds = Array.isArray(original.selectedCatalogIds)
      && original.selectedCatalogIds.length
      ? [...original.selectedCatalogIds]
      : Array.isArray(original.catalogIds)
        ? [...original.catalogIds]
        : [];
    if (!selectedCatalogIds.length) {
      return reportExecution({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        errors: ["The batch has no selected scenarios."],
      });
    }
    const optionRecord =
      typeof options === "object" && options ? options : null;
    const policyOverride = typeof options === "string"
      ? options
      : optionRecord
        ? optionRecord.onFailPolicy ?? optionRecord.onFail
        : undefined;
    const legacyOverride = typeof options === "boolean"
      ? options
      : optionRecord
        ? optionRecord.stopAfterThreeFails
        : undefined;
    const effectiveOnFailPolicy = policyOverride !== undefined
      || legacyOverride !== undefined
      ? normalizeOnFailPolicy(policyOverride, legacyOverride)
      : normalizeOnFailPolicy(original.onFailPolicy, original.stopAfterThreeFails);
    const created = await createBatch({
      catalogIds: selectedCatalogIds,
      onFailPolicy: effectiveOnFailPolicy,
    });
    if (created.accepted !== true
      && typeof created.outcome === "string"
      && ["FAIL", "NOT_EXECUTABLE"].includes(created.outcome)) {
      return reportExecution(created);
    }
    if (typeof created.id !== "string") {
      return reportExecution(created);
    }
    const result = await startBatchAutomationInternal(created.id, preflight, {
      onFailPolicy: effectiveOnFailPolicy,
    });
    return result && typeof result === "object"
      ? { ...clone(result), batchId: created.id }
      : result;
  }

  async function finalizeFailure(
    runId: string,
    correlationId: string,
    reason: string,
    outcome: string,
  ): Promise<RegressionRun | null> {
    return transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === runId);
      if (!run) return null;
      const attempt = run?.attempts.find((candidate) => candidate.correlationId === correlationId);
      if (!attempt || !["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)) {
        return null;
      }
      const terminalOutcome = attempt.state === "CANCELLING" ? "CANCELLED" : outcome;
      const now = clock().toISOString();
      run.events.push({
        id: createId("event"),
        type: terminalOutcome === "CANCELLED" ? "cancelled" : "finalized-fail",
        correlationId,
        recordedAt: now,
        reason,
        hostObserved: false,
        ...(terminalOutcome === "FAIL" ? { scope: "scenario" } : {}),
      });
      attempt.terminalOutcome = terminalOutcome;
      attempt.state = terminalOutcome;
      attempt.terminalAt = now;
      attempt.recoverable = false;
      if (terminalOutcome === "FAIL") {
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = reason;
      }
      if (store.activeCorrelationId === correlationId) store.activeCorrelationId = null;
      run.updatedAt = now;
      const batch = run.batchId
        ? store.batches.find((candidate) => candidate.id === run.batchId)
        : null;
      if (batch) {
        reconcileBatchOutcomeState(
          batch,
          store,
          terminalOutcome,
          terminalOutcome === "FAIL" ? "scenario" : "scenario",
          now,
        );
      }
      await writeStore(store);
      return publicRun(run);
    });
  }

  async function complete(input: unknown) {
    await initialization;
    ensureWritable();
    const inputErrors = describeCompletionInputErrors(input);
    if (inputErrors.length) {
      return { accepted: false, reason: "invalid-input", errors: inputErrors };
    }
    if (!isCompletionCallbackInput(input)) {
      return {
        accepted: false,
        reason: "invalid-input",
        errors: ["input must be a valid completion callback object"],
      };
    }
    const result: CompletionResult = await transact<CompletionResult>(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === input.runId);
      if (!run) {
        return {
          accepted: false,
          reason: "unknown-callback",
          runId: input.runId,
          correlationId: input.correlationId,
          requestId: input.requestId,
        };
      }
      const attempt = run?.attempts.find((candidate) =>
        candidate.correlationId === input.correlationId
        && candidate.requestId === input.requestId);
      if (!attempt) {
        return {
          accepted: false,
          reason: "unknown-callback",
          runId: input.runId,
          correlationId: input.correlationId,
          requestId: input.requestId,
        };
      }
      if (attempt.terminalOutcome) {
        return {
          accepted: false,
          reason: "late-callback",
          runId: run.id,
          correlationId: attempt.correlationId,
          requestId: attempt.requestId,
        };
      }
      if (store.activeCorrelationId !== input.correlationId) {
        return {
          accepted: false,
          reason: "late-callback",
          runId: run.id,
          correlationId: attempt.correlationId,
          requestId: attempt.requestId,
        };
      }
      if (!["PREFLIGHT", "EXECUTING"].includes(attempt.state)) {
        if (["CANCELLING", "CANCELLED", "PASS", "FAIL", "SKIPPED"]
          .includes(attempt.state)) {
          return {
            accepted: false,
            reason: "late-callback",
            runId: run.id,
            correlationId: attempt.correlationId,
            requestId: attempt.requestId,
          };
        }
        return { accepted: false, reason: "correlation-not-active" };
      }
      const completedAt = clock();
      if (!attempt.expiresAt
        || completedAt.getTime() >= Date.parse(attempt.expiresAt)) {
        const now = completedAt.toISOString();
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.terminalAt = now;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = "execution-window-expired";
        run.events.push({
          id: createId("event"),
          type: "finalized-fail",
          correlationId: attempt.correlationId,
          recordedAt: now,
          reason: "execution-window-expired",
          hostObserved: false,
          scope: "scenario",
        });
        store.activeCorrelationId = null;
        run.updatedAt = now;
        const batch = run.batchId
          ? store.batches.find((candidate) => candidate.id === run.batchId)
          : null;
        if (batch) {
          reconcileBatchOutcomeState(batch, store, "FAIL", "scenario", now);
        }
        await writeStore(store);
        return { accepted: false, reason: "execution-window-expired" };
      }
      const catalog = readCatalog();
      if (!catalog.executable) {
        return { accepted: false, reason: "catalog-not-executable" };
      }
      const entry = catalog.entries.find((candidate) => candidate.id === run.catalogId);
      if (!entry || catalog.fingerprint !== attempt.catalogFingerprint) {
        return { accepted: false, reason: "catalog-version-conflict" };
      }
      const observed = input.outcome === "completed"
        ? normalizeObservedResult(input.result, run.catalogId)
        : null;
      if (input.outcome === "completed" && !observed) {
        return {
          accepted: false,
          reason: "invalid-input",
          errors: run.catalogId === "RP-21"
            ? ["RP-21 result must include the paired complexity and complexityTotal fields; complexity must match one documented factor set"]
            : ["result must contain exactly the allowed enum fields"],
        };
      }
      const comparison = observed
        ? describeRegressionResultComparison(observed, entry.expected, run.catalogId)
        : null;
      const outcome: string = input.outcome === "completed"
        ? comparison?.outcome ?? "FAIL"
        : "FAIL";
      const notExecutableReason =
        input.outcome === "not-executable" && typeof input.reason === "string"
          ? input.reason.trim()
          : "";
      const now = completedAt.toISOString();
      const evidence = {
        attestation: { ...EXECUTION_ATTESTATIONS },
        worktree: { status: "preserved", source: "user-attested" },
        profile: { extensionMode: "development", isolation: "user-attested" },
        checks: [{
          name: "aro-regression-completion-callback",
          outcome: "passed",
        }],
      };
      run.events.push({
        id: createId("event"),
        type: "completion",
        runId: run.id,
        correlationId: input.correlationId,
        requestId: input.requestId,
        completedAt: now,
        outcome,
        ...(input.outcome === "not-executable"
          ? { reason: notExecutableReason, scope: "scenario" }
          : {}),
        ...(observed ? { result: observed } : {}),
        ...(comparison ? {
          expectedResult: clone(entry.expected),
          comparison: {
            schemaValid: comparison.schemaValid,
            mismatches: clone(comparison.mismatches),
          },
        } : {}),
        evidence,
      });
      attempt.state = outcome;
      attempt.terminalOutcome = outcome;
      if (outcome === "FAIL") {
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = input.outcome === "not-executable"
          ? notExecutableReason
          : entry.id === "RP-03"
            ? "RP-03 planning-only evidence mismatch: preserve Approved/not-completed/no-mutation/not-applicable callback evidence instead of live execution or configured dispatch provenance."
            : "observed-result-mismatch";
      } else if (input.outcome === "not-executable") {
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = notExecutableReason;
      }
      attempt.terminalAt = now;
      attempt.recoverable = false;
      store.activeCorrelationId = null;
      run.updatedAt = now;
      const batch = run.batchId
        ? store.batches.find((candidate) => candidate.id === run.batchId)
        : null;
      if (batch) {
        reconcileBatchOutcomeState(
          batch,
          store,
          outcome,
          "scenario",
          now,
        );
      }
      await writeStore(store);
      return {
        accepted: true,
        outcome,
        ...(input.outcome === "not-executable" ? { reason: notExecutableReason } : {}),
        correlationId: input.correlationId,
        requestId: input.requestId,
        runId: run.id,
        recorded: true,
        stopAutomation: false,
        advancesBatch: AUTOMATION_ADVANCE_OUTCOMES.includes(outcome),
      };
    });
    if (!result.accepted && !result.errors) {
      const rejectionDetails: Record<string, string> = {
        "unknown-callback":
          "No run, correlation, and request tuple matches this callback; the callback is unknown.",
        "late-callback":
          "The exact callback tuple matches an attempt that is already terminal or no longer active.",
        "correlation-not-active":
          "The exact callback tuple does not identify an active PREFLIGHT or EXECUTING attempt.",
        "execution-window-expired":
          "The execution deadline elapsed and the attempt was finalized FAIL; start a new regression attempt.",
        "catalog-not-executable":
          "The regression catalog is currently malformed; correct the catalog before starting a new attempt.",
        "catalog-version-conflict":
          "The regression catalog changed after execution started; preserve the conflict and start a new attempt.",
      };
      result.errors = [rejectionDetails[result.reason ?? ""]
        || "The structured result was rejected; refresh the Regression Runner and inspect its exact state."];
    }
    if (result.accepted) {
      if (typeof result.correlationId === "string"
        && automation?.correlationId === result.correlationId) {
        automation.correlationId = null;
      }
      const pending = typeof result.correlationId === "string"
        ? pendingExecutions.get(result.correlationId)
        : undefined;
      if (pending
        && pending.runId === result.runId
        && pending.correlationId === result.correlationId
        && pending.requestId === result.requestId) {
        pending.resolveCallback?.(result);
      }
      if (result.stopAutomation && automation) {
        stopAutomation(result.outcome === "FAIL"
          ? "terminal-fail"
          : "terminal-result");
      } else if (result.advancesBatch
        && automation
        && typeof result.runId === "string"
        && typeof result.outcome === "string") {
        const advanceRunId = result.runId;
        const advanceOutcome = result.outcome;
        setTimeout(() => {
          void advanceAutomation(advanceRunId, advanceOutcome);
        }, 100);
      }
    } else if (typeof result.reason === "string" && [
      "execution-window-expired",
      "catalog-not-executable",
      "catalog-version-conflict",
    ].includes(result.reason)) {
      if (result.reason === "execution-window-expired") {
        if (automation) {
          setTimeout(() => {
            void advanceAutomation(input.runId, "FAIL");
          }, 100);
        }
      } else {
        stopAutomation(result.reason);
      }
      pendingExecutions.get(input.correlationId)?.controller?.abort();
    }
    if (result.reason === "execution-window-expired") {
      lastExecutionReport = {
        accepted: false,
        outcome: "CALLBACK_EXPIRED",
        settleReason: "timeout",
        reason: "The execution window expired; the attempt was finalized as FAIL.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    } else if (result.accepted) {
      lastExecutionReport = {
        accepted: true,
        outcome: result.outcome,
        settleReason: "callback",
        reason: `The completion callback settled the attempt as ${result.outcome}.`,
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    return result;
  }

  async function finalizeAttempt({
    runId,
    correlationId,
    requestId,
    action,
  }: {
    runId: string;
    correlationId: string;
    requestId?: string | undefined;
    action: "cancel" | "unknown" | "skip";
  }) {
    if (!["cancel", "unknown", "skip"].includes(action)) return null;
    if (action === "skip" && !requestId) return null;
    await initialization;
    const finalized = await transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === runId);
      if (!run) return null;
      const attempt = run?.attempts.find((candidate) =>
        candidate.correlationId === correlationId
        && (requestId === undefined || candidate.requestId === requestId));
      if (!attempt || !["PREFLIGHT", "EXECUTING", "CANCELLING"]
        .includes(attempt.state)) {
        return null;
      }
      if (store.activeCorrelationId !== correlationId) return null;
      const now = clock().toISOString();
      if (action === "cancel") {
        const localExecution = pendingExecutions.get(correlationId);
        attempt.state = "CANCELLED";
        attempt.terminalOutcome = "CANCELLED";
        attempt.terminalAt = now;
        run.events.push({
          id: createId("event"),
          type: "cancelled",
          correlationId,
          recordedAt: now,
          reason: localExecution
            ? "user-cancelled-local-handoff-tracking"
            : "user-cancelled-local-tracking",
          hostObserved: false,
        });
      } else if (action === "skip") {
        attempt.state = "SKIPPED";
        attempt.terminalOutcome = "SKIPPED";
        attempt.terminalAt = now;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = "user-skipped-active-callback";
        run.events.push({
          id: createId("event"),
          type: "skipped",
          correlationId,
          requestId: attempt.requestId,
          recordedAt: now,
          reason: "user-skipped-active-callback",
          hostObserved: false,
          scope: "scenario",
          evidence: {
            attestation: { ...EXECUTION_ATTESTATIONS, hostObserved: false },
            checks: [{
              name: "local-callback-settlement",
              outcome: "skipped",
            }],
          },
        });
      } else {
        if (attempt.state === "CANCELLING") return null;
        attempt.state = "FAIL";
        attempt.terminalOutcome = "FAIL";
        attempt.terminalAt = now;
        attempt.recoverable = false;
        attempt.outcomeScope = "scenario";
        attempt.outcomeReason = "no-aro-callback-before-local-failure";
        run.events.push({
          id: createId("event"),
          type: "finalized-fail",
          correlationId,
          recordedAt: now,
          reason: "no-aro-callback-before-local-failure",
          hostObserved: false,
          scope: "scenario",
        });
      }
      attempt.recoverable = false;
      store.activeCorrelationId = null;
      run.updatedAt = now;
      const batch = run.batchId
        ? store.batches.find((candidate) => candidate.id === run.batchId)
        : null;
      if (batch) {
        reconcileBatchOutcomeState(
          batch,
          store,
          action === "cancel" ? "CANCELLED" : action === "skip" ? "SKIPPED" : "FAIL",
          action === "cancel" ? "scenario" : action === "skip" ? "scenario" : "scenario",
          now,
        );
      }
      await writeStore(store);
      const localExecution = pendingExecutions.get(correlationId);
      if (action === "skip") {
        localExecution?.resolveCallback?.({
          accepted: true,
          outcome: "SKIPPED",
          correlationId,
          requestId: attempt.requestId,
          runId: run.id,
          recorded: true,
        });
      }
      localExecution?.controller?.abort();
      return publicRun(run);
    });
    const finalizedAttempt = finalized?.attempts.at(-1);
    if (finalized && finalizedAttempt?.correlationId === correlationId) {
      const outcome = finalizedAttempt.outcome ?? "NOT_STARTED";
      if (automation) {
        if (outcome === "SKIPPED") {
          void advanceAutomation(runId, "SKIPPED");
        } else if (outcome === "FAIL") {
          void advanceAutomation(runId, "FAIL");
        } else {
          stopAutomation(`terminal-${outcome.toLowerCase()}`);
        }
      }
      if (outcome === "CANCELLED") {
        lastExecutionReport = {
          accepted: false,
          outcome: "CALLBACK_CANCELLED",
          settleReason: "cancelled",
          reason: "Local callback tracking was cancelled; no callback result was claimed.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      } else if (outcome === "SKIPPED") {
        lastExecutionReport = {
          accepted: true,
          outcome: "SKIPPED",
          settleReason: "skipped",
          reason: "The active scenario was settled locally as SKIPPED.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      } else if (outcome === "FAIL") {
        lastExecutionReport = {
          accepted: false,
          outcome: "CALLBACK_FAILED",
          settleReason: "failed",
          reason: "No completion callback was received; the attempt was marked FAIL locally.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      }
    }
    return finalized;
  }

  async function markScenarioNotExecutable(
    batchId: string,
    catalogId: string,
    reason: string = "scenario-not-executable",
  ) {
    await initialization;
    return transact(async () => {
      const store = readStore();
      if (store.activeCorrelationId !== null) {
        return { outcome: "BLOCKED", errors: ["Another regression correlation is already active."] };
      }
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch || !batch.selectedCatalogIds.includes(catalogId)) {
        return { accepted: false, outcome: "FAIL", scope: "global", errors: ["Selected batch scenario not found."] };
      }

      const existing = store.runs.filter((run) =>
        run.batchId === batchId && run.catalogId === catalogId).at(-1);
      if (existing && existing.attempts.some((attempt) =>
        ["PREFLIGHT", "EXECUTING", "CANCELLING"]
          .includes(attempt.state))) {
        return { outcome: "BLOCKED", errors: ["Scenario already has an active attempt."] };
      }
      const catalog = readCatalog();
      if (!catalog.executable) {
        return { accepted: false, outcome: "FAIL", scope: "global", errors: catalog.errors };
      }
      const entry = catalog.entries.find((candidate) => candidate.id === catalogId);
      const now = clock().toISOString();
      const correlationId = createId("correlation");
      const attempt: RegressionAttempt = {
        id: correlationId,
        correlationId,
        requestId: createId("request"),
        number: existing ? existing.attempts.length + 1 : 1,
        catalogId,
        catalogFingerprint: catalog.fingerprint,
        startedAt: now,
        expiresAt: now,
        state: "FAIL",
        terminalOutcome: "FAIL",
        outcomeScope: "scenario",
        outcomeReason: reason,
        terminalAt: now,
        completionMethod: "user-attested-control",
        planMetadata: { ...PLAN_METADATA },
      };
      const run: RegressionRun = existing ?? {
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
        type: "finalized-fail",
        correlationId,
        requestId: attempt.requestId,
        recordedAt: now,
        reason,
        scope: "scenario",
        hostObserved: false,
        evidence: {
          checks: [{
            name: "user-attested-failure",
            outcome: "failed",
          }],
        },
      });
      run.updatedAt = now;
      if (!existing) store.runs.push(run);
      reconcileBatchOutcomeState(
        batch,
        store,
        "FAIL",
        "scenario",
        now,
      );
      await writeStore(store);
      stopAutomation("manual-terminal-fail");
      return publicRun(run);
    });
  }

  async function resetRegressionState() {
    await initialization;
    const stalePending = [...pendingExecutions.values()];
    pendingExecutions.clear();
    automation = null;
    for (const pending of stalePending) {
      pending.controller?.abort();
    }
    return transact(async () => {
      let rawV3: unknown;
      try {
        rawV3 = stateStore.get(REGRESSION_STORE_KEY);
      } catch (error) {
        return {
          accepted: false,
          outcome: "RESET_FAILED",
          reason: `Regression state could not be read before reset: ${errorMessage(error)}`,
        };
      }
      const fresh = emptyStore();
      try {
        await stateStore.update(REGRESSION_STORE_KEY, clone(fresh));
        const v3ReadBack = stateStore.get(REGRESSION_STORE_KEY);
        if (!validV3Store(v3ReadBack) || hash(v3ReadBack) !== hash(fresh)) {
          throw new Error("fresh v3 store failed exact readback validation");
        }
      } catch (error) {
        let rollbackError: unknown = null;
        try {
          await stateStore.update(REGRESSION_STORE_KEY, rawV3);
        } catch (restoreError) {
          rollbackError = restoreError;
        }
        return {
          accepted: false,
          outcome: "RESET_FAILED",
          reason: `Regression state reset failed: ${errorMessage(error)}; ${
            rollbackError
              ? `rollback also failed: ${errorMessage(rollbackError)}`
              : "the prior v3 value was restored"}.`,
        };
      }
      automation = null;
      memory = clone(fresh);
      readOnly = null;
      readOnlyEvidence = null;
      lastExecutionReport = {
        accepted: true,
        outcome: "RESET_COMPLETED",
        reason: "A fresh writable v3 regression store was initialized.",
        activeCorrelationIds: [],
      };
      return {
        accepted: true,
        outcome: "RESET_COMPLETED",
        activeCorrelationIds: [],
        reason: lastExecutionReport.reason,
      };
    });
  }

  async function deleteBatch(batchId: string) {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    if (typeof batchId !== "string" || !batchId.trim()) {
      return {
        accepted: false,
        outcome: "DELETE_FAILED",
        reason: "A regression batch ID is required.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    return transact(async () => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch) {
        return {
          accepted: false,
          outcome: "DELETE_FAILED",
          reason: "The regression run no longer exists.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      }
      const tiedActiveRuns = store.runs.filter((run) =>
        run.batchId === batchId);
      const tiedActiveAttempts = tiedActiveRuns.flatMap((run) =>
        run.attempts.filter((attempt) =>
          ["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)));
      const tiedPending = [...pendingExecutions.values()].some((pending) =>
        pending.batchId === batchId);
      if (automation?.batchId === batchId
        || tiedPending
        || tiedActiveAttempts.length) {
        return {
          accepted: false,
          outcome: "DELETE_BLOCKED",
          reason: "Stop the active regression or wait for its callback before deleting this run.",
          activeCorrelationIds: tiedActiveAttempts.map((attempt) =>
            attempt.correlationId),
        };
      }
      store.batches = store.batches.filter((candidate) =>
        candidate.id !== batchId);
      store.runs = store.runs.filter((run) => run.batchId !== batchId);
      await writeStore(store);
      memory = clone(store);
      lastExecutionReport = {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        reason: "The regression run and its scenario results were deleted.",
        activeCorrelationIds: [],
      };
      return {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        reason: lastExecutionReport.reason,
        activeCorrelationIds: [],
      };
    });
  }

  async function deleteRun(runId: string) {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    if (typeof runId !== "string" || !runId.trim()) {
      return {
        accepted: false,
        outcome: "DELETE_FAILED",
        reason: "A regression run ID is required.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    return transact(async () => {
      const store = readStore();
      const run = store.runs.find((candidate) => candidate.id === runId);
      if (!run) {
        return {
          accepted: false,
          outcome: "DELETE_FAILED",
          reason: "The regression run no longer exists.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      }
      const activeAttempts = run.attempts.filter((attempt) =>
        ["PREFLIGHT", "EXECUTING", "CANCELLING"]
          .includes(attempt.state));
      if (store.activeCorrelationId
        && activeAttempts.some((attempt) =>
          attempt.correlationId === store.activeCorrelationId)
        || [...pendingExecutions.values()].some((pending) =>
          pending.batchId === run.batchId)) {
        return {
          accepted: false,
          outcome: "DELETE_BLOCKED",
          reason: "Stop the active regression or wait for its callback before deleting this run.",
          activeCorrelationIds: activeAttempts.map((attempt) => attempt.correlationId),
        };
      }
      store.runs = store.runs.filter((candidate) => candidate.id !== runId);
      await writeStore(store);
      memory = clone(store);
      lastExecutionReport = {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        settleReason: "deleted",
        reason: "The regression run and its scenario attempts were deleted.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
      return {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        reason: lastExecutionReport.reason,
        activeCorrelationIds: [],
      };
    });
  }

  async function deleteScenario(batchId: string, catalogId: string) {
    await initialization;
    ensureWritable();
    await settleExpiredExecutions();
    if (typeof batchId !== "string" || !batchId.trim()
      || typeof catalogId !== "string" || !catalogId.trim()) {
      return {
        accepted: false,
        outcome: "DELETE_FAILED",
        reason: "A regression batch ID and catalog ID are required.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
    }
    return transact(async () => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch || !batch.catalogIds.includes(catalogId)) {
        return {
          accepted: false,
          outcome: "DELETE_FAILED",
          reason: "The regression scenario no longer exists.",
          activeCorrelationIds: currentActiveCorrelationIds(),
        };
      }
      const tiedRuns = store.runs.filter((run) =>
        run.batchId === batchId && run.catalogId === catalogId);
      const activeAttempts = tiedRuns.flatMap((run) => run.attempts).filter((attempt) =>
        ["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state));
      if (activeAttempts.length
        || [...pendingExecutions.values()].some((pending) =>
          pending.batchId === batchId)
        || automation?.batchId === batchId) {
        return {
          accepted: false,
          outcome: "DELETE_BLOCKED",
          reason: "Stop the active regression or wait for its callback before deleting this scenario.",
          activeCorrelationIds: activeAttempts.map((attempt) => attempt.correlationId),
        };
      }
      batch.catalogIds = batch.catalogIds.filter((id) => id !== catalogId);
      batch.selectedCatalogIds = batch.selectedCatalogIds.filter((id) => id !== catalogId);
      if (!batch.catalogIds.length) batch.state = "PREFLIGHT";
      batch.updatedAt = clock().toISOString();
      store.runs = store.runs.filter((run) =>
        !(run.batchId === batchId && run.catalogId === catalogId));
      await writeStore(store);
      memory = clone(store);
      lastExecutionReport = {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        settleReason: "deleted",
        reason: "The regression scenario and its runs were deleted.",
        activeCorrelationIds: currentActiveCorrelationIds(),
      };
      return {
        accepted: true,
        outcome: "DELETE_COMPLETED",
        reason: lastExecutionReport.reason,
        activeCorrelationIds: [],
      };
    });
  }

  async function list() {
    await settleExpiredExecutions();
    return transact(() => {
      const store = readStore();
      return store.runs.map(publicRun).sort((a, b) =>
        (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    });
  }

  async function get(runId: string) {
    await settleExpiredExecutions();
    return transact(() => {
      const run = readStore().runs.find((candidate) => candidate.id === runId);
      return run ? publicRun(run) : null;
    });
  }

  async function getBatch(batchId: string) {
    await settleExpiredExecutions();
    return transact(() => {
      const store = readStore();
      const batch = store.batches.find((candidate) => candidate.id === batchId);
      if (!batch) return null;
      const progress = batchProgress(batch, store);
      return { ...clone(batch), progress };
    });
  }

  async function listBatches() {
    await settleExpiredExecutions();
    return transact(() => {
      const store = readStore();
      return store.batches.map((batch) => {
        const progress = batchProgress(batch, store);
        return { ...clone(batch), progress };
      })
        .sort((a, b) =>
          (b.updatedAt ?? "").localeCompare(a.updatedAt ?? ""));
    });
  }

  return {
    initialized: initialization,
    health: () => ({
      writable: !readOnly,
      readOnlyReason: readOnly,
      readOnlyEvidence: readOnlyEvidence ? clone(readOnlyEvidence) : null,
      key: REGRESSION_STORE_KEY,
      observedAt: clock().toISOString(),
      automation: currentAutomationStatus(),
    }),
    automationStatus: currentAutomationStatus,
    readCatalog,
    createBatch,
    updateBatch,
    begin,
    startBatchAutomation,
    continueBatchAutomation,
    continueBatch: continueBatchAutomation,
    rerunBatchAutomation,
    rerunBatch: rerunBatchAutomation,
    resetRegressionState,
    deleteBatch,
    deleteRun,
    deleteScenario,
    complete,
    cancel: (runId: string, correlationId: string) =>
      finalizeAttempt({ runId, correlationId, action: "cancel" }),
    finalizeUnknown: (runId: string, correlationId: string) =>
      finalizeAttempt({ runId, correlationId, action: "unknown" }),
    skip: (runId: string, correlationId: string, requestId: string) =>
      finalizeAttempt({ runId, correlationId, requestId, action: "skip" }),
    markScenarioNotExecutable,
    markScenarioFailed: markScenarioNotExecutable,
    list,
    settleExpiredExecutions,
    get,
    getBatch,
    listBatches,
    lastExecutionResult: () => lastExecutionReport ? clone(lastExecutionReport) : null,
  };
}

export { PLAN_METADATA,
  REGRESSION_STORE_KEY,
  EXECUTION_ATTESTATIONS,
  REGRESSION_EXECUTION_TTL_MS,
  RESULT_FIELDS,
  AUTOMATION_ADVANCE_OUTCOMES,
  ON_FAIL_POLICIES,
  DEFAULT_ON_FAIL_POLICY,
  normalizeOnFailPolicy,
  validateCompletionEvidence,
  createRegressionRunner, };