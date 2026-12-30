import * as vscode from "vscode";
import * as crypto from "node:crypto";
import * as fs from "node:fs";
import * as os from "node:os";
import * as path from "node:path";
import { isDeepStrictEqual } from "node:util";
import extensionManifest from "../package.json";
import { createDiagnosticsOrchestration } from "./host/diagnostics";
import { createAgentSkillsSuggestionState } from "./agent-skills-suggestions";
import { PROPOSAL_STORE_KEY, normalizeProposalStore, serializeProposalStore, buildDashboardProposals, buildUpstreamIssuePreview } from "./agent-skills-proposals";
import type { DashboardProposal, ProposalStatus } from "./agent-skills-proposals";
import {
  evolutionDefinitionRelativePath,
  installEvolutionDefinition,
  rollbackEvolutionDefinition,
} from "./evolution-installation";
import { CONTROL_COMMANDS, normalizeDefaultRoutingScope } from "./routing-control-view";
import { getAroMarketplaceCatalogItem, getAroMarketplacePluginNames } from "./marketplace-catalog";
import { ensureMarketplaceRegistered, checkMarketplaceRegistered as checkMarketplaceRegisteredImpl } from "./marketplace-detection";
import { showMarketplaceNotification, installAroAgents, installAroSkills, installAroAgentMonitor } from "./marketplace-notification";
import { runPhase2Stage3Cleanup } from "./phase-2-cleanup";
import { createCapabilityTransferHandlers, handleCapabilityTransferMessage } from "./capability-transfer";
import { registerPayloadHashTool } from "./payload-hash";
import { aggregateAroHealth } from "./health-status";
import { MODEL_INVENTORY_SNAPSHOT_KEY, getModelHostInvocationArgument, isLiveModelInventory } from "./model-inventory-snapshot";
import { PROVIDER_DISPLAY_NAMES_KEY, getProviderDisplayName } from "./provider-display-names";
import { getAgentId, getExtensionChatAgentContributions, groupAgentsByProvider, evaluateAgentRouteTools, DISPATCH_COORDINATOR_KEY, DISPATCH_COMPLETION_TYPES, normalizeDispatchPrepareInput, normalizePlanFingerprint, normalizeWorkerResultHash, normalizeCauseClasses, normalizeModelCapabilityEvidence, JUDGE_CAUSE_CLASSES, INVOCATION_RETURN_ATTESTATIONS, stableJsonFingerprint, createDispatchRequestId, resolveExactAgentIdentity, isApprovedDispatchAliasMatch, evaluateCompetitiveCandidateGate, getAgents, getLiveRuntimeAgentInventory, MODEL_POLICY_KEY, MODEL_POLICY_MODE_KEY, AGENT_CATALOG_KEY, AGENT_CATALOG_CLASSIFIER_MODEL_KEY, AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, AGENT_CLASSIFICATION_SCHEMA_VERSION, normalizeAgentClassificationRecord, isVerifiedAgentClassification, resolveAgentClassification, MODEL_CAPABILITIES_KEY, LEGACY_MODEL_CAPABILITIES_KEY, LEGACY_MODEL_POLICY_KEY, PREVIOUS_MODEL_POLICY_KEY, MODEL_POLICY_DOMAINS, getCopilotPluginInstallationDetails, getCopilotPluginInstallationStates, resolveModelPolicyDomain, ROUTING_HISTORY_KEY, USER_FEEDBACK_KEY, MISSING_AGENT_REQUESTS_KEY, MISSING_AGENT_REQUESTS_QUARANTINE_KEY, MISSING_AGENT_REQUESTS_SCHEMA_VERSION, NO_RIGHT_FIT_TARGET_REPOSITORY, JUDGE_VERDICTS_KEY, JUDGE_VERDICTS_GLOBAL_KEY, JUDGE_CONTEXT_KEY, normalizeUserFeedbackHistory, normalizeUserFeedbackRecord, normalizeMissingAgentRequest, normalizeMissingAgentRequestStore, serializeMissingAgentRequestStore, deduplicateMissingAgentRequests, normalizeJudgeVerdictHistory, normalizeJudgeVerdictRecord, normalizeJudgeContextRecord, getJudgeContextByRequestId, summarizeJudgeMetrics, normalizeModelPolicy, isModelPolicyEnabled, normalizeWorkspaceModelPolicy, normalizeCandidateOrders, normalizeModelCandidate, normalizeModelPolicyMode, normalizeModelPolicyModes, isModelEnabled, effectiveDisabledModels, resolveEffectiveEligibleModels, normalizeModelCapabilities, changeModelCapabilityDomain, resolveEffectiveModelAssignment, createChatFacingModelPolicyResult, resolveConfiguredMatrixAssignment, resolveDispatchModelAttribution, resolveModelCostProfile, summarizeRoutingHistory, normalizeRoutingHistory, verifiedRoutingHistory, normalizeRoutingRecord } from "./agent-manager";
import { EVALUATION_STATE_KEY, readDomainScoreState } from "./domain-score";
import { POLICY_SCHEMA_VERSION, migrateLegacyCapabilities, migrateLegacyPolicy, migrateLegacyWorkspacePolicy, migratePreviousPolicy, PREVIOUS_POLICY_SCHEMA_VERSION } from "./policy-migration";
import { QUALITY_EVIDENCE_KEY, complexityTotal, normalizeComplexity, normalizeEvidenceStore, normalizeSignal, recordExecution, recordJudge, recordLatestLowQualitySignal, serializeEvidenceStore } from "./quality-evidence";
import { createRegressionOrchestration } from "./host/regression";
import { loadDevelopmentEvolutionSamples } from "./evolution-development-samples";
import {
  addAroWorkbenchMessageListener,
  replaceAroWorkbenchMessageListener,
  showAroWorkbench,
  switchAroWorkbenchPage,
} from "./host/panels";
import {
  isRecord,
  normalizeError,
  readToolResultValue,
  type JsonRecord,
} from "./host/shared";
import {
  completionFingerprint,
  dispatchRouteFingerprint,
  findRecordedCompletion,
  readDispatchCoordinatorStore,
  reuseApprovedRoute,
  validatePreparationApproval,
  type DispatchNormalizedInput,
  type DispatchPreparationRecord,
} from "./host/dispatch";
import {
  ModelInventoryLifecycle,
} from "./host/model-inventory";
import type { ModelIdentity, ModelInventoryRecord } from "./model-inventory-snapshot";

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
type WorkspaceModelPolicyDocument =
  ReturnType<typeof normalizeWorkspaceModelPolicy>;

