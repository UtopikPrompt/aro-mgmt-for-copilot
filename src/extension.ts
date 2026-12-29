import * as vscode from "vscode";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as path from "node:path";
import extensionManifest from "../package.json";
import { isDeepStrictEqual } from "node:util";
import { collectDiagnostics } from "./diagnostics";
import { createDiagnosticsView } from "./diagnosticsView";
import { createAgentSkillsSuggestionState } from "./agentSkillsSuggestions";
import { PROPOSAL_STORE_KEY, PROPOSAL_CATEGORIES, normalizeProposalStore, serializeProposalStore, createProposal, updateProposal, deleteProposal, findProposalForRequest, blankProposalFormValues, buildProposalFormValues, buildProposalSeedFromRequest, buildUpstreamIssuePreview } from "./agentSkillsProposals";
import { CONTROL_COMMANDS, normalizeDefaultRoutingScope } from "./routingControlView";
import { getAroMarketplaceCatalogItem, getAroMarketplacePluginNames } from "./marketplaceCatalog";
import { ensureMarketplaceRegistered, checkMarketplaceRegistered as checkMarketplaceRegisteredImpl } from "./marketplaceDetection";
import { showMarketplaceNotification, installAroAgents, installAroSkills, installAroAgentMonitor } from "./marketplaceNotification";
import { runPhase2Stage3Cleanup } from "./phase2Cleanup";
import { createCapabilityTransferHandlers, handleCapabilityTransferMessage } from "./capabilityTransfer";
import { registerPayloadHashTool } from "./payloadHash";
import { aggregateAroHealth } from "./healthStatus";
import { MODEL_DOMAIN_SUITABILITY_KEY, readDomainSuitability, domainSuitabilityState, summarizeDomainSuitability, renderDomainSuitability, renderModelSuitability } from "./domainSuitability";
import { MODEL_INVENTORY_SNAPSHOT_KEY, MODEL_INVENTORY_SNAPSHOT_TTL_MS, ROUTING_MATRIX_CACHE_KEY, normalizeModelInventorySelection, createModelInventorySnapshot, readModelInventorySnapshot, readFreshModelInventorySnapshot, isLiveModelInventory, reconcileLiveModelInventory, createRoutingMatrixCache, readRoutingMatrixCache } from "./modelInventorySnapshot";
import { PROVIDER_DISPLAY_NAMES_KEY, getProviderDisplayName, editProviderDisplayName } from "./providerDisplayNames";
import { MANAGEMENT_EXTENSION_ID, getAgentId, getExtensionChatAgentContributions, evaluateAgentRouteTools, DISPATCH_COORDINATOR_KEY, DISPATCH_COMPLETION_TYPES, normalizeDispatchPrepareInput, normalizePlanFingerprint, normalizeWorkerResultHash, normalizeCauseClasses, normalizeModelCapabilityEvidence, JUDGE_CAUSE_CLASSES, INVOCATION_RETURN_ATTESTATIONS, stableJsonFingerprint, createDispatchRequestId, normalizeDispatchCoordinatorStore, resolveExactAgentIdentity, isApprovedDispatchAliasMatch, evaluateCompetitiveCandidateGate, getAgents, getLiveRuntimeAgentInventory, groupAgentsByDomain, groupAgentsByProvider, MODEL_POLICY_KEY, MODEL_POLICY_MODE_KEY, AGENT_CATALOG_KEY, AGENT_CATALOG_CLASSIFIER_MODEL_KEY, AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, AGENT_CLASSIFICATION_SCHEMA_VERSION, AGENT_CLASSIFICATION_VERIFIED_STATUSES, normalizeAgentClassificationRecord, isVerifiedAgentClassification, resolveAgentClassification, MODEL_CAPABILITIES_KEY, LEGACY_MODEL_CAPABILITIES_KEY, LEGACY_MODEL_POLICY_KEY, PREVIOUS_MODEL_POLICY_KEY, orderRoutingCandidates, MODEL_POLICY_DOMAINS, getCopilotPluginInstallationDetails, getCopilotPluginInstallationStates, getCopilotPluginStateReason, resolveModelPolicyDomain, ROUTING_HISTORY_KEY, USER_FEEDBACK_KEY, MISSING_AGENT_REQUESTS_KEY, MISSING_AGENT_REQUESTS_QUARANTINE_KEY, MISSING_AGENT_REQUESTS_SCHEMA_VERSION, NO_RIGHT_FIT_TARGET_REPOSITORY, MISSING_AGENT_REQUEST_STATES, JUDGE_VERDICTS_KEY, JUDGE_VERDICTS_GLOBAL_KEY, JUDGE_CONTEXT_KEY, DEFECT_CATEGORIES, SCOPE_VIOLATION_TYPES, DEFECT_SEVERITIES, normalizeUserFeedbackHistory, normalizeUserFeedbackRecord, sanitizeMissingAgentText, normalizeMissingAgentRequest, normalizeMissingAgentRequestHistory, normalizeMissingAgentRequestStore, serializeMissingAgentRequestStore, deduplicateMissingAgentRequests, summarizeMissingAgentRequests, getMissingAgentRequestActions, createMissingAgentLocalIssueDraft, buildCreateAgentPrompt, buildMissingAgentIssueGenerationPrompt, validateMissingAgentIssueDraft, buildMissingAgentIssueDraftBody, buildMissingAgentGitHubDraftUrl, createMissingAgentSelectedIssue, getMissingAgentRequestMarker, normalizeCanonicalGitHubIssueUrl, normalizeGitHubCreatorLogin, createMissingAgentIssueDraftFingerprint, createMissingAgentDuplicateSearchFingerprint, normalizeMissingAgentDuplicateSearchState, searchGitHubIssueCandidatesByMarker, getGitHubIssueByNumber, withMissingAgentIssueSyncFailure, refreshMissingAgentIssue, normalizeJudgeVerdictHistory, normalizeJudgeVerdictRecord, normalizeJudgeContextRecord, getJudgeContextByRequestId, summarizeJudgeVerdicts, summarizeJudgeMetrics, summarizeModelJudgeEvidence, normalizeModelPolicy, isModelPolicyEnabled, normalizeWorkspaceModelPolicy, normalizeCandidateOrders, isModelEnabled, groupModelsByProvider, effectiveDisabledModels, effectiveCandidateOrder, resolveEffectiveEligibleModels, normalizeModelCandidate, normalizeModelCapabilities, validateModelCapability, changeModelCapabilityDomain, normalizeModelPolicyMode, normalizeModelPolicyModes, resolveEffectiveModelAssignment, modelRoutingPresentationState, createChatFacingModelPolicyResult, runtimeStatusPresentation, resolveConfiguredMatrixAssignment, resolveDispatchModelAttribution, parseCapabilityCreditBounds, matchesCapabilityCreditBounds, normalizeCapabilityFilterSelections, matchesCapabilityFacets, resolveModelCostProfile, summarizeRoutingHistory, normalizeRoutingHistory, verifiedRoutingHistory, routingInsightsEvidence, normalizeRoutingRecord } from "./agentManager";
import { BENCHMARK_SUITES, EVALUATION_STATE_KEY, QUALITY_RUBRIC, describeDomainEvidence, readDomainScoreState, summarizeModelEvidence } from "./domainScore";
import { POLICY_SCHEMA_VERSION, migrateLegacyCapabilities, migrateLegacyPolicy, migrateLegacyWorkspacePolicy, migratePreviousPolicy, PREVIOUS_POLICY_SCHEMA_VERSION } from "./policyMigration";
import { QUALITY_EVIDENCE_KEY, complexityTotal, normalizeComplexity, normalizeEvidenceStore, normalizeSignal, recordExecution, recordJudge, recordLatestLowQualitySignal, serializeEvidenceStore, summarizeModelQuality } from "./qualityEvidence";
import { createRegressionStatusView } from "./regressionStatusView";
import { setAroWebviewHtml } from "./host/panels";
import { describeLearnedQuality, rankReasonLabel } from "./qualityEvidenceView";
import type { ModelIdentity, ModelInventoryRecord, ModelInventorySnapshot, ModelInventoryState } from "./modelInventorySnapshot";
import type { ProposalRecord } from "./agentSkillsProposals";

type JsonRecord = Record<string, unknown>;
interface MissingAgentMutationRecord {
  [key: string]: unknown;
  id?: string;
  dedupKey?: string;
  status?: string;
  requestedTask?: string;
  suggestedRole?: string;
  targetRepository?: string;
  existingIssue?: JsonRecord | null;
  issueDraft?: JsonRecord | null;
}
type QualityEvidenceStore = ReturnType<typeof normalizeEvidenceStore>;
type DispatchNormalizedInput = NonNullable<
  ReturnType<typeof normalizeDispatchPrepareInput>
>;
type WorkspaceModelPolicyDocument =
  ReturnType<typeof normalizeWorkspaceModelPolicy>;

interface WorkspaceModelPolicyFile {
  filePath: string | null;
  document: WorkspaceModelPolicyDocument;
  error: string | null;
  missing?: boolean | undefined;
  rawDocument?: JsonRecord | undefined;
}

interface DispatchPreparationRecord extends JsonRecord {
  input: DispatchNormalizedInput | null;
  inputFingerprint: string | null;
  result: JsonRecord;
  hostInvocation?: JsonRecord | undefined;
}

type DispatchCompletionRecord = JsonRecord;

interface DispatchCoordinatorStore {
  schemaVersion: number;
  preparations: Record<string, DispatchPreparationRecord>;
  completions: Record<string, DispatchCompletionRecord>;
}

interface JudgeVerdictRecord extends JsonRecord {
  timestamp?: string | number | undefined;
  requestId?: string | undefined;
  reviewPhase?: string | undefined;
  agentId?: string | undefined;
  workerName?: string | undefined;
  verdict?: string | undefined;
}

interface RoutingModelGroup {
  modelId: string;
  domain: string;
  approved: number;
  rejected: number;
  revision: number;
  needsInput: number;
  total: number;
  inputCost: number | null;
}

interface ProposalMutationOutcome {
  ok: boolean;
  records?: readonly ProposalRecord[] | undefined;
  error?: string | undefined;
  proposal?: ProposalRecord | undefined;
  [key: string]: unknown;
}

interface MissingAgentMutationResult {
  [key: string]: unknown;
  applied: boolean;
  readOnly?: unknown;
  records?: unknown[] | undefined;
  validation?: unknown;
  requiredSchemaVersion?: unknown;
  actualSchemaVersion?: unknown;
  reason?: unknown;
  action?: unknown;
  repairStatus?: string | undefined;
  repairAvailable?: boolean | undefined;
  repaired?: boolean | undefined;
  backupAction?: string | undefined;
  backupKey?: string | undefined;
  dataDiscarded?: boolean | undefined;
  stale?: boolean | undefined;
}
interface QualityEvidenceMutationResult {
  store?: QualityEvidenceStore;
  error?: string;
}

interface AgentCatalogRecord {
  classification?: AgentClassificationRecord | null | undefined;
  modelPolicyDomain?: string | undefined;
  description?: string | undefined;
  source?: string | undefined;
  [key: string]: unknown;
}

type AgentCatalog = Record<string, AgentCatalogRecord>;

interface UserFeedbackToolInput {
  category: string;
  modelId: string;
  modelAttribution: string;
  domain: string;
  domainAttribution: string;
  difficulty: string;
  difficultyAttribution: string;
}

interface LowQualitySignalToolInput {
  signal?: string;
}

interface MissingAgentToolInput {
  event?: string;
  requested_task?: string;
  attempted_specialists?: string[];
  searched_specialists?: string[];
  required_tools?: string[];
  scope_exclusions?: string;
  acceptance_criteria?: string;
  reason?: string;
  suggested_role?: string;
  evidence?: string;
  dedup_key?: string;
  target_repository?: string;
  privacy?: {
    redactions?: string[];
    raw_sensitive_values_included?: boolean;
  };
}

interface AgentCatalogToolEntry {
  id: string;
  modelPolicyDomain?: string;
  domain?: string;
  description?: string;
  source?: string;
}

interface AgentCatalogUpdateToolInput {
  entries: AgentCatalogToolEntry[];
}

interface DispatchInvokeToolInput {
  requestId: string;
  prompt: string;
  description: string;
}

interface PolicyToolInput {
  domain?: unknown;
  complexity?: unknown;
  excludeModels?: Array<{ vendor: string; id: string }> | undefined;
}

interface OpenPanelOptions {
  filter?: string;
  focus?: string;
  section?: string;
  refreshInventory?: boolean;
  agentId?: string;
  targetType?: string;
  targetId?: string;
  [key: string]: unknown;
}

type ControlCommandName =
  | "openEvolution"
  | "openRoutingHealth"
  | "openRoutingInsights"
  | "openControlCenter"
  | "openJudgeMetrics"
  | "openAgentCatalog"
  | "openModelSettings";

interface DispatchCompleteToolInput {
  requestId?: string;
  type?: string;
  reviewPhase?: string;
  planId?: string;
  planFingerprint?: string;
  approvedWorkerAgentId?: string;
  approvedWorkerAgentName?: string;
  approvedModelRouteFingerprint?: string;
  invocationReturnAttestation?: string;
  workerResultHash?: string;
  quality?: string;
  qualityConfidence?: number;
  validatedOutcomeScore?: number;
  validatedOutcomeConfidence?: number;
  causeClasses?: string[];
  modelCapabilityEvidence?: unknown;
  judgedAgentId?: string;
  judgedAgentName?: string;
  outcome?: string;
  verdict?: string;
  confidence?: string | number;
  requestedModelId?: string;
  requestedModelVendor?: string;
  requestedModelArgument?: string;
  requestedModelVerified?: boolean;
  resolvedModelId?: string;
  resolvedModelVendor?: string;
  resolvedModelArgument?: string;
  resolvedModelVerified?: boolean;
  [key: string]: unknown;
}

interface DiscoveredAgent {
  id: string;
  name: string;
  source?: string | null | undefined;
  sourceType?: string | undefined;
  filePath?: string | null | undefined;
  provenance?: string | null | undefined;
  provider?: string | undefined;
  manageable?: boolean | undefined;
  canonicalId?: string | null | undefined;
  canonicalName?: string | null | undefined;
  runtimeId?: string | null | undefined;
  providerQualifiedId?: string | null | undefined;
  aliases?: string[] | undefined;
  domain?: string | null | undefined;
  modelPolicyDomain?: string | null | undefined;
  classification?: AgentClassificationRecord | null | undefined;
  runtimeExposed?: boolean | undefined;
  runtimeExposureState?: "exposed" | "not-exposed" | "unverified" | undefined;
  runtimeExposureEvidence?: JsonRecord | null | undefined;
  runtimeInventoryEvidence?: JsonRecord | undefined;
  tools?: string[] | undefined;
  [key: string]: unknown;
}

interface AgentClassificationRecord {
  schemaVersion?: number | undefined;
  status: string;
  setLastBy?: string | undefined;
  domain?: string | undefined;
  method?: string | undefined;
  source?: string | undefined;
  confidence?: number | undefined;
  margin?: number | undefined;
  evidence?: string | undefined;
  reason?: string | undefined;
  sourceFingerprint?: string | undefined;
  classifierFingerprint?: string | undefined;
  notificationFingerprint?: string | undefined;
  updatedAt?: string | undefined;
  [key: string]: unknown;
}

interface ModelDisplayRecord extends ModelInventoryRecord {
  readonly name?: string;
  readonly vendor: string;
  readonly id: string;
}

interface ModelInventoryCommitResult {
  readonly models: readonly ModelInventoryRecord[];
  readonly snapshot: ModelInventorySnapshot;
  readonly committed: true;
}

interface ModelInventoryPendingResult {
  readonly pending: true;
  readonly lateAllowed: true;
  readonly state: "PENDING_LATE_ALLOWED";
  readonly models: readonly ModelInventoryRecord[];
}

type ModelInventoryGenerationResult = ModelInventoryCommitResult | ModelInventoryPendingResult;

interface ModelInventoryGeneration {
  id: number;
  state: "ACTIVE" | "PENDING_LATE_ALLOWED" | "SUCCEEDED" | "REJECTED";
  deadlineAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  error: Error | null;
  waitersReleased: boolean;
  hostOperation: Promise<readonly vscode.LanguageModelChat[]> | null;
  operation?: Promise<ModelInventoryGenerationResult>;
  resolve?: (value: ModelInventoryGenerationResult) => void;
  reject?: (error: Error) => void;
  result?: ModelInventoryGenerationResult | undefined;
}

interface ModelInventorySettlementEvent {
  generationId: number;
  state: "SUCCEEDED" | "REJECTED";
}

interface ModelInventoryView {
  inventoryStatus: "unavailable" | "cached-stale" | "cached-fresh" | "pending";
  inventoryAgeMs: number | null;
  inventoryCheckedAt?: string | undefined;
  inventoryState?: "SUCCEEDED" | "REJECTED" | "PENDING_LATE_ALLOWED" | undefined;
  reason?: string | undefined;
  modelsSource?: "identity-snapshot" | "live" | undefined;
  models?: readonly (ModelIdentity | ModelInventoryRecord)[] | undefined;
  rejected?: true | undefined;
  pending?: true | undefined;
  lateAllowed?: true | undefined;
}

interface PluginSupportStatus {
  status: "unknown" | "enabled" | "disabled";
  reason: string;
  settingRegistered: boolean;
  settingEnabled: boolean | null;
  copilotExtensionPresent: boolean;
  supportCommands: string[];
}

interface VscodeHostAdapter extends JsonRecord {
  lm: {
    tools: Array<{ name: string; [key: string]: unknown }>;
  };
  extensions: {
    all: Array<{
      id: string;
      packageJSON?: JsonRecord;
      extensionPath?: string;
      isActive?: boolean;
      [key: string]: unknown;
    }>;
    getExtension: (extensionId: string) => {
      id: string;
      packageJSON?: JsonRecord;
      extensionPath?: string;
      isActive?: boolean;
      [key: string]: unknown;
    } | undefined;
  };
  workspace: {
    workspaceFolders?: Array<{ uri: { fsPath: string } }>;
  };
}

interface EvolutionReadData {
  proposalStore: JsonRecord;
  proposals: readonly ProposalRecord[];
  requests: readonly JsonRecord[];
  requestStore: JsonRecord;
  catalog: JsonRecord | null;
}

interface EvolutionEditor {
  proposalId: string | null;
  values: unknown;
  error: string | null;
  mode?: "create" | "edit";
  category?: string;
  sourceRequestId?: string | null;
}

interface EvolutionUiState {
  activeTab: string;
  selectedId: string | null;
  detailOpen: boolean;
}

interface AroTreeItem extends vscode.TreeItem {
  agent?: DiscoveredAgent;
  children?: AroTreeItem[];
  modelMembers?: AroTreeItem[];
  members?: DiscoveredAgent[];
}

interface AroPanelState {
  panel?: vscode.WebviewPanel;
  refresh?: () => void | Promise<void>;
  refreshConfiguration?: () => void | Promise<void>;
  settleInventory?: () => void;
  filter?: string;
  focusAgentId?: string | null;
  uiState?: EvolutionUiState;
  refreshInventory?: (options?: { force?: boolean; explicitRefresh?: boolean }) => void | Promise<void>;
  refreshInventoryIfNeeded?: () => void | Promise<void>;
  select?: (
    nextSelection: OpenPanelOptions,
    nextSection?: string,
  ) => void | Promise<void>;
}

interface RegressionExecutionRequest {
  query: string;
  scenarioPrompt: string;
  runId: string;
  correlationId: string;
  requestId: string;
  callback: Promise<unknown>;
  signal: AbortSignal;
  onHandoff: () => void;
}

const MODEL_POLICY_INVENTORY_TIMEOUT_MS = 10_000;
const AGENT_CLASSIFICATION_CLASSIFIER_VERSION = 1;
const AGENT_CLASSIFICATION_MIN_CONFIDENCE = 0.85;
const AGENT_CLASSIFICATION_MIN_MARGIN = 0.15;
const AGENT_CLASSIFICATION_MAX_RESPONSE_LENGTH = 16_000;
const DEFAULT_AGENT_CLASSIFICATION_PROMPT = [
  "Classify one VS Code agent into exactly one canonical domain.",
  `The canonical domain enum is exactly: ${MODEL_POLICY_DOMAINS.join(", ")}.`,
  "Use only the supplied id, name, description, tools, provenance, and source.",
  "Return one JSON object and no other text with exactly these properties:",
  '{"domain":"canonical domain","confidence":0.0,"margin":0.0,"evidence":"brief evidence","reason":"brief decision reason"}',
  "confidence and margin must be numbers from 0 through 1. margin is the score gap to the runner-up.",
  "Do not invent a domain or include markdown, comments, or additional properties.",
].join("\n");

function createModelPolicyInventoryCancellationError() {
  const error = new Error("Model inventory request was cancelled.");
  error.name = "CancellationError";
  return error;
}

function normalizeError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function renderAroProvenanceIcon(
  kind: string,
  options: { escapeHtml: (value: unknown) => string; detail?: string },
): string {
  const detail = options.detail ?? (
    kind === "user-confirmed"
      ? "Attribution confirmed by user"
      : kind === "user-set-last"
        ? "Attribution changed by user"
        : "Attribution set by Aro"
  );
  return `<span class="aro-provenance-icon" title="${options.escapeHtml(detail)}" aria-label="${options.escapeHtml(detail)}">✓</span>`;
}

function getAroProvenanceIcon(
  kind: string,
): string {
  return kind === "user-confirmed" || kind === "user-set-last" ? "✓" : "◎";
}

function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function recordString(record: JsonRecord, key: string, fallback = ""): string {
  const value = record[key];
  return typeof value === "string" ? value : fallback;
}

function isHostChatModel(value: unknown): value is vscode.LanguageModelChat {
  return isRecord(value) && typeof value.sendRequest === "function";
}

function toDiscoveredAgent(value: unknown): DiscoveredAgent | null {
  if (!isRecord(value)
    || typeof value.id !== "string"
    || typeof value.name !== "string") return null;
  const classification = normalizeAgentClassificationRecord(value.classification);
  return {
    ...value,
    id: value.id,
    name: value.name,
    ...(typeof value.source === "string" ? { source: value.source } : {}),
    ...(typeof value.sourceType === "string" ? { sourceType: value.sourceType } : {}),
    ...(typeof value.filePath === "string" ? { filePath: value.filePath } : {}),
    ...(typeof value.provenance === "string" ? { provenance: value.provenance } : {}),
    ...(typeof value.provider === "string" ? { provider: value.provider } : {}),
    ...(typeof value.canonicalId === "string" ? { canonicalId: value.canonicalId } : {}),
    ...(typeof value.canonicalName === "string" ? { canonicalName: value.canonicalName } : {}),
    ...(typeof value.runtimeId === "string" ? { runtimeId: value.runtimeId } : {}),
    ...(typeof value.providerQualifiedId === "string"
      ? { providerQualifiedId: value.providerQualifiedId }
      : {}),
    ...(typeof value.modelPolicyDomain === "string"
      ? { modelPolicyDomain: value.modelPolicyDomain }
      : {}),
    ...(value.runtimeExposureState === "exposed"
      || value.runtimeExposureState === "not-exposed"
      || value.runtimeExposureState === "unverified"
      ? { runtimeExposureState: value.runtimeExposureState }
      : {}),
    ...(classification ? { classification } : { classification: null }),
  };
}

function languageModelResponseChunkText(chunk: unknown): string {
  if (typeof chunk === "string") return chunk;
  if (isRecord(chunk) && typeof chunk.value === "string") return chunk.value;
  return "";
}

function readCatalogCandidateTools(value: unknown): string[] | null {
  if (!isRecord(value) || !Array.isArray(value.tools)) return null;
  const tools: string[] = [];
  for (const tool of value.tools) {
    if (typeof tool === "string") tools.push(tool);
  }
  return tools;
}

