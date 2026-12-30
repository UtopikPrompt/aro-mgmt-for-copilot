import {
  normalizeDispatchCoordinatorStore,
  normalizeDispatchPrepareInput,
  stableJsonFingerprint,
} from "../agent-manager";
import { isRecord, type JsonRecord } from "./shared";

export type DispatchNormalizedInput = NonNullable<
  ReturnType<typeof normalizeDispatchPrepareInput>
>;

export interface DispatchPreparationRecord extends JsonRecord {
  input: DispatchNormalizedInput | null;
  inputFingerprint: string | null;
  result: JsonRecord;
  hostInvocation?: JsonRecord | undefined;
}

export type DispatchCompletionRecord = JsonRecord;

export interface DispatchCoordinatorStore {
  schemaVersion: number;
  preparations: Record<string, DispatchPreparationRecord>;
  completions: Record<string, DispatchCompletionRecord>;
}

export function readDispatchCoordinatorStore(
  value: unknown,
): DispatchCoordinatorStore {
  const normalized = normalizeDispatchCoordinatorStore(value);
  const preparations: Record<string, DispatchPreparationRecord> = {};
  for (const [requestId, entry] of Object.entries(normalized.preparations)) {
    if (!isRecord(entry)) continue;
    const input = isRecord(entry.input)
      ? normalizeDispatchPrepareInput(entry.input)
      : null;
    preparations[requestId] = {
      ...entry,
      input,
      inputFingerprint: typeof entry.inputFingerprint === "string"
        ? entry.inputFingerprint
        : null,
      result: isRecord(entry.result) ? entry.result : {},
      ...(isRecord(entry.hostInvocation)
        ? { hostInvocation: entry.hostInvocation }
        : {}),
    };
  }
  const completions: Record<string, DispatchCompletionRecord> = {};
  for (const [completionId, entry] of Object.entries(normalized.completions)) {
    if (isRecord(entry)) completions[completionId] = { ...entry };
  }
  return {
    schemaVersion: normalized.schemaVersion,
    preparations,
    completions,
  };
}

export function completionFingerprint(record: unknown): string {
  const stableRecord: JsonRecord = isRecord(record) ? { ...record } : {};
  delete stableRecord.timestamp;
  return stableJsonFingerprint(stableRecord);
}

export function dispatchRouteFingerprint(result: JsonRecord): string {
  return stableJsonFingerprint({
    candidateAgentId: result.candidateAgentId,
    candidateAgentName: result.candidateAgentName,
    domain: result.domain,
    complexity: result.complexity,
    modelArgument: result.modelArgument ?? null,
    modelOmissionReason: result.modelOmissionReason ?? null,
  });
}

export function findRecordedCompletion(
  store: DispatchCoordinatorStore,
  requestId: string,
  type: string,
  reviewPhase: string | null,
): JsonRecord | null {
  return store.completions[`${requestId}|${type}|${reviewPhase ?? ""}`] ?? null;
}

export function reuseApprovedRoute(
  store: DispatchCoordinatorStore,
  normalized: DispatchNormalizedInput,
  result: JsonRecord,
): void {
  if (normalized.purpose !== "execution") return;
  const approvalRecord = findRecordedCompletion(
    store,
    typeof normalized.preflightApprovalRequestId === "string"
      ? normalized.preflightApprovalRequestId
      : "",
    "judge",
    "preflight",
  )?.approval;
  const approval = isRecord(approvalRecord) ? approvalRecord : null;
  if (approval?.verdict !== "approved"
    || approval.approvedModelRouteFingerprint
      !== dispatchRouteFingerprint(result)) return;
  const approved = Object.values(store.preparations).find((entry) =>
    entry?.result?.status === "ready"
    && entry.result.routeFingerprint
      === approval.approvedModelRouteFingerprint)?.result;
  if (approved && !approved.modelArgument) {
    delete result.modelArgument;
    delete result.selectionMatrixApplied;
    delete result.selectionMode;
    delete result.selectionDegraded;
    delete result.selectionLabel;
    delete result.selectionReason;
    result.modelOmissionReason =
      approved.modelOmissionReason ?? "preflight-approved-selected-chat-route";
    return;
  }
  if (!approved?.modelArgument || !result.modelArgument) return;
  const policy = isRecord(result.policy) ? result.policy : null;
  const candidates = Array.isArray(policy?.candidates) ? policy.candidates : [];
  const stillEligible = candidates.some((candidate: unknown) =>
    isRecord(candidate) && candidate.modelArgument === approved.modelArgument);
  if (!stillEligible) return;
  for (const key of [
    "policy",
    "modelArgument",
    "selectionMatrixApplied",
    "selectionMode",
    "selectionDegraded",
    "selectionLabel",
    "selectionReason",
  ]) {
    if (approved[key] === undefined) delete result[key];
    else result[key] = approved[key];
  }
}