interface WorkspaceModelPolicyFile {
  filePath: string | null;
  document: WorkspaceModelPolicyDocument;
  error: string | null;
  missing?: boolean | undefined;
  rawDocument?: JsonRecord | undefined;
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
  domain?: string;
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

interface PluginSupportStatus {
  status: "unknown" | "enabled" | "disabled";
  reason: string;
  settingRegistered: boolean;
  settingEnabled: boolean | null;
  copilotExtensionPresent: boolean;
  supportCommands: string[];
}

interface EvolutionReadData {
  proposalStore: JsonRecord;
  proposals: readonly (DashboardProposal & { readonly developmentSample?: true })[];
  developmentSamples: JsonRecord;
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
  select?: (
    nextSelection: OpenPanelOptions,
    nextSection?: string,
  ) => void | Promise<void>;
}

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

function getAroProvenanceIcon(
  kind: string,
): string {
  return kind === "user-confirmed" || kind === "user-set-last" ? "✓" : "◎";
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
  const diagnosticsHost = createDiagnosticsOrchestration({
    vscode,
    output,
  });
  function discoverHostAgents(): DiscoveredAgent[] {
    const extensionSource = {
      id: context.extension.id,
      packageJSON: context.extension.packageJSON ?? extensionManifest,
      extensionPath: context.extensionPath,
      isActive: context.extension.isActive,
    };
    const discovered: unknown = getAgents(
      vscode,
      undefined,
      {
        extensionGlobalStoragePath: context.globalStorageUri?.fsPath,
        extensionSources: [extensionSource],
      },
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
  const modelInventoryLifecycle = new ModelInventoryLifecycle({
    vscode,
    context,
    selectModels: () => vscode.lm.selectChatModels(),
    getPluginSupportStatus: () => pluginSupportCache?.status ?? null,
    getRoutingEnabled: () => isModelPolicyEnabled(getModelPolicy()),
  });
  const refreshModelInventorySnapshot = modelInventoryLifecycle.refresh.bind(modelInventoryLifecycle);
  const readCurrentModelInventorySnapshot = modelInventoryLifecycle.readCurrent.bind(modelInventoryLifecycle);
  const modelInventorySettlementChanges = modelInventoryLifecycle.settlementChanges;
  const updateModelInventoryStatusBar = modelInventoryLifecycle.updateStatusBar.bind(modelInventoryLifecycle);

  const activationStartedAt = performance.now();
  const timingEnabled = Boolean(vscode.ExtensionMode)
    && context.extensionMode === vscode.ExtensionMode.Development;
  const regressionHost = await createRegressionOrchestration({
    vscode,
    context,
    output,
    timingEnabled,
    createLanguageModelToolResult,
  });
  const regressionStatusView = regressionHost.statusView;
  const regressionRunner = regressionHost.runner;
  const regressionView = regressionHost.view;
  const regressionContributionIds = regressionHost.contributionIds;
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
  logTiming("Activation start");
  const treeChanges = new vscode.EventEmitter<void>();
  let controlCenterState: AroPanelState | null = null;
  let modelSettingsState: AroPanelState | null = null;
  let agentCatalogState: AroPanelState | null = null;
  let capabilityImportState: AroPanelState | null = null;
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
    capabilityImportState?.refresh?.();
  });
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

  const agentDiscoveryStartedAt = startTiming("Agent discovery");
  try {
    applyAgentCatalog(discoverHostAgents());
  } catch {
    // Catalog discovery remains best-effort during activation.
  }
  endTiming("Agent discovery", agentDiscoveryStartedAt);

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
    const storedProposalState = context.workspaceState.get(PROPOSAL_STORE_KEY);
    if (storedProposalState !== undefined) {
      const normalizedProposalState = normalizeProposalStore(storedProposalState);
      if (!normalizedProposalState.readOnly) {
        const serializedProposalState = serializeProposalStore(normalizedProposalState.records);
        if (serializedProposalState
          && JSON.stringify(storedProposalState) !== JSON.stringify(serializedProposalState)) {
          await context.workspaceState.update(PROPOSAL_STORE_KEY, serializedProposalState);
        }
      }
    }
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
      if (event.affectsConfiguration("chat.plugins.marketplaces")) {
        void refreshPluginDetection();
      }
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

  function getCapabilityModels(): Array<{ vendor: string; id: string; name: string }> {
    const inventory = readCurrentModelInventorySnapshot(
      context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
    );
    const seen = new Set<string>();
    const models: Array<{ vendor: string; id: string; name: string }> = [];
    for (const item of Array.isArray(inventory.models) ? inventory.models : []) {
      if (!isRecord(item)
        || typeof item.vendor !== "string"
        || typeof item.id !== "string") continue;
      const vendor = item.vendor.trim();
      const id = item.id.trim();
      if (!vendor || !id) continue;
      const key = `${vendor}\u0000${id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      models.push({
        vendor,
        id,
        name: typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : id,
      });
    }
    return models;
  }

  function getCapabilityProviders(): Array<{ id: string; name: string }> {
    const aliases = context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {});
    const providerIds = [...new Set(
      getCapabilityModels()
        .map((model) => model.vendor)
        .filter((providerId) => Boolean(providerId)),
    )];
    return providerIds.map((providerId) => ({
      id: providerId,
      name: getProviderDisplayName(providerId, aliases),
    }));
  }

  function getDomainScoreRecords() {
    return [...readDomainScoreState(context.globalState.get(EVALUATION_STATE_KEY)).records];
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
  ) {
    return [...new Set([
      ...agents.map((agent) => agent.modelPolicyDomain),
      ...getModelCapabilities().map((capability) => capability.domain),
    ].filter((domain): domain is string =>
      typeof domain === "string" && MODEL_POLICY_DOMAINS.includes(domain)))];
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
          domain: inputFields?.domain,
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
        if (!record?.domain) {
          throw new Error(
            "Invalid NO_RIGHT_FIT request. Use the canonical schema: supply event=NO_RIGHT_FIT, a canonical domain, non-empty sanitized requested_task and suggested_role, and target_repository=UtopikPrompt/aro-agents-for-copilot. attempted_specialists, searched_specialists, required_tools, and privacy.redactions must use the declared array shape; remove unsupported/legacy fields.",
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
    return getModelHostInvocationArgument(model);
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
    const runtimeInventory = getLiveRuntimeAgentInventory(vscode);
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
                      selectionMode: policy.selectionMode ?? "routingMatrix",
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
                preparedResult.modelArgument ? "routingMatrix" : "selected-chat"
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

  async function openAgentCatalog(options: OpenPanelOptions = {}): Promise<void> {
    if (agentCatalogState?.panel) {
      switchAroWorkbenchPage(
        agentCatalogState.panel,
        context.extensionUri,
        "agentCatalog",
        "Agents",
      );
      agentCatalogState.filter = typeof options?.filter === "string" ? options.filter : "";
      agentCatalogState.focusAgentId = typeof options?.focus === "string"
        ? options.focus
        : null;
      agentCatalogState.panel.reveal(vscode.ViewColumn.Active);
      agentCatalogState.refresh?.();
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "agentCatalog",
      title: "Agents",
    });
    let availableModels: ModelDisplayRecord[] = [];
    const storedClassifierModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    let classifierModelId = typeof storedClassifierModelId === "string"
      ? storedClassifierModelId
      : "";
    function render() {
      if (!classifierModelId && availableModels.length > 0) {
        const firstModel = availableModels[0];
        if (firstModel) classifierModelId = firstModel.id;
      }
      const filter = agentCatalogState?.filter
        ?? (typeof options?.filter === "string" ? options.filter : "");
      let classifiedAgents: DiscoveredAgent[] = [];
      try {
        classifiedAgents = applyAgentCatalog(discoverHostAgents());
      } catch {
        classifiedAgents = [];
      }
      const visibleAgents = classifiedAgents.filter((agent) => !filter
        || `${agent.id} ${agent.name}`.toLowerCase().includes(filter.toLowerCase()));
      const groups = groupAgentsByProvider(visibleAgents).map((group) => ({
        name: group.name,
        sourceType: group.sourceType,
        agents: group.members.flatMap((agent) => {
          if (typeof agent.id !== "string" || typeof agent.name !== "string") return [];
          return [{
            id: agent.id,
            name: agent.name,
            definitionAvailable: typeof agent.filePath === "string" && agent.filePath.length > 0,
            classification: normalizeAgentClassificationRecord(agent.classification),
            modelPolicyDomain: typeof agent.modelPolicyDomain === "string"
              ? agent.modelPolicyDomain
              : null,
            readOnly: hasAgentSourceModelPolicyDomain(agent.source),
            provenanceKind: agent.classification?.setLastBy === "user"
              ? "user-set-last"
              : agent.classification?.setLastBy === "aro"
                ? "aro-set-last"
                : null,
          }];
        }),
      }));
      const stateGroups = groups;
      const stateAgents = stateGroups.flatMap((group) =>
        group.agents.map((agent) => ({ ...agent })));
      setTimeout(() => {
        void panel.webview.postMessage({
          type: "state",
          page: "agentCatalog",
          payload: {
            groups: stateGroups,
            agents: stateAgents,
            focusAgentId: agentCatalogState?.focusAgentId
              ?? (typeof options?.focus === "string" ? options.focus : null),
          },
        });
      }, 0);
    }

    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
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

    agentCatalogState = {
      panel,
      filter: typeof options.filter === "string" ? options.filter : "",
      focusAgentId: typeof options.focus === "string" ? options.focus : null,
      refresh: render,
    };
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
    panel.onDidDispose(() => {
      if (agentCatalogState?.panel === panel) agentCatalogState = null;
    });
  }

  async function openEvolution(
    focusRecordId?: string,
  ): Promise<void> {
    if (evolutionState?.panel) {
      switchAroWorkbenchPage(
        evolutionState.panel,
        context.extensionUri,
        "evolution",
        "Aro Evolution",
      );
      evolutionState.panel.reveal(vscode.ViewColumn.Active);
      if (typeof focusRecordId === "string" && focusRecordId.trim()) {
        evolutionState.uiState.activeTab = "Agents";
        evolutionState.uiState.selectedId = `request:${focusRecordId}`;
        evolutionState.uiState.detailOpen = true;
        void context.workspaceState.update(
          "aro-mgmt.evolution",
          evolutionState.uiState,
        );
      }
      evolutionState.refresh?.();
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "evolution",
      title: "Aro Evolution",
    });
    void panel.webview.postMessage({ type: "loading", page: "evolution" });
    const initialFocusId = typeof focusRecordId === "string" && focusRecordId.trim()
      ? `request:${focusRecordId}`
      : null;
    const persisted = context.workspaceState.get(
      "aro-mgmt.evolution",
      createAgentSkillsSuggestionState(),
    );
    let uiState = {
      ...createAgentSkillsSuggestionState(),
      ...(persisted && typeof persisted === "object" ? persisted : {}),
      ...(initialFocusId
        ? { activeTab: "Agents" as const, selectedId: initialFocusId, detailOpen: true }
        : {}),
    };
    const reviewKey = "aro-mgmt.evolutionReviews.v1";
    const developmentSampleReviews: Record<string, string> = {};
    const readReviews = (): Record<string, string> => {
      const stored = context.workspaceState.get(reviewKey, {});
      if (!isRecord(stored)) return {};
      return Object.fromEntries(Object.entries(stored).filter((entry): entry is [string, string] =>
        typeof entry[1] === "string"
        && ["review", "approved", "dismissed"].includes(entry[1])));
    };

    function readEvolutionData(): EvolutionReadData {
      const proposalStore = normalizeProposalStore(
        context.workspaceState.get(PROPOSAL_STORE_KEY, undefined),
      );
      const requestStore = normalizeMissingAgentRequestStore(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, undefined),
      );
      const proposals = buildDashboardProposals(
        proposalStore.records,
        Array.isArray(requestStore.records)
          ? requestStore.records.filter((entry): entry is JsonRecord => isRecord(entry))
          : [],
        {
          routing: normalizeRoutingHistory(
            context.workspaceState.get(ROUTING_HISTORY_KEY, []),
          ),
          judges: [
            ...normalizeJudgeVerdictHistory(
              context.workspaceState.get(JUDGE_VERDICTS_KEY, []),
            ),
            ...normalizeJudgeVerdictHistory(
              context.globalState.get(JUDGE_VERDICTS_GLOBAL_KEY, []),
            ),
          ],
          observations: readQualityEvidence().observations.map((observation) => ({
            requestId: observation.requestId,
            rating: observation.rating,
          })),
        },
      );
      const developmentSamplesConfiguration = vscode.workspace
        .getConfiguration("aro-mgmt.evolution");
      const developmentSamplesSetting = developmentSamplesConfiguration
        .inspect<boolean>("developmentSamples");
      const developmentSamplesEnabled = developmentSamplesSetting?.defaultValue === true
        ? developmentSamplesConfiguration.get<boolean>("developmentSamples", false)
        : context.extensionMode === vscode.ExtensionMode.Development;
      const developmentSamples = loadDevelopmentEvolutionSamples({
        extensionPath: context.extensionUri.fsPath,
        development: developmentSamplesEnabled,
      });
      const allProposals = [...proposals, ...developmentSamples.proposals];
      const reviews = readReviews();
      return {
        proposals: allProposals.map((proposal) => ({
          ...proposal,
          status: ("developmentSample" in proposal && proposal.developmentSample === true
            ? developmentSampleReviews[proposal.id] ?? proposal.status
            : reviews[proposal.id] ?? proposal.status) as ProposalStatus,
        })),
        proposalStore: {
          readOnly: proposalStore.readOnly,
          reason: proposalStore.reason,
          action: proposalStore.action,
        },
        developmentSamples: {
          enabled: developmentSamples.enabled,
          count: developmentSamples.proposals.length,
          reason: developmentSamples.reason,
        },
      };
    }

    async function persistState() {
      const persistedUiState = uiState.selectedId?.startsWith("sample:")
        ? { ...uiState, selectedId: null, detailOpen: false }
        : uiState;
      await context.workspaceState.update(
        "aro-mgmt.evolution",
        persistedUiState,
      );
    }

    function refresh() {
      const data = readEvolutionData();
      void panel.webview.postMessage({
        type: "state",
        page: "evolution",
        payload: {
          ...data,
          uiState,
        },
      });
    }

    async function openGitHubIssueDraft(
      data: EvolutionReadData,
      id: string,
    ): Promise<void> {
      const proposals = data.proposals;
      const proposal = proposals.find((entry) => entry.id === id);
      if (proposal?.developmentSample === true) {
        void vscode.window.showInformationMessage(
          "This is a development-only Evolution sample. Real GitHub drafts are disabled for samples.",
        );
        return;
      }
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

    async function setReviewStatus(id: string, status: string): Promise<void> {
      if (!["review", "approved", "dismissed"].includes(status)) return;
      if (!readEvolutionData().proposals.some((proposal) => proposal.id === id)) {
        refresh();
        return;
      }
      const proposal = readEvolutionData().proposals.find((entry) => entry.id === id);
      if (proposal?.developmentSample === true) {
        developmentSampleReviews[id] = status;
        refresh();
        return;
      }
      await context.workspaceState.update(reviewKey, {
        ...readReviews(),
        [id]: status,
      });
      refresh();
    }

    async function approveProposal(id: string): Promise<void> {
      const proposal = readEvolutionData().proposals.find((entry) => entry.id === id);
      if (!proposal) {
        refresh();
        return;
      }
      if (proposal.type === "Publication") {
        if (proposal.developmentSample === true) {
          developmentSampleReviews[id] = "approved";
          refresh();
        } else {
          await setReviewStatus(id, "approved");
        }
        void vscode.window.showInformationMessage(
          `Approved "${proposal.name}" for publication review only. No agent or skill was installed.`,
        );
        return;
      }
      const workspaceRoots = (Array.isArray(vscode.workspace.workspaceFolders)
        ? vscode.workspace.workspaceFolders
        : []).flatMap((folder) => {
          const scheme = folder?.uri?.scheme;
          const fsPath = folder?.uri?.fsPath;
          return typeof fsPath === "string" && (!scheme || scheme === "file" || scheme === "vscode-remote")
            ? [fsPath]
            : [];
        });
      const scope = await vscode.window.showQuickPick([
        {
          label: "Workspace",
          description: proposal.category === "Agent"
            ? ".github/agents/"
            : ".github/skills/",
          detail: "Install for the current VS Code workspace only.",
          picked: true,
          value: "workspace" as const,
        },
        {
          label: "User",
          description: proposal.category === "Agent"
            ? "~/.copilot/agents/"
            : "~/.copilot/skills/",
          detail: "Install for this user on this machine.",
          value: "user" as const,
        },
      ], {
        title: `Install approved ${proposal.category.toLowerCase()} proposal`,
        placeHolder: "Choose where VS Code should create or update the definition.",
        ignoreFocusOut: true,
      });
      if (!scope) return;
      const roots = scope.value === "workspace"
        ? workspaceRoots
        : [path.join(os.homedir(), ".copilot")];
      const install = installEvolutionDefinition(proposal, roots, scope.value);
      if (proposal.developmentSample === true) {
        developmentSampleReviews[id] = "approved";
      } else {
        try {
          await context.workspaceState.update(reviewKey, {
            ...readReviews(),
            [id]: "approved",
          });
        } catch (error) {
          try {
            rollbackEvolutionDefinition(install);
          } catch (rollbackError) {
            throw new Error(
              `The ${proposal.category.toLowerCase()} definition was written to ${install.filePath}, ` +
              `but the approval state could not be saved and rollback also failed: ` +
              `${normalizeError(rollbackError).message}`,
            );
          }
          throw new Error(
            `The ${proposal.category.toLowerCase()} definition could not be approved because the review state failed to save: ` +
            `${normalizeError(error).message}. The definition change was rolled back.`,
          );
        }
      }
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      refresh();
      void vscode.window.showInformationMessage(
        `${install.operation === "created" ? "Created" : "Updated"} ${proposal.category.toLowerCase()} ` +
        `definition at ${evolutionDefinitionRelativePath(install, roots)} and approved ` +
        `${proposal.developmentSample === true ? "the development sample for this session" : "the proposal"}.`,
      );
    }

    async function handleEvolutionMessage(message: JsonRecord): Promise<void> {
      const data = readEvolutionData();
      const proposals = data.proposals;
      const findProposal = (id: string) =>
        proposals.find((entry) => entry.id === id) ?? null;
      switch (message.type) {
        case "setTab": {
          uiState.activeTab = message.tab === "Skills"
            ? "Skills"
            : message.tab === "Publishing" ? "Publishing" : "Agents";
          uiState.selectedId = null;
          uiState.detailOpen = false;
          await persistState();
          refresh();
          return;
        }
        case "selectItem": {
          const selectedId = typeof message.id === "string" ? message.id : null;
          if (!selectedId) return;
          const proposal = findProposal(selectedId);
          if (!proposal) {
            refresh();
            return;
          }
          uiState.activeTab = proposal.type === "Publication"
            ? "Publishing"
            : proposal.category === "Skill" ? "Skills" : "Agents";
          uiState.selectedId = selectedId;
          uiState.detailOpen = true;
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
        case "approveProposal": {
          if (typeof message.id === "string") {
            try {
              await approveProposal(message.id);
            } catch (error) {
              const caught = normalizeError(error);
              const text = `Could not approve the Evolution proposal: ${caught.message}`;
              void panel.webview.postMessage({
                type: "error",
                page: "evolution",
                message: text,
              });
              void vscode.window.showErrorMessage(text);
            }
          }
          return;
        }
        case "dismissProposal": {
          if (typeof message.id === "string") {
            await setReviewStatus(message.id, "dismissed");
          }
          return;
        }
        case "restoreProposal": {
          if (typeof message.id === "string") {
            await setReviewStatus(message.id, "review");
          }
          return;
        }
        case "previewUpstream": {
          if (typeof message.id === "string") {
            await openGitHubIssueDraft(data, message.id);
          }
          return;
        }
        default:
          return;
      }
    }

    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
      if (!isRecord(message)) return;
      if (message.type === "refresh") {
        refresh();
        return;
      }
      try {
        await handleEvolutionMessage(message);
      } catch {
        void panel.webview.postMessage({
          type: "error",
          page: "evolution",
          message: "Aro Evolution could not complete that action. Refresh the panel to try again.",
        });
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
      switchAroWorkbenchPage(
        routingInsightsState.panel,
        context.extensionUri,
        "routingInsights",
        "Routing Insights",
      );
      routingInsightsState.panel.reveal(vscode.ViewColumn.Active);
      routingInsightsState.settleInventory?.();
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "routingInsights",
      title: "Routing Insights",
    });
    let modelInventory: (ModelIdentity | ModelInventoryRecord)[] = [];

    function render() {
      const history = verifiedRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const modelGroups = new Map<string, RoutingModelGroup>();
      for (const record of history) {
        if (!isRecord(record)) continue;
        const modelId = typeof record.requestedModelVerifiedId === "string"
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
      void panel.webview.postMessage({
        type: "state",
        page: "routingInsights",
        payload: {
          ranking: [...modelGroups.values()]
            .sort((left, right) =>
              left.domain.localeCompare(right.domain)
              || left.modelId.localeCompare(right.modelId),
            )
            .map((row) => ({
              modelId: row.modelId,
              domain: row.domain,
              total: row.total,
              rankBasis: row.total > 0
                ? `${row.approved} approved · ${row.revision} needs revision · ${row.needsInput} needs input · ${row.rejected} rejected`
                : "Routing state recorded",
            })),
          routingHistory: summarizeRoutingHistory(normalizeRoutingHistory(
            context.workspaceState.get(ROUTING_HISTORY_KEY, []),
          )),
          feedback: normalizeUserFeedbackHistory(
            context.workspaceState.get(USER_FEEDBACK_KEY, []),
          ).map((record) => ({
            id: record.id,
            description: record.message ?? record.requestedTask ?? "User feedback",
            ignored: typeof record.ignoredAt === "string",
          })),
        },
      });
    }

    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
      if (!isRecord(message)) return;
      if (message.type === "refresh") {
        await render();
        return;
      }
      if (message.type !== "openEvolution") return;
      await openEvolution();
    });

    addAroWorkbenchMessageListener(panel, async (message) => {
      if (message.type !== "refreshInventory") return;
      await refreshInventory({ force: true, explicitRefresh: true });
    });

    addAroWorkbenchMessageListener(panel, async (message) => {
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
      if (routingInsightsState?.panel === panel) render();
      try {
        const refreshed = await refreshModelInventorySnapshot({
          force,
          explicitRefresh,
        });
        if ("pending" in refreshed && refreshed.pending === true) {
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
        try {
          await retryAutomaticAgentClassificationAfterInventoryRefresh(modelInventory);
        } catch (error) {
          const caught = normalizeError(error);
          void vscode.window.showErrorMessage(
            `Inventory refreshed, but automatic agent classification could not be completed: ${caught.message}. Refresh again after the inventory is available.`,
          );
        }
      } catch (error) {
        if (routingInsightsState?.panel === panel) render();
      }
      if (routingInsightsState?.panel === panel) render();
    }
    render();
    void refreshInventory();
  }

  async function openControlCenter() {
    if (controlCenterState?.panel) {
      switchAroWorkbenchPage(
        controlCenterState.panel,
        context.extensionUri,
        "controlCenter",
        "Aro Control Center",
      );
      controlCenterState.panel.reveal(vscode.ViewColumn.Active);
      controlCenterState.refresh?.();
      return;
    }

    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "controlCenter",
      title: "Aro Control Center",
    });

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
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const history = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const proposalStore = normalizeProposalStore(
        context.workspaceState.get(PROPOSAL_STORE_KEY, undefined),
      );
      const routeCount = history.length;
      const inventoryStatus = isLiveModelInventory(inventory)
        ? "Live"
        : inventory.inventoryStatus === "pending"
          || inventory.inventoryState === "PENDING_LATE_ALLOWED"
          ? "Checking"
          : "Unavailable";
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
      void panel.webview.postMessage({
        type: "state",
        page: "controlCenter",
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
    replaceAroWorkbenchMessageListener(panel, async (message) => {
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
      switchAroWorkbenchPage(
        routingHealthState.panel,
        context.extensionUri,
        "routingHealth",
        "Health",
      );
      routingHealthState.panel.reveal(vscode.ViewColumn.Active);
      routingHealthState.refresh?.();
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "routingHealth",
      title: "Health",
    });
    let providerRefreshError: string | null = null;
    let providerRefreshing = false;

    function render() {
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
      const routingPolicy = getModelPolicy();
      const routingTargets = getRoutingMatrixDomainNames(
        discoverHostAgents(),
      ).map((domain) => ({ domain }));
      const routingMatrixEnabled = isModelPolicyEnabled(routingPolicy);
      const hasExactRoutingCandidate = (assignment: unknown): boolean => {
        if (!isRecord(assignment)
          || assignment.eligible !== true
          || typeof assignment.source !== "string"
          || !["workspace", "domain", "auto"].includes(assignment.source)) return false;
        return typeof getAgentModelArgument(assignment) === "string"
          && getAgentModelArgument(assignment).length > 0;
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
            capabilities: getModelCapabilities(),
            qualityEvidence: readQualityEvidence(),
          }),
        ));
      const routingStatus = providerInventoryFresh
        ? liveRoutingEligible
          ? "Routing normally"
          : "Using selected Chat model"
        : fallbackRoutingEligible
          ? "Limited routing · saved choices"
          : "Routing unavailable";
      const routingDetail = providerInventoryFresh
        ? liveRoutingEligible
          ? "Your Routing Matrix has an available model match, so Aro can use it as expected. Technical: OPERATIONAL · LIVE."
          : "No Routing Matrix model is currently available. Adjust the Routing Matrix settings or use the model selected in Chat. Technical: NO MATCH / SELECTED CHAT."
        : fallbackRoutingEligible
          ? "The live check could not finish. Use Refresh to try again; routing works with saved choices. Technical: DEGRADED / SAVED AVAILABLE."
          : "The live check could not finish. Use Refresh to try again or adjust the Routing Matrix settings. Technical: DEGRADED / UNAVAILABLE.";

      void panel.webview.postMessage({
        type: "state",
        page: "routingHealth",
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
          routingStatus,
          routingDetail,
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

    replaceAroWorkbenchMessageListener(panel, async (message) => {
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
      switchAroWorkbenchPage(
        judgeMetricsState.panel,
        context.extensionUri,
        "judgeMetrics",
        "Judge Metrics",
      );
      judgeMetricsState.panel.reveal(vscode.ViewColumn.Active);
      judgeMetricsState.refresh?.();
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "judgeMetrics",
      title: "Judge Metrics",
    });
    judgeMetricsState = { panel, refresh: render };
    panel.onDidDispose(() => {
      if (judgeMetricsState?.panel === panel) judgeMetricsState = null;
    });

    function render() {
      const verdicts = getCombinedJudgeVerdicts();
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
      const topModelSampleTotal = topModels.reduce((sum, model) =>
        sum + (typeof model.sampleCount === "number" ? model.sampleCount : 0), 0);

      void panel.webview.postMessage({
        type: "state",
        page: "judgeMetrics",
        payload: {
          verdictCount: verdicts.length,
          topModels,
          sampleCount: topModelSampleTotal,
          verdicts: allVerdicts.map((record) => ({
            timestamp: record.timestamp,
            verdict: record.verdict,
            judgeName: record.judgeName,
            judgeId: record.judgeId,
            judgedAgentName: record.judgedAgentName,
            judgedAgentId: record.judgedAgentId,
            requestedModelId: record.requestedModelId,
            requestedModelVerifiedId: record.requestedModelVerifiedId,
            resolvedModelId: record.resolvedModelId,
            domain: record.domain,
            requestId: record.requestId,
          })),
        },
      });
    }

    replaceAroWorkbenchMessageListener(panel, (message) => {
      if (message.command === "refresh" || message.type === "refresh") {
        render();
      }
    });

    render();
  }

  async function openCapabilityImport(
    selection: OpenPanelOptions = {},
  ): Promise<void> {
    let selectedProvider = typeof selection.provider === "string"
      ? selection.provider
      : "";
    let capabilityImportPreviewResolver: ((apply: boolean) => void) | null = null;
    let capabilityImportPayloadPreview: unknown = null;
    let capabilityImportPayloadStatus: string | null = null;
    let capabilityImportPayloadStatusTone: "info" | "ready" | "error" = "info";
    let capabilityImportPayloadMode: "selection" | "preview" | "result" = "selection";

    const getModels = (): Array<{ vendor: string; id: string; name: string }> =>
      getCapabilityModels();

    function buildCapabilityImportPayload(): JsonRecord {
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const providers = getCapabilityProviders();
      if (!selectedProvider && providers.length > 0) {
        selectedProvider = providers[0]?.id ?? "";
      }
      if (selectedProvider && !providers.some((provider) => provider.id === selectedProvider)) {
        selectedProvider = providers[0]?.id ?? "";
      }
      const modelProviderCount = new Map<string, number>();
      for (const model of getModels()) {
        modelProviderCount.set(model.vendor, (modelProviderCount.get(model.vendor) ?? 0) + 1);
      }
      const providerPayload = providers.map((provider) => ({
        ...provider,
        modelCount: modelProviderCount.get(provider.id) ?? 0,
      }));
      const aliases = context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {});
      const capabilities = getModelCapabilities();
      const modelPayload = getModels()
        .filter((model) => model.vendor === selectedProvider)
        .map((model) => ({
          ...model,
          providerName: getProviderDisplayName(model.vendor, aliases),
          domains: capabilities
            .filter((capability) =>
              capability.vendor === model.vendor && capability.id === model.id,
            )
            .map((capability) => capability.domain),
        }));
      const inventoryStatus = isLiveModelInventory(inventory)
        ? "Live"
        : inventory.inventoryStatus === "pending"
          || inventory.inventoryState === "PENDING_LATE_ALLOWED"
          ? "Checking"
          : inventory.inventoryStatus === "cached-fresh"
            ? "Cached"
            : "Unavailable";
      return {
        mode: capabilityImportPayloadMode,
        selectedProvider,
        providers: providerPayload,
        models: modelPayload,
        capabilities: capabilities.map((capability) => ({ ...capability })),
        domainTasks: [...MODEL_POLICY_DOMAINS],
        inventoryStatus,
        ...(capabilityImportPayloadStatus
          ? {
            status: capabilityImportPayloadStatus,
            statusTone: capabilityImportPayloadStatusTone,
          }
          : {}),
        ...(capabilityImportPayloadPreview
          ? { preview: capabilityImportPayloadPreview }
          : {}),
      };
    }

    const postPayload = async (panel: vscode.WebviewPanel): Promise<void> => {
      await panel.webview.postMessage({
        type: "state",
        page: "capabilityImport",
        payload: buildCapabilityImportPayload(),
      });
    };

    const providers = getCapabilityProviders();
    if (selectedProvider && !providers.some((provider) => provider.id === selectedProvider)) {
      selectedProvider = providers[0]?.id ?? "";
    }
    if (!selectedProvider) selectedProvider = providers[0]?.id ?? "";

    const transferHandlers = createCapabilityTransferHandlers({
      showOpenDialog: (options) => vscode.window.showOpenDialog(options),
      showSaveDialog: (options) => vscode.window.showSaveDialog(options),
      createDefaultUri: (filename) =>
        vscode.Uri.joinPath(context.globalStorageUri, filename),
      readTextFile: async (uri) =>
        new TextDecoder("utf-8").decode(await vscode.workspace.fs.readFile(uri)),
      writeTextFile: async (uri, text) =>
        { await vscode.workspace.fs.writeFile(uri, new TextEncoder().encode(text)); },
      showErrorMessage: async (message) => {
        await vscode.window.showErrorMessage(message);
      },
      showPreview: (preview) => new Promise<boolean>((resolve) => {
        capabilityImportPreviewResolver?.(false);
        capabilityImportPreviewResolver = resolve;
        capabilityImportPayloadMode = "preview";
        capabilityImportPayloadStatus = "Review the capability changes before applying.";
        capabilityImportPayloadStatusTone = "info";
        const document = isRecord(preview.document) ? preview.document : null;
        capabilityImportPayloadPreview = {
          document,
          importedCapabilities: preview.importedCapabilities.map((capability) => ({ ...capability })),
          additions: preview.additions.map((capability) => ({ ...capability })),
          alreadyPresent: preview.alreadyPresent.map((capability) => ({ ...capability })),
        };
        if (capabilityImportState?.panel) {
          switchAroWorkbenchPage(
            capabilityImportState.panel,
            context.extensionUri,
            "capabilityImport",
            "Capability Import",
          );
          void postPayload(capabilityImportState.panel);
        }
      }),
      getModels,
      getDomainTasks: () => [...MODEL_POLICY_DOMAINS],
      getCapabilities: () => getModelCapabilities(),
      updateCapabilities: async (capabilities) => {
        await context.globalState.update(
          MODEL_CAPABILITIES_KEY,
          normalizeModelCapabilities(capabilities),
        );
        modelSettingsState?.refresh?.();
      },
    });

    if (capabilityImportState?.panel) {
      capabilityImportState.panel.reveal(vscode.ViewColumn.Active);
      await postPayload(capabilityImportState.panel);
      return;
    }

    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "capabilityImport",
      title: "Capability Import",
    });
    capabilityImportState = {
      panel,
      refresh: () => { void postPayload(panel); },
    };
    panel.onDidDispose(() => {
      if (capabilityImportState?.panel === panel) capabilityImportState = null;
      capabilityImportPreviewResolver?.(false);
      capabilityImportPreviewResolver = null;
    });
    replaceAroWorkbenchMessageListener(panel, async (message) => {
      if (!isRecord(message) || typeof message.type !== "string") return;

      if (message.type === "refresh") {
        try {
          await refreshModelInventorySnapshot({
            force: true,
            explicitRefresh: true,
          });
        } catch (error) {
          capabilityImportPayloadStatus = error instanceof Error
            ? error.message
            : "Could not refresh model inventory.";
          capabilityImportPayloadStatusTone = "error";
        }
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        await postPayload(panel);
        return;
      }
      if (message.type === "selectCapabilityProvider"
        && typeof message.provider === "string") {
        selectedProvider = message.provider;
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = null;
        await postPayload(panel);
        return;
      }
      if (message.type === "applyCapabilityImport") {
        capabilityImportPreviewResolver?.(true);
        capabilityImportPreviewResolver = null;
        return;
      }
      if (message.type === "cancelCapabilityImport") {
        capabilityImportPreviewResolver?.(false);
        capabilityImportPreviewResolver = null;
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = "Capability import cancelled.";
        capabilityImportPayloadStatusTone = "info";
        await postPayload(panel);
        return;
      }
      if (message.type !== "exportCapabilities"
        && message.type !== "importCapabilities") return;

      let actionResult: unknown = null;
      const handled = await handleCapabilityTransferMessage(
        message,
        getCapabilityProviders().map((provider) => ({
          id: provider.id,
          name: provider.name,
        })),
        {
          exportProvider: async (provider) => {
            actionResult = await transferHandlers.exportProvider(provider);
            return actionResult;
          },
          importProvider: async (provider) => {
            actionResult = await transferHandlers.importProvider(provider);
            return actionResult;
          },
        },
      );
      if (!handled) return;
      if (isRecord(actionResult) && actionResult.exported === true) {
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = "Capabilities exported successfully.";
        capabilityImportPayloadStatusTone = "ready";
      } else if (isRecord(actionResult) && actionResult.applied === true) {
        const added = typeof actionResult.added === "number" ? actionResult.added : 0;
        const alreadyPresent = typeof actionResult.alreadyPresent === "number"
          ? actionResult.alreadyPresent
          : 0;
        capabilityImportPayloadMode = "result";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = `Applied ${added} capability assignment${added === 1 ? "" : "s"}; ${alreadyPresent} already present.`;
        capabilityImportPayloadStatusTone = "ready";
      } else if (isRecord(actionResult)
        && actionResult.cancelled === true
        && capabilityImportPayloadMode !== "preview") {
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = "Capability import cancelled.";
        capabilityImportPayloadStatusTone = "info";
      } else if (isRecord(actionResult) && actionResult.error instanceof Error) {
        capabilityImportPayloadMode = "selection";
        capabilityImportPayloadPreview = null;
        capabilityImportPayloadStatus = actionResult.error.message;
        capabilityImportPayloadStatusTone = "error";
      }
      await postPayload(panel);
    });

    await postPayload(panel);
  }

  async function openModelSettings(
    selection: OpenPanelOptions = {},
  ): Promise<void> {
    let activeSection: "matrix" | "capabilities" =
      selection.section === "capabilities" ? "capabilities" : "matrix";
    let activeTargetType = selection.targetType === "workspace" ? "workspace" : "global";
    const readScopePolicy = () => {
      if (activeTargetType === "workspace") {
        return normalizeWorkspaceModelPolicy(readWorkspaceModelPolicyFile().document);
      }
      return normalizeModelPolicy(getStoredGlobalPolicy());
    };
    let draftPolicy = readScopePolicy();
    let isDraftDirty = false;
    function buildRoutingMatrixPayload(
      section: "matrix" | "capabilities",
      targetType: unknown,
    ): JsonRecord {
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const inventoryModels = (Array.isArray(inventory.models) ? inventory.models : [])
        .filter(isRecord)
        .filter((model) =>
          typeof model.id === "string"
          && typeof model.vendor === "string");
      const globalPolicy = normalizeModelPolicy(getStoredGlobalPolicy());
      const routingPolicy = activeTargetType === "workspace"
        ? {
          ...globalPolicy,
          workspacePolicy: normalizeWorkspaceModelPolicy(draftPolicy),
        }
        : normalizeModelPolicy(draftPolicy);
      const effectiveDisabled = activeTargetType === "workspace"
        ? effectiveDisabledModels(globalPolicy, draftPolicy)
        : effectiveDisabledModels(routingPolicy, null);
      const inventoryStatus = isLiveModelInventory(inventory)
        ? "Live"
        : inventory.inventoryStatus === "pending"
          || inventory.inventoryState === "PENDING_LATE_ALLOWED"
          ? "Checking"
          : "Unavailable";
      const byIdentity = new Map(inventoryModels.map((model) => [
        `${model.vendor}\u0000${model.id}`,
        model,
      ]));
      const domains = MODEL_POLICY_DOMAINS.map((domain) => {
        try {
          const assignment = resolveEffectiveModelAssignment({
            policy: routingPolicy,
            target: { domain },
            qualityEvidence: readQualityEvidence(),
            evaluationRecords: getDomainScoreRecords(),
            eligibleModels: inventoryModels,
          });
          const candidates = Array.isArray(assignment.candidates)
            ? assignment.candidates.filter(isRecord).flatMap((candidate) => {
              const live = byIdentity.get(`${candidate.vendor}\u0000${candidate.id}`);
              if (!live) return [];
              const cost = resolveModelCostProfile(live);
              return [{
                vendor: String(candidate.vendor ?? ""),
                id: String(candidate.id ?? ""),
                name: typeof live.name === "string" ? live.name : String(candidate.id ?? ""),
                rank: candidate.rank ?? null,
                rankOf: candidate.rankOf ?? null,
                rankReason: candidate.rankReason ?? assignment.rankBasis ?? null,
                qualityScore: candidate.qualityScore ?? null,
                confidence: candidate.confidence ?? "none",
                evidenceState: candidate.evidenceState ?? "unavailable",
                inputCost: cost.input,
                outputCost: cost.output,
              }];
            })
            : [];
          return {
            domain,
            candidates,
            excluded: Array.isArray(assignment.excluded)
              ? assignment.excluded.filter(isRecord).map((candidate) => ({
                vendor: candidate.vendor,
                id: candidate.id,
                reason: candidate.reason ?? "Automatically excluded",
              }))
              : [],
            reason: typeof assignment.reason === "string" ? assignment.reason : "",
            rankBasis: assignment.rankBasis ?? "none",
          };
        } catch (error) {
          return {
            domain,
            candidates: [],
            excluded: [],
            reason: normalizeError(error).message,
            rankBasis: "unavailable",
          };
        }
      });
      const capabilityEntries = getModelCapabilities();
      const capabilityModels = new Map<string, JsonRecord>();
      for (const model of inventoryModels) {
        const vendor = String(model.vendor);
        const id = String(model.id);
        capabilityModels.set(`${vendor}\u0000${id}`, {
          vendor,
          id,
          name: typeof model.name === "string" ? model.name : id,
          providerName: getProviderDisplayName(
            vendor,
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          ),
          available: true,
          domains: capabilityEntries
            .filter((entry) => entry.vendor === vendor && entry.id === id)
            .map((entry) => entry.domain),
          inputCost: resolveModelCostProfile(model).input,
          outputCost: resolveModelCostProfile(model).output,
        });
      }
      for (const entry of capabilityEntries) {
        const key = `${entry.vendor}\u0000${entry.id}`;
        const current = capabilityModels.get(key);
        if (current) continue;
        capabilityModels.set(key, {
          vendor: entry.vendor,
          id: entry.id,
          name: entry.id,
          providerName: getProviderDisplayName(
            entry.vendor,
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          ),
          available: false,
          domains: capabilityEntries
            .filter((candidate) =>
              candidate.vendor === entry.vendor && candidate.id === entry.id)
            .map((candidate) => candidate.domain),
          inputCost: null,
          outputCost: null,
        });
      }
      return {
        section,
        targetType: targetType === "workspace" ? "workspace" : "global",
        policyEnabled: isModelPolicyEnabled(routingPolicy),
        routingEnabledOverride: typeof draftPolicy.enabled === "boolean"
          ? draftPolicy.enabled
          : activeTargetType === "global"
            ? getRoutingEnabledSetting()
            : null,
        draftDirty: isDraftDirty,
        inventoryStatus,
        modelCount: inventoryModels.length,
        domains,
        domainTasks: [...MODEL_POLICY_DOMAINS],
        models: section === "capabilities"
          ? [...capabilityModels.values()]
          : inventoryModels.map((model) => ({
            id: String(model.id),
            vendor: String(model.vendor),
            name: typeof model.name === "string" ? model.name : String(model.id),
            enabled: isModelEnabled(model, effectiveDisabled),
            editable: activeTargetType === "global"
              || isModelEnabled(model, globalPolicy.disabledModels),
          })),
        ...(section === "capabilities"
          ? {
            capabilities: capabilityEntries.map((capability) => ({ ...capability })),
          }
          : {}),
      };
    }

    if (modelSettingsState?.panel) {
      switchAroWorkbenchPage(
        modelSettingsState.panel,
        context.extensionUri,
        "routingMatrix",
        activeSection === "capabilities" ? "Model Capabilities" : "Routing Matrix",
      );
      modelSettingsState.panel.reveal(vscode.ViewColumn.Active);
      await modelSettingsState.select?.(selection, activeSection);
      return;
    }
    const panel = showAroWorkbench({
      vscode,
      extensionUri: context.extensionUri,
      page: "routingMatrix",
      title: activeSection === "capabilities" ? "Model Capabilities" : "Routing Matrix",
    });
    let modelSettingsPanelDisposed = false;
    const postRoutingState = async (): Promise<boolean> => {
      if (modelSettingsPanelDisposed) return false;
      return panel.webview.postMessage({
        type: "state",
        page: "routingMatrix",
        payload: buildRoutingMatrixPayload(activeSection, activeTargetType),
      });
    };
    modelSettingsState = {
      panel,
      refresh: async () => { await postRoutingState(); },
      refreshConfiguration: async () => { await postRoutingState(); },
      settleInventory: () => { void postRoutingState(); },
      async select(
        nextSelection: OpenPanelOptions,
        nextSection?: string,
      ) {
        if (nextSelection.targetType === "workspace" || nextSelection.targetType === "global") {
          activeTargetType = nextSelection.targetType;
          draftPolicy = readScopePolicy();
          isDraftDirty = false;
        }
        if (nextSection === "capabilities" || nextSection === "matrix") {
          activeSection = nextSection;
          panel.title = activeSection === "capabilities"
            ? "Model Capabilities"
            : "Routing Matrix";
        }
        await panel.webview.postMessage({
          type: "state",
          page: "routingMatrix",
          payload: buildRoutingMatrixPayload(
            activeSection,
            activeTargetType,
          ),
        });
      },
    };
    panel.onDidDispose(() => {
      modelSettingsPanelDisposed = true;
      if (modelSettingsState?.panel === panel) modelSettingsState = null;
    });
    replaceAroWorkbenchMessageListener(panel, async (message) => {
      if (typeof message !== "object" || message === null) return;
      if ("type" in message && message.type === "refresh") {
        await postRoutingState();
      } else if ("type" in message && message.type === "select"
        && (message.targetType === "global" || message.targetType === "workspace")) {
        activeTargetType = message.targetType;
        draftPolicy = readScopePolicy();
        isDraftDirty = false;
        await postRoutingState();
      } else if ("type" in message && message.type === "selectSection"
        && (message.section === "matrix" || message.section === "capabilities")) {
        activeSection = message.section;
        panel.title = activeSection === "capabilities"
          ? "Model Capabilities"
          : "Routing Matrix";
        await postRoutingState();
      } else if ("type" in message && message.type === "setRoutingEnabled"
        && (typeof message.value === "boolean" || message.value === null)) {
        if (message.value === null && activeTargetType === "workspace") {
          delete draftPolicy.enabled;
        } else if (typeof message.value === "boolean") {
          draftPolicy.enabled = message.value;
        } else {
          draftPolicy.enabled = getRoutingEnabledSetting();
        }
        isDraftDirty = true;
        await postRoutingState();
      } else if ("type" in message && message.type === "setModelEnabled"
        && typeof message.id === "string"
        && typeof message.vendor === "string"
        && typeof message.enabled === "boolean") {
        const disabled = (Array.isArray(draftPolicy.disabledModels)
          ? draftPolicy.disabledModels
          : []).map((model) => ({ ...model }));
        const index = disabled.findIndex((model) =>
          model.id === message.id && model.vendor === message.vendor);
        if (message.enabled && index >= 0) disabled.splice(index, 1);
        if (!message.enabled && index < 0) {
          disabled.push({ id: message.id, vendor: message.vendor });
        }
        draftPolicy.disabledModels = disabled;
        isDraftDirty = true;
        await postRoutingState();
      } else if ("type" in message
        && (message.type === "addModelDomain" || message.type === "removeModelDomain")
        && typeof message.domain === "string"
        && typeof message.vendor === "string"
        && typeof message.id === "string") {
        const liveInventory = readCurrentModelInventorySnapshot(
          context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
        );
        const liveInventoryReady: boolean = isLiveModelInventory(liveInventory);
        const liveInventoryModels = isRecord(liveInventory)
          && Array.isArray(liveInventory.models)
          ? liveInventory.models
          : [];
        const result = changeModelCapabilityDomain({
          action: message.type === "addModelDomain" ? "add" : "remove",
          model: { vendor: message.vendor, id: message.id },
          domain: message.domain,
          existing: getModelCapabilities(),
          models: liveInventoryReady ? liveInventoryModels : [],
          domains: MODEL_POLICY_DOMAINS,
        });
        if (!result.valid) {
          void vscode.window.showErrorMessage(
            typeof result.reason === "string"
              ? result.reason
              : "Could not update model capability.",
          );
          return;
        }
        if (result.changed) {
          await context.globalState.update(
            MODEL_CAPABILITIES_KEY,
            normalizeModelCapabilities(result.capabilities),
          );
        }
        await postRoutingState();
      } else if ("type" in message && message.type === "reset") {
        draftPolicy = readScopePolicy();
        isDraftDirty = false;
        await postRoutingState();
      } else if ("type" in message && message.type === "save") {
        try {
          if (activeTargetType === "workspace") {
            const state = readWorkspaceModelPolicyFile();
            if (!state.filePath || state.error) {
              throw new Error(state.error ?? "No writable workspace policy file is available.");
            }
            const document = {
              ...state.rawDocument,
              ...normalizeWorkspaceModelPolicy({
                ...draftPolicy,
                candidateOrder: normalizeCandidateOrders(draftPolicy.candidateOrder),
              }),
            };
            fs.mkdirSync(path.dirname(state.filePath), { recursive: true });
            fs.writeFileSync(state.filePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
          } else {
            assertGlobalPolicyWritable();
            const normalized = normalizeModelPolicy({
              ...getStoredGlobalPolicy(),
              ...draftPolicy,
              candidateOrder: normalizeCandidateOrders(draftPolicy.candidateOrder),
            });
            await context.globalState.update(MODEL_POLICY_KEY, {
              ...normalized,
              schemaVersion: POLICY_SCHEMA_VERSION,
            });
          }
          draftPolicy = readScopePolicy();
          isDraftDirty = false;
          modelSettingsState?.refresh?.();
          treeChanges.fire();
          void vscode.window.showInformationMessage("Routing settings saved.");
          await postRoutingState();
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not save routing settings: ${normalizeError(error).message}`,
          );
        }
      } else if ("type" in message && message.type === "openCapabilityImport") {
        await openCapabilityImport();
      } else if ("type" in message && message.type === "refreshInventory") {
        try {
          await refreshModelInventorySnapshot({
            force: true,
            explicitRefresh: true,
          });
        } finally {
          await panel.webview.postMessage({
            type: "state",
            page: "routingMatrix",
            payload: buildRoutingMatrixPayload(
              activeSection,
              activeTargetType,
            ),
          });
        }
      }
    });
    await panel.webview.postMessage({
      type: "state",
      page: "routingMatrix",
      payload: buildRoutingMatrixPayload(
        activeSection,
        activeTargetType,
      ),
    });
  }

  function toAgentNode(
    agent: DiscoveredAgent,
    {
      description,
    }: { description?: string } = {},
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
      await vscode.commands.executeCommand(
        "setContext",
        "aro-mgmt.marketplaceRegistered",
        marketplaceRegisteredCache,
      );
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
        marketplaceRegisteredCache === false
          ? (() => {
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
          })()
          : null,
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
          "Capability Import",
          "arrow-both",
          "aro-mgmt.openCapabilityImport",
          "Import or export model capabilities",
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
      vscode.commands.registerCommand(
        regressionContributionIds.runCommand,
        (options) => regressionHost.execute(options),
      ),
    ] : []),
    vscode.commands.registerCommand("aro-mgmt.openModelSettings", openModelSettings),
    vscode.commands.registerCommand("aro-mgmt.refreshModelInventory", () =>
      refreshModelInventorySnapshot({
        force: true,
        explicitRefresh: true,
      })),
    vscode.commands.registerCommand("aro-mgmt.openModelCapabilities", (selection) =>
      openModelSettings({ ...selection, section: "capabilities" })),
    vscode.commands.registerCommand("aro-mgmt.openCapabilityImport", openCapabilityImport),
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
    vscode.commands.registerCommand(
      "aro-mgmt.openDiagnostics",
      () => diagnosticsHost.open(),
    ),
    vscode.commands.registerCommand(
      "aro-mgmt.runHealthCheck",
      () => diagnosticsHost.runHealthCheck(),
    ),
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
    vscode.commands.registerCommand(
      "aro-mgmt.copyDiagnostics",
      () => diagnosticsHost.copy(),
    ),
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