function readDispatchCoordinatorStore(value: unknown): DispatchCoordinatorStore {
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

function isRegressionExecutionRequest(value: unknown): value is RegressionExecutionRequest {
  if (!isRecord(value)) return false;
  return typeof value.query === "string"
    && typeof value.scenarioPrompt === "string"
    && typeof value.runId === "string"
    && typeof value.correlationId === "string"
    && typeof value.requestId === "string"
    && value.callback instanceof Promise
    && value.signal instanceof AbortSignal
    && typeof value.onHandoff === "function";
}

// Compact header "+" picker for adding a task domain. Adding requires the
// caller to confirm live inventory; removal is handled by each assigned chip.
function renderModelDomainAddPicker(
  model: ModelDisplayRecord,
  {
    assignedDomains,
    canAdd,
    escapeHtml,
  }: {
    assignedDomains: readonly string[];
    canAdd: boolean;
    escapeHtml: (value: unknown) => string;
  },
) {
  const modelName = escapeHtml(model.name ?? model.id);
  const modelAttributes = `data-model-vendor="${escapeHtml(model.vendor ?? "")}" data-model-id="${escapeHtml(model.id)}"`;
  const availableDomains = MODEL_POLICY_DOMAINS.filter((domain) => !assignedDomains.includes(domain));
  if (availableDomains.length === 0) return "";
  const options = availableDomains.map((domain) =>
    `<button type="button" class="domain-add-option" data-add-model-domain="${escapeHtml(domain)}" ${modelAttributes} ${canAdd ? "" : "disabled"}>${escapeHtml(domain)}</button>`,
  ).join("");
  return `<details class="domain-add-menu" ${canAdd ? "" : 'title="Adding task domains requires live model inventory."'}><summary class="domain-add-summary" aria-label="Add task domain to ${modelName}" ${canAdd ? "" : 'aria-disabled="true"'}>+</summary><div class="domain-add-popover" role="group" aria-label="Task domains to add to ${modelName}">${options}</div></details>`;
}

async function waitForModelPolicyInventory<T>(
  operation: Promise<T>,
  token?: vscode.CancellationToken,
): Promise<T> {
  if (token?.isCancellationRequested) {
    return Promise.reject(createModelPolicyInventoryCancellationError());
  }
  if (!token) return operation;
  return new Promise<T>((resolve, reject) => {
    let cancellationListener: vscode.Disposable | undefined;
    cancellationListener = token.onCancellationRequested?.(() => {
      cancellationListener?.dispose?.();
      reject(createModelPolicyInventoryCancellationError());
    });
    operation.then(
      (value) => {
        cancellationListener?.dispose?.();
        resolve(value);
      },
      (error) => {
        cancellationListener?.dispose?.();
        reject(error);
      },
    );
  });
}

async function activate(context: vscode.ExtensionContext) {
  let pluginSupportCache: PluginSupportStatus | null = null;
  let agentCatalogMutationQueue: Promise<void> = Promise.resolve();

  function withAgentCatalogMutation<T>(mutation: () => T | Promise<T>): Promise<T> {
    const job = agentCatalogMutationQueue
      .catch(() => {})
      .then(() => mutation());
    agentCatalogMutationQueue = job.then(() => undefined, () => undefined);
    return job;
  }

  const output = vscode.window.createOutputChannel("Aro Management");
  const hostApi: VscodeHostAdapter = {
    lm: {
      tools: vscode.lm.tools.map((tool) => ({
        name: tool.name,
      })),
    },
    extensions: {
      all: vscode.extensions.all.map((extension) => ({
        id: extension.id,
        ...(isRecord(extension.packageJSON)
          ? { packageJSON: extension.packageJSON }
          : {}),
        ...(extension.extensionPath ? { extensionPath: extension.extensionPath } : {}),
        ...(typeof extension.isActive === "boolean" ? { isActive: extension.isActive } : {}),
      })),
      getExtension: (extensionId: string) => {
        const extension = vscode.extensions.getExtension(extensionId);
        if (!extension) return undefined;
        return {
          id: extension.id,
          ...(isRecord(extension.packageJSON)
            ? { packageJSON: extension.packageJSON }
            : {}),
          ...(extension.extensionPath ? { extensionPath: extension.extensionPath } : {}),
          ...(typeof extension.isActive === "boolean" ? { isActive: extension.isActive } : {}),
        };
      },
    },
    workspace: {
      ...(vscode.workspace.workspaceFolders
        ? {
          workspaceFolders: vscode.workspace.workspaceFolders.map((folder) => ({
            uri: { fsPath: folder.uri.fsPath },
          })),
        }
        : {}),
    },
  };
  function discoverHostAgents(): DiscoveredAgent[] {
    const discovered: unknown = getAgents(
      hostApi,
      undefined,
      { extensionGlobalStoragePath: context.globalStorageUri?.fsPath },
    );
    if (!Array.isArray(discovered)) return [];
    return discovered.flatMap((candidate: unknown): DiscoveredAgent[] => {
      if (!isRecord(candidate)
        || typeof candidate.id !== "string"
        || typeof candidate.name !== "string") return [];
      const agent: DiscoveredAgent = {
        ...candidate,
        id: candidate.id,
        name: candidate.name,
        ...(typeof candidate.source === "string" ? { source: candidate.source } : {}),
        ...(typeof candidate.sourceType === "string" ? { sourceType: candidate.sourceType } : {}),
        ...(typeof candidate.filePath === "string" ? { filePath: candidate.filePath } : {}),
        ...(typeof candidate.provenance === "string" ? { provenance: candidate.provenance } : {}),
        ...(typeof candidate.provider === "string" ? { provider: candidate.provider } : {}),
        ...(typeof candidate.canonicalId === "string" ? { canonicalId: candidate.canonicalId } : {}),
        ...(typeof candidate.canonicalName === "string" ? { canonicalName: candidate.canonicalName } : {}),
        ...(typeof candidate.runtimeId === "string" ? { runtimeId: candidate.runtimeId } : {}),
        ...(typeof candidate.providerQualifiedId === "string" ? { providerQualifiedId: candidate.providerQualifiedId } : {}),
        ...(typeof candidate.modelPolicyDomain === "string"
          ? { modelPolicyDomain: candidate.modelPolicyDomain }
          : candidate.modelPolicyDomain === null
            ? { modelPolicyDomain: null }
            : {}),
        ...(Array.isArray(candidate.aliases)
          ? { aliases: candidate.aliases.filter((alias): alias is string => typeof alias === "string") }
          : {}),
      };
      const classification = normalizeAgentClassificationRecord(candidate.classification);
      if (classification) agent.classification = classification;
      return [agent];
    });
  }
  try {
    await runPhase2Stage3Cleanup(vscode, context, {
      onObservation: (observation) => {
        output.appendLine(
          `[Aro Management] Phase 2 Stage 3 cleanup: ${observation.status}; targets=${observation.purgeTargets.join(",")}.`,
        );
      },
    });
  } catch (error) {
    const caught = normalizeError(error);
    const message = `Phase 2 Stage 3 cleanup blocked activation: ${caught.message}`;
    output.appendLine?.(`[Aro Management] ${message}`);
    void vscode.window.showErrorMessage?.(message);
    throw caught;
  }
  await migrateStoredModelState();
  void showMarketplaceNotification(vscode, context);
  async function selectModelsForDisplay() {
    return vscode.lm.selectChatModels();
  }
  let modelInventoryGenerationSequence = 0;
  let modelInventorySnapshotWriteQueue: Promise<boolean> = Promise.resolve(false);
  let activationModelInventoryRefreshPromise:
    | Promise<ModelInventoryGenerationResult | void>
    | null = null;
  let activeModelInventoryGeneration: ModelInventoryGeneration | null = null;
  let terminalModelInventoryGeneration: ModelInventoryGeneration | null = null;
  const modelInventorySettlementChanges = new vscode.EventEmitter<ModelInventorySettlementEvent>();
  context.subscriptions.push(modelInventorySettlementChanges);

  function isActiveModelInventoryGeneration(
    generation: ModelInventoryGeneration,
  ): boolean {
    return activeModelInventoryGeneration === generation
      && ["ACTIVE", "PENDING_LATE_ALLOWED"].includes(generation?.state);
  }

  function toModelInventoryView(state: ModelInventoryState): ModelInventoryView {
    return {
      inventoryStatus: state.inventoryStatus,
      inventoryAgeMs: state.inventoryAgeMs,
      ...(state.inventoryCheckedAt !== undefined
        ? { inventoryCheckedAt: state.inventoryCheckedAt }
        : {}),
      ...(state.inventoryStatus === "cached-fresh"
        || state.inventoryStatus === "cached-stale"
        ? (state.modelsSource
          ? { modelsSource: state.modelsSource }
          : {})
        : {}),
      ...("models" in state && state.models
        ? { models: state.models }
        : {}),
      ...("inventoryState" in state && state.inventoryState
        ? { inventoryState: state.inventoryState }
        : {}),
      ...("reason" in state && state.reason
        ? { reason: state.reason }
        : {}),
    };
  }

  function readStoredModelInventorySnapshot(value: unknown): ModelInventoryView {
    return toModelInventoryView(readFreshModelInventorySnapshot(value));
  }

  function readCurrentModelInventorySnapshot(value: unknown): ModelInventoryView {
    const terminal = terminalModelInventoryGeneration;
    if (terminal?.state === "REJECTED") {
      return {
        inventoryStatus: "unavailable",
        inventoryState: "REJECTED",
        inventoryAgeMs: null,
        rejected: true,
        reason: terminal.error?.message
          ?? "The VS Code Chat model inventory request was rejected.",
      };
    }
    const liveInventory = reconcileLiveModelInventory(value, terminal);
    if (liveInventory) return toModelInventoryView(liveInventory);
    if (activeModelInventoryGeneration) {
      if (activeModelInventoryGeneration.state === "PENDING_LATE_ALLOWED") {
        return {
          inventoryStatus: "pending",
          inventoryState: "PENDING_LATE_ALLOWED",
          inventoryAgeMs: null,
          pending: true,
          lateAllowed: true,
          reason: "The VS Code Chat model inventory request is still pending after 10 seconds.",
        };
      }
      return toModelInventoryView(readFreshModelInventorySnapshot(undefined));
    }
    return readStoredModelInventorySnapshot(value);
  }

  function settleModelInventoryGeneration(
    generation: ModelInventoryGeneration,
    state: "SUCCEEDED" | "REJECTED",
    value: ModelInventoryCommitResult | undefined,
    error: unknown = undefined,
  ): boolean {
    if (!isActiveModelInventoryGeneration(generation)) return false;
    generation.state = state;
    terminalModelInventoryGeneration = generation;
    activeModelInventoryGeneration = null;
    if (generation.timer !== null) clearTimeout(generation.timer);
    if (error) {
      generation.error = normalizeError(error);
      if (!generation.waitersReleased) generation.reject?.(generation.error);
    } else {
      if (value) generation.result = value;
      if (!generation.waitersReleased && value) generation.resolve?.(value);
    }
    generation.waitersReleased = true;
    if (state === "SUCCEEDED" || state === "REJECTED") {
      modelInventorySettlementChanges.fire({
        generationId: generation.id,
        state,
      });
    }
    updateModelInventoryStatusBar();
    return true;
  }

  function timeoutModelInventoryGeneration(
    generation: ModelInventoryGeneration,
  ): boolean {
    if (!isActiveModelInventoryGeneration(generation)
      || generation.state !== "ACTIVE") return false;
    generation.state = "PENDING_LATE_ALLOWED";
    if (generation.timer !== null) clearTimeout(generation.timer);
    generation.result = {
      pending: true,
      lateAllowed: true,
      state: "PENDING_LATE_ALLOWED",
      models: [],
    };
    generation.resolve?.(generation.result);
    updateModelInventoryStatusBar();
    generation.waitersReleased = true;
    return true;
  }

  async function commitModelInventoryGeneration(
    generation: ModelInventoryGeneration,
    selectedModels: readonly vscode.LanguageModelChat[],
  ): Promise<void> {
    if (!isActiveModelInventoryGeneration(generation)) return;
    let normalized;
    try {
      normalized = normalizeModelInventorySelection(selectedModels);
    } catch (error) {
      settleModelInventoryGeneration(generation, "REJECTED", undefined, error);
      return;
    }
    if (!isActiveModelInventoryGeneration(generation)) return;
    const snapshot = createModelInventorySnapshot(normalized.identities);
    const committed = await (modelInventorySnapshotWriteQueue =
      modelInventorySnapshotWriteQueue.catch(() => {}).then(async () => {
        if (!isActiveModelInventoryGeneration(generation)) return false;
        await context.workspaceState.update(MODEL_INVENTORY_SNAPSHOT_KEY, snapshot);
        return isActiveModelInventoryGeneration(generation);
      }));
    if (!committed || !isActiveModelInventoryGeneration(generation)) return;
    settleModelInventoryGeneration(generation, "SUCCEEDED", {
      models: normalized.uniqueModels,
      snapshot,
      committed: true,
    });
  }

  function startModelInventoryGeneration(): ModelInventoryGeneration {
    const generation: ModelInventoryGeneration = {
      id: ++modelInventoryGenerationSequence,
      state: "ACTIVE",
      deadlineAt: Date.now() + MODEL_POLICY_INVENTORY_TIMEOUT_MS,
      timer: null,
      error: null,
      waitersReleased: false,
      hostOperation: null,
    };
    generation.operation = new Promise<ModelInventoryGenerationResult>((resolve, reject) => {
      generation.resolve = resolve;
      generation.reject = (error) => reject(normalizeError(error));
    });
    void generation.operation.catch(() => {});
    activeModelInventoryGeneration = generation;
    updateModelInventoryStatusBar();
    generation.timer = setTimeout(
      () => timeoutModelInventoryGeneration(generation),
      MODEL_POLICY_INVENTORY_TIMEOUT_MS,
    );
    let selection;
    try {
      selection = selectModelsForDisplay();
    } catch (error) {
      settleModelInventoryGeneration(generation, "REJECTED", undefined, error);
      return generation;
    }
    generation.hostOperation = Promise.resolve(selection);
    generation.hostOperation.then(
      (selectedModels) => {
        void commitModelInventoryGeneration(generation, selectedModels)
          .catch((error) =>
            settleModelInventoryGeneration(generation, "REJECTED", undefined, error));
      },
      (error) => {
        settleModelInventoryGeneration(generation, "REJECTED", undefined, error);
      },
    );
    return generation;
  }

  function refreshModelInventorySnapshot({
    token,
    force = false,
    explicitRefresh = false,
  }: {
    token?: vscode.CancellationToken;
    force?: boolean;
    explicitRefresh?: boolean;
  } = {}): Promise<ModelInventoryGenerationResult> {
    updateModelInventoryStatusBar();
    if (token?.isCancellationRequested) {
      return Promise.reject(createModelPolicyInventoryCancellationError());
    }
    if (activeModelInventoryGeneration) {
      if (!activeModelInventoryGeneration.operation) {
        return Promise.reject(createModelPolicyInventoryCancellationError());
      }
      return waitForModelPolicyInventory(
        activeModelInventoryGeneration.operation,
        token,
      );
    }
    const terminal = terminalModelInventoryGeneration;
    if (!force && terminal?.state === "SUCCEEDED") {
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const terminalResult = terminal.result;
      if (inventory.inventoryStatus === "cached-fresh"
        && typeof inventory.inventoryAgeMs === "number"
        && inventory.inventoryAgeMs < MODEL_INVENTORY_SNAPSHOT_TTL_MS
        && terminalResult
        && "snapshot" in terminalResult
        && inventory.inventoryCheckedAt === terminalResult.snapshot.checkedAt) {
        return waitForModelPolicyInventory(Promise.resolve(terminalResult), token);
      }
    }
    if (terminal && !force && !explicitRefresh) {
      if (terminal.state === "REJECTED") {
        return waitForModelPolicyInventory(
          Promise.reject(
            terminal.error
              ?? new Error("Live model inventory refresh requires an explicit retry."),
          ),
          token,
        );
      }
    }
    const generation = startModelInventoryGeneration();
    if (!generation.operation) {
      return Promise.reject(createModelPolicyInventoryCancellationError());
    }
    return waitForModelPolicyInventory(generation.operation, token);
  }
  const modelInventoryStatusBar = vscode.window.createStatusBarItem(
    "aro-mgmt.modelInventory",
    vscode.StatusBarAlignment.Right,
    1000000,
  );
  const aroStatusIcon = "$(aro-logo)";
  modelInventoryStatusBar.command = "aro-mgmt.openControlCenter";
  context.subscriptions.push(modelInventoryStatusBar);

  function formatModelInventoryAge(ageMs: number | null | undefined): string {
    if (typeof ageMs !== "number" || !Number.isFinite(ageMs) || ageMs < 0) return "unknown";
    if (ageMs < 1_000) return "< 1 second";
    const seconds = Math.floor(ageMs / 1_000);
    if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? "" : "s"}`;
  }

  function summarizeModelInventoryModels(inventory: ModelInventoryView): {
    modelCount: number;
    providerCount: number;
  } {
    const models = Array.isArray(inventory?.models) ? inventory.models : [];
    const providers = new Set(
      models
        .map((model) => typeof model?.vendor === "string" ? model.vendor.trim() : "")
        .filter(Boolean),
    );
    return { modelCount: models.length, providerCount: providers.size };
  }

  function setModelInventoryStatusTooltip(lines: readonly string[]): void {
    if (typeof vscode.MarkdownString === "function") {
      const tooltip = new vscode.MarkdownString(lines.join("\n\n"));
      tooltip.supportThemeIcons = true;
      tooltip.isTrusted = true;
      modelInventoryStatusBar.tooltip = tooltip;
      return;
    }
    modelInventoryStatusBar.tooltip = lines.join("\n");
  }

  function updateModelInventoryStatusBar() {
    const storedValue = context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY);
    const inventory = readCurrentModelInventorySnapshot(storedValue);
    const storedInventory = toModelInventoryView(readModelInventorySnapshot(storedValue));
    const fallbackInventory =
      terminalModelInventoryGeneration?.state === "REJECTED"
        && ["cached-fresh", "cached-stale"].includes(storedInventory.inventoryStatus)
        ? storedInventory
        : inventory;
    const countInventory =
      fallbackInventory?.models
        ? fallbackInventory
        : storedInventory?.models
          ? storedInventory
          : inventory;
    const { modelCount, providerCount } = summarizeModelInventoryModels(countInventory);
    const copilotExtension = vscode.extensions.getExtension("GitHub.copilot-chat");
    const copilotPresent = Boolean(copilotExtension);
    const copilotActive = copilotExtension
      ? copilotExtension.isActive !== false
      : false;
    const pluginSupportStatus = pluginSupportCache?.status ?? null;
    let routingEnabled = true;
    try {
      routingEnabled = isModelPolicyEnabled(getModelPolicy());
    } catch {
      routingEnabled = false;
    }
    const healthState = aggregateAroHealth({
      copilotPresent,
      copilotActive,
      pluginSupport: pluginSupportStatus,
      inventory,
      activeGeneration: activeModelInventoryGeneration ?? undefined,
      terminalGeneration: terminalModelInventoryGeneration ?? undefined,
      routingEnabled,
    });

    modelInventoryStatusBar.text = `${aroStatusIcon} ${healthState}`;
    const snapshotCheckedAt = inventory.inventoryCheckedAt
      ?? storedInventory.inventoryCheckedAt
      ?? fallbackInventory.inventoryCheckedAt;
    const snapshotAge = inventory.inventoryAgeMs
      ?? storedInventory.inventoryAgeMs
      ?? fallbackInventory.inventoryAgeMs;
    const checkedText = snapshotCheckedAt
      ? `Last checked: ${snapshotCheckedAt} (${formatModelInventoryAge(snapshotAge)} ago)`
      : "Last checked: never";
    const refreshState = activeModelInventoryGeneration?.state
      ?? terminalModelInventoryGeneration?.state
      ?? "NOT_STARTED";
    let inventoryEvidence = "Inventory: unknown";
    if (activeModelInventoryGeneration?.state === "ACTIVE"
      || inventory.inventoryStatus === "pending") {
      inventoryEvidence = "Inventory: checking";
    } else if (terminalModelInventoryGeneration?.state === "REJECTED"
      && ["cached-fresh", "cached-stale"].includes(storedInventory.inventoryStatus)) {
      inventoryEvidence = storedInventory.inventoryStatus === "cached-stale"
        ? "Inventory: fallback · stale saved snapshot"
        : "Inventory: fallback · saved snapshot";
    } else if (inventory.inventoryStatus === "cached-stale"
      || storedInventory.inventoryStatus === "cached-stale") {
      inventoryEvidence = "Inventory: stale";
    } else if (inventory.inventoryStatus === "cached-fresh"
      && inventory.modelsSource === "identity-snapshot") {
      inventoryEvidence = "Inventory: fallback · saved snapshot";
    } else if (isLiveModelInventory(inventory)
      || terminalModelInventoryGeneration?.state === "SUCCEEDED") {
      inventoryEvidence = "Inventory: live";
    } else if (terminalModelInventoryGeneration?.state === "REJECTED") {
      inventoryEvidence = "Inventory: rejected";
    } else if (inventory.inventoryStatus === "unavailable") {
      inventoryEvidence = "Inventory: unavailable";
    }
    const copilotEvidence = !copilotPresent
      ? "Copilot Chat: missing"
      : !copilotActive
        ? "Copilot Chat: inactive"
        : "Copilot Chat: active";
    const pluginEvidence = pluginSupportCache?.status
      ? `Plugin support: ${pluginSupportCache.status}`
      : "Plugin support: checking";
    const routingEvidence = `Routing Matrix: ${routingEnabled ? "enabled" : "disabled"}`;
    const reason = inventory.reason ? `\nReason: ${inventory.reason}` : "";
    setModelInventoryStatusTooltip([
      `**Aro Health: ${healthState}**`,
      `${copilotEvidence}\n${pluginEvidence}\n${routingEvidence}`,
      `**Model inventory evidence**\n${inventoryEvidence}\n${modelCount} model${modelCount === 1 ? "" : "s"} · ${providerCount} provider${providerCount === 1 ? "" : "s"}`,
      `${checkedText}\nTerminal refresh: ${refreshState}`,
      `Overall health is conservative: setup and verification evidence are required before Healthy.${reason}`,
      "[Open Aro Health](command:aro-mgmt.openRoutingHealth) · [Open Control Center](command:aro-mgmt.openControlCenter) · [Refresh inventory](command:aro-mgmt.refreshModelInventory)",
    ]);
    modelInventoryStatusBar.accessibilityInformation = {
      label: `Aro Health: ${healthState}. ${copilotEvidence}. ${pluginEvidence}. ${routingEvidence}. ${inventoryEvidence}; ${modelCount} models; ${providerCount} providers; ${checkedText}; terminal refresh ${refreshState}. Open Aro Health or Control Center, or refresh inventory.`,
      role: "button",
    };
    modelInventoryStatusBar.show();
  }

  context.subscriptions.push(
    modelInventorySettlementChanges.event(updateModelInventoryStatusBar),
  );

  updateModelInventoryStatusBar();
  activationModelInventoryRefreshPromise = refreshModelInventorySnapshot()
    .catch((error) => {
      const caught = normalizeError(error);
      output.appendLine(
        `[Aro Management] Startup model inventory refresh failed: ${caught.message}`,
      );
    });
  const activationStartedAt = performance.now();
  const timingEnabled = Boolean(vscode.ExtensionMode)
    && context.extensionMode === vscode.ExtensionMode.Development;
  const loadedManifest = context.extension?.packageJSON ?? {};
  const loadedCommands = isRecord(loadedManifest)
    && isRecord(loadedManifest.contributes)
    && Array.isArray(loadedManifest.contributes.commands)
    ? loadedManifest.contributes.commands
    : [];
  const loadedActivationEvents = isRecord(loadedManifest)
    && Array.isArray(loadedManifest.activationEvents)
    ? loadedManifest.activationEvents
    : [];
  const regressionStatusView = createRegressionStatusView({ vscode });
  const diagnosticsView = createDiagnosticsView({ vscode });
  const regressionContributionIds = {
    openCommand: ["aro-mgmt", "openRegressionRunner"].join("."),
    runCommand: ["aro-mgmt", "runRegression"].join("."),
  };
  const regressionContributionsLoaded = timingEnabled
    && loadedCommands.some((entry: unknown) =>
      isRecord(entry) && entry.command === regressionContributionIds.runCommand)
    && loadedActivationEvents.includes(`onCommand:${regressionContributionIds.runCommand}`);
  let regressionRunner: ReturnType<typeof import("./regressionRunner").createRegressionRunner> | null = null;
  let regressionView: ReturnType<typeof import("./regressionView").createRegressionView> | null = null;
  if (regressionContributionsLoaded) {
    const { createRegressionRunner } = await import("./regressionRunner");
    const { createRegressionChatHandoff } = await import("./regressionChatHandoff");
    const { createRegressionView } = await import("./regressionView");
    const openRegressionChat = createRegressionChatHandoff(vscode);
    regressionRunner = createRegressionRunner({
      stateStore: context.workspaceState,
      catalogPath: path.join(context.extensionPath, "docs", "testing", "regression-prompts.md"),
      execute: async (request: unknown) => {
        if (!isRegressionExecutionRequest(request)) {
          throw new Error("Invalid local regression execution request.");
        }
        const {
          query,
          scenarioPrompt,
          runId,
          correlationId,
          requestId,
          callback,
          signal,
          onHandoff,
        } = request;
        if (signal.aborted) throw new Error("The local regression handoff was cancelled.");
        const abort = new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("The local regression handoff was cancelled or expired."));
          }, { once: true });
        });
        return Promise.race([
          openRegressionChat({
            query,
            scenarioPrompt,
            runId,
            correlationId,
            requestId,
            callback,
            onHandoff,
          }),
          abort,
        ]);
      },
    });
    context.subscriptions.push(vscode.lm.registerTool("aroCompleteRegressionAttempt", {
      async invoke({ input }) {
        if (!regressionRunner) {
          throw new Error("The local regression runner is unavailable.");
        }
        return createLanguageModelToolResult(
          await regressionRunner.complete(input),
        );
      },
    }));
    if (regressionRunner) {
      regressionView = createRegressionView({
        vscode,
        runner: regressionRunner,
      });
    }
  }
  function logTiming(label: string): void {
    if (!timingEnabled) return;
    output.appendLine(
      `[Aro Management timing] ${label} (+${(performance.now() - activationStartedAt).toFixed(1)} ms since activation start)`,
    );
  }
  function startTiming(phase: string): number {
    const startedAt = performance.now();
    logTiming(`${phase} started`);
    return startedAt;
  }
  function endTiming(phase: string, startedAt: number): void {
    if (!timingEnabled) return;
    const now = performance.now();
    output.appendLine(
      `[Aro Management timing] ${phase} completed in ${(now - startedAt).toFixed(1)} ms (+${(now - activationStartedAt).toFixed(1)} ms since activation start)`,
    );
  }
  let modelSettingsOpenSequence = 0;
  function logModelSettingsTiming(
    openId: number,
    label: string,
    openStartedAt: number,
  ): void {
    if (!timingEnabled) return;
    try {
      output.appendLine(
        `[Aro Management timing] Model Settings open #${openId}: ${label} (+${(performance.now() - openStartedAt).toFixed(1)} ms since handler entry)`,
      );
    } catch {
      // Timing output must not affect Model Settings behavior.
    }
  }
  function startModelSettingsTiming(
    openId: number,
    phase: string,
    openStartedAt: number,
  ): { phase: string; startedAt: number; openId: number; openStartedAt: number } | null {
    if (!timingEnabled) return null;
    return { phase, startedAt: performance.now(), openId, openStartedAt };
  }
  function endModelSettingsTiming(
    timer: {
      phase: string;
      startedAt: number;
      openId: number;
      openStartedAt: number;
    } | null,
  ): void {
    if (!timer) return;
    try {
      const duration = (performance.now() - timer.startedAt).toFixed(1);
      const elapsed = (performance.now() - timer.openStartedAt).toFixed(1);
      output.appendLine(
        `[Aro Management timing] Model Settings open #${timer.openId}: ${timer.phase} completed in ${duration} ms (+${elapsed} ms since handler entry)`,
      );
    } catch {
      // Timing output must not affect Model Settings behavior.
    }
  }
  logTiming("Activation start");
  const treeChanges = new vscode.EventEmitter<void>();
  let controlCenterState: AroPanelState | null = null;
  let modelSettingsState: AroPanelState | null = null;
  let agentCatalogState: AroPanelState | null = null;
  let evolutionState:
    | (AroPanelState & { uiState: EvolutionUiState })
    | null = null;
  let routingHealthState: AroPanelState | null = null;
  let routingInsightsState: AroPanelState | null = null;
  let judgeMetricsState: AroPanelState | null = null;
  modelInventorySettlementChanges.event(({ state }) => {
    if (state !== "SUCCEEDED" && state !== "REJECTED") return;
    modelSettingsState?.settleInventory?.();
    routingInsightsState?.settleInventory?.();
    routingHealthState?.settleInventory?.();
  });
  const managementExtension = vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID);
  let missingAgentRequestQueue = Promise.resolve();
  const enqueueMissingAgentRequestTransaction = <T>(
    transaction: () => T | Promise<T>,
  ): Promise<T> => {
    const result = missingAgentRequestQueue.then(transaction, transaction);
    missingAgentRequestQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  async function mutateMissingAgentRecords(
    update: (
      records: unknown[],
    ) => unknown[] | Promise<unknown[]>,
    {
    warnReadOnly = false,
    repairSnapshot,
    }: {
      warnReadOnly?: boolean;
      repairSnapshot?: unknown;
    } = {},
  ) {
    return enqueueMissingAgentRequestTransaction(async () => {
      const rawStore = context.workspaceState.get(
        MISSING_AGENT_REQUESTS_KEY,
        undefined,
      );
      const requestStore = normalizeMissingAgentRequestStore(rawStore);
      if (repairSnapshot !== undefined
        && !isDeepStrictEqual(rawStore, repairSnapshot)) {
        return {
          applied: false,
          stale: true,
          repairStatus: "stale",
          dataDiscarded: false,
          readOnly: requestStore.readOnly,
          validation: requestStore.validation,
          requiredSchemaVersion: requestStore.requiredSchemaVersion,
          actualSchemaVersion: requestStore.actualSchemaVersion,
          reason: requestStore.reason,
          action: requestStore.action,
        };
      }
      if (requestStore.readOnly) {
        if (repairSnapshot !== undefined
          && requestStore.validation === "malformed") {
          const quarantinedStore = context.workspaceState.get(
            MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
            undefined,
          );
          let backupAction;
          let backupKey = MISSING_AGENT_REQUESTS_QUARANTINE_KEY;
          if (quarantinedStore === undefined) {
            backupAction = "created";
          } else if (isDeepStrictEqual(quarantinedStore, rawStore)) {
            backupAction = "reused";
          } else {
            backupAction = "additional";
            let collisionCounter = 0;
            const backupTimestamp = Date.now();
            do {
              backupKey = `${MISSING_AGENT_REQUESTS_QUARANTINE_KEY}.${backupTimestamp}.${collisionCounter}.${crypto.randomUUID()}`;
              collisionCounter += 1;
            } while (context.workspaceState.get(backupKey, undefined) !== undefined);
          }
          if (backupAction !== "reused") {
            try {
              await context.workspaceState.update(backupKey, rawStore);
            } catch {
              return {
                applied: false,
                repairStatus: "failed",
                backupAction,
                backupKey,
                dataDiscarded: false,
                reason: "The malformed request store could not be backed up.",
              };
            }
          }
          const latestRawStore = context.workspaceState.get(
            MISSING_AGENT_REQUESTS_KEY,
            undefined,
          );
          if (!isDeepStrictEqual(latestRawStore, rawStore)) {
            return {
              applied: false,
              stale: true,
              repairStatus: "stale",
              backupAction,
              backupKey,
              dataDiscarded: false,
              readOnly: normalizeMissingAgentRequestStore(latestRawStore).readOnly,
              validation: requestStore.validation,
              reason: requestStore.reason,
              action: requestStore.action,
            };
          }
          try {
            await context.workspaceState.update(MISSING_AGENT_REQUESTS_KEY, {
              schemaVersion: MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
              records: [],
            });
          } catch {
            return {
              applied: false,
              repairStatus: "failed",
              backupAction,
              backupKey,
              dataDiscarded: false,
              reason: "The live request store could not be reset.",
            };
          }
          treeChanges.fire();
          routingInsightsState?.refresh?.();
          evolutionState?.refresh?.();
          return {
            applied: true,
            repaired: true,
            repairStatus: "repaired",
            backupAction,
            backupKey,
            dataDiscarded: false,
            readOnly: false,
            records: [],
          };
        }
        if (warnReadOnly) {
          void vscode.window.showWarningMessage(
            `${requestStore.reason} ${requestStore.action}`,
          );
        }
        return {
          applied: false,
          readOnly: true,
          records: requestStore.records,
          validation: requestStore.validation,
          requiredSchemaVersion: requestStore.requiredSchemaVersion,
          actualSchemaVersion: requestStore.actualSchemaVersion,
          reason: requestStore.reason,
          action: requestStore.action,
        };
      }
      const mutationRecords: MissingAgentMutationRecord[] = [];
      for (const entry of Array.isArray(requestStore.records)
        ? requestStore.records
        : []) {
        if (!isRecord(entry)
          || typeof entry.id !== "string"
          || typeof entry.dedupKey !== "string"
          || typeof entry.status !== "string"
          || typeof entry.requestedTask !== "string"
          || typeof entry.suggestedRole !== "string"
          || typeof entry.targetRepository !== "string") continue;
        mutationRecords.push({
          ...entry,
          id: entry.id,
          dedupKey: entry.dedupKey,
          status: entry.status,
          requestedTask: entry.requestedTask,
          suggestedRole: entry.suggestedRole,
          targetRepository: entry.targetRepository,
        });
      }
      const next = await update(mutationRecords);
      if (!Array.isArray(next)) {
        return { applied: false, readOnly: false, records: requestStore.records };
      }
      const serialized = serializeMissingAgentRequestStore(rawStore, next);
      if (!serialized) {
        return { applied: false, readOnly: true, records: requestStore.records };
      }
      await context.workspaceState.update(MISSING_AGENT_REQUESTS_KEY, serialized);
      treeChanges.fire();
      routingInsightsState?.refresh?.();
      evolutionState?.refresh?.();
      return { applied: true, readOnly: false, records: next };
    });
  }

  let proposalStoreQueue = Promise.resolve();
  function mutateProposalRecords(update: (
    records: readonly ProposalRecord[],
  ) => ProposalMutationOutcome) {
    const transaction = proposalStoreQueue.then(async () => {
      const store = normalizeProposalStore(
        context.workspaceState.get(PROPOSAL_STORE_KEY, undefined),
      );
      if (store.readOnly) {
        return { ok: false, error: `${store.reason} ${store.action}` };
      }
      const outcome = update(store.records);
      if (!outcome.ok) return outcome;
      if (!outcome.records) return outcome;
      await context.workspaceState.update(
        PROPOSAL_STORE_KEY,
        serializeProposalStore(outcome.records),
      );
      return outcome;
    });
    proposalStoreQueue = transaction.then(() => undefined, () => undefined);
    return transaction;
  }

  const agentDiscoveryStartedAt = startTiming("Agent discovery");
  let discoveredAgents: DiscoveredAgent[] = [];
  try {
    discoveredAgents = applyAgentCatalog(discoverHostAgents());
  } catch {
    discoveredAgents = getExtensionChatAgentContributions(
      managementExtension?.packageJSON,
    )
      .flatMap((agent) => {
        if (!isRecord(agent) || typeof agent.path !== "string") return [];
        const id = getAgentId(agent.path);
        return typeof id === "string" && id
          ? [{ id, name: id }]
          : [];
      });
  }
  endTiming("Agent discovery", agentDiscoveryStartedAt);

  function refreshDiagnostics(showOutput = true) {
    const text = collectDiagnostics(vscode);
    output.clear();
    output.append(text);
    if (showOutput) {
      output.show(true);
    }
    return text;
  }

  function getAgentProviderGroupName(agent: DiscoveredAgent): string | undefined {
    return groupAgentsByProvider([agent])[0]?.name;
  }

  // Legacy state is only read; the converted copy is persisted once.
  function getStoredGlobalPolicy(): JsonRecord | undefined {
    const stored = context.globalState.get(MODEL_POLICY_KEY);
    if (stored !== undefined) {
      if (!isRecord(stored)) return undefined;
      if ([PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(
        typeof stored.schemaVersion === "number" ? stored.schemaVersion : -1,
      )) {
        const migrated = migratePreviousPolicy(stored);
        return isRecord(migrated) ? migrated : undefined;
      }
      return stored;
    }
    const previous = context.globalState.get(PREVIOUS_MODEL_POLICY_KEY);
    if (previous !== undefined) {
      const migrated = migratePreviousPolicy(previous);
      return isRecord(migrated) ? migrated : undefined;
    }
    const legacy = context.globalState.get(LEGACY_MODEL_POLICY_KEY);
    if (legacy === undefined) return undefined;
    const migrated = migrateLegacyPolicy(legacy);
    return isRecord(migrated) ? migrated : undefined;
  }

  // A newer or unknown global schema is read for routing but never rewritten.
  function assertGlobalPolicyWritable() {
    const stored = getStoredGlobalPolicy();
    if (stored?.schemaVersion !== undefined
      && stored.schemaVersion !== POLICY_SCHEMA_VERSION) {
      throw new Error(
        `Global model policy uses unsupported schema version ${stored.schemaVersion} and is read-only.`,
      );
    }
  }

  function readQualityEvidence() {
    return normalizeEvidenceStore(context.globalState.get(QUALITY_EVIDENCE_KEY));
  }

  let qualityEvidenceQueue = Promise.resolve();
  // Serialized read-modify-write; the mutation returns { store } or { error }.
  function updateQualityEvidence(
    mutation: (store: QualityEvidenceStore) => QualityEvidenceMutationResult,
  ): Promise<QualityEvidenceMutationResult> {
    const job = qualityEvidenceQueue.then(async () => {
      const current = readQualityEvidence();
      if (!current.writable) return { error: "evidence-read-only" };
      const result = mutation(current);
      if (result?.store) {
        await context.globalState.update(
          QUALITY_EVIDENCE_KEY,
          serializeEvidenceStore(result.store),
        );
      }
      return result ?? {};
    });
    qualityEvidenceQueue = job.then(() => undefined, () => undefined);
    return job;
  }

  function getStoredCapabilities() {
    const stored = context.globalState.get(MODEL_CAPABILITIES_KEY);
    return stored !== undefined
      ? stored
      : migrateLegacyCapabilities(
        context.globalState.get(LEGACY_MODEL_CAPABILITIES_KEY, []),
      );
  }

  async function migrateStoredModelState() {
    const storedPolicy = context.globalState.get(MODEL_POLICY_KEY);
    const migratedPolicy = getStoredGlobalPolicy();
    if (migratedPolicy !== undefined
      && (storedPolicy === undefined
        || JSON.stringify(storedPolicy) !== JSON.stringify(migratedPolicy))) {
      await context.globalState.update(MODEL_POLICY_KEY, migratedPolicy);
    }
    if (context.globalState.get(MODEL_CAPABILITIES_KEY) === undefined
      && context.globalState.get(LEGACY_MODEL_CAPABILITIES_KEY) !== undefined) {
      await context.globalState.update(MODEL_CAPABILITIES_KEY, getStoredCapabilities());
    }
    const storedQualityEvidence = context.globalState.get(QUALITY_EVIDENCE_KEY);
    if (isRecord(storedQualityEvidence)
      && storedQualityEvidence.schemaVersion === 1) {
      await context.globalState.update(
        QUALITY_EVIDENCE_KEY,
        serializeEvidenceStore(normalizeEvidenceStore(storedQualityEvidence)),
      );
    }
  }

  function getRoutingEnabledSetting() {
    const value = vscode.workspace.getConfiguration("aro-mgmt")
      .get("routing.enabled", true);
    return typeof value === "boolean" ? value : true;
  }

  function getRoutingDefaultScopeSetting() {
    const value = vscode.workspace.getConfiguration("aro-mgmt")
      .get("routing.defaultScope", "global");
    return normalizeDefaultRoutingScope(value);
  }

  context.subscriptions.push(
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (!event.affectsConfiguration("aro-mgmt.routing.enabled")
        && !event.affectsConfiguration("aro-mgmt.routing.defaultScope")) {
        return;
      }
      modelSettingsState?.refreshConfiguration?.();
      controlCenterState?.refresh?.();
      treeChanges.fire();
    }),
  );

  function getModelPolicy() {
    const globalPolicy = getStoredGlobalPolicy();
    if (globalPolicy?.enabled !== undefined && typeof globalPolicy.enabled !== "boolean") {
      throw new Error("Global Routing Matrix enabled must be a boolean.");
    }
    const workspaceFile = readWorkspaceModelPolicyFile();
    if (workspaceFile.error
      && (workspaceFile.filePath
        || (Array.isArray(vscode.workspace?.workspaceFolders)
          && vscode.workspace.workspaceFolders.length > 0))) {
      throw new Error(workspaceFile.error);
    }
    return getModelPolicyFromWorkspaceDocument(workspaceFile.document);
  }

  async function toggleRoutingEnabled(selection: OpenPanelOptions = {}): Promise<void> {
    try {
      const workspaceFile = readWorkspaceModelPolicyFile();
      if (workspaceFile.error
        && (workspaceFile.filePath
          || (Array.isArray(vscode.workspace?.workspaceFolders)
            && vscode.workspace.workspaceFolders.length > 0))) {
        throw new Error(workspaceFile.error);
      }
      const policy = getModelPolicyFromWorkspaceDocument(workspaceFile.document);
      const nextEnabled = !isModelPolicyEnabled(policy);
      const requestedScope = typeof selection.targetType === "string"
        && ["global", "workspace"].includes(selection.targetType)
        ? selection.targetType
        : getRoutingDefaultScopeSetting();
      const writeWorkspace = requestedScope === "workspace" && workspaceFile.filePath;

      if (writeWorkspace) {
        if (!workspaceFile.filePath) {
          throw new Error("The current workspace does not have a writable settings-file location.");
        }
        const rawDocument = workspaceFile.rawDocument
          ?? (isRecord(workspaceFile.document) ? workspaceFile.document : {});
        const document = {
          ...rawDocument,
          ...normalizeWorkspaceModelPolicy({
            version: POLICY_SCHEMA_VERSION,
            mode: rawDocument.mode,
            disabledModels: Array.isArray(rawDocument.disabledModels)
              ? rawDocument.disabledModels
              : null,
            candidateOrder: normalizeCandidateOrders(rawDocument.candidateOrder),
          }),
          enabled: nextEnabled,
        };
        fs.mkdirSync(path.dirname(workspaceFile.filePath), { recursive: true });
        fs.writeFileSync(
          workspaceFile.filePath,
          `${JSON.stringify(document, null, 2)}\n`,
          "utf8",
        );
      } else {
        assertGlobalPolicyWritable();
        const rawStored = getStoredGlobalPolicy();
        const normalized = normalizeModelPolicy({
          ...rawStored,
          disabledModels: normalizeModelPolicy(rawStored).disabledModels,
          enabled: nextEnabled,
          candidateOrder: normalizeCandidateOrders(
            normalizeModelPolicy(rawStored).candidateOrder,
          ),
        });
        await context.globalState.update(MODEL_POLICY_KEY, {
          ...rawStored,
          ...normalized,
          schemaVersion: POLICY_SCHEMA_VERSION,
        });
      }

      treeChanges.fire();
      void vscode.window.showInformationMessage(
        `Routing Matrix ${nextEnabled ? "enabled" : "disabled"}.`,
      );
    } catch (error) {
      const caught = normalizeError(error);
      void vscode.window.showErrorMessage(
        `Could not toggle Routing Matrix: ${caught.message}`,
      );
    }
  }

  function getModelCapabilities() {
    return normalizeModelCapabilities(getStoredCapabilities());
  }

  function getDomainScoreRecords() {
    return [...readDomainScoreState(context.globalState.get(EVALUATION_STATE_KEY)).records];
  }

  function getDomainSuitability() {
    return readDomainSuitability(context.globalState.get(MODEL_DOMAIN_SUITABILITY_KEY));
  }

  function getModelPolicyFromWorkspaceDocument(
    workspaceDocument: WorkspaceModelPolicyDocument,
  ) {
    const globalPolicy = normalizeModelPolicy(getStoredGlobalPolicy());
    if (globalPolicy.enabled === undefined) {
      globalPolicy.enabled = getRoutingEnabledSetting();
    }
    const workspaceKey = getWorkspaceKey();
    const globalModes = normalizeModelPolicyModes(
      context.globalState.get(MODEL_POLICY_MODE_KEY),
    );
    return {
      ...(globalPolicy.enabled !== undefined ? { enabled: globalPolicy.enabled } : {}),
      mode: globalModes.system ?? "auto",
      modes: globalModes,
      disabledModels: globalPolicy.disabledModels,
      candidateOrder: globalPolicy.candidateOrder,
      workspacePolicy: workspaceDocument && workspaceKey
        ? normalizeWorkspaceModelPolicy(workspaceDocument)
        : null,
    };
  }

  function getWorkspaceModelPolicyFilePath() {
    const folders = Array.isArray(vscode.workspace?.workspaceFolders)
      ? vscode.workspace.workspaceFolders
      : [];
    if (folders.length === 1) {
      const workspaceUri = folders[0]?.uri;
      const root = workspaceUri?.fsPath;
      if (!root || (workspaceUri.scheme
        && !["file", "vscode-remote"].includes(workspaceUri.scheme))) {
        return {
          filePath: null,
          error: "The current workspace folder is not backed by a supported filesystem.",
        };
      }
      return { filePath: path.join(root, ".vscode", "aro-model-policy.json") };
    }
    if (folders.length > 1) {
      const workspaceFile = vscode.workspace.workspaceFile;
      if (!workspaceFile?.fsPath || workspaceFile.scheme === "untitled"
        || (workspaceFile.scheme
          && !["file", "vscode-remote"].includes(workspaceFile.scheme))) {
        return {
          filePath: null,
          error: "Save the multi-root workspace file before using workspace model settings.",
        };
      }
      return {
        filePath: path.join(
          path.dirname(workspaceFile.fsPath),
          ".vscode",
          "aro-model-policy.json",
        ),
      };
    }
    return {
      filePath: null,
      error: "Open a workspace folder before using Workspace model settings.",
    };
  }

  function workspaceModelPolicyError(value: unknown): string | null {
    const isObject = (item: unknown): item is JsonRecord =>
      Boolean(item) && typeof item === "object" && !Array.isArray(item);
    if (!isObject(value)
      || typeof value.version !== "number"
      || ![1, PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(value.version)) {
      return `must use JSON schema version ${POLICY_SCHEMA_VERSION}.`;
    }
    if (value.enabled !== undefined && typeof value.enabled !== "boolean") {
      return "enabled must be a boolean.";
    }
    if (value.mode !== undefined && !normalizeModelPolicyMode(value.mode)) {
      return "mode must be auto.";
    }
    const validCandidate = (candidate: unknown) =>
      isObject(candidate) && normalizeModelCandidate(candidate);
    if (value.disabledModels !== undefined && value.disabledModels !== null
      && (!Array.isArray(value.disabledModels) || !value.disabledModels.every(validCandidate))) {
      return "disabledModels must be null or an array of model identities.";
    }
    if (value.candidateOrder !== undefined) {
      if (!isObject(value.candidateOrder)) {
        return "candidateOrder must be an object keyed by canonical domain.";
      }
      for (const [domain, candidates] of Object.entries(value.candidateOrder)) {
        if (!MODEL_POLICY_DOMAINS.includes(domain)) {
          return `candidateOrder.${domain} must use a canonical routing domain.`;
        }
        if (!Array.isArray(candidates) || candidates.length > 1000
          || !candidates.every((candidate) =>
            validCandidate(candidate)
            && candidate.vendor === candidate.vendor.trim()
            && candidate.id === candidate.id.trim()
            && Object.keys(candidate).every((key) => ["vendor", "id"].includes(key)))) {
          return `candidateOrder.${domain} must contain at most 1000 exact vendor/id pairs.`;
        }
        const identities = candidates.map((candidate) =>
          `${candidate.vendor}\u0000${candidate.id}`);
        if (new Set(identities).size !== identities.length) {
          return `candidateOrder.${domain} must not contain duplicate vendor/id pairs.`;
        }
      }
    }
    return null;
  }

  function readWorkspaceModelPolicyFile(): WorkspaceModelPolicyFile {
    const location = getWorkspaceModelPolicyFilePath();
    const empty = normalizeWorkspaceModelPolicy({});
    if (!location.filePath) {
      return { filePath: null, document: empty, error: location.error ?? null };
    }
    const filePath = location.filePath;

    function readExistingFile(): WorkspaceModelPolicyFile {
      let content;
      try {
        content = fs.readFileSync(filePath, "utf8");
      } catch (error) {
        const caught = normalizeError(error);
        if (isRecord(error) && error.code === "ENOENT") {
          return { filePath, document: empty, error: null, missing: true };
        }
        return {
          filePath,
          document: empty,
          error: `Could not read workspace model settings at ${filePath}: ${caught.message}`,
        };
      }
      let value;
      try {
        value = JSON.parse(content);
      } catch (error) {
        const caught = normalizeError(error);
        return {
          filePath,
          document: empty,
          error: `Could not parse workspace model settings at ${filePath}: ${caught.message}`,
        };
      }
      const validationError = workspaceModelPolicyError(value);
      if (validationError) {
        return {
          filePath,
          document: empty,
          error: `Workspace model settings at ${filePath}: ${validationError}`,
        };
      }
      const current = migrateLegacyWorkspacePolicy(
        value,
      );
      return {
        filePath,
        document: normalizeWorkspaceModelPolicy(current),
        rawDocument: isRecord(current) ? current : {},
        error: null,
      };
    }

    const current = readExistingFile();
    return current.missing
      ? { filePath, document: empty, error: null }
      : current;
  }

  function getModelPolicyModes() {
    const globalModes = normalizeModelPolicyModes(
      context.globalState.get(MODEL_POLICY_MODE_KEY),
    );
    return {
      system: globalModes.system,
    };
  }

  function getAgentCatalog(): AgentCatalog {
    const catalog = context.globalState.get(AGENT_CATALOG_KEY, {});
    if (!isRecord(catalog)) return {};
    const result: AgentCatalog = {};
    for (const [id, entry] of Object.entries(catalog)) {
      if (!isRecord(entry)) continue;
      const classification = normalizeAgentClassificationRecord(entry.classification);
      result[id] = {
        ...entry,
        ...(typeof entry.description === "string" ? { description: entry.description } : {}),
        ...(typeof entry.source === "string" ? { source: entry.source } : {}),
        ...(typeof entry.modelPolicyDomain === "string"
          ? { modelPolicyDomain: entry.modelPolicyDomain }
          : {}),
        ...(classification ? { classification } : {}),
      };
    }
    return result;
  }

  function currentAgentClassifierFingerprint(modelId = context.globalState.get(
    AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
    "",
  ), prompt = context.globalState.get(
    AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
    DEFAULT_AGENT_CLASSIFICATION_PROMPT,
  )) {
    return stableJsonFingerprint({
      version: AGENT_CLASSIFICATION_CLASSIFIER_VERSION,
      modelId: typeof modelId === "string" ? modelId : "",
      prompt: typeof prompt === "string" && prompt.trim()
        ? prompt.trim()
        : DEFAULT_AGENT_CLASSIFICATION_PROMPT,
    });
  }

  function agentSourceFingerprint(agent: DiscoveredAgent): string {
    return stableJsonFingerprint({
      id: agent?.id ?? "",
      name: agent?.name ?? "",
      source: agent?.source ?? "",
      tools: readAgentSourceTools(agent?.source),
    });
  }

  function parseAutomaticAgentClassification(text: string) {
    if (typeof text !== "string" || text.length > AGENT_CLASSIFICATION_MAX_RESPONSE_LENGTH) {
      return { valid: false, reason: "classifier-response-invalid" };
    }
    let result;
    try {
      result = JSON.parse(text);
    } catch {
      return { valid: false, reason: "classifier-response-malformed" };
    }
    const allowed = new Set(["domain", "confidence", "margin", "evidence", "reason"]);
    if (!result || typeof result !== "object" || Array.isArray(result)
      || Object.keys(result).length !== allowed.size
      || Object.keys(result).some((key) => !allowed.has(key))
      || !MODEL_POLICY_DOMAINS.includes(result.domain)
      || typeof result.confidence !== "number" || !Number.isFinite(result.confidence)
      || result.confidence < 0 || result.confidence > 1
      || typeof result.margin !== "number" || !Number.isFinite(result.margin)
      || result.margin < 0 || result.margin > 1
      || typeof result.evidence !== "string" || result.evidence.length > 2000
      || typeof result.reason !== "string" || result.reason.length > 2000) {
      return { valid: false, reason: "classifier-response-malformed" };
    }
    const accepted = result.confidence >= AGENT_CLASSIFICATION_MIN_CONFIDENCE
      && result.margin >= AGENT_CLASSIFICATION_MIN_MARGIN;
    return {
      valid: true,
      accepted,
      result,
      reason: accepted
        ? "automatic-threshold-met"
        : result.confidence < AGENT_CLASSIFICATION_MIN_CONFIDENCE
          ? "confidence-below-threshold"
          : "margin-below-threshold",
    };
  }

  function getRoutingMatrixDomainNames(
    agents: readonly DiscoveredAgent[] = [],
    policy: unknown = null,
  ) {
    return [...new Set([
      ...agents.map((agent) => agent.modelPolicyDomain),
      ...getModelCapabilities().map((capability) => capability.domain),
    ].filter((domain): domain is string =>
      typeof domain === "string" && MODEL_POLICY_DOMAINS.includes(domain)))];
  }

  async function classifyAgentsWithLanguageModel(
    agentTargets: readonly DiscoveredAgent[],
    modelId: string,
    customPrompt = "",
  ) {
    if (!Array.isArray(agentTargets) || agentTargets.length === 0) {
      throw new Error("No agents selected for classification.");
    }
    const { models } = await refreshModelInventorySnapshot();
    let model: vscode.LanguageModelChat | null = null;
    for (const item of models) {
      if (isHostChatModel(item)) {
        if (item.id === modelId) {
          model = item;
          break;
        }
        if (!model) model = item;
      }
    }
    if (!model) {
      throw new Error("No language model is available.");
    }

    const inventory = agentTargets.map((agent) => ({
      id: agent.id,
      name: agent.name,
      domain: agent.domain,
      modelPolicyDomain: agent.modelPolicyDomain,
      description: readAgentSourceDescription(agent.source),
      provenance: agent.provenance,
    }));
    const catalog = getAgentCatalog();
    const defaultInstructions = [
      "Classify these VS Code agents into concise human-readable domains.",
      "Do not assign, infer, or alter modelPolicyDomain. Canonical model policy comes only from an exact discovered frontmatter seed or an explicit persisted catalog assignment.",
      "Return a JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Display domain","description":"Short evidence summary","source":"Aro"}]}',
      "Do not include markdown, comments, or agents not in the inventory.",
      "Preserve the agent id exactly.",
    ].join("\n");
    const prompt = [
      typeof customPrompt === "string" && customPrompt.trim()
        ? customPrompt.trim()
        : defaultInstructions,
      "Output requirements: return only a valid JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Display domain","description":"Short evidence summary","source":"Aro"}]}',
      "Never return modelPolicyDomain; the caller resolves it from deterministic evidence.",
      "Preserve each agent id exactly and do not include agents outside the inventory.",
      JSON.stringify({
        inventory,
        existingCatalog: catalog,
        modelPolicyDomains: MODEL_POLICY_DOMAINS,
      }, null, 2),
    ].join("\n\n");

    const cancellation = new vscode.CancellationTokenSource();
    let text = "";
    try {
      const response = await model.sendRequest(
        [vscode.LanguageModelChatMessage.User(prompt)],
        {},
        cancellation.token,
      );
      for await (const chunk of response.text) {
        text += languageModelResponseChunkText(chunk);
      }
    } finally {
      cancellation.dispose();
    }
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart < 0 || jsonEnd < jsonStart) {
      throw new Error("Classifier returned no JSON result.");
    }
    const parsed: unknown = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    if (!isRecord(parsed) || !Array.isArray(parsed.entries)) {
      throw new Error("Classifier returned an invalid response.");
    }
    const allowedIds = new Set(inventory.map((agent) => agent.id));
    if (parsed.entries.length !== inventory.length) {
      throw new Error("Classifier must return exactly one entry for every selected agent.");
    }
    const seenIds = new Set();
    return parsed.entries.map((entry: unknown) => {
      if (!isRecord(entry) || typeof entry.id !== "string" || !allowedIds.has(entry.id)
        || seenIds.has(entry.id)
        || typeof entry.domain !== "string" || !entry.domain.trim()) {
        throw new Error("Classifier returned an invalid or unexpected agent entry.");
      }
      seenIds.add(entry.id);
      const declaredModelPolicyDomain =
        inventory.find((agent) => agent.id === entry.id)?.modelPolicyDomain;
      const modelPolicyDomain = typeof declaredModelPolicyDomain === "string"
        ? resolveModelPolicyDomain(declaredModelPolicyDomain)
        : null;
      return {
        id: entry.id,
        domain: entry.domain.trim(),
        ...(modelPolicyDomain ? { modelPolicyDomain } : {}),
        description: typeof entry.description === "string" ? entry.description : "",
        source: "Aro",
      };
    });
  }

  function readAgentSourceDescription(source: unknown): string {
    if (typeof source !== "string") return "";
    const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
    return frontmatter
      .match(/^description:\s*(.*)$/m)?.[1]
      ?.replace(/^["']|["']$/g, "")
      .trim() ?? "";
  }

  function readAgentSourceModelPolicyDomain(source: unknown): string | null {
    if (typeof source !== "string") return null;
    const frontmatter = source.match(
      /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/,
    )?.[1] ?? "";
    const declared = frontmatter
      .match(/^modelPolicyDomain:\s*(\S+)\s*$/m)?.[1];
    return resolveModelPolicyDomain(declared);
  }

  function hasAgentSourceModelPolicyDomain(source: unknown): boolean {
    if (typeof source !== "string") return false;
    const frontmatter = source.match(
      /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/,
    )?.[1] ?? "";
    return /^modelPolicyDomain:\s*.*$/m.test(frontmatter);
  }

  async function openAgentDefinition(agent: DiscoveredAgent): Promise<void> {
    if (!agent || typeof agent.filePath !== "string" || !agent.filePath.trim()) {
      throw new Error("This agent does not expose a definition file.");
    }
    const document = await vscode.workspace.openTextDocument(
      vscode.Uri.file(agent.filePath),
    );
    await vscode.window.showTextDocument(document, { preview: true });
  }

  function readAgentSourceTools(source: unknown): string[] | null {
    if (typeof source !== "string") return null;
    const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
    const declaration = frontmatter.match(/^tools:\s*\[(.*?)\]\s*$/m)?.[1];
    if (declaration === undefined) return null;
    return [...declaration.matchAll(/["']?([^"',\s]+)["']?/g)]
      .map((match) => match[1])
      .filter((tool): tool is string => typeof tool === "string" && Boolean(tool));
  }

  function createLanguageModelToolResult(value: unknown): vscode.LanguageModelToolResult {
    if (value
      && typeof value === "object"
      && "domain" in value
      && "configured" in value
      && "eligible" in value
      && "candidates" in value) {
      value = createChatFacingModelPolicyResult(value);
    }
    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(JSON.stringify(value)),
    ]);
  }

  let invokeRegisteredModelPolicy:
    | ((request: { input: PolicyToolInput }) => Promise<vscode.LanguageModelToolResult>)
    | null = null;

  function registerRoutingTools() {
    const feedbackTool = vscode.lm.registerTool("aroRecordUserFeedback", {
      async invoke({ input }: vscode.LanguageModelToolInvocationOptions<UserFeedbackToolInput>) {
        const record = normalizeUserFeedbackRecord({
          ...input,
          id: crypto.randomUUID(),
          timestamp: new Date().toISOString(),
          ignoredAt: null,
        });
        if (!record) throw new Error("Invalid user-reported feedback.");
        if (typeof vscode.window?.showWarningMessage !== "function") {
          return createLanguageModelToolResult({ recorded: false });
        }
        let confirmation;
        try {
          confirmation = await vscode.window.showWarningMessage(
            `Save this optional user-reported feedback to this workspace? Category: ${record.category}. Model: ${record.modelId} (${record.modelAttribution}). Domain: ${record.domain} (${record.domainAttribution}). Difficulty: ${record.difficulty} (${record.difficultyAttribution}). Only these structured fields are saved; no prompt, response, or free-text note is stored.`,
            { modal: true },
            "Save feedback",
            "Cancel",
          );
        } catch {
          return createLanguageModelToolResult({ recorded: false });
        }
        if (confirmation !== "Save feedback") {
          return createLanguageModelToolResult({ recorded: false });
        }
        const current = normalizeUserFeedbackHistory(
          context.workspaceState.get(USER_FEEDBACK_KEY, []),
        );
        const next = [...current, record].slice(-100);
        await context.workspaceState.update(USER_FEEDBACK_KEY, next);
        routingInsightsState?.refresh?.();
        return createLanguageModelToolResult({ recorded: true, total: next.length });
      },
    });
    const lowQualitySignalTool = vscode.lm.registerTool("aroRecordLowQualitySignal", {
      async invoke({ input }: vscode.LanguageModelToolInvocationOptions<LowQualitySignalToolInput>) {
        const signal = typeof input?.signal === "string" ? input.signal : null;
        const result = await updateQualityEvidence(
          (store) => recordLatestLowQualitySignal(store, signal),
        );
        if (result.error) {
          return createLanguageModelToolResult({
            recorded: false,
            reason: result.error,
          });
        }
        routingInsightsState?.refresh?.();
        return createLanguageModelToolResult({
          recorded: true,
          signal,
          rating: 1,
        });
      },
    });
    const missingAgentRequestTool = vscode.lm.registerTool("aroRecordMissingAgentRequest", {
      async invoke({ input }: vscode.LanguageModelToolInvocationOptions<MissingAgentToolInput>) {
        const inputFields = input && typeof input === "object" && !Array.isArray(input)
          ? input
          : null;
        const now = new Date().toISOString();
        const record = normalizeMissingAgentRequest({
          event: inputFields?.event,
          requestedTask: inputFields?.requested_task,
          attemptedSpecialists: inputFields?.attempted_specialists,
          searchedSpecialists: inputFields?.searched_specialists,
          requiredTools: inputFields?.required_tools,
          scopeExclusions: inputFields?.scope_exclusions,
          acceptanceCriteria: inputFields?.acceptance_criteria,
          reason: inputFields?.reason,
          suggestedRole: inputFields?.suggested_role,
          evidence: inputFields?.evidence,
          dedupKey: inputFields?.dedup_key,
          targetRepository: inputFields?.target_repository,
          privacy: inputFields?.privacy,
          id: `nmr-${crypto.randomUUID()}`,
          status: "review",
          createdAt: now,
          updatedAt: now,
        });
        if (!record) {
          throw new Error(
            "Invalid NO_RIGHT_FIT request. Use the canonical snake_case schema: supply event=NO_RIGHT_FIT, non-empty sanitized requested_task and suggested_role, and target_repository=UtopikPrompt/aro-agents-for-copilot. attempted_specialists, searched_specialists, required_tools, and privacy.redactions must use the declared array shape; remove unsupported/legacy fields.",
          );
        }
        const mutationRecord = {
          ...record,
          id: record.id,
          dedupKey: record.dedupKey,
          status: record.status,
          requestedTask: record.requestedTask,
          suggestedRole: record.suggestedRole,
          targetRepository: record.targetRepository,
        };
        let duplicateId: string | null = null;
        let duplicateDedupKey: string | null = null;
        let duplicateStatus: string | null = null;
        const mutation = await mutateMissingAgentRecords(async (current: unknown[]) => {
          const deduplication = deduplicateMissingAgentRequests(current, record);
          if (deduplication.duplicate) {
            const duplicate = deduplication.record ?? deduplication.existing;
            if (isRecord(duplicate)
              && typeof duplicate.id === "string"
              && typeof duplicate.dedupKey === "string"
              && typeof duplicate.status === "string"
              && typeof duplicate.requestedTask === "string"
              && typeof duplicate.suggestedRole === "string"
              && typeof duplicate.targetRepository === "string") {
              duplicateId = duplicate.id;
              duplicateDedupKey = duplicate.dedupKey;
              duplicateStatus = duplicate.status;
            }
            return current;
          }
          return [...current, mutationRecord].slice(-200);
        });
        if (mutation.readOnly) {
          const repairAvailable = mutation.validation === "malformed";
          if (repairAvailable && typeof openEvolution === "function") {
            await openEvolution();
          }
          return createLanguageModelToolResult({
            recorded: false,
            outcome: "blocked",
            duplicate: false,
            readOnly: true,
            validation: mutation.validation,
            requiredSchemaVersion: mutation.requiredSchemaVersion,
            actualSchemaVersion: mutation.actualSchemaVersion === undefined
              ? "missing"
              : mutation.actualSchemaVersion,
            reason: mutation.reason,
            action: mutation.action,
            repairAvailable,
            panelOpened: repairAvailable,
            focusRequested: repairAvailable,
            message: repairAvailable
              ? `${mutation.reason} ${mutation.action} The pending request was not recorded; repair the store, then retry the request.`
              : `${mutation.reason} ${mutation.action}`,
          });
        }
        if (duplicateId && duplicateDedupKey && duplicateStatus) {
          if (typeof openEvolution === "function") {
            await openEvolution(duplicateId);
          }
          void vscode.window.showInformationMessage(
            `Duplicate missing-agent request. Evolution was opened and refreshed; focus was requested: ${duplicateId}.`,
          );
          return createLanguageModelToolResult({
            recorded: false,
            outcome: "duplicate",
            duplicate: true,
            id: duplicateId,
            dedupKey: duplicateDedupKey,
            state: duplicateStatus,
            targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
            issueCreated: false,
            panelOpened: true,
            focusRequested: true,
            message: "Duplicate NO_RIGHT_FIT request; Evolution was opened and refreshed; focus was requested.",
          });
        }
        if (typeof openEvolution === "function") {
          await openEvolution(record.id);
        }
        void vscode.window.showInformationMessage(
          `Missing-agent request recorded. Evolution was opened and refreshed; focus was requested: ${record.id}.`,
        );
        return createLanguageModelToolResult({
          recorded: true,
          outcome: "recorded",
          duplicate: false,
          id: record.id,
          dedupKey: record.dedupKey,
          state: record.status,
          targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
          issueCreated: false,
          panelOpened: true,
          focusRequested: true,
          message: "NO_RIGHT_FIT request recorded; Evolution was opened and refreshed; focus was requested.",
        });
      },
    });
    return vscode.Disposable ? vscode.Disposable.from(
      feedbackTool,
      lowQualitySignalTool,
      missingAgentRequestTool,
    ) : {
      dispose() {
        feedbackTool.dispose?.();
        lowQualitySignalTool.dispose?.();
        missingAgentRequestTool.dispose?.();
      },
    };
  }

  function applyAgentCatalog(agents: readonly DiscoveredAgent[]): DiscoveredAgent[] {
    const catalog = getAgentCatalog();
    const classifierFingerprint = currentAgentClassifierFingerprint();
    return agents.map((agent): DiscoveredAgent => {
      const entry = catalog[agent.id];
      const provider = agent.manageable === false
        ? (agent.provider
          || (agent.provenance === "Workspace agent" ? "Workspace" : "User"))
        : agent.provider || "Other";
      const sourceModelPolicyDomain = readAgentSourceModelPolicyDomain(agent.source);
      const sourceFingerprint = agentSourceFingerprint(agent);
      const classification = resolveAgentClassification({
        catalogEntry: entry ?? null,
        declaredDomain: sourceModelPolicyDomain,
        sourceFingerprint,
        classifierFingerprint,
      });
      const normalizedClassification =
        normalizeAgentClassificationRecord(classification);
      const agentClassification: AgentClassificationRecord | null =
        isRecord(normalizedClassification)
        && typeof normalizedClassification.status === "string"
          ? {
            ...normalizedClassification,
            status: normalizedClassification.status,
          }
          : null;
      const domain = agentClassification
        && isVerifiedAgentClassification(agentClassification)
        ? agentClassification.domain
        : null;
      const modelPolicyDomain = domain;
      return {
        ...agent,
        domain,
        ...(agentClassification ? { classification: agentClassification } : {
          classification: null,
        }),
        sourceFingerprint,
        classifierFingerprint,
        ...(modelPolicyDomain ? { modelPolicyDomain } : {
          modelPolicyDomain: null,
        }),
        provider,
      };
    });
  }

  let automaticAgentClassificationQueue = Promise.resolve();
  const automaticAgentClassificationJobs = new Map();

  async function setAgentClassification(
    agentId: string,
    domain: string | null,
    {
    source = "user",
    method = "human",
    }: { source?: string; method?: string } = {},
  ) {
    const agent = discoverHostAgents().find((candidate) => candidate.id === agentId);
    if (!agent) throw new Error("The agent is no longer discovered.");
    if (hasAgentSourceModelPolicyDomain(agent.source)) {
      throw new Error("This agent is read-only because modelPolicyDomain is declared in frontmatter.");
    }
    const canonical = resolveModelPolicyDomain(domain);
    if (domain !== null && !canonical) {
      throw new Error("The domain assignment must be canonical.");
    }
    return withAgentCatalogMutation(async () => {
      const catalog = { ...getAgentCatalog() };
      const existing = catalog[agentId] && typeof catalog[agentId] === "object"
        ? { ...catalog[agentId] }
        : {};
      if (source !== "user") {
        const existingClassification = normalizeAgentClassificationRecord(existing.classification);
        if (existingClassification?.domain) return existingClassification;
      }
      if (domain === null) {
        delete existing.classification;
        delete existing.modelPolicyDomain;
      } else {
        const classification = source === "automatic"
          ? normalizeAgentClassificationRecord({
            schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
            status: "auto-verified",
            method: "auto",
            domain: canonical,
            confidence: 1,
            margin: 1,
            evidence: "Canonical domain selected by Aro.",
            reason: "Domain selected by Aro for an agent with no existing assignment.",
            source: "automatic",
            sourceFingerprint: agentSourceFingerprint(agent),
            classifierFingerprint: currentAgentClassifierFingerprint(),
            updatedAt: new Date().toISOString(),
          })
          : normalizeAgentClassificationRecord({
            schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
            status: "human-verified",
            method,
            domain: canonical,
            source,
            sourceFingerprint: agentSourceFingerprint(agent),
            reason: "Domain assigned by user.",
            updatedAt: new Date().toISOString(),
          });
        if (!classification) {
          throw new Error("The agent domain classification could not be normalized.");
        }
        existing.classification = classification;
        if (typeof classification.domain === "string") {
          existing.modelPolicyDomain = classification.domain;
        }
      }
      catalog[agentId] = existing;
      await context.globalState.update(AGENT_CATALOG_KEY, catalog);
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      return existing.classification ?? null;
    });
  }

  async function notifyAutomaticAgentClassification(
    agent: DiscoveredAgent,
    classification: AgentClassificationRecord | null,
    shouldNotify = true,
  ) {
    if (!shouldNotify || !classification) return;
    if (classification.status === "ambiguous") {
      const inventoryUnavailable =
        classification.reason?.startsWith("classifier-inventory-error:");
      const actions = inventoryUnavailable
        ? ["Refresh inventory", "Assign domain"]
        : ["Assign domain"];
      const action = inventoryUnavailable
        ? await vscode.window.showErrorMessage(
          `${agent.name} was not automatically assigned a domain because the live Chat model inventory is unavailable. Refresh inventory to run classification again.`,
          ...actions,
        )
        : await vscode.window.showWarningMessage(
          `${agent.name} could not be automatically assigned a domain safely: ${classification.reason}. You can explicitly assign this agent to a domain.`,
          ...actions,
        );
      if (action === "Refresh inventory") {
        await openModelSettings({ section: "matrix", refreshInventory: true });
      } else if (action === "Assign domain") {
        await openAgentCatalog({ filter: agent.id, focus: agent.id });
      }
      return;
    }
    if (!isVerifiedAgentClassification(classification)) return;
    const action = await vscode.window.showInformationMessage(
      `${agent.name} was automatically assigned to the ${classification.domain} domain (${typeof classification.confidence === "number" ? Math.round(classification.confidence * 100) : 0}%).`,
      "Assign domain",
    );
    if (action === "Assign domain") {
      await openAgentCatalog({ filter: agent.id, focus: agent.id });
    }
  }

  async function commitAutomaticAgentClassification(
    agent: DiscoveredAgent,
    classification: AgentClassificationRecord,
    expected: {
      sourceFingerprint: string;
      classifierFingerprint: string;
      catalogRevision: string;
    },
  ) {
    return withAgentCatalogMutation(async () => {
      const latestAgent = discoverHostAgents()
        .find((candidate) => candidate.id === agent.id);
      if (!latestAgent) return null;
      const latestCatalogEntry = getAgentCatalog()[agent.id] ?? null;
      const latestClassification =
        normalizeAgentClassificationRecord(latestCatalogEntry?.classification);
      if (latestClassification?.status === "human-verified"
        || latestClassification?.status === "declared-verified") {
        return null;
      }
      if (readAgentSourceModelPolicyDomain(latestAgent.source)) return null;
      if (agentSourceFingerprint(latestAgent) !== expected.sourceFingerprint) {
        return null;
      }
      if (currentAgentClassifierFingerprint()
        !== expected.classifierFingerprint) {
        return null;
      }
      if (stableJsonFingerprint(latestCatalogEntry)
        !== expected.catalogRevision) {
        return null;
      }
      const failureClassification = classification.status === "ambiguous";
      const notificationFingerprint = failureClassification
        ? `${classification.sourceFingerprint}:${classification.classifierFingerprint}`
        : null;
      const persisted = normalizeAgentClassificationRecord({
        ...classification,
        ...(notificationFingerprint ? { notificationFingerprint } : {}),
      });
      if (!persisted) return null;
      const catalog = { ...getAgentCatalog() };
      const existing = latestCatalogEntry
        && typeof latestCatalogEntry === "object"
        ? latestCatalogEntry
        : {};
      catalog[agent.id] = {
        ...existing,
        ...(persisted.domain ? { modelPolicyDomain: persisted.domain } : {}),
        classification: persisted,
      };
      const catalogEntry = catalog[agent.id];
      if (!persisted.domain && catalogEntry) {
        delete catalogEntry.modelPolicyDomain;
      }
      await context.globalState.update(AGENT_CATALOG_KEY, catalog);
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      return {
        classification: persisted,
        shouldNotify: !notificationFingerprint
          || latestClassification?.notificationFingerprint
            !== notificationFingerprint,
      };
    });
  }

  async function runAutomaticAgentClassification(
    agent: DiscoveredAgent,
    {
    explicit = false,
    retryAfterInventoryRefresh = false,
    inventoryModels = null,
    }: {
      explicit?: boolean;
      retryAfterInventoryRefresh?: boolean;
      inventoryModels?: readonly (ModelIdentity | ModelInventoryRecord)[] | null;
    } = {},
  ) {
    const sourceFingerprint = agentSourceFingerprint(agent);
    const declaredDomain = readAgentSourceModelPolicyDomain(agent.source);
    const catalogEntry = getAgentCatalog()[agent.id];
    const prior = normalizeAgentClassificationRecord(catalogEntry?.classification);
    if (prior?.status === "human-verified" || declaredDomain) return prior;
    const configuredModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    const configuredPrompt = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
      DEFAULT_AGENT_CLASSIFICATION_PROMPT,
    );
    if (!configuredModelId) return prior;
    const configuredFingerprint = currentAgentClassifierFingerprint(
      configuredModelId,
      configuredPrompt,
    );
    if (retryAfterInventoryRefresh
      && prior?.status === "auto-verified"
      && prior.sourceFingerprint === sourceFingerprint
      && prior.classifierFingerprint === configuredFingerprint) {
      return prior;
    }
    if (!explicit && !retryAfterInventoryRefresh
      && prior?.sourceFingerprint === sourceFingerprint
      && prior?.classifierFingerprint === configuredFingerprint) {
      return prior;
    }
    const expected = {
      sourceFingerprint,
      classifierFingerprint: configuredFingerprint,
      catalogRevision: stableJsonFingerprint(catalogEntry ?? null),
    };
    let models: readonly ModelInventoryRecord[] = [];
    if (Array.isArray(inventoryModels)) {
      models = inventoryModels;
    } else {
      try {
        ({ models } = await refreshModelInventorySnapshot());
      } catch (error) {
        const fingerprint = currentAgentClassifierFingerprint(
          configuredModelId,
          configuredPrompt,
        );
        const caught = normalizeError(error);
        const failed = await commitAutomaticAgentClassification(agent, {
          status: "ambiguous",
          source: "automatic",
          reason: `classifier-inventory-error: ${caught.message}`,
          sourceFingerprint,
          classifierFingerprint: fingerprint,
          updatedAt: new Date().toISOString(),
        }, expected);
        if (!failed) return null;
        await notifyAutomaticAgentClassification(
          agent,
          failed.classification,
          failed.shouldNotify,
        );
        return failed.classification;
      }
    }
    let model: vscode.LanguageModelChat | null = null;
    for (const candidate of models) {
      if (isHostChatModel(candidate) && candidate.id === configuredModelId) {
        model = candidate;
        break;
      }
    }
    if (!model) {
      const failed = await commitAutomaticAgentClassification(agent, {
        status: "ambiguous",
        source: "automatic",
        reason: "No classifier model is available.",
        sourceFingerprint,
        classifierFingerprint: currentAgentClassifierFingerprint(
          configuredModelId,
          configuredPrompt,
        ),
        updatedAt: new Date().toISOString(),
      }, expected);
      if (!failed) return null;
      await notifyAutomaticAgentClassification(
        agent,
        failed.classification,
        failed.shouldNotify,
      );
      return failed.classification;
    }
    const effectiveClassifierFingerprint = currentAgentClassifierFingerprint(
      model.id,
      configuredPrompt,
    );
    if (!explicit && !retryAfterInventoryRefresh
      && prior?.sourceFingerprint === sourceFingerprint
      && prior?.classifierFingerprint === effectiveClassifierFingerprint) {
      return prior;
    }
    const prompt = [
      typeof configuredPrompt === "string" && configuredPrompt.trim()
        ? configuredPrompt.trim()
        : DEFAULT_AGENT_CLASSIFICATION_PROMPT,
      JSON.stringify({
        id: agent.id,
        name: agent.name,
        description: readAgentSourceDescription(agent.source),
        tools: readAgentSourceTools(agent.source),
        provenance: agent.provenance ?? null,
        source: agent.source ?? "",
      }),
    ].join("\n\n");
    let classification;
    let text = "";
    const cancellation = new vscode.CancellationTokenSource();
    try {
      const response = await model.sendRequest(
        [vscode.LanguageModelChatMessage.User(prompt)],
        {},
        cancellation.token,
      );
      for await (const chunk of response.text) {
        text += languageModelResponseChunkText(chunk);
        if (text.length > AGENT_CLASSIFICATION_MAX_RESPONSE_LENGTH) break;
      }
      const parsed = parseAutomaticAgentClassification(text);
      classification = parsed.accepted
        ? {
          schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
          status: "auto-verified",
          method: "auto",
          domain: parsed.result.domain,
          confidence: parsed.result.confidence,
          margin: parsed.result.margin,
          evidence: parsed.result.evidence,
          reason: parsed.result.reason,
          source: "automatic",
          sourceFingerprint,
          classifierFingerprint: effectiveClassifierFingerprint,
          updatedAt: new Date().toISOString(),
        }
        : {
          schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
          status: parsed.valid ? "ambiguous" : "ambiguous",
          source: "automatic",
          ...(parsed.valid ? {
            confidence: parsed.result.confidence,
            margin: parsed.result.margin,
            evidence: parsed.result.evidence,
          } : {}),
          reason: parsed.reason,
          sourceFingerprint,
          classifierFingerprint: effectiveClassifierFingerprint,
          updatedAt: new Date().toISOString(),
        };
    } catch (error) {
      const caught = normalizeError(error);
      classification = {
        schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
        status: "ambiguous",
        source: "automatic",
        reason: `classifier-error: ${caught.message}`,
        sourceFingerprint,
        classifierFingerprint: effectiveClassifierFingerprint,
        updatedAt: new Date().toISOString(),
      };
    } finally {
      cancellation.dispose();
    }
    expected.classifierFingerprint = effectiveClassifierFingerprint;
    const committed = await commitAutomaticAgentClassification(
      agent,
      classification,
      expected,
    );
    if (!committed) return null;
    await notifyAutomaticAgentClassification(
      agent,
      committed.classification,
      committed.shouldNotify,
    );
    return committed.classification;
  }

  async function scheduleAutomaticAgentClassification({
    agent = null,
    agents = null,
    explicit = false,
    retryAfterInventoryRefresh = false,
    inventoryModels = null,
  }: {
    agent?: DiscoveredAgent | null;
    agents?: readonly DiscoveredAgent[] | null;
    explicit?: boolean;
    retryAfterInventoryRefresh?: boolean;
    inventoryModels?: readonly (ModelIdentity | ModelInventoryRecord)[] | null;
  } = {}) {
    const targets = agents ?? (agent ? [agent] : discoverHostAgents());
    const classificationTargets = [];
    for (const target of targets) {
      if (!target?.id
        || hasAgentSourceModelPolicyDomain(target.source)) continue;
      const existing = getAgentCatalog()[target.id] ?? {};
      const existingClassification = normalizeAgentClassificationRecord(
        existing.classification,
      );
      if (existingClassification?.domain) continue;
      classificationTargets.push(target);
    }
    let configuredModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    if (!configuredModelId) {
      try {
        const models = inventoryModels
          ? inventoryModels
          : (await refreshModelInventorySnapshot()).models;
        const firstModel = Array.isArray(models)
          ? models.find((model) => typeof model?.id === "string" && model.id)
          : null;
        if (!firstModel) return;
        configuredModelId = firstModel.id;
        await context.globalState.update(
          AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
          configuredModelId,
        );
      } catch {
        return;
      }
    }
    for (const target of classificationTargets) {
      if (!target?.id) continue;
      const previous = automaticAgentClassificationJobs.get(target.id)
        ?? Promise.resolve();
      const job = previous.catch(() => {}).then(() =>
        runAutomaticAgentClassification(target, {
          explicit,
          retryAfterInventoryRefresh,
          inventoryModels,
        }));
      automaticAgentClassificationJobs.set(target.id, job);
      void job.finally(() => {
        if (automaticAgentClassificationJobs.get(target.id) === job) {
          automaticAgentClassificationJobs.delete(target.id);
        }
      });
      automaticAgentClassificationQueue =
        automaticAgentClassificationQueue.catch(() => {}).then(() => job);
    }
    return automaticAgentClassificationQueue;
  }

  async function retryAutomaticAgentClassificationAfterInventoryRefresh(
    models: readonly (ModelIdentity | ModelInventoryRecord)[],
  ) {
    const targets = discoverHostAgents().filter((agent) => {
      const classification = resolveAgentClassification({
        catalogEntry: getAgentCatalog()[agent.id] ?? null,
        declaredDomain: readAgentSourceModelPolicyDomain(agent.source),
        sourceFingerprint: agentSourceFingerprint(agent),
        classifierFingerprint: currentAgentClassifierFingerprint(),
      });
      return ["unknown", "ambiguous"].includes(
        classification?.status ?? "unknown",
      );
    });
    if (targets.length === 0) return;
    await scheduleAutomaticAgentClassification({
      agents: targets,
      retryAfterInventoryRefresh: true,
      inventoryModels: models,
    });
  }

  function registerAgentCatalogTools() {
    return [
      vscode.lm.registerTool("aroEvaluateAgentRouteTools", {
        async invoke(invocation: vscode.LanguageModelToolInvocationOptions<JsonRecord>) {
          return createLanguageModelToolResult(
            evaluateAgentRouteTools(invocation.input),
          );
        },
      }),
      vscode.lm.registerTool("aroUpdateAgentCatalog", {
        async invoke({ input }: vscode.LanguageModelToolInvocationOptions<AgentCatalogUpdateToolInput>) {
          if (!Array.isArray(input.entries)) throw new Error("Invalid catalog entries.");
          for (const entry of input.entries) {
            if (!entry || typeof entry.id !== "string" || !entry.id) continue;
            if (typeof entry.modelPolicyDomain !== "string"
              || !entry.modelPolicyDomain.trim()) continue;
            const agent = discoverHostAgents().find((candidate) => candidate.id === entry.id);
            if (!agent || hasAgentSourceModelPolicyDomain(agent.source)) continue;
            const canonical = resolveModelPolicyDomain(entry.modelPolicyDomain);
            if (!canonical) throw new Error(`Noncanonical model policy domain: ${entry.modelPolicyDomain}`);
            const existing = getAgentCatalog()[agent.id] ?? {};
            const existingClassification = normalizeAgentClassificationRecord(existing.classification);
            if (!existingClassification?.domain) {
              await setAgentClassification(agent.id, canonical, {
                source: "automatic",
                method: "auto",
              });
            }
          }
          const updated = await withAgentCatalogMutation(async () => {
            const next = { ...getAgentCatalog() };
            for (const entry of input.entries) {
              if (!entry || typeof entry.id !== "string" || !entry.id) continue;
              if (typeof entry.domain !== "string" || !entry.domain.trim()) continue;
              const agent = discoverHostAgents().find((candidate) => candidate.id === entry.id);
              if (agent && hasAgentSourceModelPolicyDomain(agent.source)) continue;
              const existing = next[entry.id] ?? {};
              next[entry.id] = {
                description: typeof entry.description === "string" ? entry.description : "",
                source: typeof entry.source === "string" ? entry.source : "Aro",
                ...(existing.classification ? {
                  classification: normalizeAgentClassificationRecord(existing.classification),
                } : {}),
              };
            }
            await context.globalState.update(AGENT_CATALOG_KEY, next);
            treeChanges.fire();
            agentCatalogState?.refresh?.();
            return Object.keys(next).length;
          });
          void scheduleAutomaticAgentClassification();
          return createLanguageModelToolResult({ updated });
        },
      }),
    ];
  }

  function getWorkspaceKey() {
    const folders = Array.isArray(vscode.workspace?.workspaceFolders)
      ? vscode.workspace.workspaceFolders
      : [];
    if (folders.length === 1) {
      const root = folders[0]?.uri?.fsPath;
      return typeof root === "string" && root ? root : "single-workspace";
    }
    if (folders.length > 1) {
      return folders
        .map((folder) => folder?.uri?.fsPath)
        .filter((root) => typeof root === "string" && root.length > 0)
        .sort()
        .join("|") || "single-workspace";
    }
    return "single-workspace";
  }

  function resolvePolicyDomain(requestedDomain: unknown): string {
    if (requestedDomain === undefined || requestedDomain === null || requestedDomain === "") {
      return "";
    }
    const domain = resolveModelPolicyDomain(requestedDomain);
    if (!domain) throw new Error("Model-policy domain must exactly match the canonical registry.");
    return domain;
  }

  function getAgentModelArgument(model: unknown): string {
    if (!isRecord(model) || typeof model.id !== "string") return "";
    if (typeof model.vendor === "string"
      && model.vendor.trim().toLowerCase() === "copilot") return model.id;
    if (typeof model?.vendor === "string"
      && model.vendor.trim().toLowerCase() === "customendpoint") {
      const providerName = getProviderDisplayName(
        model.vendor,
        context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
      );
      return `${model.vendor}/${providerName}/${model.id}`;
    }
    return `${model.vendor}/${model.id}`;
  }

  function normalizeHostModelIdentityModel(value: unknown): { vendor: string; id: string } | null {
    if (!isRecord(value)) return null;
    const vendor = typeof value.vendor === "string"
      ? value.vendor.trim().toLowerCase()
      : typeof value.modelVendor === "string"
        ? value.modelVendor.trim().toLowerCase()
        : null;
    const id = typeof value.id === "string"
      ? value.id.trim()
      : typeof value.modelId === "string"
        ? value.modelId.trim()
        : null;
    return vendor && id ? { vendor, id } : null;
  }

  function hostPreStartFailureEvidence(value: unknown) {
    if (!isRecord(value)) return null;
    const failure = isRecord(value.failure) ? value.failure : null;
    const candidates = [
      value.code,
      value.errorCode,
      value.reason,
      value.kind,
      value.type,
      value.name,
      value.message,
      value.preStartFailure,
      failure?.code,
      failure?.reason,
      failure?.message,
    ].filter((entry) => typeof entry === "string");
    const compact = candidates.join(" ").toLowerCase()
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const knownCode = [
      "host-pre-start-failure",
      "host-prestart-failure",
      "typed-host-pre-start-failure",
      "model-route-pre-start-failure",
      "model-route-prestart-failure",
      "model-not-found",
      "model-not-available",
      "model-unavailable",
      "model-route-unavailable",
    ].some((code) => compact.includes(code))
      || /(?:model.*(?:not-found|not-available|unavailable|pre-start)|pre-start.*(?:model|route))/i.test(compact);
    const explicitlyTyped = value.typed === true
      || value.typedHostPreStartFailure === true
      || value.hostPreStartFailure === true
      || value.preStartFailure === true
      || compact.includes("typed-host-pre-start");
    if (!knownCode && !explicitlyTyped) return null;

    const noWorkerToolExecuted = value.noWorkerToolExecuted === true
      || value.noToolsExecuted === true
      || value.workerToolExecuted === false
      || value.toolExecuted === false
      || failure?.noWorkerToolExecuted === true
      || failure?.noToolsExecuted === true
      || failure?.workerToolExecuted === false
      || (/model.*(?:not-found|not-available|unavailable|pre-start)|pre-start.*(?:model|route)/i.test(compact));
    if (!noWorkerToolExecuted) return null;

    const nested = [
      value.model,
      value.modelRoute,
      value.route,
      failure?.model,
      failure?.modelRoute,
    ].map(normalizeHostModelIdentityModel).find(Boolean);
    const direct = normalizeHostModelIdentityModel(value);
    return {
      code: candidates[0] ?? "typed-host-pre-start-failure",
      evidenceIdentity: nested ?? direct,
    };
  }

  function classifyTypedHostPreStartFailure(
    value: unknown,
    preparation: DispatchPreparationRecord,
  ) {
    const evidence = hostPreStartFailureEvidence(value);
    if (!evidence) return null;
    const result = preparation.result;
    const policy = isRecord(result?.policy) ? result.policy : null;
    const attempted = policy
      && typeof policy.vendor === "string"
      && typeof policy.modelId === "string"
      && policy.vendor.trim()
      && policy.modelId.trim()
      ? {
        vendor: policy.vendor.trim().toLowerCase(),
        id: policy.modelId.trim(),
      }
      : null;
    if (!attempted) return null;
    if (evidence.evidenceIdentity
      && (evidence.evidenceIdentity.vendor !== attempted.vendor
        || evidence.evidenceIdentity.id !== attempted.id)) {
      return null;
    }
    const modelArgument = typeof result?.modelArgument === "string"
      && result.modelArgument
      ? result.modelArgument
      : getAgentModelArgument({ ...attempted });
    return {
      reason: "typed-host-pre-start-failure",
      retryable: true,
      attemptedModel: {
        ...attempted,
        modelArgument,
      },
      excludeModels: [{ ...attempted }],
      workerToolExecuted: false,
      preStartFailure: {
        code: evidence.code,
      },
    };
  }

  function readTypedHostPreStartResult(
    hostResult: vscode.LanguageModelToolResult,
    preparation: DispatchPreparationRecord,
  ) {
    if (!hostResult || !Array.isArray(hostResult.content)) return null;
    for (const part of hostResult.content) {
      const partRecord: unknown = part;
      if (!isRecord(partRecord)) continue;
      const text = typeof partRecord.value === "string"
        ? partRecord.value
        : typeof partRecord.text === "string"
          ? partRecord.text
          : null;
      if (!text) continue;
      try {
        const parsed: unknown = JSON.parse(text);
        const classified = classifyTypedHostPreStartFailure(parsed, preparation);
        if (classified) return classified;
      } catch {
        // Non-JSON worker output is not evidence of a typed pre-start failure.
      }
    }
    return null;
  }

  let dispatchCoordinatorQueue = Promise.resolve();
  function enqueueDispatchCoordinatorTransaction<T>(
    transaction: () => T | Promise<T>,
  ): Promise<T> {
    const result = dispatchCoordinatorQueue.then(transaction, transaction);
    dispatchCoordinatorQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  function readToolResultValue(result: vscode.LanguageModelToolResult): JsonRecord {
    const firstPart: unknown = Array.isArray(result.content)
      ? result.content[0]
      : null;
    const value = isRecord(firstPart) && typeof firstPart.value === "string"
      ? firstPart.value
      : null;
    if (typeof value !== "string") throw new Error("The internal tool result was unavailable.");
    const parsed: unknown = JSON.parse(value);
    if (!isRecord(parsed)) throw new Error("The internal tool result was not an object.");
    return parsed;
  }

  function completionFingerprint(record: unknown): string {
    const stableRecord: JsonRecord = isRecord(record) ? { ...record } : {};
    delete stableRecord.timestamp;
    return stableJsonFingerprint(stableRecord);
  }

  function dispatchRouteFingerprint(result: JsonRecord): string {
    return stableJsonFingerprint({
      candidateAgentId: result.candidateAgentId,
      candidateAgentName: result.candidateAgentName,
      domain: result.domain,
      complexity: result.complexity,
      modelArgument: result.modelArgument ?? null,
      modelOmissionReason: result.modelOmissionReason ?? null,
    });
  }

  function reuseApprovedRoute(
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
      || approval.approvedModelRouteFingerprint === dispatchRouteFingerprint(result)) return;
    const approved = Object.values(store.preparations).find((entry) =>
      entry?.result?.status === "ready"
      && entry.result.routeFingerprint === approval.approvedModelRouteFingerprint)?.result;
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
      "policy", "modelArgument", "selectionMatrixApplied", "selectionMode",
      "selectionDegraded", "selectionLabel", "selectionReason",
    ]) {
      if (approved[key] === undefined) delete result[key];
      else result[key] = approved[key];
    }
  }

  function findRecordedCompletion(
    store: DispatchCoordinatorStore,
    requestId: string,
    type: string,
    reviewPhase: string | null,
  ): JsonRecord | null {
    return store.completions[`${requestId}|${type}|${reviewPhase ?? ""}`] ?? null;
  }

  function validatePreparationApproval(
    store: DispatchCoordinatorStore,
    normalized: DispatchNormalizedInput,
    result: JsonRecord,
  ): string | null {
    if (normalized.purpose === "planning") return null;
    if (normalized.purpose === "preflight") {
      if (normalized.reviewPhase !== "preflight"
        || !normalized.planId || !normalized.planFingerprint) {
        return "preflight-plan-reference-required";
      }
      const planned = Object.values(store.preparations).some((entry) =>
        entry?.result?.status === "ready"
        && entry.input?.purpose === "planning"
        && entry.input.planId === normalized.planId
        && entry.input.planFingerprint === normalized.planFingerprint);
      if (!planned) {
        return "preflight-plan-reference-conflict";
      }
      return null;
    }
    if (normalized.purpose === "execution") {
      if (normalized.reviewPhase
        || !normalized.planId || !normalized.planFingerprint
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
      if (completionResult?.recorded !== true || approval?.verdict !== "approved") {
        return "preflight-approval-not-recorded";
      }
      if (approval.planId !== normalized.planId
        || approval.planFingerprint !== normalized.planFingerprint
        || approval.approvedWorkerAgentId !== normalized.candidateAgentId
        || approval.approvedWorkerAgentName !== normalized.candidateAgentName
        || approval.approvedModelRouteFingerprint !== dispatchRouteFingerprint(result)) {
        return "preflight-approval-conflict";
      }
      return null;
    }
    if (normalized.purpose === "final") {
      if (normalized.reviewPhase !== "final"
        || !normalized.workerCompletionRequestId || !normalized.workerResultHash) {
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
      if (completionResult?.recorded !== true) return "worker-completion-not-recorded";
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

  const COMPACT_ARO_RUNTIME_NAMES: Readonly<Record<string, string>> = Object.freeze({
    Generalist: "arogeneralist",
    SpecificationAndCodeReviewer: "arospecificationandcodereviewer",
    PreflightJudge: "aropreflightjudge",
    QualityJudge: "aroqualityjudge",
  });

  function compactAgentName(value: unknown): string {
    return typeof value === "string"
      ? value.toLowerCase().replace(/[^a-z0-9]/g, "")
      : "";
  }

  function isCompactAroCanonicalName(value: unknown, canonicalId: string): boolean {
    const expected = COMPACT_ARO_RUNTIME_NAMES[canonicalId];
    return Boolean(expected) && compactAgentName(value) === expected;
  }

  function isAroCoordinatorIdentity(
    candidateAgentId: unknown,
    candidateAgentName: unknown,
  ): boolean {
    return [candidateAgentId, candidateAgentName].some((value) => {
      const compact = compactAgentName(value);
      return compact === "aro" || compact === "arocoordinator";
    });
  }

  function isCompactAroNameMatch(
    candidate: unknown,
    suppliedName: unknown,
  ): boolean {
    if (!isRecord(candidate)) return false;
    const canonicalId = typeof candidate.canonicalId === "string"
      ? candidate.canonicalId
      : typeof candidate.id === "string"
        ? candidate.id
        : null;
    if (!canonicalId) return false;
    if (!COMPACT_ARO_RUNTIME_NAMES[canonicalId]) return false;
    if (!isCompactAroCanonicalName(suppliedName, canonicalId)) return false;
    return isCompactAroCanonicalName(candidate?.canonicalName, canonicalId)
      || isCompactAroCanonicalName(candidate?.name, canonicalId);
  }

  function normalizePrepareCatalogResult(
    input: DispatchNormalizedInput,
  ) {
    let agents: DiscoveredAgent[] = [];
    try {
      agents = applyAgentCatalog(discoverHostAgents());
    } catch {
      agents = [];
    }
    const bundleById = new Map<string, DiscoveredAgent>(
      agents
        .filter((agent): agent is DiscoveredAgent & { canonicalId: string } =>
          typeof agent.canonicalId === "string"
          && ["Aro", "Generalist", "SpecificationAndCodeReviewer", "PreflightJudge", "QualityJudge"]
            .includes(agent.canonicalId))
        .map((agent) => [agent.canonicalId, agent]),
    );
    try {
      let manifest: unknown;
      try {
        const parsed: unknown = JSON.parse(
          fs.readFileSync(path.join(context.extensionPath, "package.json"), "utf8"),
        );
        manifest = isRecord(parsed) ? parsed : {};
      } catch {
        manifest = {};
      }
      const contributes = isRecord(manifest) && isRecord(manifest.contributes)
        ? manifest.contributes
        : null;
      const chatAgents = contributes && Array.isArray(contributes.chatAgents)
        ? contributes.chatAgents
        : [];
      for (const contribution of chatAgents) {
        if (!isRecord(contribution) || typeof contribution.path !== "string") continue;
        const filePath = path.join(context.extensionPath, contribution.path);
        let source;
        try {
          source = fs.readFileSync(filePath, "utf8");
        } catch {
          continue;
        }
        const canonicalId = getAgentId(filePath);
        if (!["Aro", "Generalist", "SpecificationAndCodeReviewer", "PreflightJudge", "QualityJudge"]
          .includes(canonicalId) || bundleById.has(canonicalId)) continue;
        const nameMatch = source.match(/^\s*name:\s*"([^"]+)"/m);
        const canonicalName = nameMatch?.[1] || canonicalId;
        bundleById.set(canonicalId, {
          id: canonicalId,
          canonicalId,
          canonicalName,
          name: canonicalName,
          source,
          filePath,
          sourceType: "Catalog",
          runtimeIdentityAvailable: false,
          runtimeExposed: false,
          runtimeExposureState: "unverified",
          runtimeExposureEvidence: null,
          canonicalSourceAvailable: true,
        });
      }
    } catch {
      // Catalog augmentation is best-effort; it is never live exposure evidence.
    }
    const runtimeInventory = getLiveRuntimeAgentInventory(hostApi);
    for (const live of runtimeInventory?.agents ?? []) {
      const canonicalId = ["Aro", "Generalist", "SpecificationAndCodeReviewer", "PreflightJudge", "QualityJudge"]
        .find((candidateId) =>
          isCompactAroCanonicalName(live?.runtimeAgentName, candidateId));
      if (!canonicalId || bundleById.has(canonicalId)) continue;
      const canonicalName = typeof live?.runtimeAgentName === "string"
        && live.runtimeAgentName.trim()
        ? live.runtimeAgentName.trim()
        : canonicalId;
      bundleById.set(canonicalId, {
        id: canonicalId,
        canonicalId,
        canonicalName,
        name: canonicalName,
        source: null,
        tools: canonicalId === "SpecificationAndCodeReviewer"
          ? ["read", "search"]
          : canonicalId === "Generalist"
            ? ["*"]
            : ["read"],
        filePath: null,
        sourceType: "Catalog",
        runtimeIdentityAvailable: true,
        runtimeExposed: true,
        runtimeExposureState: "exposed",
        runtimeExposureEvidence: {
          source: runtimeInventory.source ?? "live-agent-inventory",
          runtimeAgentId: live.runtimeAgentId,
          runtimeAgentName: live.runtimeAgentName,
          checkedAt: runtimeInventory.checkedAt ?? null,
        },
        canonicalSourceAvailable: false,
      });
    }
    if (bundleById.size) {
      for (const bundled of bundleById.values()) {
        if (!agents.some((agent) => agent?.canonicalId === bundled.canonicalId)) {
          agents.push(bundled);
        }
      }
    }
    if (input.planningMode === "competitive") {
      const competitiveGate = evaluateCompetitiveCandidateGate(
        agents.map((agent) => ({
          ...agent,
          runtimeExposed: agent.runtimeExposed === true,
        })),
      );
      if (!competitiveGate.eligible) {
        return {
          status: "blocked",
          reason: "competitive-exposure-gate-failed",
          catalog: {
            agents: competitiveGate.candidates.map((candidate) => ({
              id: candidate.id,
              name: candidate.name,
            })),
            ambiguous: false,
            exact: false,
          },
          reasonDetails: competitiveGate.reason,
        };
      }
    }
    const opaqueCandidate = typeof input.candidateAgentId === "string"
      && /^vscode-agent-/i.test(input.candidateAgentId);
    const runtimeAttestation = isRecord(input.runtimeAttestation)
      ? input.runtimeAttestation
      : null;
    const liveHostCandidate = opaqueCandidate
      ? agents.find((agent) =>
        agent?.runtimeExposed === true
        && isRecord(agent.runtimeExposureEvidence)
        && agent.runtimeExposureEvidence.runtimeAgentId === input.candidateAgentId
        && (
          agent.runtimeExposureEvidence.runtimeAgentName === input.candidateAgentName
          || isCompactAroNameMatch(agent, input.candidateAgentName)
        ))
      : null;
    const suppliedRuntimeAttested = Boolean(
      opaqueCandidate
      && runtimeAttestation?.runtimeAgentId === input.candidateAgentId
      && runtimeAttestation?.runtimeAgentName === input.candidateAgentName
      && runtimeAttestation?.exposed === true
      && runtimeAttestation?.source === "live-agent-inventory"
    );
    const candidateNameIdentity = opaqueCandidate
      ? resolveExactAgentIdentity(agents, input.candidateAgentName)
      : null;
    let opaqueIdentity = opaqueCandidate
      && !suppliedRuntimeAttested
      ? resolveExactAgentIdentity(agents, input.candidateAgentId)
      : null;
    const opaqueHostCandidate = opaqueIdentity?.status === "exact"
      ? opaqueIdentity.matches[0]
      : null;
    const opaqueHostEvidence = isRecord(opaqueHostCandidate)
      && isRecord(opaqueHostCandidate.runtimeExposureEvidence)
      ? opaqueHostCandidate.runtimeExposureEvidence
      : null;
    const hostRuntimeAttested = Boolean(
      opaqueHostCandidate?.runtimeExposed === true
      && opaqueHostEvidence?.runtimeAgentId
        === input.candidateAgentId
      && (
        opaqueHostEvidence?.runtimeAgentName
          === input.candidateAgentName
        || isCompactAroNameMatch(opaqueHostCandidate, input.candidateAgentName)
      )
    );
    const opaqueRuntimeAttested = runtimeAttestation !== null
      ? suppliedRuntimeAttested
      : hostRuntimeAttested;
    if (opaqueCandidate && !opaqueRuntimeAttested) {
      const liveOpaqueCount = agents.filter((agent) =>
        agent?.runtimeExposed === true
        && isRecord(agent.runtimeExposureEvidence)
        && typeof agent.runtimeExposureEvidence.runtimeAgentId === "string"
        && /^vscode-agent-/i.test(agent.runtimeExposureEvidence.runtimeAgentId)).length;
      const inventoryEvidence = agents.find(
        (agent) => agent?.runtimeInventoryEvidence,
      )?.runtimeInventoryEvidence ?? null;
      return {
        status: "blocked",
        reason: runtimeAttestation && !suppliedRuntimeAttested
          ? "candidate-runtime-attestation-invalid"
          : liveOpaqueCount === 0
            ? "opaque-runtime-attestation-required"
            : "candidate-runtime-id-not-found",
        candidate: {
          canonicalId: input.candidateAgentId,
          name: input.candidateAgentName,
          runtimeNamespace: "vscode-agent",
        },
        observedExposureCount: liveOpaqueCount,
        inventory: {
          source: inventoryEvidence?.source ?? "live-agent-inventory",
          available: inventoryEvidence?.available === true,
          checkedAt: inventoryEvidence?.checkedAt ?? null,
          exactRuntimeExposureCount: liveOpaqueCount,
        },
        nextAction: runtimeAttestation
          ? "Supply the exact host-exposed opaque ID, display name, exposed=true, and source=live-agent-inventory, then prepare a fresh dispatch."
          : liveOpaqueCount === 0
          ? "Add runtimeAttestation using the exact opaque ID and display name exposed by the current host agent picker, exposed=true, and source=live-agent-inventory; then prepare a fresh dispatch."
          : "Select the exact runtime ID and name from the current host inventory, then prepare a fresh dispatch.",
        runtimeAttestation: {
          supplied: runtimeAttestation !== null,
          accepted: false,
          source: liveOpaqueCount === 0
            ? "Exact host-picker attestation was not supplied."
            : "The exact candidate was not present in the live agent inventory.",
        },
        catalog: {
          agents: liveOpaqueCount === 0
            ? []
            : agents
              .filter((agent) => agent?.runtimeExposed === true
              && isRecord(agent.runtimeExposureEvidence)
              && typeof agent.runtimeExposureEvidence.runtimeAgentId === "string"
              && /^vscode-agent-/i.test(
                agent.runtimeExposureEvidence.runtimeAgentId,
              ))
            .flatMap((agent) => {
              const evidence = isRecord(agent.runtimeExposureEvidence)
                ? agent.runtimeExposureEvidence
                : null;
              return evidence
                && typeof evidence.runtimeAgentId === "string"
                && typeof evidence.runtimeAgentName === "string"
                ? [{
                  id: evidence.runtimeAgentId,
                  name: evidence.runtimeAgentName,
                }]
                : [];
            }),
          ambiguous: false,
          exact: false,
        },
      };
    }
    const aliasSelector = !opaqueCandidate
      ? agents.find((agent) =>
        isApprovedDispatchAliasMatch(input.candidateAgentId, agent))
        ?.canonicalId
      : null;
    let identity: {
      status: "not-found" | "exact" | "ambiguous";
      matches: unknown[];
    } | null = opaqueRuntimeAttested
      ? suppliedRuntimeAttested
        ? candidateNameIdentity
        : opaqueIdentity
      : resolveExactAgentIdentity(
        agents,
        aliasSelector ?? input.candidateAgentId,
      );
    if (!identity) {
      return {
        status: "blocked",
        reason: "candidate-not-found",
        catalog: { agents: [], ambiguous: false, exact: false },
      };
    }
    if (opaqueRuntimeAttested && identity?.status === "not-found") {
      const compactMatches = agents.filter((agent) =>
        isCompactAroNameMatch(agent, input.candidateAgentName));
      if (compactMatches.length === 1) {
        identity = { status: "exact", matches: compactMatches };
      }
    }
    if (opaqueRuntimeAttested
      && isCompactAroCanonicalName(input.candidateAgentName, "Generalist")
      && identity.status !== "exact") {
      const generalistMatches = agents.filter((agent) =>
        agent?.canonicalId === "Generalist"
        && (isCompactAroCanonicalName(agent?.canonicalName, "Generalist")
          || isCompactAroCanonicalName(agent?.name, "Generalist")));
      if (generalistMatches.length === 1) {
        identity = { status: "exact", matches: generalistMatches };
      }
    }
    if (opaqueRuntimeAttested
      && isCompactAroCanonicalName(input.candidateAgentName, "PreflightJudge")
      && identity.status !== "exact") {
      const preflightMatches = agents.filter((agent) =>
        agent?.canonicalId === "PreflightJudge"
        && (isCompactAroCanonicalName(agent?.canonicalName, "PreflightJudge")
          || isCompactAroCanonicalName(agent?.name, "PreflightJudge")));
      if (preflightMatches.length === 1) {
        identity = { status: "exact", matches: preflightMatches };
      }
    }
    if (identity.status === "not-found") {
      return {
        status: "blocked",
        reason: "candidate-not-found",
        catalog: { agents: [], ambiguous: false, exact: false },
      };
    }
    if (identity.status === "ambiguous") {
      return {
        status: "blocked",
        reason: "candidate-ambiguous",
        catalog: {
          agents: identity.matches.flatMap((candidate: unknown) => {
            if (!isRecord(candidate)
              || typeof candidate.id !== "string"
              || typeof candidate.name !== "string") return [];
            return [{
              id: candidate.id,
              name: candidate.name,
              ...(typeof candidate.canonicalName === "string"
                ? { canonicalName: candidate.canonicalName }
                : {}),
              ...(typeof candidate.runtimeId === "string"
                ? { runtimeId: candidate.runtimeId }
                : {}),
              ...(typeof candidate.providerQualifiedId === "string"
                ? { providerQualifiedId: candidate.providerQualifiedId }
                : {}),
              ...(Array.isArray(candidate.aliases) && candidate.aliases.length
                ? { aliases: candidate.aliases.filter((alias): alias is string =>
                  typeof alias === "string") }
                : {}),
            }];
          }),
          ambiguous: true,
          exact: false,
        },
      };
    }
    const candidate = toDiscoveredAgent(identity.matches[0]);
    if (!candidate) {
      return {
        status: "blocked",
        reason: "candidate-not-found",
        catalog: { agents: [], ambiguous: false, exact: false },
      };
    }
    if (!opaqueRuntimeAttested
      && candidate?.runtimeExposed !== true) {
      const exposureState = candidate?.runtimeExposureState === "not-exposed"
        ? "not-exposed"
        : "unverified";
      return {
        status: "blocked",
        reason: exposureState === "not-exposed"
          ? "runtime-agent-not-exposed"
          : "runtime-exposure-unverified",
        candidateAgentId: input.candidateAgentId,
        candidateAgentName: input.candidateAgentName,
        catalog: {
          agents: [{
            id: candidate.id,
            name: candidate.name,
            ...(candidate.canonicalName
              ? { canonicalName: candidate.canonicalName }
              : {}),
            runtimeExposed: false,
            runtimeExposureState: exposureState,
            runtimeExposureEvidence: candidate.runtimeExposureEvidence ?? null,
          }],
          ambiguous: false,
          exact: true,
        },
      };
    }
    const approvedAliasMatch = isApprovedDispatchAliasMatch(
      input.candidateAgentId,
      candidate,
    );
    if (candidate.name !== input.candidateAgentName
      && !approvedAliasMatch
      && !isCompactAroNameMatch(candidate, input.candidateAgentName)) {
      return {
        status: "blocked",
        reason: "candidate-name-mismatch",
        catalog: {
          agents: [{
            id: candidate.id,
            name: candidate.name,
            ...(candidate.canonicalName
              ? { canonicalName: candidate.canonicalName }
              : {}),
            modelPolicyDomain: candidate.modelPolicyDomain ?? null,
            tools: Array.isArray(candidate.tools)
              ? [...candidate.tools]
              : readAgentSourceTools(candidate.source),
            ...(candidate.runtimeId ? { runtimeId: candidate.runtimeId } : {}),
            ...(candidate.providerQualifiedId
              ? { providerQualifiedId: candidate.providerQualifiedId }
              : {}),
            ...(Array.isArray(candidate.aliases) && candidate.aliases.length
              ? { aliases: [...candidate.aliases] }
              : {}),
            runtimeExposed: candidate.runtimeExposed === true,
            runtimeExposureState: candidate.runtimeExposureState
              ?? (candidate.runtimeExposed === true ? "exposed" : "unverified"),
            runtimeExposureEvidence: candidate.runtimeExposureEvidence ?? null,
          }],
          ambiguous: false,
          exact: false,
        },
      };
    }
    const entry = {
      id: candidate.id,
      name: candidate.name,
      ...(candidate.canonicalName
        ? { canonicalName: candidate.canonicalName }
        : {}),
      modelPolicyDomain: candidate.modelPolicyDomain ?? null,
      classification: candidate.classification ?? null,
      tools: Array.isArray(candidate.tools)
        ? [...candidate.tools]
        : readAgentSourceTools(candidate.source),
      ...(opaqueRuntimeAttested
        ? {
          runtimeId: input.candidateAgentId,
          providerQualifiedId: input.candidateAgentId,
        }
        : {
          ...(candidate.runtimeId ? { runtimeId: candidate.runtimeId } : {}),
          ...(candidate.providerQualifiedId
            ? { providerQualifiedId: candidate.providerQualifiedId }
            : {}),
        }),
      ...(Array.isArray(candidate.aliases) && candidate.aliases.length
        ? { aliases: [...candidate.aliases] }
        : {}),
      runtimeExposed: opaqueRuntimeAttested
        ? true
        : candidate.runtimeExposed === true,
      runtimeExposureState: opaqueRuntimeAttested
        ? "exposed"
        : candidate.runtimeExposureState
          ?? (candidate.runtimeExposed === true ? "exposed" : "unverified"),
      runtimeExposureEvidence: opaqueRuntimeAttested
        ? {
          ...(opaqueHostEvidence ?? {}),
          source: suppliedRuntimeAttested
            ? "live-agent-inventory"
            : opaqueHostEvidence?.source
              ?? "live-agent-inventory",
          runtimeAgentId: input.candidateAgentId,
          runtimeAgentName: input.candidateAgentName,
        }
        : candidate.runtimeExposureEvidence ?? null,
    };
    return {
      status: "ready",
      candidate,
      catalog: { agents: [entry], ambiguous: false, exact: true },
      invocation: {
        candidateAgentId: input.candidateAgentId,
        candidateAgentName: input.candidateAgentName,
        mode: "return-or-explicit-agent-id",
        rejectSyntheticAgentIds: ["none", "null", "undefined"],
      },
      toolCoverage: evaluateAgentRouteTools({
        declaredTools: entry.tools,
        requiredTools: input.requiredTools,
      }),
    };
  }

  // Collects bounded numeric/identity/hash evidence for a completed result. A
  // storage failure never invalidates the recorded completion.
  async function recordQualityEvidence(
    input: DispatchCompleteToolInput,
    prepared: DispatchPreparationRecord,
    preparedResult: JsonRecord,
    linkage: JsonRecord | null,
  ): Promise<void> {
    try {
      if (input.type === "routing" && prepared.input?.purpose === "execution") {
        const policy = isRecord(preparedResult.policy) ? preparedResult.policy : null;
        const hasRequested = Boolean(preparedResult.modelArgument)
          && typeof policy?.vendor === "string"
          && typeof policy?.modelId === "string";
        await updateQualityEvidence((store) => {
          const next = recordExecution(store, {
            requestId: input.requestId,
            workerResultHash: input.workerResultHash,
            routeFingerprint: dispatchRouteFingerprint(preparedResult),
            domain: prepared.input?.domain,
            complexity: prepared.input?.complexity,
            requested: hasRequested
              ? { vendor: policy?.vendor, id: policy?.modelId }
              : null,
            specialist: {
              quality: input.validatedOutcomeScore,
              confidence: input.validatedOutcomeConfidence,
            },
          });
          return next ? { store: next } : {};
        });
      } else if (input.type === "judge" && linkage) {
        await updateQualityEvidence((store) => {
          const next = recordJudge(store, {
            requestId: linkage.workerCompletionRequestId,
            workerResultHash: linkage.workerResultHash,
            routeFingerprint: linkage.workerRouteFingerprint,
          }, { quality: input.quality, confidence: input.qualityConfidence });
          return next ? { store: next } : {};
        });
      }
      routingInsightsState?.settleInventory?.();
    } catch (error) {
      const caught = normalizeError(error);
      output.appendLine?.(
        `[Aro Management] Quality evidence was not recorded: ${caught.message}`,
      );
    }
  }

  function registerDispatchCoordinatorTools() {
    const prepareTool = vscode.lm.registerTool("aroPrepareDispatch", {
      async invoke(
        { input }: vscode.LanguageModelToolInvocationOptions<JsonRecord>,
      ): Promise<vscode.LanguageModelToolResult> {
        const normalized = normalizeDispatchPrepareInput(input);
        if (!normalized) {
          return createLanguageModelToolResult({
            status: "blocked",
            reason: "invalid-input",
          });
        }
        try {
          await refreshModelInventorySnapshot({
            force: true,
            explicitRefresh: false,
          });
        } catch {
          // The model policy tool below reports inventory rejection explicitly.
        }
        if (isAroCoordinatorIdentity(
          normalized.candidateAgentId,
          normalized.candidateAgentName,
        )) {
          return createLanguageModelToolResult({
            status: "blocked",
            requestId: createDispatchRequestId(normalized),
            dispatchKey: normalized.dispatchKey,
            reason: "coordinator-self-dispatch-not-allowed",
            candidateAgentId: normalized.candidateAgentId,
            candidateAgentName: normalized.candidateAgentName,
            catalog: { agents: [], ambiguous: false, exact: false },
          });
        }
        const result = await enqueueDispatchCoordinatorTransaction(async () => {
          const store = readDispatchCoordinatorStore(
            context.workspaceState.get(DISPATCH_COORDINATOR_KEY),
          );
          const requestId = createDispatchRequestId(normalized);
          const inputFingerprint = stableJsonFingerprint(normalized);
          const exact = store.preparations[requestId];
          if (exact?.inputFingerprint === inputFingerprint) {
            return createLanguageModelToolResult(exact.result);
          }
          const conflicting = Object.values(store.preparations).find((entry) =>
            entry?.input?.dispatchKey === normalized.dispatchKey
            && entry.inputFingerprint !== inputFingerprint,
          );
          if (conflicting) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "dispatch-key-conflict",
              dispatchKey: normalized.dispatchKey,
            });
          }

          const candidateResult = normalizePrepareCatalogResult(normalized);
          let result: JsonRecord | undefined;
          if (candidateResult.status === "blocked") {
            result = {
              status: "blocked",
              requestId,
              dispatchKey: normalized.dispatchKey,
              reason: candidateResult.reason,
              ...(candidateResult.candidate
                ? { candidate: candidateResult.candidate }
                : {}),
              ...(Number.isInteger(candidateResult.observedExposureCount)
                ? {
                  observedExposureCount:
                    candidateResult.observedExposureCount,
                }
                : {}),
              ...(candidateResult.nextAction
                ? { nextAction: candidateResult.nextAction }
                : {}),
              ...(candidateResult.runtimeAttestation
                ? { runtimeAttestation: candidateResult.runtimeAttestation }
                : {}),
              ...(candidateResult.inventory
                ? { inventory: candidateResult.inventory }
                : {}),
              ...(candidateResult.reasonDetails
                ? { reasonDetails: candidateResult.reasonDetails }
                : {}),
              catalog: candidateResult.catalog,
              toolCoverage: evaluateAgentRouteTools({
                declaredTools: readCatalogCandidateTools(
                  candidateResult.catalog.agents?.[0],
                ),
                requiredTools: normalized.requiredTools,
              }),
              attribution: {
                domain: normalized.domain,
                candidateAgentId: normalized.candidateAgentId,
                candidateAgentName: normalized.candidateAgentName,
                source: "coordinator",
              },
              purpose: normalized.purpose,
              planningMode: normalized.planningMode,
              ...(normalized.planId ? { planId: normalized.planId } : {}),
              ...(normalized.planFingerprint
                ? { planFingerprint: normalized.planFingerprint }
                : {}),
            };
          } else if (candidateResult.status === "ready"
            && candidateResult.toolCoverage !== undefined
            && (!candidateResult.toolCoverage.declarationKnown
              || !candidateResult.toolCoverage.fullyCovered)) {
            result = {
              status: "blocked",
              requestId,
              dispatchKey: normalized.dispatchKey,
              reason: candidateResult.toolCoverage.declarationKnown
                ? "tool-coverage-incomplete"
                : "tool-declaration-unknown",
              catalog: candidateResult.catalog,
              toolCoverage: candidateResult.toolCoverage,
              attribution: {
                domain: normalized.domain,
                candidateAgentId: normalized.candidateAgentId,
                candidateAgentName: normalized.candidateAgentName,
                source: "coordinator",
              },
            };
          } else {
            const candidateCoverage =
              candidateResult.status === "ready"
                ? candidateResult.toolCoverage
                : null;
            let policy;
            try {
              if (typeof invokeRegisteredModelPolicy !== "function") {
                throw new Error("Model policy resolver is unavailable.");
              }
              policy = readToolResultValue(await invokeRegisteredModelPolicy({
                input: {
                  domain: normalized.domain,
                  complexity: normalized.complexity,
                  ...(Array.isArray(normalized.excludeModels)
                    && normalized.excludeModels.length
                    ? {
                      excludeModels: normalized.excludeModels.flatMap((model) =>
                        isRecord(model)
                        && typeof model.vendor === "string"
                        && typeof model.id === "string"
                          ? [{ vendor: model.vendor, id: model.id }]
                          : []),
                    }
                    : {}),
                },
              }));
            } catch (error) {
              const caught = normalizeError(error);
              result = {
                status: "blocked",
                requestId,
                dispatchKey: normalized.dispatchKey,
                reason: "policy-unavailable",
                policy: {
                  domain: normalized.domain,
                  message: caught.message,
                },
                catalog: candidateResult.catalog,
                toolCoverage: candidateCoverage,
                attribution: {
                  domain: normalized.domain,
                  candidateAgentId: normalized.candidateAgentId,
                  candidateAgentName: normalized.candidateAgentName,
                  source: "coordinator",
                },
              };
            }
            if (policy) {
              const normalizedComplexity = normalizeComplexity(normalized.complexity);
              const hasModelArgument =
                typeof policy.modelArgument === "string"
                && policy.modelArgument.length > 0;
              const inventoryUnavailable =
                policy.disabled !== true
                && typeof policy.inventoryStatus === "string"
                && ["unavailable", "pending"].includes(policy.inventoryStatus)
                && !hasModelArgument;
              const liveInventoryNoEligibleRoute =
                policy.disabled !== true
                && typeof policy.inventoryStatus === "string"
                && ["loaded", "cached-fresh"].includes(policy.inventoryStatus)
                && policy.eligible === false
                && !hasModelArgument;
              const effectivePolicy = { ...policy };
              if (inventoryUnavailable) {
                delete effectivePolicy.modelId;
                delete effectivePolicy.vendor;
                delete effectivePolicy.modelName;
                delete effectivePolicy.modelArgument;
                if (Array.isArray(effectivePolicy.candidates)) {
                  effectivePolicy.candidates = [];
                }
              }
              result = liveInventoryNoEligibleRoute ? {
                status: "blocked",
                requestId,
                dispatchKey: normalized.dispatchKey,
                reason: "no-eligible-model",
                policy: effectivePolicy,
                catalog: candidateResult.catalog,
                toolCoverage: candidateCoverage,
                attribution: {
                  domain: normalized.domain,
                  candidateAgentId: normalized.candidateAgentId,
                  candidateAgentName: normalized.candidateAgentName,
                  source: "coordinator",
                },
                purpose: normalized.purpose,
                planningMode: normalized.planningMode,
                ...(normalized.planId ? { planId: normalized.planId } : {}),
                ...(normalized.planFingerprint
                  ? { planFingerprint: normalized.planFingerprint }
                  : {}),
              } : {
                status: "ready",
                requestId,
                dispatchKey: normalized.dispatchKey,
                domain: normalized.domain,
                complexity: normalized.complexity,
                complexityTotal: complexityTotal(normalizedComplexity ?? {
                  scope: 0,
                  dependencies: 0,
                  uncertainty: 0,
                  consequences: 0,
                  verification: 0,
                  confidence: 1,
                }),
                candidateAgentId: normalized.candidateAgentId,
                candidateAgentName: normalized.candidateAgentName,
                ...(normalized.reviewPhase ? { reviewPhase: normalized.reviewPhase } : {}),
                policy: effectivePolicy,
                catalog: candidateResult.catalog,
                toolCoverage: candidateCoverage,
                invocation: candidateResult.invocation,
                attribution: {
                  domain: normalized.domain,
                  complexity: normalized.complexity,
                  candidateAgentId: normalized.candidateAgentId,
                  candidateAgentName: normalized.candidateAgentName,
                  source: "coordinator",
                },
                ...(inventoryUnavailable
                  ? {
                    modelOmissionReason: "inventory-unavailable-selected-chat",
                    selectionDegraded: true,
                    selectionMatrixApplied: false,
                    selectionMode: "selected-chat-fallback",
                    diagnostics: {
                      modelSelection: "degraded-non-matrix",
                      inventoryStatus: policy.inventoryStatus,
                    ...(policy.inventoryStatus === "pending"
                      ? { inventoryState: "PENDING_LATE_ALLOWED", lateAllowed: true }
                      : {}),
                    },
                  }
                  : hasModelArgument
                    ? {
                      modelArgument: policy.modelArgument,
                      selectionMatrixApplied: policy.selectionMatrixApplied !== false,
                      selectionMode: policy.selectionMode ?? "routing-matrix",
                      selectionDegraded: policy.selectionDegraded === true,
                      ...(policy.selectionLabel
                        ? { selectionLabel: policy.selectionLabel }
                        : {}),
                      ...(policy.selectionReason
                        ? { selectionReason: policy.selectionReason }
                        : {}),
                    }
                    : {
                    modelOmissionReason: policy.disabled === true
                      ? "policy-disabled"
                      : policy.eligible === false
                        ? "no-eligible-model"
                        : "model-argument-unavailable",
                    }),
              };
              // Ranking may drift between preflight and execution as evidence
              // arrives; execution reuses the approved route while that model
              // is still an eligible candidate.
              reuseApprovedRoute(store, normalized, result);
              const approvalFailure = validatePreparationApproval(store, normalized, result);
              if (approvalFailure) {
                result = {
                  status: "blocked",
                  requestId,
                  dispatchKey: normalized.dispatchKey,
                  reason: approvalFailure,
                  ...(approvalFailure === "preflight-plan-reference-conflict"
                    ? {
                      nextAction:
                        "Prepare the exact plan with purpose=planning and the same planId, planFingerprint, and planningMode; require status=ready before retrying Preflight.",
                      planReference: {
                        planId: normalized.planId,
                        planFingerprint: normalized.planFingerprint,
                        registeredPlanningPreparation: false,
                      },
                    }
                    : {}),
                  purpose: normalized.purpose,
                  planningMode: normalized.planningMode,
                  candidateAgentId: normalized.candidateAgentId,
                  candidateAgentName: normalized.candidateAgentName,
                };
              } else {
                const liveVerified = policy.inventoryStatus === "loaded"
                  || policy.inventoryStatus === "cached-fresh";
                result.modelIdentityEvidence = {
                  requested: result.modelArgument ?? null,
                  liveVerified,
                  resolved: null,
                  proofSource: "coordinator-input",
                };
                result.routeFingerprint = dispatchRouteFingerprint(result);
                result.purpose = normalized.purpose;
                result.planningMode = normalized.planningMode;
                if (normalized.planId) result.planId = normalized.planId;
                if (normalized.planFingerprint) {
                  result.planFingerprint = normalized.planFingerprint;
                }
                if (normalized.preflightApprovalRequestId) {
                  result.preflightApprovalRequestId =
                    normalized.preflightApprovalRequestId;
                }
                if (normalized.workerCompletionRequestId) {
                  result.workerCompletionRequestId =
                    normalized.workerCompletionRequestId;
                }
                if (normalized.workerResultHash) {
                  result.workerResultHash = normalized.workerResultHash;
                }
              }
            }
          }
          if (!result) {
            result = {
              status: "blocked",
              requestId,
              dispatchKey: normalized.dispatchKey,
              reason: "policy-unavailable",
            };
          }
          const candidateRecord = candidateResult.status === "ready"
            ? isRecord(candidateResult.candidate)
              ? candidateResult.candidate
              : null
            : null;
          const candidateModelPolicyDomain =
            candidateRecord
            && "modelPolicyDomain" in candidateRecord
            && typeof candidateRecord.modelPolicyDomain === "string"
              ? candidateRecord.modelPolicyDomain
              : null;
          if (candidateModelPolicyDomain
            && candidateModelPolicyDomain !== normalized.domain) {
            result.diagnostics = {
              ...(result.diagnostics ?? {}),
              candidateDomainMismatch: true,
            };
          }
          store.preparations[requestId] = {
            input: normalized,
            inputFingerprint,
            result: isRecord(result) ? result : {},
          };
          const entries = Object.entries(store.preparations);
          if (entries.length > 200) {
            store.preparations = Object.fromEntries(entries.slice(-200));
          }
          await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
          return createLanguageModelToolResult(result);
        });
        return result;
      },
    });

    const invokePreparedTool = vscode.lm.registerTool("aroInvokePreparedDispatch", {
      async invoke(
        { input, toolInvocationToken }: vscode.LanguageModelToolInvocationOptions<DispatchInvokeToolInput>,
        token: vscode.CancellationToken,
      ) {
        if (!input || typeof input !== "object" || Array.isArray(input)
          || typeof input.requestId !== "string"
          || !input.requestId.trim()
          || typeof input.prompt !== "string"
          || !input.prompt.trim()
          || input.prompt.length > 100000
          || typeof input.description !== "string"
          || !input.description.trim()
          || input.description.length > 200
          || Object.keys(input).some((key) =>
            !["requestId", "prompt", "description"].includes(key))) {
          return createLanguageModelToolResult({
            status: "blocked",
            reason: "invalid-input",
          });
        }
        return enqueueDispatchCoordinatorTransaction(async () => {
          const requestId = input.requestId.trim();
          const store = readDispatchCoordinatorStore(
            context.workspaceState.get(DISPATCH_COORDINATOR_KEY),
          );
          const preparation = store.preparations[requestId];
          if (!preparation || preparation.result?.status !== "ready") {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "request-id-not-prepared",
              requestId,
            });
          }
          if (isAroCoordinatorIdentity(
            preparation.input?.candidateAgentId,
            preparation.input?.candidateAgentName,
          )) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "coordinator-self-dispatch-not-allowed",
              requestId,
            });
          }
          if (preparation.hostInvocation) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "prepared-dispatch-already-invoked",
              requestId,
              invocationState: preparation.hostInvocation.state,
            });
          }
          const hostTool = Array.isArray(vscode.lm.tools)
            ? vscode.lm.tools.find((tool) => tool?.name === "runSubagent")
            : null;
          if (!hostTool || typeof vscode.lm.invokeTool !== "function") {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "host-subagent-tool-unavailable",
              requestId,
              requiredTool: "runSubagent",
            });
          }

          preparation.hostInvocation = {
            state: "invoking",
            startedAt: new Date().toISOString(),
            hostToolName: "runSubagent",
          };
          await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);

          const invocation = isRecord(preparation.result.invocation)
            ? preparation.result.invocation
            : null;
          const hostInput: {
            prompt: string;
            description: string;
            agentName: string;
            model?: string;
          } = {
            prompt: `${input.prompt.trim()}

[Aro routing contract] Aro is the sole dispatcher. Perform this assignment directly. Never invoke an agent, subagent, task, delegation, handoff, or parallel-worker tool and never create a nested agent. If a required capability is missing, stop and return REROUTE to Aro with partial evidence.`,
            description: input.description.trim(),
            agentName: typeof invocation?.candidateAgentName === "string"
              ? invocation.candidateAgentName
              : typeof preparation.input?.candidateAgentName === "string"
                ? preparation.input.candidateAgentName
                : "Aro",
          };
          if (typeof preparation.result.modelArgument === "string"
            && preparation.result.modelArgument) {
            hostInput.model = preparation.result.modelArgument;
          }
          let hostResult;
          try {
            const invocationOptions: vscode.LanguageModelToolInvocationOptions<typeof hostInput> = {
              input: hostInput,
              toolInvocationToken,
            };
            hostResult = await vscode.lm.invokeTool(
              "runSubagent",
              invocationOptions,
              token,
            );
          } catch (error) {
            const caught = normalizeError(error);
            const typedPreStart = classifyTypedHostPreStartFailure(
              error,
              preparation,
            );
            preparation.hostInvocation = {
              ...preparation.hostInvocation,
              state: "failed",
              completedAt: new Date().toISOString(),
              reason: typedPreStart
                ? "typed-host-pre-start-failure"
                : "host-invocation-failed",
              message: caught.message,
              ...(typedPreStart ? typedPreStart : {}),
            };
            await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
            if (typedPreStart) {
              return createLanguageModelToolResult({
                status: "blocked",
                requestId,
                ...typedPreStart,
                error: caught.message,
              });
            }
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "host-invocation-failed",
              requestId,
              error: caught.message,
            });
          }
          const typedPreStart = readTypedHostPreStartResult(
            hostResult,
            preparation,
          );
          if (typedPreStart) {
            preparation.hostInvocation = {
              ...preparation.hostInvocation,
              state: "failed",
              completedAt: new Date().toISOString(),
              ...typedPreStart,
            };
            await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
            return createLanguageModelToolResult({
              status: "blocked",
              requestId,
              ...typedPreStart,
            });
          }
          if (!Array.isArray(hostResult?.content) || hostResult.content.length === 0) {
            preparation.hostInvocation = {
              ...preparation.hostInvocation,
              state: "failed",
              completedAt: new Date().toISOString(),
              reason: "invocation-result-unavailable",
            };
            await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invocation-result-unavailable",
              requestId,
            });
          }
          preparation.hostInvocation = {
            ...preparation.hostInvocation,
            state: "completed",
            completedAt: new Date().toISOString(),
          };
          await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
          return hostResult;
        });
      },
    });

    const completeTool = vscode.lm.registerTool("aroCompleteDispatch", {
      async invoke({ input }: vscode.LanguageModelToolInvocationOptions<DispatchCompleteToolInput>) {
        return enqueueDispatchCoordinatorTransaction(async () => {
          if (!input || typeof input !== "object" || Array.isArray(input)
            || typeof input.requestId !== "string"
            || typeof input.type !== "string"
            || !DISPATCH_COMPLETION_TYPES.includes(input.type)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-input",
            });
          }
          const store = readDispatchCoordinatorStore(
            context.workspaceState.get(DISPATCH_COORDINATOR_KEY),
          );
          const preparation = store.preparations[input.requestId];
          if (!preparation || preparation.result?.status !== "ready") {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "request-id-not-prepared",
              requestId: input.requestId,
            });
          }
          const prepared = preparation.input;
          const preparedResult = preparation.result;
          if (!prepared) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "request-id-preparation-unavailable",
              requestId: input.requestId,
            });
          }
          const allowedRouting = new Set([
            "requestId", "type", "outcome",
            "confidence", "causeClasses",
            "invocationReturnAttestation", "workerResultHash",
            "validatedOutcomeScore", "validatedOutcomeConfidence",
          ]);
          const allowedJudge = new Set([
            "requestId", "type", "reviewPhase", "verdict", "confidence",
            "quality", "qualityConfidence",
            "latencyMs", "revisionCount", "isConverged", "evidenceCompleteness",
            "defectCategories", "scopeViolations", "consistencyScore",
            "acceptanceCriteriaMet", "judgedAgentId", "judgedAgentName",
            "invocationReturnAttestation", "workerResultHash", "causeClasses",
            "modelCapabilityEvidence", "planId", "planFingerprint",
            "approvedWorkerAgentId", "approvedWorkerAgentName",
            "approvedModelRouteFingerprint",
          ]);
          const allowed = input.type === "routing" ? allowedRouting : allowedJudge;
          if (Object.keys(input).some((key) => !allowed.has(key))) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "unsupported-completion-field",
              requestId: input.requestId,
              unsupportedFields: Object.keys(input).filter((key) => !allowed.has(key)),
              completionType: allowed === allowedRouting ? "routing" : "judge",
            });
          }
          const expectedCompletionType = prepared.purpose === "preflight"
            || prepared.purpose === "final"
            ? "judge"
            : "routing";
          if (input.type !== expectedCompletionType) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "completion-purpose-conflict",
              requestId: input.requestId,
              preparedPurpose: prepared.purpose,
              expectedCompletionType,
              actualCompletionType: input.type,
            });
          }
          if (prepared.purpose === "planning"
            && (input.reviewPhase !== undefined
              || input.planId !== undefined
              || input.planFingerprint !== undefined
              || input.approvedWorkerAgentId !== undefined
              || input.approvedWorkerAgentName !== undefined
              || input.approvedModelRouteFingerprint !== undefined)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "unsupported-planning-completion-field",
              requestId: input.requestId,
              preparedPurpose: prepared.purpose,
              unsupportedFields: Object.keys(input).filter((key) =>
                ["reviewPhase", "planId", "planFingerprint",
                  "approvedWorkerAgentId", "approvedWorkerAgentName",
                  "approvedModelRouteFingerprint"].includes(key)),
            });
          }
          if (typeof input.invocationReturnAttestation !== "string"
            || !INVOCATION_RETURN_ATTESTATIONS.includes(input.invocationReturnAttestation)
            || typeof input.workerResultHash !== "string"
            || !/^[a-f0-9]{64}$/i.test(input.workerResultHash)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invocation-return-attestation-required",
              requestId: input.requestId,
              attestationSource: "Aro coordinator input; not host-observed invocation proof",
            });
          }
          if (input.type === "routing"
            && input.confidence !== undefined
            && typeof input.confidence === "string"
            && !["low", "medium", "high"].includes(input.confidence)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-confidence",
              requestId: input.requestId,
            });
          }
          const reviewPhase = input.reviewPhase === undefined
            ? prepared.reviewPhase
            : input.reviewPhase;
          if (prepared.reviewPhase && reviewPhase !== prepared.reviewPhase) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "review-phase-conflict",
              requestId: input.requestId,
            });
          }
          if (reviewPhase !== undefined
            && typeof reviewPhase === "string"
            && !["preflight", "final"].includes(reviewPhase)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-review-phase",
              requestId: input.requestId,
            });
          }
          if (input.type === "judge" && !reviewPhase) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "missing-review-phase",
              requestId: input.requestId,
            });
          }
          const causeClasses = normalizeCauseClasses(input.causeClasses ?? []);
          const modelCapabilityEvidence = normalizeModelCapabilityEvidence(
            input.modelCapabilityEvidence,
          );
          // Numeric quality is optional, but never partial, out of range, or
          // accepted outside execution results and final review.
          const invalidScore = (
            value: unknown,
            confidence: unknown,
            permitted: boolean,
          ) =>
            (value !== undefined || confidence !== undefined)
            && (!permitted || !normalizeSignal(value, confidence));
          if (invalidScore(input.quality, input.qualityConfidence,
            prepared.purpose === "final")
            || invalidScore(input.validatedOutcomeScore, input.validatedOutcomeConfidence,
              prepared.purpose === "execution")) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-quality-score",
              requestId: input.requestId,
            });
          }
          if (causeClasses === null || modelCapabilityEvidence === null
            || (input.causeClasses?.length && input.causeClasses.some(
              (cause) => !JUDGE_CAUSE_CLASSES.includes(cause),
            ))) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-verdict-cause",
              requestId: input.requestId,
            });
          }
          if (preparation.hostInvocation?.state !== "completed") {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "prepared-dispatch-not-invoked",
              requestId: input.requestId,
              invocationState: preparation.hostInvocation?.state ?? "not-started",
            });
          }
          if (prepared.purpose === "final"
            && (input.type !== "judge" || reviewPhase !== "final"
              || !prepared.workerCompletionRequestId
              || !prepared.workerResultHash)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "worker-completion-link-required",
              requestId: input.requestId,
            });
          }
          const isPreflightApproval = input.type === "judge"
            && reviewPhase === "preflight"
            && input.verdict === "approved";
          const preflightPlanFingerprint = normalizePlanFingerprint(
            input.planFingerprint,
          );
          if (isPreflightApproval
            && (input.planId !== prepared.planId
              || preflightPlanFingerprint !== prepared.planFingerprint
              || typeof input.approvedWorkerAgentId !== "string"
              || typeof input.approvedWorkerAgentName !== "string"
              || !/^[a-f0-9]{64}$/i.test(
                input.approvedModelRouteFingerprint ?? "",
              ))) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "preflight-approval-reference-required",
              requestId: input.requestId,
            });
          }
          const approvedModelRouteFingerprint =
            typeof input.approvedModelRouteFingerprint === "string"
              ? input.approvedModelRouteFingerprint.toLowerCase()
              : null;
          let finalCompletionLinkage = null;
          if (prepared.purpose === "final") {
            const workerCompletion = findRecordedCompletion(
              store,
              typeof prepared.workerCompletionRequestId === "string"
                ? prepared.workerCompletionRequestId
                : "",
              "routing",
              "",
            );
            const approvalRecord = findRecordedCompletion(
              store,
              typeof workerCompletion?.preflightApprovalRequestId === "string"
                ? workerCompletion.preflightApprovalRequestId
                : "",
              "judge",
              "preflight",
            )?.approval;
            const approval = isRecord(approvalRecord) ? approvalRecord : null;
            const workerResultHash = normalizeWorkerResultHash(input.workerResultHash);
            if (workerResultHash !== prepared.workerResultHash
              || workerCompletion?.workerResultHash !== workerResultHash
              || workerCompletion?.purpose !== "execution"
              || approval?.verdict !== "approved"
              || workerCompletion?.planId !== approval.planId
              || workerCompletion?.planFingerprint !== approval.planFingerprint
              || workerCompletion?.workerAgentId !== approval.approvedWorkerAgentId
              || workerCompletion?.workerAgentName !== approval.approvedWorkerAgentName
              || workerCompletion?.workerRouteFingerprint
                !== approval.approvedModelRouteFingerprint) {
              return createLanguageModelToolResult({
                status: "blocked",
                reason: "worker-completion-link-conflict",
                requestId: input.requestId,
              });
            }
            finalCompletionLinkage = {
              workerCompletionRequestId: prepared.workerCompletionRequestId,
              workerResultHash,
              planId: approval.planId,
              planFingerprint: approval.planFingerprint,
              preflightApprovalRequestId:
                workerCompletion.preflightApprovalRequestId,
              workerAgentId: workerCompletion.workerAgentId,
              workerAgentName: workerCompletion.workerAgentName,
              workerRouteFingerprint: workerCompletion.workerRouteFingerprint,
            };
          }

          const completionKey = `${input.requestId}|${input.type}|${reviewPhase ?? ""}`;
          const modelAttribution = resolveDispatchModelAttribution({
            policy: preparedResult.policy,
            modelArgument: preparedResult.modelArgument,
          });
          let canonicalRecord;
          let current;
          let currentGlobal: JsonRecord[] = [];
          if (input.type === "routing") {
            canonicalRecord = normalizeRoutingRecord({
              timestamp: new Date().toISOString(),
              requestId: input.requestId,
              domain: prepared.domain,
              complexity: prepared.complexity,
              agentId: prepared.candidateAgentId,
              workerName: prepared.candidateAgentName,
              outcome: input.outcome,
              validatedOutcomeScore: input.validatedOutcomeScore,
              validatedOutcomeConfidence: input.validatedOutcomeConfidence,
              ...modelAttribution,
            });
            if (typeof input.outcome !== "string"
              || !["approved", "needs_revision", "rejected", "needs_input"].includes(input.outcome)) {
              canonicalRecord = null;
            }
            current = normalizeRoutingHistory(
              context.workspaceState.get(ROUTING_HISTORY_KEY, []),
            );
          } else {
            const contextRecord = normalizeJudgeContextRecord({
              requestId: input.requestId,
              timestamp: new Date().toISOString(),
              domain: prepared.domain,
              complexity: prepared.complexity,
              judgedAgentId: input.judgedAgentId,
              judgedAgentName: input.judgedAgentName,
              judgeId: prepared.candidateAgentId,
              judgeName: prepared.candidateAgentName,
              requestedModelId: modelAttribution.requestedModelId,
              requestedModelVerifiedId: modelAttribution.requestedModelVerifiedId,
              requestedModelVendor: modelAttribution.requestedModelVendor,
              requestedModelArgument: modelAttribution.requestedModelArgument,
              requestedModelVerified: modelAttribution.requestedModelVerified,
              resolvedModelVerified: modelAttribution.resolvedModelVerified,
            });
            canonicalRecord = normalizeJudgeVerdictRecord({
              ...input,
              requestId: input.requestId,
              reviewPhase,
              timestamp: new Date().toISOString(),
              agentId: prepared.candidateAgentId,
              workerName: prepared.candidateAgentName,
              judgeId: prepared.candidateAgentId,
              judgeName: prepared.candidateAgentName,
              judgedAgentId: input.judgedAgentId,
              judgedAgentName: input.judgedAgentName,
              causeClasses,
              modelCapabilityEvidence,
              ...(finalCompletionLinkage ?? {}),
            }, contextRecord);
            current = normalizeJudgeVerdictHistory(
              context.workspaceState.get(JUDGE_VERDICTS_KEY, []),
            );
            currentGlobal = normalizeJudgeVerdictHistory(
              context.globalState.get(JUDGE_VERDICTS_GLOBAL_KEY, []),
            );
          }
          if (!canonicalRecord) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-completion",
              requestId: input.requestId,
            });
          }

          const expectedCanonicalFingerprint = completionFingerprint(canonicalRecord);
          const routingCompletionLinkage = input.type === "routing"
            ? {
              purpose: prepared.purpose,
              ...(prepared.planId ? { planId: prepared.planId } : {}),
              ...(prepared.planFingerprint
                ? { planFingerprint: prepared.planFingerprint }
                : {}),
              ...(prepared.preflightApprovalRequestId
                ? {
                  preflightApprovalRequestId:
                    prepared.preflightApprovalRequestId,
                }
                : {}),
              workerAgentId: prepared.candidateAgentId,
              workerAgentName: prepared.candidateAgentName,
              workerRouteFingerprint:
                dispatchRouteFingerprint(preparedResult),
            }
            : null;
          const expectedFingerprint = stableJsonFingerprint({
            recordFingerprint: expectedCanonicalFingerprint,
            invocationReturnAttestation: input.invocationReturnAttestation,
            workerResultHash: input.workerResultHash.toLowerCase(),
            causeClasses,
            modelCapabilityEvidence,
            ...(finalCompletionLinkage ?? {}),
            ...(isPreflightApproval ? {
              planId: input.planId,
              planFingerprint: preflightPlanFingerprint,
              approvedWorkerAgentId: input.approvedWorkerAgentId,
              approvedWorkerAgentName: input.approvedWorkerAgentName,
              approvedModelRouteFingerprint:
                approvedModelRouteFingerprint ?? "",
            } : {}),
            ...(routingCompletionLinkage ?? {}),
          });
          const existingCompletion = store.completions[completionKey];
          if (existingCompletion) {
            const exact = existingCompletion.fingerprint === expectedFingerprint;
            return createLanguageModelToolResult({
              status: exact ? "recorded" : "blocked",
              recorded: exact,
              duplicate: exact,
              reason: exact ? "exact-duplicate" : "completion-conflict",
              requestId: input.requestId,
              type: input.type,
              ...(reviewPhase ? { reviewPhase } : {}),
            });
          }

          const existingCanonical = input.type === "routing"
            ? current.find((record) => record.requestId === input.requestId)
            : [...current, ...currentGlobal].find((record) =>
              record.requestId === input.requestId
              && record.reviewPhase === reviewPhase,
            );
          let existingCanonicalDuplicate = false;
          if (existingCanonical) {
            const exact = completionFingerprint(existingCanonical)
              === expectedCanonicalFingerprint;
            if (!exact) {
              return createLanguageModelToolResult({
                status: "blocked",
                recorded: false,
                reason: "completion-conflict",
                requestId: input.requestId,
              });
            }
            existingCanonicalDuplicate = true;
          }

          if (input.type === "routing") {
            if (!existingCanonical) {
              await context.workspaceState.update(
                ROUTING_HISTORY_KEY,
                [...current, canonicalRecord].slice(-100),
              );
              routingInsightsState?.refresh?.();
              routingHealthState?.refresh?.();
            }
          } else {
            const contextRecords = context.workspaceState.get(JUDGE_CONTEXT_KEY, []);
            const existingContext = getJudgeContextByRequestId(
              contextRecords,
              input.requestId,
            );
            if (!existingContext) {
              const nextContext = [...contextRecords, normalizeJudgeContextRecord({
                requestId: input.requestId,
                timestamp: canonicalRecord.timestamp,
                domain: prepared.domain,
                complexity: prepared.complexity,
                judgedAgentId: input.judgedAgentId,
                judgedAgentName: input.judgedAgentName,
                judgeId: prepared.candidateAgentId,
                judgeName: prepared.candidateAgentName,
                requestedModelId: modelAttribution.requestedModelId,
                requestedModelVerifiedId: modelAttribution.requestedModelVerifiedId,
                requestedModelVendor: modelAttribution.requestedModelVendor,
                requestedModelArgument: modelAttribution.requestedModelArgument,
                requestedModelVerified: modelAttribution.requestedModelVerified,
                resolvedModelVerified: modelAttribution.resolvedModelVerified,
              })].slice(-100);
              await context.workspaceState.update(JUDGE_CONTEXT_KEY, nextContext);
            }
            if (!existingCanonical) {
              const nextWorkspace = [...current, canonicalRecord].slice(-100);
              await context.workspaceState.update(JUDGE_VERDICTS_KEY, nextWorkspace);
              await context.globalState.update(
                JUDGE_VERDICTS_GLOBAL_KEY,
                [...currentGlobal, canonicalRecord].slice(-100),
              );
              judgeMetricsState?.refresh?.();
            }
          }
          store.completions[completionKey] = {
            fingerprint: expectedFingerprint,
            invocationReturnAttestation: input.invocationReturnAttestation,
            workerResultHash: input.workerResultHash.toLowerCase(),
            causeClasses,
            modelCapabilityEvidence,
            ...(routingCompletionLinkage ?? {}),
            ...(finalCompletionLinkage ?? {}),
            ...(isPreflightApproval
              ? {
                approval: {
                  verdict: "approved",
                  planId: input.planId,
                  planFingerprint: preflightPlanFingerprint,
                  approvedWorkerAgentId: input.approvedWorkerAgentId,
                  approvedWorkerAgentName: input.approvedWorkerAgentName,
                  approvedModelRouteFingerprint:
                    approvedModelRouteFingerprint ?? "",
                },
              }
              : {}),
            result: {
              requestId: input.requestId,
              type: input.type,
              recorded: true,
              ...(reviewPhase ? { reviewPhase } : {}),
            },
          };
          const completionEntries = Object.entries(store.completions);
          if (completionEntries.length > 500) {
            store.completions = Object.fromEntries(completionEntries.slice(-500));
          }
          await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
          await recordQualityEvidence(input, preparation, preparedResult, finalCompletionLinkage);
          return createLanguageModelToolResult({
            status: "recorded",
            recorded: true,
            duplicate: existingCanonicalDuplicate,
            reason: existingCanonicalDuplicate ? "exact-duplicate" : "recorded",
            requestId: input.requestId,
            type: input.type,
            ...(reviewPhase ? { reviewPhase } : {}),
            attribution: {
              domain: prepared.domain,
              complexity: prepared.complexity,
              candidateAgentId: prepared.candidateAgentId,
              candidateAgentName: prepared.candidateAgentName,
              modelRequested: Boolean(modelAttribution.requestedModelId),
              requestedModelId: modelAttribution.requestedModelId,
              requestedModelVendor: modelAttribution.requestedModelVendor,
              requestedModelArgument: modelAttribution.requestedModelArgument,
              requestedModelVerified: modelAttribution.requestedModelVerified,
              resolvedModelVerified: modelAttribution.resolvedModelVerified,
              selectionMode: preparedResult.selectionMode ?? (
                preparedResult.modelArgument ? "routing-matrix" : "selected-chat"
              ),
              selectionDegraded: preparedResult.selectionDegraded === true,
              ...(preparedResult.modelOmissionReason
                ? { modelOmissionReason: preparedResult.modelOmissionReason }
                : {}),
            },
          });
        });
      },
    });
    return vscode.Disposable
      ? vscode.Disposable.from(prepareTool, invokePreparedTool, completeTool)
      : {
        dispose() {
          prepareTool.dispose?.();
          invokePreparedTool.dispose?.();
          completeTool.dispose?.();
        },
      };
  }

  // Routing rank and quality score are reported separately; an unscored model
  // keeps a null score.
  function modelScoreEvidence(rankBasis: unknown, candidate: JsonRecord): JsonRecord {
    const learnedQuality = isRecord(candidate.learnedQuality)
      ? candidate.learnedQuality
      : null;
    return {
      rankBasis,
      rank: candidate.rank ?? null,
      rankOf: candidate.rankOf ?? null,
      qualityScore: candidate.qualityScore ?? null,
      confidence: candidate.confidence ?? "none",
      evidenceState: candidate.evidenceState ?? "unavailable",
      evaluatedAt: candidate.evaluatedAt ?? null,
      ...(typeof learnedQuality?.support === "string"
        ? {
          learnedQuality: learnedQuality.quality,
          learnedConfidence: learnedQuality.confidence,
          learnedSupport: learnedQuality.support,
        }
        : {}),
    };
  }

  function registerModelPolicyTool() {
    const provider = {
      prepareInvocation({ input }: vscode.LanguageModelToolInvocationOptions<PolicyToolInput>) {
        return {
          invocationMessage: `Reading model policy for ${input.domain ?? "system"}`,
        };
      },
      async invoke(
        { input }: vscode.LanguageModelToolInvocationOptions<PolicyToolInput>,
      ): Promise<vscode.LanguageModelToolResult> {
        const excludeModels = input.excludeModels ?? [];
        if (!Array.isArray(excludeModels)
          || excludeModels.length > 100
          || excludeModels.some((model) =>
            !model
            || typeof model.vendor !== "string"
            || model.vendor.length < 1
            || model.vendor.length > 300
            || typeof model.id !== "string"
            || model.id.length < 1
            || model.id.length > 300)) {
          throw new Error("excludeModels must contain at most 100 exact vendor/id pairs.");
        }
        const complexity = input.complexity === undefined
          ? null
          : normalizeComplexity(input.complexity);
        if (input.complexity !== undefined && !complexity) {
          throw new Error(
            "complexity needs scope, dependencies, uncertainty, consequences and verification (integers 0-20) plus confidence (0-1).",
          );
        }
        const qualityEvidence = readQualityEvidence();

        if (input.domain !== undefined && input.domain !== null
          && input.domain !== "" && !resolveModelPolicyDomain(input.domain)) {
          throw new Error("Model-policy domain must exactly match the canonical registry.");
        }
        const policy = getModelPolicy();
        if (!isModelPolicyEnabled(policy)) {
          return createLanguageModelToolResult({
            domain: resolvePolicyDomain(input.domain),
            configured: false,
            eligible: false,
            disabled: true,
            reason: "Routing Matrix is disabled; use the selected Chat model.",
            candidates: [],
            moreCandidatesAvailable: false,
          });
        }
        let inventory = readCurrentModelInventorySnapshot(
          context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
        );
        if (!(inventory.inventoryStatus === "cached-fresh"
          && inventory.modelsSource === "live"
          && Array.isArray(inventory.models))) {
          const unavailableMetadata = {
            domain: resolvePolicyDomain(input.domain),
            configured: false,
            eligible: false,
            inventoryStatus: inventory.inventoryStatus,
            inventoryAgeMs: inventory.inventoryAgeMs,
            ...(inventory.inventoryCheckedAt
              ? { inventoryCheckedAt: inventory.inventoryCheckedAt }
              : {}),
            ...(inventory.inventoryStatus === "pending"
              ? {
                inventoryState: "PENDING_LATE_ALLOWED",
                lateAllowed: true,
              }
              : inventory.inventoryState === "REJECTED"
                ? { inventoryState: "REJECTED", rejected: true }
                : {}),
            reason: inventory.reason,
            candidates: [],
            moreCandidatesAvailable: false,
          };
          const configured = resolveConfiguredMatrixAssignment({
            policy,
            target: {
              domain: resolvePolicyDomain(input.domain),
              complexity,
              workspacePolicy: isRecord(policy) ? policy.workspacePolicy : null,
            },
            qualityEvidence,
            capabilities: getModelCapabilities(),
            evaluationRecords: getDomainScoreRecords(),
            excludeModels,
          });
          if (configured.eligible) {
            const configuredCandidates = Array.isArray(configured.candidates)
              ? configured.candidates
              : [];
            const firstCandidate = configuredCandidates.find((candidate) =>
              isRecord(candidate));
            const selected: JsonRecord = firstCandidate
              ? firstCandidate
              : configured;
            const modelArgument = getAgentModelArgument(selected);
            const capabilityDerived = configured.source === "auto";
            return createLanguageModelToolResult({
              ...unavailableMetadata,
              configured: true,
              eligible: true,
              source: configured.source,
              modelId: selected.id,
              vendor: selected.vendor,
              modelName: selected.name ?? selected.id,
              modelArgument,
              candidates: configuredCandidates.flatMap((candidate) =>
                isRecord(candidate)
                  ? [{
                    ...candidate,
                    modelArgument: getAgentModelArgument(candidate),
                    eligible: true,
                  }]
                  : []),
              moreCandidatesAvailable: configuredCandidates.length > 1,
              rankBasis: configured.rankBasis,
              resolverEvidence: modelScoreEvidence(configured.rankBasis, selected),
              selectionLabel: "configured-unverified",
              selectionReason: inventory.inventoryStatus === "pending"
                ? capabilityDerived
                  ? "liveInventoryPending-exactCapability"
                  : "liveInventoryPending"
                : capabilityDerived
                  ? "liveInventoryUnavailable-exactCapability"
                  : "liveInventoryUnavailable",
              selectionMatrixApplied: !capabilityDerived,
              selectionMode: capabilityDerived
                ? "capability-matrix"
                : "configured-matrix",
              selectionDegraded: true,
              requestedModelVerified: false,
              resolvedModelVerified: false,
              ...(inventory.inventoryStatus === "pending"
                ? {
                  inventoryState: "PENDING_LATE_ALLOWED",
                  lateAllowed: true,
                }
                : {}),
            });
          }
          return createLanguageModelToolResult({
            ...unavailableMetadata,
          });
        }
        const available: readonly (ModelIdentity | ModelInventoryRecord)[] =
          Array.isArray(inventory.models) ? inventory.models : [];
        const inventoryMetadata = {
          inventoryStatus: inventory.inventoryStatus,
          inventoryCheckedAt: inventory.inventoryCheckedAt,
          inventoryAgeMs: inventory.inventoryAgeMs,
        };
        const eligibleModels = resolveEffectiveEligibleModels({
          policy,
          workspacePolicy: isRecord(policy)
            ? policy.workspacePolicy
            : null,
          detectedModels: [...available],
        });
        const domain = resolvePolicyDomain(input.domain);
        const excludedIdentities = new Set(excludeModels.map((model) =>
          `${model.vendor.trim().toLowerCase()}\u0000${model.id.trim()}`,
        ));
        const disabledModels = effectiveDisabledModels(
          policy,
          isRecord(policy) ? policy.workspacePolicy : null,
        );
        const routableModels = eligibleModels.filter((model) => {
          if (!isRecord(model)
            || typeof model.vendor !== "string"
            || typeof model.id !== "string") return false;
          if (excludedIdentities.has(`${model.vendor}\u0000${model.id}`)) return false;
          if (!getAgentModelArgument(model)) return false;
          return true;
        });
        const resolved = resolveEffectiveModelAssignment({
          policy,
          target: {
            domain,
            complexity,
            workspacePolicy: isRecord(policy) ? policy.workspacePolicy : null,
          },
          qualityEvidence,
          evaluationRecords: getDomainScoreRecords(),
          eligibleModels: routableModels,
        });
        const excluded = Array.isArray(resolved?.excluded)
          ? resolved.excluded.flatMap((entry) =>
            isRecord(entry)
            && typeof entry.vendor === "string"
            && typeof entry.id === "string"
            && typeof entry.reason === "string"
              ? [{ vendor: entry.vendor, id: entry.id, reason: entry.reason }]
              : [])
          : [];
        const diagnosticPool = new Map<string, unknown>();
        for (const candidate of available) {
          if (!isRecord(candidate)
            || typeof candidate.vendor !== "string"
            || typeof candidate.id !== "string") continue;
          diagnosticPool.set(
            `${candidate.vendor}\u0000${candidate.id}`,
            candidate,
          );
        }
        const routedIdentities = new Set(
          (Array.isArray(resolved?.candidates) ? resolved.candidates : [])
            .flatMap((candidate) =>
              isRecord(candidate)
              && typeof candidate.vendor === "string"
              && typeof candidate.id === "string"
                ? [`${candidate.vendor}\u0000${candidate.id}`]
                : []),
        );
        const candidateDiagnostics = [...diagnosticPool]
          .filter(([identity]) => !routedIdentities.has(identity))
          .map(([identity, candidate]) => {
            if (!isRecord(candidate)
              || typeof candidate.vendor !== "string"
              || typeof candidate.id !== "string") {
              return { vendor: "", id: "", status: "not-detected" };
            }
            const detectedModel = available.find((model) =>
              isRecord(model)
              && model.id === candidate.id
              && model.vendor === candidate.vendor,
            );
            const exclusion = excluded.find((entry) =>
              entry.id === candidate.id && entry.vendor === candidate.vendor);
            const status = !isModelEnabled(candidate, disabledModels)
              ? "disabled-by-policy"
              : !detectedModel
                ? "not-detected"
                : exclusion
                  ? exclusion.reason
                  : excludedIdentities.has(identity)
                    ? "excluded-by-previous-lookup"
                    : !getAgentModelArgument(detectedModel)
                      ? "unsupported-for-agent-routing"
                      : "not-eligible";
            return { vendor: candidate.vendor, id: candidate.id, status };
          });
        const candidateExclusionReason = candidateDiagnostics.length
          ? ` Candidate status: ${candidateDiagnostics.map(({ vendor, id, status }) =>
            `${vendor}/${id}: ${status}`,
          ).join("; ")}.`
          : "";
        if (!resolved || resolved.source === "none") {
          return createLanguageModelToolResult({
            ...inventoryMetadata,
            domain,
            configured: false,
            eligible: false,
            reason: `${resolved?.reason ?? "No eligible model is available for the current policy."}${candidateExclusionReason}`,
            rankBasis: "none",
            resolverEvidence: { rankBasis: "none" },
            candidates: [],
            candidateDiagnostics,
            moreCandidatesAvailable: false,
          });
        }
        const match = available.find((model) =>
          model.id === resolved.id && model.vendor === resolved.vendor,
        );
        if (!match) {
          return createLanguageModelToolResult({
            ...inventoryMetadata,
            domain,
            configured: false,
            eligible: false,
            reason: `No eligible model is available for the current policy.${candidateExclusionReason}`,
            rankBasis: "none",
            resolverEvidence: { rankBasis: "none" },
            candidateDiagnostics,
            moreCandidatesAvailable: false,
          });
        }
        const orderedCandidates = Array.isArray(resolved.candidates)
          ? resolved.candidates.filter((candidate): candidate is JsonRecord =>
            isRecord(candidate))
          : [resolved];
        const selected = orderedCandidates[0] ?? resolved;
        return createLanguageModelToolResult({
          ...inventoryMetadata,
          domain,
          source: resolved.source,
          configured: true,
          eligible: true,
          modelId: selected.id,
          vendor: selected.vendor,
          modelName: selected.name,
          modelArgument: getAgentModelArgument(selected),
          candidates: orderedCandidates.map((candidate) => ({
            ...candidate,
            eligible: true,
            modelArgument: getAgentModelArgument(candidate),
          })),
          moreCandidatesAvailable: orderedCandidates.length > 1,
          rankBasis: resolved.rankBasis,
          resolverEvidence: modelScoreEvidence(resolved.rankBasis, selected),
          ...(excluded.length ? { excludedModels: excluded } : {}),
        });
      },
    };
    invokeRegisteredModelPolicy = async (request) => {
      return provider.invoke({
        input: request.input,
        toolInvocationToken: undefined,
      });
    };
    return vscode.lm.registerTool("aroGetModelPolicy", provider);
  }

  function formatModelCredit(value: unknown): string | null {
    return typeof value === "number" && Number.isFinite(value)
      ? value.toLocaleString(undefined, { maximumFractionDigits: 6 })
      : null;
  }

  function calculateScoreAndRarity(
    rank: unknown,
    rankOf: unknown,
  ): { score: number | null; rarity: string | null } {
    if (typeof rank !== "number" || typeof rankOf !== "number"
      || !Number.isInteger(rank) || !Number.isInteger(rankOf)
      || rank < 1 || rankOf < 1 || rank > rankOf) {
      return { score: null, rarity: null };
    }
    const score = Math.round(rank / rankOf * 100);
    const rarity = score < 20
      ? "poor"
      : score < 40
        ? "common"
        : score < 60
          ? "uncommon"
          : score < 80
            ? "rare"
            : score < 100
              ? "epic"
              : "legendary";
    return { score, rarity };
  }

  async function openAgentCatalog(options: OpenPanelOptions = {}): Promise<void> {
    if (agentCatalogState?.panel) {
      agentCatalogState.filter = typeof options?.filter === "string" ? options.filter : "";
      agentCatalogState.focusAgentId = typeof options?.focus === "string"
        ? options.focus
        : null;
      agentCatalogState.panel.reveal(vscode.ViewColumn.Active);
      agentCatalogState.refresh?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.agentCatalog",
      "Agents",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let availableModels: ModelDisplayRecord[] = [];
    const storedClassifierModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    let classifierModelId = typeof storedClassifierModelId === "string"
      ? storedClassifierModelId
      : "";
    let classifierPrompt = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
      DEFAULT_AGENT_CLASSIFICATION_PROMPT,
    );

    function render() {
      if (!classifierModelId && availableModels.length > 0) {
        const firstModel = availableModels[0];
        if (firstModel) classifierModelId = firstModel.id;
      }
      const modelOptions = availableModels
        .slice()
        .sort((left, right) => `${left.name ?? left.id}`.localeCompare(right.name ?? right.id))
        .map((model) =>
          `<option value="${escapeHtml(model.id)}" ${model.id === classifierModelId ? "selected" : ""}>${escapeHtml(model.name ?? model.id)} (${escapeHtml(model.vendor)})</option>`,
        )
        .join("");
      const filter = agentCatalogState?.filter
        ?? (typeof options?.filter === "string" ? options.filter : "");
      const focusAgentId = agentCatalogState?.focusAgentId
        ?? (typeof options?.focus === "string" ? options.focus : null);
      let classifiedAgents: DiscoveredAgent[] = [];
      try {
        classifiedAgents = applyAgentCatalog(discoverHostAgents());
      } catch {
        classifiedAgents = [];
      }
      if (classifiedAgents.length === 0) {
        const manifest = context.extension?.packageJSON;
        const fallbackAgents = getExtensionChatAgentContributions(manifest).flatMap((entry) => {
          if (typeof entry.path !== "string") return [];
          const agentPath = path.join(context.extensionPath, entry.path);
          let source: string | null = null;
          try {
            source = fs.readFileSync(agentPath, "utf8");
          } catch {
            source = null;
          }
          if (!source) return [];
          const id = getAgentId(entry.path);
          if (!id) return [];
          const nameMatch = source.match(/^\s*name:\s*"([^"]+)"/m);
          const name = nameMatch?.[1] || id;
          const fallback: DiscoveredAgent = {
            id,
            canonicalId: id,
            canonicalName: name,
            name,
            source,
            filePath: agentPath,
            provider: "Aro Management",
            sourceType: "Extension",
            manageable: true,
            enabled: true,
            runtimeExposed: false,
            runtimeStatus: "Configured",
          };
          return [fallback];
        });
        if (fallbackAgents.length > 0) {
          classifiedAgents = applyAgentCatalog(fallbackAgents);
        }
      }
      const visibleAgents = classifiedAgents.filter((agent) => !filter
        || `${agent.id} ${agent.name}`.toLowerCase().includes(filter.toLowerCase()));
        const manifestAgents = getExtensionChatAgentContributions(
          context.extension?.packageJSON,
        ).flatMap((entry) => {
          if (typeof entry.path !== "string") return [];
          const id = getAgentId(entry.path);
          if (!id) return [];
          const agentPath = path.join(context.extensionPath, entry.path);
          let name = id;
          try {
            const source = fs.readFileSync(agentPath, "utf8");
            name = source.match(/^\s*name:\s*"([^"]+)"/m)?.[1] || id;
          } catch {}
          return [{ id, name, classification: null, modelPolicyDomain: null }];
        });
        const stateAgents = visibleAgents.length > 0
          ? visibleAgents.map((agent) => ({
            id: agent.id,
            name: agent.name,
            classification: normalizeAgentClassificationRecord(agent.classification),
            modelPolicyDomain: agent.modelPolicyDomain ?? null,
          }))
          : manifestAgents;
      const providerGroups = groupAgentsByProvider(visibleAgents);
      const classificationGroups = providerGroups
        .map((providerGroup) => {
          const rows = providerGroup.members.map((agent) => {
          const normalizedClassification =
            normalizeAgentClassificationRecord(agent.classification);
          const classification: AgentClassificationRecord =
            normalizedClassification ?? { status: "unknown" };
          const domain = isVerifiedAgentClassification(classification)
            ? classification.domain
            : "";
          const provenanceKind = classification.setLastBy === "user"
            ? "user-set-last"
            : classification.setLastBy === "aro"
              ? "aro-set-last"
              : null;
          const provenanceIcon = provenanceKind
            ? renderAroProvenanceIcon(provenanceKind, { escapeHtml })
            : "";
          const provenanceSlot = `<span class="domain-provenance-slot" aria-hidden="${provenanceIcon ? "false" : "true"}">${provenanceIcon}</span>`;
          const optionsHtml = `<option value="">No domain assigned</option>${MODEL_POLICY_DOMAINS
            .map((candidate) =>
              `<option value="${escapeHtml(candidate)}" ${candidate === domain ? "selected" : ""}>${escapeHtml(candidate)}</option>`)
            .join("")}`;
          const readOnly = hasAgentSourceModelPolicyDomain(agent.source);
          const saveIcon = `<svg class="icon-glyph" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v4h6v-4M5 13.5v-5h6v5"/></svg>`;
          const broomIcon = `<svg class="icon-glyph" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"><path d="m14 2-7 7"/><path d="m9 7 3 3-5 5-4-4z"/><path d="m4 12 4 4"/><path d="M2.5 14.5h5"/></svg>`;
          const openName = `<button class="agent-name-button" type="button" data-open-definition title="Open definition" aria-label="Open definition for ${escapeHtml(agent.name)}">${escapeHtml(agent.name)}</button>`;
          return `<tr data-classification-row data-agent="${escapeHtml(agent.id)}">
            <td>${openName}<br><span class="muted">${escapeHtml(agent.id)}</span></td>
            <td><div class="domain-control"><select data-domain-change aria-label="Domain for ${escapeHtml(agent.name)}" ${readOnly ? "disabled" : ""}>${optionsHtml}</select>${provenanceSlot}</div></td>
            <td><button class="icon-action" type="button" data-save ${readOnly ? "disabled" : ""} title="Save" aria-label="Save domain assignment for ${escapeHtml(agent.name)}">${saveIcon}</button></td>
            <td><button class="icon-action" type="button" data-clear ${readOnly || !domain ? "disabled" : ""} title="Clear" aria-label="Clear domain assignment for ${escapeHtml(agent.name)}">${broomIcon}</button></td>
          </tr>`;
          }).join("");
          return `<details class="agent-provider-group">
            <summary><span>${escapeHtml(providerGroup.sourceType)}: ${escapeHtml(providerGroup.name)}</span><span class="muted">(${providerGroup.members.length})</span></summary>
            <div class="table-wrap">
              <table class="classification-table">
                <thead><tr><th>Agent</th><th>Domain</th><th>Save</th><th>Clear</th></tr></thead>
                <tbody>${rows}</tbody>
              </table>
            </div>
          </details>`;
        }).join("");

      setAroWebviewHtml(panel, context.extensionUri, "agent-catalog");
      setTimeout(() => {
        void panel.webview.postMessage({
          type: "state",
          page: "agent-catalog",
          payload: {
            agents: stateAgents,
          },
        });
      }, 0);
    }

    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!isRecord(message)) return;
      if (message.type === "refresh") {
        render();
        return;
      }
      if (message.type === "openAgentDefinition") {
        const agent = discoverHostAgents().find((candidate) => candidate.id === message.id);
        if (!agent) {
          void vscode.window.showWarningMessage("The agent is no longer discovered.");
          treeChanges.fire();
          agentCatalogState?.refresh?.();
          return;
        }
        try {
          await openAgentDefinition(agent);
        } catch (error) {
          const caught = normalizeError(error);
          const caughtCode = isRecord(error) ? error.code : null;
          const missing = (typeof caughtCode === "string"
            && ["ENOENT", "ENOTDIR", "EISDIR"].includes(caughtCode))
            || /ENOENT|ENOTDIR|no such file|not a directory/i.test(caught.message);
          if (missing) {
            void vscode.window.showWarningMessage(
              "The agent definition file is no longer available. Refreshing agent discovery.",
            );
            treeChanges.fire();
            agentCatalogState?.refresh?.();
          } else {
            void vscode.window.showErrorMessage(`Could not open agent definition: ${caught.message}`);
          }
        }
        return;
      }
      if (message.type === "changeClassification") {
        if (typeof message.id !== "string"
          || (message.domain !== null
            && (typeof message.domain !== "string"
              || !MODEL_POLICY_DOMAINS.includes(message.domain)))) {
          void vscode.window.showWarningMessage("Select a domain before changing this agent.");
          return;
        }
        try {
          await setAgentClassification(
            message.id,
            typeof message.domain === "string" ? message.domain : null,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not change classification: ${normalizeError(error).message}`,
          );
        }
        render();
        return;
      }
    });

    render();
    void (async () => {
      try {
        const inventory = await refreshModelInventorySnapshot();
        availableModels = Array.isArray(inventory.models)
          ? inventory.models.flatMap((item) =>
            isRecord(item)
            && typeof item.vendor === "string"
            && typeof item.id === "string"
              ? [{
                ...item,
                vendor: item.vendor,
                id: item.id,
                ...(typeof item.name === "string" ? { name: item.name } : {}),
              }]
              : [])
          : [];
        if (!classifierModelId && availableModels.length > 0) {
          const firstAvailableModel = availableModels[0];
          if (!firstAvailableModel) throw new Error("The classifier model inventory became unavailable.");
          classifierModelId = firstAvailableModel.id;
          await context.globalState.update(
            AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
            classifierModelId,
          );
          void scheduleAutomaticAgentClassification({
            inventoryModels: availableModels,
          });
        }
      } catch {
        availableModels = [];
      }
      render();
    })();
    agentCatalogState = { panel, filter: "", focusAgentId: null, refresh: render };
    panel.onDidDispose(() => {
      if (agentCatalogState?.panel === panel) agentCatalogState = null;
    });
  }

  async function openMissingAgentRequests(
    focusRecordId?: string,
  ): Promise<void> {
    await openEvolution(focusRecordId);
  }

  function modelScoreSummary(candidate: JsonRecord): string {
    const score = typeof candidate.qualityScore === "number"
      ? `Score ${candidate.qualityScore}/100 · ${candidate.confidence} confidence`
      : "Score unavailable";
    const rank = typeof candidate.rank === "number"
      ? `#${candidate.rank} of ${typeof candidate.rankOf === "number" ? candidate.rankOf : "?"}`
      : "Unranked";
    return `${rank} · ${score}`;
  }

  async function openEvolution(
    focusRecordId?: string,
  ): Promise<void> {
    if (evolutionState?.panel) {
      evolutionState.panel.reveal(vscode.ViewColumn.Active);
      if (typeof focusRecordId === "string" && focusRecordId.trim()) {
        evolutionState.uiState.activeTab = "Agents";
        evolutionState.uiState.selectedId = focusRecordId;
        evolutionState.uiState.detailOpen = true;
        void context.workspaceState.update(
          "aro-mgmt.evolution",
          evolutionState.uiState,
        );
      }
      evolutionState.refresh?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.evolution",
      "Aro Evolution",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    const persisted = context.workspaceState.get(
      "aro-mgmt.evolution",
      createAgentSkillsSuggestionState(),
    );
    let uiState = {
      ...createAgentSkillsSuggestionState(),
      ...(persisted && typeof persisted === "object" ? persisted : {}),
    };

    const tabFor = (category: unknown) =>
      category === "Skill" ? "Skills" : "Agents";
    let editor: EvolutionEditor | null = null;

    function readEvolutionData(): EvolutionReadData {
      const proposalStore = normalizeProposalStore(
        context.workspaceState.get(PROPOSAL_STORE_KEY, undefined),
      );
      const requestStore = normalizeMissingAgentRequestStore(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, undefined),
      );
      const aroSkills = getAroMarketplaceCatalogItem("aro-skills");
      return {
        proposals: proposalStore.records,
        proposalStore: {
          readOnly: proposalStore.readOnly,
          reason: proposalStore.reason,
          action: proposalStore.action,
        },
        requests: Array.isArray(requestStore.records)
          ? requestStore.records.filter((entry): entry is JsonRecord => isRecord(entry))
          : [],
        requestStore: {
          readOnly: requestStore.readOnly,
          reason: requestStore.reason,
          action: requestStore.action,
        },
        catalog: aroSkills
          ? {
            name: aroSkills.displayName,
            description: aroSkills.description,
            installed: getCopilotPluginInstallationStates()["aro-skills"] === "Installed",
          }
          : null,
      };
    }

    async function persistState() {
      await context.workspaceState.update(
        "aro-mgmt.evolution",
        uiState,
      );
    }

    function refresh() {
      const data = readEvolutionData();
      setAroWebviewHtml(panel, context.extensionUri, "evolution");
      void panel.webview.postMessage({
        type: "state",
        page: "evolution",
        payload: data,
      });
    }

    function showReadOnlyProposals(store: JsonRecord): void {
      void vscode.window.showWarningMessage(`${store.reason} ${store.action}`);
    }

    async function saveEditor(values: unknown): Promise<void> {
      const pending = editor;
      if (!pending) return;
      const submitted = values && typeof values === "object" && !Array.isArray(values)
        ? values
        : pending.values;
      const now = new Date().toISOString();
      let outcome: ProposalMutationOutcome;
      if (pending.mode === "edit") {
        outcome = await mutateProposalRecords((records) =>
          typeof pending.proposalId === "string"
            ? updateProposal(records, pending.proposalId, values, { now })
            : { ok: false, error: "This proposal no longer has an editable id." });
      } else if (pending.category === "Agent" || pending.category === "Skill") {
        const proposalCategory: "Agent" | "Skill" = pending.category;
        outcome = await mutateProposalRecords((records) =>
          createProposal(records, values, {
            id: crypto.randomUUID(),
            category: proposalCategory,
            sourceRequestId: pending.sourceRequestId ?? null,
            now,
          }));
      } else {
        outcome = { ok: false, error: "Choose Agent or Skill as the proposal category." };
      }
      if (!outcome.ok) {
        if (editor === pending) {
          editor = { ...pending, values: submitted, error: outcome.error ?? null };
        }
        refresh();
        return;
      }
      if (editor === pending) {
        uiState.activeTab = tabFor(pending.category);
        if (isRecord(outcome.proposal) && typeof outcome.proposal.id === "string") {
          uiState.selectedId = outcome.proposal.id;
        }
        uiState.detailOpen = true;
        editor = null;
        await persistState();
      }
      refresh();
    }

    async function deleteProposalAfterConfirmation(
      data: EvolutionReadData,
      id: string,
    ): Promise<void> {
      const proposals = data.proposals;
      const proposalStore = isRecord(data.proposalStore)
        ? data.proposalStore
        : null;
      const proposal = proposals.find((entry) => entry.id === id);
      if (!proposal) {
        refresh();
        return;
      }
      if (proposalStore?.readOnly) {
        showReadOnlyProposals(proposalStore);
        return;
      }
      const choice = await vscode.window.showWarningMessage(
        `Delete the ${proposal.category.toLowerCase()} proposal "${proposal.name}" from this workspace? A GitHub issue or draft you already created is not changed.`,
        { modal: true },
        "Delete",
      );
      if (choice !== "Delete") return;
      const outcome = await mutateProposalRecords((records) =>
        deleteProposal(records, proposal.id));
      if (!outcome.ok) {
        if (outcome.error) void vscode.window.showWarningMessage(outcome.error);
        refresh();
        return;
      }
      if (editor?.proposalId === proposal.id) editor = null;
      if (uiState.selectedId === proposal.id) {
        uiState.selectedId = null;
        uiState.detailOpen = false;
      }
      await persistState();
      refresh();
    }

    async function openGitHubIssueDraft(
      data: EvolutionReadData,
      id: string,
    ): Promise<void> {
      const proposals = data.proposals;
      const proposal = proposals.find((entry) => entry.id === id);
      const preview = proposal ? buildUpstreamIssuePreview(proposal) : null;
      if (!preview) return;
      const choice = await vscode.window.showWarningMessage(
        `Open a prefilled GitHub issue draft in ${preview.repository}? Nothing is created until you submit the draft on GitHub.`,
        { modal: true },
        "Open GitHub draft",
      );
      if (choice === "Open GitHub draft") {
        await vscode.env.openExternal(vscode.Uri.parse(preview.url));
      }
    }

    async function handleEvolutionMessage(message: JsonRecord): Promise<void> {
      const data = readEvolutionData();
      const proposals = data.proposals;
      const requests = Array.isArray(data.requests)
        ? data.requests.filter((entry): entry is JsonRecord => isRecord(entry))
        : [];
      const proposalStore = isRecord(data.proposalStore)
        ? data.proposalStore
        : null;
      const findProposal = (id: string) =>
        proposals.find((entry) => entry.id === id) ?? null;
      switch (message.type) {
        case "setTab": {
          uiState.activeTab = message.tab === "Skills" ? "Skills" : "Agents";
          uiState.selectedId = null;
          uiState.detailOpen = false;
          editor = null;
          await persistState();
          refresh();
          return;
        }
        case "selectItem": {
          const selectedId = typeof message.id === "string" ? message.id : null;
          if (!selectedId) return;
          const proposal = findProposal(selectedId);
          const request = proposal
            ? null
            : requests.find((entry) => entry.id === selectedId) ?? null;
          if (!proposal && !request) {
            refresh();
            return;
          }
          if (proposal) uiState.activeTab = tabFor(proposal.category);
          uiState.selectedId = selectedId;
          uiState.detailOpen = true;
          editor = null;
          await persistState();
          refresh();
          return;
        }
        case "closeDetail": {
          uiState.detailOpen = false;
          await persistState();
          refresh();
          return;
        }
        case "newProposal": {
          if (typeof message.category !== "string"
            || !PROPOSAL_CATEGORIES.includes(message.category)) return;
          if (proposalStore?.readOnly) {
            showReadOnlyProposals(proposalStore);
            return;
          }
          editor = {
            mode: "create",
            category: message.category,
            sourceRequestId: null,
            proposalId: null,
            values: blankProposalFormValues(),
            error: null,
          };
          uiState.activeTab = tabFor(message.category);
          uiState.selectedId = null;
          uiState.detailOpen = false;
          await persistState();
          refresh();
          return;
        }
        case "seedProposal": {
          const request = typeof message.id === "string"
            ? requests.find((entry) => entry.id === message.id)
            : null;
          if (!request) {
            refresh();
            return;
          }
          if (proposalStore?.readOnly) {
            showReadOnlyProposals(proposalStore);
            return;
          }
          const linked = proposals.find((entry) =>
            typeof request.id === "string"
            && entry.sourceRequestId === request.id) ?? null;
          uiState.activeTab = "Agents";
          if (linked) {
            uiState.selectedId = linked.id;
            uiState.detailOpen = true;
            editor = null;
          } else {
            editor = {
              mode: "create",
              category: "Agent",
              sourceRequestId: typeof request.id === "string"
                ? request.id
                : null,
              proposalId: null,
              values: buildProposalSeedFromRequest(request),
              error: null,
            };
            uiState.selectedId = null;
            uiState.detailOpen = false;
          }
          await persistState();
          refresh();
          return;
        }
        case "editProposal": {
          const proposalId = typeof message.id === "string" ? message.id : null;
          if (!proposalId) {
            refresh();
            return;
          }
          const proposal = findProposal(proposalId);
          if (!proposal) {
            refresh();
            return;
          }
          if (proposalStore?.readOnly) {
            showReadOnlyProposals(proposalStore);
            return;
          }
          editor = {
            mode: "edit",
            category: proposal.category,
            sourceRequestId: proposal.sourceRequestId,
            proposalId: proposal.id,
            values: buildProposalFormValues(proposal),
            error: null,
          };
          uiState.activeTab = tabFor(proposal.category);
          uiState.selectedId = proposal.id;
          uiState.detailOpen = true;
          await persistState();
          refresh();
          return;
        }
        case "saveProposal": {
          await saveEditor(message.values);
          return;
        }
        case "cancelEditor": {
          if (editor && message.dirty === true) {
            const choice = await vscode.window.showWarningMessage(
              "Discard unsaved changes to this proposal? This cannot be undone.",
              { modal: true },
              "Discard",
            );
            if (choice !== "Discard") return;
          }
          editor = null;
          refresh();
          return;
        }
        case "deleteProposal": {
          if (typeof message.id === "string") {
            await deleteProposalAfterConfirmation(data, message.id);
          }
          return;
        }
        case "previewUpstream": {
          if (typeof message.id === "string") {
            await openGitHubIssueDraft(data, message.id);
          }
          return;
        }
        case "installAroSkills": {
          await vscode.commands.executeCommand("aro-mgmt.installAroSkills");
          return;
        }
        default:
          return;
      }
    }

    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!isRecord(message)) return;
      if (message.type === "refresh") {
        refresh();
        return;
      }
      try {
        await handleEvolutionMessage(message);
      } catch {
        void vscode.window.showErrorMessage(
          "Aro Evolution could not complete that action. Reopen Aro Evolution to check the current proposals.",
        );
      }
    });

    refresh();
    evolutionState = { panel, refresh, uiState };
    panel.onDidDispose(() => {
      if (evolutionState?.panel === panel) {
        evolutionState = null;
      }
    });
  }


  async function openRoutingInsights() {
    if (routingInsightsState?.panel) {
      routingInsightsState.panel.reveal(vscode.ViewColumn.Active);
      routingInsightsState.settleInventory?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.routingInsights",
      "Routing Insights",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let modelInventory: (ModelIdentity | ModelInventoryRecord)[] = [];
    let modelInventoryStatus = "loading";
    let modelInventoryError = null;

    function render() {
      const history = verifiedRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const feedback = normalizeUserFeedbackHistory(
        context.workspaceState.get(USER_FEEDBACK_KEY, []),
      );
      const normalizedMissingAgentStore = normalizeMissingAgentRequestStore(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, undefined),
      );
      const missingAgentRequests = Array.isArray(normalizedMissingAgentStore.records)
        ? normalizedMissingAgentStore.records.filter((entry): entry is JsonRecord => isRecord(entry))
        : [];
      const missingAgentSummary = summarizeMissingAgentRequests(missingAgentRequests);
      const missingAgentStatusLabels: Record<string, string> = {
        review: "Recorded",
        edited: "Edited",
        reviewed: "Reviewed",
        deferred: "Deferred",
        suppressed: "Not needed",
        routed: "Local agent draft ready",
        duplicate: "Existing issue linked",
        dismissed: "Dismissed",
      };
      const missingAgentRows = [...missingAgentRequests].reverse().slice(0, 20).map((record) => `
          <tr>
            <td><strong>${escapeHtml(recordString(record, "suggestedRole"))}</strong><br><span class="muted">${escapeHtml(recordString(record, "requestedTask"))}</span></td>
            <td><code>${escapeHtml(recordString(record, "dedupKey"))}</code></td>
            <td><span role="status">${escapeHtml(missingAgentStatusLabels[recordString(record, "status")] ?? recordString(record, "status"))}</span></td>
            <td>${escapeHtml(recordString(record, "targetRepository"))}</td>
          </tr>`).join("");
      const modelGroups = new Map<string, RoutingModelGroup>();
      for (const record of history) {
        if (!isRecord(record)) continue;
        const modelId =
          typeof record.requestedModelVerifiedId === "string"
            ? record.requestedModelVerifiedId
            : typeof record.requestedModelId === "string"
              ? record.requestedModelId
              : "Unknown";
        const domain = typeof record.domain === "string" ? record.domain : "Unknown";
        const key = `${modelId}|${domain}`;
        if (!modelGroups.has(key)) {
          modelGroups.set(key, {
            modelId,
            domain,
            approved: 0,
            rejected: 0,
            revision: 0,
            needsInput: 0,
            total: 0,
            inputCost: resolveModelCostProfile({ id: modelId }).input,
          });
        }
        const row = modelGroups.get(key);
        if (!row) continue;
        row.total++;
        if (record.outcome === "approved") row.approved++;
        if (record.outcome === "rejected") row.rejected++;
        if (record.outcome === "needs_revision") row.revision++;
        if (record.outcome === "needs_input") row.needsInput++;
      }
      const rows = [...modelGroups.values()]
        .sort((left, right) =>
          left.domain.localeCompare(right.domain)
          || right.approved - left.approved
          || left.modelId.localeCompare(right.modelId),
        )
        .map((row) => `
          <tr>
            <td><strong>${escapeHtml(row.modelId)}</strong></td>
            <td>${escapeHtml(row.domain)}</td>
            <td>${row.total}</td>
            <td>${row.approved}</td>
            <td>${row.revision}</td>
            <td>${row.needsInput}</td>
            <td>${row.rejected}</td>
            <td>${row.inputCost === null ? "Unknown" : `$${row.inputCost.toFixed(row.inputCost < 1 ? 2 : 2)} / 1M input`}</td>
          </tr>`)
        .join("");
      const feedbackRows = [...feedback].reverse().map((record) => {
        if (!isRecord(record)) return "";
        const categoryLabels: Record<string, string> = {
          model_answer: "Model answer",
          agent_prompt: "Agent / prompt",
          tool: "Tool",
          process: "Process",
          not_sure: "Not sure",
        };
        const category = typeof record.category === "string"
          ? categoryLabels[record.category] ?? "Not sure"
          : "Not sure";
        const attribution = (value: unknown, state: unknown) =>
          `${escapeHtml(value)}${state === "confirmed"
            ? ` ${renderAroProvenanceIcon("user-confirmed", { escapeHtml, detail: "Attribution confirmed" })}`
            : state === "corrected"
              ? ` ${renderAroProvenanceIcon("user-set-last", { escapeHtml, detail: "Attribution changed by user" })}`
              : ""}`;
        return `
          <tr class="${record.ignoredAt ? "ignored" : ""}">
            <td>${escapeHtml(typeof record.timestamp === "string" ? record.timestamp : "")}</td>
            <td>${escapeHtml(category)}</td>
            <td>${attribution(record.modelId, record.modelAttribution)}</td>
            <td>${attribution(record.domain, record.domainAttribution)}</td>
            <td>${attribution(record.difficulty, record.difficultyAttribution)}</td>
            <td>${record.ignoredAt ? "Ignored / misattributed" : "Recorded"}</td>
            <td>
              ${record.ignoredAt
            ? `<button class="action" data-action="restore" data-id="${escapeHtml(recordString(record, "id"))}">Restore</button>`
            : `<button class="action" data-action="ignore" data-id="${escapeHtml(recordString(record, "id"))}">Mark ignored</button>`}
              <button class="action" data-action="delete" data-id="${escapeHtml(recordString(record, "id"))}">Remove</button>
            </td>
          </tr>`;
      }).join("");
      const eligibleTaskModels = new Map();
      let disabledPolicyModels: Array<{ vendor: string; id: string }> = [];
      let eligibilityError = null;
      if (["loaded", "pending", "error"].includes(modelInventoryStatus)) {
        try {
          const policy = getModelPolicy();
          disabledPolicyModels = effectiveDisabledModels(
            policy,
            isRecord(policy) ? policy.workspacePolicy : null,
          );
          const capabilities = getModelCapabilities();
          const assignments = new Map<string, JsonRecord>();
          for (const row of modelGroups.values()) {
            const taskKey = row.domain;
            if (!assignments.has(taskKey)) {
              const resolveOptions = {
                policy,
                target: { domain: row.domain },
                capabilities,
                qualityEvidence: readQualityEvidence(),
                evaluationRecords: getDomainScoreRecords(),
                eligibleModels: modelInventory,
              };
              assignments.set(taskKey, modelInventoryStatus === "loaded"
                ? resolveEffectiveModelAssignment(resolveOptions)
                : resolveConfiguredMatrixAssignment(resolveOptions));
            }
            const assignment = assignments.get(taskKey);
            const candidates = isRecord(assignment)
              && Array.isArray(assignment.candidates)
              ? assignment.candidates
              : [];
            const candidate = candidates.find((item: unknown) =>
              isRecord(item)
              && typeof item.id === "string"
              && item.id === row.modelId,
            );
            if (assignment?.eligible === true && candidate) {
              eligibleTaskModels.set(`${taskKey}\u0000${row.modelId}`, {
                source: modelInventoryStatus === "loaded" ? "live" : "fallback",
                inventoryStatus: modelInventoryStatus,
                candidate,
              });
            }
          }
        } catch (error) {
          eligibilityError = normalizeError(error).message;
        }
      }
      const rankingRows = [...modelGroups.values()]
        .sort((left, right) =>
          left.domain.localeCompare(right.domain)
          || left.modelId.localeCompare(right.modelId),
        )
        .map((row) => {
          const taskKey = row.domain;
          const eligibleState = eligibleTaskModels.get(`${taskKey}\u0000${row.modelId}`);
          const disabled = disabledPolicyModels.some((model) =>
            model.id === row.modelId,
          );
          const presentation = modelRoutingPresentationState({
            inventoryStatus: modelInventoryStatus,
            candidateCount: 1,
            eligibleCandidateCount: eligibleState ? 1 : 0,
            disabled,
            liveDetected: eligibleState?.source === "live",
            modelRoutable: eligibleState?.source === "fallback",
            executionProven: row.total > 0,
          });
          const presentationRoute = isRecord(presentation.route)
            ? presentation.route
            : null;
          const rankBasis = modelInventoryStatus === "loading"
            ? "Checking eligibility…"
            : modelInventoryStatus === "pending"
              ? eligibleState
                ? "Fallback routable · live inventory pending"
                : typeof presentationRoute?.label === "string"
                  ? presentationRoute.label
                  : "Routing state unavailable"
              : modelInventoryStatus === "error"
                ? eligibleState
                  ? "Fallback routable · inventory rejected"
                  : typeof presentationRoute?.label === "string"
                    ? presentationRoute.label
                    : "Routing state unavailable"
              : eligibilityError
                ? "Eligibility unavailable"
              : !eligibleState
                ? typeof presentationRoute?.label === "string"
                  ? presentationRoute.label
                  : "Routing state unavailable"
                : modelScoreSummary(eligibleState.candidate);
          return `<tr>
            <td class="model-name">${escapeHtml(row.modelId)}</td>
            <td>${escapeHtml(row.domain)}</td>
            <td>${row.total} exact outcome${row.total === 1 ? "" : "s"}</td>
            <td>${escapeHtml(rankBasis)}</td>
          </tr>`;
        }).join("");
      setAroWebviewHtml(panel, context.extensionUri, "routing-insights");
      void panel.webview.postMessage({
        type: "state",
        page: "routing-insights",
        payload: {
          ranking: rankingRows,
          routingHistory: summarizeRoutingHistory(normalizeRoutingHistory(context.workspaceState.get(ROUTING_HISTORY_KEY, []))),
        },
      });
    }

    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (!isRecord(message)) return;
      if (message.type === "refresh") {
        await render();
        return;
      }
      if (message.type !== "openEvolution") return;
      await openEvolution();
    });

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type !== "refreshInventory") return;
      await refreshInventory({ force: true, explicitRefresh: true });
    });

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type !== "feedbackAction"
        || !["ignore", "restore", "delete"].includes(message.action)
        || typeof message.id !== "string") return;
      const current = normalizeUserFeedbackHistory(
        context.workspaceState.get(USER_FEEDBACK_KEY, []),
      );
      const found = current.some((record) => record.id === message.id);
      if (!found) return;
      if (message.action === "delete") {
        const confirmation = await vscode.window.showWarningMessage(
          "Permanently remove this user-reported feedback record?",
          { modal: true },
          "Remove",
        );
        if (confirmation !== "Remove") return;
      }
      const now = new Date().toISOString();
      const next = message.action === "delete"
        ? current.filter((record) => record.id !== message.id)
        : current.map((record) => record.id === message.id
          ? { ...record, ignoredAt: message.action === "ignore" ? now : null }
          : record);
      await context.workspaceState.update(USER_FEEDBACK_KEY, next);
      render();
    });

    function settleInventory() {
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      if (inventory.inventoryStatus === "cached-fresh"
        && inventory.modelsSource === "live"
        && Array.isArray(inventory.models)) {
        modelInventory = Array.isArray(inventory.models)
          ? inventory.models.map((model) => ({
            ...model,
            id: model.id,
            vendor: model.vendor,
            name: model.name ?? model.id,
          }))
          : [];
        modelInventoryStatus = "loaded";
        modelInventoryError = null;
      } else if (inventory.inventoryStatus === "pending"
        || inventory.inventoryState === "PENDING_LATE_ALLOWED") {
        modelInventoryStatus = "pending";
        modelInventoryError = null;
      } else if (activeModelInventoryGeneration) {
        modelInventoryStatus = "loading";
        modelInventoryError = null;
      } else {
        modelInventoryStatus = "error";
        modelInventoryError = inventory.reason
          ?? "The VS Code Chat model inventory is unavailable.";
      }
      render();
    }

    routingInsightsState = {
      panel,
      refresh: render,
      settleInventory,
    };
    panel.onDidDispose(() => {
      if (routingInsightsState?.panel === panel) routingInsightsState = null;
    });
    async function refreshInventory({ force = false, explicitRefresh = false } = {}) {
      modelInventoryStatus = "loading";
      modelInventoryError = null;
      if (routingInsightsState?.panel === panel) render();
      try {
        const refreshed = await refreshModelInventorySnapshot({
          force,
          explicitRefresh,
        });
        if ("pending" in refreshed && refreshed.pending === true) {
          modelInventoryStatus = "pending";
          modelInventoryError = null;
          if (routingInsightsState?.panel === panel) render();
          return;
        }
        const { models } = refreshed;
        if (!Array.isArray(models)) {
          throw new Error("The Chat model inventory response was not a list.");
        }
        modelInventory = models.flatMap((model) =>
          isRecord(model)
          && typeof model.id === "string"
          && model.id
          && typeof model.vendor === "string"
          && model.vendor.trim()
            ? [{
              id: model.id,
              vendor: model.vendor.trim(),
              name: typeof model.name === "string" && model.name.trim()
                ? model.name.trim()
                : model.id,
            }]
            : []);
        modelInventoryStatus = "loaded";
        try {
          await retryAutomaticAgentClassificationAfterInventoryRefresh(modelInventory);
        } catch (error) {
          const caught = normalizeError(error);
          void vscode.window.showErrorMessage(
            `Inventory refreshed, but automatic agent classification could not be completed: ${caught.message}. Refresh again after the inventory is available.`,
          );
        }
      } catch (error) {
        modelInventoryStatus = "error";
        modelInventoryError = normalizeError(error).message;
      }
      if (routingInsightsState?.panel === panel) render();
    }
    render();
    void refreshInventory();
  }

  async function openControlCenter() {
    if (controlCenterState?.panel) {
      controlCenterState.panel.reveal(vscode.ViewColumn.Active);
      controlCenterState.refresh?.();
      return;
    }

    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.controlCenter",
      "Aro Control Center",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );

    function render() {
      let policy;
      let workspaceFile;
      try {
        policy = getModelPolicy();
        workspaceFile = readWorkspaceModelPolicyFile();
      } catch (error) {
        policy = getModelPolicyFromWorkspaceDocument(
          normalizeWorkspaceModelPolicy(workspaceFile?.document),
        );
        void vscode.window.showErrorMessage(normalizeError(error).message);
      }
      const enabled = isModelPolicyEnabled(policy);
      const scope = workspaceFile?.document?.enabled !== undefined
        ? "workspace"
        : getRoutingDefaultScopeSetting();
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const inventoryModels = Array.isArray(inventory.models) ? inventory.models : [];
      const providerCount = new Set(
        inventoryModels
          .map((model) => typeof model?.vendor === "string" ? model.vendor.trim() : "")
          .filter(Boolean),
      ).size;
      const history = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const judgeVerdicts = getCombinedJudgeVerdicts();
      const proposalStore = normalizeProposalStore(
        context.workspaceState.get(PROPOSAL_STORE_KEY, undefined),
      );
      const agentCatalog = getAgentCatalog();
      const agentCount = Object.keys(agentCatalog).length;
      const routeCount = history.length;
      const approvedCount = history.filter((record) =>
        ["approved", "needs_revision"].includes(record.outcome)
      ).length;
      const judgeCount = judgeVerdicts.length;
      const inventoryStatus = isLiveModelInventory(inventory)
        ? "Live"
        : inventory.inventoryStatus === "pending"
          || inventory.inventoryState === "PENDING_LATE_ALLOWED"
          ? "Checking"
          : "Unavailable";
      const activities = [
        ...history.slice(-5).reverse().map((record) => ({
          tone: record.outcome === "approved" ? "ready"
            : record.outcome === "rejected" ? "attention"
              : "info",
          title: record.workerName || record.agentId || "Routing completed",
          detail: `${record.domain || "Unknown domain"} · ${record.outcome}`,
        })),
        ...judgeVerdicts.slice(-3).reverse().map((record) => ({
          tone: record.verdict === "approved" ? "ready"
            : record.verdict === "rejected" ? "attention"
              : "info",
          title: record.judgeName || record.judgeId || "Judge result",
          detail: `${record.domain || "Unknown domain"} · ${record.verdict || "Result unavailable"}`,
        })),
      ].slice(0, 5);
      const nextActions = [];
      if (!enabled) nextActions.push("Enable routing before starting routed Aro tasks.");
      if (inventoryStatus !== "Live") {
        nextActions.push("Refresh model inventory to verify live provider availability.");
      }
      if (proposalStore.records.length > 0) {
        nextActions.push(`Review ${proposalStore.records.length} Evolution proposal${proposalStore.records.length === 1 ? "" : "s"}.`);
      }
      if (routeCount === 0) {
        nextActions.push("Open Routing Matrix to configure model priorities.");
      }
      if (nextActions.length === 0) {
        nextActions.push("Run an Aro task, then review its routing and Judge evidence.");
      }
      setAroWebviewHtml(panel, context.extensionUri, "control-center");
      void panel.webview.postMessage({
        type: "state",
        page: "control-center",
        payload: {
          enabled,
          inventoryStatus,
          routeCount,
          proposalCount: proposalStore.records.length,
          nextActions,
        },
      });
    }

    controlCenterState = {
      panel,
      refresh: render,
    };
    panel.onDidDispose(() => {
      if (controlCenterState?.panel === panel) {
        controlCenterState = null;
      }
    });
    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "refresh") {
        render();
        return;
      }
      if (message?.type === "dashboardAction") {
        if (message.action === "toggle-routing") {
          await toggleRoutingEnabled();
          render();
        } else if (message.action === "refresh-inventory") {
          try {
            await refreshModelInventorySnapshot({
              force: true,
              explicitRefresh: true,
            });
          } catch (error) {
            const caught = normalizeError(error);
            void vscode.window.showErrorMessage(
              `Could not refresh model inventory: ${caught.message}`,
            );
          }
          render();
        }
        return;
      }
      if (message?.type !== "openControl"
        || typeof message.control !== "string") {
        return;
      }
      if (message.control === "matrix") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openModelSettings, {
          targetType: getRoutingDefaultScopeSetting(),
        });
      } else if (message.control === "openEvolution") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openEvolution);
      } else if (message.control === "openRoutingHealth") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openRoutingHealth);
      } else if (message.control === "openRoutingInsights") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openRoutingInsights);
      } else if (message.control === "openControlCenter") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openControlCenter);
      } else if (message.control === "openJudgeMetrics") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openJudgeMetrics);
      } else if (message.control === "openAgentCatalog") {
        await vscode.commands.executeCommand(CONTROL_COMMANDS.openAgentCatalog);
      }
    });
    render();
  }

  async function openRoutingHealth() {
    if (routingHealthState?.panel) {
      routingHealthState.panel.reveal(vscode.ViewColumn.Active);
      routingHealthState.refresh?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.routingHealth",
      "Health",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let providerRefreshError: string | null = null;
    let providerRefreshing = false;

    function render() {
      const history = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const providerInventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const providerModels = Array.isArray(providerInventory.models)
        ? providerInventory.models
        : [];
      const providerCount = new Set(
        providerModels
          .map((model) => typeof model?.vendor === "string" ? model.vendor.trim() : "")
          .filter(Boolean),
      ).size;
      const providerInventoryFresh = isLiveModelInventory(providerInventory);
      const providerInventoryPending =
        providerInventory.inventoryStatus === "pending"
        || providerInventory.inventoryState === "PENDING_LATE_ALLOWED";
      const providerInventoryUnavailable =
        (!providerInventoryFresh && !providerInventoryPending)
        || providerRefreshError !== null;
      const routingPolicy = getModelPolicy();
      const routingCapabilities = getModelCapabilities();
      const routingHistory = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const routingTargets = getRoutingMatrixDomainNames(
        discoverHostAgents(),
        routingPolicy,
      ).map((domain) => ({ domain }));
      const routingMatrixEnabled = isModelPolicyEnabled(routingPolicy);
      const hasExactRoutingCandidate = (assignment: unknown): boolean => {
        if (!isRecord(assignment)) return false;
        if (!assignment?.eligible
          || typeof assignment.source !== "string"
          || !["workspace", "domain", "auto"].includes(assignment.source)) {
          return false;
        }
        const modelArgument = getAgentModelArgument(assignment);
        return typeof modelArgument === "string" && modelArgument.length > 0;
      };
      const liveRoutingEligible = routingMatrixEnabled
        && providerInventoryFresh
        && routingTargets.some((target) => hasExactRoutingCandidate(
          resolveEffectiveModelAssignment({
            policy: routingPolicy,
            target,
            qualityEvidence: readQualityEvidence(),
            eligibleModels: providerModels,
          }),
        ));
      const fallbackRoutingEligible = routingMatrixEnabled
        && !providerInventoryFresh
        && routingTargets.some((target) => hasExactRoutingCandidate(
          resolveConfiguredMatrixAssignment({
            policy: routingPolicy,
            target,
            capabilities: routingCapabilities,
            qualityEvidence: readQualityEvidence(),
          }),
        ));
      const formatInventoryAge = (ageMs: unknown): string | null => {
        if (typeof ageMs !== "number") return null;
        if (!Number.isFinite(ageMs) || ageMs < 0) return null;
        if (ageMs < 1_000) return "< 1 second";
        const seconds = Math.floor(ageMs / 1_000);
        if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
        const minutes = Math.floor(seconds / 60);
        if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
        const hours = Math.floor(minutes / 60);
        if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
        const days = Math.floor(hours / 24);
        return `${days} day${days === 1 ? "" : "s"}`;
      };
      const providerInventoryStatus = providerInventoryPending
        ? "Checking"
        : !providerInventoryUnavailable
          ? providerModels.length >= 1 ? "Available" : "No models found"
          : "Check unavailable";
      const providerInventoryTone = providerInventoryPending
        ? "info"
        : providerInventoryUnavailable
          ? "error"
          : providerModels.length >= 1
            ? "ready"
            : "attention";
      const providerInventoryDetail = providerInventoryPending
        ? "VS Code is still checking the models offered by your providers. Aro is using saved routing choices until the live check finishes."
        : !providerInventoryUnavailable
        ? `${providerModels.length} model${providerModels.length === 1 ? "" : "s"} from ${providerCount} provider${providerCount === 1 ? "" : "s"} found.`
        : "VS Code could not confirm live models. Use Refresh inventory to retry or check provider sign-in and model availability.";
      const providerInventoryTechnicalDetail = providerInventoryPending
        ? "Technical status: PENDING. Live-attested eligibility is unavailable; fallback eligibility is evaluated independently."
        : !providerInventoryUnavailable
          ? `Technical status: OPERATIONAL. Live inventory has ${providerModels.length} model${providerModels.length === 1 ? "" : "s"} across ${providerCount} provider${providerCount === 1 ? "" : "s"}.${providerInventory.inventoryCheckedAt ? ` Checked ${providerInventory.inventoryCheckedAt}.` : ""}${formatInventoryAge(providerInventory.inventoryAgeMs) ? ` Inventory age: ${formatInventoryAge(providerInventory.inventoryAgeMs)}.` : ""}`
          : `Technical status: REJECTED. ${providerRefreshError || providerInventory.reason || "Provider inventory unavailable."} Live-attested eligibility is unavailable; fallback eligibility is evaluated independently.`;
      const routingMatrixStatus = providerInventoryFresh
        ? liveRoutingEligible
          ? "Routing normally"
          : "Using selected Chat model"
        : fallbackRoutingEligible
          ? "Limited routing · saved choices"
          : "Routing unavailable";
      const routingMatrixTone = providerInventoryFresh
        ? liveRoutingEligible
          ? "ready"
          : "attention"
        : fallbackRoutingEligible
          ? "attention"
          : "error";
      const routingMatrixDetail = providerInventoryFresh
        ? liveRoutingEligible
          ? "Your Routing Matrix has an available model match, so Aro can use it as expected."
          : "No Routing Matrix model is currently available. Adjust the Routing Matrix settings or use the model selected in Chat."
        : fallbackRoutingEligible
          ? "The live check could not finish. Use Refresh to try again; routing works with saved choices."
          : "The live check could not finish. Use Refresh to try again or adjust the Routing Matrix settings.";
      const routingMatrixTechnicalDetail = providerInventoryFresh
        ? liveRoutingEligible
          ? "Technical: OPERATIONAL · LIVE. An exact Routing Matrix candidate has a usable model."
          : "Technical: NO MATCH / SELECTED CHAT. No exact Routing Matrix candidate is available."
        : fallbackRoutingEligible
          ? "Technical: DEGRADED / SAVED AVAILABLE. Live check unavailable; saved or derived candidate is eligible."
          : "Technical: DEGRADED / UNAVAILABLE. Live check unavailable and no fallback candidate is eligible.";
      const verifiedEvents = verifiedRoutingHistory(history);
      const health = summarizeRoutingHistory(verifiedEvents);
      
      const metrics = [
        ["Verified routing attempts", health.total],
        ["Approved results", health.approved],
        ["Needs revision", health.needs_revision],
        ["Needs input", health.needs_input],
        ["Rejected", health.rejected],
        ["Model uses confirmed by execution", health.resolvedModelVerified],
      ].map(([label, count]) => `
        <div class="metric" title="${escapeHtml(label === "Verified routing attempts"
          ? "Count of routing attempts that Aro could verify."
          : label === "Approved results"
            ? "Requests that passed the judge and completed successfully."
            : label === "Needs revision"
              ? "Requests whose result should be revised and retried."
              : label === "Needs input"
                ? "Requests stopped because more user information was required."
                : label === "Rejected"
                  ? "Requests that failed validation or were rejected."
                  : "Requests where execution confirmed the model that handled the work.")}">
          <span>${escapeHtml(label)}</span>
          <strong>${count}</strong>
        </div>`).join("");
      const copilotChatExtension = vscode.extensions.getExtension("GitHub.copilot-chat");
      const pluginStates = getCopilotPluginInstallationStates();
      const copilotChatState = copilotChatExtension
        ? (copilotChatExtension.isActive === false ? "Inactive" : "Active")
        : "Missing";
      const services = [
        ["Aro Management", "Ready", "This management window is active.", "Aro Management extension: Active", "ready"],
        ["Copilot Chat", copilotChatState === "Active" ? "Ready"
          : copilotChatState === "Inactive" ? "Needs activation"
            : "Setup needed",
          copilotChatState === "Missing"
            ? "Install Copilot Chat to use Aro features."
            : copilotChatState === "Inactive"
              ? "Enable Copilot Chat, then reload VS Code."
              : "Copilot Chat is ready to receive Aro features.",
          `Technical state: Copilot Chat is ${copilotChatState}.`,
          copilotChatState === "Active" ? "ready" : copilotChatState === "Inactive" ? "attention" : "error"],
        ["Aro Agents", pluginStates["aro-agents"] === "Installed" ? "Ready"
          : pluginStates["aro-agents"] === "Unknown" ? "Status unavailable"
            : "Setup needed",
          pluginStates["aro-agents"] === "Missing"
            ? "Install the Aro Agents plugin to add specialized agents."
            : pluginStates["aro-agents"] === "Unknown"
              ? "Reload VS Code and check the plugin installation."
              : "The Aro Agents plugin is available.",
          `Technical state: ${pluginStates["aro-agents"]}. ${getCopilotPluginStateReason(pluginStates["aro-agents"]) || "No plugin issue reported."}`,
          pluginStates["aro-agents"] === "Installed" ? "ready" : pluginStates["aro-agents"] === "Unknown" ? "info" : "error"],
        ["Aro Skills", pluginStates["aro-skills"] === "Installed" ? "Ready"
          : pluginStates["aro-skills"] === "Unknown" ? "Status unavailable"
            : "Setup needed",
          pluginStates["aro-skills"] === "Missing"
            ? "Install the Aro Skills plugin to add workflow guidance."
            : pluginStates["aro-skills"] === "Unknown"
              ? "Reload VS Code and check the plugin installation."
              : "The Aro Skills plugin is available.",
          `Technical state: ${pluginStates["aro-skills"]}. ${getCopilotPluginStateReason(pluginStates["aro-skills"]) || "No plugin issue reported."}`,
          pluginStates["aro-skills"] === "Installed" ? "ready" : pluginStates["aro-skills"] === "Unknown" ? "info" : "error"],
        ["Aro Agent Monitor", pluginStates["aro-agent-monitor"] === "Installed" ? "Ready"
          : pluginStates["aro-agent-monitor"] === "Unknown" ? "Status unavailable"
            : "Setup needed",
          pluginStates["aro-agent-monitor"] === "Missing"
            ? "Install the Aro Agent Monitor canvas to monitor session agent activity."
            : pluginStates["aro-agent-monitor"] === "Unknown"
              ? "Reload VS Code and check the plugin installation."
              : "The Aro Agent Monitor canvas is available.",
          `Technical state: ${pluginStates["aro-agent-monitor"]}. ${getCopilotPluginStateReason(pluginStates["aro-agent-monitor"]) || "No plugin issue reported."}`,
          pluginStates["aro-agent-monitor"] === "Installed" ? "ready" : pluginStates["aro-agent-monitor"] === "Unknown" ? "info" : "error"],
      ].map(([label, state, detail, technicalDetail, tone]) => `
        <div class="health-item status-${tone}" title="${escapeHtml(`${detail} ${technicalDetail}`)}">
          <span>${escapeHtml(label)}</span>
          <strong><span class="status-dot" aria-hidden="true"></span>${escapeHtml(state)}</strong>
          <span class="health-item-detail">${escapeHtml(detail)}</span>
        </div>`).join("");
      const configuredAroTools = extensionManifest.contributes.languageModelTools
        .filter((tool) => typeof tool?.name === "string" && tool.name)
        .map((tool) => ({
          name: tool.name,
          label: tool.displayName || tool.name,
          aliases: [tool.name, tool.toolReferenceName].filter(Boolean),
        }));
      const runtimeToolInventory = vscode.lm?.tools;
      const runtimeToolNames = Array.isArray(runtimeToolInventory)
        ? new Set(runtimeToolInventory.flatMap((tool) =>
          [tool?.name, tool?.toolReferenceName].filter(Boolean),
        ))
        : null;
      const aroToolHealth = configuredAroTools.map((tool) => ({
        ...tool,
        status: runtimeToolNames === null
          ? "Unknown"
          : tool.aliases.some((alias) => runtimeToolNames.has(alias))
            ? "Connected"
            : "Unavailable",
      }));
      const connectedAroToolCount = aroToolHealth
        .filter((tool) => tool.status === "Connected").length;
      const aroToolStatus = runtimeToolNames === null
        ? "Unknown"
        : connectedAroToolCount === aroToolHealth.length
          ? "Connected"
          : "Unavailable";
      const aroToolStatusCopy = runtimeToolNames === null
        ? "Status unavailable"
        : connectedAroToolCount === aroToolHealth.length
          ? "Ready"
          : "Needs attention";
      const aroToolTone = aroToolStatus === "Connected"
        ? "ready"
        : aroToolStatus === "Unknown"
          ? "info"
          : "attention";
      const aroToolReason = aroToolStatus === "Connected"
        ? `Aro features are available to Copilot Chat.`
        : aroToolStatus === "Unknown"
          ? "VS Code could not confirm the available features. Reload the window after Copilot Chat and Aro Management are active."
          : `Some Aro features are unavailable. Reload VS Code and check both extensions.`;
      const aroToolTechnicalReason = aroToolStatus === "Connected"
        ? `${connectedAroToolCount} of ${aroToolHealth.length} configured Aro tools are exposed to Copilot Chat.`
        : aroToolStatus === "Unknown"
          ? "VS Code did not expose a runtime tool inventory."
          : `${connectedAroToolCount} of ${aroToolHealth.length} configured Aro tools are exposed.`;
      const aroAgentsToolsFailures = [
        copilotChatState === "Missing" || copilotChatState === "Inactive"
          ? `Copilot Chat is ${copilotChatState.toLowerCase()}` : null,
        pluginStates["aro-agents"] === "Missing" ? "Aro Agents plugin is missing" : null,
        pluginStates["aro-skills"] === "Missing" ? "Aro Skills plugin is missing" : null,
        pluginStates["aro-agent-monitor"] === "Missing" ? "Aro Agent Monitor plugin is missing" : null,
        aroToolStatus === "Unavailable" ? "One or more Aro tools are unavailable" : null,
      ].filter(Boolean);
      const aroAgentsToolsStatus = aroAgentsToolsFailures.length
        ? "Provider issue detected"
        : "No issues detected";
      const aroAgentsToolsStatusCopy = aroAgentsToolsFailures.length
        ? "Needs attention"
        : "No changes detected";
      const aroAgentsToolsTone = aroAgentsToolsFailures.length ? "attention" : "ready";
      const aroAgentsToolsDetail = aroAgentsToolsFailures.length
        ? "A provider issue may affect routing, but Copilot and Aro do not need to be reinstalled. Check the technical details below."
        : "Aro is available and provider inventory status does not require changes.";
      const aroTools = aroToolHealth.map((tool) => `
        <li class="status-${tool.status === "Connected" ? "ready" : tool.status === "Unavailable" ? "error" : "info"}">
          <div title="${escapeHtml(`Tool name: ${tool.name}${tool.aliases.length > 1 ? `; reference name: ${tool.aliases[1]}` : ""}; technical status: ${tool.status}.`)}">
            <strong>${escapeHtml(tool.label)}</strong>
            <span><span class="status-dot" aria-hidden="true"></span>${escapeHtml(tool.status === "Connected" ? "Ready" : tool.status === "Unavailable" ? "Unavailable" : "Status unavailable")}</span>
          </div>
        </li>`).join("");
      const recentOutcomes = verifiedEvents.slice(-8).reverse().map((record) => {
        const worker = record.workerName || record.agentId || "Unknown worker";
        const outcomeStatus = record.outcome === "approved"
          ? "Approved"
          : record.outcome === "needs_revision"
            ? "Needs revision"
            : record.outcome === "rejected"
              ? "Rejected"
              : record.outcome === "needs_input"
                ? "Needs input"
                : record.outcome || "Result unavailable";
        let timestampDisplay = "Time unavailable";
        if (record.timestamp) {
          const parsedTimestamp = new Date(record.timestamp);
          timestampDisplay = Number.isNaN(parsedTimestamp.getTime())
            ? escapeHtml(String(record.timestamp))
            : escapeHtml(parsedTimestamp.toLocaleString([], {
                dateStyle: "medium",
                timeStyle: "short",
              }));
        }
        const details = [
          ["Judge result", record.judgeVerdict],
          ["Requested model", record.requestedModelId],
          ["Model used", record.requestedModelVerifiedId || record.requestedModelId],
          ["Confirmed during run", record.resolvedModelVerified ? "Yes" : "No"],
        ].map(([label, value]) => `
          <div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Not recorded")}</dd></div>`)
          .join("");
        const complexityValue = record.complexity ? complexityTotal(record.complexity) : null;
        const outcomeTone = record.outcome === "approved"
          ? "ready"
          : record.outcome === "needs_revision"
            ? "attention"
            : record.outcome === "rejected"
              ? "error"
              : "info";
        return `
          <li class="outcome status-${outcomeTone}">
            <div class="outcome-heading">
              <strong>${escapeHtml(worker)}</strong>
              <span class="outcome-status"><span class="status-dot" aria-hidden="true"></span>${escapeHtml(outcomeStatus)}</span>
            </div>
            <span class="outcome-time">${timestampDisplay}</span>
            <p>Task complexity: ${complexityValue === null ? "not recorded" : `${complexityValue}/100`}${record.domain ? ` · Task type: ${escapeHtml(record.domain)}` : ""}</p>
            <details>
              <summary>Technical outcome details</summary>
              <dl>${details}</dl>
            </details>
          </li>`;
      }).join("");

      setAroWebviewHtml(panel, context.extensionUri, "routing-health");
      void panel.webview.postMessage({
        type: "state",
        page: "routing-health",
        payload: {
          inventoryStatus: providerInventoryFresh
            ? "Live"
            : providerInventoryPending
              ? "Checking"
              : "Unavailable",
          inventoryError: providerRefreshError,
          providerRefreshing,
          policyEnabled: routingMatrixEnabled,
          providerCount,
          modelCount: providerModels.length,
        },
      });
    }

    async function refreshInventory() {
      if (providerRefreshing) return;
      providerRefreshing = true;
      providerRefreshError = null;
      render();
      try {
        const refreshed = await refreshModelInventorySnapshot({
          force: true,
          explicitRefresh: true,
        });
        if (!("pending" in refreshed) || refreshed.pending !== true) {
          const { models } = refreshed;
          try {
            await retryAutomaticAgentClassificationAfterInventoryRefresh(models);
          } catch (error) {
            void vscode.window.showErrorMessage(
              `Inventory refreshed, but automatic agent classification could not be completed: ${normalizeError(error).message}. Refresh again after the inventory is available.`,
            );
          }
        }
      } catch (error) {
        providerRefreshError = normalizeError(error).message;
      } finally {
        providerRefreshing = false;
      }
      if (routingHealthState?.panel === panel) render();
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "refresh") {
        render();
      } else if (message.type === "openRoutingInsights") {
        void openRoutingInsights();
      } else if (message.type === "refreshInventory") {
        await refreshInventory();
      }
    });

    routingHealthState = {
      panel,
      refresh: render,
      settleInventory() {
        providerRefreshError = null;
        render();
      },
    };
    panel.onDidChangeViewState((event) => {
      if (event.webviewPanel.visible) render();
    });
    panel.onDidDispose(() => {
      if (routingHealthState?.panel === panel) routingHealthState = null;
    });
    render();
  }

  async function openJudgeMetrics() {
    if (judgeMetricsState?.panel) {
      judgeMetricsState.panel.reveal(vscode.ViewColumn.Active);
      judgeMetricsState.refresh?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.judgeMetrics",
      "Judge Metrics",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    judgeMetricsState = { panel, refresh: render };
    panel.onDidDispose(() => {
      if (judgeMetricsState?.panel === panel) judgeMetricsState = null;
    });

    function render() {
      const verdicts = getCombinedJudgeVerdicts();
      const summary = summarizeJudgeVerdicts(verdicts);
      const metrics = summarizeJudgeMetrics(verdicts);
      const metricsRecord = isRecord(metrics) ? metrics : null;
      const topModels = Array.isArray(metricsRecord?.topModels)
        ? metricsRecord.topModels.filter((model): model is JsonRecord => isRecord(model))
        : [];
      const allVerdicts = [...verdicts].sort((a, b) => {
        const aTime = typeof a.timestamp === "number"
          ? a.timestamp
          : typeof a.timestamp === "string"
            ? Date.parse(a.timestamp)
            : 0;
        const bTime = typeof b.timestamp === "number"
          ? b.timestamp
          : typeof b.timestamp === "string"
            ? Date.parse(b.timestamp)
            : 0;
        return bTime - aTime;
      });

      function escapeHtml(text: unknown): string {
        if (text == null) return "";
        return String(text)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#039;");
      }

      function getVerdictLabel(verdict: unknown): string {
        const labels: Record<string, string> = {
          approved: "Approved",
          needs_revision: "Needs revision",
          needs_input: "Needs input",
          rejected: "Rejected",
        };
        return typeof verdict === "string"
          ? labels[verdict] ?? "Result unavailable"
          : "Result unavailable";
      }

      function getModelDisplay(record: JudgeVerdictRecord): string {
        if (record.requestedModelVerifiedId) {
          return `${renderAroProvenanceIcon("user-confirmed", { escapeHtml, detail: "Model confirmed by execution" })}${escapeHtml(record.requestedModelVerifiedId)}`;
        } else if (record.resolvedModelId) {
          return record.resolvedModelVerified
            ? `${renderAroProvenanceIcon("user-confirmed", { escapeHtml, detail: "Model confirmed by execution" })}${escapeHtml(record.resolvedModelId)}`
            : escapeHtml(record.resolvedModelId);
        } else if (record.requestedModelId) {
          return escapeHtml(record.requestedModelId) + " (Unknown)";
        }
        return "Unknown/Unverified";
      }

      function getJudgeDisplay(record: JudgeVerdictRecord): string {
        const judgeName = record.judgeName;
        const judgeId = record.judgeId;
        if (judgeName && judgeId && judgeName !== judgeId) {
          return escapeHtml(judgeName) + `<br><small>` + escapeHtml(judgeId) + `</small>`;
        } else if (judgeName) {
          return escapeHtml(judgeName);
        }
        return "Unknown";
      }

      function getAgentJudgedDisplay(record: JudgeVerdictRecord): string {
        const judgedAgentName = record.judgedAgentName;
        const judgedAgentId = record.judgedAgentId;
        if (judgedAgentName && judgedAgentId) {
          return escapeHtml(judgedAgentName) + `<br><small>` + escapeHtml(judgedAgentId) + `</small>`;
        } else if (judgedAgentName) {
          return escapeHtml(judgedAgentName);
        } else if (judgedAgentId) {
          return escapeHtml(judgedAgentId);
        }
        return "Unknown";
      }

      const verdictRows = allVerdicts.length === 0
        ? `<tr><td colspan="6" class="muted" role="status">No Judge results yet. Start an Aro task and have its work reviewed to see results here.</td></tr>`
        : allVerdicts.map((record) => {
          const judge = getJudgeDisplay(record);
          const agentJudged = getAgentJudgedDisplay(record);
          const model = getModelDisplay(record);
          const domain = escapeHtml(record.domain || "Unknown");
          const normalizedComplexity = normalizeComplexity(record.complexity);
          const complexity = normalizedComplexity
            ? `${complexityTotal(normalizedComplexity)}/100`
            : "Unavailable";
          const request = escapeHtml(record.requestId || "—");
          const verdict = escapeHtml(getVerdictLabel(record.verdict));
          const timestamp = typeof record.timestamp === "string" || typeof record.timestamp === "number"
            ? new Date(record.timestamp).toLocaleString()
            : "—";
          const causeClasses = Array.isArray(record.causeClasses) && record.causeClasses.length
            ? escapeHtml(record.causeClasses.filter((entry): entry is string => typeof entry === "string").join(", "))
            : "—";
          const capabilityEvidence = Array.isArray(record.modelCapabilityEvidence) && record.modelCapabilityEvidence.length
            ? record.modelCapabilityEvidence.flatMap((entry) =>
              isRecord(entry)
              && typeof entry.vendor === "string"
              && typeof entry.modelId === "string"
              && typeof entry.domain === "string"
                ? [`${entry.vendor}/${entry.modelId} · ${entry.domain}`]
                : []).map(escapeHtml).join("<br>")
            : "—";
          const audit = record.workerCompletionRequestId
            ? [
              `Worker completion: ${record.workerCompletionRequestId}`,
              `Result: ${record.workerResultHash}`,
              `Plan: ${record.planId} / ${record.planFingerprint}`,
              `Worker: ${record.workerAgentName} / ${record.workerAgentId}`,
              `Route: ${record.workerRouteFingerprint}`,
            ].map(escapeHtml).join("<br>")
            : "—";
          const details = [
            `<div><strong>Task</strong><br>Domain: ${domain}<br>Complexity: ${complexity}</div>`,
            `<div><strong>Request</strong><br>${request}</div>`,
            `<div><strong>Cause classes</strong><br>${causeClasses}</div>`,
            `<div><strong>Capability evidence</strong><br>${capabilityEvidence}</div>`,
            `<div><strong>Final linkage</strong><br>${audit}</div>`,
          ].join("");
          return `<tr><td>${timestamp}</td><td>${verdict}</td><td>${judge}</td><td>${agentJudged}</td><td>${model}</td><td><details class="result-details"><summary>Details</summary><div class="result-details-grid">${details}</div></details></td></tr>`;
        }).join("");
      const verdictLabels: readonly (readonly [string, string])[] = [
        ["approved", "Approved"],
        ["needs_revision", "Needs revision"],
        ["rejected", "Rejected"],
        ["needs_input", "Needs input"],
      ];
      const topModelSampleTotal = topModels.reduce((sum, model) =>
        sum + (typeof model.sampleCount === "number" ? model.sampleCount : 0), 0);
      const topModelRows = topModels.length > 0
        ? topModels.map((model) => {
          const byVerdict = isRecord(model.byVerdict) ? model.byVerdict : null;
          const counts = verdictLabels.map(([verdict, label]) =>
            `${label} ${typeof byVerdict?.[verdict] === "number" ? byVerdict[verdict] : 0}`).join(", ");
          const sampleCount = typeof model.sampleCount === "number"
            ? model.sampleCount
            : 0;
          const sharePercent = topModelSampleTotal > 0
            ? Math.round((sampleCount / topModelSampleTotal) * 100)
            : 0;
          const verdictPercent = (count: number) =>
            sampleCount > 0 ? Math.round((count / sampleCount) * 100) : 0;
          const segments = verdictLabels.map(([verdict, label]) => {
            const count = typeof byVerdict?.[verdict] === "number"
              ? byVerdict[verdict]
              : 0;
            if (count <= 0) return "";
            const widthPercent = sampleCount > 0
              ? (count / sampleCount) * 100
              : 0;
            const text = `${count} · ${verdictPercent(count)}%`;
            // Hide in-bar text on narrow segments to avoid overcrowding; the title keeps it available.
            const barText = widthPercent >= 12 ? text : "";
            return `<span class="verdict-segment ${verdict}" style="width: ${widthPercent}%" title="${escapeHtml(`${label}: ${text}`)}">${barText}</span>`;
          }).join("");
          return `<div class="model-chart-row">
            <div class="model-chart-label"><strong>${escapeHtml(typeof model.label === "string" ? model.label : "Unknown")}</strong><span>${sampleCount} sample${sampleCount === 1 ? "" : "s"} · ${sharePercent}% of shown samples</span></div>
            <div class="verdict-bar" role="img" aria-label="${escapeHtml(`${model.label}: ${counts}`)}">${segments}</div>
            <div class="verdict-counts">${verdictLabels.map(([verdict, label]) => {
              const count = typeof byVerdict?.[verdict] === "number"
                ? byVerdict[verdict]
                : 0;
              return `<span class="${verdict}">${escapeHtml(label)} <strong>${count}</strong> · ${verdictPercent(count)}%</span>`;
            }).join("")}</div>
          </div>`;
        }).join("")
        : '<p class="muted" role="status">No model comparisons yet. Complete more tasks and record outcomes to compare models.</p>';

      setAroWebviewHtml(panel, context.extensionUri, "judge-metrics");
      void panel.webview.postMessage({
        type: "state",
        page: "judge-metrics",
        payload: {
          verdictCount: verdicts.length,
          topModels,
          sampleCount: topModelSampleTotal,
        },
      });
    }

    panel.webview.onDidReceiveMessage((message) => {
      if (message.command === "refresh" || message.type === "refresh") {
        render();
      }
    });

    render();
  }

  async function openModelSettings(
    selection: OpenPanelOptions = {},
  ): Promise<void> {
    const requestedSection = typeof selection.section === "string"
      && ["matrix", "capabilities"].includes(selection.section)
      ? selection.section
      : "matrix";
    if (modelSettingsState?.panel) {
      modelSettingsState.panel.reveal(vscode.ViewColumn.Active);
      await modelSettingsState.panel.webview.postMessage({
        type: "state",
        page: "routing-matrix",
        payload: { section: requestedSection, targetType: selection?.targetType ?? "global" },
      });
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.modelSettings",
      requestedSection === "capabilities" ? "Model Capabilities" : "Routing Matrix",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    modelSettingsState = {
      panel,
      async select(
        nextSelection: OpenPanelOptions,
        nextSection?: string,
      ) {
        await panel.webview.postMessage({
          type: "state",
          page: "routing-matrix",
          payload: { section: nextSection, targetType: nextSelection?.targetType ?? "global" },
        });
      },
      async refreshInventory() {},
      async refreshInventoryIfNeeded() {},
    };
    panel.onDidDispose(() => { modelSettingsState = null; });
    panel.webview.onDidReceiveMessage(async (message) => {
      if (typeof message !== "object" || message === null) return;
      if ("type" in message && message.type === "refresh") {
        await panel.webview.postMessage({
          type: "state",
          page: "routing-matrix",
          payload: { section: requestedSection, targetType: selection?.targetType ?? "global" },
        });
      }
    });
    setAroWebviewHtml(panel, context.extensionUri, "routing-matrix");
    await panel.webview.postMessage({
      type: "state",
      page: "routing-matrix",
      payload: { section: requestedSection, targetType: selection?.targetType ?? "global" },
    });
  }

  function toAgentNode(
    agent: DiscoveredAgent,
    {
      checkable = true,
      description,
    }: { checkable?: boolean; description?: string } = {},
  ): AroTreeItem {
    const node: AroTreeItem = new vscode.TreeItem(agent.name, vscode.TreeItemCollapsibleState.None);
    node.id = `aro-mgmt.agent.${agent.id}`;
    node.agent = agent;
    node.contextValue = "agent";
    const classification = normalizeAgentClassificationRecord(agent.classification);
    const domain = classification !== null && isVerifiedAgentClassification(classification)
      ? classification.domain
      : "";
    const provenanceKind = classification?.setLastBy === "user"
      ? "user-set-last"
      : classification?.setLastBy === "aro"
        ? "aro-set-last"
        : null;
    const provenanceIcon = provenanceKind ? getAroProvenanceIcon(provenanceKind) : "";
    const baseDescription = description ?? domain;
    node.description = baseDescription ? `${provenanceIcon} ${baseDescription}` : provenanceIcon;
    node.tooltip = domain
      ? `Select to open Model Settings for the ${domain} domain.`
      : "Select to open Model Settings.";
    node.accessibilityInformation = {
      label: `${agent.name}. ${domain ? `Assigned domain: ${domain}. ` : ""}${baseDescription}`,
    };
    node.command = {
      command: "aro-mgmt.openModelSettings",
      title: `Show ${agent.name} in Model Settings`,
      arguments: [{
        agentId: agent.id,
        targetType: "domain",
        targetId: domain,
      }],
    };
    return node;
  }

  let initialTreeFillStarted = false;
  let marketplaceRegisteredCache: boolean | null = null;
  let pluginInstallationStatesCache:
    | Record<string, string>
    | null = null;
  let pluginInstallationDetailsCache:
    | Record<string, { state: string; version: string | null }>
    | null = null;

  async function refreshPluginDetection() {
    const detectionStartedAt = startTiming("Plugin support and marketplace detection");
    try {
      pluginSupportCache = await detectPluginSupport(vscode);
      marketplaceRegisteredCache = await checkMarketplaceRegisteredImpl(vscode);
      const syncedPluginRoots = [];
      const extensionStoragePath = typeof context.globalStorageUri?.fsPath === "string"
        ? context.globalStorageUri.fsPath
        : null;
      if (extensionStoragePath) {
        syncedPluginRoots.push(
          path.join(
            path.dirname(extensionStoragePath),
            "github.copilot-chat",
            "agentPlugins",
          ),
        );
      }
      pluginInstallationStatesCache = getCopilotPluginInstallationStates(
        getAroMarketplacePluginNames(),
        undefined,
        { syncedPluginRoots },
      );
      const rawPluginDetails = getCopilotPluginInstallationDetails(
        getAroMarketplacePluginNames(),
        undefined,
        { syncedPluginRoots },
      );
      pluginInstallationDetailsCache = {};
      for (const [pluginId, detail] of Object.entries(rawPluginDetails)) {
        if (!isRecord(detail)) continue;
        pluginInstallationDetailsCache[pluginId] = {
          state: typeof detail.state === "string" ? detail.state : "Unknown",
          version: typeof detail.version === "string" ? detail.version : null,
        };
      }
    } finally {
      endTiming("Plugin support and marketplace detection", detectionStartedAt);
    }
    updateModelInventoryStatusBar();
    treeChanges.fire();
  }

  void refreshPluginDetection();

  const agentManagerTree = {
    onDidChangeTreeData: treeChanges.event,
    getTreeItem: (element: AroTreeItem): AroTreeItem => element,
    async getChildren(element?: AroTreeItem): Promise<AroTreeItem[]> {
      const isInitialRootFill = !element && !initialTreeFillStarted;
      if (isInitialRootFill) initialTreeFillStarted = true;
      const initialTreeFillStartedAt = isInitialRootFill
        ? startTiming("Initial agent tree getChildren fill")
        : null;
      if (element?.children) {
        return element.children;
      }
      if (element?.modelMembers) {
        return element.modelMembers;
      }
      if (element?.members) {
        return element.members.map((agent) => toAgentNode(agent));
      }
      if (element) {
        return [];
      }

      try {
        applyAgentCatalog(
          discoverHostAgents(),
        );
      } catch {
        if (initialTreeFillStartedAt !== null) {
          endTiming("Initial agent tree getChildren fill", initialTreeFillStartedAt);
        }
      }
      const statusNode = (
        label: string,
        description: string,
        icon: string,
      ): AroTreeItem => {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
        item.description = description;
        if (icon) {
          item.iconPath = new vscode.ThemeIcon(icon);
        }
        return item;
      };
      const sectionNode = (
        label: string,
        icon: string,
        children: AroTreeItem[],
      ): AroTreeItem => {
        const item: AroTreeItem = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = new vscode.ThemeIcon(icon);
        item.children = children;
        return item;
      };

      const commandNode = (
        label: string,
        icon: string,
        command: string,
        title: string,
      ): AroTreeItem => {
        const item = statusNode(label, "", icon);
        item.command = { command, title };
        return item;
      };
      const agentInventory = commandNode(
        "Agents",
        "organization",
        "aro-mgmt.openAgentCatalog",
        "Open Agents",
      );

      const marketplace = sectionNode("Marketplace", "globe", [
        (() => {
            const node = statusNode(
              "Browse Aro's Marketplace",
              "",
              "globe",
            );
            node.tooltip = "Open the canonical Aro Marketplace in Copilot.";
            node.accessibilityInformation = {
              label: typeof node.label === "string" ? node.label : "",
            };
            node.command = {
              command: "aro-mgmt.openMarketplace",
              title: "Browse Aro's Marketplace",
            };
            return node;
          })(),
        marketplaceRegisteredCache === true
          ? null
          : (() => {
            const node = statusNode(
              "Add Aro's Marketplace",
              "",
              "add",
            );
            node.tooltip = "Register the canonical Aro Marketplace.";
            node.accessibilityInformation = {
              label: typeof node.label === "string" ? node.label : "",
            };
            node.command = {
              command: "aro-mgmt.addMarketplace",
              title: "Add Aro's Marketplace",
            };
            return node;
          })(),
        (() => {
          const states = pluginInstallationStatesCache ?? getCopilotPluginInstallationStates();
          const state = states["aro-agents"];
          const catalogVersion = getAroMarketplaceCatalogItem(
            "aro-agents",
          )?.version;
          const supportEnabled = pluginSupportCache?.status === "enabled";
          const installSupported = supportEnabled
            && pluginSupportCache?.supportCommands?.includes("workbench.action.chat.installPluginFromSource");
          const checkingSupport = pluginSupportCache === null;
          const registered = marketplaceRegisteredCache === true;
          const description = registered
            ? checkingSupport
              ? "Checking plugin support"
              : state === "Installed"
                ? `Installed${catalogVersion ? ` v${catalogVersion}` : ""}`
                : state === "Missing"
                  ? "Not installed"
                  : ""
            : catalogVersion
              ? `Version ${catalogVersion}`
              : "";
          const node = statusNode(
            registered ? "Aro agents" : "Install Aro agents",
            description,
            "extensions",
          );
          node.tooltip = checkingSupport
            ? "Checking whether Copilot Chat plugin support is available."
            : state === "Unknown"
              ? "Refresh plugin status detection. Plugin support availability does not prevent refresh."
              : !installSupported
                ? "Copilot Chat plugin installation support is unavailable. Use Browse Marketplace for available guidance."
              : state === "Installed"
                ? "Install is available for the Aro Agents plugin in the canonical Marketplace."
                : "Install the Aro Agents plugin from the canonical Marketplace.";
          node.accessibilityInformation = {
            label: `${typeof node.label === "string" ? node.label : ""}. ${node.description}`,
          };
          if (!checkingSupport && installSupported) {
            node.command = {
              command: "aro-mgmt.installAroAgents",
              title: "Install Aro Agents plugin",
            };
          }
          return node;
        })(),
        (() => {
          const states = pluginInstallationStatesCache ?? getCopilotPluginInstallationStates();
          const state = states["aro-skills"];
          const catalogVersion = getAroMarketplaceCatalogItem(
            "aro-skills",
          )?.version;
          const supportEnabled = pluginSupportCache?.status === "enabled";
          const installSupported = supportEnabled
            && pluginSupportCache?.supportCommands?.includes("workbench.action.chat.installPluginFromSource");
          const checkingSupport = pluginSupportCache === null;
          const registered = marketplaceRegisteredCache === true;
          const description = registered
            ? checkingSupport
              ? "Checking plugin support"
              : state === "Installed"
                ? `Installed${catalogVersion ? ` v${catalogVersion}` : ""}`
                : state === "Missing"
                  ? "Not installed"
                  : ""
            : catalogVersion
              ? `Version ${catalogVersion}`
              : "";
          const node = statusNode(
            registered ? "Aro skills" : "Install Aro skills",
            description,
            "extensions",
          );
          node.tooltip = checkingSupport
            ? "Checking whether Copilot Chat plugin support is available."
            : state === "Unknown"
              ? "Refresh plugin status detection. Plugin support availability does not prevent refresh."
              : !installSupported
                ? "Copilot Chat plugin installation support is unavailable. Use Browse Marketplace for available guidance."
              : state === "Installed"
                ? "Install is available for the Aro Skills plugin in the canonical Marketplace."
                : "Install the Aro Skills plugin from the canonical Marketplace.";
          node.accessibilityInformation = { label: `${node.label}. ${node.description}` };
          if (!checkingSupport && installSupported) {
            node.command = {
              command: "aro-mgmt.installAroSkills",
              title: "Install Aro Skills plugin",
            };
          }
          return node;
        })(),
        (() => {
          const details = pluginInstallationDetailsCache
            ?? getCopilotPluginInstallationDetails();
          const monitor = details["aro-agent-monitor"] ?? {
            state: "Unknown",
            version: null,
          };
          const catalogVersion = getAroMarketplaceCatalogItem(
            "aro-agent-monitor",
          )?.version;
          const registered = marketplaceRegisteredCache === true;
          const state = monitor.state;
          const installedVersion = typeof monitor.version === "string"
            ? monitor.version
            : null;
          const supportEnabled = pluginSupportCache?.status === "enabled";
          const installSupported = supportEnabled
            && pluginSupportCache?.supportCommands?.includes("workbench.action.chat.installPluginFromSource");
          const checkingSupport = pluginSupportCache === null;
          const monitorAction = state === "Missing"
            ? {
              label: registered
                ? "Aro Agent Monitor"
                : "Install Aro Agent Monitor",
              command: "aro-mgmt.installAroAgentMonitor",
              title: "Install Aro Agent Monitor",
            }
            : state === "Installed" && installedVersion
              && installedVersion !== catalogVersion
              ? {
                label: "Aro Agent Monitor",
                command: "aro-mgmt.updateAroAgentMonitor",
                title: "Update Aro Agent Monitor",
              }
              : state === "Installed" && installedVersion
                && installedVersion === catalogVersion
                ? {
                  label: "Aro Agent Monitor",
                  command: null,
                  title: "Aro Agent Monitor is current",
                }
                : {
                  label: registered
                    ? "Aro Agent Monitor"
                    : "Install Aro Agent Monitor",
                  command: "aro-mgmt.refreshMarketplaceStatus",
                  title: "Refresh Aro Agent Monitor status",
                };
          const description = registered
            ? checkingSupport
              ? "Checking plugin support"
              : state === "Unknown"
                ? ""
                : monitorAction.command === null
                  ? `Installed v${catalogVersion ?? ""}`
                  : state === "Installed"
                    ? `Update v${catalogVersion ?? installedVersion ?? ""}`
                    : "Not installed"
            : catalogVersion
              ? `Version ${catalogVersion}`
              : "";
          const node = statusNode(monitorAction.label, description, "extensions");
          node.tooltip = checkingSupport
            ? "Checking whether Copilot Chat plugin support is available."
            : state === "Unknown"
              ? "Refresh plugin status detection. Plugin support availability does not prevent refresh."
              : monitorAction.command === null
                ? `Aro Agent Monitor ${catalogVersion} is installed and current.`
              : !installSupported
                ? "Copilot Chat plugin installation support is unavailable. Use Browse Marketplace for available guidance."
              : monitorAction.command === "aro-mgmt.updateAroAgentMonitor"
                ? "Update the Aro Agent Monitor canvas from the canonical Marketplace."
                : "Install the Aro Agent Monitor canvas from the canonical Marketplace.";
          node.accessibilityInformation = { label: `${node.label}. ${node.description}` };
          if (monitorAction.command) {
            node.command = {
              command: monitorAction.command,
              title: monitorAction.title,
            };
          }
          return node;
        })(),
      ].filter((child): child is AroTreeItem => child !== null));
      marketplace.contextValue = "marketplace";
      marketplace.tooltip = "Refresh marketplace registration and plugin status detection.";
      marketplace.accessibilityInformation = { label: "Marketplace" };

      const modelPolicy = sectionNode("Models", "settings-gear", [
        commandNode(
          "Capabilities",
          "symbol-property",
          "aro-mgmt.openModelCapabilities",
          "Open Capabilities",
        ),
        commandNode(
          "Routing Matrix",
          "table",
          "aro-mgmt.openModelSettings",
          "Open Routing Matrix",
        ),
      ]);
      const operationChildren = [
        commandNode("Control Center", "dashboard", "aro-mgmt.openControlCenter", "Open Aro Control Center"),
        commandNode("Health", "pulse", "aro-mgmt.openRoutingHealth", "Open Health"),
        commandNode("Evolution", "sparkle", "aro-mgmt.openEvolution", "Open Aro Evolution"),
        commandNode("Routing Insights", "graph", "aro-mgmt.openRoutingInsights", "Open Routing Insights"),
        commandNode("Judge Metrics", "graph", "aro-mgmt.openJudgeMetrics", "Open Judge Metrics"),
        commandNode("Diagnostics", "bug", "aro-mgmt.openDiagnostics", "Open Diagnostics"),
      ];
      operationChildren.push(
        (() => {
          const title = regressionRunner
            ? "Open Regression Runner"
            : "Open Regression Status";
          const node = commandNode(
            "Regression",
            "beaker",
            regressionRunner
              ? regressionContributionIds.openCommand
              : "aro-mgmt.openRegressionStatus",
            title,
          );
          node.tooltip = title;
          return node;
        })(),
      );
      const operations = sectionNode("Operations", "tools", operationChildren);
      if (initialTreeFillStartedAt !== null) {
        endTiming("Initial agent tree getChildren fill", initialTreeFillStartedAt);
      }
      return [agentInventory, marketplace, modelPolicy, operations];
    },
  };

  async function collectActiveRegressionCorrelationIds(): Promise<string[]> {
    if (!regressionRunner) return [];
    const listed: unknown = await regressionRunner.list();
    if (!Array.isArray(listed)) return [];
    const ids: string[] = [];
    for (const run of listed) {
      if (!isRecord(run) || !Array.isArray(run.attempts)) continue;
      for (const attempt of run.attempts) {
        if (!isRecord(attempt)
          || typeof attempt.state !== "string"
          || typeof attempt.correlationId !== "string"
          || !["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)) continue;
        ids.push(attempt.correlationId);
      }
    }
    return ids;
  }

  function getCombinedJudgeVerdicts(): JudgeVerdictRecord[] {
    const workspaceVerdicts = normalizeJudgeVerdictHistory(
      context.workspaceState.get(JUDGE_VERDICTS_KEY, []),
    );
    const globalVerdicts = normalizeJudgeVerdictHistory(
      context.globalState.get(JUDGE_VERDICTS_GLOBAL_KEY, []),
    );
    const combined = [...workspaceVerdicts, ...globalVerdicts]
      .flatMap((record): JudgeVerdictRecord[] =>
        isRecord(record)
          ? [{
            ...(typeof record.timestamp === "string" || typeof record.timestamp === "number"
              ? { timestamp: record.timestamp }
              : {}),
            ...(typeof record.requestId === "string" ? { requestId: record.requestId } : {}),
            ...(typeof record.reviewPhase === "string" ? { reviewPhase: record.reviewPhase } : {}),
            ...(typeof record.agentId === "string" ? { agentId: record.agentId } : {}),
            ...(typeof record.workerName === "string" ? { workerName: record.workerName } : {}),
            ...(typeof record.verdict === "string" ? { verdict: record.verdict } : {}),
          }]
          : []);
    const seen = new Set();
    return combined
      .filter((record) => {
        const identity = record.requestId
          ? `request:${record.requestId}:${record.reviewPhase}`
          : `${record.agentId || record.workerName}:${record.timestamp}`;
        return seen.has(identity) ? false : (seen.add(identity), true);
      })
      .sort((a, b) => {
        const aTime = typeof a.timestamp === "number"
          ? a.timestamp
          : typeof a.timestamp === "string"
            ? Date.parse(a.timestamp)
            : 0;
        const bTime = typeof b.timestamp === "number"
          ? b.timestamp
          : typeof b.timestamp === "string"
            ? Date.parse(b.timestamp)
            : 0;
        return bTime - aTime;
      });
  }

  const registrationStartedAt = startTiming("Tree provider and command registration");
  const agentTreeView = vscode.window.createTreeView("aro-mgmt.agentManagement", {
    treeDataProvider: agentManagerTree,
  });

  context.subscriptions.push(
    output,
    treeChanges,
    agentTreeView,
    registerModelPolicyTool(),
    registerRoutingTools(),
    ...registerAgentCatalogTools(),
    registerDispatchCoordinatorTools(),
    registerPayloadHashTool(vscode, createLanguageModelToolResult),
    vscode.commands.registerCommand(
      "aro-mgmt.openRegressionStatus",
      () => regressionStatusView.show(),
    ),
    ...(regressionRunner ? [
      vscode.commands.registerCommand(
        regressionContributionIds.openCommand,
        () => regressionView?.show(),
      ),
      vscode.commands.registerCommand(regressionContributionIds.runCommand, async (options) => {
        try {
          const result = ["rerunBatchAutomation", "rerunBatch"].includes(options?.action)
            ? await regressionRunner.rerunBatchAutomation(
              options.batchId,
              options.preflight,
              {
                onFailPolicy: options.onFailPolicy ?? options.onFail,
                stopAfterThreeFails: options.stopAfterThreeFails,
              },
            )
            : options?.action === "startBatchAutomation"
            ? await regressionRunner.startBatchAutomation(
              options.batchId,
              options.preflight,
              {
                onFailPolicy: options.onFailPolicy ?? options.onFail,
                stopAfterThreeFails: options.stopAfterThreeFails,
              },
            )
            : ["continueBatchAutomation", "continueBatch"].includes(options?.action)
              ? await regressionRunner.continueBatchAutomation(
                options.batchId,
                options.preflight,
                {
                  onFailPolicy: options.onFailPolicy ?? options.onFail,
                  stopAfterThreeFails: options.stopAfterThreeFails,
                },
              )
              : await regressionRunner.begin({
                catalogId: options?.catalogId,
                runId: options?.runId,
                batchId: options?.batchId,
                preflight: options?.preflight,
                explicitConfirmation: options?.explicitConfirmation,
              });
          const resultRecord = isRecord(result) ? result : null;
          if (!resultRecord) {
            throw new Error("Regression runner did not return a result object.");
          }
          if (!["AWAITING_CALLBACK", "PASS", "FAIL", "SKIPPED"]
            .includes(typeof resultRecord.outcome === "string" ? resultRecord.outcome : "")) {
            const reason = Array.isArray(resultRecord.errors)
              ? resultRecord.errors.filter((entry): entry is string => typeof entry === "string").join(" ")
              : "Regression execution did not complete.";
            output.appendLine(
              `[Aro Management regression] ERROR execution incomplete: ${String(resultRecord.outcome)}: ${reason}`,
            );
            regressionView?.refresh();
            return {
              accepted: false,
              outcome: typeof resultRecord.outcome === "string"
                ? resultRecord.outcome
                : "EXECUTION_FAILED",
              reason,
              activeCorrelationIds: await collectActiveRegressionCorrelationIds(),
              runId: typeof resultRecord.runId === "string" ? resultRecord.runId : undefined,
              correlationId: typeof resultRecord.correlationId === "string" ? resultRecord.correlationId : undefined,
              requestId: typeof resultRecord.requestId === "string" ? resultRecord.requestId : undefined,
            };
          }
          regressionView?.refresh();
          return {
            accepted: true,
            outcome: typeof resultRecord.outcome === "string" ? resultRecord.outcome : "UNKNOWN",
            runId: typeof resultRecord.runId === "string" ? resultRecord.runId : undefined,
            correlationId: typeof resultRecord.correlationId === "string" ? resultRecord.correlationId : undefined,
            requestId: typeof resultRecord.requestId === "string" ? resultRecord.requestId : undefined,
          };
        } catch (error) {
          const caught = normalizeError(error);
          const caughtRecord = isRecord(error) ? error : null;
          output.appendLine(
            `[Aro Management regression] ERROR execution failed: ${caught.message
              || "runner did not return an accepted result."}`,
          );
          regressionView?.refresh();
          return {
            accepted: false,
            outcome: "EXECUTION_FAILED",
            reason: caught.message || "Regression Language Model execution failed.",
            activeCorrelationIds: await collectActiveRegressionCorrelationIds(),
            runId: typeof caughtRecord?.runId === "string" ? caughtRecord.runId : undefined,
            correlationId: typeof caughtRecord?.correlationId === "string" ? caughtRecord.correlationId : undefined,
            requestId: typeof caughtRecord?.requestId === "string" ? caughtRecord.requestId : undefined,
          };
        }
      }),
    ] : []),
    vscode.commands.registerCommand("aro-mgmt.openModelSettings", openModelSettings),
    vscode.commands.registerCommand("aro-mgmt.refreshModelInventory", () =>
      refreshModelInventorySnapshot({
        force: true,
        explicitRefresh: true,
      })),
    vscode.commands.registerCommand("aro-mgmt.openModelCapabilities", (selection) =>
      openModelSettings({ ...selection, section: "capabilities" })),
    vscode.commands.registerCommand("aro-mgmt.openAgentCatalog", openAgentCatalog),
    vscode.commands.registerCommand(
      "aro-mgmt.openEvolution",
      openEvolution,
    ),
    vscode.commands.registerCommand("aro-mgmt.addMarketplace", async () => {
      const choice = await vscode.window.showWarningMessage(
        "Add the Aro marketplace to the global chat.plugins.marketplaces setting?",
        { modal: true },
        "Add",
      );
      if (choice !== "Add") return;
      try {
        const added = await ensureMarketplaceRegistered(vscode);
        await refreshPluginDetection();
        await vscode.window.showInformationMessage(
          added
            ? "Aro marketplace added."
            : "Aro marketplace is already registered.",
        );
      } catch (error) {
        await vscode.window.showErrorMessage(
          `Could not add the Aro marketplace: ${normalizeError(error).message}`,
        );
      }
    }),
    vscode.commands.registerCommand("aro-mgmt.openMarketplace", async () => {
      const support = await detectPluginSupport(vscode);
      if (support.status === "enabled"
        && support.supportCommands?.includes("workbench.action.chat.managePlugins")) {
        await vscode.commands.executeCommand("workbench.action.chat.managePlugins");
      } else {
        await vscode.env.openExternal(
          vscode.Uri.parse("https://github.com/UtopikPrompt/aro-marketplace"),
        );
      }
      await refreshPluginDetection();
    }),
    vscode.commands.registerCommand("aro-mgmt.refreshMarketplaceStatus", () => refreshPluginDetection()),
    vscode.commands.registerCommand("aro-mgmt.refreshAgentDiscovery", () => {
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      void scheduleAutomaticAgentClassification();
    }),
    vscode.commands.registerCommand("aro-mgmt.openRoutingHealth", openRoutingHealth),
    vscode.commands.registerCommand("aro-mgmt.openRoutingInsights", openRoutingInsights),
    vscode.commands.registerCommand("aro-mgmt.toggleRoutingEnabled", toggleRoutingEnabled),
    vscode.commands.registerCommand("aro-mgmt.openControlCenter", openControlCenter),
    vscode.commands.registerCommand("aro-mgmt.openJudgeMetrics", openJudgeMetrics),
    vscode.commands.registerCommand("aro-mgmt.installAroAgents", async () => {
      const support = await detectPluginSupport(vscode);
      pluginSupportCache = support;
      treeChanges.fire();
      if (support.status !== "enabled"
        || !support.supportCommands?.includes("workbench.action.chat.installPluginFromSource")) {
        const choice = await vscode.window.showWarningMessage(
          "Installing Aro Agents is unavailable because Copilot Chat plugin installation support is not enabled. Use Browse Marketplace instead.",
          "Open Marketplace",
          "Refresh",
        );
        if (choice === "Open Marketplace") {
          await vscode.commands.executeCommand("aro-mgmt.openMarketplace");
        } else if (choice === "Refresh") {
          await refreshPluginDetection();
        }
        return;
      }
      await installAroAgents(vscode);
      await refreshPluginDetection();
    }),
    vscode.commands.registerCommand("aro-mgmt.installAroSkills", async () => {
      const support = await detectPluginSupport(vscode);
      pluginSupportCache = support;
      treeChanges.fire();
      if (support.status !== "enabled"
        || !support.supportCommands?.includes("workbench.action.chat.installPluginFromSource")) {
        const choice = await vscode.window.showWarningMessage(
          "Installing Aro Skills is unavailable because Copilot Chat plugin installation support is not enabled. Use Browse Marketplace instead.",
          "Open Marketplace",
          "Refresh",
        );
        if (choice === "Open Marketplace") {
          await vscode.commands.executeCommand("aro-mgmt.openMarketplace");
        } else if (choice === "Refresh") {
          await refreshPluginDetection();
        }
        return;
      }
      await installAroSkills(vscode);
      await refreshPluginDetection();
    }),
    vscode.commands.registerCommand("aro-mgmt.installAroAgentMonitor", async () => {
      const support = await detectPluginSupport(vscode);
      pluginSupportCache = support;
      treeChanges.fire();
      if (support.status !== "enabled"
        || !support.supportCommands?.includes("workbench.action.chat.installPluginFromSource")) {
        const choice = await vscode.window.showWarningMessage(
          "Installing Aro Agent Monitor is unavailable because Copilot Chat plugin installation support is not enabled. Use Browse Marketplace instead.",
          "Open Marketplace",
          "Refresh",
        );
        if (choice === "Open Marketplace") {
          await vscode.commands.executeCommand("aro-mgmt.openMarketplace");
        } else if (choice === "Refresh") {
          await refreshPluginDetection();
        }
        return;
      }
      await installAroAgentMonitor(vscode);
      await refreshPluginDetection();
    }),
    vscode.commands.registerCommand("aro-mgmt.updateAroAgentMonitor", () =>
      vscode.commands.executeCommand("aro-mgmt.installAroAgentMonitor"),
    ),
    vscode.commands.registerCommand("aro-mgmt.openDiagnostics", async () => {
      refreshDiagnostics(true);
      await diagnosticsView.show([
        {
          category: "Health/State",
          status: "info",
          summary: "Diagnostics collected",
          timestamp: new Date().toISOString(),
        },
      ]);
    }),
    vscode.commands.registerCommand("aro-mgmt.runHealthCheck", async () => {
      const text = refreshDiagnostics(true);
      const requiredExtensions = [
        "GitHub.copilot-chat",
      ];
      const missing = requiredExtensions.filter(
        (extensionId) => !vscode.extensions.getExtension(extensionId),
      );
      const inactive = requiredExtensions.filter((extensionId) => {
        const extension = vscode.extensions.getExtension(extensionId);
        return extension?.isActive === false;
      });

      if (missing.length === 0 && inactive.length === 0) {
        vscode.window.showInformationMessage(
          "Aro Management: VS Code extension health passed. Native plugin setup remains separately attested as Unknown or Confirmed.",
        );
      } else {
        const issues = [];
        if (missing.length > 0) {
          issues.push(`missing ${missing.length}`);
        }
        if (inactive.length > 0) {
          issues.push(`inactive ${inactive.length}`);
        }
        vscode.window.showWarningMessage(
          `Aro Management: health check found ${issues.join(" and ")} required extension(s).`,
        );
      }
      return text;
    }),
    vscode.commands.registerCommand("aro-mgmt.showAgentContent", async (item) => {
      try {
        await openAgentDefinition(item?.agent);
      } catch (error) {
        const caught = normalizeError(error);
        const caughtRecord = isRecord(error) ? error : null;
        const missing = (typeof caughtRecord?.code === "string"
          && ["ENOENT", "ENOTDIR", "EISDIR"].includes(caughtRecord.code))
          || /ENOENT|ENOTDIR|no such file|not a directory/i.test(caught.message);
        if (missing) {
          void vscode.window.showWarningMessage(
            "The agent definition file is no longer available. Refreshing agent discovery.",
          );
          treeChanges.fire();
          agentCatalogState?.refresh?.();
        } else {
          void vscode.window.showErrorMessage(`Could not open agent definition: ${caught.message}`);
        }
      }
    }),
    vscode.commands.registerCommand("aro-mgmt.copyDiagnostics", async () => {
      const text = refreshDiagnostics(false);
      await vscode.env.clipboard.writeText(text);
      vscode.window.showInformationMessage("Aro Management diagnostics copied.");
    }),
  );
  endTiming("Tree provider and command registration", registrationStartedAt);
  void scheduleAutomaticAgentClassification();
  logTiming("Activation complete");

}

function compareVersions(
  a: string | null | undefined,
  b: string,
): number | null {
  if (a === b) return 0;
  if (!a || !b) return null;

  const aParts = a.split('.').map(p => parseInt(p, 10) || 0);
  const bParts = b.split('.').map(p => parseInt(p, 10) || 0);

  const maxLength = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLength; i++) {
    const aVal = i < aParts.length ? (aParts[i] ?? 0) : 0;
    const bVal = i < bParts.length ? (bParts[i] ?? 0) : 0;

    if (aVal < bVal) return -1;
    if (aVal > bVal) return 1;
  }

  return 0;
}

async function detectPluginSupport(
  vscode: typeof import("vscode"),
): Promise<PluginSupportStatus> {
  const PLUGIN_SUPPORT_MIN_VERSION = "1.116.0";
  const COPILOT_CHAT_EXTENSION_ID = "GitHub.copilot-chat";
  const PLUGIN_SUPPORT_COMMANDS = Object.freeze([
    "workbench.action.chat.managePlugins",
    "workbench.action.chat.installPluginFromSource",
  ]);

  const versionSupported = compareVersions(
    vscode?.version,
    PLUGIN_SUPPORT_MIN_VERSION,
  );
  if (versionSupported === null || versionSupported < 0) {
    return {
      status: "unknown",
      reason: `This detection requires VS Code ${PLUGIN_SUPPORT_MIN_VERSION} or later.`,
      settingRegistered: false,
      settingEnabled: null,
      copilotExtensionPresent: false,
      supportCommands: [],
    };
  }

  let settingEnabled = null;
  let settingRegistered = false;
  let copilotExtensionPresent = false;
  let commands = [];
  try {
    const configuration = vscode.workspace.getConfiguration("chat");
    settingRegistered = typeof configuration.inspect("plugins.enabled")?.defaultValue
      === "boolean";
    settingEnabled = configuration.get("plugins.enabled");
    if (typeof settingEnabled !== "boolean") settingEnabled = null;
    copilotExtensionPresent = Boolean(
      vscode.extensions.getExtension(COPILOT_CHAT_EXTENSION_ID),
    );
    commands = typeof vscode.commands.getCommands === "function"
      ? await vscode.commands.getCommands(true)
      : [];
  } catch {
    return {
      status: "unknown",
      reason: "VS Code did not expose all of the supported detection APIs.",
      settingRegistered: false,
      settingEnabled: null,
      copilotExtensionPresent: false,
      supportCommands: [],
    };
  }

  const supportCommands = Array.isArray(commands)
    ? PLUGIN_SUPPORT_COMMANDS.filter((command) => commands.includes(command))
    : [];

  if (!settingRegistered || !copilotExtensionPresent || supportCommands.length === 0) {
    return {
      status: "unknown",
      reason: "Plugin support detection incomplete.",
      settingRegistered,
      settingEnabled,
      copilotExtensionPresent,
      supportCommands,
    };
  }

  return {
    status: settingEnabled ? "enabled" : "disabled",
    reason: settingEnabled
      ? "Copilot Chat is present, plugin support is enabled."
      : "Copilot Chat is present but chat.plugins.enabled is false.",
    settingRegistered,
    settingEnabled,
    copilotExtensionPresent,
    supportCommands,
  };
}

function deactivate() { }

export { activate, aggregateAroHealth, deactivate };