export function validatePreparationApproval(
  store: DispatchCoordinatorStore,
  normalized: DispatchNormalizedInput,
  result: JsonRecord,
): string | null {
  if (normalized.purpose === "planning") return null;
  if (normalized.purpose === "preflight") {
    if (normalized.reviewPhase !== "preflight"
      || !normalized.planId
      || !normalized.planFingerprint) {
      return "preflight-plan-reference-required";
    }
    const planned = Object.values(store.preparations).some((entry) =>
      entry?.result?.status === "ready"
      && entry.input?.purpose === "planning"
      && entry.input.planId === normalized.planId
      && entry.input.planFingerprint === normalized.planFingerprint);
    return planned ? null : "preflight-plan-reference-conflict";
  }
  if (normalized.purpose === "execution") {
    if (normalized.reviewPhase
      || !normalized.planId
      || !normalized.planFingerprint
      || !normalized.preflightApprovalRequestId) {
      return "execution-approval-reference-required";
    }
    const completion = findRecordedCompletion(
      store,
      typeof normalized.preflightApprovalRequestId === "string"
        ? normalized.preflightApprovalRequestId
        : "",
      "judge",
      "preflight",
    );
    const approval = isRecord(completion?.approval)
      ? completion.approval
      : null;
    const completionResult = isRecord(completion?.result)
      ? completion.result
      : null;
    if (completionResult?.recorded !== true
      || approval?.verdict !== "approved") {
      return "preflight-approval-not-recorded";
    }
    if (approval.planId !== normalized.planId
      || approval.planFingerprint !== normalized.planFingerprint
      || approval.approvedWorkerAgentId !== normalized.candidateAgentId
      || approval.approvedWorkerAgentName !== normalized.candidateAgentName
      || approval.approvedModelRouteFingerprint
        !== dispatchRouteFingerprint(result)) {
      return "preflight-approval-conflict";
    }
    return null;
  }
  if (normalized.purpose === "final") {
    if (normalized.reviewPhase !== "final"
      || !normalized.workerCompletionRequestId
      || !normalized.workerResultHash) {
      return "worker-completion-link-required";
    }
    const completion = findRecordedCompletion(
      store,
      typeof normalized.workerCompletionRequestId === "string"
        ? normalized.workerCompletionRequestId
        : "",
      "routing",
      "",
    );
    if (!completion) return "worker-completion-not-recorded";
    const completionResult = isRecord(completion?.result)
      ? completion.result
      : null;
    if (completionResult?.recorded !== true) {
      return "worker-completion-not-recorded";
    }
    if (completion.purpose !== "execution") {
      return "worker-completion-purpose-conflict";
    }
    if (completion.workerResultHash !== normalized.workerResultHash) {
      return "worker-result-hash-conflict";
    }
    const approvalRecord = findRecordedCompletion(
      store,
      typeof completion.preflightApprovalRequestId === "string"
        ? completion.preflightApprovalRequestId
        : "",
      "judge",
      "preflight",
    )?.approval;
    const approval = isRecord(approvalRecord) ? approvalRecord : null;
    if (approval?.verdict !== "approved") {
      return "preflight-approval-not-recorded";
    }
    if (completion.planId !== approval.planId
      || completion.planFingerprint !== approval.planFingerprint
      || completion.workerAgentId !== approval.approvedWorkerAgentId
      || completion.workerAgentName !== approval.approvedWorkerAgentName
      || completion.workerRouteFingerprint
        !== approval.approvedModelRouteFingerprint) {
      return "worker-completion-approval-conflict";
    }
  }
  return null;
}
