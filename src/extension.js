const vscode = require("vscode");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const extensionManifest = require("../package.json");
const { isDeepStrictEqual } = require("node:util");
const { collectDiagnostics } = require("./diagnostics");
const { ensureMarketplaceRegistered, checkMarketplaceRegistered: checkMarketplaceRegisteredImpl } = require("./marketplaceDetection");
const { showMarketplaceNotification, installAroAgents, installAroSkills } = require("./marketplaceNotification");
const { runPhase2Stage3Cleanup } = require("./phase2Cleanup");
const {
  createCapabilityTransferHandlers,
  handleCapabilityTransferMessage,
} = require("./capabilityTransfer");
const { registerPayloadHashTool } = require("./payloadHash");
const {
  MODEL_DOMAIN_SUITABILITY_KEY,
  readDomainSuitability,
  domainSuitabilityState,
  applyDomainEvaluations,
  summarizeDomainSuitability,
  renderDomainSuitability,
  renderModelSuitability,
} = require("./domainSuitability");
const {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  normalizeModelInventorySelection,
  createModelInventorySnapshot,
  readFreshModelInventorySnapshot,
  isLiveModelInventory,
} = require("./modelInventorySnapshot");
const {
  PROVIDER_DISPLAY_NAMES_KEY,
  getProviderDisplayName,
  editProviderDisplayName,
} = require("./providerDisplayNames");
const {
  MANAGEMENT_EXTENSION_ID,
  DISABLED_AGENTS_KEY,
  DISABLED_AGENT_GROUPS_KEY,
  getAgentId,
  evaluateAgentRouteTools,
  DISPATCH_COORDINATOR_KEY,
  DISPATCH_COMPLETION_TYPES,
  normalizeDispatchPrepareInput,
  normalizePlanFingerprint,
  normalizeWorkerResultHash,
  normalizeCauseClasses,
  normalizeModelCapabilityEvidence,
  JUDGE_CAUSE_CLASSES,
  INVOCATION_RETURN_ATTESTATIONS,
  stableJsonFingerprint,
  createDispatchRequestId,
  normalizeDispatchCoordinatorStore,
  resolveExactAgentIdentity,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  groupAgentsByProvider,
  isAlwaysEnabled,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  AGENT_CATALOG_SHOW_ARO_KEY,
  AGENT_CLASSIFICATION_SCHEMA_VERSION,
  AGENT_CLASSIFICATION_VERIFIED_STATUSES,
  normalizeAgentClassificationRecord,
  isVerifiedAgentClassification,
  resolveAgentClassification,
  MODEL_CAPABILITIES_KEY,
  LEGACY_MODEL_CAPABILITIES_KEY,
  LEGACY_MODEL_POLICY_KEY,
  PREVIOUS_MODEL_POLICY_KEY,
  orderRoutingCandidates,
  MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
  MODEL_POLICY_DOMAINS,
  getCopilotPluginInstallationStates,
  getCopilotPluginStateReason,
  resolveModelPolicyDomain,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  MISSING_AGENT_REQUESTS_KEY,
  MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
  MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  MISSING_AGENT_REQUEST_STATES,
  JUDGE_VERDICTS_KEY,
  JUDGE_VERDICTS_GLOBAL_KEY,
  JUDGE_CONTEXT_KEY,
  DEFECT_CATEGORIES,
  SCOPE_VIOLATION_TYPES,
  DEFECT_SEVERITIES,
  normalizeUserFeedbackHistory,
  normalizeUserFeedbackRecord,
  sanitizeMissingAgentText,
  normalizeMissingAgentRequest,
  normalizeMissingAgentRequestHistory,
  normalizeMissingAgentRequestStore,
  serializeMissingAgentRequestStore,
  deduplicateMissingAgentRequests,
  summarizeMissingAgentRequests,
  getMissingAgentRequestActions,
  createMissingAgentLocalIssueDraft,
  buildCreateAgentPrompt,
  buildMissingAgentIssueGenerationPrompt,
  validateMissingAgentIssueDraft,
  buildMissingAgentIssueDraftBody,
  buildMissingAgentGitHubDraftUrl,
  createMissingAgentSelectedIssue,
  getMissingAgentRequestMarker,
  normalizeCanonicalGitHubIssueUrl,
  normalizeGitHubCreatorLogin,
  createMissingAgentIssueDraftFingerprint,
  createMissingAgentDuplicateSearchFingerprint,
  normalizeMissingAgentDuplicateSearchState,
  searchGitHubIssueCandidatesByMarker,
  getGitHubIssueByNumber,
  withMissingAgentIssueSyncFailure,
  refreshMissingAgentIssue,
  normalizeJudgeVerdictHistory,
  normalizeJudgeVerdictRecord,
  normalizeJudgeContextRecord,
  getJudgeContextByRequestId,
  summarizeJudgeVerdicts,
  summarizeJudgeMetrics,
  summarizeModelJudgeEvidence,
  normalizeModelPolicy,
  isModelPolicyEnabled,
  normalizeWorkspaceModelPolicy,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  resolveEffectiveEligibleModels,
  normalizeModelCandidate,
  normalizeModelCapabilities,
  normalizeModelCapabilityResearchProgress,
  validateModelCapability,
  isCapabilityReferencedByMatrix,
  updateModelCandidatePool,
  resolveModelPolicy,
  resolveModelCandidatePool,
  normalizeModelPolicyMode,
  normalizeModelPolicyModes,
  resolveEffectiveModelAssignment,
  modelRoutingPresentationState,
  runtimeStatusPresentation,
  resolveConfiguredMatrixAssignment,
  resolveDispatchModelAttribution,
  parseCapabilityCreditBounds,
  matchesCapabilityCreditBounds,
  normalizeCapabilityFilterSelections,
  matchesCapabilityFacets,
  resolveModelCostProfile,
  summarizeRoutingHistory,
  normalizeRoutingHistory,
  verifiedRoutingHistory,
  routingInsightsEvidence,
  normalizeRoutingRecord,
} = require("./agentManager");
const {
  BENCHMARK_SUITES,
  EVALUATION_STATE_KEY,
  QUALITY_RUBRIC,
  applyEvaluationRecords,
  describeDomainEvidence,
  readDomainScoreState,
  summarizeModelEvidence,
} = require("./domainScore");
const {
  LEGACY_CELLS,
  POLICY_SCHEMA_VERSION,
  migrateLegacyCapabilities,
  migrateLegacyPolicy,
  migrateLegacyWorkspacePolicy,
  migratePreviousPolicy,
  PREVIOUS_POLICY_SCHEMA_VERSION,
} = require("./policyMigration");
const {
  QUALITY_EVIDENCE_KEY,
  complexityTotal,
  normalizeComplexity,
  normalizeEvidenceStore,
  normalizeSignal,
  recordExecution,
  recordJudge,
  serializeEvidenceStore,
  setOverride,
  summarizeModelQuality,
} = require("./qualityEvidence");
const {
  QUALITY_EVIDENCE_SCRIPT,
  QUALITY_MESSAGE_TYPES,
  describeLearnedQuality,
  rankReasonLabel,
  handleQualityEvidenceMessage,
  renderQualityEvidenceSection,
} = require("./qualityEvidenceView");

const MODEL_CAPABILITY_RESEARCH_PROMPT_KEY = "aro-mgmt.modelCapabilityResearchPrompt.v2";
const MODEL_CAPABILITY_RESEARCH_RUN_KEY = "aro-mgmt.modelCapabilityResearchRun.v2";
const MODEL_CAPABILITY_RESEARCH_BATCH_SIZE = 10;
const MODEL_CAPABILITY_RESEARCH_MAX_BATCH_ATTEMPTS = 3;
const MODEL_CAPABILITY_RESEARCH_ADVANCE_DELAY_MS = 1000;
const MODEL_POLICY_INVENTORY_TIMEOUT_MS = 10_000;
const DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT = [
  "Use reputable model and benchmark registries as discovery sources, then verify exact model versions and task relevance against fetched official and independent public sources.",
  "Add only positive domain capability declarations supported by fetched official and independent public sources for the exact model; never remove existing declarations.",
  "Do not run candidate models or benchmarks. Submit domain quality evaluation records only when a user supplies actual completed results with provenance; never invent, estimate, or convert external scores.",
  "Process only the exact tuple batch provided by the research controller, persist every examined tuple, and do not claim completion until progress.complete is true.",
  "Mark blocked tuples resumable, never call an unsearched tuple unsupported, and report completed/blocked/unexamined counts.",
  "Routing order comes from comparable domain quality evaluations when at least two eligible models have current results, otherwise from the configured order; external benchmarks, routing outcomes, Judge outcomes, and feedback never affect rank.",
].join("\n");
const MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH = 8000;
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

async function waitForModelPolicyInventory(operation, token) {
  if (token?.isCancellationRequested) {
    return Promise.reject(createModelPolicyInventoryCancellationError());
  }
  if (!token) return operation;
  return new Promise((resolve, reject) => {
    let cancellationListener;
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

function validatePublicResearchSources(sources) {
  if (!Array.isArray(sources) || sources.length < 2 || sources.length > 4) {
    return { valid: false };
  }
  const sourceHosts = new Set();
  let hasOfficial = false;
  let hasIndependent = false;
  const normalizedSources = [];
  for (const source of sources) {
    if (!source || typeof source.title !== "string" || !source.title.trim()
      || source.title.trim().length > 300
      || !["official", "independent"].includes(source.type)
      || typeof source.url !== "string" || source.url.length > 2048) {
      return { valid: false };
    }
    let url;
    try {
      url = new URL(source.url);
    } catch {
      return { valid: false };
    }
    const hostname = url.hostname.toLowerCase();
    if (url.protocol !== "https:" || !hostname.includes(".")
      || hostname === "localhost" || hostname.endsWith(".localhost")
      || hostname.endsWith(".local") || hostname.includes(":")
      || /^\d{1,3}(?:\.\d{1,3}){3}$/.test(hostname)
      || url.username || url.password) {
      return { valid: false };
    }
    sourceHosts.add(hostname);
    hasOfficial ||= source.type === "official";
    hasIndependent ||= source.type === "independent";
    normalizedSources.push({
      title: source.title.trim(),
      url: source.url,
      type: source.type,
    });
  }
  return sourceHosts.size >= 2 && hasOfficial && hasIndependent
    ? { valid: true, sources: normalizedSources }
    : { valid: false };
}

async function activate(context, {
  scheduleModelCapabilityResearchContinuation =
    (callback, delayMs) => setTimeout(callback, delayMs),
} = {}) {
  let agentCatalogMutationQueue = Promise.resolve();

  function withAgentCatalogMutation(mutation) {
    const job = agentCatalogMutationQueue
      .catch(() => {})
      .then(() => mutation());
    agentCatalogMutationQueue = job.catch(() => {});
    return job;
  }

  const output = vscode.window.createOutputChannel("Aro Management");
  function discoverHostAgents(
    disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []),
  ) {
    return getAgents(
      vscode,
      disabledAgents,
      undefined,
      { extensionGlobalStoragePath: context.globalStorageUri?.fsPath },
    );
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
    const message = `Phase 2 Stage 3 cleanup blocked activation: ${error.message}`;
    output.appendLine?.(`[Aro Management] ${message}`);
    void vscode.window.showErrorMessage?.(message);
    throw error;
  }
  await migrateStoredModelState();
  void showMarketplaceNotification(vscode, context);
  async function selectModelsForDisplay() {
    return vscode.lm.selectChatModels();
  }
  async function selectModelsForCapabilityResearch() {
    const { models } = await refreshModelInventorySnapshot();
    if (!Array.isArray(models)) {
      throw new Error("The VS Code Chat model inventory response was not a list.");
    }
    return models.filter((model) =>
      typeof model?.id === "string" && model.id
      && typeof model?.vendor === "string" && model.vendor.trim());
  }
  let modelInventoryGenerationSequence = 0;
  let modelInventorySnapshotWriteQueue = Promise.resolve();
  let activationModelInventoryRefreshPromise = null;
  let activeModelInventoryGeneration = null;
  let terminalModelInventoryGeneration = null;
  const modelInventorySettlementChanges = new vscode.EventEmitter();
  context.subscriptions.push(modelInventorySettlementChanges);

  function isActiveModelInventoryGeneration(generation) {
    return activeModelInventoryGeneration === generation
      && ["ACTIVE", "PENDING_LATE_ALLOWED"].includes(generation?.state);
  }

  function readStoredModelInventorySnapshot(value) {
    return readFreshModelInventorySnapshot(value);
  }

  function readCurrentModelInventorySnapshot(value) {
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
      return readFreshModelInventorySnapshot(undefined);
    }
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
    const inventory = readStoredModelInventorySnapshot(value);
    if (inventory.inventoryStatus !== "cached-fresh"
      || terminal?.state !== "SUCCEEDED"
      || terminal.result?.snapshot?.checkedAt !== inventory.inventoryCheckedAt
      || !Array.isArray(terminal.result?.models)) {
      return inventory;
    }
    return {
      ...inventory,
      modelsSource: "live",
      models: inventory.models.map((identity) =>
        terminal.result.models.find((model) =>
          model?.vendor === identity.vendor && model?.id === identity.id,
        ) ?? identity,
      ),
    };
  }

  function settleModelInventoryGeneration(generation, state, value, error) {
    if (!isActiveModelInventoryGeneration(generation)) return false;
    generation.state = state;
    terminalModelInventoryGeneration = generation;
    activeModelInventoryGeneration = null;
    clearTimeout(generation.timer);
    if (error) {
      generation.error = error;
      if (!generation.waitersReleased) generation.reject(error);
    } else {
      generation.result = value;
      if (!generation.waitersReleased) generation.resolve(value);
    }
    generation.waitersReleased = true;
    if (state === "SUCCEEDED" || state === "REJECTED") {
      modelInventorySettlementChanges.fire({
        generationId: generation.id,
        state,
      });
    }
    return true;
  }

  function timeoutModelInventoryGeneration(generation) {
    if (!isActiveModelInventoryGeneration(generation)
      || generation.state !== "ACTIVE") return false;
    generation.state = "PENDING_LATE_ALLOWED";
    clearTimeout(generation.timer);
    generation.result = {
      pending: true,
      lateAllowed: true,
      state: "PENDING_LATE_ALLOWED",
      models: [],
    };
    generation.resolve(generation.result);
    generation.waitersReleased = true;
    return true;
  }

  async function commitModelInventoryGeneration(generation, selectedModels) {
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

  function startModelInventoryGeneration() {
    const generation = {
      id: ++modelInventoryGenerationSequence,
      state: "ACTIVE",
      deadlineAt: Date.now() + MODEL_POLICY_INVENTORY_TIMEOUT_MS,
      timer: null,
      error: null,
      waitersReleased: false,
      hostOperation: null,
    };
    generation.operation = new Promise((resolve, reject) => {
      generation.resolve = resolve;
      generation.reject = reject;
    });
    void generation.operation.catch(() => {});
    activeModelInventoryGeneration = generation;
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
  } = {}) {
    if (token?.isCancellationRequested) {
      return Promise.reject(createModelPolicyInventoryCancellationError());
    }
    if (activeModelInventoryGeneration) {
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
      if (inventory.inventoryStatus === "cached-fresh"
        && inventory.inventoryCheckedAt === terminal.result?.snapshot?.checkedAt) {
        return waitForModelPolicyInventory(
          Promise.resolve(terminal.result),
          token,
        );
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
    return waitForModelPolicyInventory(generation.operation, token);
  }
  const activationStartedAt = performance.now();
  const timingEnabled = Boolean(vscode.ExtensionMode)
    && context.extensionMode === vscode.ExtensionMode.Development;
  const loadedManifest = context.extension?.packageJSON ?? {};
  const loadedCommands = loadedManifest.contributes?.commands ?? [];
  const loadedActivationEvents = loadedManifest.activationEvents ?? [];
  const { createRegressionStatusView } = require("./regressionStatusView");
  const regressionStatusView = createRegressionStatusView({ vscode });
  const regressionContributionIds = {
    openCommand: ["aro-mgmt", "openRegressionRunner"].join("."),
    runCommand: ["aro-mgmt", "runRegression"].join("."),
  };
  const regressionContributionsLoaded = timingEnabled
    && loadedCommands.some(({ command }) => command === regressionContributionIds.runCommand)
    && loadedActivationEvents.includes(`onCommand:${regressionContributionIds.runCommand}`);
  let regressionRunner = null;
  let regressionView = null;
  if (regressionContributionsLoaded) {
    const { createRegressionRunner } = require("./regressionRunner");
    const { createRegressionChatHandoff } = require("./regressionChatHandoff");
    const { createRegressionView } = require("./regressionView");
    const openRegressionChat = createRegressionChatHandoff(vscode);
    regressionRunner = createRegressionRunner({
      stateStore: context.workspaceState,
      catalogPath: path.join(context.extensionPath, "docs", "testing", "regression-prompts.md"),
      execute: async ({ query, callback, signal, onHandoff }) => {
        if (signal.aborted) throw new Error("The local regression handoff was cancelled.");
        const abort = new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("The local regression handoff was cancelled or expired."));
          }, { once: true });
        });
        return Promise.race([
          openRegressionChat({ query, callback, onHandoff }),
          abort,
        ]);
      },
    });
    context.subscriptions.push(vscode.lm.registerTool("aroCompleteRegressionAttempt", {
      async invoke({ input }) {
        return createLanguageModelToolResult(
          await regressionRunner.complete(input),
        );
      },
    }));
    regressionView = createRegressionView({
      vscode,
      context,
      runner: regressionRunner,
      runCommandId: regressionContributionIds.runCommand,
    });
  }
  function logTiming(label) {
    if (!timingEnabled) return;
    output.appendLine(
      `[Aro Management timing] ${label} (+${(performance.now() - activationStartedAt).toFixed(1)} ms since activation start)`,
    );
  }
  function startTiming(phase) {
    const startedAt = performance.now();
    logTiming(`${phase} started`);
    return startedAt;
  }
  function endTiming(phase, startedAt) {
    if (!timingEnabled) return;
    const now = performance.now();
    output.appendLine(
      `[Aro Management timing] ${phase} completed in ${(now - startedAt).toFixed(1)} ms (+${(now - activationStartedAt).toFixed(1)} ms since activation start)`,
    );
  }
  let modelSettingsOpenSequence = 0;
  const scheduledResearchContinuations = new Set();
  function logModelSettingsTiming(openId, label, openStartedAt) {
    if (!timingEnabled) return;
    try {
      output.appendLine(
        `[Aro Management timing] Model Settings open #${openId}: ${label} (+${(performance.now() - openStartedAt).toFixed(1)} ms since handler entry)`,
      );
    } catch {
      // Timing output must not affect Model Settings behavior.
    }
  }
  function startModelSettingsTiming(openId, phase, openStartedAt) {
    if (!timingEnabled) return null;
    return { phase, startedAt: performance.now(), openId, openStartedAt };
  }
  function endModelSettingsTiming(timer) {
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
  const treeChanges = new vscode.EventEmitter();
  let modelSettingsState = null;
  let agentInventoryState = null;
  let agentCatalogState = null;
  let modelCapabilityResearcherSettingsState = null;
  let routingHealthState = null;
  let routingInsightsState = null;
  let missingAgentRequestsState = null;
  let judgeMetricsState = null;
  modelInventorySettlementChanges.event(({ state }) => {
    if (state !== "SUCCEEDED" && state !== "REJECTED") return;
    modelSettingsState?.settleInventory?.();
    routingInsightsState?.settleInventory?.();
    routingHealthState?.settleInventory?.();
  });
  const managementExtension = vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID);
  let missingAgentRequestQueue = Promise.resolve();
  const enqueueMissingAgentRequestTransaction = (transaction) => {
    const result = missingAgentRequestQueue.then(transaction, transaction);
    missingAgentRequestQueue = result.then(
      () => undefined,
      () => undefined,
    );
    return result;
  };
  async function mutateMissingAgentRecords(update, {
    warnReadOnly = false,
    repairSnapshot,
  } = {}) {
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
          missingAgentRequestsState?.refresh?.();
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
      const next = await update(requestStore.records);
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
      missingAgentRequestsState?.refresh?.();
      return { applied: true, readOnly: false, records: next };
    });
  }

  const stateLoadStartedAt = startTiming("Extension state load");
  const storedDisabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
  const disabledAgents = Array.isArray(storedDisabledAgents)
    ? storedDisabledAgents.filter((id) => typeof id === "string")
    : [];
  const storedDisabledAgentGroups = context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []);
  const disabledAgentGroups = Array.isArray(storedDisabledAgentGroups)
    ? [...new Set(storedDisabledAgentGroups.filter((group) => typeof group === "string"))]
    : [];
  endTiming("Extension state load", stateLoadStartedAt);

  const agentDiscoveryStartedAt = startTiming("Agent discovery");
  let discoveredAgents = [];
  try {
    discoveredAgents = applyAgentCatalog(discoverHostAgents(disabledAgents));
  } catch {
    discoveredAgents = [
      ...(managementExtension?.packageJSON?.contributes?.chatAgents ?? []),
    ].map((agent) => ({
      id: getAgentId(agent.path),
    }));
  }
  endTiming("Agent discovery", agentDiscoveryStartedAt);

  // Agent context keys only gate menu `when` clauses, never core functionality,
  // and each key is independent. They are issued concurrently and must not be
  // awaited before registration: on a busy extension host each serial
  // `setContext` round-trip can take seconds and block the whole activation.
  function applyAgentContextKeys() {
    const setContextStartedAt = startTiming("setContext calls");
    return Promise.all(
      discoveredAgents
        .filter((agent) => agent.manageable !== false)
        .map((agent) => vscode.commands.executeCommand(
          "setContext",
          getDisabledContextKey(agent.id),
          !isAgentEnabled(agent, disabledAgents, disabledAgentGroups),
        )),
    ).then(
      () => endTiming("setContext calls", setContextStartedAt),
      (error) => output.appendLine(
        `[Aro Management] setContext calls failed: ${error?.message ?? error}`,
      ),
    );
  }

  function refreshDiagnostics(showOutput = true) {
    const text = collectDiagnostics(vscode);
    output.clear();
    output.append(text);
    if (showOutput) {
      output.show(true);
    }
    return text;
  }

  async function setAgentEnabled(agentId, enabled) {
    const disabled = new Set(context.globalState.get(DISABLED_AGENTS_KEY, []));
    if (enabled) {
      disabled.delete(agentId);
    } else {
      disabled.add(agentId);
    }
    await context.globalState.update(DISABLED_AGENTS_KEY, [...disabled].sort());
    await vscode.commands.executeCommand(
      "setContext",
      getDisabledContextKey(agentId),
      !isAgentEnabled(
        { id: agentId, manageable: true },
        [...disabled],
        context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []),
      ),
    );
    treeChanges.fire();
  }

  function getAgentProviderGroupName(agent) {
    return groupAgentsByProvider([agent])[0]?.name;
  }

  function isAgentGroupDisabled(agent, disabledGroups = context.globalState.get(
    DISABLED_AGENT_GROUPS_KEY,
    [],
  )) {
    return agent.manageable !== false
      && disabledGroups.includes(getAgentProviderGroupName(agent));
  }

  function isAgentEnabled(
    agent,
    disabledIds = context.globalState.get(DISABLED_AGENTS_KEY, []),
    disabledGroups = context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []),
  ) {
    return isAlwaysEnabled(agent.id)
      || (!disabledIds.includes(agent.id) && !isAgentGroupDisabled(agent, disabledGroups));
  }

  async function setAgentGroupEnabled(provider, enabled) {
    const disabled = new Set(context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []));
    if (enabled) {
      disabled.delete(provider.name);
    } else {
      disabled.add(provider.name);
    }
    await context.globalState.update(DISABLED_AGENT_GROUPS_KEY, [...disabled].sort());
    const disabledAgentsNow = context.globalState.get(DISABLED_AGENTS_KEY, []);
    await Promise.all(provider.members
      .filter((agent) => agent.manageable !== false)
      .map((agent) => vscode.commands.executeCommand(
        "setContext",
        getDisabledContextKey(agent.id),
        !isAgentEnabled(agent, disabledAgentsNow, [...disabled]),
      )));
    treeChanges.fire();
  }

  // Legacy state is only read; the converted copy is persisted once.
  function getStoredGlobalPolicy() {
    const stored = context.globalState.get(MODEL_POLICY_KEY);
    if (stored !== undefined) {
      return [PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(
        stored?.schemaVersion,
      )
        ? migratePreviousPolicy(stored)
        : stored;
    }
    const previous = context.globalState.get(PREVIOUS_MODEL_POLICY_KEY);
    if (previous !== undefined) return migratePreviousPolicy(previous);
    const legacy = context.globalState.get(LEGACY_MODEL_POLICY_KEY);
    return legacy === undefined ? undefined : migrateLegacyPolicy(legacy);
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
  function updateQualityEvidence(mutation) {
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
  }

  function getModelPolicy() {
    const globalPolicy = getStoredGlobalPolicy();
    if (globalPolicy?.enabled !== undefined && typeof globalPolicy.enabled !== "boolean") {
      throw new Error("Global Routing Matrix enabled must be a boolean.");
    }
    const workspaceFile = readWorkspaceModelPolicyFile();
    if (workspaceFile.error
      && (workspaceFile.filePath || (vscode.workspace.workspaceFolders ?? []).length > 0)) {
      throw new Error(workspaceFile.error);
    }
    return getModelPolicyFromWorkspaceDocument(workspaceFile.document);
  }

  function getModelCapabilities() {
    return normalizeModelCapabilities(getStoredCapabilities());
  }

  function getDomainScoreRecords() {
    return readDomainScoreState(context.globalState.get(EVALUATION_STATE_KEY)).records;
  }

  function getDomainSuitability() {
    return readDomainSuitability(context.globalState.get(MODEL_DOMAIN_SUITABILITY_KEY));
  }

  function getModelCapabilityResearchProgress() {
    return normalizeModelCapabilityResearchProgress(
      context.globalState.get(MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY, []),
    );
  }

  function getModelCapabilityResearchRun() {
    const run = context.globalState.get(MODEL_CAPABILITY_RESEARCH_RUN_KEY, null);
    if (!run || typeof run !== "object"
      || !["running", "completed", "incomplete", "cancelled", "error"].includes(run.status)) {
      return null;
    }
    return run;
  }

  function researchTupleKey(tuple) {
    return `${tuple.vendor}/${tuple.id}|${tuple.domain}`;
  }

  function isResearchTupleComplete(tuple, progressByKey) {
    const status = progressByKey.get(researchTupleKey(tuple))?.status;
    return status === "supported" || status === "unsupported";
  }

  async function getPendingModelCapabilityResearchTuples(
    excludedKeys = [],
    modelInventory,
    scopedVendor,
  ) {
    const models = modelInventory ?? (await refreshModelInventorySnapshot()).models;
    const validModels = models.filter((model) =>
      typeof model?.id === "string" && model.id
      && typeof model?.vendor === "string" && model.vendor.trim(),
    ).filter((model) => !scopedVendor || model.vendor.trim() === scopedVendor);
    const progressByKey = new Map(getModelCapabilityResearchProgress().map((entry) => [
      researchTupleKey(entry),
      entry,
    ]));
    const excluded = new Set(excludedKeys);
    const pending = [];
    const seen = new Set();
    for (const model of validModels) {
      const identity = `${model.vendor.trim()}/${model.id}`;
      if (seen.has(identity)) continue;
      seen.add(identity);
      for (const domain of MODEL_POLICY_DOMAINS) {
        const tuple = { id: model.id, vendor: model.vendor.trim(), domain };
        if (!isResearchTupleComplete(tuple, progressByKey)
          && !excluded.has(researchTupleKey(tuple))) {
          pending.push(tuple);
        }
      }
    }
    return pending;
  }

  async function openModelCapabilityResearchBatch(run, batch) {
    const prompt = context.globalState.get(
      MODEL_CAPABILITY_RESEARCH_PROMPT_KEY,
      DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT,
    );
    const tupleList = batch.tuples.map((tuple) =>
      `- ${tuple.vendor}/${tuple.id} | ${tuple.domain}`,
    ).join("\n");
    const contextInput = JSON.stringify({
      offset: 0,
      limit: 100,
      ...(run.vendor ? { vendor: run.vendor } : {}),
    });
    const query = [
      "Research only this bounded batch of exact model capability tuples.",
      `Run ID: ${run.id}`,
      `Batch ID: ${batch.id}`,
      `Attempt: ${batch.attempt} of ${MODEL_CAPABILITY_RESEARCH_MAX_BATCH_ATTEMPTS}`,
      `Read aroGetModelCapabilityResearchContext with ${contextInput} for the scoped inventory, declarations, benchmark suites, and coverageProgress ledger.`,
      "For every listed model and domain, save a supported/unsupported coverage assessment based on fetched official and independent public sources; if evidence cannot be completed, mark it blocked with a concrete reason. Never run candidate models or benchmarks, and never estimate a quality score.",
      "Use the researchBatchId field in aroApplyModelCapabilityResearch and persist all completed assessments before finishing. Do not start additional batches yourself; the extension controller starts the next fresh chat after it verifies this batch.",
      "Never claim the whole inventory is complete unless the context tool reports progress.complete=true.",
      "Exact batch:",
      tupleList,
      run.vendor
        ? `Provider scope: ${run.providerName} (vendor ID ${run.vendor}). Research only this provider; other providers are outside this run.`
        : "Provider scope: all detected providers.",
      prompt.trim() ? `\nAdditional research scope:\n${prompt.trim()}` : "",
    ].filter(Boolean).join("\n");
    await vscode.commands.executeCommand("workbench.action.chat.newChat");
    await vscode.commands.executeCommand("workbench.action.chat.open", {
      mode: "Model Capability Researcher",
      query,
      isPartialQuery: false,
    });
  }

  async function startNextModelCapabilityResearchBatch(run) {
    const { models } = await refreshModelInventorySnapshot();
    const scopedModels = models.filter((model) =>
      typeof model?.id === "string" && model.id
      && typeof model?.vendor === "string" && model.vendor.trim()
      && (!run.vendor || model.vendor.trim() === run.vendor),
    );
    const pending = await getPendingModelCapabilityResearchTuples(
      run.exhaustedKeys,
      scopedModels,
      run.vendor,
    );
    if (pending.length === 0) {
      if (scopedModels.length === 0) {
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
          ...run,
          status: "error",
          activeBatch: null,
          error: run.vendor
            ? `No detected Chat models remain for provider ${run.vendor}.`
            : "No detected chat models are available to research.",
        });
        void vscode.window.showErrorMessage(
          run.vendor
            ? `Model capability research cannot continue because provider ${run.providerName} (${run.vendor}) has no detected Chat models.`
            : "Model capability research cannot start because no detected Chat models are available.",
        );
        return;
      }
      const status = run.exhaustedKeys.length > 0 ? "incomplete" : "completed";
      await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
        ...run,
        status,
        activeBatch: null,
        finishedAt: new Date().toISOString(),
      });
      if (status === "completed") {
        void vscode.window.showInformationMessage(
          run.vendor
            ? `Model capability research completed for ${run.providerName}: every provider model and domain was reviewed.`
            : "Model capability research completed: every detected model and domain was reviewed.",
        );
      } else {
        void vscode.window.showErrorMessage(
          `Model capability research stopped with ${run.exhaustedKeys.length} unresolved ${run.vendor ? `${run.providerName} ` : ""}tuples after bounded retries. Resume the research to retry them.`,
        );
      }
      return;
    }

    const batch = {
      id: crypto.randomUUID(),
      number: run.nextBatchNumber,
      attempt: 1,
      tuples: pending.slice(0, MODEL_CAPABILITY_RESEARCH_BATCH_SIZE),
    };
    const nextRun = {
      ...run,
      status: "running",
      nextBatchNumber: run.nextBatchNumber + 1,
      activeBatch: batch,
    };
    await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, nextRun);
    await openModelCapabilityResearchBatch(nextRun, batch);
  }

  async function resumeModelCapabilityResearchRun(run) {
    const resumedRun = {
      ...run,
      status: "running",
      exhaustedKeys: [],
      error: undefined,
    };
    if (resumedRun.activeBatch) {
      const progressByKey = new Map(getModelCapabilityResearchProgress().map((entry) => [
        researchTupleKey(entry),
        entry,
      ]));
      const unfinished = resumedRun.activeBatch.tuples.filter((tuple) =>
        !isResearchTupleComplete(tuple, progressByKey),
      );
      if (unfinished.length === 0) {
        resumedRun.activeBatch = null;
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, resumedRun);
        await startNextModelCapabilityResearchBatch(resumedRun);
        return;
      }
      resumedRun.activeBatch = {
        ...resumedRun.activeBatch,
        id: crypto.randomUUID(),
        attempt: 1,
        tuples: unfinished,
      };
      await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, resumedRun);
      await openModelCapabilityResearchBatch(resumedRun, resumedRun.activeBatch);
      return;
    }
    await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, resumedRun);
    await startNextModelCapabilityResearchBatch(resumedRun);
  }

  async function advanceModelCapabilityResearchRun(runId, batchId) {
    const run = getModelCapabilityResearchRun();
    if (!run || run.status !== "running" || run.id !== runId
      || run.activeBatch?.id !== batchId) return;

    const progressByKey = new Map(getModelCapabilityResearchProgress().map((entry) => [
      researchTupleKey(entry),
      entry,
    ]));
    const unfinished = run.activeBatch.tuples.filter((tuple) =>
      !isResearchTupleComplete(tuple, progressByKey),
    );
    if (unfinished.length > 0
      && run.activeBatch.attempt < MODEL_CAPABILITY_RESEARCH_MAX_BATCH_ATTEMPTS) {
      const retryBatch = {
        ...run.activeBatch,
        id: crypto.randomUUID(),
        attempt: run.activeBatch.attempt + 1,
        tuples: unfinished,
      };
      const retryRun = { ...run, activeBatch: retryBatch };
      await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, retryRun);
      await openModelCapabilityResearchBatch(retryRun, retryBatch);
      return;
    }

    const exhaustedKeys = unfinished.length > 0
      ? [...new Set([
        ...run.exhaustedKeys,
        ...unfinished.map(researchTupleKey),
      ])]
      : run.exhaustedKeys;
    const nextRun = {
      ...run,
      exhaustedKeys,
      activeBatch: null,
    };
    await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, nextRun);
    await startNextModelCapabilityResearchBatch(nextRun);
  }

  function scheduleModelCapabilityResearchAdvance(runId, batchId) {
    if (scheduledResearchContinuations.has(batchId)) return;
    scheduledResearchContinuations.add(batchId);
    scheduleModelCapabilityResearchContinuation(() =>
      advanceModelCapabilityResearchRun(runId, batchId)
        .catch(async (error) => {
          const run = getModelCapabilityResearchRun();
          if (run?.id === runId && run.status === "running") {
            await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
              ...run,
              status: "error",
              error: error.message,
            });
          }
          void vscode.window.showErrorMessage(
            `Could not continue Model Capability Research: ${error.message}`,
          );
        })
        .finally(() => scheduledResearchContinuations.delete(batchId)),
    MODEL_CAPABILITY_RESEARCH_ADVANCE_DELAY_MS);
  }

  function getModelPolicyFromWorkspaceDocument(workspaceDocument) {
    const globalPolicy = normalizeModelPolicy(getStoredGlobalPolicy());
    const workspaceKey = getWorkspaceKey();
    const globalModes = normalizeModelPolicyModes(
      context.globalState.get(MODEL_POLICY_MODE_KEY),
    );
    return {
      ...(globalPolicy.enabled !== undefined ? { enabled: globalPolicy.enabled } : {}),
      domains: globalPolicy.domains,
      pins: globalPolicy.pins,
      mode: globalModes.system ?? "auto",
      modes: globalModes,
      disabledModels: globalPolicy.disabledModels,
      workspacePolicy: workspaceDocument && workspaceKey
        ? normalizeWorkspaceModelPolicy(workspaceDocument)
        : null,
    };
  }

  function getWorkspaceModelPolicyFilePath() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 1) {
      const workspaceUri = folders[0].uri;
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

  function workspaceModelPolicyError(value, allowNoncanonicalDomains = false) {
    const isObject = (item) => item && typeof item === "object" && !Array.isArray(item);
    if (!isObject(value)
      || ![1, PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(value.version)) {
      return `must use JSON schema version ${POLICY_SCHEMA_VERSION}.`;
    }
    if (value.enabled !== undefined && typeof value.enabled !== "boolean") {
      return "enabled must be a boolean.";
    }
    if (value.mode !== undefined && !normalizeModelPolicyMode(value.mode)) {
      return "mode must be auto or manual.";
    }
    const validCandidate = (candidate) => isObject(candidate) && normalizeModelCandidate(candidate);
    if (value.disabledModels !== undefined && value.disabledModels !== null
      && (!Array.isArray(value.disabledModels) || !value.disabledModels.every(validCandidate))) {
      return "disabledModels must be null or an array of model identities.";
    }
    if (value.domains !== undefined) {
      if (!isObject(value.domains)) return "domains must be an object.";
      for (const [domain, selection] of Object.entries(value.domains)) {
        if (value.version !== 1) {
          if (!Array.isArray(selection) || !selection.every(validCandidate)) {
            return `domains.${domain} must be a list of valid model identities.`;
          }
          continue;
        }
        if (!isObject(selection)) return `domains.${domain} must be an object.`;
        for (const [cell, entry] of Object.entries(selection)) {
          if (!LEGACY_CELLS.includes(cell)) {
            return `domains.${domain}.${cell} is not a supported version 1 entry.`;
          }
          if (!(Array.isArray(entry) ? entry : [entry]).every(validCandidate)) {
            return `domains.${domain}.${cell} must contain valid model identities.`;
          }
        }
      }
      if (!allowNoncanonicalDomains) {
        const unknown = Object.keys(value.domains).find((domain) => !MODEL_POLICY_DOMAINS.includes(domain));
        if (unknown) return `domains.${unknown} is not a canonical domain.`;
      }
    }
    return null;
  }

  function readWorkspaceModelPolicyFile() {
    const location = getWorkspaceModelPolicyFilePath();
    const empty = normalizeWorkspaceModelPolicy({});
    if (!location.filePath) {
      return { filePath: null, document: empty, error: location.error ?? null };
    }

    function readExistingFile() {
      let content;
      try {
        content = fs.readFileSync(location.filePath, "utf8");
      } catch (error) {
        if (error.code === "ENOENT") {
          return { filePath: location.filePath, document: empty, error: null, missing: true };
        }
        return {
          filePath: location.filePath,
          document: empty,
          error: `Could not read workspace model settings at ${location.filePath}: ${error.message}`,
        };
      }
      let value;
      try {
        value = JSON.parse(content);
      } catch (error) {
        return {
          filePath: location.filePath,
          document: empty,
          error: `Could not parse workspace model settings at ${location.filePath}: ${error.message}`,
        };
      }
      const validationError = workspaceModelPolicyError(value);
      if (validationError) {
        return {
          filePath: location.filePath,
          document: empty,
          error: `Workspace model settings at ${location.filePath}: ${validationError}`,
        };
      }
      const current = migrateLegacyWorkspacePolicy(
        value,
      );
      return {
        filePath: location.filePath,
        document: normalizeWorkspaceModelPolicy(current),
        rawDocument: current,
        error: null,
      };
    }

    const current = readExistingFile();
    return current.missing
      ? { filePath: location.filePath, document: empty, error: null }
      : current;
  }

  function getModelPolicyModes() {
    const globalModes = normalizeModelPolicyModes(
      context.globalState.get(MODEL_POLICY_MODE_KEY),
    );
    return {
      system: globalModes.system,
      domains: globalModes.domains,
    };
  }

  function getAgentCatalog() {
    const catalog = context.globalState.get(AGENT_CATALOG_KEY, {});
    return catalog && typeof catalog === "object" ? catalog : {};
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

  function agentSourceFingerprint(agent) {
    return stableJsonFingerprint({
      id: agent?.id ?? "",
      name: agent?.name ?? "",
      source: agent?.source ?? "",
      tools: readAgentSourceTools(agent?.source),
    });
  }

  function parseAutomaticAgentClassification(text) {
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

  function getRoutingMatrixDomainNames(agents = [], policy = null) {
    const globalPolicy = normalizeModelPolicy(getStoredGlobalPolicy());
    return [...new Set([
      ...agents.map((agent) => agent.modelPolicyDomain),
      ...Object.keys(globalPolicy.domains ?? {}),
      ...Object.keys(policy?.domains ?? {}),
      ...Object.keys(policy?.workspacePolicy?.domains ?? {}),
      ...Object.keys(normalizeModelPolicyModes(
        context.globalState.get(MODEL_POLICY_MODE_KEY),
      ).domains),
      ...getModelCapabilities().map((capability) => capability.domain),
    ].filter((domain) => MODEL_POLICY_DOMAINS.includes(domain)))];
  }

  async function classifyAgentsWithLanguageModel(
    agentTargets,
    modelId,
    customPrompt = "",
  ) {
    if (!Array.isArray(agentTargets) || agentTargets.length === 0) {
      throw new Error("No agents selected for classification.");
    }
    const { models } = await refreshModelInventorySnapshot();
    const model = models.find((item) => item.id === modelId) ?? models[0];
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
      "Do not assign, infer, or alter modelPolicyDomain. Canonical model policy comes only from an exact discovered frontmatter seed or an explicit persisted catalog override.",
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
        text += typeof chunk === "string" ? chunk : chunk.value ?? "";
      }
    } finally {
      cancellation.dispose();
    }
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart < 0 || jsonEnd < jsonStart) {
      throw new Error("Classifier returned no JSON result.");
    }
    const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    if (!parsed || !Array.isArray(parsed.entries)) {
      throw new Error("Classifier returned an invalid response.");
    }
    const allowedIds = new Set(inventory.map((agent) => agent.id));
    if (parsed.entries.length !== inventory.length) {
      throw new Error("Classifier must return exactly one entry for every selected agent.");
    }
    const seenIds = new Set();
    return parsed.entries.map((entry) => {
      if (!entry || typeof entry.id !== "string" || !allowedIds.has(entry.id)
        || seenIds.has(entry.id)
        || typeof entry.domain !== "string" || !entry.domain.trim()) {
        throw new Error("Classifier returned an invalid or unexpected agent entry.");
      }
      seenIds.add(entry.id);
      const modelPolicyDomain = resolveModelPolicyDomain(
        inventory.find((agent) => agent.id === entry.id)?.modelPolicyDomain,
      );
      return {
        id: entry.id,
        domain: entry.domain.trim(),
        ...(modelPolicyDomain ? { modelPolicyDomain } : {}),
        description: typeof entry.description === "string" ? entry.description : "",
        source: "Aro",
      };
    });
  }

  function readAgentSourceDescription(source) {
    if (typeof source !== "string") return "";
    const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
    return frontmatter
      .match(/^description:\s*(.*)$/m)?.[1]
      ?.replace(/^["']|["']$/g, "")
      .trim() ?? "";
  }

  function readAgentSourceModelPolicyDomain(source) {
    if (typeof source !== "string") return null;
    const frontmatter = source.match(
      /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/,
    )?.[1] ?? "";
    const declared = frontmatter
      .match(/^modelPolicyDomain:\s*(\S+)\s*$/m)?.[1];
    return resolveModelPolicyDomain(declared);
  }

  function readAgentSourceTools(source) {
    if (typeof source !== "string") return null;
    const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
    const declaration = frontmatter.match(/^tools:\s*\[(.*?)\]\s*$/m)?.[1];
    if (declaration === undefined) return null;
    return [...declaration.matchAll(/["']?([^"',\s]+)["']?/g)]
      .map((match) => match[1])
      .filter(Boolean);
  }

  function createLanguageModelToolResult(value) {
    return new vscode.LanguageModelToolResult([
      new vscode.LanguageModelTextPart(JSON.stringify(value)),
    ]);
  }

  let invokeRegisteredModelPolicy;

  function registerRoutingTools() {
    const feedbackTool = vscode.lm.registerTool("aroRecordUserFeedback", {
      async invoke({ input }) {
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
    const missingAgentRequestTool = vscode.lm.registerTool("aroRecordMissingAgentRequest", {
      async invoke({ input }) {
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
        let existingDuplicate = null;
        const mutation = await mutateMissingAgentRecords(async (current) => {
          const deduplication = deduplicateMissingAgentRequests(current, record);
          if (deduplication.duplicate) {
            existingDuplicate = deduplication.existing;
            return current.map((entry) =>
              entry.id === existingDuplicate.id
                ? { ...entry, updatedAt: now }
                : entry,
            );
          }
          return [...current, record].slice(-200);
        });
        if (mutation.readOnly) {
          const repairAvailable = mutation.validation === "malformed";
          if (repairAvailable && typeof openMissingAgentRequests === "function") {
            await openMissingAgentRequests();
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
        if (existingDuplicate) {
          if (typeof openMissingAgentRequests === "function") {
            await openMissingAgentRequests(existingDuplicate.id);
          }
          void vscode.window.showInformationMessage(
            `Duplicate missing-agent request. The Requests panel was opened and refreshed; focus was requested: ${existingDuplicate.id}.`,
          );
          return createLanguageModelToolResult({
            recorded: false,
            outcome: "duplicate",
            duplicate: true,
            id: existingDuplicate.id,
            dedupKey: existingDuplicate.dedupKey,
            state: existingDuplicate.status,
            targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
            issueCreated: false,
            panelOpened: true,
            focusRequested: true,
            message: "Duplicate NO_RIGHT_FIT request; the Requests panel was opened and refreshed; focus was requested.",
          });
        }
        if (typeof openMissingAgentRequests === "function") {
          await openMissingAgentRequests(record.id);
        }
        void vscode.window.showInformationMessage(
          `Missing-agent request recorded. The Requests panel was opened and refreshed; focus was requested: ${record.id}.`,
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
          message: "NO_RIGHT_FIT request recorded; the Requests panel was opened and refreshed; focus was requested.",
        });
      },
    });
    return vscode.Disposable ? vscode.Disposable.from(
      feedbackTool,
      missingAgentRequestTool,
    ) : {
      dispose() {
        feedbackTool.dispose?.();
        missingAgentRequestTool.dispose?.();
      },
    };
  }

  function applyAgentCatalog(agents) {
    const catalog = getAgentCatalog();
    const classifierFingerprint = currentAgentClassifierFingerprint();
    return agents.map((agent) => {
      const entry = catalog[agent.id];
      const provider = agent.manageable === false
        ? (agent.provider
          || (agent.provenance === "Workspace agent" ? "Workspace" : "User"))
        : agent.provider || "Other";
      const sourceModelPolicyDomain = readAgentSourceModelPolicyDomain(agent.source);
      const sourceFingerprint = agentSourceFingerprint(agent);
      const classification = resolveAgentClassification({
        catalogEntry: entry,
        declaredDomain: sourceModelPolicyDomain,
        sourceFingerprint,
        classifierFingerprint,
      });
      const domain = entry && typeof entry.domain === "string" && entry.domain.trim()
        ? entry.domain.trim()
        : classification?.domain ?? agent.domain ?? "Miscellaneous";
      const modelPolicyDomain = isVerifiedAgentClassification(classification)
        ? classification.domain
        : null;
      return {
        ...agent,
        domain,
        classification,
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

  async function setAgentClassificationOverride(agentId, domain) {
    const agent = discoverHostAgents().find((candidate) => candidate.id === agentId);
    if (!agent) throw new Error("The agent is no longer discovered.");
    const canonical = resolveModelPolicyDomain(domain);
    if (domain !== null && !canonical) {
      throw new Error("The override domain must be canonical.");
    }
    return withAgentCatalogMutation(async () => {
      const catalog = { ...getAgentCatalog() };
      const existing = catalog[agentId] && typeof catalog[agentId] === "object"
        ? { ...catalog[agentId] }
        : {};
      if (domain === null) {
        delete existing.classification;
        delete existing.modelPolicyDomain;
      } else {
        const classification = normalizeAgentClassificationRecord({
          schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
          status: "human-verified",
          method: "human",
          domain: canonical,
          source: "manual-override",
          sourceFingerprint: agentSourceFingerprint(agent),
          reason: "Explicit human override.",
          updatedAt: new Date().toISOString(),
        });
        existing.classification = classification;
        existing.modelPolicyDomain = classification.domain;
      }
      catalog[agentId] = existing;
      await context.globalState.update(AGENT_CATALOG_KEY, catalog);
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      agentInventoryState?.refresh?.();
      return existing.classification ?? null;
    });
  }

  async function notifyAutomaticAgentClassification(
    agent,
    classification,
    shouldNotify = true,
  ) {
    if (!shouldNotify || !classification) return;
    if (classification.status === "needs-review" || classification.status === "ambiguous") {
      const inventoryUnavailable =
        classification.reason?.startsWith("classifier-inventory-error:");
      const actions = inventoryUnavailable
        ? ["Refresh inventory", "Override"]
        : ["Override"];
      const action = inventoryUnavailable
        ? await vscode.window.showErrorMessage(
          `${agent.name} was not automatically classified because the live Chat model inventory is unavailable. Refresh inventory to retry automatically.`,
          ...actions,
        )
        : await vscode.window.showWarningMessage(
          `${agent.name} could not be automatically classified safely: ${classification.reason}. You can optionally override it.`,
          ...actions,
        );
      if (action === "Refresh inventory") {
        await openModelSettings({ section: "matrix", refreshInventory: true });
      } else if (action === "Override") {
        await openAgentCatalog({ filter: agent.id, override: agent.id });
      }
      return;
    }
    if (!isVerifiedAgentClassification(classification)) return;
    const action = await vscode.window.showInformationMessage(
      `${agent.name} was automatically classified and the ${classification.domain} domain was applied (${Math.round(classification.confidence * 100)}%).`,
      "Override",
    );
    if (action === "Override") {
      await openAgentCatalog({ filter: agent.id, override: agent.id });
    }
  }

  async function commitAutomaticAgentClassification(agent, classification, expected) {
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
      const failureClassification = classification.status === "needs-review"
        || classification.status === "ambiguous";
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
      if (!persisted.domain) delete catalog[agent.id].modelPolicyDomain;
      await context.globalState.update(AGENT_CATALOG_KEY, catalog);
      treeChanges.fire();
      agentCatalogState?.refresh?.();
      agentInventoryState?.refresh?.();
      return {
        classification: persisted,
        shouldNotify: !notificationFingerprint
          || latestClassification?.notificationFingerprint
            !== notificationFingerprint,
      };
    });
  }

  async function runAutomaticAgentClassification(agent, {
    explicit = false,
    retryAfterInventoryRefresh = false,
    inventoryModels = null,
  } = {}) {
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
    let models = [];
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
        const failed = await commitAutomaticAgentClassification(agent, {
          status: "needs-review",
          source: "automatic",
          reason: `classifier-inventory-error: ${error?.message ?? error}`,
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
    const model = models.find((candidate) => candidate.id === configuredModelId);
    if (!model) {
      const failed = await commitAutomaticAgentClassification(agent, {
        status: "needs-review",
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
        text += typeof chunk === "string" ? chunk : chunk.value ?? "";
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
          status: parsed.valid ? "ambiguous" : "needs-review",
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
      classification = {
        schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
        status: "needs-review",
        source: "automatic",
        reason: `classifier-error: ${error?.message ?? error}`,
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

  function scheduleAutomaticAgentClassification({
    agent = null,
    agents = null,
    explicit = false,
    retryAfterInventoryRefresh = false,
    inventoryModels = null,
  } = {}) {
    if (!context.globalState.get(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, "")) {
      return Promise.resolve();
    }
    const targets = agents ?? (agent ? [agent] : discoverHostAgents());
    for (const target of targets) {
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

  async function retryAutomaticAgentClassificationAfterInventoryRefresh(models) {
    const targets = discoverHostAgents().filter((agent) => {
      const classification = resolveAgentClassification({
        catalogEntry: getAgentCatalog()[agent.id],
        declaredDomain: readAgentSourceModelPolicyDomain(agent.source),
        sourceFingerprint: agentSourceFingerprint(agent),
        classifierFingerprint: currentAgentClassifierFingerprint(),
      });
      return ["unknown", "needs-review", "ambiguous"].includes(classification.status);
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
        async invoke(invocation = {}) {
          return createLanguageModelToolResult(
            evaluateAgentRouteTools(invocation.input),
          );
        },
      }),
      vscode.lm.registerTool("aroUpdateAgentCatalog", {
        async invoke({ input }) {
          if (!Array.isArray(input.entries)) throw new Error("Invalid catalog entries.");
          const updated = await withAgentCatalogMutation(async () => {
            const next = { ...getAgentCatalog() };
            for (const entry of input.entries) {
              if (!entry || typeof entry.id !== "string" || !entry.id) continue;
              if (typeof entry.domain !== "string" || !entry.domain.trim()) continue;
              const existing = next[entry.id] ?? {};
              let modelPolicyDomain = existing.modelPolicyDomain;
              if (entry.modelPolicyDomain !== undefined) {
                modelPolicyDomain = resolveModelPolicyDomain(entry.modelPolicyDomain);
                if (!modelPolicyDomain) {
                  throw new Error(`Noncanonical model policy domain: ${entry.modelPolicyDomain}`);
                }
              }
              modelPolicyDomain = resolveModelPolicyDomain(modelPolicyDomain);
              next[entry.id] = {
                domain: entry.domain.trim(),
                description: typeof entry.description === "string" ? entry.description : "",
                source: typeof entry.source === "string" ? entry.source : "Aro",
                ...(modelPolicyDomain ? { modelPolicyDomain } : {}),
                ...(modelPolicyDomain ? {
                  classification: normalizeAgentClassificationRecord({
                    schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
                    status: "human-verified",
                    method: "human",
                    domain: modelPolicyDomain,
                    source: "catalog-tool-override",
                    reason: "Explicit catalog override.",
                    updatedAt: new Date().toISOString(),
                  }),
                } : {}),
              };
            }
            await context.globalState.update(AGENT_CATALOG_KEY, next);
            treeChanges.fire();
            agentCatalogState?.refresh?.();
            agentInventoryState?.refresh?.();
            return Object.keys(next).length;
          });
          void scheduleAutomaticAgentClassification();
          return createLanguageModelToolResult({ updated });
        },
      }),
    ];
  }

  function getWorkspaceKey() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 1) return folders[0].uri.fsPath;
    if (folders.length > 1) {
      return folders.map((folder) => folder.uri.fsPath).sort().join("|");
    }
    return "single-workspace";
  }

  function resolvePolicyDomain(requestedDomain) {
    if (requestedDomain === undefined || requestedDomain === null || requestedDomain === "") {
      return "";
    }
    const domain = resolveModelPolicyDomain(requestedDomain);
    if (!domain) throw new Error("Model-policy domain must exactly match the canonical registry.");
    return domain;
  }

  function getAgentModelArgument(model) {
    if (model.vendor === "copilot") return model.id;
    if (model.vendor === "customendpoint") {
      const providerName = getProviderDisplayName(
        model.vendor,
        context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
      );
      return `${model.vendor}/${providerName}/${model.id}`;
    }
    return `${model.vendor}/${model.id}`;
  }

  let dispatchCoordinatorQueue = Promise.resolve();
  function enqueueDispatchCoordinatorTransaction(transaction) {
    const result = dispatchCoordinatorQueue.then(transaction, transaction);
    dispatchCoordinatorQueue = result.then(() => undefined, () => undefined);
    return result;
  }

  function readToolResultValue(result) {
    const value = result?.content?.[0]?.value;
    if (typeof value !== "string") throw new Error("The internal tool result was unavailable.");
    return JSON.parse(value);
  }

  function completionFingerprint(record) {
    const { timestamp: _timestamp, ...stableRecord } = record ?? {};
    return stableJsonFingerprint(stableRecord);
  }

  function dispatchRouteFingerprint(result) {
    return stableJsonFingerprint({
      candidateAgentId: result.candidateAgentId,
      candidateAgentName: result.candidateAgentName,
      domain: result.domain,
      complexity: result.complexity,
      modelArgument: result.modelArgument ?? null,
      modelOmissionReason: result.modelOmissionReason ?? null,
    });
  }

  function reuseApprovedRoute(store, normalized, result) {
    if (normalized.purpose !== "execution") return;
    const approval = findRecordedCompletion(
      store, normalized.preflightApprovalRequestId, "judge", "preflight",
    )?.approval;
    if (approval?.verdict !== "approved"
      || approval.approvedModelRouteFingerprint === dispatchRouteFingerprint(result)) return;
    const approved = Object.values(store.preparations).find((entry) =>
      entry?.result?.status === "ready"
      && entry.result.routeFingerprint === approval.approvedModelRouteFingerprint)?.result;
    if (!approved?.modelArgument || !result.modelArgument) return;
    const stillEligible = (result.policy?.candidates ?? []).some((candidate) =>
      candidate.modelArgument === approved.modelArgument);
    if (!stillEligible) return;
    for (const key of [
      "policy", "modelArgument", "selectionMatrixApplied", "selectionMode",
      "selectionDegraded", "selectionLabel", "selectionReason",
    ]) {
      if (approved[key] === undefined) delete result[key];
      else result[key] = approved[key];
    }
  }

  function findRecordedCompletion(store, requestId, type, reviewPhase) {
    return store.completions[`${requestId}|${type}|${reviewPhase ?? ""}`] ?? null;
  }

  function validatePreparationApproval(store, normalized, result) {
    if (normalized.purpose === "planning") return null;
    if (normalized.purpose === "preflight") {
      if (normalized.reviewPhase !== "preflight"
        || !normalized.planId || !normalized.planFingerprint) {
        return "preflight-plan-reference-required";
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
        normalized.preflightApprovalRequestId,
        "judge",
        "preflight",
      );
      const approval = completion?.approval;
      if (completion?.result?.recorded !== true || approval?.verdict !== "approved") {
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
        normalized.workerCompletionRequestId,
        "routing",
        "",
      );
      if (completion?.result?.recorded !== true) return "worker-completion-not-recorded";
      if (completion.purpose !== "execution") {
        return "worker-completion-purpose-conflict";
      }
      if (completion.workerResultHash !== normalized.workerResultHash) {
        return "worker-result-hash-conflict";
      }
      const approval = findRecordedCompletion(
        store,
        completion.preflightApprovalRequestId,
        "judge",
        "preflight",
      )?.approval;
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

  function normalizePrepareCatalogResult(input) {
    const agents = applyAgentCatalog(
      discoverHostAgents(),
    );
    const identity = resolveExactAgentIdentity(agents, input.candidateAgentId);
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
          agents: identity.matches.map(({ id, name, runtimeId,
            providerQualifiedId, aliases }) => ({
            id,
            name,
            ...(runtimeId ? { runtimeId } : {}),
            ...(providerQualifiedId ? { providerQualifiedId } : {}),
            ...(Array.isArray(aliases) && aliases.length
              ? { aliases: [...aliases] }
              : {}),
          })),
          ambiguous: true,
          exact: false,
        },
      };
    }
    const candidate = identity.matches[0];
    if (candidate.name !== input.candidateAgentName) {
      return {
        status: "blocked",
        reason: "candidate-name-mismatch",
        catalog: {
          agents: [{
            id: candidate.id,
            name: candidate.name,
            modelPolicyDomain: candidate.modelPolicyDomain ?? null,
            tools: readAgentSourceTools(candidate.source),
            ...(candidate.runtimeId ? { runtimeId: candidate.runtimeId } : {}),
            ...(candidate.providerQualifiedId
              ? { providerQualifiedId: candidate.providerQualifiedId }
              : {}),
            ...(Array.isArray(candidate.aliases) && candidate.aliases.length
              ? { aliases: [...candidate.aliases] }
              : {}),
            runtimeExposed: candidate.runtimeExposed === true,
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
      modelPolicyDomain: candidate.modelPolicyDomain ?? null,
      classification: candidate.classification ?? null,
      tools: readAgentSourceTools(candidate.source),
      ...(candidate.runtimeId ? { runtimeId: candidate.runtimeId } : {}),
      ...(candidate.providerQualifiedId
        ? { providerQualifiedId: candidate.providerQualifiedId }
        : {}),
      ...(Array.isArray(candidate.aliases) && candidate.aliases.length
        ? { aliases: [...candidate.aliases] }
        : {}),
      runtimeExposed: candidate.runtimeExposed === true,
      runtimeExposureEvidence: candidate.runtimeExposureEvidence ?? null,
    };
    return {
      status: "ready",
      candidate,
      catalog: { agents: [entry], ambiguous: false, exact: true },
      toolCoverage: evaluateAgentRouteTools({
        declaredTools: entry.tools,
        requiredTools: input.requiredTools,
      }),
    };
  }

  // Collects bounded numeric/identity/hash evidence for a completed result. A
  // storage failure never invalidates the recorded completion.
  async function recordQualityEvidence(input, prepared, preparedResult, linkage) {
    try {
      if (input.type === "routing" && prepared.purpose === "execution") {
        const hasRequested = Boolean(preparedResult.modelArgument)
          && Boolean(preparedResult.policy?.modelId);
        await updateQualityEvidence((store) => {
          const next = recordExecution(store, {
            requestId: input.requestId,
            workerResultHash: input.workerResultHash,
            routeFingerprint: dispatchRouteFingerprint(preparedResult),
            domain: prepared.domain,
            complexity: prepared.complexity,
            requested: hasRequested
              ? { vendor: preparedResult.policy.vendor, id: preparedResult.policy.modelId }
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
      output.appendLine?.(
        `[Aro Management] Quality evidence was not recorded: ${error?.message ?? error}`,
      );
    }
  }

  function registerDispatchCoordinatorTools() {
    const prepareTool = vscode.lm.registerTool("aroPrepareDispatch", {
      async invoke({ input }) {
        const normalized = normalizeDispatchPrepareInput(input);
        if (!normalized) {
          return createLanguageModelToolResult({
            status: "blocked",
            reason: "invalid-input",
          });
        }
        if (/^vscode-agent-/i.test(normalized.candidateAgentId)) {
          return createLanguageModelToolResult({
            status: "blocked",
            requestId: createDispatchRequestId(normalized),
            dispatchKey: normalized.dispatchKey,
            reason: "opaque-runtime-id-attestation-required",
            runtimeAttestation: {
              supplied: false,
              accepted: false,
              source: "No verified live agent inventory API is available.",
            },
            catalog: { agents: [], ambiguous: false, exact: false },
          });
        }
        const result = await enqueueDispatchCoordinatorTransaction(async () => {
          const store = normalizeDispatchCoordinatorStore(
            context.workspaceState.get(DISPATCH_COORDINATOR_KEY),
          );
          const requestId = createDispatchRequestId(normalized);
          const inputFingerprint = stableJsonFingerprint(normalized);
          const exact = store.preparations[requestId];
          if (exact?.inputFingerprint === inputFingerprint) return exact.result;
          const conflicting = Object.values(store.preparations).find((entry) =>
            entry?.input?.dispatchKey === normalized.dispatchKey
            && entry.inputFingerprint !== inputFingerprint,
          );
          if (conflicting) {
            return {
              status: "blocked",
              reason: "dispatch-key-conflict",
              dispatchKey: normalized.dispatchKey,
            };
          }

          const candidateResult = normalizePrepareCatalogResult(normalized);
          let result;
          if (candidateResult.status === "blocked") {
            result = {
              status: "blocked",
              requestId,
              dispatchKey: normalized.dispatchKey,
              reason: candidateResult.reason,
              catalog: candidateResult.catalog,
              toolCoverage: evaluateAgentRouteTools({
                declaredTools: candidateResult.catalog.agents?.[0]?.tools ?? null,
                requiredTools: normalized.requiredTools,
              }),
              attribution: {
                domain: normalized.domain,
                complexity: normalized.complexity,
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
          } else if (!candidateResult.toolCoverage.declarationKnown
            || !candidateResult.toolCoverage.fullyCovered) {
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
                complexity: normalized.complexity,
                candidateAgentId: normalized.candidateAgentId,
                candidateAgentName: normalized.candidateAgentName,
                source: "coordinator",
              },
            };
          } else {
            let policy;
            try {
              if (typeof invokeRegisteredModelPolicy !== "function") {
                throw new Error("Model policy resolver is unavailable.");
              }
              policy = readToolResultValue(await invokeRegisteredModelPolicy({
                input: {
                  domain: normalized.domain,
                  complexity: normalized.complexity,
                  ...(normalized.excludeModels?.length
                    ? { excludeModels: normalized.excludeModels }
                    : {}),
                },
              }));
            } catch (error) {
              result = {
                status: "blocked",
                requestId,
                dispatchKey: normalized.dispatchKey,
                reason: "policy-unavailable",
                policy: {
                  domain: normalized.domain,
                  message: error?.message ?? "Model policy could not be resolved.",
                },
                catalog: candidateResult.catalog,
                toolCoverage: candidateResult.toolCoverage,
                attribution: {
                  domain: normalized.domain,
                  complexity: normalized.complexity,
                  candidateAgentId: normalized.candidateAgentId,
                  candidateAgentName: normalized.candidateAgentName,
                  source: "coordinator",
                },
              };
            }
            if (policy) {
              const hasModelArgument =
                typeof policy.modelArgument === "string"
                && policy.modelArgument.length > 0;
              const inventoryUnavailable =
                policy.disabled !== true
                && ["unavailable", "pending"].includes(policy.inventoryStatus)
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
              result = {
                status: "ready",
                requestId,
                dispatchKey: normalized.dispatchKey,
                domain: normalized.domain,
                complexity: normalized.complexity,
                complexityTotal: complexityTotal(normalized.complexity),
                candidateAgentId: normalized.candidateAgentId,
                candidateAgentName: normalized.candidateAgentName,
                ...(normalized.reviewPhase ? { reviewPhase: normalized.reviewPhase } : {}),
                policy: effectivePolicy,
                catalog: candidateResult.catalog,
                toolCoverage: candidateResult.toolCoverage,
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
          store.preparations[requestId] = {
            input: normalized,
            inputFingerprint,
            result,
          };
          const entries = Object.entries(store.preparations);
          if (entries.length > 200) {
            store.preparations = Object.fromEntries(entries.slice(-200));
          }
          await context.workspaceState.update(DISPATCH_COORDINATOR_KEY, store);
          return createLanguageModelToolResult(result);
        });
        return result?.content
          ? result
          : createLanguageModelToolResult(result);
      },
    });

    const completeTool = vscode.lm.registerTool("aroCompleteDispatch", {
      async invoke({ input }) {
        return enqueueDispatchCoordinatorTransaction(async () => {
          if (!input || typeof input !== "object" || Array.isArray(input)
            || typeof input.requestId !== "string"
            || !DISPATCH_COMPLETION_TYPES.includes(input.type)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invalid-input",
            });
          }
          const store = normalizeDispatchCoordinatorStore(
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
          const allowedRouting = new Set([
            "requestId", "type", "outcome", "reviewPhase",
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
            });
          }
          if (!INVOCATION_RETURN_ATTESTATIONS.includes(input.invocationReturnAttestation)
            || typeof input.workerResultHash !== "string"
            || !/^[a-f0-9]{64}$/i.test(input.workerResultHash)) {
            return createLanguageModelToolResult({
              status: "blocked",
              reason: "invocation-return-attestation-required",
              requestId: input.requestId,
              attestationSource: "Aro coordinator input; not host-observed invocation proof",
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
          const invalidScore = (value, confidence, permitted) =>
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
          let finalCompletionLinkage = null;
          if (prepared.purpose === "final") {
            const workerCompletion = findRecordedCompletion(
              store,
              prepared.workerCompletionRequestId,
              "routing",
              "",
            );
            const approval = findRecordedCompletion(
              store,
              workerCompletion?.preflightApprovalRequestId,
              "judge",
              "preflight",
            )?.approval;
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
          let currentGlobal = [];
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
            if (!["approved", "needs_revision", "rejected", "needs_input"].includes(input.outcome)) {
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
                input.approvedModelRouteFingerprint.toLowerCase(),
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
                    input.approvedModelRouteFingerprint.toLowerCase(),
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
          await recordQualityEvidence(input, prepared, preparedResult, finalCompletionLinkage);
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
      ? vscode.Disposable.from(prepareTool, completeTool)
      : {
        dispose() {
          prepareTool.dispose?.();
          completeTool.dispose?.();
        },
      };
  }

  // Routing rank and quality score are reported separately; an unscored model
  // keeps a null score.
  function modelScoreEvidence(rankBasis, candidate) {
    return {
      rankBasis,
      rank: candidate.rank ?? null,
      rankOf: candidate.rankOf ?? null,
      qualityScore: candidate.qualityScore ?? null,
      confidence: candidate.confidence ?? "none",
      evidenceState: candidate.evidenceState ?? "unavailable",
      evaluatedAt: candidate.evaluatedAt ?? null,
      manualOverride: candidate.manualOverride === true,
      ...(candidate.learnedQuality?.support
        ? {
          learnedQuality: candidate.learnedQuality.quality,
          learnedConfidence: candidate.learnedQuality.confidence,
          learnedSupport: candidate.learnedQuality.support,
        }
        : {}),
    };
  }

  function registerModelPolicyTool() {
    const provider = {
      prepareInvocation({ input }) {
        return {
          invocationMessage: `Reading model policy for ${input.domain ?? "system"}`,
        };
      },
      async invoke({ input }) {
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
        if (activationModelInventoryRefreshPromise) {
          try {
            await activationModelInventoryRefreshPromise;
          } catch {
            // The activation refresh is best-effort; retain and read any prior snapshot.
          }
        }
        let inventory = readCurrentModelInventorySnapshot(
          context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
        );
        if (!isLiveModelInventory(inventory)) {
          try {
            await refreshModelInventorySnapshot();
          } catch {
            // A policy-time refresh is best-effort; retain and read any prior snapshot.
          }
          inventory = readCurrentModelInventorySnapshot(
            context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
          );
        }
        if (!isLiveModelInventory(inventory)) {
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
            target: { domain: resolvePolicyDomain(input.domain), complexity },
            qualityEvidence,
            capabilities: getModelCapabilities(),
            evaluationRecords: getDomainScoreRecords(),
            excludeModels,
          });
          if (configured.eligible) {
            const selected = configured.candidates?.[0] ?? configured;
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
              candidates: (configured.candidates ?? [selected]).map((candidate) => ({
                ...candidate,
                modelArgument: getAgentModelArgument(candidate),
                eligible: true,
              })),
              moreCandidatesAvailable: (configured.candidates?.length ?? 1) > 1,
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
        const available = inventory.models;
        const inventoryMetadata = {
          inventoryStatus: inventory.inventoryStatus,
          inventoryCheckedAt: inventory.inventoryCheckedAt,
          inventoryAgeMs: inventory.inventoryAgeMs,
        };
        const eligibleModels = resolveEffectiveEligibleModels({
          policy,
          detectedModels: available,
        });
        const domain = resolvePolicyDomain(input.domain);
        const excludedIdentities = new Set(excludeModels.map((model) =>
          `${model.vendor}\u0000${model.id}`,
        ));
        const disabledModels = effectiveDisabledModels(policy);
        const routableModels = eligibleModels.filter((model) => {
          if (excludedIdentities.has(`${model.vendor}\u0000${model.id}`)) return false;
          if (!getAgentModelArgument(model)) return false;
          return true;
        });
        const resolved = resolveEffectiveModelAssignment({
          policy,
          target: { domain, complexity },
          qualityEvidence,
          evaluationRecords: getDomainScoreRecords(),
          eligibleModels: routableModels,
        });
        const excluded = (resolved?.excluded ?? []).map(({ vendor, id, reason }) =>
          ({ vendor, id, reason }));
        const listedPool = resolveModelCandidatePool(policy, { domain }).candidates ?? [];
        const diagnosticPool = new Map([...listedPool, ...available].map((candidate) =>
          [`${candidate.vendor}\u0000${candidate.id}`, candidate]));
        const routedIdentities = new Set((resolved?.candidates ?? []).map((candidate) =>
          `${candidate.vendor}\u0000${candidate.id}`));
        const candidateDiagnostics = [...diagnosticPool]
          .filter(([identity]) => !routedIdentities.has(identity))
          .map(([identity, candidate]) => {
            const detectedModel = available.find((model) =>
              model.id === candidate.id && model.vendor === candidate.vendor,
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
        const orderedCandidates = resolved.candidates ?? [resolved];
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
    invokeRegisteredModelPolicy = provider.invoke;
    return vscode.lm.registerTool("aroGetModelPolicy", provider);
  }

  function registerModelCapabilityResearchTools() {
    const readContext = vscode.lm.registerTool("aroGetModelCapabilityResearchContext", {
      async invoke({ input } = {}) {
        const detectedModels = await selectModelsForCapabilityResearch();
        const allValidModels = detectedModels
          .filter((model) => typeof model?.id === "string" && model.id
            && typeof model?.vendor === "string" && model.vendor.trim())
          .map((model) => ({
            id: model.id,
            vendor: model.vendor.trim(),
            name: typeof model.name === "string" && model.name.trim()
              ? model.name.trim()
              : model.id,
          }));
        const activeRun = getModelCapabilityResearchRun();
        const requestedVendor = typeof input?.vendor === "string" && input.vendor.trim()
          ? input.vendor.trim()
          : activeRun?.status === "running" ? activeRun.vendor : null;
        if (requestedVendor && !allValidModels.some((model) =>
          model.vendor === requestedVendor)) {
          throw new Error(`No detected Chat models match provider vendor ID "${requestedVendor}".`);
        }
        const validModels = requestedVendor
          ? allValidModels.filter((model) => model.vendor === requestedVendor)
          : allValidModels;
        const tupleCount = validModels.length * MODEL_POLICY_DOMAINS.length;
        const requestedOffset = Number.isInteger(input?.offset) && input.offset >= 0
          ? input.offset
          : 0;
        const requestedLimit = Number.isInteger(input?.limit) && input.limit > 0
          ? Math.min(input.limit, 100)
          : 100;
        const offset = Math.min(requestedOffset, tupleCount);
        const existingCapabilities = getModelCapabilities().filter((entry) =>
          !requestedVendor || entry.vendor === requestedVendor,
        );
        const progressEntries = getModelCapabilityResearchProgress();
        const researchRun = activeRun;
        const progressByKey = new Map(progressEntries.map((entry) => [
          researchTupleKey(entry),
          entry,
        ]));
        const scoreRecords = getDomainScoreRecords();
        const tuples = [];
        for (const model of validModels) {
          for (const domain of MODEL_POLICY_DOMAINS) {
            const tuple = { id: model.id, vendor: model.vendor, domain };
            tuples.push({
              ...tuple,
              declared: existingCapabilities.some((entry) =>
                researchTupleKey(entry) === researchTupleKey(tuple)),
              progress: progressByKey.get(researchTupleKey(tuple)) ?? null,
            });
          }
        }
        const currentProgress = progressEntries.filter((entry) =>
          !requestedVendor || entry.vendor === requestedVendor,
        );
        const completed = tuples.filter((tuple) =>
          isResearchTupleComplete(tuple, progressByKey)).length;
        const counts = {
          total: tupleCount,
          completed,
          supported: currentProgress.filter((entry) => entry.status === "supported").length,
          unsupported: currentProgress.filter((entry) => entry.status === "unsupported").length,
          blocked: currentProgress.filter((entry) => entry.status === "blocked").length,
          unexamined: tupleCount - completed,
        };
        const page = tuples.slice(offset, offset + requestedLimit);
        const pageDomains = [...new Set(page.map((tuple) => tuple.domain))];
        return createLanguageModelToolResult({
          domains: [...MODEL_POLICY_DOMAINS],
          models: validModels,
          existingCapabilities,
          benchmarkSuites: pageDomains.map((domain) => BENCHMARK_SUITES[domain]),
          qualityRubric: QUALITY_RUBRIC,
          qualityScores: page.map(({ id, vendor, domain }) => ({
            id,
            vendor,
            domain,
            ...summarizeModelEvidence({ id, vendor }, domain, scoreRecords),
          })),
          existingDomainEvaluations: getDomainSuitability().evaluations.filter((entry) =>
            page.some((tuple) => tuple.id === entry.id && tuple.vendor === entry.vendor
              && tuple.domain === entry.domain),
          ),
          progress: {
            ...counts,
            offset,
            limit: requestedLimit,
            nextOffset: offset + page.length < tupleCount ? offset + page.length : null,
            complete: completed === tupleCount,
          },
          researchRun: researchRun
            ? {
              status: researchRun.status,
              vendor: researchRun.vendor ?? null,
              providerName: researchRun.providerName ?? null,
              batchSize: MODEL_CAPABILITY_RESEARCH_BATCH_SIZE,
              batchAttempt: researchRun.activeBatch?.attempt ?? null,
              exhausted: researchRun.exhaustedKeys.length,
            }
            : null,
          coverageProgress: currentProgress,
          inventory: {
            totalModels: allValidModels.length,
            scopedModels: validModels.length,
            vendor: requestedVendor,
          },
          tuples: page,
        });
      },
    });
    const applyResearch = vscode.lm.registerTool("aroApplyModelCapabilityResearch", {
      async invoke({ input }) {
        const proposals = input?.proposals;
        const coverageAssessments = input?.coverageAssessments ?? [];
        const domainEvaluations = input?.domainEvaluations ?? [];
        const evaluationRecords = input?.evaluationRecords ?? [];
        if (!Array.isArray(proposals) || proposals.length > 100
          || !Array.isArray(domainEvaluations) || domainEvaluations.length > 100
          || !Array.isArray(evaluationRecords) || evaluationRecords.length > 100
          || !Array.isArray(coverageAssessments) || coverageAssessments.length > 100
          || (proposals.length === 0 && evaluationRecords.length === 0
            && coverageAssessments.length === 0 && domainEvaluations.length === 0)) {
          throw new Error(
            "Provide up to 100 capability proposals, coverage assessments, domain evaluations, or quality evaluation records per batch.",
          );
        }
        const activeRun = getModelCapabilityResearchRun();
        if (activeRun?.status === "running" && activeRun.activeBatch
          && input.researchBatchId !== activeRun.activeBatch.id) {
          throw new Error(
            "This automatic research run requires the researchBatchId for its active batch.",
          );
        }
        if (activeRun?.status === "running" && activeRun.activeBatch) {
          const batchKeys = new Set(activeRun.activeBatch.tuples.map(researchTupleKey));
          const outOfBatch = [
            ...proposals,
            ...coverageAssessments,
            ...domainEvaluations,
            ...evaluationRecords,
          ].some((entry) => !entry || !batchKeys.has(researchTupleKey(entry)));
          if (outOfBatch) {
            throw new Error(
              "Research updates must be limited to tuples in the active batch.",
            );
          }
        }
        const models = await selectModelsForCapabilityResearch();
        const current = getModelCapabilities();
        const next = [...current];
        const nextProgress = [...getModelCapabilityResearchProgress()];
        const known = new Set(current.map(researchTupleKey));
        const additions = [];
        const alreadyPresent = [];
        const progressUpdated = [];
        const invalid = [];

        for (const proposal of proposals) {
          const validation = validateModelCapability(proposal, {
            models,
            domains: MODEL_POLICY_DOMAINS,
            existing: next,
          });
          if (!validation.valid) {
            if (validation.reason === "This model capability already exists.") {
              alreadyPresent.push({
                id: proposal?.id,
                vendor: proposal?.vendor,
                domain: proposal?.domain,
              });
              continue;
            }
            invalid.push(validation.reason);
            continue;
          }

          if (typeof proposal.evidence !== "string"
            || proposal.evidence.trim().length < 40
            || proposal.evidence.trim().length > 1000
          ) {
            invalid.push("Each capability proposal needs a concise evidence summary.");
            continue;
          }
          const validatedSources = validatePublicResearchSources(proposal.sources);
          if (!validatedSources.valid) {
            invalid.push("Each proposal needs attested official and independent HTTPS sources from distinct public hosts; the extension checks source shape and hosts, not source content.");
            continue;
          }

          const key = researchTupleKey(validation.capability);
          if (known.has(key)) {
            alreadyPresent.push(validation.capability);
            continue;
          }
          known.add(key);
          next.push(validation.capability);
          additions.push({
            ...validation.capability,
            evidence: proposal.evidence.trim(),
            sources: validatedSources.sources,
          });
        }

        const seenCoverage = new Set();
        for (const assessment of coverageAssessments) {
          if (!assessment || typeof assessment.id !== "string"
            || typeof assessment.vendor !== "string"
            || !models.some((model) =>
              model?.id === assessment.id && model?.vendor === assessment.vendor,
            )
            || !MODEL_POLICY_DOMAINS.includes(assessment.domain)
            || !["supported", "unsupported", "blocked"].includes(assessment.status)) {
            invalid.push("Each coverage assessment must identify an exact detected tuple and supported/unsupported/blocked status.");
            continue;
          }
          const tuple = {
            id: assessment.id,
            vendor: assessment.vendor,
            domain: assessment.domain,
          };
          const key = researchTupleKey(tuple);
          if (seenCoverage.has(key)) {
            invalid.push("A coverage batch cannot repeat a model/domain tuple.");
            continue;
          }
          seenCoverage.add(key);
          if (typeof assessment.evidence !== "string"
            || assessment.evidence.trim().length < 40
            || assessment.evidence.trim().length > 1000) {
            invalid.push("Each coverage assessment needs a concise research summary.");
            continue;
          }
          const validatedSources = assessment.status === "blocked"
            && (!Array.isArray(assessment.sources) || assessment.sources.length === 0)
            ? { valid: true, sources: [] }
            : validatePublicResearchSources(assessment.sources);
          if (!validatedSources.valid) {
            invalid.push("Supported or unsupported coverage needs fetched official and independent HTTPS sources from distinct public hosts.");
            continue;
          }
          if (assessment.status === "supported" && !next.some((capability) =>
            researchTupleKey(capability) === key)) {
            invalid.push("A supported coverage assessment requires an existing or proposed declaration for the same tuple.");
            continue;
          }
          const progress = {
            ...tuple,
            status: assessment.status,
            evidence: assessment.evidence.trim(),
            sources: validatedSources.sources,
          };
          const existingIndex = nextProgress.findIndex((entry) =>
            researchTupleKey(entry) === key);
          if (existingIndex >= 0) nextProgress.splice(existingIndex, 1);
          nextProgress.push(progress);
          progressUpdated.push(progress);
        }

        const suitability = getDomainSuitability();
        if (domainEvaluations.length > 0 && !suitability.writable) {
          invalid.push("Saved domain suitability data uses an unsupported schema and will not be overwritten.");
        }
        const domainResult = applyDomainEvaluations({
          evaluations: suitability.evaluations,
          submissions: domainEvaluations,
          models,
          domains: MODEL_POLICY_DOMAINS,
          capabilities: next,
          validateSources: validatePublicResearchSources,
        });
        invalid.push(...domainResult.invalid);

        const scoreResult = applyEvaluationRecords(
          context.globalState.get(EVALUATION_STATE_KEY),
          evaluationRecords,
        );
        for (const { index, error } of scoreResult.rejected) {
          invalid.push(index < 0
            ? "Saved quality evaluation data uses an unsupported schema and will not be overwritten."
            : `Evaluation record ${index + 1}: ${error}.`);
        }
        if (evaluationRecords.some((record) => !models.some((model) =>
          model?.id === record?.id && model?.vendor === record?.vendor))) {
          invalid.push("Each evaluation record must identify an exact detected model.");
        }

        if (invalid.length > 0) {
          throw new Error(`No capability, coverage, or evaluation data were changed. ${[...new Set(invalid)].join(" ")}`);
        }
        if (domainResult.recorded.length > 0) {
          await context.globalState.update(
            MODEL_DOMAIN_SUITABILITY_KEY,
            domainSuitabilityState(domainResult.evaluations),
          );
        }
        if (scoreResult.accepted > 0) {
          await context.globalState.update(EVALUATION_STATE_KEY, scoreResult.state);
        }
        if (additions.length > 0) {
          await context.globalState.update(MODEL_CAPABILITIES_KEY, next);
        }
        if (coverageAssessments.length > 0) {
          await context.globalState.update(
            MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
            normalizeModelCapabilityResearchProgress(nextProgress),
          );
        }
        if (additions.length > 0 || scoreResult.accepted > 0
          || coverageAssessments.length > 0 || domainResult.recorded.length > 0) {
          treeChanges.fire();
          modelSettingsState?.refresh?.();
        }
        if (activeRun?.status === "running" && activeRun.activeBatch
          && input.researchBatchId === activeRun.activeBatch.id) {
          scheduleModelCapabilityResearchAdvance(activeRun.id, activeRun.activeBatch.id);
        }
        return createLanguageModelToolResult({
          added: additions,
          alreadyPresent,
          progressUpdated,
          domainEvaluated: domainResult.recorded,
          evaluationRecordsAccepted: scoreResult.accepted,
          total: next.length,
          progressTotal: normalizeModelCapabilityResearchProgress(nextProgress).length,
        });
      },
    });
    return vscode.Disposable ? vscode.Disposable.from(readContext, applyResearch) : {
      dispose() {
        readContext.dispose?.();
        applyResearch.dispose?.();
      },
    };
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  function formatModelCredit(value) {
    return Number.isFinite(value)
      ? value.toLocaleString(undefined, { maximumFractionDigits: 6 })
      : null;
  }

  async function openAgentInventory() {
    if (agentInventoryState?.panel) {
      agentInventoryState.panel.reveal(vscode.ViewColumn.Active);
      agentInventoryState.refresh();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.agentInventory",
      "Inventory",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );

    function render() {
      let agents = [];
      let inventoryError = null;
      try {
        agents = applyAgentCatalog(
          discoverHostAgents(),
        ).filter((agent) => agent.id !== "Aro"
          || context.globalState.get(AGENT_CATALOG_SHOW_ARO_KEY, false) === true);
      } catch (error) {
        inventoryError = error?.message ?? String(error);
      }

      const renderAgentRow = (agent, group, groupIndex, agentIndex) => {
        const enabled = isAgentEnabled(agent);
        const locked = agent.manageable === false
          || isAlwaysEnabled(agent.id)
          || isAgentGroupDisabled(agent);
        const provider = group?.name ?? agent.provider ?? agent.provenance ?? "Unknown";
        const source = group?.sourceType ?? (agent.manageable === false ? "Discovered" : "Extension");
        return `<tr id="inventory-agent-row-${groupIndex}-${agentIndex}" data-agent-row data-original-index="${agentIndex}" data-sort-agent="${escapeHtml(agent.name)}" data-sort-domain="${escapeHtml(agent.domain || "Unclassified")}" data-sort-source="${escapeHtml(`${provider} ${source}`)}" data-search="${escapeHtml(`${agent.name} ${agent.id} ${agent.domain ?? ""} ${provider} ${source}`.toLowerCase())}">
          <td><strong>${escapeHtml(agent.name)}</strong><br><span class="muted">${escapeHtml(agent.id)}</span></td>
          <td>${escapeHtml(agent.domain || "Unclassified")}</td>
          <td>${escapeHtml(provider)}<br><span class="muted">${source}</span></td>
          <td><label class="toggle"><input type="checkbox" data-agent-toggle data-id="${escapeHtml(agent.id)}" ${enabled ? "checked" : ""} ${locked ? "disabled" : ""}>${enabled ? "Enabled" : "Disabled"}</label></td>
        </tr>`;
      };
      const disabledGroups = context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []);
      const groupedRows = groupAgentsByProvider(agents).map((group, groupIndex) => {
        const canToggleGroup = group.members.some(
          (agent) => agent.manageable !== false && !isAlwaysEnabled(agent.id),
        );
        const groupDisabled = disabledGroups.includes(group.name);
        const groupKey = `${group.sourceType}:${group.name}`;
        const groupLabel = `${group.sourceType} ${group.name}`;
        const controlledRows = group.members.map(
          (_agent, agentIndex) => `inventory-agent-row-${groupIndex}-${agentIndex}`,
        ).join(" ");
        return `<tbody data-inventory-group data-search="${escapeHtml(`${groupLabel} ${group.members.map((agent) => `${agent.name} ${agent.id} ${agent.domain ?? ""} ${agent.provider ?? ""}`).join(" ")}`.toLowerCase())}" data-group-key="${escapeHtml(groupKey)}" data-group-label="${escapeHtml(groupLabel)}">
          <tr class="group-row">
            <th colspan="3"><button type="button" class="group-fold" data-agent-group-fold aria-expanded="true" aria-controls="${controlledRows}" aria-label="Collapse ${escapeHtml(groupLabel)}"><span class="fold-indicator" aria-hidden="true">▾</span><span>${escapeHtml(group.sourceType)} <span aria-hidden="true">·</span> ${escapeHtml(group.name)}</span></button> <span class="muted">(${group.members.length})</span></th>
            <th>${canToggleGroup ? `<label class="toggle"><input type="checkbox" data-agent-group-toggle data-provider="${escapeHtml(group.name)}" ${groupDisabled ? "" : "checked"}>${groupDisabled ? "Disabled" : "Enabled"}</label>` : `<span class="muted">Read-only</span>`}</th>
          </tr>
          ${group.members.map((agent, agentIndex) => renderAgentRow(agent, group, groupIndex, agentIndex)).join("")}
        </tbody>`;
      }).join("");
      const errorNotice = inventoryError
        ? `<p class="notice error" role="alert">Could not load the agent inventory: ${escapeHtml(inventoryError)}</p>`
        : "";
      const emptyMessage = agents.length === 0 && !inventoryError
        ? "No agents discovered."
        : "";

      panel.webview.html = `<!doctype html>
        <html><head><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>
          :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
          * { box-sizing: border-box; }
          body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
          .topbar { min-height: 48px; padding: 14px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
          main { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
          h1 { margin: 0 0 4px; font-size: 21px; } p { margin: 5px 0; }
          .page-head, .toolbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
          .subtle, .muted { color: var(--muted); } .subtle { max-width: 760px; }
          .toolbar { justify-content: flex-start; margin: 16px 0; }
          input[type="search"] { min-height: 30px; width: min(360px, 100%); padding: 5px 8px; border: 1px solid var(--border); border-radius: 3px; color: inherit; background: var(--raised); }
          button { min-height: 30px; padding: 5px 10px; border: 1px solid var(--border); border-radius: 3px; color: inherit; background: var(--raised); cursor: pointer; }
          button:hover { border-color: var(--vscode-focusBorder); }
          button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
          .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 4px; }
          table { width: 100%; border-collapse: collapse; } th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: middle; }
          th { color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
          tr:last-child td { border-bottom: 0; } .group-row th { color: var(--vscode-foreground); background: var(--raised); border-top: 1px solid var(--border); }
          thead + tbody .group-row th { border-top: 0; } .toggle { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
          .sort-button, .group-fold { min-height: 0; padding: 0; border: 0; border-radius: 0; color: inherit; background: transparent; font: inherit; text-align: left; }
          .sort-button { display: inline-flex; align-items: center; gap: 6px; }
          .group-fold { display: inline-flex; align-items: center; gap: 7px; font-weight: 600; }
          .sort-button:hover, .group-fold:hover { border: 0; color: var(--vscode-textLink-foreground); }
          .sort-indicator { min-width: 1em; color: var(--muted); } .fold-indicator { width: 1em; text-align: center; }
          .toggle input { accent-color: var(--vscode-focusBorder); } .notice { margin: 12px 0; padding: 10px 12px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
          .error { color: var(--vscode-errorForeground); }
          @media (max-width: 760px) { main { padding: 17px 14px; } .page-head { align-items: flex-start; } }
          @media (max-width: 520px) { main { padding: 14px 10px; } .page-head { display: block; } .toolbar { align-items: stretch; flex-direction: column; } input[type="search"] { width: 100%; } }
        </style></head>
        <body>
          <header class="topbar">Aro Management / Inventory</header>
          <main>
            <header class="page-head"><div><h1>Inventory</h1><p class="subtle">Browse agents discovered from installed extensions, workspace folders, and your user agent directory.</p></div><button id="refresh">Refresh</button></header>
            ${errorNotice}
            <div class="toolbar"><input id="filter" type="search" placeholder="Filter agents" aria-label="Filter agents"><span class="muted">${agents.length} agent${agents.length === 1 ? "" : "s"}</span></div>
            <div class="table-wrap"><table>
              <thead><tr>
                <th scope="col" data-sort-column="agent" aria-sort="none"><button type="button" class="sort-button" data-sort="agent" aria-label="Sort by Agent">Agent <span class="sort-indicator" aria-hidden="true">↕</span></button></th>
                <th scope="col" data-sort-column="domain" aria-sort="none"><button type="button" class="sort-button" data-sort="domain" aria-label="Sort by Domain">Domain <span class="sort-indicator" aria-hidden="true">↕</span></button></th>
                <th scope="col" data-sort-column="source" aria-sort="none"><button type="button" class="sort-button" data-sort="source" aria-label="Sort by Source">Source <span class="sort-indicator" aria-hidden="true">↕</span></button></th>
                <th scope="col">Enabled</th>
              </tr></thead>
              ${groupedRows || `<tbody><tr><td colspan="4">${emptyMessage || "Inventory unavailable."}</td></tr></tbody>`}
              ${agents.length ? '<tbody><tr data-no-results hidden><td colspan="4">No matching agents.</td></tr></tbody>' : ""}
            </table></div>
            <p class="muted">External agents and always-enabled agents are read-only. Use a group heading to enable or disable its manageable agents.</p>
          </main>
          <script>
            const vscode = acquireVsCodeApi();
            const filter = document.getElementById("filter");
            const groups = [...document.querySelectorAll("[data-inventory-group]")];
            const savedState = vscode.getState() || {};
            const collapsedGroups = new Set(savedState.collapsedGroups || []);
            const sortState = {
              column: ["agent", "domain", "source"].includes(savedState.sort?.column)
                ? savedState.sort.column
                : null,
              direction: savedState.sort?.direction === "descending"
                ? "descending"
                : "ascending"
            };
            function persistViewState() {
              vscode.setState({
                filter: filter.value,
                collapsedGroups: [...collapsedGroups],
                sort: sortState
              });
            }
            function applyFilterAndFold() {
              const query = filter.value.trim().toLowerCase();
              let matchingCount = 0;
              groups.forEach((group) => {
                const collapsed = collapsedGroups.has(group.dataset.groupKey);
                const foldButton = group.querySelector("[data-agent-group-fold]");
                const rows = [...group.querySelectorAll("[data-agent-row]")];
                let groupMatches = 0;
                rows.forEach((row) => {
                  const matches = row.dataset.search.includes(query);
                  row.hidden = !matches || collapsed;
                  if (matches) groupMatches++;
                });
                matchingCount += groupMatches;
                group.hidden = groupMatches === 0;
                group.dataset.collapsed = String(collapsed);
                if (foldButton) {
                  foldButton.setAttribute("aria-expanded", String(!collapsed));
                  foldButton.setAttribute(
                    "aria-label",
                    (collapsed ? "Expand " : "Collapse ") + group.dataset.groupLabel,
                  );
                  foldButton.querySelector(".fold-indicator").textContent = collapsed ? "▸" : "▾";
                }
              });
              const empty = document.querySelector("[data-no-results]");
              if (empty) empty.hidden = matchingCount > 0;
            }
            function applySort() {
              groups.forEach((group) => {
                if (!sortState.column) return;
                const rows = [...group.querySelectorAll("[data-agent-row]")];
                rows.sort((left, right) => {
                  const direction = sortState.direction === "ascending" ? 1 : -1;
                  const property = "sort"
                    + sortState.column[0].toUpperCase()
                    + sortState.column.slice(1);
                  const comparison = left.dataset[property]
                    .localeCompare(
                      right.dataset[property],
                      undefined,
                      { sensitivity: "base", numeric: true },
                    );
                  return comparison === 0
                    ? Number(left.dataset.originalIndex) - Number(right.dataset.originalIndex)
                    : comparison * direction;
                });
                rows.forEach((row) => group.append(row));
              });
              document.querySelectorAll("[data-sort-column]").forEach((header) => {
                const active = header.dataset.sortColumn === sortState.column;
                header.setAttribute("aria-sort", active ? sortState.direction : "none");
                header.querySelector(".sort-indicator").textContent = active
                  ? (sortState.direction === "ascending" ? "↑" : "↓")
                  : "↕";
              });
            }
            document.getElementById("refresh").addEventListener("click", () => vscode.postMessage({ type: "refresh" }));
            filter.addEventListener("input", () => {
              applyFilterAndFold();
              persistViewState();
            });
            document.querySelectorAll("[data-agent-group-fold]").forEach((button) => {
              button.addEventListener("click", () => {
                const group = button.closest("[data-inventory-group]");
                if (collapsedGroups.has(group.dataset.groupKey)) {
                  collapsedGroups.delete(group.dataset.groupKey);
                } else {
                  collapsedGroups.add(group.dataset.groupKey);
                }
                applyFilterAndFold();
                persistViewState();
              });
            });
            document.querySelectorAll("[data-sort]").forEach((button) => {
              button.addEventListener("click", () => {
                const column = button.dataset.sort;
                sortState.direction = sortState.column === column
                  && sortState.direction === "ascending"
                  ? "descending"
                  : "ascending";
                sortState.column = column;
                applySort();
                persistViewState();
              });
            });
            document.querySelectorAll("[data-agent-toggle]").forEach((toggle) => {
              toggle.addEventListener("change", () => vscode.postMessage({
                type: "setAgentEnabled",
                id: toggle.dataset.id,
                enabled: toggle.checked
              }));
            });
            document.querySelectorAll("[data-agent-group-toggle]").forEach((toggle) => {
              toggle.addEventListener("change", () => vscode.postMessage({
                type: "setAgentGroupEnabled",
                provider: toggle.dataset.provider,
                enabled: toggle.checked
              }));
            });
            filter.value = typeof savedState.filter === "string" ? savedState.filter : "";
            applySort();
            applyFilterAndFold();
          </script>
        </body></html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "refresh") {
        render();
        return;
      }
      if (message?.type === "setAgentGroupEnabled"
        && typeof message.provider === "string"
        && typeof message.enabled === "boolean") {
        const group = groupAgentsByProvider(
          discoverHostAgents(),
        ).find((candidate) => candidate.name === message.provider);
        if (!group) {
          void vscode.window.showErrorMessage("This agent group is no longer available.");
          render();
          return;
        }
        try {
          await setAgentGroupEnabled(group, message.enabled);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not update ${group.name}: ${error.message}`,
          );
        }
        render();
        return;
      }
      if (message?.type !== "setAgentEnabled"
        || typeof message.id !== "string"
        || typeof message.enabled !== "boolean") return;
      let agent;
      try {
        agent = discoverHostAgents()
          .find((candidate) => candidate.id === message.id);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `Could not update agent availability: ${error.message}`,
        );
        render();
        return;
      }
      if (!agent || agent.manageable === false || isAlwaysEnabled(agent.id)
        || isAgentGroupDisabled(agent)) {
        void vscode.window.showErrorMessage(
          "This agent's availability cannot be changed here.",
        );
        render();
        return;
      }
      try {
        await setAgentEnabled(agent.id, message.enabled);
      } catch (error) {
        void vscode.window.showErrorMessage(
          `Could not update ${agent.name}: ${error.message}`,
        );
      }
      render();
    });

    agentInventoryState = { panel, refresh: render };
    panel.onDidDispose(() => {
      if (agentInventoryState?.panel === panel) agentInventoryState = null;
    });
    render();
  }

  async function openAgentCatalog(options = {}) {
    if (agentCatalogState?.panel) {
      agentCatalogState.filter = typeof options?.filter === "string" ? options.filter : "";
      agentCatalogState.overrideAgentId = typeof options?.override === "string"
        ? options.override
        : null;
      agentCatalogState.panel.reveal(vscode.ViewColumn.Active);
      agentCatalogState.refresh?.();
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.agentCatalog",
      "Classification",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let availableModels = [];
    let classifierModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    let classifierPrompt = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
      DEFAULT_AGENT_CLASSIFICATION_PROMPT,
    );

    function render() {
      if (!classifierModelId && availableModels.length > 0) {
        classifierModelId = availableModels[0].id;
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
      const overrideAgentId = agentCatalogState?.overrideAgentId
        ?? (typeof options?.override === "string" ? options.override : null);
      let classifiedAgents = [];
      try {
        classifiedAgents = applyAgentCatalog(discoverHostAgents());
      } catch {
        classifiedAgents = [];
      }
      const classificationRows = classifiedAgents
        .filter((agent) => !filter
          || `${agent.id} ${agent.name}`.toLowerCase().includes(filter.toLowerCase()))
        .map((agent) => {
          const classification = normalizeAgentClassificationRecord(agent.classification)
            ?? { status: "unknown" };
          const domain = classification.domain ?? "";
          const optionsHtml = `<option value="">Needs review</option>${MODEL_POLICY_DOMAINS
            .map((candidate) =>
              `<option value="${escapeHtml(candidate)}" ${candidate === domain ? "selected" : ""}>${escapeHtml(candidate)}</option>`)
            .join("")}`;
          return `<tr data-classification-row data-agent="${escapeHtml(agent.id)}">
            <td><strong>${escapeHtml(agent.name)}</strong><br><span class="muted">${escapeHtml(agent.id)}</span></td>
            <td><span class="badge">${escapeHtml(classification.status)}</span><br>${classification.confidence === undefined ? "" : `${Math.round(classification.confidence * 100)}%`}</td>
            <td>${escapeHtml(domain || "Unverified")}<br><span class="muted">${escapeHtml(classification.method || "—")}</span></td>
            <td>${escapeHtml(classification.reason || "—")}<br><span class="muted">${escapeHtml(classification.evidence || "No evidence")}</span></td>
            <td><span class="fingerprint">Source ${escapeHtml(classification.sourceFingerprint || "—")}</span><br><span class="fingerprint">Classifier ${escapeHtml(classification.classifierFingerprint || "—")}</span><br><span class="muted">${escapeHtml(classification.updatedAt || "Not classified")}</span></td>
            <td><select data-domain-override>${optionsHtml}</select><div class="row-actions"><button class="action" data-override>Override</button><button class="action" data-clear>Clear</button><button class="action" data-retry>Retry</button></div></td>
          </tr>`;
        }).join("");

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 980px; margin: 0 auto; }
              .page-header { margin-bottom: 16px; }
              .page-header h1 { margin: 0 0 4px; }
              .page-header p { margin: 0; color: var(--vscode-descriptionForeground); }
              .settings {
                display: grid;
                grid-template-columns: 1fr;
                gap: 10px;
                padding: 12px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
                margin-bottom: 16px;
              }
              label { display: grid; gap: 5px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; }
              select, textarea {
                box-sizing: border-box;
                width: 100%;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 5px 8px;
              }
              select { min-height: 30px; }
              textarea { min-height: 260px; resize: vertical; font-family: var(--vscode-editor-font-family); line-height: 1.45; }
              select { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
              .action.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
              .action.danger { background: var(--vscode-inputValidation-errorBackground); color: var(--vscode-errorForeground); border: 1px solid var(--vscode-inputValidation-errorBorder); }
              .catalog-actions { display: flex; gap: 8px; margin-top: 14px; }
              .classification-table { width: 100%; border-collapse: collapse; margin-top: 18px; }
              .classification-table th, .classification-table td { padding: 9px; border-bottom: 1px solid var(--vscode-widget-border); text-align: left; vertical-align: top; }
              .classification-table th { color: var(--vscode-descriptionForeground); }
              .muted, .fingerprint { color: var(--vscode-descriptionForeground); font-size: 11px; word-break: break-word; }
              .badge { display: inline-block; padding: 2px 6px; border-radius: 8px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); }
              .row-actions { display: flex; gap: 5px; margin-top: 6px; }
              .row-actions .action { min-height: 25px; padding: 3px 7px; }
              .visibility-setting {
                display: flex;
                align-items: center;
                gap: 8px;
                margin: 0 0 16px;
              }
              .visibility-setting input { margin: 0; }
              @media (max-width: 760px) {
                .settings { grid-template-columns: 1fr; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <h1>Classification</h1>
                <p>Configure how agents are classified into display and model-policy domains.</p>
              </header>
              <label class="visibility-setting">
                <input id="show-aro" type="checkbox" ${context.globalState.get(AGENT_CATALOG_SHOW_ARO_KEY, false) === true
          ? "checked"
          : ""
        }>
                Show Aro in Agent Catalog
              </label>
              <section class="settings">
                <label>
                  Classifier model
                  <select id="classifier-model">
                    ${modelOptions || '<option value="">No chat models available</option>'}
                  </select>
                </label>
                <label>
                  Classification prompt
                  <textarea id="classifier-prompt">${escapeHtml(classifierPrompt)}</textarea>
                </label>
              </section>
              <div class="catalog-actions">
                <button class="action primary" id="save-settings">Save settings</button>
                <button class="action" id="reset-prompt">Reset prompt</button>
                <button class="action" id="classify" ${availableModels.length ? "" : "disabled"}>Classify catalog</button>
              </div>
              <table class="classification-table">
                <thead><tr><th>Agent</th><th>Status / confidence</th><th>Domain / method</th><th>Reason / evidence</th><th>Fingerprints / updated</th><th>Actions</th></tr></thead>
                <tbody>${classificationRows || '<tr><td colspan="6">No matching agents.</td></tr>'}</tbody>
              </table>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              const saveSettings = () => vscode.postMessage({
                type: "saveSettings",
                modelId: document.getElementById("classifier-model").value,
                prompt: document.getElementById("classifier-prompt").value,
              });
              document.getElementById("save-settings").addEventListener("click", saveSettings);
              document.getElementById("show-aro").addEventListener("change", (event) => {
                vscode.postMessage({
                  type: "toggleAroVisibility",
                  show: event.target.checked,
                });
              });
              document.getElementById("classify").addEventListener("click", () => {
                vscode.postMessage({
                  type: "classify",
                  modelId: document.getElementById("classifier-model").value,
                  prompt: document.getElementById("classifier-prompt").value,
                });
              });
              document.getElementById("reset-prompt").addEventListener("click", () => {
                vscode.postMessage({ type: "resetPrompt" });
              });
              document.querySelectorAll("[data-classification-row]").forEach((row) => {
                row.querySelector("[data-override]").addEventListener("click", () => vscode.postMessage({
                  type: "override",
                  id: row.dataset.agent,
                  domain: row.querySelector("[data-domain-override]").value || null,
                }));
                row.querySelector("[data-clear]").addEventListener("click", () => vscode.postMessage({
                  type: "clearOverride",
                  id: row.dataset.agent,
                }));
                row.querySelector("[data-retry]").addEventListener("click", () => vscode.postMessage({
                  type: "retryClassification",
                  id: row.dataset.agent,
                }));
                if (${JSON.stringify(overrideAgentId)} === row.dataset.agent) {
                  row.querySelector("[data-domain-override]").focus();
                }
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "toggleAroVisibility") {
        await context.globalState.update(
          AGENT_CATALOG_SHOW_ARO_KEY,
          message.show === true,
        );
        treeChanges.fire();
        render();
        return;
      }
      if (message.type === "saveSettings") {
        classifierModelId = typeof message.modelId === "string" ? message.modelId : "";
        classifierPrompt = typeof message.prompt === "string" ? message.prompt : "";
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, classifierModelId);
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, classifierPrompt);
        void scheduleAutomaticAgentClassification();
        render();
        void vscode.window.showInformationMessage("Saved Agent Catalog settings.");
        return;
      }
      if (message.type === "resetPrompt") {
        classifierPrompt = DEFAULT_AGENT_CLASSIFICATION_PROMPT;
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, classifierPrompt);
        void scheduleAutomaticAgentClassification();
        render();
        return;
      }
      if (message.type === "override") {
        try {
          await setAgentClassificationOverride(message.id, message.domain);
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not override classification: ${error.message}`);
        }
        render();
        return;
      }
      if (message.type === "clearOverride") {
        try {
          await setAgentClassificationOverride(message.id, null);
          void scheduleAutomaticAgentClassification({
            agent: discoverHostAgents().find((candidate) => candidate.id === message.id),
            explicit: true,
          });
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not clear classification: ${error.message}`);
        }
        render();
        return;
      }
      if (message.type === "retryClassification") {
        const agent = discoverHostAgents().find((candidate) => candidate.id === message.id);
        if (agent) void scheduleAutomaticAgentClassification({ agent, explicit: true });
        return;
      }
      if (message.type === "classify") {
        let targets;
        try {
          targets = applyAgentCatalog(
            discoverHostAgents(),
          );
        } catch {
          targets = [];
        }
        if (targets.length === 0) {
          void vscode.window.showWarningMessage("No agents are available for classification.");
          return;
        }
        try {
          await context.globalState.update(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, message.modelId);
          await context.globalState.update(
            AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
            typeof message.prompt === "string" ? message.prompt : classifierPrompt,
          );
          await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: "Classifying agent domains", cancellable: false },
            () => scheduleAutomaticAgentClassification({ agents: targets, explicit: true }),
          );
          classifierModelId = message.modelId;
          classifierPrompt = typeof message.prompt === "string" ? message.prompt : classifierPrompt;
          treeChanges.fire();
          render();
          void vscode.window.showInformationMessage(`Classified ${targets.length} agent${targets.length === 1 ? "" : "s"}.`);
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not classify the agent catalog: ${error.message}`);
        }
        return;
      }
    });

    render();
    void (async () => {
      try {
        availableModels = (await refreshModelInventorySnapshot()).models;
        if (!classifierModelId && availableModels.length > 0) {
          classifierModelId = availableModels[0].id;
        }
      } catch {
        availableModels = [];
      }
      render();
    })();
    agentCatalogState = { panel, filter: "", overrideAgentId: null, refresh: render };
    panel.onDidDispose(() => {
      if (agentCatalogState?.panel === panel) agentCatalogState = null;
    });
  }

  async function openModelCapabilityResearcherSettings() {
    if (modelCapabilityResearcherSettingsState?.panel) {
      modelCapabilityResearcherSettingsState.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.modelCapabilityResearcherSettings",
      "Aro Model Capability Researcher Settings",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let researchPrompt = context.globalState.get(
      MODEL_CAPABILITY_RESEARCH_PROMPT_KEY,
      DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT,
    );

    function render() {
      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 980px; margin: 0 auto; }
              .page-header { margin-bottom: 16px; }
              .page-header h1 { margin: 0 0 4px; }
              .page-header p, .setting-note { color: var(--vscode-descriptionForeground); }
              .settings {
                display: grid;
                grid-template-columns: 1fr;
                gap: 10px;
                padding: 12px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
                margin-bottom: 16px;
              }
              label { display: grid; gap: 5px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; }
              textarea {
                box-sizing: border-box;
                width: 100%;
                min-height: 260px;
                resize: vertical;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 8px;
                font-family: var(--vscode-editor-font-family);
                line-height: 1.45;
              }
              .setting-value {
                padding: 8px;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                color: var(--vscode-foreground);
              }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
              .action.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
              .settings-actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
              @media (max-width: 760px) {
                .settings { grid-template-columns: 1fr; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <h1>Model Capability Researcher Settings</h1>
                <p>Configure research guidance. Use Research all for every provider, or a provider group's Research button for that provider only.</p>
              </header>
              <section class="settings">
                <label>
                  Chat model (not a per-agent model setting)
                  <span class="setting-value">Uses the currently selected VS Code Chat model</span>
                </label>
                <label>
                  Additional research instructions (applies to any run)
                  <textarea id="research-prompt" maxlength="${MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH}">${escapeHtml(researchPrompt)}</textarea>
                </label>
                <p class="setting-note">These instructions set the research focus; they do not replace the agent's source, evidence, or capability-validation requirements. Existing declarations are rechecked but never removed or overwritten.</p>
              </section>
              <div class="settings-actions">
                <button class="action primary" id="save-settings">Save settings</button>
                <button class="action" id="reset-prompt">Reset prompt</button>
                <button class="action" id="research">Research all capabilities</button>
              </div>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              const currentPrompt = () => document.getElementById("research-prompt").value;
              document.getElementById("save-settings").addEventListener("click", () => {
                vscode.postMessage({ type: "saveSettings", prompt: currentPrompt() });
              });
              document.getElementById("reset-prompt").addEventListener("click", () => {
                vscode.postMessage({ type: "resetPrompt" });
              });
              document.getElementById("research").addEventListener("click", () => {
                vscode.postMessage({ type: "research", prompt: currentPrompt() });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "resetPrompt") {
        researchPrompt = DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT;
        await context.globalState.update(
          MODEL_CAPABILITY_RESEARCH_PROMPT_KEY,
          researchPrompt,
        );
        render();
        return;
      }
      if (message?.type !== "saveSettings" && message?.type !== "research") return;
      if (typeof message.prompt !== "string"
        || message.prompt.length > MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH) {
        void vscode.window.showErrorMessage(
          `Research instructions must be text no longer than ${MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH} characters.`,
        );
        return;
      }
      researchPrompt = message.prompt;
      await context.globalState.update(
        MODEL_CAPABILITY_RESEARCH_PROMPT_KEY,
        researchPrompt,
      );
      if (message.type === "research") {
        await vscode.commands.executeCommand(
          "aro-mgmt.researchModelCapabilities",
          researchPrompt,
        );
      } else {
        render();
        void vscode.window.showInformationMessage(
          "Saved Model Capability Researcher settings.",
        );
      }
    });

    render();
    modelCapabilityResearcherSettingsState = { panel };
    panel.onDidDispose(() => {
      if (modelCapabilityResearcherSettingsState?.panel === panel) {
        modelCapabilityResearcherSettingsState = null;
      }
    });
  }

  async function openMissingAgentRequests(focusRecordId) {
    if (missingAgentRequestsState?.panel) {
      missingAgentRequestsState.panel.reveal(vscode.ViewColumn.Active);
      if (typeof focusRecordId === "string") {
        missingAgentRequestsState.focusRecordId = focusRecordId;
      }
      missingAgentRequestsState.refresh(focusRecordId);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.requests",
      "Requests",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let focusId = typeof focusRecordId === "string" ? focusRecordId : null;
    let recoverySnapshot;
    let repairedNotice = false;
    const generatedDrafts = new Map();
    const duplicateSearches = new Map();

    function getHarnessToolOptions() {
      const names = new Map();
      const add = (value) => {
        if (typeof value !== "string") return;
        const name = value.trim();
        if (name) names.set(name, name);
      };

      add("read");
      add("search");
      add("edit");
      add("execute");
      add("todo");
      add("agent");
      add("web");

      for (const tool of vscode.lm?.tools ?? []) {
        add(tool?.name);
        add(tool?.toolReferenceName);
      }

      try {
        for (const agent of discoverHostAgents()) {
          for (const toolName of readAgentSourceTools(agent.source) ?? []) add(toolName);
        }
      } catch {
        // Harness tool discovery remains the source of truth; agent definitions are supplemental.
      }

      return [...names.keys()].sort((left, right) => left.localeCompare(right));
    }

    function getRequestStore() {
      return normalizeMissingAgentRequestStore(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, undefined),
      );
    }

    function getRecords() {
      return getRequestStore().records;
    }

    function buildIssueTarget(record) {
      const draft = record.issueDraft ?? createMissingAgentLocalIssueDraft(record);
      return { title: draft.title, body: buildMissingAgentIssueDraftBody(draft, record) };
    }

    async function generateIssueDraftWithModel(record) {
      const fallback = createMissingAgentLocalIssueDraft(record);
      let cancellation;
      try {
        const { models } = await refreshModelInventorySnapshot();
        const model = models[0];
        if (!model) throw new Error("No VS Code Chat model is available.");
        cancellation = new vscode.CancellationTokenSource();
        const response = await model.sendRequest(
          [vscode.LanguageModelChatMessage.User(buildMissingAgentIssueGenerationPrompt(record))],
          {},
          cancellation.token,
        );
        let text = "";
        for await (const chunk of response.text) {
          text += typeof chunk === "string" ? chunk : chunk.value ?? "";
        }
        const validated = validateMissingAgentIssueDraft(text, record);
        if (!validated) throw new Error("The model response did not match the strict issue schema.");
        return {
          draft: validated,
          source: "ai",
          message: "Schema-validated. Review before saving.",
        };
      } catch (error) {
        return {
          draft: fallback,
          source: "fallback",
          message: `Using the deterministic local fallback: ${error?.message ?? String(error)}`,
        };
      } finally {
        cancellation?.dispose();
      }
    }

    async function getActiveGitHubSession() {
      if (typeof vscode.authentication?.getSession !== "function") return null;
      let session;
      try {
        session = await vscode.authentication.getSession(
          "github",
          [],
          { createIfNone: false },
        );
      } catch {
        return null;
      }
      return session?.accessToken ? session : null;
    }

    async function searchGitHubIssueCandidates(record) {
      const session = await getActiveGitHubSession();
      const creator = normalizeGitHubCreatorLogin(
        session?.account?.label ?? session?.account?.id ?? "",
      );
      const result = await searchGitHubIssueCandidatesByMarker(
        record,
        fetch,
        session?.accessToken ?? "",
      );
      return {
        candidates: result.candidates,
        error: result.error,
        creator,
      };
    }

    async function getGitHubIssue(number) {
      const session = await getActiveGitHubSession();
      return getGitHubIssueByNumber(number, fetch, session?.accessToken ?? "");
    }

    function buildGitHubDraftUrl(record) {
      const draft = record.issueDraft ?? createMissingAgentLocalIssueDraft(record);
      return buildMissingAgentGitHubDraftUrl(draft, record);
    }

    async function persistIssueSyncFailure(record, syncResult, message) {
      const checkedAt = new Date().toISOString();
      if (!record.existingIssue) return;
      await mutateMissingAgentRecords((latest) => {
        const latestRecord = latest.find((item) => item.id === record.id);
        if (!latestRecord?.existingIssue) return null;
        const existingIssue = withMissingAgentIssueSyncFailure(
          latestRecord.existingIssue,
          syncResult,
          message,
          checkedAt,
        );
        if (!existingIssue) return null;
        return latest.map((item) => item.id === record.id
          ? normalizeMissingAgentRequest({ ...item, existingIssue, updatedAt: checkedAt })
          : item);
      }, { warnReadOnly: true });
    }

    async function persistRefreshedIssue(record, candidate, method) {
      const checkedAt = new Date().toISOString();
      const linked = record.existingIssue
        ? refreshMissingAgentIssue(record.existingIssue, candidate, record, checkedAt)
        : createMissingAgentSelectedIssue(candidate, record, method, checkedAt);
      if (!linked) return false;
      const mutation = await mutateMissingAgentRecords((latest) => {
        const latestRecord = latest.find((item) => item.id === record.id);
        if (!latestRecord) return null;
        if (record.existingIssue
          && latestRecord.existingIssue?.url !== record.existingIssue.url) return null;
        return latest.map((item) => item.id === record.id
          ? normalizeMissingAgentRequest({
            ...item,
            existingIssue: linked,
            status: "duplicate",
            updatedAt: checkedAt,
          })
          : item);
      }, { warnReadOnly: true });
      return mutation.applied;
    }

    function render() {
      const rawRequestStore = context.workspaceState.get(
        MISSING_AGENT_REQUESTS_KEY,
        undefined,
      );
      const requestStore = normalizeMissingAgentRequestStore(rawRequestStore);
      recoverySnapshot = requestStore.validation === "malformed"
        ? structuredClone(rawRequestStore)
        : undefined;
      const records = requestStore.records;
      const statusLabel = {
        review: "Local · For review",
        edited: "Local · Edited",
        reviewed: "Local · Reviewed",
        deferred: "Local · Deferred",
        suppressed: "Local · Suppressed",
        routed: "Local draft ready",
        duplicate: "Local · Existing issue linked",
        dismissed: "Local · No action",
      };
      const rows = [...records].reverse().map((record) => {
        const isFocus = focusId === record.id;
        const selectedTools = new Set(record.requiredTools);
        const toolOptions = [...new Set([...getHarnessToolOptions(), ...record.requiredTools])]
          .sort((left, right) => left.localeCompare(right))
          .map((tool) => `
            <label class="tool-option">
              <input type="checkbox" data-tool-checkbox="${escapeHtml(record.id)}" value="${escapeHtml(tool)}" ${selectedTools.has(tool) ? "checked" : ""}>
              <code>${escapeHtml(tool)}</code>
            </label>
          `).join("");
        const actionConfig = getMissingAgentRequestActions(
          record.status,
          record.existingIssue,
        );
        const actionLabels = {
          review: "Review",
          file: "Open GitHub draft",
          "create-local-agent": "Create local agent",
          "check-github": "Check GitHub",
          "paste-link": "Paste issue link",
          refresh: "Check for updates",
          "open-draft": "Open GitHub draft",
          "open-existing": "Copy issue link",
          restore: "Restore",
          defer: "Later",
          suppress: "Not needed",
          "no-action": "Dismiss",
          delete: "Delete",
        };
        const iconPaths = {
          review: '<path d="m3.2 8 3 3 6.6-7"/>',
          file: '<path d="M4 3h5l3 3v7H4z"/><path d="M9 3v3h3M6 9h4M6 11h4"/>',
          "create-local-agent": '<path d="M4 2.5h6l2 2v9H4z"/><path d="M10 2.5v2h2M6 7h4M6 9h4M6 11h3"/>',
          "open-draft": '<path d="M9 3h4v4"/><path d="m13 3-7 7"/><path d="M10 6H4v7h7v-3"/>',
          "check-github": '<path d="M2 8h2l2-4 3 8 2-4h3"/><circle cx="8" cy="8" r="6"/>',
          "paste-link": '<path d="M6 3h4v3H6z"/><path d="M5 4H3v9h10V4h-2"/>',
          refresh: '<path d="M13 5V2h-3"/><path d="M13 2A6 6 0 1 0 14 9"/>',
          "open-existing": '<path d="M9 3h4v4"/><path d="m13 3-7 7"/><path d="M10 6H4v7h7v-3"/>',
          restore: '<path d="M5 3 2 6l3 3"/><path d="M2.5 6H9a4 4 0 1 1 0 8"/>',
          defer: '<circle cx="8" cy="8" r="6"/><path d="M8 4v4l3 2"/>',
          suppress: '<circle cx="8" cy="8" r="6"/><path d="m4 12 8-8"/>',
          "no-action": '<path d="M3 8h10"/>',
          delete: '<path d="M3 4h10M6 4V2h4v2M5 6v8h6V6"/>',
        };
        const actionButton = (action, primary = false) =>
          `<button class="action${primary ? " primary" : ""}${action === "delete" ? " danger" : ""}" data-action="${escapeHtml(action)}" data-id="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>
            <svg class="codicon codicon-${escapeHtml(action)}" aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round">${iconPaths[action] ?? ""}</svg>
            ${escapeHtml(actionLabels[action] ?? action)}
          </button>`;
        const primaryAction = actionButton(actionConfig.primary, true);
        const explicitAdjacentAction = record.status === "reviewed"
          ? actionConfig.secondary.find((action) =>
            action === "file" || action === "refresh")
          : record.status === "routed"
            ? actionConfig.secondary.find((action) =>
              action === "create-local-agent")
            : null;
        const secondaryActions = actionConfig.secondary
          .filter((action) => action !== explicitAdjacentAction)
          .map((action) => actionButton(action, false)).join("");
        const draftPreview = buildIssueTarget(record).body;
        const generatedDraftState = generatedDrafts.get(record.id);
        const generatedDraft = generatedDraftState?.fingerprint
          === createMissingAgentIssueDraftFingerprint(record)
          ? generatedDraftState
          : null;
        const generatedBody = generatedDraft
          ? buildMissingAgentIssueDraftBody(generatedDraft.draft, record)
          : "";
        const duplicateSearchState = duplicateSearches.get(record.id);
        const duplicateSearch = normalizeMissingAgentDuplicateSearchState(
          duplicateSearchState,
          record,
        );
        const linkedIssue = record.existingIssue;
        const candidateRows = duplicateSearch?.candidates?.map((candidate) => `
          <label class="issue-candidate">
            <input type="radio" name="issue-${escapeHtml(record.id)}" data-candidate-url="${escapeHtml(candidate.url)}" data-candidate-number="${candidate.number}">
            <span><strong>#${candidate.number} · ${escapeHtml(candidate.title)}</strong><small>Creator: @${escapeHtml(candidate.creator)}</small></span>
            <a href="${escapeHtml(candidate.url)}" data-url-copy="${escapeHtml(candidate.url)}">Copy URL</a>
          </label>`).join("") ?? "";
        return `
          <section class="request ${isFocus ? "focus" : ""}" data-request-id="${escapeHtml(record.id)}" tabindex="-1">
            <header class="request-summary">
              <strong>${escapeHtml(record.suggestedRole)} · ${escapeHtml(record.requestedTask)}</strong>
              <span class="status">${escapeHtml(statusLabel[record.status] ?? record.status)}</span>
            </header>
            <div class="request-content">
              <div class="edit-form">
                <label class="essential-field">Suggested agent name
                  <input data-edit-role="${escapeHtml(record.id)}" maxlength="300" value="${escapeHtml(record.suggestedRole)}">
                </label>
                <label class="essential-field">Reusable agent responsibility
                  <textarea data-edit-task="${escapeHtml(record.id)}" maxlength="500" placeholder="Describe a repeatable capability, not a one-off deliverable or example">${escapeHtml(record.requestedTask)}</textarea>
                </label>
                <label class="essential-field tools-field">Required tools
                  <details class="tool-picker">
                    <summary>${record.requiredTools.length
            ? `${record.requiredTools.length} selected`
            : "Choose tools"}</summary>
                    <div class="tool-options">
                      <div class="tool-combobox">
                        <input class="tool-search" type="search" data-tool-search="${escapeHtml(record.id)}" placeholder="Search tools or enter an exact name" aria-label="Search tools or enter a custom tool name">
                        <button class="action" type="button" data-add-custom-tool="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>Add / custom</button>
                      </div>
                      ${toolOptions}
                    </div>
                  </details>
                  <input type="hidden" data-edit-tools="${escapeHtml(record.id)}" value="${escapeHtml(record.requiredTools.join(", "))}">
                  <div class="selected-tools" data-selected-tools="${escapeHtml(record.id)}"></div>
                </label>
                <label class="essential-field">Scope / exclusions
                  <textarea data-edit-scope-exclusions="${escapeHtml(record.id)}" maxlength="1000">${escapeHtml(record.scopeExclusions)}</textarea>
                </label>
                <label class="essential-field">Acceptance criteria
                  <textarea data-edit-acceptance-criteria="${escapeHtml(record.id)}" maxlength="1000">${escapeHtml(record.acceptanceCriteria)}</textarea>
                </label>
              </div>
              <div class="request-action-area">
                <div class="action-group">${primaryAction}${explicitAdjacentAction
                  ? actionButton(explicitAdjacentAction)
                  : ""}</div>
                <details class="action-overflow"${requestStore.readOnly ? " hidden" : ""}>
                  <summary>More actions</summary>
                  <div class="overflow-actions">
                    <button class="action" data-action="edit" data-id="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>Save changes</button>
                    ${secondaryActions}
                  </div>
                </details>
              </div>
              <details class="technical-details request-details">
                <summary data-request-details-summary aria-expanded="false">More details</summary>
                <div class="details-content">
                  <div class="edit-form extra-fields">
                    <label>Why it is needed (optional)
                      <textarea data-edit-reason="${escapeHtml(record.id)}" maxlength="1000">${escapeHtml(record.reason)}</textarea>
                    </label>
                    <label>Supporting notes (optional)
                      <textarea data-edit-evidence="${escapeHtml(record.id)}" maxlength="1500">${escapeHtml(record.evidence)}</textarea>
                    </label>
                  </div>
                  <section class="draft-controls">
                    <div>
                      <strong>Help writing the draft</strong>
                      <p class="muted">Generate a draft with VS Code Chat. Your saved request details will be sent after you confirm.</p>
                    </div>
                    <button class="action" type="button" data-generate-draft="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>Generate draft</button>
                  </section>
                  ${generatedDraft ? `
                    <section class="draft-comparison">
                      <div class="draft-heading">
                        <strong>Draft preview</strong>
                        <span class="muted">${escapeHtml(generatedDraft.message)}</span>
                      </div>
                      <div class="diff-grid">
                        <div><h2>Current draft</h2><pre>${escapeHtml(draftPreview)}</pre></div>
                        <div><h2>Proposed draft</h2><pre>${escapeHtml(generatedBody)}</pre></div>
                      </div>
                      <button class="action" type="button" data-save-generated="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>Save preview</button>
                    </section>` : ""}
                  <section class="duplicate-check">
                    <div>
                      <strong>Check for an existing issue</strong>
                      <p class="muted">Search the target repository using this request's exact marker. Nothing is linked automatically.</p>
                    </div>
                    ${duplicateSearch?.creator
            ? `<p class="muted">Active GitHub account: @${escapeHtml(duplicateSearch.creator)}</p>`
            : ""}
                    <button class="action" type="button" data-search-duplicates="${escapeHtml(record.id)}"${requestStore.readOnly ? " disabled" : ""}>Check GitHub</button>
                    ${duplicateSearch ? `
                      <div class="duplicate-result">
                        ${duplicateSearch.error
                ? `<p class="notice error">${escapeHtml(duplicateSearch.error)}</p>`
                : candidateRows
                  ? `<div class="issue-candidates">${candidateRows}</div><button class="action" type="button" data-link-selected="${escapeHtml(record.id)}">Link selected issue</button>`
                  : '<p class="notice">No matching issue found.</p>'}
                      </div>` : ""}
                  </section>
                  <dl class="preview">
                    <div class="detail-card"><dt>Target</dt><dd>${escapeHtml(record.targetRepository)}</dd></div>
                    <div class="detail-card"><dt>Routing attempts</dt><dd>${escapeHtml(record.attemptedSpecialists.join(", ") || "Unknown")}</dd></div>
                    <div class="detail-card"><dt>Specialists searched</dt><dd>${escapeHtml(record.searchedSpecialists.join(", ") || "Unknown")}</dd></div>
                    <div class="detail-card"><dt>Linked issue</dt><dd>${linkedIssue
            ? `<button class="text-action" type="button" data-copy-linked="${escapeHtml(record.id)}">Copy #${linkedIssue.number} URL</button>
                       <p>${escapeHtml(linkedIssue.title)}<br>
                       <span class="muted">Creator: @${escapeHtml(linkedIssue.creator)} · ${escapeHtml(linkedIssue.issueState)} · Last checked ${escapeHtml(linkedIssue.lastCheckedAt)}</span></p>
                       ${linkedIssue.syncResult !== "ok"
            ? `<p class="notice error">${escapeHtml(linkedIssue.syncError || linkedIssue.syncResult)}</p>`
            : ""}`
            : "None"}</dd></div>
                    <div class="detail-card"><dt>Privacy protection</dt><dd>${escapeHtml(record.privacy.redactions.join(", ") || "No sensitive categories detected")}</dd></div>
                    <div class="detail-card"><dt>Request marker</dt><dd><code>${escapeHtml(getMissingAgentRequestMarker(record))}</code></dd></div>
                    <div class="detail-card"><dt>Request source</dt><dd><pre>${escapeHtml(draftPreview)}</pre></dd></div>
                    <div class="detail-card"><dt>Validation</dt><dd>${requestStore.readOnly
            ? "Unavailable for this newer data version."
            : requestStore.quarantine.length
              ? `${requestStore.quarantine.length} invalid item(s) preserved locally.`
              : "Valid"}</dd></div>
                  </dl>
                </div>
              </details>
            </div>
          </section>`;
      }).join("");

      panel.webview.html = `<!doctype html>
        <html lang="en">
          <head>
            <meta charset="utf-8">
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
              :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
              * { box-sizing: border-box; }
              body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
              .topbar { min-height: 48px; display: flex; align-items: center; padding: 8px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
              .page { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
              h1 { margin: 0 0 4px; font-size: 21px; } h2 { margin: 0; font-size: 15px; }
              p { margin: 4px 0; } .muted { color: var(--muted); }
              .notice { padding: 10px 12px; border: 1px solid var(--border); border-left: 3px solid var(--vscode-focusBorder); border-radius: 4px; color: var(--muted); background: var(--raised); }
              .request { margin-top: 14px; border: 1px solid var(--border); border-radius: 5px; background: var(--raised); overflow: visible; }
              .request.focus { border-left: 3px solid var(--vscode-focusBorder); }
              .request-summary { display: flex; align-items: center; gap: 10px; min-width: 0; padding: 12px; border-bottom: 1px solid var(--border); }
              .request-summary > strong { min-width: 0; flex: 1; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
              .request-content { padding: 0 12px 12px; border-top: 1px solid var(--border); }
              .status { align-self: start; padding: 3px 7px; border: 1px solid var(--border); border-radius: 999px; color: var(--muted); white-space: nowrap; }
              .preview { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 12px 0 0; }
              .preview .detail-card { min-width: 0; padding: 9px 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--vscode-editor-background); }
              .detail-card pre { max-height: 220px; overflow: auto; margin: 0; white-space: pre-wrap; overflow-wrap: anywhere; }
              dt { color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .03em; }
              dd { margin: 4px 0 0; color: var(--vscode-foreground); overflow-wrap: anywhere; }
              code { overflow-wrap: anywhere; }
              .edit-form { display: grid; grid-template-columns: minmax(180px, .8fr) minmax(240px, 1.4fr); gap: 10px 12px; padding: 12px 0; }
              .edit-form label { display: grid; gap: 4px; min-width: 0; }
              .edit-form .tools-field, .extra-fields label { grid-column: 1 / -1; }
              .extra-fields { grid-template-columns: 1fr; padding: 0; }
              .tool-picker { border: 1px solid var(--vscode-input-border); border-radius: 3px; background: var(--vscode-input-background); }
              .tool-picker summary { padding: 7px 8px; cursor: pointer; }
              .tool-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 8px; max-height: 260px; overflow: auto; padding: 7px 8px 9px; border-top: 1px solid var(--border); }
              .tool-combobox { grid-column: 1 / -1; position: sticky; top: 0; z-index: 1; display: flex; gap: 6px; padding-bottom: 3px; background: var(--vscode-input-background); }
              .tool-search { min-width: 0; }
              .tool-option { display: flex !important; grid-template-columns: none !important; align-items: center; gap: 6px !important; margin: 0 !important; }
              .tool-option input { width: auto; min-height: auto; margin: 0; }
              .selected-tools { display: flex; flex-wrap: wrap; gap: 5px; margin-top: 6px; }
              .tool-chip { display: inline-flex; align-items: center; gap: 4px; padding: 2px 6px; border: 1px solid var(--border); border-radius: 999px; color: var(--muted); }
              .tool-chip button { padding: 0; border: 0; color: inherit; background: none; cursor: pointer; }
              .technical-details { margin-top: 12px; border-top: 1px solid var(--border); color: var(--muted); }
              .technical-details > summary { padding: 10px 0; color: var(--vscode-foreground); font-weight: 600; cursor: pointer; }
              .technical-details:focus-within > summary { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
              .details-content { padding-bottom: 2px; }
              .draft-controls, .duplicate-check { display: grid; grid-template-columns: minmax(240px, 1fr) auto; align-items: end; gap: 10px; margin-top: 10px; padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--vscode-editor-background); }
              .duplicate-check { grid-template-columns: minmax(240px, 1fr) minmax(150px, 240px) auto; }
              .duplicate-check label { display: grid; gap: 4px; }
              .duplicate-result { grid-column: 1 / -1; }
              .draft-comparison { margin-top: 10px; padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--vscode-editor-background); }
              .draft-heading { display: flex; justify-content: space-between; align-items: baseline; gap: 10px; }
              .diff-grid { display: grid; grid-template-columns: 1fr 1fr; gap: 10px; }
              .diff-grid h2 { margin: 8px 0 4px; color: var(--muted); font-size: 12px; }
              .diff-grid pre, .issue-candidates { max-height: 300px; overflow: auto; margin: 0 0 8px; padding: 9px; white-space: pre-wrap; overflow-wrap: anywhere; color: var(--vscode-foreground); background: var(--vscode-textCodeBlock-background); }
              .issue-candidates { display: grid; gap: 6px; }
              .issue-candidate { display: grid; grid-template-columns: auto minmax(0, 1fr) auto; align-items: center; gap: 8px; padding: 7px; border: 1px solid var(--border); border-radius: 3px; }
              .issue-candidate small { display: block; color: var(--muted); }
              .text-action { padding: 0; border: 0; background: none; color: var(--vscode-textLink-foreground); cursor: pointer; }
              .notice.error { border-left-color: var(--vscode-errorForeground); }
              .request-action-area { display: flex; align-items: center; justify-content: space-between; gap: 8px; margin-top: 2px; }
              .action-group, .overflow-actions { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
              .action-group { min-width: 0; }
              .action-overflow { position: relative; }
              .action-overflow > summary { min-height: 30px; padding: 6px 10px; border: 1px solid var(--border); border-radius: 4px; cursor: pointer; list-style: none; }
              .overflow-actions { position: absolute; right: 0; z-index: 3; min-width: 180px; margin-top: 4px; padding: 8px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); box-shadow: 0 5px 14px rgba(0,0,0,.25); }
              .overflow-actions .action { width: 100%; justify-content: flex-start; }
              .action { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
              .action.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
              .action.danger { background: transparent; color: var(--vscode-errorForeground); border: 1px solid var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground)); }
              .action:disabled, button:disabled { cursor: not-allowed; opacity: .6; }
              .repair-state { display: grid; gap: 12px; max-width: 520px; padding: 22px; border: 1px solid var(--border); border-radius: 5px; background: var(--raised); }
              .repair-state h1 { margin: 0; }
              .repair-actions { display: flex; gap: 8px; }
              .codicon { width: 14px; height: 14px; flex: 0 0 auto; }
              input, textarea { width: 100%; min-height: 30px; padding: 7px 8px; border: 1px solid var(--vscode-input-border); border-radius: 3px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); font: inherit; }
              input:focus-visible, textarea:focus-visible, button:focus-visible, summary:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
              textarea { min-height: 72px; resize: vertical; }
              @media (max-width: 760px) { .page { padding: 17px 14px; } .preview, .edit-form, .draft-controls, .duplicate-check, .diff-grid { grid-template-columns: 1fr; } .tool-options { grid-template-columns: 1fr; } .request-summary { align-items: flex-start; } .request-summary > strong { white-space: normal; } .overflow-actions { min-width: min(220px, 80vw); } }
              @media (max-width: 440px) { .page { padding: 14px 10px; } .request-action-area { align-items: stretch; flex-direction: column; } .request-action-area > * { width: 100%; } .request-action-area .primary, .action-overflow > summary { width: 100%; justify-content: center; } .overflow-actions { position: static; width: 100%; } }
            </style>
          </head>
          <body>
            <header class="topbar">Aro Management</header>
            <main class="page">
              ${requestStore.validation === "malformed"
                ? `<section class="repair-state" tabindex="-1">
                    <h1>Requests need repair</h1>
                    <p>The saved Requests data is not in a supported format; repair will preserve it separately before creating an empty request list.</p>
                    <div class="repair-actions">
                      <button class="action primary" id="repair-requests">Repair requests</button>
                      <button class="action" id="cancel-repair">Cancel</button>
                    </div>
                  </section>`
                : `<h1>Requests</h1>
                  ${repairedNotice ? '<p class="notice">Repaired. Retry the request.</p>' : ""}
                  ${requestStore.readOnly
                    ? `<p class="notice">${escapeHtml(requestStore.reason)} ${escapeHtml(requestStore.action)}</p>`
                    : ""}
                  ${rows || '<p class="notice">No agent requests saved locally.</p>'}`}
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              const dirtyForms = new Set();
              function showActionError(button, message) {
                const host = button?.closest(".request") ?? button?.closest(".page");
                if (!host) {
                  document.body?.append(message);
                  return;
                }
                let notice = host.querySelector(".action-notice");
                if (!notice) {
                  notice = document.createElement("p");
                  notice.className = "notice error action-notice";
                  notice.setAttribute("role", "alert");
                  host.append(notice);
                }
                notice.textContent = message;
              }
              document.querySelectorAll("[data-request-details-summary]").forEach((summary) => {
                const details = summary.parentElement;
                summary.setAttribute("aria-expanded", String(details?.open ?? false));
                summary.addEventListener("click", (event) => {
                  event.preventDefault();
                  if (!details) return;
                  details.open = !details.open;
                  summary.setAttribute("aria-expanded", String(details.open));
                });
                details?.addEventListener("toggle", () => {
                  summary.setAttribute("aria-expanded", String(details.open));
                });
              });
              const focusedRequest = document.querySelector(".repair-state, .request.focus");
              if (focusedRequest) {
                focusedRequest.scrollIntoView({ block: "center" });
                focusedRequest.focus({ preventScroll: true });
              }
              document.getElementById("repair-requests")?.addEventListener("click", () => {
                vscode.postMessage({ type: "repairMissingAgentRequests" });
              });
              document.getElementById("cancel-repair")?.addEventListener("click", () => {
                vscode.postMessage({ type: "cancelMissingAgentRepair" });
              });
              function selectedFor(id) {
                return [...document.querySelectorAll('[data-tool-checkbox="' + id + '"]:checked')]
                  .map((item) => item.value)
                  .filter(Boolean);
              }
              function syncTools(id) {
                const selected = [...new Set(selectedFor(id))].sort();
                const hidden = document.querySelector('[data-edit-tools="' + id + '"]');
                if (hidden) hidden.value = selected.join(", ");
                const picker = document.querySelector('[data-tool-checkbox="' + id + '"]')?.closest(".tool-picker");
                const summary = picker?.querySelector("summary");
                if (summary) summary.textContent = selected.length ? selected.length + " selected" : "Choose tools";
                const chips = document.querySelector('[data-selected-tools="' + id + '"]');
                if (chips) {
                  chips.innerHTML = "";
                  selected.forEach((tool) => {
                    const chip = document.createElement("span");
                    chip.className = "tool-chip";
                    const label = document.createElement("span");
                    label.textContent = tool;
                    const remove = document.createElement("button");
                    remove.type = "button";
                    remove.textContent = "Remove";
                    remove.setAttribute("aria-label", "Remove " + tool);
                    remove.addEventListener("click", () => {
                      const checkbox = [...document.querySelectorAll('[data-tool-checkbox="' + id + '"]')]
                        .find((item) => item.value === tool);
                      if (checkbox) checkbox.checked = false;
                      dirtyForms.add(id);
                      syncTools(id);
                    });
                    chip.append(label, remove);
                    chips.append(chip);
                  });
                }
              }
              document.querySelectorAll("[data-tool-checkbox]").forEach((checkbox) => {
                checkbox.addEventListener("change", () => {
                  const id = checkbox.dataset.toolCheckbox;
                  dirtyForms.add(id);
                  syncTools(id);
                });
              });
              document.querySelectorAll("[data-tool-search]").forEach((search) => {
                search.addEventListener("input", () => {
                  const query = search.value.trim().toLowerCase();
                  search.closest(".tool-options").querySelectorAll(".tool-option").forEach((option) => {
                    option.hidden = query && !option.textContent.toLowerCase().includes(query);
                  });
                });
              });
              document.querySelectorAll("[data-add-custom-tool]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.addCustomTool;
                  const input = document.querySelector('[data-tool-search="' + id + '"]');
                  const value = input?.value.trim();
                  if (!value) return;
                  const options = input.closest(".edit-form").querySelector(".tool-options");
                  let checkbox = [...options.querySelectorAll("[data-tool-checkbox]")]
                    .find((item) => item.value.toLowerCase() === value.toLowerCase());
                  if (!checkbox) {
                    const label = document.createElement("label");
                    label.className = "tool-option";
                    checkbox = document.createElement("input");
                    checkbox.type = "checkbox";
                    checkbox.dataset.toolCheckbox = id;
                    checkbox.value = value;
                    const code = document.createElement("code");
                    code.textContent = value;
                    label.append(checkbox, code);
                    options.append(label);
                    checkbox.addEventListener("change", () => {
                      dirtyForms.add(id);
                      syncTools(id);
                    });
                  }
                  checkbox.checked = true;
                  input.value = "";
                  dirtyForms.add(id);
                  syncTools(id);
                });
              });
              document.querySelectorAll(".edit-form input, .edit-form textarea").forEach((field) => {
                field.addEventListener("input", () => {
                  const host = field.closest(".request");
                  const id = host?.dataset.requestId;
                  if (id) dirtyForms.add(id);
                });
              });
              document.querySelectorAll("[data-selected-tools]").forEach((element) =>
                syncTools(element.dataset.selectedTools));
              document.querySelectorAll("[data-generate-draft]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.generateDraft;
                  if (!id) {
                    showActionError(button, "This request is missing its identifier. Refresh Requests and try again.");
                    return;
                  }
                  if (dirtyForms.has(id)) {
                    showActionError(button, "Save the form edits before generating. Only saved request fields are sent to the model.");
                    return;
                  }
                  button.disabled = true;
                  button.textContent = "Generating…";
                  vscode.postMessage({ type: "generateMissingAgentIssueDraft", id });
                });
              });
              document.querySelectorAll("[data-save-generated]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.saveGenerated;
                  if (!id) {
                    showActionError(button, "This preview is missing its request identifier. Refresh Requests and generate it again.");
                    return;
                  }
                  vscode.postMessage({ type: "saveGeneratedMissingAgentIssueDraft", id });
                });
              });
              document.querySelectorAll("[data-search-duplicates]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.searchDuplicates;
                  if (!id) {
                    showActionError(button, "This request is missing its identifier. Refresh Requests and try again.");
                    return;
                  }
                  button.disabled = true;
                  button.textContent = "Checking GitHub…";
                  vscode.postMessage({ type: "searchMissingAgentDuplicates", id });
                });
              });
              document.querySelectorAll("[data-link-selected]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.linkSelected;
                  if (dirtyForms.has(id)) {
                    showActionError(button, "Save the form edits before selecting a candidate. Refresh the marker search for the saved request.");
                    return;
                  }
                  const selected = document.querySelector('[data-request-id="' + id + '"] input[data-candidate-url]:checked');
                  if (!selected) {
                    showActionError(button, "Select one candidate first.");
                    return;
                  }
                  vscode.postMessage({
                    type: "selectMissingAgentIssueCandidate",
                    id,
                    url: selected.dataset.candidateUrl,
                    number: Number(selected.dataset.candidateNumber)
                  });
                });
              });
              document.querySelectorAll("[data-url-copy]").forEach((link) => {
                link.addEventListener("click", (event) => {
                  event.preventDefault();
                  vscode.postMessage({ type: "copyMissingAgentCandidateUrl", id: link.closest(".request").dataset.requestId, url: link.dataset.urlCopy });
                });
              });
              document.querySelectorAll("[data-copy-linked]").forEach((button) => {
                button.addEventListener("click", () => {
                  vscode.postMessage({ type: "copyMissingAgentSelectedUrl", id: button.dataset.copyLinked });
                });
              });
              document.querySelectorAll("[data-action]").forEach((button) => {
                button.addEventListener("click", (event) => {
                  event.preventDefault();
                  const id = button.dataset.id;
                  const action = button.dataset.action;
                  const wouldDiscard = action !== "edit" && dirtyForms.has(id);
                  if (action === "edit") {
                    const requestedTask = document.querySelector('[data-edit-task="' + id + '"]')?.value;
                    const reason = document.querySelector('[data-edit-reason="' + id + '"]')?.value;
                    const suggestedRole = document.querySelector('[data-edit-role="' + id + '"]')?.value;
                    const evidence = document.querySelector('[data-edit-evidence="' + id + '"]')?.value;
                    const requiredTools = document.querySelector('[data-edit-tools="' + id + '"]')?.value;
                    const scopeExclusions = document.querySelector('[data-edit-scope-exclusions="' + id + '"]')?.value;
                    const acceptanceCriteria = document.querySelector('[data-edit-acceptance-criteria="' + id + '"]')?.value;
                    if ([requestedTask, reason, suggestedRole, evidence, requiredTools,
                      scopeExclusions, acceptanceCriteria]
                      .some((value) => typeof value !== "string")) {
                      showActionError(button, "The editable request fields could not be read. Refresh Requests and try Save changes again.");
                      return;
                    }
                    if ([suggestedRole, requestedTask, requiredTools,
                      scopeExclusions, acceptanceCriteria]
                      .some((value) => !value.trim())
                      || !requiredTools.split(",").some((tool) => tool.trim())) {
                      showActionError(button, "Complete all five essential fields before saving changes.");
                      return;
                    }
                    vscode.postMessage({
                      type: "editMissingAgentRequest",
                      id,
                      requestedTask,
                      reason,
                      suggestedRole,
                      evidence,
                      requiredTools,
                      scopeExclusions,
                      acceptanceCriteria
                    });
                    return;
                  }
                  vscode.postMessage({
                    type: action === "create-local-agent"
                      ? "createLocalAgentFromMissingAgentRequest"
                      : action === "open-existing"
                      ? "openExistingMissingAgentIssue"
                      : action === "open-draft"
                        ? "openMissingAgentIssueDraft"
                      : action === "check-github"
                        ? "checkMissingAgentGitHub"
                      : action === "paste-link"
                        ? "pasteMissingAgentIssueLink"
                      : action === "refresh"
                        ? "refreshMissingAgentIssue"
                        : action === "no-action"
                          ? "dismissMissingAgentRequest"
                          : action === "restore"
                            ? "restoreMissingAgentRequest"
                            : action === "review"
                              ? "reviewMissingAgentRequest"
                              : action === "defer"
                                ? "deferMissingAgentRequest"
                                : action === "suppress"
                                  ? "suppressMissingAgentRequest"
                                  : action === "delete"
                                    ? "deleteMissingAgentRequest"
                                    : "fileMissingAgentRequest",
                    id,
                    url: button.dataset.url,
                    discardUnsavedEdits: wouldDiscard
                  });
                });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "cancelMissingAgentRepair") {
        panel.dispose?.();
        return;
      }
      if (message?.type === "repairMissingAgentRequests") {
        const expectedSnapshot = recoverySnapshot;
        if (expectedSnapshot === undefined
          || typeof vscode.window?.showWarningMessage !== "function") {
          return;
        }
        let confirmation;
        try {
          confirmation = await vscode.window.showWarningMessage(
            "Repair Requests? The original raw state will be preserved under quarantine backup key(s), then the live request list will be replaced with an empty supported version.",
            { modal: true },
            "Repair",
            "Cancel",
          );
        } catch {
          return;
        }
        if (confirmation !== "Repair") return;
        let mutation;
        try {
          mutation = await mutateMissingAgentRecords(null, {
            repairSnapshot: expectedSnapshot,
          });
        } catch {
          render();
          void vscode.window.showWarningMessage(
            "Requests could not be repaired. The live request store was left in place; refresh and review it before retrying.",
          );
          return;
        }
        if (!mutation.applied) {
          render();
          void vscode.window.showWarningMessage(
            mutation.stale
              ? "Requests changed while repair was pending. The live request store was not reset; review the refreshed panel before retrying."
              : "Requests could not be repaired. The live request store was left in place; refresh and review it before retrying.",
          );
          return;
        }
        repairedNotice = true;
        render();
        void vscode.window.showInformationMessage("Repaired. Retry the request.");
        return;
      }
      const requestMessageTypes = new Set([
        "generateMissingAgentIssueDraft",
        "saveGeneratedMissingAgentIssueDraft",
        "searchMissingAgentDuplicates",
        "selectMissingAgentIssueCandidate",
        "copyMissingAgentCandidateUrl",
        "copyMissingAgentSelectedUrl",
        "reviewMissingAgentRequest",
        "editMissingAgentRequest",
        "deferMissingAgentRequest",
        "suppressMissingAgentRequest",
        "restoreMissingAgentRequest",
        "dismissMissingAgentRequest",
        "deleteMissingAgentRequest",
        "openExistingMissingAgentIssue",
        "createLocalAgentFromMissingAgentRequest",
        "fileMissingAgentRequest",
        "openMissingAgentIssueDraft",
        "checkMissingAgentGitHub",
        "pasteMissingAgentIssueLink",
        "refreshMissingAgentIssue",
      ]);
      if (!requestMessageTypes.has(message?.type)) return;
      if (typeof message.id !== "string" || !message.id) {
        void vscode.window.showWarningMessage(
          "The request action could not start because its request identifier is missing. Refresh Requests and try again.",
        );
        return;
      }
      const current = getRecords();
      const found = current.find((record) => record.id === message.id);
      if (!found) {
        void vscode.window.showWarningMessage(
          "That request is no longer available. Refresh Requests and retry the action on the current item.",
        );
        return;
      }
      const now = new Date().toISOString();
      if (getRequestStore().readOnly) {
        void vscode.window.showWarningMessage(
          "This Requests data version is read-only. Close the panel, update Aro Management, and reopen Requests before retrying.",
        );
        return;
      }
      const actionNamesByMessage = {
        reviewMissingAgentRequest: "review",
        editMissingAgentRequest: "edit",
        deferMissingAgentRequest: "defer",
        suppressMissingAgentRequest: "suppress",
        restoreMissingAgentRequest: "restore",
        dismissMissingAgentRequest: "no-action",
        deleteMissingAgentRequest: "delete",
        openExistingMissingAgentIssue: "open-existing",
        createLocalAgentFromMissingAgentRequest: "create-local-agent",
        fileMissingAgentRequest: "file",
        openMissingAgentIssueDraft: "open-draft",
        checkMissingAgentGitHub: "check-github",
        pasteMissingAgentIssueLink: "paste-link",
        refreshMissingAgentIssue: "refresh",
      };
      const requestedAction = actionNamesByMessage[message.type];
      const actionConfig = getMissingAgentRequestActions(
        found.status,
        found.existingIssue,
      );
      if (requestedAction
        && requestedAction !== "edit"
        && requestedAction !== actionConfig.primary
        && !actionConfig.secondary.includes(requestedAction)) {
        void vscode.window.showWarningMessage(
          "That action is no longer available for the current request state. Refresh Requests and choose an action shown for the updated status.",
        );
        return;
      }
      if (message.discardUnsavedEdits) {
        if (typeof vscode.window?.showWarningMessage !== "function") {
          void vscode.window.showErrorMessage?.(
            "Unsaved request edits could not be confirmed. Save the edits first or reload Requests.",
          );
          return;
        }
        const confirmation = await vscode.window.showWarningMessage(
          "Discard the unsaved request edits and continue with this action?",
          { modal: true },
          "Discard and continue",
          "Cancel",
        );
        if (confirmation !== "Discard and continue") {
          render();
          return;
        }
      }

      if (message.type === "generateMissingAgentIssueDraft") {
        if (typeof vscode.window?.showWarningMessage !== "function") {
          void vscode.window.showErrorMessage?.(
            "Draft generation could not be confirmed in this environment. No request data was sent.",
          );
          render();
          return;
        }
        const confirmation = await vscode.window.showWarningMessage(
          "Send only the saved Requested task, Suggested role, Required tools, Reason, and Evidence to the selected VS Code Chat model? The model will only return a local preview and cannot create or submit an issue.",
          { modal: true },
          "Generate draft",
          "Cancel",
        );
        if (confirmation !== "Generate draft") {
          render();
          return;
        }
        const fingerprint = createMissingAgentIssueDraftFingerprint(found);
        const generated = await generateIssueDraftWithModel(found);
        const latest = getRecords().find((record) => record.id === found.id);
        if (!latest || createMissingAgentIssueDraftFingerprint(latest) !== fingerprint) {
          generatedDrafts.delete(found.id);
          void vscode.window.showWarningMessage(
            "The draft preview is stale because the saved request changed. Generate a new preview.",
          );
          return;
        }
        generatedDrafts.set(found.id, { ...generated, fingerprint });
        render();
        void vscode.window.showInformationMessage(
          generated.source === "ai"
            ? "Generated a schema-validated local preview. No issue was created."
            : "AI generation failed; prepared the deterministic local fallback. No issue was created.",
        );
        return;
      }
      if (message.type === "saveGeneratedMissingAgentIssueDraft") {
        const generated = generatedDrafts.get(message.id);
        const mutation = await mutateMissingAgentRecords(async (latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord) return null;
          const validated = generated?.fingerprint
            === createMissingAgentIssueDraftFingerprint(latestRecord)
            ? validateMissingAgentIssueDraft(generated?.draft, latestRecord)
            : null;
          if (!validated) return null;
          return latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              issueDraft: validated,
              status: "reviewed",
              reviewedAt: record.reviewedAt ?? now,
              updatedAt: now,
            })
            : record);
        }, { warnReadOnly: true });
        if (!mutation.applied) {
          void vscode.window.showWarningMessage("The generated preview is no longer valid for these saved fields.");
          return;
        }
        generatedDrafts.delete(message.id);
        void vscode.window.showInformationMessage("Saved the reviewed preview locally. No issue was created.");
        return;
      }
      if (message.type === "searchMissingAgentDuplicates"
        || message.type === "checkMissingAgentGitHub") {
        if (typeof vscode.window?.showWarningMessage !== "function") {
          void vscode.window.showErrorMessage?.(
            "The read-only GitHub check could not be confirmed in this environment. No request was made.",
          );
          render();
          return;
        }
        const confirmation = await vscode.window.showWarningMessage(
          "Check GitHub for this request's exact marker? Nothing will be linked, created, or changed automatically.",
          { modal: true },
          "Check GitHub",
          "Cancel",
        );
        if (confirmation !== "Check GitHub") {
          render();
          return;
        }
        const fingerprint = createMissingAgentDuplicateSearchFingerprint(found);
        const result = await searchGitHubIssueCandidates(found);
        const latest = getRecords().find((record) => record.id === found.id);
        if (!latest
          || fingerprint !== createMissingAgentDuplicateSearchFingerprint(
            latest,
          )) {
          duplicateSearches.delete(found.id);
          void vscode.window.showWarningMessage(
            "The search results are stale because the saved request changed. Search again.",
          );
          return;
        }
        const normalizedResult = normalizeMissingAgentDuplicateSearchState(
          { ...result, fingerprint },
          found,
        );
        if (!normalizedResult) {
          duplicateSearches.delete(found.id);
          render();
          return;
        }
        duplicateSearches.set(found.id, normalizedResult);
        render();
        return;
      }
      if (message.type === "pasteMissingAgentIssueLink") {
        const rawUrl = await vscode.window.showInputBox({
          title: "Paste the GitHub issue link",
          prompt: `Use the canonical ${NO_RIGHT_FIT_TARGET_REPOSITORY} issue URL.`,
          placeHolder: `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/123`,
          ignoreFocusOut: true,
        });
        if (rawUrl === undefined) return;
        const canonical = normalizeCanonicalGitHubIssueUrl(rawUrl);
        if (!canonical) {
          void vscode.window.showWarningMessage(
            "Paste the exact canonical issue URL with no query, fragment, or trailing slash.",
          );
          return;
        }
        const result = await getGitHubIssue(canonical.number);
        if (!result.ok) {
          void vscode.window.showWarningMessage(result.error);
          return;
        }
        const applied = await persistRefreshedIssue(found, result.data, "pasted_link");
        if (!applied) {
          void vscode.window.showWarningMessage(
            "The issue link could not be saved. Nothing was changed; try again.",
          );
          return;
        }
        duplicateSearches.delete(found.id);
        void vscode.window.showInformationMessage(
          "Linked the pasted GitHub issue. GitHub was not changed.",
        );
        return;
      }
      if (message.type === "refreshMissingAgentIssue") {
        if (!found.existingIssue) return;
        const result = await getGitHubIssue(found.existingIssue.number);
        if (!result.ok) {
          await persistIssueSyncFailure(found, result.result, result.error);
          render();
          void vscode.window.showWarningMessage(result.error);
          return;
        }
        const applied = await persistRefreshedIssue(found, result.data, found.existingIssue.linkMethod);
        if (!applied) {
          await persistIssueSyncFailure(
            found,
            "error",
            "GitHub returned issue data that did not match the saved link.",
          );
          render();
          void vscode.window.showWarningMessage(
            "The saved issue link did not match the GitHub response. The prior link is unchanged.",
          );
          return;
        }
        render();
        void vscode.window.showInformationMessage("GitHub issue details checked.");
        return;
      }
      if (message.type === "selectMissingAgentIssueCandidate") {
        if (typeof message.url !== "string"
          || !Number.isInteger(message.number)) {
          duplicateSearches.delete(message.id);
          render();
          void vscode.window.showWarningMessage(
            "The selected GitHub candidate is incomplete. Check GitHub again and select a current candidate.",
          );
          return;
        }
        const mutation = await mutateMissingAgentRecords(async (latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord) return null;
          const state = normalizeMissingAgentDuplicateSearchState(
            duplicateSearches.get(message.id),
            latestRecord,
          );
          const candidate = state?.candidates.find((entry) =>
            entry.url === message.url && entry.number === Number(message.number));
          if (!candidate) return null;
          return latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              existingIssue: candidate,
              status: "duplicate",
              updatedAt: now,
            })
            : record);
        }, { warnReadOnly: true });
        if (!mutation.applied) {
          duplicateSearches.delete(message.id);
          render();
          void vscode.window.showWarningMessage(
            "The selected candidate is stale or no longer matches the saved request marker. Check GitHub again.",
          );
          return;
        }
        duplicateSearches.delete(message.id);
        void vscode.window.showInformationMessage("Linked the selected marker match locally. GitHub was not changed.");
        return;
      }
      if (message.type === "copyMissingAgentCandidateUrl") {
        const state = normalizeMissingAgentDuplicateSearchState(
          duplicateSearches.get(found.id),
          found,
        );
        const candidate = state?.candidates?.find((entry) => entry.url === message.url);
        if (!candidate) {
          void vscode.window.showWarningMessage(
            "That candidate is no longer available. Check GitHub again before copying its URL.",
          );
          return;
        }
        await vscode.env.clipboard.writeText(candidate.url);
        return;
      }
      if (message.type === "copyMissingAgentSelectedUrl") {
        if (!found.existingIssue) {
          void vscode.window.showWarningMessage(
            "This request does not have a locally linked issue. Refresh Requests and try again.",
          );
          return;
        }
        await vscode.env.clipboard.writeText(found.existingIssue.url);
        void vscode.window.showInformationMessage("Copied the locally selected issue URL. GitHub was not changed.");
        return;
      }
      if (message.type === "reviewMissingAgentRequest") {
        await mutateMissingAgentRecords((latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord) return null;
          const actionConfig = getMissingAgentRequestActions(
            latestRecord.status,
            latestRecord.existingIssue,
          );
          if (actionConfig?.primary !== "review"
            && !actionConfig?.secondary.includes("review")) return null;
          return latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              status: "reviewed",
              reviewedAt: now,
              updatedAt: now,
            })
            : record);
        }, { warnReadOnly: true });
        return;
      }
      if (message.type === "editMissingAgentRequest") {
        if (["requestedTask", "suggestedRole", "requiredTools",
          "scopeExclusions", "acceptanceCriteria"]
          .some((field) => typeof message[field] !== "string")) {
          void vscode.window.showWarningMessage(
            "The request changes were incomplete, so nothing was saved. Refresh Requests and submit all editable fields again.",
          );
          return;
        }
        if (["reason", "evidence"].some((field) =>
          message[field] !== undefined && typeof message[field] !== "string")) {
          void vscode.window.showWarningMessage(
            "The optional request notes were invalid, so nothing was saved.",
          );
          return;
        }
        if ([message.suggestedRole, message.requestedTask, message.scopeExclusions,
          message.acceptanceCriteria]
          .some((field) => !field.trim())
          || !message.requiredTools.split(",").some((tool) => tool.trim())) {
          void vscode.window.showWarningMessage(
            "Complete all five essential fields. Nothing was saved.",
          );
          return;
        }
        generatedDrafts.delete(message.id);
        duplicateSearches.delete(message.id);
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              requestedTask: typeof message.requestedTask === "string" ? message.requestedTask : record.requestedTask,
              reason: typeof message.reason === "string" ? message.reason : record.reason,
              suggestedRole: typeof message.suggestedRole === "string" ? message.suggestedRole : record.suggestedRole,
              evidence: typeof message.evidence === "string" ? message.evidence : record.evidence,
              scopeExclusions: typeof message.scopeExclusions === "string"
                ? message.scopeExclusions
                : record.scopeExclusions,
              acceptanceCriteria: typeof message.acceptanceCriteria === "string"
                ? message.acceptanceCriteria
                : record.acceptanceCriteria,
              requiredTools: typeof message.requiredTools === "string"
                ? message.requiredTools.split(",").map((tool) => tool.trim()).filter(Boolean)
                : record.requiredTools,
              dedupKey: "",
              status: "edited",
              reviewedAt: null,
              updatedAt: now,
            })
            : record) : null, { warnReadOnly: true });
        return;
      }
      if (message.type === "deferMissingAgentRequest") {
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "deferred", deferredAt: now, updatedAt: now })
          : record) : null, { warnReadOnly: true });
        return;
      }
      if (message.type === "suppressMissingAgentRequest") {
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "suppressed", suppressedAt: now, updatedAt: now })
          : record) : null, { warnReadOnly: true });
        return;
      }
      if (message.type === "restoreMissingAgentRequest") {
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "review", updatedAt: now })
          : record) : null, { warnReadOnly: true });
        return;
      }
      if (message.type === "dismissMissingAgentRequest") {
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "dismissed", updatedAt: now })
          : record) : null, { warnReadOnly: true });
        return;
      }
      if (message.type === "deleteMissingAgentRequest") {
        if (typeof vscode.window?.showWarningMessage !== "function") return;
        let confirmation;
        try {
          confirmation = await vscode.window.showWarningMessage(
            "Delete this local missing-agent request? This does not delete or change any GitHub issue.",
            { modal: true },
            "Delete",
          );
        } catch {
          return;
        }
        if (confirmation !== "Delete") return;
        await mutateMissingAgentRecords((latest) => latest.some(
          (record) => record.id === message.id,
        ) ? latest.filter((record) => record.id !== message.id) : null, {
          warnReadOnly: true,
        });
        void vscode.window.showInformationMessage("Deleted the local missing-agent request. GitHub issues were not changed.");
        return;
      }
      if (message.type === "openExistingMissingAgentIssue") {
        if (!found.existingIssue) return;
        await vscode.env.clipboard.writeText(found.existingIssue.url);
        await mutateMissingAgentRecords((latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord?.existingIssue) return null;
          return latest.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "duplicate", updatedAt: now })
          : record);
        }, { warnReadOnly: true });
        void vscode.window.showInformationMessage(
          "Copied the locally selected issue URL. No GitHub refresh or mutation was performed.",
        );
        return;
      }
      if (message.type === "createLocalAgentFromMissingAgentRequest") {
        await vscode.commands.executeCommand("workbench.action.chat.open", {
          mode: "agent",
          query: buildCreateAgentPrompt(found),
          isPartialQuery: false,
        });
        void vscode.window.showInformationMessage(
          "Started local agent creation from this request. No GitHub action was performed.",
        );
        return;
      }
      if (message.type === "fileMissingAgentRequest") {
        const draftUrl = buildGitHubDraftUrl(found);
        if (!draftUrl) {
          void vscode.window.showWarningMessage("The saved request marker is invalid.");
          return;
        }
        if (found.existingIssue) {
          await vscode.env.clipboard.writeText(found.existingIssue.url);
          await mutateMissingAgentRecords((latest) => {
            const latestRecord = latest.find((record) => record.id === message.id);
            if (!latestRecord?.existingIssue) return null;
            return latest.map((record) => record.id === message.id
              ? normalizeMissingAgentRequest({
                ...record,
                status: "duplicate",
                updatedAt: now,
              })
              : record);
          }, { warnReadOnly: true });
          void vscode.window.showInformationMessage(
            "Copied the locally selected issue match. No verification, refresh, or mutation was performed.",
          );
          return;
        }
        await mutateMissingAgentRecords((latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord || latestRecord.existingIssue) return null;
          return latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              status: "routed",
              reviewedAt: record.reviewedAt ?? now,
              routedAt: now,
              updatedAt: now,
            })
            : record);
        }, { warnReadOnly: true });
        await vscode.env.openExternal(vscode.Uri.parse(draftUrl));
        void vscode.window.showInformationMessage(
          "Opened a browser draft. Review and submit it on GitHub; this extension did not create an issue.",
        );
        return;
      }
      if (message.type === "openMissingAgentIssueDraft") {
        if (["suppressed", "deferred", "dismissed"].includes(found.status)) return;
        const draftUrl = buildGitHubDraftUrl(found);
        if (!draftUrl) return;
        await vscode.env.openExternal(vscode.Uri.parse(draftUrl));
        await mutateMissingAgentRecords((latest) => {
          const latestRecord = latest.find((record) => record.id === message.id);
          if (!latestRecord || ["suppressed", "deferred", "dismissed"].includes(latestRecord.status)) {
            return null;
          }
          return latest.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              status: "routed",
              reviewedAt: record.reviewedAt ?? now,
              routedAt: record.routedAt ?? now,
              updatedAt: now,
            })
            : record);
        }, { warnReadOnly: true });
        void vscode.window.showInformationMessage(
          "Opened the saved issue draft in the browser. GitHub has not been changed by the extension.",
        );
        return;
      }
    });

    missingAgentRequestsState = {
      panel,
      focusRecordId: focusId,
      refresh(nextFocusId) {
        if (typeof nextFocusId === "string") focusId = nextFocusId;
        render();
      },
    };
    panel.onDidDispose(() => {
      if (missingAgentRequestsState?.panel === panel) missingAgentRequestsState = null;
    });
    render();
  }

  function modelScoreSummary(candidate) {
    const score = typeof candidate.qualityScore === "number"
      ? `Score ${candidate.qualityScore}/100 · ${candidate.confidence} confidence`
      : "Score unavailable";
    const rank = candidate.rank ? `#${candidate.rank} of ${candidate.rankOf}` : "Unranked";
    return `${rank}${candidate.manualOverride ? " · pinned" : ""} · ${score}`;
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
    let modelInventory = [];
    let modelInventoryStatus = "loading";
    let modelInventoryError = null;

    function render() {
      const history = verifiedRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const feedback = normalizeUserFeedbackHistory(
        context.workspaceState.get(USER_FEEDBACK_KEY, []),
      );
      const missingAgentRequests = normalizeMissingAgentRequestStore(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, undefined),
      ).records;
      const missingAgentSummary = summarizeMissingAgentRequests(missingAgentRequests);
      const missingAgentRows = [...missingAgentRequests].reverse().slice(0, 20).map((record) => `
          <tr>
            <td><strong>${escapeHtml(record.suggestedRole)}</strong><br><span class="muted">${escapeHtml(record.requestedTask)}</span></td>
            <td><code>${escapeHtml(record.dedupKey)}</code></td>
            <td>${escapeHtml(record.status)}</td>
            <td>${escapeHtml(record.targetRepository)}</td>
          </tr>`).join("");
      const modelGroups = new Map();
      for (const record of history) {
        const modelId = record.requestedModelVerifiedId
          || record.requestedModelId
          || "Unknown";
        const key = `${modelId}|${record.domain}`;
        if (!modelGroups.has(key)) {
          modelGroups.set(key, {
            modelId,
            domain: record.domain,
            approved: 0,
            rejected: 0,
            revision: 0,
            needsInput: 0,
            total: 0,
            inputCost: resolveModelCostProfile({ id: modelId }).input,
          });
        }
        const row = modelGroups.get(key);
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
            <td>${row.rejected}</td>
            <td>${row.revision}</td>
            <td>${row.needsInput}</td>
            <td>${row.inputCost === null ? "Unknown" : `$${row.inputCost.toFixed(row.inputCost < 1 ? 2 : 2)} / 1M input`}</td>
          </tr>`)
        .join("");
      const feedbackRows = [...feedback].reverse().map((record) => {
        const category = {
          model_answer: "Model answer",
          agent_prompt: "Agent / prompt",
          tool: "Tool",
          process: "Process",
          not_sure: "Not sure",
        }[record.category];
        const attribution = (value, state) =>
          `${value} (${state === "confirmed" ? "user-confirmed" : state})`;
        return `
          <tr class="${record.ignoredAt ? "ignored" : ""}">
            <td>${escapeHtml(record.timestamp)}</td>
            <td>${escapeHtml(category)}</td>
            <td>${escapeHtml(attribution(record.modelId, record.modelAttribution))}</td>
            <td>${escapeHtml(attribution(record.domain, record.domainAttribution))}</td>
            <td>${escapeHtml(attribution(record.difficulty, record.difficultyAttribution))}</td>
            <td>${record.ignoredAt ? "Ignored / misattributed" : "For review"}</td>
            <td>
              ${record.ignoredAt
            ? `<button class="action" data-action="restore" data-id="${escapeHtml(record.id)}">Restore</button>`
            : `<button class="action" data-action="ignore" data-id="${escapeHtml(record.id)}">Mark ignored</button>`}
              <button class="action" data-action="delete" data-id="${escapeHtml(record.id)}">Clear</button>
            </td>
          </tr>`;
      }).join("");
      const eligibleTaskModels = new Map();
      let disabledPolicyModels = [];
      let eligibilityError = null;
      if (["loaded", "pending", "error"].includes(modelInventoryStatus)) {
        try {
          const policy = getModelPolicy();
          disabledPolicyModels = effectiveDisabledModels(policy);
          const capabilities = getModelCapabilities();
          const assignments = new Map();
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
            const candidate = assignment.candidates.find((item) =>
              item.id === row.modelId,
            );
            if (assignment.eligible && candidate) {
              eligibleTaskModels.set(`${taskKey}\u0000${row.modelId}`, {
                source: modelInventoryStatus === "loaded" ? "live" : "fallback",
                inventoryStatus: modelInventoryStatus,
                candidate,
              });
            }
          }
        } catch (error) {
          eligibilityError = error?.message ?? String(error);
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
          const rankBasis = modelInventoryStatus === "loading"
            ? "Checking eligibility…"
            : modelInventoryStatus === "pending"
              ? eligibleState
                ? "Fallback routable · live inventory pending"
                : presentation.route.label
              : modelInventoryStatus === "error"
                ? eligibleState
                  ? "Fallback routable · inventory rejected"
                  : presentation.route.label
              : eligibilityError
                ? "Eligibility unavailable"
              : !eligibleState
                ? presentation.route.label
                : modelScoreSummary(eligibleState.candidate);
          return `<tr>
            <td class="model-name">${escapeHtml(row.modelId)}</td>
            <td>${escapeHtml(row.domain)}</td>
            <td>${row.total} exact outcome${row.total === 1 ? "" : "s"}</td>
            <td>${escapeHtml(rankBasis)}</td>
          </tr>`;
        }).join("");
      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <meta name="viewport" content="width=device-width, initial-scale=1.0">
            <style>
              :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
              * { box-sizing: border-box; }
              body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
              .topbar { display: flex; align-items: center; min-height: 48px; padding: 8px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
              .page { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
              .page-head, .section-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; }
              h1 { margin: 0 0 4px; font-size: 21px; } h2 { margin: 0 0 8px; font-size: 15px; }
              p { margin: 5px 0; } .subtle, .muted, .notice { color: var(--muted); }
              .subtle { max-width: 760px; } .section { margin-top: 20px; }
              .notice { padding: 10px 12px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
              .notice strong { color: var(--vscode-foreground); } .notice.info { border-left: 3px solid var(--vscode-focusBorder); }
              .table-wrap { max-width: 100%; overflow-x: auto; border: 1px solid var(--border); border-radius: 4px; }
              table { width: 100%; border-collapse: collapse; }
              th, td { text-align: left; padding: 10px 12px; border-bottom: 1px solid var(--border); vertical-align: top; }
              th { color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
              tr:last-child td { border-bottom: 0; } .ignored { opacity: .7; }
              .action { min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); white-space: nowrap; }
              .action:disabled { opacity: .55; cursor: default; } .action + .action { margin-left: 4px; }
              .error { color: var(--vscode-errorForeground); } .section-head { align-items: center; margin: 12px 0 8px; }
              @media (max-width: 760px) { .page { padding: 17px 14px; } .page-head { display: block; } }
              @media (max-width: 440px) { .topbar { padding: 7px 10px; } .page { padding: 14px 10px; } }
            </style>
          </head>
          <body>
            <header class="topbar">Aro Management / Routing Insights</header>
            <main class="page">
              <header class="page-head">
                <div><h1>Routing Insights</h1><p class="subtle">Review verified outcome evidence. Manage task priority in Routing Matrix.</p></div>
                <div>
                  <button class="action" id="open-requests">Requests (${missingAgentSummary.total})</button>
                </div>
              </header>
              ${modelInventoryStatus === "pending"
                ? `<p class="notice" role="status"><strong>PENDING · Live model inventory is still resolving.</strong> Current live eligibility is separate from policy eligibility: an eligible configured or capability-derived fallback remains routable while the late provider result is pending. Its identity is not live-verified.</p>`
                : modelInventoryStatus === "error"
                ? `<p class="error" role="alert"><strong>REJECTED · Live model inventory unavailable.</strong> ${escapeHtml(modelInventoryError ?? "Unknown inventory error")}. An eligible configured or capability-derived fallback remains routable. If no modeled candidate qualifies, selected Chat remains distinct from a modeled route. <button class="action" id="refresh-inventory">Refresh inventory</button></p>`
                : ""}
              ${eligibilityError ? `<p class="error" role="alert">Could not resolve current model eligibility: ${escapeHtml(eligibilityError)}</p>` : ""}
              <div class="notice info"><strong>How ranking works.</strong> Every eligible, non-disabled model is a candidate in every domain. A manual pin and your explicit order come first. Other models are ordered by user-confirmed local quality (similar task complexity first, then the whole domain; at least 5 fresh results within 180 days and 0.70 confidence), then comparable benchmark records, then input plus output credits per 1M tokens with unknown last. Sparse or stale evidence never disqualifies a model. A manual pin changes rank, never score. Unconfirmed outcomes do not change rank. Task priority is managed in Routing Matrix.</div>
              <div class="table-wrap section"><table>
                <thead><tr><th>Model</th><th>Domain</th><th>Evidence</th><th>Rank and score</th></tr></thead>
                <tbody>${rankingRows || '<tr><td colspan="4">No verified model-specific outcomes recorded.</td></tr>'}</tbody>
              </table></div>
              <section class="section">
                <div class="section-head"><h2>Execution-proven outcomes</h2></div>
                <div class="table-wrap"><table>
                  <thead>
                    <tr>
                      <th>Execution-proven model</th>
                      <th>Domain</th>
                      <th>Total</th>
                      <th>Approved</th>
                      <th>Rejected</th>
                      <th>Revision</th>
                      <th>Needs input</th>
                      <th>Input cost</th>
                    </tr>
                  </thead>
                  <tbody>${rows || '<tr><td colspan="8">No verified routing outcomes recorded.</td></tr>'}</tbody>
                </table></div>
              </section>
              ${renderQualityEvidenceSection({
                store: readQualityEvidence(),
                liveModels: modelInventoryStatus === "loaded" ? modelInventory : [],
                escapeHtml,
              })}
              <section class="section">
                <div class="section-head"><h2>Missing-agent requests</h2></div>
                <p class="notice">NO_RIGHT_FIT records remain available here until an explicit review decision. Suppress and defer are local-only states; Requests can prepare and copy a local draft, but this panel never creates an issue.</p>
                <div class="table-wrap"><table>
                  <thead><tr><th>Suggested role / task</th><th>Dedup key</th><th>Status</th><th>Target</th></tr></thead>
                  <tbody>${missingAgentRows || '<tr><td colspan="4">No missing-agent requests.</td></tr>'}</tbody>
                </table></div>
              </section>
              <section class="section">
                <div class="section-head"><h2>User-reported feedback</h2></div>
                <p class="notice">Review-only context, not a model-quality verdict or runtime-verified result. Feedback does not change ranking or eligibility; no prompt or response content is collected.</p>
                <div class="table-wrap"><table>
                  <thead>
                    <tr><th>Timestamp</th><th>Category</th><th>Model attribution</th><th>Domain attribution</th><th>Difficulty attribution</th><th>Status</th><th>Review</th></tr>
                  </thead>
                  <tbody>${feedbackRows || '<tr><td colspan="7">No user-reported feedback.</td></tr>'}</tbody>
                </table></div>
              </section>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              ${QUALITY_EVIDENCE_SCRIPT}
              document.getElementById("open-requests")?.addEventListener("click", () => {
                vscode.postMessage({ type: "openRequests" });
              });
              document.getElementById("refresh-inventory")?.addEventListener("click", () => {
                vscode.postMessage({ type: "refreshInventory" });
              });
              document.querySelectorAll("[data-action]").forEach((button) => {
                button.addEventListener("click", () => {
                  vscode.postMessage({
                    type: "feedbackAction",
                    action: button.dataset.action,
                    id: button.dataset.id
                  });
                });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type !== "openRequests") return;
      await openMissingAgentRequests();
    });

    panel.webview.onDidReceiveMessage(async (message) => {
      if (!QUALITY_MESSAGE_TYPES.includes(message.type)) return;
      const { error } = await handleQualityEvidenceMessage(message, {
        update: updateQualityEvidence,
        readLiveModels: async () => {
          try {
            const { models } = await refreshModelInventorySnapshot({
              force: true,
              explicitRefresh: true,
            });
            return Array.isArray(models) ? models : [];
          } catch {
            return [];
          }
        },
        confirmReset: async () => await vscode.window.showWarningMessage(
          "Permanently delete all local quality evidence, model confirmations, ratings and exclusions?",
          { modal: true },
          "Reset",
        ) === "Reset",
      });
      if (error) void vscode.window.showErrorMessage(error);
      render();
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
          "Permanently clear this user-reported feedback record?",
          { modal: true },
          "Clear",
        );
        if (confirmation !== "Clear") return;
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
      if (isLiveModelInventory(inventory)) {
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
        if (refreshed.pending === true) {
          modelInventoryStatus = "pending";
          modelInventoryError = null;
          if (routingInsightsState?.panel === panel) render();
          return;
        }
        const { models } = refreshed;
        if (!Array.isArray(models)) {
          throw new Error("The Chat model inventory response was not a list.");
        }
        modelInventory = models.filter((model) =>
          typeof model?.id === "string" && model.id
          && typeof model?.vendor === "string" && model.vendor.trim(),
        ).map((model) => ({
          id: model.id,
          vendor: model.vendor.trim(),
          name: typeof model.name === "string" && model.name.trim()
            ? model.name.trim()
            : model.id,
        }));
        modelInventoryStatus = "loaded";
        try {
          await retryAutomaticAgentClassificationAfterInventoryRefresh(modelInventory);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Inventory refreshed, but automatic agent classification could not be completed: ${error?.message ?? error}. Retry after the inventory is available.`,
          );
        }
      } catch (error) {
        modelInventoryStatus = "error";
        modelInventoryError = error?.message ?? String(error);
      }
      if (routingInsightsState?.panel === panel) render();
    }
    render();
    void refreshInventory();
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
    let providerRefreshError = null;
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
      const hasExactRoutingCandidate = (assignment) => {
        if (!assignment?.eligible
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
            capabilities: routingCapabilities,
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
      const formatInventoryAge = (ageMs) => {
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
        ? "WARNING"
        : !providerInventoryUnavailable
          ? providerModels.length >= 1 ? "OPERATIONAL" : "WARNING"
          : "REJECTED";
      const providerInventoryDetail = providerInventoryPending
        ? "VS Code is still resolving the all-provider Chat model inventory. Live-attested eligibility is unavailable; fallback eligibility is independently evaluated."
        : !providerInventoryUnavailable
        ? `${providerModels.length} model${providerModels.length === 1 ? "" : "s"}, ${providerCount} provider${providerCount === 1 ? "" : "s"}; age ${formatInventoryAge(providerInventory.inventoryAgeMs) || "unknown"}${providerInventory.inventoryCheckedAt ? `; checked ${providerInventory.inventoryCheckedAt}` : ""}`
        : `${providerRefreshError || providerInventory.reason || "Provider inventory is unavailable."}${Number.isFinite(providerInventory.inventoryAgeMs) ? ` Age ${formatInventoryAge(providerInventory.inventoryAgeMs) || "unknown"}.` : ""} Live-attested eligibility is unavailable; fallback eligibility is independently evaluated.`;
      const routingMatrixStatus = providerInventoryFresh
        ? liveRoutingEligible
          ? "OPERATIONAL · LIVE"
          : "NO CANDIDATE / SELECTED CHAT"
        : fallbackRoutingEligible
          ? "OPERATIONAL · DEGRADED / FALLBACK ROUTABLE"
          : "NO CANDIDATE / SELECTED CHAT";
      const routingMatrixDetail = providerInventoryFresh
        ? liveRoutingEligible
          ? "Fresh provider inventory contains an eligible exact Routing Matrix candidate with a usable model argument."
          : "No live-eligible exact Routing Matrix candidate is available. Dispatch uses the selected Chat model."
        : fallbackRoutingEligible
          ? "Live-attested eligibility is unavailable. Fallback eligibility was independently evaluated, and an eligible exact configured or capability-derived candidate has a usable model argument."
          : "Live-attested eligibility is unavailable. Fallback eligibility was independently evaluated, but no exact candidate is eligible; dispatch uses the selected Chat model.";
      const verifiedEvents = verifiedRoutingHistory(history);
      const health = summarizeRoutingHistory(verifiedEvents);
      const metrics = [
        ["Verified outcomes", health.total],
        ["Approved", health.approved],
        ["Needs revision", health.needs_revision],
        ["Rejected", health.rejected],
        ["Needs input", health.needs_input],
        ["Execution-proven model resolution", health.resolvedModelVerified],
      ].map(([label, count]) => `
        <div class="metric">
          <span>${escapeHtml(label)}</span>
          <strong>${count}</strong>
        </div>`).join("");
      const copilotChatExtension = vscode.extensions.getExtension("GitHub.copilot-chat");
      const pluginStates = getCopilotPluginInstallationStates();
      const copilotChatState = copilotChatExtension
        ? (copilotChatExtension.isActive === false ? "Inactive" : "Active")
        : "Missing";
      const services = [
        ["Aro Management", "Active", null],
        ["Copilot Chat", copilotChatState,
          copilotChatState === "Missing"
            ? "VS Code extension not found"
            : copilotChatState === "Inactive"
              ? "VS Code extension is inactive"
              : null],
        ["Aro Agents", pluginStates["aro-agents"], getCopilotPluginStateReason(pluginStates["aro-agents"])],
        ["Aro Skills", pluginStates["aro-skills"], getCopilotPluginStateReason(pluginStates["aro-skills"])],
      ].map(([label, state, detail]) => `
        <div class="health-item">
          <span>${escapeHtml(label)}</span>
          <strong>${escapeHtml(state)}</strong>
          ${detail ? `<span class="health-item-detail">${escapeHtml(detail)}</span>` : ""}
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
      const aroToolReason = aroToolStatus === "Connected"
        ? `${connectedAroToolCount} of ${aroToolHealth.length} configured Aro tools are exposed to Copilot Chat.`
        : aroToolStatus === "Unknown"
          ? "VS Code did not expose a tool inventory. Reload the window after Copilot Chat and Aro Management are active."
          : `${connectedAroToolCount} of ${aroToolHealth.length} configured Aro tools are exposed. Reload VS Code and check both extensions.`;
      const aroAgentsToolsFailures = [
        copilotChatState === "Missing" || copilotChatState === "Inactive"
          ? `Copilot Chat is ${copilotChatState.toLowerCase()}` : null,
        pluginStates["aro-agents"] === "Missing" ? "Aro Agents plugin is missing" : null,
        pluginStates["aro-skills"] === "Missing" ? "Aro Skills plugin is missing" : null,
        aroToolStatus === "Unavailable" ? "One or more Aro tools are unavailable" : null,
      ].filter(Boolean);
      const aroAgentsToolsStatus = aroAgentsToolsFailures.length
        ? "FAILURE DETECTED"
        : "UNCHANGED";
      const aroAgentsToolsDetail = aroAgentsToolsFailures.length
        ? `${aroAgentsToolsFailures.join("; ")}.`
        : "Aro agents and tools are unchanged by live provider inventory availability.";
      const aroTools = aroToolHealth.map((tool) => `
        <li>
          <span>${escapeHtml(tool.label)}</span>
          <strong>${escapeHtml(tool.status)}</strong>
        </li>`).join("");
      const recentOutcomes = verifiedEvents.slice(-8).reverse().map((record) => {
        const worker = record.workerName || record.agentId || "Unknown worker";
        const details = [
          ["Judge verdict", record.judgeVerdict],
          ["Requested model", record.requestedModelId],
          ["Execution-proven model", record.requestedModelVerifiedId || record.requestedModelId],
          ["Resolved during execution", record.resolvedModelVerified ? "Yes" : "No"],
          ["Time", record.timestamp],
        ].map(([label, value]) => `
          <div><dt>${escapeHtml(label)}</dt><dd>${escapeHtml(value || "Not recorded")}</dd></div>`)
          .join("");
        return `
          <li class="outcome">
            <div class="outcome-heading">
              <strong>${escapeHtml(worker)}</strong>
              <span class="outcome-status">${escapeHtml(record.outcome)}</span>
            </div>
            <p>Complexity ${record.complexity ? `${complexityTotal(record.complexity)}/100` : "unavailable"} · ${escapeHtml(record.domain)}</p>
            <details>
              <summary>Outcome details</summary>
              <dl>${details}</dl>
            </details>
          </li>`;
      }).join("");

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 1120px; margin: 0 auto; }
              .header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 18px;
              }
              h1, h2 { margin-top: 0; }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
              }
              .metrics {
                display: grid;
                grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
                gap: 10px;
                margin-bottom: 24px;
              }
              .metric {
                display: grid;
                gap: 8px;
                padding: 14px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
              }
              .metric span, .outcome p, dt {
                color: var(--vscode-descriptionForeground);
              }
              .metric strong { font-size: 1.5em; }
              .outcomes { display: grid; gap: 10px; padding: 0; list-style: none; }
              .outcome {
                padding: 12px 14px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
              }
              .outcome-heading { display: flex; justify-content: space-between; gap: 12px; }
              .outcome-status { text-transform: capitalize; }
              .outcome p { margin: 6px 0 10px; }
              details summary { cursor: pointer; }
              dl { display: grid; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); gap: 10px; }
              dl div { min-width: 0; }
              dt { margin-bottom: 3px; }
              dd { margin: 0; overflow-wrap: anywhere; }
              .empty { color: var(--vscode-descriptionForeground); }
              .panel { padding: 14px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-editorWidget-background); }
              .topbar { margin: -20px -20px 20px; padding: 8px 20px; border-bottom: 1px solid var(--vscode-panel-border); color: var(--vscode-descriptionForeground); }
              .page-header p, .health-item span { color: var(--vscode-descriptionForeground); }
              .notice { margin-bottom: 16px; padding: 10px 12px; border: 1px solid var(--vscode-panel-border); border-left: 3px solid var(--vscode-editorWarning-foreground); border-radius: 4px; color: var(--vscode-descriptionForeground); background: var(--vscode-editorWidget-background); }
              .inventory-notice { display: flex; align-items: center; gap: 10px; width: fit-content; max-width: 100%; }
              .inventory-notice-copy { min-width: 0; }
              .inventory-notice .action { flex: 0 0 auto; }
              .error { color: var(--vscode-errorForeground); }
              .health-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 16px 0 24px; }
              .health-item { min-width: 0; padding: 13px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-editorWidget-background); }
              .health-item strong { display: block; margin: 5px 0; }
              .health-item-detail { display: block; margin-top: 6px; }
              .services { margin-bottom: 24px; }
              .services h2 { margin-bottom: 4px; }
              .services p { margin: 0; color: var(--vscode-descriptionForeground); }
              .tool-summary { align-items: stretch; margin-bottom: 10px; grid-template-columns: repeat(1, minmax(0, 1fr)); }
              .tool-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px; margin: 10px 0 0; padding: 0; list-style: none; }
              .tool-list li { display: flex; justify-content: space-between; gap: 12px; padding: 8px 10px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-editor-background); }
              .tool-list span { min-width: 0; }
              .tool-list strong { flex: 0 0 auto; }
              @media (max-width: 640px) { .health-grid { grid-template-columns: 1fr; } }
              @media (max-width: 640px) { .inventory-notice { width: 100%; align-items: flex-start; flex-wrap: wrap; } }
              @media (max-width: 760px) { .tool-list { grid-template-columns: 1fr; } }
            </style>
          </head>
          <body>
            <main class="page">
              <div class="topbar">Aro Management / Health</div>
              <header class="header page-header">
                <div><h1>Health</h1><p>Inventory, policy eligibility, execution evidence, and current runtime state are separate. Historical execution proof does not establish a model's current live inventory status.</p></div>
                <button class="action" id="routing-insights">Routing Insights</button>
              </header>
              <section class="panel services" aria-labelledby="services-heading">
                <h2 id="services-heading">Aro services state</h2>
                <p>Native plugin states are read from the Copilot installed-plugin store.</p>
                <div class="health-grid" aria-label="Aro services state">${services}</div>
              </section>
              <section class="panel services" aria-labelledby="provider-inventory-heading">
                <h2 id="provider-inventory-heading">Provider inventory and routing impact</h2>
                ${providerInventoryPending
                  ? `<div class="notice inventory-notice" role="status"><span class="inventory-notice-copy"><strong>WARNING</strong> · Live provider inventory is still resolving. Fallback eligibility: ${escapeHtml(routingMatrixStatus)}.</span><button class="action" id="refresh-inventory" disabled>Waiting for provider inventory…</button></div>`
                  : !providerInventoryUnavailable
                    ? ""
                    : `<div class="notice inventory-notice error" role="alert"><span class="inventory-notice-copy"><strong>REJECTED</strong> · Live provider inventory unavailable. ${escapeHtml(providerRefreshError || providerInventory.reason || "Unknown inventory error")}. Fallback eligibility: ${escapeHtml(routingMatrixStatus)}.</span><button class="action" id="refresh-inventory" ${providerRefreshing ? "disabled" : ""}>${providerRefreshing ? "Refreshing…" : "Refresh inventory"}</button></div>`}
                <div class="health-grid" aria-label="Provider inventory assessment">
                  <div class="health-item">
                    <span>Provider inventory</span>
                    <strong>${escapeHtml(providerInventoryStatus)}</strong>
                    <span class="health-item-detail">${escapeHtml(providerInventoryDetail)}</span>
                  </div>
                  <div class="health-item">
                    <span>Routing Matrix impact</span>
                    <strong>${escapeHtml(routingMatrixStatus)}</strong>
                    <span class="health-item-detail">${escapeHtml(routingMatrixDetail)}</span>
                  </div>
                  <div class="health-item">
                    <span>Aro agents/tools assessment</span>
                    <strong>${escapeHtml(aroAgentsToolsStatus)}</strong>
                    <span class="health-item-detail">${escapeHtml(aroAgentsToolsDetail)}</span>
                  </div>
                </div>
              </section>
              <section class="panel services" aria-labelledby="language-model-tools-heading">
                <h2 id="language-model-tools-heading">Aro Language Model Tools</h2>
                <div class="health-grid tool-summary" aria-label="Aro Language Model Tools summary">
                  <div class="health-item">
                    <span>Aro tool inventory</span>
                    <strong>${escapeHtml(aroToolStatus)}</strong>
                    <span class="health-item-detail">${escapeHtml(aroToolReason)}</span>
                  </div>
                </div>
                <p>${aroToolHealth.length} configured Aro tools present in this extension:</p>
                <ul class="tool-list" aria-label="Configured Aro tool health">${aroTools}</ul>
              </section>
              <section class="metrics" aria-label="Execution-proven routing outcome counts">${metrics}</section>
              <section class="section panel" aria-labelledby="recent-heading">
                <div class="section-head"><div><h2 id="recent-heading">Recent execution-proven events</h2><p class="muted small">Only events with execution-time model resolution are shown; this is historical evidence, not current live verification.</p></div></div>
                ${recentOutcomes
          ? `<ol class="outcomes">${recentOutcomes}</ol>`
          : '<p class="empty">No execution-proven dispatch events to show.</p>'}
              </section>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.getElementById("routing-insights").addEventListener("click", () => {
                vscode.postMessage({ type: "openRoutingInsights" });
              });
              document.getElementById("refresh-inventory")?.addEventListener("click", () => {
                vscode.postMessage({ type: "refreshInventory" });
              });
            </script>
          </body>
        </html>`;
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
        if (refreshed.pending !== true) {
          const { models } = refreshed;
          try {
            await retryAutomaticAgentClassificationAfterInventoryRefresh(models);
          } catch (error) {
            void vscode.window.showErrorMessage(
              `Inventory refreshed, but automatic agent classification could not be completed: ${error?.message ?? error}. Retry after the inventory is available.`,
            );
          }
        }
      } catch (error) {
        providerRefreshError = error?.message ?? String(error);
      } finally {
        providerRefreshing = false;
      }
      if (routingHealthState?.panel === panel) render();
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "openRoutingInsights") {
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
      const allVerdicts = [...verdicts].sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));

      function escapeHtml(text) {
        if (text == null) return "";
        return String(text)
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;")
          .replace(/"/g, "&quot;")
          .replace(/'/g, "&#039;");
      }

      function getModelDisplay(record) {
        if (record.requestedModelVerifiedId) {
          return escapeHtml(record.requestedModelVerifiedId);
        } else if (record.resolvedModelId) {
          return escapeHtml(record.resolvedModelId) + (record.resolvedModelVerified ? "" : " (Unverified)");
        } else if (record.requestedModelId) {
          return escapeHtml(record.requestedModelId) + " (Unknown)";
        }
        return "Unknown/Unverified";
      }

      function getJudgeDisplay(record) {
        const judgeName = record.judgeName;
        const judgeId = record.judgeId;
        if (judgeName && judgeId && judgeName !== judgeId) {
          return escapeHtml(judgeName) + `<br><small>` + escapeHtml(judgeId) + `</small>`;
        } else if (judgeName) {
          return escapeHtml(judgeName);
        }
        return "Unknown";
      }

      function getAgentJudgedDisplay(record) {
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
        ? `<tr><td colspan="11" class="muted">No Judge verdicts recorded yet. Run a worker review through Judge to populate this view.</td></tr>`
        : allVerdicts.map((record) => {
          const judge = getJudgeDisplay(record);
          const agentJudged = getAgentJudgedDisplay(record);
          const model = getModelDisplay(record);
          const domain = escapeHtml(record.domain || "Unknown");
          const complexity = record.complexity
            ? `${complexityTotal(record.complexity)}/100`
            : "Unavailable";
          const request = escapeHtml(record.requestId || "—");
          const verdict = escapeHtml(record.verdict);
          const timestamp = record.timestamp ? new Date(record.timestamp).toLocaleString() : "—";
          const causeClasses = record.causeClasses?.length
            ? escapeHtml(record.causeClasses.join(", "))
            : "—";
          const capabilityEvidence = record.modelCapabilityEvidence?.length
            ? record.modelCapabilityEvidence.map((entry) =>
              `${entry.vendor}/${entry.modelId} · ${entry.domain}`,
            ).map(escapeHtml).join("<br>")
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
          return `<tr><td>${timestamp}</td><td>${verdict}</td><td>${judge}</td><td>${agentJudged}</td><td>${model}</td><td>${domain}</td><td>${complexity}</td><td>${request}</td><td>${causeClasses}</td><td>${capabilityEvidence}</td><td>${audit}</td></tr>`;
        }).join("");
      const verdictLabels = [
        ["approved", "Approved"],
        ["needs_revision", "Needs Revision"],
        ["rejected", "Rejected"],
        ["needs_input", "Needs Input"],
      ];
      const topModelSampleTotal = metrics.topModels.reduce((sum, model) => sum + model.sampleCount, 0);
      const topModelRows = metrics.topModels.length > 0
        ? metrics.topModels.map((model) => {
          const counts = verdictLabels.map(([verdict, label]) =>
            `${label} ${model.byVerdict[verdict]}`).join(", ");
          const sharePercent = topModelSampleTotal > 0
            ? Math.round((model.sampleCount / topModelSampleTotal) * 100)
            : 0;
          const verdictPercent = (count) => Math.round((count / model.sampleCount) * 100);
          const segments = verdictLabels.map(([verdict, label]) => {
            const count = model.byVerdict[verdict];
            if (count <= 0) return "";
            const widthPercent = (count / model.sampleCount) * 100;
            const text = `${count} · ${verdictPercent(count)}%`;
            // Hide in-bar text on narrow segments to avoid overcrowding; the title keeps it available.
            const barText = widthPercent >= 12 ? text : "";
            return `<span class="verdict-segment ${verdict}" style="width: ${widthPercent}%" title="${escapeHtml(`${label}: ${text}`)}">${barText}</span>`;
          }).join("");
          return `<div class="model-chart-row">
            <div class="model-chart-label"><strong>${escapeHtml(model.label)}</strong><span>${model.sampleCount} sample${model.sampleCount === 1 ? "" : "s"} · ${sharePercent}%</span></div>
            <div class="verdict-bar" role="img" aria-label="${escapeHtml(`${model.label}: ${counts}`)}">${segments}</div>
            <div class="verdict-counts">${verdictLabels.map(([verdict, label]) =>
              `<span class="${verdict}">${escapeHtml(label)} <strong>${model.byVerdict[verdict]}</strong> · ${verdictPercent(model.byVerdict[verdict])}%</span>`).join("")}</div>
          </div>`;
        }).join("")
        : '<p class="muted">No model attribution is available for the recorded verdicts.</p>';

      panel.webview.html = `<!doctype html>
        <html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
        <style>
          * { box-sizing: border-box; }
          body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.55 var(--vscode-font-family); }
          .page { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
          h1 { margin: 0 0 14px; font-size: 18px; }
          h2 { margin: 18px 0 8px; font-size: 14px; border-bottom: 1px solid var(--vscode-panel-border); padding-bottom: 4px; }
          .grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(180px, 1fr)); gap: 12px; }
          .metric { border: 1px solid var(--vscode-panel-border); border-radius: 6px; padding: 10px; background: var(--vscode-editorWidget-background); }
          .metric span { display: block; font-size: 11px; color: var(--vscode-descriptionForeground); margin-bottom: 4px; }
          .metric strong { display: block; font-size: 22px; }
          .notice { border: 1px solid var(--vscode-panel-border); border-radius: 6px; padding: 10px; background: var(--vscode-editorWidget-background); color: var(--vscode-descriptionForeground); }
          table { width: 100%; border-collapse: collapse; margin-top: 8px; }
          th, td { padding: 8px 6px; border-bottom: 1px solid var(--vscode-panel-border); text-align: left; vertical-align: top; }
          th { background: var(--vscode-tab-activeBackground); font-weight: 600; }
          tr:hover { background: var(--vscode-list-hoverBackground); }
          .muted { color: var(--vscode-descriptionForeground); }
          .defects { font-family: monospace; font-size: 11px; }
          .model-chart { display: grid; gap: 14px; margin-top: 8px; padding: 14px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-editorWidget-background); }
          .model-chart-row { min-width: 0; }
          .model-chart-label { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 5px; }
          .model-chart-label strong { overflow-wrap: anywhere; }
          .model-chart-label span, .chart-note { color: var(--vscode-descriptionForeground); font-size: 11px; }
          .verdict-bar { display: flex; width: 100%; min-height: 22px; overflow: hidden; border-radius: 3px; background: var(--vscode-input-background); }
          .verdict-segment { display: inline-flex; align-items: center; justify-content: center; min-width: 0; overflow: hidden; color: var(--vscode-editor-background); font-size: 11px; font-weight: 600; }
          .approved { background: var(--vscode-charts-green); }
          .needs_revision { background: var(--vscode-charts-orange); }
          .rejected { background: var(--vscode-charts-red); }
          .needs_input { background: var(--vscode-charts-blue); }
          .verdict-counts { display: flex; flex-wrap: wrap; gap: 5px 12px; margin-top: 5px; font-size: 11px; }
          .verdict-counts span { display: inline-flex; align-items: center; gap: 4px; background: transparent; }
          .verdict-counts span::before { width: 7px; height: 7px; border-radius: 50%; content: ""; background: currentColor; }
          .verdict-counts .approved { color: var(--vscode-charts-green); }
          .verdict-counts .needs_revision { color: var(--vscode-charts-orange); }
          .verdict-counts .rejected { color: var(--vscode-charts-red); }
          .verdict-counts .needs_input { color: var(--vscode-charts-blue); }
          .recent-verdicts { margin-top: 18px; }
          .recent-verdicts > summary { cursor: pointer; }
          .recent-verdicts > summary h2 { display: inline-block; margin: 0 0 8px; }
          .table-wrap { overflow-x: auto; }
          .actions { display: flex; gap: 8px; margin-top: 16px; }
          button { border: 0; border-radius: 4px; padding: 8px 14px; cursor: pointer; background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
          button:hover { background: var(--vscode-button-hoverBackground); }
          @media (max-width: 760px) { .page { padding: 17px 14px; } }
          @media (max-width: 440px) { .page { padding: 14px 10px; } }
        </style></head><body>
          <main class="page">
          <h1>Judge Metrics</h1>
          <div class="notice">${allVerdicts.length} verdict record${allVerdicts.length === 1 ? "" : "s"} stored.</div>
          <h2>Verdict Distribution</h2>
          <div class="grid">
            <div class="metric"><span>Total</span><strong>${allVerdicts.length}</strong></div>
            <div class="metric"><span>Approved</span><strong>${summary.approved}</strong></div>
            <div class="metric"><span>Needs revision</span><strong>${summary.needs_revision}</strong></div>
            <div class="metric"><span>Rejected</span><strong>${summary.rejected}</strong></div>
            <div class="metric"><span>Needs input</span><strong>${summary.needs_input}</strong></div>
          </div>
          <h2>Revision Convergence</h2>
          <div class="grid">
            <div class="metric"><span>Total Tasks</span><strong>${allVerdicts.length}</strong></div>
            <div class="metric"><span>Tasks with Revisions</span><strong>${metrics.revisionMetrics.tasksWithRevisions == null ? "—" : `${metrics.revisionMetrics.tasksWithRevisions}`}</strong></div>
            <div class="metric"><span>Converged Tasks</span><strong>${metrics.revisionMetrics.convergedTasks == null ? "—" : `${metrics.revisionMetrics.convergedTasks}`}</strong></div>
          </div>
          <h2>Latency Percentiles</h2>
          <div class="grid">
            <div class="metric"><span>P50 Latency</span><strong>${metrics.latencyMetrics.p50 == null ? "—" : `${(metrics.latencyMetrics.p50 / 1000).toFixed(1)}s`}</strong></div>
            <div class="metric"><span>P90 Latency</span><strong>${metrics.latencyMetrics.p90 == null ? "—" : `${Math.round(metrics.latencyMetrics.p90 / 1000)}s`}</strong></div>
            <div class="metric"><span>P99 Latency</span><strong>${metrics.latencyMetrics.p99 == null ? "—" : `${Math.round(metrics.latencyMetrics.p99 / 1000)}s`}</strong></div>
          </div>
          <h2>Evidence Completeness</h2>
          <div class="grid">
            <div class="metric"><span>Avg Completeness</span><strong>${metrics.evidenceMetrics.average == null ? "—" : `${metrics.evidenceMetrics.average.toFixed(2)}%`}</strong></div>
          </div>
          <h2>Defect Categories</h2>
          <div class="grid">
            <div class="metric"><span>Total Defects</span><strong>${metrics.defectMetrics.totalDefects == null ? "—" : `${metrics.defectMetrics.totalDefects}`}</strong></div>
          </div>
          ${metrics.defectMetrics.categories && metrics.defectMetrics.categories.length > 0
          ? `<table><thead><tr><th>Category</th><th>Count</th></tr></thead><tbody>${metrics.defectMetrics.categories.map(([category, count]) => `<tr><td>${escapeHtml(category)}</td><td>${count}</td></tr>`).join("")}</tbody></table>`
          : ""}
          <h2>Scope Violations</h2>
          <div class="grid">
            <div class="metric"><span>Total Violations</span><strong>${metrics.scopeMetrics.totalViolations == null ? "—" : `${metrics.scopeMetrics.totalViolations}`}</strong></div>
          </div>
          ${metrics.scopeMetrics.violationTypes && metrics.scopeMetrics.violationTypes.length > 0
          ? `<table><thead><tr><th>Violation Type</th><th>Count</th></tr></thead><tbody>${metrics.scopeMetrics.violationTypes.map(([violation, count]) => `<tr><td>${escapeHtml(violation)}</td><td>${count}</td></tr>`).join("")}</tbody></table>`
          : ""}
          <h2>Consistency</h2>
          <div class="grid">
            <div class="metric"><span>Avg Consistency Score</span><strong>${metrics.consistencyMetrics.average == null ? "—" : `${metrics.consistencyMetrics.average.toFixed(2)}%`}</strong></div>
          </div>
          <h2>Verified Model Metrics</h2>
          <div class="grid">
            <div class="metric"><span>Total Verified</span><strong>${metrics.verifiedModelMetrics?.total || 0}</strong></div>
            <div class="metric"><span>Verified Approved</span><strong>${metrics.verifiedModelMetrics?.byVerdict?.approved || 0}</strong></div>
            <div class="metric"><span>Verified Needs Revision</span><strong>${metrics.verifiedModelMetrics?.byVerdict?.needs_revision || 0}</strong></div>
            <div class="metric"><span>Verified Rejected</span><strong>${metrics.verifiedModelMetrics?.byVerdict?.rejected || 0}</strong></div>
            <div class="metric"><span>Verified Needs Input</span><strong>${metrics.verifiedModelMetrics?.byVerdict?.needs_input || 0}</strong></div>
          </div>
          <h2>Verdict Results by Top Models</h2>
          <p class="chart-note">Models are ranked by verdict sample count. Up to five models with available model attribution are shown.</p>
          <div class="model-chart" aria-label="Verdict results by top models">${topModelRows}</div>
          <details class="recent-verdicts">
            <summary><h2>Recent Verdicts</h2></summary>
            <div class="table-wrap"><table>
              <thead><tr><th>Timestamp</th><th>Verdict</th><th>Judge</th><th>Agent judged</th><th>Model</th><th>Domain</th><th>Complexity</th><th>Request</th><th>Cause classes</th><th>Capability evidence</th><th>Final linkage</th></tr></thead>
              <tbody>${verdictRows}</tbody>
            </table></div>
          </details>
          <div class="actions">
            <button type="button" onclick="refresh()">Refresh</button>
          </div>
          <script>
            const vscode = acquireVsCodeApi();
            function refresh() { vscode.postMessage({ command: "refresh" }); }
          </script>
          </main>
        </body></html>`;
    }

    panel.webview.onDidReceiveMessage((message) => {
      if (message.command === "refresh" || message.type === "refresh") {
        render();
      }
    });

    render();
  }

  async function openModelSettings(selection) {
    const requestedSection = ["matrix", "capabilities"].includes(selection?.section)
      ? selection.section
      : "matrix";
    const openId = timingEnabled ? ++modelSettingsOpenSequence : null;
    const openStartedAt = timingEnabled ? performance.now() : null;
    if (timingEnabled) {
      logModelSettingsTiming(openId, "openModelSettings handler entry", openStartedAt);
    }
    if (modelSettingsState?.panel) {
      const reopenStartedAt = startModelSettingsTiming(
        openId,
        "existing panel reveal and selection",
        openStartedAt,
      );
      try {
        modelSettingsState.panel.reveal(vscode.ViewColumn.Active);
        await modelSettingsState.select(selection, requestedSection);
        if (selection?.refreshInventory) {
          await modelSettingsState.refreshInventory?.();
        } else if (requestedSection === "matrix") {
          await modelSettingsState.refreshInventoryIfNeeded?.();
        }
      } finally {
        endModelSettingsTiming(reopenStartedAt);
      }
      return;
    }
    if (timingEnabled) {
      logModelSettingsTiming(openId, "cold open", openStartedAt);
    }
    const panelCreationTimer = startModelSettingsTiming(
      openId,
      "cold webview panel creation",
      openStartedAt,
    );
    let panel;
    try {
      panel = vscode.window.createWebviewPanel(
        "aro-mgmt.modelSettings",
        requestedSection === "capabilities" ? "Model Capabilities" : "Routing Matrix",
        vscode.ViewColumn.Active,
        { enableScripts: true, retainContextWhenHidden: true },
      );
    } finally {
      endModelSettingsTiming(panelCreationTimer);
    }
    const savedInventory = readStoredModelInventorySnapshot(
      context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
    );
    let available = savedInventory.models?.map(({ vendor, id }) => ({
      vendor,
      id,
      name: id,
    })) ?? [];
    const workspaceFileTimer = startModelSettingsTiming(
      openId,
      "workspace policy file load/migration",
      openStartedAt,
    );
    let workspaceFileState;
    try {
      workspaceFileState = readWorkspaceModelPolicyFile();
    } finally {
      endModelSettingsTiming(workspaceFileTimer);
    }
    if (workspaceFileState.error) {
      void vscode.window.showErrorMessage(workspaceFileState.error);
    }
    const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
    let agents;
    const agentDiscoveryTimer = startModelSettingsTiming(
      openId,
      "synchronous getAgents()",
      openStartedAt,
    );
    try {
      agents = applyAgentCatalog(discoverHostAgents(disabledAgents));
    } catch {
      agents = [];
    } finally {
      endModelSettingsTiming(agentDiscoveryTimer);
    }
    let groups = groupAgentsByDomain(agents);
    let policy = getModelPolicyFromWorkspaceDocument(workspaceFileState.document);
    let policyModes = getModelPolicyModes();
    let activeTargetType = selection?.targetType === "workspace" ? "workspace" : "global";
    let activeSection = requestedSection;
    let selectedCapabilityDomainFilter = normalizeCapabilityFilterSelections(
      selection?.capabilityDomain
        ?? (selection?.section === "capabilities" ? selection?.domain : []),
    );
    let selectedCapabilityProviderFilter = typeof selection?.capabilityProvider === "string"
      ? selection.capabilityProvider
      : "";
    let selectedCapabilitySearchFilter = typeof selection?.capabilitySearch === "string"
      ? selection.capabilitySearch
      : "";
    let selectedCapabilityMinCreditsFilter = typeof selection?.capabilityMinCredits === "string"
      ? selection.capabilityMinCredits
      : "";
    let selectedCapabilityMaxCreditsFilter = typeof selection?.capabilityMaxCredits === "string"
      ? selection.capabilityMaxCredits
      : "";
    let selectedCapabilityCreditBasisFilter = selection?.capabilityCreditBasis === "output"
      ? "output"
      : "input";

    function setActiveSection(section) {
      activeSection = section;
      panel.title = activeSection === "capabilities" ? "Model Capabilities" : "Routing Matrix";
    }

    let allModelOptions = [];
    let modelOptions = [];
    let modelInventoryStatus = "idle";
    let modelInventoryError = null;
    let modelInventorySource = available.length
      ? (savedInventory.inventoryStatus === "cached-fresh" ? "saved" : "stale")
      : "live";
    let modelInventoryRequest = 0;
    function configuredModelInventory() {
      const models = new Map();
      const add = (candidate) => {
        if (typeof candidate?.vendor !== "string" || !candidate.vendor.trim()
          || typeof candidate?.id !== "string" || !candidate.id.trim()) return;
        const vendor = candidate.vendor.trim();
        const id = candidate.id.trim();
        const key = `${vendor}\u0000${id}`;
        const existing = models.get(key);
        const name = typeof candidate.name === "string" && candidate.name.trim()
          ? candidate.name.trim()
          : id;
        if (!existing || existing.name === id) models.set(key, { vendor, id, name });
      };
      const rawCapabilities = context.globalState.get(MODEL_CAPABILITIES_KEY, []);
      for (const candidate of Array.isArray(rawCapabilities) ? rawCapabilities : []) add(candidate);
      for (const candidate of getModelCapabilities()) add(candidate);
      const policies = [
        normalizeModelPolicy(getStoredGlobalPolicy()),
        normalizeWorkspaceModelPolicy(workspaceFileState.document),
      ];
      for (const currentPolicy of policies) {
        for (const candidate of currentPolicy.disabledModels ?? []) add(candidate);
        for (const candidates of Object.values(currentPolicy.domains)) {
          for (const candidate of candidates) add(candidate);
        }
        for (const pin of Object.values(currentPolicy.pins)) add(pin);
      }
      return [...models.values()];
    }
    function refreshModelOptions() {
      const hasAcceptedLiveCostBasis = modelInventoryStatus === "loaded"
        && modelInventorySource === "live";
      allModelOptions = available
        .slice()
        .sort((left, right) =>
          `${left.name ?? left.id}`.localeCompare(right.name ?? right.id),
        )
        .map((model) => ({
          ...(hasAcceptedLiveCostBasis ? model : {
            id: model.id,
            vendor: model.vendor,
          }),
          id: model.id,
          vendor: model.vendor,
          name: model.name ?? model.id,
        }));
      const activeDraft = currentDraft();
      const disabledModels = effectiveDraftDisabledModels(activeTargetType, activeDraft);
      modelOptions = allModelOptions.filter((model) =>
        isModelEnabled(model, disabledModels),
      );
    }
    function autoRoutableModelOptions() {
      if (modelInventoryStatus !== "loaded" || modelInventorySource !== "live") return [];
      return modelOptions;
    }
    const domainTabNames = new Set(getRoutingMatrixDomainNames(agents, policy));
    const capabilityDomainNames = new Set([
      ...MODEL_POLICY_DOMAINS,
      ...domainTabNames,
    ]);
    function showCapabilityImportPreview(preview) {
      const providerName = escapeHtml(preview.document.provider.name);
      const additions = new Set(preview.additions.map((capability) =>
        `${capability.id}|${capability.domain}`,
      ));
      const modelRows = preview.document.models.map((model) => {
        const declarations = model.domains.length === 0
          ? `<p class="empty">No capabilities declared.</p>`
          : `<ul class="declaration">${model.domains.map((domain) =>
            `<li>${escapeHtml(domain)}${additions.has(`${model.id}|${domain}`)
              ? " · will be added"
              : " · already declared"}</li>`).join("")}</ul>`;
        return `<article class="model"><h3>${escapeHtml(model.name)}</h3><p>${escapeHtml(model.id)}</p>${declarations}</article>`;
      }).join("");
      const panel = vscode.window.createWebviewPanel(
        "aro-mgmt.capabilityImportPreview",
        `${preview.document.provider.name} Capability Import Preview`,
        vscode.ViewColumn.Active,
        { enableScripts: true, retainContextWhenHidden: false },
      );
      panel.webview.html = `<!doctype html><html><head><meta charset="UTF-8"><meta name="viewport" content="width=device-width, initial-scale=1.0"><style>
        body { padding: 18px; color: var(--vscode-foreground); font-family: var(--vscode-font-family); }
        h1 { font-size: 20px; } .note { color: var(--vscode-descriptionForeground); }
        .model { border: 1px solid var(--vscode-widget-border); border-radius: 6px; padding: 10px; margin: 10px 0; }
        .model h3, .model p { margin: 3px 0; overflow-wrap: anywhere; } .model p, .empty { color: var(--vscode-descriptionForeground); }
        .declaration { margin-top: 8px; } ul { margin-top: 3px; }
        .actions { display: flex; gap: 8px; margin-top: 16px; }
        button { border: 0; border-radius: 4px; padding: 7px 12px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
        button.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
      </style></head><body><main>
        <h1>Import capabilities · ${providerName}</h1>
        <p class="note">Read-only preview. Applying merges declarations only. Existing declarations, model enablement, Routing Matrix assignments, and Workspace policy will not be changed. ${preview.additions.length} declaration(s) will be added; ${preview.alreadyPresent.length} are already present.</p>
        ${modelRows}
        <div class="actions"><button class="primary" id="apply">Apply import</button><button id="cancel">Cancel</button></div>
      </main><script>
        const vscode = acquireVsCodeApi();
        document.getElementById("apply").addEventListener("click", () => vscode.postMessage({ type: "apply" }));
        document.getElementById("cancel").addEventListener("click", () => vscode.postMessage({ type: "cancel" }));
      </script></body></html>`;
      return new Promise((resolve) => {
        let settled = false;
        const finish = (apply) => {
          if (settled) return;
          settled = true;
          resolve(apply);
          panel.dispose();
        };
        panel.webview.onDidReceiveMessage((message) => {
          if (message?.type === "apply") finish(true);
          else if (message?.type === "cancel") finish(false);
        });
        panel.onDidDispose(() => {
          if (!settled) {
            settled = true;
            resolve(false);
          }
        });
      });
    }
    const capabilityTransferHandlers = createCapabilityTransferHandlers({
      showOpenDialog: (options) => vscode.window.showOpenDialog(options),
      showSaveDialog: (options) => vscode.window.showSaveDialog(options),
      createDefaultUri: (filename) => vscode.Uri.file(path.join(process.cwd(), filename)),
      readTextFile: (uri) => fs.promises.readFile(uri.fsPath, "utf8"),
      writeTextFile: (uri, text) => fs.promises.writeFile(uri.fsPath, text, "utf8"),
      showErrorMessage: (message) => vscode.window.showErrorMessage(message),
      showPreview: showCapabilityImportPreview,
      getModels: () => allModelOptions,
      getDomainTasks: () => [...capabilityDomainNames],
      getCapabilities: getModelCapabilities,
      updateCapabilities: async (capabilities) => {
        await context.globalState.update(MODEL_CAPABILITIES_KEY, capabilities);
        render();
      },
    });
    const tabs = [
      { label: "Global", targetType: "global", targetId: "global" },
      { label: "Workspace", targetType: "workspace", targetId: getWorkspaceKey() },
    ];

    const scopeDrafts = new Map();

    function applySelection(selection, section = activeSection) {
      if (selection?.targetType === "global" || selection?.targetType === "workspace") {
        activeTargetType = selection.targetType;
      }
      setActiveSection(["matrix", "capabilities"].includes(section)
        ? section
        : "matrix");
      if (selection?.capabilityDomain !== undefined) {
        selectedCapabilityDomainFilter = normalizeCapabilityFilterSelections(
          selection.capabilityDomain,
        );
      } else if (selection?.section === "capabilities" && typeof selection?.domain === "string") {
        selectedCapabilityDomainFilter = normalizeCapabilityFilterSelections(selection.domain);
      }
      if (typeof selection?.capabilityProvider === "string") {
        selectedCapabilityProviderFilter = selection.capabilityProvider;
      }
      if (typeof selection?.capabilitySearch === "string") {
        selectedCapabilitySearchFilter = selection.capabilitySearch;
      }
      if (typeof selection?.capabilityMinCredits === "string") {
        selectedCapabilityMinCreditsFilter = selection.capabilityMinCredits;
      }
      if (typeof selection?.capabilityMaxCredits === "string") {
        selectedCapabilityMaxCreditsFilter = selection.capabilityMaxCredits;
      }
      if (selection?.capabilityCreditBasis === "output"
        || selection?.capabilityCreditBasis === "input") {
        selectedCapabilityCreditBasisFilter = selection.capabilityCreditBasis;
      }
      render();
    }

    async function selectModelSettings(selection, section) {
      applySelection(selection, section);
      if (activeSection === "capabilities") render();
    }

    function currentScopeKey() {
      return activeTargetType === "global"
        ? "global"
        : `workspace:${getWorkspaceKey()}`;
    }

    function currentDraft() {
      return draftForScope(activeTargetType);
    }

    function savedScopeDraft(targetType) {
      if (targetType === "global") {
        return {
          domains: { ...policy.domains },
          pins: { ...policy.pins },
          mode: policy.mode ?? "auto",
          disabledModels: policy.disabledModels,
        };
      }
      const workspace = normalizeWorkspaceModelPolicy(workspaceFileState.document);
      return {
        domains: workspace.domains,
        pins: workspace.pins,
        mode: workspace.mode,
        disabledModels: workspace.disabledModels,
      };
    }

    function effectiveDraftDisabledModels(targetType, draft = draftForScope(targetType)) {
      const globalDraft = targetType === "global" ? draft : savedScopeDraft("global");
      return effectiveDisabledModels(
        { disabledModels: globalDraft.disabledModels },
        targetType === "workspace" ? { disabledModels: draft.disabledModels } : null,
      );
    }

    function draftForScope(targetType) {
      const key = targetType === "global" ? "global" : `workspace:${getWorkspaceKey()}`;
      if (!scopeDrafts.has(key)) {
        scopeDrafts.set(key, savedScopeDraft(targetType));
      }
      return scopeDrafts.get(key);
    }

    function assignmentConflicts(draft, targetType = activeTargetType) {
      const disabledModels = effectiveDraftDisabledModels(targetType, draft);
      const conflicts = [];
      const globalDomains = targetType === "workspace"
        ? savedScopeDraft("global").domains
        : {};
      const domains = new Set([
        ...Object.keys(draft.domains),
        ...Object.keys(globalDomains),
      ]);
      for (const domain of domains) {
        const inherited = !Object.hasOwn(draft.domains, domain);
        const candidates = (inherited ? globalDomains[domain] : draft.domains[domain]) ?? [];
        for (const model of candidates) {
          const live = modelInventoryStatus === "loaded" && modelInventorySource === "live";
          const detected = live && allModelOptions.some((candidate) =>
            candidate.id === model.id && candidate.vendor === model.vendor);
          if (!isModelEnabled(model, disabledModels)) {
            conflicts.push({ domain, model, inherited, reason: "disabled-by-policy" });
          } else if (live && !detected) {
            conflicts.push({ domain, model, inherited, reason: "not-in-live-inventory" });
          }
        }
      }
      return conflicts;
    }
    function scopeHasUnsavedChanges(targetType) {
      const key = targetType === "global" ? "global" : `workspace:${getWorkspaceKey()}`;
      const draft = scopeDrafts.get(key);
      if (!draft) return false;
      const saved = savedScopeDraft(targetType);
      return JSON.stringify(draft.domains) !== JSON.stringify(saved.domains)
        || JSON.stringify(draft.pins) !== JSON.stringify(saved.pins)
        || draft.mode !== saved.mode
        || JSON.stringify(draft.disabledModels) !== JSON.stringify(saved.disabledModels);
    }

    function renderWithTiming(stage) {
      const phase = stage === "initial"
        ? "initial Model Policy HTML generation/assignment"
        : "models-populated Model Policy HTML generation/assignment";
      const timer = startModelSettingsTiming(openId, phase, openStartedAt);
      try {
        render(timingEnabled ? stage : null);
      } finally {
        endModelSettingsTiming(timer);
      }
    }

    function render(readinessStage) {
      refreshModelOptions();
      const activeDraft = currentDraft();
      const isWorkspace = activeTargetType === "workspace";
      const mode = activeDraft.mode ?? "auto";
      const isDirty = scopeHasUnsavedChanges(activeTargetType);
      const hasWorkspaceFile = Boolean(workspaceFileState.filePath);
      const hasInventory = available.length > 0;
      const effectiveDisabled = effectiveDraftDisabledModels(activeTargetType, activeDraft);
      const inheritsGlobalEligibility = isWorkspace
        && !Array.isArray(activeDraft.disabledModels);
      const routingHistory = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const modelCapabilities = getModelCapabilities();
      const routableModelIdentities = new Set(autoRoutableModelOptions().map((model) =>
        `${model.vendor}\u0000${model.id}`,
      ));
      const degradedInventory = ["pending", "error"].includes(modelInventoryStatus);
      const fallbackRoutableModelIdentities = new Set(degradedInventory
        ? modelOptions.map((model) => `${model.vendor}\u0000${model.id}`)
        : []);
      const executionProvenModelIdentities = new Set(
        routingHistory.filter((record) => record.resolvedModelVerified === true)
          .map((record) => {
            const vendor = record.requestedModelVendor ?? record.resolvedModelVendor ?? "";
            const id = record.requestedModelVerifiedId || record.requestedModelId;
            return vendor && id ? `${vendor}\u0000${id}` : "";
          })
          .filter(Boolean),
      );
      const globalDraft = isWorkspace ? savedScopeDraft("global") : activeDraft;
      const effectivePolicy = {
        domains: globalDraft.domains,
        pins: globalDraft.pins,
        disabledModels: globalDraft.disabledModels,
        mode: isWorkspace ? policy.mode : mode,
        modes: {
          ...policyModes,
          system: mode,
        },
        workspacePolicy: isWorkspace ? {
          version: POLICY_SCHEMA_VERSION,
          domains: activeDraft.domains,
          pins: activeDraft.pins,
          mode,
          disabledModels: activeDraft.disabledModels,
        } : null,
      };
      const scopeOptions = tabs.map((tab) => {
        const active = tab.targetType === activeTargetType;
        const disabled = tab.targetType === "workspace"
          && !hasWorkspaceFile;
        return `<option value="${tab.targetType}" ${active ? "selected" : ""} ${disabled ? "disabled" : ""}>${tab.label}</option>`;
      }).join("");
      const sortedPolicyDomains = [...domainTabNames]
        .sort((left, right) => left.localeCompare(right));
      const matrixFilterProviders = new Map(allModelOptions
        .filter((model) => typeof model.vendor === "string" && model.vendor.trim())
        .map((model) => {
          const providerId = model.vendor.trim();
          return [providerId, getProviderDisplayName(
            providerId,
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          )];
        }));
      const externalEvaluations = getDomainSuitability().evaluations;
      const domainScoreRecords = getDomainScoreRecords();
      const domainRankings = new Map();
      const qualityEvidence = readQualityEvidence();
      const domainGroups = sortedPolicyDomains.length
        ? sortedPolicyDomains.map((domain) => {
          const domainCard = (() => {
          const target = {
            domain,
            ...(isWorkspace ? { workspaceId: getWorkspaceKey() } : {}),
          };
          const pool = resolveModelCandidatePool(effectivePolicy, target, modelCapabilities);
          const poolCandidates = (pool.candidates ?? []).map((candidate) => {
            const liveModel = allModelOptions.find((model) =>
              model.id === candidate.id && model.vendor === candidate.vendor);
            return {
              ...liveModel,
              ...candidate,
              name: liveModel?.name ?? candidate.name ?? candidate.id,
            };
          });
          poolCandidates.forEach((candidate) => {
            if (typeof candidate.vendor !== "string" || !candidate.vendor.trim()) return;
            const providerId = candidate.vendor.trim();
            if (!matrixFilterProviders.has(providerId)) {
              matrixFilterProviders.set(providerId, getProviderDisplayName(
                providerId,
                context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
              ));
            }
          });
          const routableIdentities = degradedInventory
            ? fallbackRoutableModelIdentities
            : routableModelIdentities;
          const keyOf = (model) => `${model.vendor}\u0000${model.id}`;
          const universe = [...new Map(
            [...modelOptions, ...poolCandidates].map((model) => [keyOf(model), model]),
          ).values()];
          const eligibleCandidates = universe.filter((candidate) =>
            routableIdentities.has(keyOf(candidate))
            && isModelEnabled(candidate, effectiveDisabled));
          const manualPool = pool.configured === true;
          const workspacePin = isWorkspace ? activeDraft.pins[domain] : null;
          const pin = workspacePin ?? globalDraft.pins[domain] ?? null;
          const ranking = orderRoutingCandidates({
            models: eligibleCandidates,
            listed: manualPool ? poolCandidates : [],
            pin,
            domain,
            evaluationRecords: domainScoreRecords,
            qualityEvidence,
          });
          domainRankings.set(domain, ranking.candidates);
          const selectedIdentities = new Set(poolCandidates.map(keyOf));
          const options = modelOptions
            .filter((model) =>
              !selectedIdentities.has(`${model.vendor}\u0000${model.id}`),
            )
            .map((model) =>
              `<option value="${escapeHtml(JSON.stringify([model.vendor, model.id]))}">${escapeHtml(model.name)} (${escapeHtml(model.vendor)})</option>`,
            ).join("");
          const rankedCandidates = ranking.candidates;
          const learningLabel = rankedCandidates.length
            ? rankReasonLabel(rankedCandidates[0].rankReason)
            : modelInventoryStatus === "loading"
              ? "Checking candidate availability"
              : modelInventoryStatus === "pending"
                ? "Live candidate availability pending"
                : modelInventoryStatus === "loaded"
                  ? "No eligible candidates"
                  : "Candidate availability unavailable";
          const displayedIdentities = new Set(rankedCandidates.map(keyOf));
          const excludedCandidates = universe.map((candidate) => ({
            ...candidate,
            learnedQuality: summarizeModelQuality(qualityEvidence, candidate, domain),
          })).filter((candidate) => !displayedIdentities.has(keyOf(candidate))
            && (candidate.learnedQuality.exclusion === "manual"
              || (candidate.learnedQuality.exclusion === "auto"
                && !selectedIdentities.has(keyOf(candidate)))));
          const excludedKeys = new Set(excludedCandidates.map(keyOf));
          const inactiveCandidates = universe.filter((candidate) =>
            !displayedIdentities.has(keyOf(candidate))
            && !excludedKeys.has(keyOf(candidate))
            && (selectedIdentities.has(keyOf(candidate))
              || isModelEnabled(candidate, effectiveDisabled)));
          const candidateStats = new Map(rankedCandidates.map((candidate) => [
            keyOf(candidate),
            candidate,
          ]));
          const rowCandidates = [...rankedCandidates, ...inactiveCandidates];
          const candidateRows = rowCandidates
            .map((candidate) => {
              const identityKey = `${candidate.vendor}\u0000${candidate.id}`;
              const stats = candidateStats.get(identityKey);
              const isRanked = displayedIdentities.has(identityKey);
              const isListed = manualPool && selectedIdentities.has(identityKey);
              const eligibleRank = stats?.rank ?? "";
              const status = !isModelEnabled(candidate, effectiveDisabled)
                ? "Disabled by policy"
                : isRanked && degradedInventory
                    ? `Fallback routable · live inventory ${modelInventoryStatus === "pending" ? "pending" : "rejected"}`
                  : isRanked
                    ? "Live-inventory routable"
                    : modelInventoryStatus === "loading"
                  ? "Checking availability"
                  : modelInventoryStatus === "pending"
                    ? "Not eligible for fallback"
                  : modelInventoryStatus === "error"
                    ? "Not eligible for fallback"
                    : "Not in accepted live inventory";
              const rankLabel = isRanked ? `#${stats.rank} of ${stats.rankOf}` : "Not ranked";
              const evidence = describeDomainEvidence(
                stats ?? summarizeModelEvidence(candidate, domain, domainScoreRecords),
              );
              const learnedText = describeLearnedQuality(
                stats?.learnedQuality
                  ?? summarizeModelQuality(qualityEvidence, candidate, domain),
              );
              const reasonText = isRanked ? rankReasonLabel(stats.rankReason) : "Unavailable";
              const isPinned = pin?.vendor === candidate.vendor && pin?.id === candidate.id;
              const inheritedPin = isPinned && isWorkspace && !workspacePin;
              const identity = escapeHtml(JSON.stringify([candidate.vendor, candidate.id]));
              const displayName = escapeHtml(candidate.name ?? candidate.id);
              const poolIndex = isListed
                ? poolCandidates.findIndex((item) =>
                  item.vendor === candidate.vendor && item.id === candidate.id)
                : -1;
              const liveCandidate = modelInventoryStatus === "loaded"
                && modelInventorySource === "live"
                ? allModelOptions.find((model) =>
                  model.id === candidate.id && model.vendor === candidate.vendor)
                : null;
              const candidateCostProfile = liveCandidate
                ? resolveModelCostProfile(liveCandidate)
                : null;
              const candidateInputCredit = candidateCostProfile?.comparisonEntries.input;
              const candidateOutputCredit = candidateCostProfile?.comparisonEntries.output;
              const matrixInputCredit = candidateInputCredit?.unit === "credits-per-1m-tokens"
                && Number.isFinite(candidateInputCredit.value)
                ? candidateInputCredit.value
                : "";
              const matrixOutputCredit = candidateOutputCredit?.unit === "credits-per-1m-tokens"
                && Number.isFinite(candidateOutputCredit.value)
                ? candidateOutputCredit.value
                : "";
              const matrixInputLabel = formatModelCredit(matrixInputCredit === "" ? null : matrixInputCredit);
              const matrixOutputLabel = formatModelCredit(matrixOutputCredit === "" ? null : matrixOutputCredit);
              const matrixPricing = `<span class="candidate-pricing" aria-label="Model credits per 1 million tokens"><span title="${matrixInputLabel === null ? "Input credit value unavailable" : "Input credits per 1M tokens"}"><b>Input</b> ${matrixInputLabel === null ? `<span class="cost-unavailable" role="img" aria-label="Input credits unavailable">—</span>` : `${escapeHtml(matrixInputLabel)} / 1M`}</span><span title="${matrixOutputLabel === null ? "Output credit value unavailable" : "Output credits per 1M tokens"}"><b>Output</b> ${matrixOutputLabel === null ? `<span class="cost-unavailable" role="img" aria-label="Output credits unavailable">—</span>` : `${escapeHtml(matrixOutputLabel)} / 1M`}</span></span>`;
              const listControls = isListed
                ? `<button class="candidate-move" data-direction="-1" data-domain="${escapeHtml(domain)}" data-model="${identity}" data-pool-index="${poolIndex}" ${poolIndex <= 0 ? "disabled" : ""} aria-label="Move ${displayName} up" title="Move up">↑</button><button class="candidate-move" data-direction="1" data-domain="${escapeHtml(domain)}" data-model="${identity}" data-pool-index="${poolIndex}" ${poolIndex >= poolCandidates.length - 1 ? "disabled" : ""} aria-label="Move ${displayName} down" title="Move down">↓</button><button class="exclude-button candidate-remove" data-domain="${escapeHtml(domain)}" data-model="${identity}" aria-label="Remove ${displayName} from the manual order" title="Remove from manual order"><span class="exclude-icon" aria-hidden="true"></span></button>`
                : `<button class="action candidate-list" data-domain="${escapeHtml(domain)}" data-model="${identity}" aria-label="Add ${displayName} to the manual order">Add to order</button>`;
              const excludeControl = `<button class="action quality-override" data-action="exclude" data-domain="${escapeHtml(domain)}" data-model="${identity}" aria-label="Exclude ${displayName} from ${escapeHtml(domain)} routing">Exclude</button>`;
              return `<li class="priority-item ${isRanked ? "" : "ineligible"}" draggable="${manualPool ? "true" : "false"}" data-matrix-candidate data-task-domain="${escapeHtml(domain)}" data-provider-id="${escapeHtml(candidate.vendor)}" data-provider-name="${escapeHtml(getProviderDisplayName(candidate.vendor, context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {})))}" data-model-name="${displayName}" data-model-id="${escapeHtml(candidate.id)}" data-credit-input="${matrixInputCredit}" data-credit-output="${matrixOutputCredit}" data-original-rank="${isRanked ? eligibleRank : ""}" data-domain="${escapeHtml(domain)}" data-model="${identity}" data-pool-index="${poolIndex}"><span class="priority-number">${isRanked ? eligibleRank : "—"}</span><span class="candidate-info"><strong>${displayName}</strong>${matrixPricing}<span>${escapeHtml(candidate.vendor)} · ${escapeHtml(status)}</span><span class="domain-score">Rank ${escapeHtml(rankLabel)} · ${escapeHtml(evidence)}${isPinned ? ` · <strong>Manual override</strong>` : ""}</span><span class="domain-score">Rank reason: ${escapeHtml(reasonText)} · ${escapeHtml(learnedText)}</span></span><span class="priority-actions">${inheritedPin ? `<span class="muted small">Pinned in Global</span>` : `<button class="action candidate-pin" data-domain="${escapeHtml(domain)}" data-model="${isPinned ? "" : identity}" aria-pressed="${isPinned}" aria-label="${isPinned ? "Unpin" : "Pin"} ${displayName}">${isPinned ? "Unpin" : "Pin"}</button>`}${listControls}${excludeControl}</span></li>`;
            }).join("");
          const excludedRows = excludedCandidates.map((candidate) => {
            const identity = escapeHtml(JSON.stringify([candidate.vendor, candidate.id]));
            const displayName = escapeHtml(candidate.name ?? candidate.id);
            const manual = candidate.learnedQuality.exclusion === "manual";
            return `<li><strong>${displayName}</strong> <span class="muted">${escapeHtml(candidate.vendor)} · ${manual ? "Excluded by you" : "Auto-excluded: fresh low quality"} · ${escapeHtml(describeLearnedQuality(candidate.learnedQuality))}</span> <button class="action quality-override" data-action="restore" data-domain="${escapeHtml(domain)}" data-model="${identity}" aria-label="${manual ? "Restore" : "Reinstate"} ${displayName} for ${escapeHtml(domain)} routing">${manual ? "Restore" : "Reinstate"}</button></li>`;
          }).join("");
          const emptyPoolMessage = rowCandidates.length === 0
            ? `<p class="empty-pool">No candidate models are available for this task. Selected Chat remains available as the non-matrix host route.</p>`
            : modelInventoryStatus === "loading"
              ? `<p class="empty-pool">Checking candidate availability…</p>`
                : modelInventoryStatus === "pending"
                  ? `<p class="empty-pool">Live candidate availability is still pending; eligible fallback candidates remain routable as degraded and unverified identities.</p>`
              : modelInventoryStatus === "error"
                  ? `<p class="empty-pool">Live candidate inventory was rejected; eligible fallback candidates remain routable. Candidates excluded by policy are shown separately.</p>`
                : rankedCandidates.length === 0
                    ? `<p class="empty-pool">No eligible candidates. Disabled, excluded, and absent candidates retain separate reasons; selected Chat remains the non-matrix host route.</p>`
                  : "";
          const poolSource = pool.source === "workspace"
              ? "Workspace manual order"
              : pool.source === "domain"
                ? isWorkspace ? "Inherited Global order" : "Global manual order"
                : "Automatic order";
            return `<section class="domain-pool" data-domain="${escapeHtml(domain)}">
              <div class="section">
                <div class="section-head"><h3>Candidate ranking</h3><span class="muted small">${escapeHtml(poolSource)} · ${escapeHtml(learningLabel)}</span></div>
                ${emptyPoolMessage}
                <ol class="priority-list">${candidateRows || `<li class="empty-list">No candidate models.</li>`}</ol>
                ${excludedRows ? `<h4>Excluded from this domain</h4><ul class="excluded-list">${excludedRows}</ul>` : ""}
              </div>
              <div class="section candidate-add">
                <span class="field-label">Add to manual order</span>
                <select class="matrix-assignment" data-domain="${escapeHtml(domain)}" aria-label="${escapeHtml(`${domain} candidate to add`)}">
                  <option value="">Choose an enabled model…</option>
                  ${options}
                </select>
              </div>
            </section>`;
          })();
          return `<details class="matrix-domain-group" data-domain-group="${escapeHtml(domain)}">
            <summary class="matrix-domain-heading"><span class="matrix-domain-disclosure-icon" aria-hidden="true">▸</span><h2>${escapeHtml(domain)}</h2></summary>
            ${domainCard}
            ${renderDomainSuitability(
              summarizeDomainSuitability(externalEvaluations, domain, { models: allModelOptions }),
              {
                domain,
                escapeHtml,
                getModelName: (result) => allModelOptions.find((model) =>
                  model.id === result.id && model.vendor === result.vendor)?.name ?? result.id,
              },
            )}
          </details>`;
        }).join("")
        : `<p class="notice">No model-policy domains are available.</p>`;
      const fileError = workspaceFileState.error
        ? `<p class="error" role="alert">${escapeHtml(workspaceFileState.error)}</p>`
        : "";
      const fileLabel = isWorkspace
        ? `<p class="file-path">Workspace file: ${escapeHtml(workspaceFileState.filePath ?? "Unavailable")}</p>`
        : "";
      const inventoryMessage = modelInventoryStatus === "loading"
        ? hasInventory
          ? `<p class="inventory-state inventory-loading" role="status"><span class="loading-spinner" aria-hidden="true"></span><span>Refreshing detected Copilot chat models. The saved model inventory remains editable.</span></p>`
          : `<p class="inventory-state inventory-loading" role="status"><span class="loading-spinner" aria-hidden="true"></span><span>Loading detected Copilot chat models…</span></p>`
        : modelInventoryStatus === "pending"
          ? `<p class="inventory-state inventory-loading" role="status"><span class="loading-spinner" aria-hidden="true"></span><span>Checking model availability…</span></p>`
        : modelInventoryStatus === "error"
          ? hasInventory
            ? modelInventorySource === "configured"
              ? `<p class="inventory-state error" role="alert">REJECTED · Live provider inventory unavailable: ${escapeHtml((modelInventoryError ?? "Unknown error").replace(/\.+$/, ""))}. Eligible configured or capability-derived fallback candidates remain routable with explicitly unverified identities; otherwise dispatch uses selected Chat. Use Refresh inventory to retry.</p>`
              : `<p class="inventory-state error" role="alert">REJECTED · Live provider inventory could not be refreshed: ${escapeHtml((modelInventoryError ?? "Unknown error").replace(/\.+$/, ""))}. Saved identities are not live, but eligible configured or capability-derived fallback candidates remain routable with explicitly unverified identities. Use Refresh inventory to retry.</p>`
            : `<p class="inventory-state error" role="alert">REJECTED · Detected models could not be loaded: ${escapeHtml((modelInventoryError ?? "Unknown error").replace(/\.+$/, ""))}. Eligible configured or capability-derived fallback candidates remain routable with explicitly unverified identities; otherwise dispatch uses selected Chat. Use Refresh to retry.</p>`
          : modelInventorySource === "stale" && hasInventory
            ? `<p class="inventory-state" role="status">Showing the last saved model inventory. Refresh to check for provider changes.</p>`
          : allModelOptions.length === 0
            ? `<p class="inventory-state" role="status">No detected chat models. An empty inventory does not imply access or permission; there are currently no models to offer for routing.</p>`
            : "";
      const capabilityDomainOptions = [...capabilityDomainNames]
        .sort((left, right) => left.localeCompare(right))
        .map((domain) => `<option value="${escapeHtml(domain)}">${escapeHtml(domain)}</option>`)
        .join("");
      const capabilityFilterDomainOptions = [
        ...[...capabilityDomainNames]
          .sort((left, right) => left.localeCompare(right))
          .map((domain) => `<option value="${escapeHtml(domain)}" ${selectedCapabilityDomainFilter.includes(domain) ? "selected" : ""}>${escapeHtml(domain)}</option>`),
      ].join("");
      const capabilityDomainChipOptions = [
        `<button type="button" class="capability-chip${selectedCapabilityDomainFilter.length === 0 ? " selected" : ""}" data-domain-chip="" aria-pressed="${selectedCapabilityDomainFilter.length === 0}">All</button>`,
        ...[...capabilityDomainNames]
          .sort((left, right) => left.localeCompare(right))
          .map((domain) => `<button type="button" class="capability-chip${selectedCapabilityDomainFilter.includes(domain) ? " selected" : ""}" data-domain-chip="${escapeHtml(domain)}" aria-pressed="${selectedCapabilityDomainFilter.includes(domain)}">${escapeHtml(domain)}</button>`),
      ].join("");
      const capabilityProviderOptions = [...new Map(
        allModelOptions
          .filter((model) => typeof model.vendor === "string" && model.vendor.trim())
          .map((model) => {
            const providerId = model.vendor.trim();
            return [providerId, getProviderDisplayName(
              providerId,
              context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
            )];
          }),
      ).entries()]
        .sort((left, right) => left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]))
        .map(([providerId, providerName]) =>
          `<option value="${escapeHtml(providerId)}" ${providerId === selectedCapabilityProviderFilter ? "selected" : ""}>${escapeHtml(providerName)}</option>`)
        .join("");
      const matrixProviderOptions = [...matrixFilterProviders.entries()]
        .sort((left, right) =>
          left[1].localeCompare(right[1]) || left[0].localeCompare(right[0]))
        .map(([providerId, providerName]) =>
          `<option value="${escapeHtml(providerId)}">${escapeHtml(providerName)}</option>`)
        .join("");
      const selectedCapabilityCreditBounds = parseCapabilityCreditBounds(
        selectedCapabilityMinCreditsFilter,
        selectedCapabilityMaxCreditsFilter,
      );
      const workspaceEligibility = isWorkspace
        ? `<fieldset class="eligibility-mode" aria-describedby="workspace-enablement-help"><legend>Workspace model enablement</legend><label><input type="radio" name="eligibility-mode" data-eligibility-mode="inherit" ${inheritsGlobalEligibility ? "checked" : ""}> Use Global enabled models</label><label><input type="radio" name="eligibility-mode" data-eligibility-mode="restrict" ${inheritsGlobalEligibility ? "" : "checked"}> Restrict further</label><p id="workspace-enablement-help">Inherited controls are disabled because they follow Global. Choose <strong>Restrict further</strong> to stage additional Workspace disablements. Global disabled models remain unavailable; Workspace may disable additional models.</p></fieldset>`
        : "";
      let totalMatchingModels = 0;
      const capabilityGroups = hasInventory
        ? groupModelsByProvider(allModelOptions).map((group, groupIndex) => {
          let providerMatchingCount = 0;
          const enabledCount = group.members.filter((model) =>
            isModelEnabled(model, effectiveDisabled),
          ).length;
          const hasProvider = group.members.some((model) =>
            typeof model.vendor === "string" && model.vendor.trim(),
          );
          const canEditProvider = hasProvider
            && group.members.every((model) =>
              typeof model.vendor === "string" && model.vendor.trim()
              && (!isWorkspace || !inheritsGlobalEligibility)
              && (!isWorkspace || isModelEnabled(model, savedScopeDraft("global").disabledModels)),
            );
          const providerToggle = hasProvider
            ? `<label class="model-enabled provider-enabled"><input type="checkbox" data-enabled-provider="${escapeHtml(group.name)}" data-indeterminate="${enabledCount > 0 && enabledCount < group.members.length}" aria-label="Enable all models from ${escapeHtml(group.name)}" ${enabledCount === group.members.length ? "checked" : ""} ${canEditProvider ? "" : "disabled"} ${isWorkspace && inheritsGlobalEligibility ? 'title="Inherited from Global. Choose Restrict further to stage provider changes." data-inherited-control="true"' : !canEditProvider ? 'title="One or more models are Globally disabled and cannot be re-enabled in Workspace." data-globally-disabled-control="true"' : ""}><strong>Enabled</strong></label>`
            : "";
          const providerId = typeof group.members[0]?.vendor === "string"
            ? group.members[0].vendor.trim()
            : "";
          const canTransferProvider = providerId.length > 0
            && group.members.every((model) =>
              typeof model.vendor === "string" && model.vendor.trim() === providerId,
            );
          const providerDisplayName = getProviderDisplayName(
            providerId,
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          );
          const providerCount = `<span class="provider-count"><span aria-hidden="true">◉</span> ${enabledCount} of ${group.members.length} enabled</span>`;
          const providerNameControls = canTransferProvider && providerId === "customendpoint"
            ? `<button class="action" data-provider-display-name-edit="${escapeHtml(providerId)}"><span aria-hidden="true">✎</span> Edit name</button>`
            : "";
          const transferControls = canTransferProvider
            ? `<span class="provider-transfer"><button class="action" data-capability-export="${escapeHtml(providerId)}"><span aria-hidden="true">⇧</span> Export</button><button class="action" data-capability-import="${escapeHtml(providerId)}"><span aria-hidden="true">⇩</span> Import</button></span>`
            : "";
          const providerResearchButton = canTransferProvider
            ? `<button class="action provider-research" type="button" data-research-provider="${escapeHtml(providerId)}" aria-label="Research capabilities for ${escapeHtml(providerDisplayName)}"><span aria-hidden="true">⌕</span> Research</button>`
            : "";
          const showCacheColumns = group.members.some((model) => {
            const profile = resolveModelCostProfile(model);
            return profile.cacheRead !== null || profile.cacheWrite !== null;
          });
          const showLongContextColumn = group.members.some((model) =>
            resolveModelCostProfile(model).longContext !== null,
          );
          const models = group.members.map((model, originalIndex) => {
            const enabled = isModelEnabled(model, effectiveDisabled);
            const modelHasProvider = typeof model.vendor === "string" && model.vendor.trim();
            const canEditEnabled = (!isWorkspace || !inheritsGlobalEligibility)
              && (!isWorkspace || isModelEnabled(model, savedScopeDraft("global").disabledModels))
              && Boolean(modelHasProvider);
            const declared = modelCapabilities
              .map((capability, index) => ({ capability, index }))
              .filter(({ capability }) =>
                capability.id === model.id && capability.vendor === model.vendor,
              );
            const declarations = declared.map(({ capability, index }) => `
              <div class="capability-row" data-capability-row="${index}">
                <span>Good at</span>
                <select data-cap-domain="${index}" aria-label="Capability domain for ${escapeHtml(model.name)}">
                  ${[...capabilityDomainNames].sort((a, b) => a.localeCompare(b)).map((domain) =>
              `<option value="${escapeHtml(domain)}" ${domain === capability.domain ? "selected" : ""}>${escapeHtml(domain)}</option>`,
            ).join("")}
                </select>
                <button class="action capability-update" data-index="${index}">Update</button>
                <button class="action capability-delete" data-index="${index}">Delete</button>
              </div>`).join("");
            const declarationSummary = declared.map(({ capability }) => {
              const ranked = domainRankings.get(capability.domain)?.find((entry) =>
                entry.id === model.id && entry.vendor === model.vendor);
              const summary = ranked
                ?? summarizeModelEvidence(model, capability.domain, domainScoreRecords);
              const rankLabel = ranked ? `#${ranked.rank} of ${ranked.rankOf}` : "Not ranked";
              const detail = `Rank ${rankLabel} · ${describeDomainEvidence(summary)}${ranked?.manualOverride ? " · Manual override" : ""}`;
                const scoreUnavailable = summary.qualityScore === null
                  || summary.qualityScore === undefined;
                const scoreLabel = scoreUnavailable
                  ? `Score unavailable (evidence ${summary.evidenceState ?? "unavailable"})`
                  : `Score ${summary.qualityScore}/100`;
                const confidenceLabel = summary.confidence === null
                  || summary.confidence === undefined
                  ? "Confidence none"
                  : `Confidence ${summary.confidence}`;
                const costLabel = summary.costUsd === null
                  || summary.costUsd === undefined
                  ? "Cost unavailable"
                  : `Cost $${Number(summary.costUsd.toFixed(6))}`;
                const latencyLabel = summary.latencyMs === null
                  || summary.latencyMs === undefined
                  ? "Latency unavailable"
                  : `Latency ${summary.latencyMs} ms`;
                const costProfile = resolveModelCostProfile(model);
                const liveCreditBasis = modelInventoryStatus === "loaded"
                  && modelInventorySource === "live";
                const inputCredits = liveCreditBasis
                  && costProfile.comparisonEntries.input.unit === "credits-per-1m-tokens"
                  && Number.isFinite(costProfile.comparisonEntries.input.value)
                  ? costProfile.comparisonEntries.input.value
                  : null;
                const outputCredits = liveCreditBasis
                  && costProfile.comparisonEntries.output.unit === "credits-per-1m-tokens"
                  && Number.isFinite(costProfile.comparisonEntries.output.value)
                  ? costProfile.comparisonEntries.output.value
                  : null;
                const refreshedCostLabel = inputCredits !== null || outputCredits !== null
                  ? `Credits${inputCredits !== null ? ` · input ${inputCredits}` : ""}${outputCredits !== null ? ` · output ${outputCredits}` : ""}`
                  : costLabel;
                const scoreValue = Number.isFinite(summary.qualityScore)
                  ? summary.qualityScore
                  : null;
                const confidenceValue = Number.isFinite(summary.confidence)
                  ? summary.confidence
                  : null;
                const rankTone = ranked
                  ? ranked.rank <= Math.max(1, Math.ceil(ranked.rankOf * 0.33))
                    ? "good"
                    : ranked.rank <= Math.ceil(ranked.rankOf * 0.66)
                      ? "medium"
                      : "low"
                  : "none";
                const scoreTone = scoreValue === null
                  ? "none"
                  : scoreValue >= 80
                    ? "good"
                    : scoreValue >= 60
                      ? "medium"
                      : "low";
                const confidenceTone = confidenceValue === null
                  ? "none"
                  : confidenceValue >= 0.8
                    ? "good"
                    : confidenceValue >= 0.7
                      ? "medium"
                      : "low";
                const rankChip = ranked
                    ? `<span class="fact-chip capability-rank-chip tone-${rankTone}" title="${escapeHtml(`Rank ${rankLabel}`)}" aria-label="${escapeHtml(`Rank ${rankLabel}`)}"><span class="fact-chip-dot" aria-hidden="true"></span>${escapeHtml(rankLabel)}</span>`
                    : `<span class="fact-chip capability-rank-chip tone-none" title="${escapeHtml(detail)}" aria-label="${escapeHtml(detail)}"><span class="fact-chip-dot" aria-hidden="true"></span>Not ranked</span>`;
                const status = ranked || !scoreUnavailable
                    ? `<span class="fact-chip capability-score-chip tone-${scoreTone}" title="${escapeHtml(scoreLabel)}" aria-label="${escapeHtml(scoreLabel)}"><span class="fact-chip-dot" aria-hidden="true"></span><span aria-hidden="true">${scoreUnavailable ? "⚠" : "✓"}</span></span>`
                    : `<span class="fact-chip capability-score-chip capability-rank-warning tone-none" tabindex="0" role="img" aria-label="${escapeHtml(scoreLabel)}" title="${escapeHtml(scoreLabel)}"><span class="fact-chip-dot" aria-hidden="true"></span><span aria-hidden="true">⚠</span></span>`;
                  const confidenceChip = `<span class="fact-chip capability-confidence-chip tone-${confidenceTone}" title="${escapeHtml(confidenceLabel)}" aria-label="${escapeHtml(confidenceLabel)}"><span class="fact-chip-dot" aria-hidden="true"></span><span aria-hidden="true">◉</span></span>`;
                  const costChip = `<span class="fact-chip capability-cost-chip tone-${inputCredits !== null || outputCredits !== null ? "good" : "none"}" title="${escapeHtml(refreshedCostLabel)}" aria-label="${escapeHtml(refreshedCostLabel)}"><span class="fact-chip-dot" aria-hidden="true"></span><span aria-hidden="true">$</span></span>`;
                  const latencyChip = summary.latencyMs === null
                    || summary.latencyMs === undefined
                    ? ""
                    : `<span class="fact-chip capability-latency-chip tone-medium" title="${escapeHtml(latencyLabel)}" aria-label="${escapeHtml(latencyLabel)}"><span class="fact-chip-dot" aria-hidden="true"></span><span aria-hidden="true">◷</span></span>`;
                const overrideChip = ranked?.manualOverride
                  ? `<span class="fact-chip capability-override-chip" title="Manual override" aria-label="Manual override"><span aria-hidden="true">★</span></span>`
                  : "";
                return `<div class="domain-score"><span class="pill capability">${escapeHtml(capability.domain)}</span>${rankChip}${status}${confidenceChip}${costChip}${latencyChip}${overrideChip}<span class="capability-rank-tooltip" aria-hidden="true">${escapeHtml(detail)}</span></div>`;
            }).join("");
            const declarationChips = declared.length
              ? `<div class="capability-card-chips">${declarationSummary}</div>`
              : `<span class="unknown-capability">Unknown · no capabilities declared.</span>`;
            const executionProven = executionProvenModelIdentities.has(
              `${model.vendor}\u0000${model.id}`,
            );
            const liveDetected = modelInventoryStatus === "loaded"
              && modelInventorySource === "live";
            const runtimePresentation = modelRoutingPresentationState({
              inventoryStatus: modelInventoryStatus,
              candidateCount: 1,
              eligibleCandidateCount: enabled ? 1 : 0,
              disabled: !enabled,
              liveDetected,
              modelRoutable: degradedInventory && enabled,
              executionProven,
            });
            const runtimeStatus = runtimeStatusPresentation(runtimePresentation);
            const enabledStatus = modelInventorySource === "configured"
              ? enabled
                ? "Enabled in routing policy · configured identity remains eligible for fallback evaluation"
                : "Disabled in routing policy · excluded independently of inventory"
              : enabled
              ? "Enabled in routing policy · availability and execution evidence are shown separately"
              : "Disabled in routing policy · excluded independently of inventory";
            const costProfile = resolveModelCostProfile(model);
            model.costProfile = costProfile;
            const inputCreditEntry = costProfile.comparisonEntries.input;
            const outputCreditEntry = costProfile.comparisonEntries.output;
            const validLiveCreditBasis = modelInventoryStatus === "loaded"
              && modelInventorySource === "live";
            const inputCredit = validLiveCreditBasis
              && inputCreditEntry.unit === "credits-per-1m-tokens"
              && Number.isFinite(inputCreditEntry.value) ? inputCreditEntry.value : null;
            const outputCredit = validLiveCreditBasis
              && outputCreditEntry.unit === "credits-per-1m-tokens"
              && Number.isFinite(outputCreditEntry.value) ? outputCreditEntry.value : null;
            const providerIdForFilter = typeof model.vendor === "string" ? model.vendor.trim() : "";
            const searchHaystack = [
              model.name,
              model.id,
              model.vendor,
              providerDisplayName,
            ].filter(Boolean).join(" ").toLowerCase();
            const matchesSearch = !selectedCapabilitySearchFilter
              || searchHaystack.includes(selectedCapabilitySearchFilter.trim().toLowerCase());
            const matchesProvider = !selectedCapabilityProviderFilter
              || providerIdForFilter === selectedCapabilityProviderFilter;
            const matchesDomain = matchesCapabilityFacets(
              declared.map(({ capability }) => capability),
              selectedCapabilityDomainFilter,
            );
            const matchesCredits = matchesCapabilityCreditBounds(
              inputCredit,
              outputCredit,
              selectedCapabilityCreditBounds,
              selectedCapabilityCreditBasisFilter,
            );
            const matchesFilter = matchesSearch && matchesProvider
              && matchesDomain && matchesCredits;
            if (matchesFilter) {
              providerMatchingCount++;
              totalMatchingModels++;
            }
            const capabilitiesPayload = escapeHtml(JSON.stringify(
              declared.map(({ capability }) => ({ domain: capability.domain }))
            ));
            const declaredSort = declared.map(({ capability }) =>
              capability.domain).join(" ").toLowerCase();
            return `<article class="capability-model-card" role="listitem" data-provider-model data-provider-id="${escapeHtml(providerIdForFilter)}" data-provider-name="${escapeHtml(providerDisplayName)}" data-model-name="${escapeHtml(model.name)}" data-model-id="${escapeHtml(model.id)}" data-capabilities="${capabilitiesPayload}" data-credit-input="${inputCredit === null ? "" : inputCredit}" data-credit-output="${outputCredit === null ? "" : outputCredit}" data-original-index="${originalIndex}" data-sort-model="${escapeHtml(model.name)}" data-sort-enabled="${enabled ? "1" : "0"}" data-sort-declared="${escapeHtml(declaredSort)}" data-sort-input="${costProfile.input === null ? "" : costProfile.input}" data-sort-output="${costProfile.output === null ? "" : costProfile.output}" data-sort-cache-read="${costProfile.cacheRead === null ? "" : costProfile.cacheRead}" data-sort-cache-write="${costProfile.cacheWrite === null ? "" : costProfile.cacheWrite}" data-sort-long-context="${costProfile.longContext === null ? "" : costProfile.longContext}" data-sort-runtime="${escapeHtml(runtimeStatus.label)}"${matchesFilter ? "" : " hidden"}>
              <header class="capability-card-header">
                <div class="capability-card-identity">
                  <h3 class="model-name">${escapeHtml(model.name)}</h3>
                  <p class="model-meta">${modelHasProvider
                    ? `${escapeHtml(model.vendor)} · ${escapeHtml(model.id)}${modelInventorySource === "configured" ? " · Configured/saved" : ""}`
                    : `Provider metadata unavailable · ${escapeHtml(model.id)}`}</p>
                </div>
                <label class="model-enabled"><input type="checkbox" data-enabled-model data-model-id="${escapeHtml(model.id)}" data-model-vendor="${escapeHtml(model.vendor ?? "")}" aria-label="Enable ${escapeHtml(model.name)} in Chat policy" ${enabled ? "checked" : ""} ${canEditEnabled ? "" : "disabled"} ${isWorkspace && inheritsGlobalEligibility ? 'title="Inherited from Global. Choose Restrict further to stage model changes." data-inherited-control="true"' : isWorkspace && !isModelEnabled(model, savedScopeDraft("global").disabledModels) ? 'title="Globally disabled and cannot be re-enabled in Workspace." data-globally-disabled-control="true"' : ""}>Enabled</label>
              </header>
              <small class="model-enabled-status">${escapeHtml(enabledStatus)}</small>
              <div class="capability-card-declarations">
                ${declarationChips}
                ${renderModelSuitability(externalEvaluations, model, { escapeHtml })}
                <details class="capability-editor" data-capability-editor="${escapeHtml(`${model.vendor ?? ""}/${model.id}`)}"><summary><span aria-hidden="true">✎</span> Edit declarations</summary><div class="capability-model">
                ${declarations || `<p class="unknown-capability">No declarations to edit.</p>`}
                <div class="capability-add-row">
                  <select data-add-domain="${escapeHtml(model.vendor ?? "")}/${escapeHtml(model.id)}" aria-label="New capability domain for ${escapeHtml(model.name)}">
                    <option value="">Choose domain…</option>${capabilityDomainOptions}
                  </select>
                  <button class="action capability-add" data-model-id="${escapeHtml(model.id)}" data-model-vendor="${escapeHtml(model.vendor ?? "")}" ${modelHasProvider ? "" : "disabled"}>Add capability</button>
                </div>
              </div></details>
              </div>
              <dl class="capability-card-metrics">
                <div><dt>Input / 1M</dt><dd><span class="cost-value cost-input">${formatModelCredit(inputCredit) ?? "—"}</span></dd></div>
                <div><dt>Output / 1M</dt><dd><span class="cost-value cost-output">${formatModelCredit(outputCredit) ?? "—"}</span></dd></div>
              ${showCacheColumns
                ? `<div><dt>Cache read / 1M</dt><dd><span class="cost-value cost-cache-read">${costProfile.cacheRead === null ? "—" : costProfile.cacheRead.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></dd></div>
                   <div><dt>Cache write / 1M</dt><dd><span class="cost-value cost-cache-write">${costProfile.cacheWrite === null ? "—" : costProfile.cacheWrite.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></dd></div>`
                : ""}
              ${showLongContextColumn
                ? `<div><dt>Long context / 1M</dt><dd><span class="cost-value cost-long-context">${costProfile.longContext === null ? "—" : costProfile.longContext.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></dd></div>`
                : ""}
                <div><dt>Runtime</dt><dd><span class="runtime-status runtime-${runtimeStatus.tone}" data-runtime-status="${runtimeStatus.code}" role="img" aria-label="${escapeHtml(runtimeStatus.label)}" title="${escapeHtml(runtimeStatus.label)}"></span> <span class="runtime-status-label">${escapeHtml(runtimeStatus.label)}</span></dd></div>
              </dl>
            </article>`;
          }).join("");
          const isProviderHidden = (Boolean(selectedCapabilitySearchFilter)
            || Boolean(selectedCapabilityProviderFilter)
            || selectedCapabilityDomainFilter.length > 0
            || selectedCapabilityCreditBounds.active) && providerMatchingCount === 0;
          const modelListId = `capability-models-${groupIndex}`;
          return `<section class="provider-group capability-provider"${isProviderHidden ? " hidden" : ""}><details data-provider-details="${escapeHtml(providerId || group.name)}"><summary class="provider-disclosure"><span class="provider-disclosure-icon" aria-hidden="true">▸</span><span>${escapeHtml(providerDisplayName)}</span><small>Vendor ID: ${escapeHtml(providerId || group.name)}</small></summary><div class="capability-model-list" id="${modelListId}"><div class="capability-card-grid" role="list" aria-label="Models from ${escapeHtml(providerDisplayName)}">${models}</div></div></details><div class="provider-actions">${providerCount}${providerResearchButton}${providerToggle ? ` ${providerToggle}` : ""}${providerNameControls ? ` ${providerNameControls}` : ""}${transferControls ? ` ${transferControls}` : ""}</div></section>`;
        }).join("")
        : "";
      const capabilitySortOptions = [
        ["model", "Model"],
        ["enabled", "Enabled"],
        ["declared", "Declared capabilities"],
        ["input", "Input credits"],
        ["output", "Output credits"],
        ...(allModelOptions.some((model) => resolveModelCostProfile(model).cacheRead !== null)
          ? [["cacheRead", "Cache read credits"]]
          : []),
        ...(allModelOptions.some((model) => resolveModelCostProfile(model).cacheWrite !== null)
          ? [["cacheWrite", "Cache write credits"]]
          : []),
        ...(allModelOptions.some((model) => resolveModelCostProfile(model).longContext !== null)
          ? [["longContext", "Long context credits"]]
          : []),
        ["runtime", "Runtime"],
      ];
      const capabilitySortControls = allModelOptions.length
        ? `<div class="capability-sort-bar">
            <label class="capability-sort-field"><span class="field-label">Sort within each provider</span><select id="capability-sort" aria-label="Sort models within each provider"><option value="">Default order</option>${capabilitySortOptions.map(([value, label]) => `<option value="${value}">${label}</option>`).join("")}</select></label>
            <button class="action" id="capability-sort-direction" type="button" aria-label="Sort direction" disabled>Ascending ↑</button>
            <span class="muted small" id="capability-sort-status" role="status" aria-live="polite">Default inventory order</span>
          </div>`
        : "";
      const capabilityPage = `<section class="view-page">
        <div class="page-head"><div><h1>Capabilities</h1></div></div>
        <div class="capability-research">
          <button class="action primary" id="research-model-capabilities" aria-label="Research all capabilities"><span class="research-icon" aria-hidden="true"></span>Research all</button>
          <button class="action" id="refresh-models" ${modelInventoryStatus === "loading" ? "disabled" : ""}>Refresh inventory</button>
          <button class="action" id="clear-all-capabilities" ${modelCapabilities.length === 0 ? "disabled" : ""}>Clear declarations</button>
          <button class="action toolbar-end" id="researcher-settings">Research settings</button>
        </div>
        <div class="capability-filter-toolbar" role="search" aria-label="Filter capabilities">
          <div class="capability-search-row">
            <label class="capability-search"><span class="field-label">Search</span><input type="search" id="capability-filter-search" value="${escapeHtml(selectedCapabilitySearchFilter)}" placeholder="Search models or providers" aria-label="Search capability models"></label>
            <label class="capability-provider-filter"><span class="field-label">Provider</span><select id="capability-filter-provider" aria-label="Filter models by provider" ${modelInventoryStatus === "loading" ? "disabled" : ""}><option value="">All providers</option>${capabilityProviderOptions}</select></label>
            <fieldset class="capability-credit-basis"><legend class="field-label">Credit basis</legend><div class="capability-credit-basis-options"><label><input type="radio" name="capability-credit-basis" data-credit-basis="input" value="input" ${selectedCapabilityCreditBasisFilter === "input" ? "checked" : ""}>Input</label><label><input type="radio" name="capability-credit-basis" data-credit-basis="output" value="output" ${selectedCapabilityCreditBasisFilter === "output" ? "checked" : ""}>Output</label></div></fieldset>
            <label class="capability-credit-filter"><span class="field-label">Min credits</span><input type="number" min="0" step="any" inputmode="decimal" id="capability-filter-min-credits" value="${escapeHtml(selectedCapabilityMinCreditsFilter)}" aria-label="Minimum ${selectedCapabilityCreditBasisFilter} credits" aria-describedby="capability-credit-filter-error" aria-invalid="${selectedCapabilityCreditBounds.error ? "true" : "false"}"></label>
            <label class="capability-credit-filter"><span class="field-label">Max credits</span><input type="number" min="0" step="any" inputmode="decimal" id="capability-filter-max-credits" value="${escapeHtml(selectedCapabilityMaxCreditsFilter)}" aria-label="Maximum ${selectedCapabilityCreditBasisFilter} credits" aria-describedby="capability-credit-filter-error" aria-invalid="${selectedCapabilityCreditBounds.error ? "true" : "false"}"></label>
            <span class="result-count" id="capability-result-count" role="status" aria-live="polite">${totalMatchingModels} ${totalMatchingModels === 1 ? "result" : "results"}</span>
          </div>
          <details class="capability-filter-details" id="capability-filter-details" open>
            <summary>Filters <span class="active-filter-count" id="active-filter-count">${([selectedCapabilitySearchFilter, selectedCapabilityProviderFilter, selectedCapabilityDomainFilter.length, selectedCapabilityMinCreditsFilter, selectedCapabilityMaxCreditsFilter, selectedCapabilityCreditBasisFilter === "output"].filter(Boolean).length)}</span></summary>
            <div class="capability-filter-fields">
              <fieldset class="capability-chip-filter"><legend>Task domain</legend><div class="capability-chip-group" aria-label="Task domain choices">${capabilityDomainChipOptions}</div><select hidden multiple id="capability-filter-domain" aria-label="Filter models by task domain" ${modelInventoryStatus === "loading" ? "disabled" : ""}>${capabilityFilterDomainOptions}</select></fieldset>
              <button class="action" id="clear-capability-filters" type="button" ${!selectedCapabilitySearchFilter && !selectedCapabilityProviderFilter && selectedCapabilityDomainFilter.length === 0 && !selectedCapabilityMinCreditsFilter && !selectedCapabilityMaxCreditsFilter && selectedCapabilityCreditBasisFilter === "input" ? "disabled" : ""}>Clear all</button>
              <p class="capability-credit-filter-error" id="capability-credit-filter-error" role="alert"${selectedCapabilityCreditBounds.error ? "" : " hidden"}>${escapeHtml(selectedCapabilityCreditBounds.error)}</p>
            </div>
          </details>
        </div>
        <div class="capability-filter-summary">
          <div class="active-filter-chips" id="active-filter-chips" aria-label="Active filters">
            ${selectedCapabilitySearchFilter ? `<button class="filter-chip" type="button" data-clear-filter="search" aria-label="Remove search filter ${escapeHtml(selectedCapabilitySearchFilter)}">Search: ${escapeHtml(selectedCapabilitySearchFilter)} <span aria-hidden="true">×</span></button>` : ""}
            ${selectedCapabilityProviderFilter ? `<button class="filter-chip" type="button" data-clear-filter="provider" aria-label="Remove provider filter">${escapeHtml(getProviderDisplayName(selectedCapabilityProviderFilter, context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {})))} <span aria-hidden="true">×</span></button>` : ""}
            ${selectedCapabilityDomainFilter.length ? `<button class="filter-chip" type="button" data-clear-filter="domain" aria-label="Remove task domain filters">Task domain: ${escapeHtml(selectedCapabilityDomainFilter.join(", "))} <span aria-hidden="true">×</span></button>` : ""}
            ${selectedCapabilityMinCreditsFilter ? `<button class="filter-chip" type="button" data-clear-filter="minCredits" aria-label="Remove minimum credits filter">Min credits: ${escapeHtml(selectedCapabilityMinCreditsFilter)} <span aria-hidden="true">×</span></button>` : ""}
            ${selectedCapabilityMaxCreditsFilter ? `<button class="filter-chip" type="button" data-clear-filter="maxCredits" aria-label="Remove maximum credits filter">Max credits: ${escapeHtml(selectedCapabilityMaxCreditsFilter)} <span aria-hidden="true">×</span></button>` : ""}
            ${selectedCapabilityCreditBasisFilter === "output" ? `<button class="filter-chip" type="button" data-clear-filter="creditBasis" aria-label="Reset credit basis to input">Credit basis: Output <span aria-hidden="true">×</span></button>` : ""}
          </div>
        </div>
        ${capabilitySortControls}
        ${fileLabel}
        ${workspaceEligibility}
        ${inventoryMessage}
        ${modelInventoryStatus === "loaded" && allModelOptions.length > 0 && modelCapabilities.length === 0
          ? `<p class="unknown-capability">No model capabilities declared. All model/domain suitability is currently unknown.</p>`
          : ""}
        <p class="notice" id="capability-filter-empty"${totalMatchingModels === 0 && (selectedCapabilitySearchFilter || selectedCapabilityProviderFilter || selectedCapabilityDomainFilter.length || selectedCapabilityCreditBounds.active) ? "" : " hidden"}>No models match the selected filters.</p>
        ${capabilityGroups}
        <div class="actions">
          <button class="action primary" id="save" ${isDirty && !(isWorkspace && (!hasWorkspaceFile || workspaceFileState.error)) ? "" : "disabled"}>Save</button>
          <button class="action" id="discard" ${isDirty ? "" : "disabled"}>Discard</button>
          <span class="muted small">${isDirty ? "Unsaved enablement changes" : "No unsaved changes"}</span>
        </div>
      </section>`;
      const matrixPage = `<section class="view-page">
        <div class="page-head matrix-head"><h1>Routing Matrix</h1>
          <div class="routing-controls"><label for="routing-enabled">Routing Matrix ${isWorkspace ? "Workspace override" : "Global default"}</label>
            <select id="routing-enabled" ${isWorkspace && (!hasWorkspaceFile || workspaceFileState.error) ? "disabled" : ""}>
              ${isWorkspace ? `<option value="inherit" ${workspaceFileState.document.enabled === undefined ? "selected" : ""}>Inherit Global</option>` : ""}
              <option value="on" ${(isWorkspace ? workspaceFileState.document.enabled === true : policy.enabled !== false) ? "selected" : ""}>On</option>
              <option value="off" ${(isWorkspace ? workspaceFileState.document.enabled === false : policy.enabled === false) ? "selected" : ""}>Off</option>
            </select>
          </div>
        </div>
        <div class="routing-status">${isWorkspace
          ? "Workspace override: " + (workspaceFileState.document.enabled === undefined ? "Inherit Global" : workspaceFileState.document.enabled ? "On" : "Off")
          : "Global default: " + (policy.enabled === false ? "Off" : "On")}
          ${isWorkspace ? " · Workspace effective: " + (workspaceFileState.document.enabled === undefined
          ? (policy.enabled === false ? "Off" : "On")
          : workspaceFileState.document.enabled ? "On" : "Off") : ""} · Saved immediately.</div>
        <div class="capability-filter-toolbar matrix-filter-toolbar" role="search" aria-label="Filter routing matrix candidates">
          <div class="capability-search-row">
            <label class="capability-search"><span class="field-label">Search</span><input type="search" id="matrix-filter-search" placeholder="Search models or providers" aria-label="Search routing matrix models"></label>
            <label class="capability-provider-filter"><span class="field-label">Provider</span><select id="matrix-filter-provider" aria-label="Filter routing matrix candidates by provider"><option value="">All providers</option>${matrixProviderOptions}</select></label>
            <fieldset class="capability-credit-basis"><legend class="field-label">Credit basis</legend><div class="capability-credit-basis-options"><label><input type="radio" name="matrix-credit-basis" data-matrix-credit-basis="input" value="input" checked>Input</label><label><input type="radio" name="matrix-credit-basis" data-matrix-credit-basis="output" value="output">Output</label></div></fieldset>
            <label class="capability-credit-filter"><span class="field-label">Min credits</span><input type="number" min="0" step="any" inputmode="decimal" id="matrix-filter-min-credits" aria-label="Minimum input credits" aria-describedby="matrix-credit-filter-error" aria-invalid="false"></label>
            <label class="capability-credit-filter"><span class="field-label">Max credits</span><input type="number" min="0" step="any" inputmode="decimal" id="matrix-filter-max-credits" aria-label="Maximum input credits" aria-describedby="matrix-credit-filter-error" aria-invalid="false"></label>
            <span class="result-count" id="matrix-result-count" role="status" aria-live="polite">0 results</span>
          </div>
          <details class="capability-filter-details" id="matrix-filter-details" open>
            <summary>Filters <span class="active-filter-count" id="matrix-active-filter-count">0</span></summary>
            <div class="capability-filter-fields">
              <fieldset class="capability-chip-filter"><legend>Task domain</legend><div class="capability-chip-group" aria-label="Routing matrix task domain choices"><button type="button" class="capability-chip selected" data-matrix-domain-chip="" aria-pressed="true">All</button>${[...capabilityDomainNames].sort((left, right) => left.localeCompare(right)).map((domain) => `<button type="button" class="capability-chip" data-matrix-domain-chip="${escapeHtml(domain)}" aria-pressed="false">${escapeHtml(domain)}</button>`).join("")}</div><select hidden multiple id="matrix-filter-domain" aria-label="Filter routing matrix candidates by task domain">${capabilityDomainOptions}</select></fieldset>
              <button class="action" id="clear-matrix-filters" type="button" disabled>Clear all</button>
              <p class="capability-credit-filter-error" id="matrix-credit-filter-error" role="alert" hidden></p>
            </div>
          </details>
        </div>
        <div class="capability-filter-summary matrix-filter-summary">
          <div class="active-filter-chips" id="matrix-active-filter-chips" aria-label="Active routing matrix filters"></div>
        </div>
        <p class="notice" id="matrix-filter-empty" hidden>No candidates match the selected filters.</p>
        <div class="toolbar">
          <button class="action toolbar-end" id="refresh-routing-models" ${modelInventoryStatus === "loading" ? "disabled" : ""}>Refresh inventory</button>
        </div>
        ${fileLabel}
        ${inventoryMessage}
        <div class="matrix-domain-stack">${domainGroups}</div>
        <div class="actions">
          <button class="action primary" id="save" ${isDirty && !(isWorkspace && (!hasWorkspaceFile || workspaceFileState.error)) ? "" : "disabled"}>Save</button>
          <button class="action" id="discard" ${isDirty ? "" : "disabled"}>Discard</button>
          <button class="action" id="reset">Reset</button>
          <span class="muted small">${isDirty ? "Unsaved changes" : "No unsaved changes"}</span>
        </div>
      </section>`;
      panel.webview.html = `<!doctype html>
        <html><head><style>
          :root { color-scheme: light dark; --surface: var(--vscode-editor-background); --raised: var(--vscode-editorWidget-background); --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --accent: var(--vscode-focusBorder); --button: var(--vscode-button-background); --button-text: var(--vscode-button-foreground); --secondary: var(--vscode-button-secondaryBackground); --secondary-text: var(--vscode-button-secondaryForeground); }
          * { box-sizing: border-box; }
          body { margin: 0; color: var(--vscode-foreground); background: var(--surface); font: 13px/1.45 var(--vscode-font-family); }
          button, select, input { font: inherit; }
          button, select { min-height: 30px; padding: 5px 9px; border: 1px solid var(--border); border-radius: 3px; color: inherit; background: var(--raised); }
          button { cursor: pointer; } button:hover { border-color: var(--accent); } button:focus-visible, select:focus-visible, input:focus-visible { outline: 1px solid var(--accent); outline-offset: 1px; }
          button:disabled { opacity: .55; cursor: default; } input { accent-color: var(--accent); }
          .topbar { display: flex; align-items: center; justify-content: space-between; gap: 12px; min-height: 48px; padding: 8px 20px; border-bottom: 1px solid var(--border); }
          .crumb, .muted, .subtle, .field-label, .file-path, .scope-note, .inventory-state, .evidence-mode, .policy-status { color: var(--muted); }
          .scope { display: flex; align-items: center; gap: 8px; } .scope select { min-width: 130px; }
          .page { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
          h1 { margin: 0 0 4px; font-size: 21px; font-weight: 600; } h2 { margin: 0; font-size: 15px; } h3 { margin: 0; font-size: 13px; }
          p { margin: 5px 0; } .small, .provider-count, .policy-status { font-size: 11px; }
          .page-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 16px; margin-bottom: 18px; }
          .subtle { max-width: 760px; } .status-line { display: flex; align-items: center; gap: 7px; color: var(--muted); white-space: nowrap; }
          .dot { width: 8px; height: 8px; border-radius: 50%; background: var(--vscode-editorWarning-foreground); }
          .toolbar, .actions, .capability-research { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin: 16px 0; }
          .capability-filter-toolbar { display: grid; gap: 8px 12px; margin: 16px 0 8px; }
          .capability-search-row { display: grid; grid-template-columns: minmax(180px, 1fr) minmax(150px, 0.6fr) auto 112px 112px auto; align-items: end; gap: 12px; }
          .capability-search { display: grid; gap: 4px; min-width: 0; }
          .capability-provider-filter, .capability-credit-filter { display: grid; gap: 4px; min-width: 0; }
          .capability-provider-filter select { width: 100%; min-width: 150px; }
          .capability-credit-filter input { width: 112px; min-height: 30px; }
          .capability-credit-basis { min-width: 0; margin: 0; padding: 0; border: 0; }
          .capability-credit-basis legend { margin-bottom: 4px; }
          .capability-credit-basis-options { display: flex; align-items: center; min-height: 30px; padding: 4px 7px; border: 1px solid var(--vscode-dropdown-border); border-radius: 3px; background: var(--vscode-dropdown-background); }
          .capability-credit-basis-options label { display: inline-flex; align-items: center; gap: 4px; white-space: nowrap; margin-right: 8px; }
          .capability-credit-basis-options label:last-child { margin-right: 0; }
          .capability-search-row .result-count { align-self: end; white-space: nowrap; margin-bottom: 7px; }
          .capability-search input { width: 100%; min-height: 30px; padding: 5px 9px; border: 1px solid var(--vscode-dropdown-border); border-radius: 3px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); }
          .capability-filter-details { min-width: 0; }
          .capability-filter-details > summary { display: none; }
          .capability-filter-fields { display: flex; align-items: end; flex-wrap: wrap; gap: 10px 12px; }
          .capability-filter-fields label { display: grid; gap: 4px; }
          .capability-filter-fields select { max-width: 180px; }
          .capability-chip-filter { min-width: 0; margin: 0; padding: 0; border: 0; }
          .capability-chip-filter legend { margin-bottom: 4px; font-size: 12px; }
          .capability-chip-group { display: flex; flex-wrap: wrap; gap: 5px; }
          .capability-chip { min-height: 28px; padding: 4px 9px; border: 1px solid var(--border); border-radius: 14px; color: var(--vscode-foreground); background: var(--raised); cursor: pointer; }
          .capability-chip:hover { border-color: var(--accent); }
          .capability-chip.selected, .capability-chip[aria-pressed="true"] { border-color: var(--button); color: var(--button-text); background: var(--button); }
          .capability-chip:focus-visible { outline: 2px solid var(--accent); outline-offset: 2px; }
          .capability-filter-fields input[type="number"] { width: 112px; min-height: 30px; padding: 5px 9px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-dropdown-border)); border-radius: 3px; }
          .capability-filter-fields input[aria-invalid="true"] { border-color: var(--vscode-errorForeground); }
          .capability-credit-filter-error { flex-basis: 100%; margin: 0; color: var(--vscode-errorForeground); font-size: 12px; }
          .capability-filter-summary { display: flex; align-items: center; justify-content: space-between; gap: 8px 12px; margin-bottom: 10px; }
          .active-filter-chips { display: flex; flex-wrap: wrap; gap: 6px; min-width: 0; }
          .filter-chip { display: inline-flex; align-items: center; gap: 6px; min-height: 26px; max-width: 100%; padding: 3px 8px; border: 1px solid var(--border); border-radius: 13px; color: var(--vscode-foreground); background: var(--raised); overflow-wrap: anywhere; }
          .filter-chip span { color: var(--muted); font-size: 14px; line-height: 1; }
          .result-count { flex: 0 0 auto; color: var(--muted); font-size: 12px; }
          .active-filter-count { display: inline-grid; place-items: center; min-width: 18px; height: 18px; margin-left: 4px; border-radius: 9px; color: var(--button-text); background: var(--button); font-size: 11px; }
          .matrix-head { align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
          .routing-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-left: auto; max-width: 100%; }
          .routing-status { display: flex; flex-wrap: wrap; gap: 8px; }
          .toolbar-end { margin-left: auto; } .field-label { font-size: 12px; }
          .notice { padding: 10px 12px; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
          .notice strong { color: var(--vscode-foreground); } .notice.info { border-left: 3px solid var(--accent); }
          .notice.warning, .error { border-left: 3px solid var(--vscode-errorForeground); }
          .action { min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; color: var(--secondary-text); background: var(--secondary); }
          .action.primary { color: var(--button-text); background: var(--button); }
          .matrix-domain-stack { display: grid; gap: 18px; margin-top: 16px; }
          .matrix-domain-group { min-width: 0; }
          .matrix-domain-heading { display: flex; align-items: center; gap: 7px; min-height: 34px; padding: 4px 6px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); cursor: pointer; list-style: none; }
          .matrix-domain-heading::-webkit-details-marker { display: none; }
          .matrix-domain-heading h2 { font-size: 16px; }
          .matrix-domain-heading:focus-visible { outline: 1px solid var(--accent); outline-offset: 2px; }
          .matrix-domain-disclosure-icon { width: 10px; color: var(--muted); text-align: center; transform-origin: center; transition: transform 120ms ease; }
          .matrix-domain-group[open] > .matrix-domain-heading { margin-bottom: 8px; }
          .matrix-domain-group[open] > .matrix-domain-heading .matrix-domain-disclosure-icon { transform: rotate(90deg); }
          .matrix-domain-group > .domain-pool { margin-top: 8px; }
          .domain-pool { min-width: 0; padding: 14px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
          .domain-score { display: flex; flex-wrap: wrap; align-items: baseline; gap: 4px 8px; color: var(--muted); font-size: 11px; overflow-wrap: anywhere; }
          .capability-rank-warning { color: var(--vscode-editorWarning-foreground); font-size: 15px; line-height: 1; cursor: help; }
          .capability-rank-warning:focus-visible { outline: 1px solid var(--accent); outline-offset: 2px; }
          .capability-rank-tooltip { display: none; flex-basis: 100%; padding: 4px 8px; border: 1px solid var(--border); border-radius: 3px; color: var(--vscode-foreground); background: var(--raised); }
          .capability-rank-warning:focus-visible + .capability-rank-tooltip { display: block; }
          .domain-suitability { margin-top: 12px; overflow-wrap: anywhere; }
          .suitability-list { margin: 6px 0 0; padding: 0; list-style: none; }
          .suitability-result summary { cursor: pointer; padding: 3px 0; }
          .suitability-result summary span { margin-left: 8px; color: var(--muted); font-size: 11px; }
          .section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
          .section { margin-top: 16px; } .section-head { margin-bottom: 8px; }
          .priority-list { margin: 0; padding: 0; list-style: none; }
          .priority-item { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border); }
          .priority-item[draggable="true"] { cursor: grab; } .priority-item[draggable="true"]:active { cursor: grabbing; }
          .priority-actions { display: flex; align-items: center; gap: 4px; }
          .candidate-move { min-width: 30px; min-height: 30px; padding: 4px 7px; }
          .priority-item:last-child { border-bottom: 0; } .priority-item.ineligible { opacity: .78; }
          .priority-number { color: var(--muted); text-align: center; font-weight: 600; }
          .candidate-info { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
          .candidate-info span { color: var(--muted); font-size: 11px; }
          .candidate-pricing { display: flex; flex-wrap: wrap; gap: 6px 12px; color: var(--secondary-text); font-size: 11px; }
          .candidate-pricing > span { color: inherit; white-space: nowrap; }
          .candidate-pricing b { color: var(--muted); font-weight: 600; }
          .cost-unavailable { color: var(--muted); }
          .exclude-button { display: grid; place-items: center; width: 28px; min-height: 28px; padding: 0; border-color: transparent; color: var(--muted); background: transparent; }
          .exclude-button:hover { border-color: var(--border); color: var(--vscode-errorForeground); background: var(--surface); }
          .exclude-icon { position: relative; display: block; width: 14px; height: 14px; }
          .exclude-icon::before, .exclude-icon::after { position: absolute; top: 50%; left: 50%; width: 12px; height: 1.5px; background: currentColor; content: ""; }
          .exclude-icon::before { transform: translate(-50%, -50%) rotate(45deg); } .exclude-icon::after { transform: translate(-50%, -50%) rotate(-45deg); }
          .empty-pool, .empty-list { padding: 9px 0; color: var(--muted); font-size: 12px; }
          .candidate-add { display: grid; grid-template-columns: auto minmax(200px, 1fr); align-items: center; gap: 8px; max-width: 560px; }
          .candidate-add select { width: 100%; }
          .research-icon { position: relative; display: inline-block; width: 11px; height: 11px; margin-right: 7px; border: 1.5px solid currentColor; border-radius: 50%; vertical-align: -1px; }
          .research-icon::after { position: absolute; right: -4px; bottom: -2px; width: 5px; height: 1.5px; background: currentColor; content: ""; transform: rotate(45deg); }
          .pill { display: inline-block; margin: 2px 3px 2px 0; padding: 2px 7px; border: 1px solid var(--border); border-radius: 10px; color: var(--muted); font-size: 11px; }
          .pill.capability { display: inline-flex; align-items: center; gap: 5px; color: var(--vscode-foreground); }
          .pill.capability::before { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--accent); content: ""; }
          .provider-group, .eligibility-mode { min-width: 0; margin: 12px 0; padding: 10px; border: 1px solid var(--border); border-radius: 4px; }
          .provider-group { position: relative; }
          .provider-actions { position: absolute; top: 9px; left: 255px; right: 10px; display: flex; align-items: center; gap: 6px; }
          .eligibility-mode legend { padding: 0 5px; font-weight: 600; }
          .provider-disclosure { display: inline-flex; align-items: center; gap: 5px; padding: 4px; color: inherit; font: inherit; cursor: pointer; list-style: none; }
          .provider-disclosure::-webkit-details-marker { display: none; }
          .provider-disclosure small { color: var(--muted); font-size: 11px; font-weight: 400; } .provider-disclosure:focus-visible { outline: 1px solid var(--accent); outline-offset: 2px; }
          .provider-disclosure-icon { display: inline-block; width: 10px; text-align: center; transform-origin: center; transition: transform 120ms ease; } details[open] > .provider-disclosure .provider-disclosure-icon { transform: rotate(90deg); }
          .provider-transfer { display: inline-flex; gap: 5px; margin-left: 6px; } .provider-transfer .action { min-height: 26px; padding: 4px 8px; font-size: 12px; }
          .provider-enabled, .model-enabled { display: inline-flex; align-items: center; gap: 6px; white-space: nowrap; }
          .capability-sort-bar { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 10px 0; }
          .capability-sort-field { display: flex; align-items: center; gap: 7px; }
          .capability-sort-field select { min-width: 180px; }
          .capability-model-list { margin-top: 10px; }
          .capability-card-grid { display: grid; grid-template-columns: repeat(auto-fit, minmax(min(100%, 320px), 1fr)); align-items: start; gap: 10px; }
          .capability-model-card { min-width: 0; padding: 12px; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
          .capability-model-card[hidden] { display: none; }
          .capability-card-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
          .capability-card-identity { min-width: 0; flex: 1 1 180px; }
          .capability-card-header .model-name { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
          .capability-card-identity .model-meta { margin: 3px 0 0; overflow-wrap: anywhere; }
          .capability-card-header .model-enabled { flex: 0 0 auto; }
          .capability-model-card > .model-enabled-status { display: block; margin-top: 8px; overflow-wrap: anywhere; }
          .capability-card-declarations { min-width: 0; margin-top: 9px; }
          .capability-card-chips { display: flex; flex-flow: row wrap; align-items: center; gap: 6px; }
          .capability-card-chips .domain-score { display: inline-flex; flex: 0 1 auto; align-items: center; gap: 5px; min-width: 0; }
          .capability-card-chips .pill { margin: 0; }
          .fact-chip { display: inline-grid; place-items: center; min-width: 26px; height: 26px; padding: 0 7px; border: 1px solid var(--border); border-radius: 13px; color: var(--muted); background: var(--raised); font-size: 11px; line-height: 1; white-space: nowrap; }
          .fact-chip[aria-label], .fact-chip[title] { cursor: help; }
          .fact-chip-dot { width: 6px; height: 6px; flex: 0 0 6px; border-radius: 50%; background: var(--muted); }
          .fact-chip.tone-good .fact-chip-dot { background: var(--vscode-charts-green); }
          .fact-chip.tone-medium .fact-chip-dot { background: var(--vscode-charts-yellow, var(--vscode-editorWarning-foreground)); }
          .fact-chip.tone-low .fact-chip-dot { background: var(--vscode-errorForeground); }
          .fact-chip.tone-none .fact-chip-dot { background: var(--vscode-descriptionForeground); opacity: .75; }
          .capability-rank-chip, .capability-score-chip, .capability-confidence-chip, .capability-cost-chip, .capability-latency-chip { grid-auto-flow: column; gap: 4px; }
          .capability-rank-chip { color: var(--vscode-foreground); font-weight: 600; }
          .capability-score-chip, .capability-confidence-chip, .capability-cost-chip, .capability-latency-chip, .capability-override-chip { width: 26px; min-width: 26px; padding: 0; }
          .capability-score-chip { color: var(--vscode-editorWarning-foreground); }
          .capability-confidence-chip { color: var(--vscode-charts-blue); }
          .capability-cost-chip { color: var(--vscode-charts-green); }
          .capability-latency-chip { color: var(--vscode-charts-purple); }
          .capability-override-chip { color: var(--vscode-charts-yellow); }
          .capability-rank-known { display: inline-flex; align-items: center; gap: 3px; }
          .capability-card-metrics { display: grid; grid-template-columns: repeat(auto-fit, minmax(100px, 1fr)); gap: 10px 12px; margin: 12px 0 0; padding-top: 10px; border-top: 1px solid var(--border); }
          .capability-card-metrics > div { min-width: 0; }
          .capability-card-metrics dt { color: var(--muted); font-size: 10px; }
          .capability-card-metrics dd { margin: 3px 0 0; overflow-wrap: anywhere; font-variant-numeric: tabular-nums; }
          .runtime-status-label { color: var(--muted); font-size: 11px; }
          .model-name { font-weight: 600; } .model-meta, .model-enabled-status, .unknown-capability { color: var(--muted); font-size: 11px; }
          .badge { color: var(--vscode-editorWarning-foreground); font-size: 11px; white-space: nowrap; }
          .runtime-status { display: inline-block; width: 10px; height: 10px; border-radius: 50%; border: 1px solid transparent; vertical-align: middle; }
          .runtime-live { background: var(--vscode-charts-green); box-shadow: 0 0 0 2px color-mix(in srgb, var(--vscode-charts-green) 18%, transparent); }
          .runtime-pending { background: var(--vscode-charts-blue); box-shadow: 0 0 0 2px color-mix(in srgb, var(--vscode-charts-blue) 18%, transparent); }
          .runtime-degraded { background: var(--vscode-charts-orange); box-shadow: 0 0 0 2px color-mix(in srgb, var(--vscode-charts-orange) 18%, transparent); }
          .runtime-error { background: var(--vscode-errorForeground); box-shadow: 0 0 0 2px color-mix(in srgb, var(--vscode-errorForeground) 18%, transparent); }
          .runtime-disabled { background: var(--vscode-descriptionForeground); opacity: .65; }
          .runtime-unknown { background: transparent; border-color: var(--vscode-descriptionForeground); opacity: .75; }
          .inventory-loading { display: flex; align-items: center; gap: 8px; }
          .loading-spinner { width: 12px; height: 12px; flex: 0 0 12px; border: 2px solid color-mix(in srgb, var(--vscode-charts-blue) 28%, transparent); border-top-color: var(--vscode-charts-blue); border-radius: 50%; animation: aro-loading-spin 900ms linear infinite; }
          @keyframes aro-loading-spin { to { transform: rotate(360deg); } }
          @media (prefers-reduced-motion: reduce) { .loading-spinner { animation: none; border-style: dotted; } .provider-disclosure-icon { transition: none; } }
          .capability-editor { margin-top: 6px; color: var(--muted); font-size: 11px; }
          .capability-editor summary { cursor: pointer; } .capability-editor .capability-model { margin-top: 6px; color: var(--vscode-foreground); font-size: 13px; }
          .capability-model { padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
          .capability-model-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
          .capability-model-identity { min-width: 0; flex: 1 1 180px; overflow-wrap: anywhere; }
          .capability-model h3, .capability-model p { margin: 4px 0; } .model-id, .model-enabled-status, .unknown-capability { color: var(--muted); }
          .model-enabled-control { min-width: 0; max-width: 100%; margin-left: auto; text-align: right; } .model-enabled-status { display: block; overflow-wrap: anywhere; }
          .capability-row, .capability-add-row { display: grid; grid-template-columns: auto minmax(120px, 1fr) auto auto; align-items: center; gap: 6px; margin-top: 8px; }
          .capability-add-row { grid-template-columns: minmax(120px, 1fr) auto; }
          .eligibility-mode label { display: inline-flex; gap: 6px; margin: 4px 16px 4px 0; } .eligibility-mode p { color: var(--muted); }
          select { min-height: 30px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); border-radius: 3px; }
          .file-path { overflow-wrap: anywhere; } .error { padding: 10px; color: var(--vscode-errorForeground); }
          @media (max-width: 760px) { .page { padding: 17px 14px; } .page-head { display: block; } .page-head.matrix-head { display: flex; } .status-line { margin-top: 10px; } .capability-search-row { grid-template-columns: repeat(2, minmax(0, 1fr)); } .capability-search { grid-column: 1 / -1; } .capability-provider-filter { grid-column: 1 / -1; } .capability-provider-filter select { min-width: 0; } .capability-credit-basis { grid-column: 1 / -1; } .capability-credit-filter input { width: 100%; } .capability-search-row .result-count { justify-self: end; } .capability-filter-details { width: 100%; } .capability-filter-details > summary { display: none; } .capability-filter-fields { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); align-items: end; margin-top: 8px; } .capability-filter-fields label { min-width: 0; } .capability-filter-fields select, .capability-filter-fields input[type="number"] { width: 100%; max-width: none; } .capability-chip-filter { grid-column: 1 / -1; } .capability-credit-filter-error { grid-column: 1 / -1; } .capability-filter-summary { align-items: flex-start; } }
          @media (max-width: 440px) { .topbar { padding: 7px 10px; } .page { padding: 14px 10px; } .scope { gap: 5px; } .scope .field-label { display: none; } .candidate-add { grid-template-columns: 1fr; } .priority-item { grid-template-columns: 22px minmax(0, 1fr) auto; } .capability-row, .capability-add-row { grid-template-columns: 1fr; } .capability-search-row, .capability-filter-details[open] > .capability-filter-fields { grid-template-columns: 1fr; } .capability-search-row .result-count { grid-column: 1; } .capability-search, .capability-provider-filter, .capability-credit-basis { grid-column: 1; } .capability-filter-summary { flex-direction: column; } .result-count { align-self: flex-end; } .provider-actions { position: static; margin-top: 8px; flex-wrap: wrap; } }
          @media (max-width: 440px) { .capability-sort-bar, .capability-sort-field { align-items: stretch; flex-direction: column; } .capability-sort-field select { width: 100%; max-width: none; } }
        </style></head>
        <body>
          <header class="topbar"><span class="crumb">Aro Management / ${activeSection === "capabilities" ? "Capabilities" : "Routing Matrix"}</span><label class="scope"><span class="field-label">Scope</span><select id="target-type" aria-label="Model policy scope">${scopeOptions}</select></label></header>
          <main class="page">
          ${fileError}
          ${activeSection === "capabilities" ? capabilityPage : matrixPage}
        </main><script>
          const vscode = acquireVsCodeApi();
          {
            const state = vscode.getState() ?? {};
            const expandedProviders = new Set(
              Array.isArray(state.expandedCapabilityProviders)
                ? state.expandedCapabilityProviders
                : [],
            );
            document.querySelectorAll("[data-provider-details]").forEach((details) => {
              const provider = details.dataset.providerDetails;
              details.open = expandedProviders.has(provider);
              details.addEventListener("toggle", () => {
                if (details.open) expandedProviders.add(provider);
                else expandedProviders.delete(provider);
                vscode.setState({
                  ...(vscode.getState() ?? {}),
                  expandedCapabilityProviders: [...expandedProviders],
                });
              });
            });
            const expandedEditors = new Set(
              Array.isArray(state.expandedCapabilityEditors)
                ? state.expandedCapabilityEditors
                : [],
            );
            document.querySelectorAll("[data-capability-editor]").forEach((details) => {
              const editor = details.dataset.capabilityEditor;
              details.open = expandedEditors.has(editor);
              details.addEventListener("toggle", () => {
                if (details.open) expandedEditors.add(editor);
                else expandedEditors.delete(editor);
                vscode.setState({
                  ...(vscode.getState() ?? {}),
                  expandedCapabilityEditors: [...expandedEditors],
                });
              });
            });
            const expandedRoutingMatrixDomains = new Set(
              Array.isArray(state.expandedRoutingMatrixDomains)
                ? state.expandedRoutingMatrixDomains
                : [],
            );
            document.querySelectorAll("[data-domain-group]").forEach((details) => {
              const domain = details.dataset.domainGroup;
              details.open = expandedRoutingMatrixDomains.has(domain);
              details.addEventListener("toggle", () => {
                if (details.open) expandedRoutingMatrixDomains.add(domain);
                else expandedRoutingMatrixDomains.delete(domain);
                vscode.setState({
                  ...(vscode.getState() ?? {}),
                  expandedRoutingMatrixDomains: [...expandedRoutingMatrixDomains],
                });
              });
            });
          }
          ${timingEnabled ? `const readinessStage = ${JSON.stringify(readinessStage ?? "")};
          if (readinessStage) {
            requestAnimationFrame(() => requestAnimationFrame(() => {
              vscode.postMessage({ type: "renderReady", stage: readinessStage });
            }));
          }` : ""}
          document.getElementById("target-type")?.addEventListener("change", (event) => {
            vscode.postMessage({ type: "select", targetType: event.target.value });
          });
          document.getElementById("routing-enabled")?.addEventListener("change", (event) => {
            vscode.postMessage({ type: "setRoutingEnabled", value: event.target.value });
          });
          document.querySelectorAll(".section-link").forEach((button) => button.addEventListener("click", () =>
            vscode.postMessage({ type: "selectSection", section: button.dataset.section })));
          document.querySelectorAll(".matrix-assignment").forEach((select) => select.addEventListener("change", () => {
            if (!select.value) return;
            let identity;
            try { identity = JSON.parse(select.value); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            vscode.postMessage({ type: "updateCandidatePool", action: "add", domain: select.dataset.domain,
              model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".candidate-pin").forEach((button) => button.addEventListener("click", () => {
            let model = null;
            if (button.dataset.model) {
              let identity;
              try { identity = JSON.parse(button.dataset.model); } catch { return; }
              if (!Array.isArray(identity) || identity.length !== 2) return;
              model = { vendor: identity[0], id: identity[1] };
            }
            vscode.postMessage({ type: "setPin", domain: button.dataset.domain, model });
          }));
          document.querySelectorAll(".candidate-list").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            vscode.postMessage({ type: "updateCandidatePool", action: "add", domain: button.dataset.domain,
              model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".quality-override").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            vscode.postMessage({ type: "qualityOverride", action: button.dataset.action, domain: button.dataset.domain,
              model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".candidate-remove").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            vscode.postMessage({ type: "updateCandidatePool", action: "remove", domain: button.dataset.domain,
              model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".candidate-move").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            const fromIndex = Number(button.dataset.poolIndex);
            const direction = Number(button.dataset.direction);
            if (!Number.isInteger(fromIndex) || ![-1, 1].includes(direction)) return;
            vscode.postMessage({
              type: "updateCandidatePool",
              action: "move",
              scope: document.getElementById("target-type")?.value,
              sourceDomain: button.dataset.domain,
              domain: button.dataset.domain,
              model: { vendor: identity[0], id: identity[1] },
              fromIndex,
              toIndex: fromIndex + direction,
            });
          }));
          document.querySelectorAll('[draggable="true"].priority-item').forEach((row) => {
            row.addEventListener("dragstart", (event) => {
              event.dataTransfer?.setData("text/plain", row.dataset.poolIndex);
              event.dataTransfer.effectAllowed = "move";
            });
            row.addEventListener("dragover", (event) => event.preventDefault());
            row.addEventListener("drop", (event) => {
              event.preventDefault();
              const fromIndex = Number(event.dataTransfer?.getData("text/plain"));
              const toIndex = Number(row.dataset.poolIndex);
              let identity;
              try { identity = JSON.parse(row.dataset.model); } catch { return; }
              if (!Number.isInteger(fromIndex) || !Number.isInteger(toIndex)
                || !Array.isArray(identity) || identity.length !== 2) return;
              if (fromIndex === toIndex) return;
              const sourceRow = document.querySelector(
                '.priority-item[data-domain="' + row.dataset.domain + '"][data-pool-index="' + fromIndex + '"]',
              );
              if (!sourceRow) return;
              let sourceIdentity;
              try { sourceIdentity = JSON.parse(sourceRow.dataset.model); } catch { return; }
              vscode.postMessage({
                type: "updateCandidatePool",
                action: "move",
                scope: document.getElementById("target-type")?.value,
                sourceDomain: row.dataset.domain,
                domain: row.dataset.domain,
                model: { vendor: sourceIdentity[0], id: sourceIdentity[1] },
                fromIndex,
                toIndex,
              });
            });
          });
          document.querySelectorAll("[data-enabled-model]").forEach((checkbox) => checkbox.addEventListener("change", () =>
            vscode.postMessage({ type: "setModelEnabled", id: checkbox.dataset.modelId, vendor: checkbox.dataset.modelVendor, enabled: checkbox.checked })));
          document.querySelectorAll("[data-enabled-provider]").forEach((checkbox) => {
            checkbox.indeterminate = checkbox.dataset.indeterminate === "true";
            checkbox.addEventListener("change", () => vscode.postMessage({
              type: "setProviderEnabled",
              provider: checkbox.dataset.enabledProvider,
              enabled: checkbox.checked
            }));
          });
          document.querySelectorAll("[data-capability-export]").forEach((button) => button.addEventListener("click", () =>
            vscode.postMessage({ type: "exportCapabilities", provider: button.dataset.capabilityExport })));
          document.querySelectorAll("[data-capability-import]").forEach((button) => button.addEventListener("click", () =>
            vscode.postMessage({ type: "importCapabilities", provider: button.dataset.capabilityImport })));
          document.querySelectorAll("[data-provider-display-name-edit]").forEach((button) => button.addEventListener("click", () =>
            vscode.postMessage({ type: "editProviderDisplayName", provider: button.dataset.providerDisplayNameEdit })));
          document.querySelectorAll("[data-eligibility-mode]").forEach((input) => input.addEventListener("change", () =>
            vscode.postMessage({ type: "setEnablementMode", mode: input.dataset.eligibilityMode })));
          document.querySelectorAll(".capability-add").forEach((button) => button.addEventListener("click", () => {
            const modelCard = button.closest(".capability-model");
            const domain = modelCard?.querySelector("[data-add-domain]")?.value;
            vscode.postMessage({ type: "addCapability", id: button.dataset.modelId, vendor: button.dataset.modelVendor, domain });
          }));
          document.querySelectorAll(".capability-update").forEach((button) => button.addEventListener("click", () => {
            const index = button.dataset.index;
            const row = button.closest(".capability-row");
            vscode.postMessage({ type: "updateCapability", index: Number(index),
              domain: row?.querySelector("[data-cap-domain]")?.value });
          }));
          document.querySelectorAll(".capability-delete").forEach((button) => button.addEventListener("click", () =>
            vscode.postMessage({ type: "deleteCapability", index: Number(button.dataset.index) })));
          document.getElementById("save")?.addEventListener("click", () => vscode.postMessage({ type: "save" }));
          document.getElementById("discard")?.addEventListener("click", () => vscode.postMessage({ type: "discard" }));
          document.getElementById("reset")?.addEventListener("click", () => vscode.postMessage({ type: "reset" }));
          document.getElementById("refresh-models")?.addEventListener("click", () => vscode.postMessage({ type: "refreshModels" }));
          document.getElementById("refresh-routing-models")?.addEventListener("click", () => vscode.postMessage({ type: "refreshModels" }));
          document.getElementById("research-model-capabilities")?.addEventListener("click", () =>
            vscode.postMessage({ type: "researchModelCapabilities" }));
          document.getElementById("clear-all-capabilities")?.addEventListener("click", () =>
            vscode.postMessage({ type: "clearAllCapabilities" }));
          document.querySelectorAll("[data-research-provider]").forEach((button) =>
            button.addEventListener("click", () => vscode.postMessage({
              type: "researchProviderCapabilities",
              provider: button.dataset.researchProvider
            })));
          document.getElementById("researcher-settings")?.addEventListener("click", () =>
            vscode.postMessage({ type: "openResearcherSettings" }));
          const parseCapabilityCreditBounds = ${parseCapabilityCreditBounds.toString()};
          const matchesCapabilityCreditBounds = ${matchesCapabilityCreditBounds.toString()};
          const normalizeCapabilityFilterSelections = ${normalizeCapabilityFilterSelections.toString()};
          const matchesCapabilityFacets = ${matchesCapabilityFacets.toString()};
          function capabilitySelectedValues(id) {
            const select = document.getElementById(id);
            return select ? Array.from(select.selectedOptions, (option) => option.value) : [];
          }
          function capabilityCreditBasis() {
            return document.querySelector('input[name="capability-credit-basis"]:checked')?.value
              === "output" ? "output" : "input";
          }
          function setCapabilityCreditBasis(value) {
            const basis = value === "output" ? "output" : "input";
            document.querySelectorAll('input[name="capability-credit-basis"]').forEach((radio) => {
              radio.checked = radio.value === basis;
            });
          }
          function setMultiSelectValues(select, values) {
            const selected = new Set(values);
            Array.from(select?.options ?? []).forEach((option) => {
              option.selected = selected.has(option.value);
            });
          }
          function matrixSelectedValues(id) {
            const select = document.getElementById(id);
            return select ? Array.from(select.selectedOptions, (option) => option.value) : [];
          }
          function matrixCreditBasis() {
            return document.querySelector('input[name="matrix-credit-basis"]:checked')?.value
              === "output" ? "output" : "input";
          }
          function setMatrixCreditBasis(value) {
            const basis = value === "output" ? "output" : "input";
            document.querySelectorAll('input[name="matrix-credit-basis"]').forEach((radio) => {
              radio.checked = radio.value === basis;
            });
          }
          function matrixCreditFilterState() {
            const minInput = document.getElementById("matrix-filter-min-credits");
            const maxInput = document.getElementById("matrix-filter-max-credits");
            return parseCapabilityCreditBounds(
              minInput?.value ?? "",
              maxInput?.value ?? "",
              {
                minBadInput: Boolean(minInput?.validity.badInput),
                maxBadInput: Boolean(maxInput?.validity.badInput),
              },
            );
          }
          function syncMatrixChipSelection() {
            const selectedDomains = new Set(matrixSelectedValues("matrix-filter-domain"));
            document.querySelectorAll("[data-matrix-domain-chip]").forEach((button) => {
              const value = button.dataset.matrixDomainChip ?? "";
              const selected = value === ""
                ? selectedDomains.size === 0
                : selectedDomains.has(value);
              button.classList.toggle("selected", selected);
              button.setAttribute("aria-pressed", String(selected));
            });
          }
          function applyMatrixFilters() {
            const searchInput = document.getElementById("matrix-filter-search");
            const providerSelect = document.getElementById("matrix-filter-provider");
            const minInput = document.getElementById("matrix-filter-min-credits");
            const maxInput = document.getElementById("matrix-filter-max-credits");
            if (!searchInput || !providerSelect || !minInput || !maxInput) return;
            syncMatrixChipSelection();
            const selectedDomains = matrixSelectedValues("matrix-filter-domain");
            const selectedSearch = searchInput.value.trim();
            const selectedProvider = providerSelect.value.trim();
            const selectedMinCredits = minInput.value.trim();
            const selectedMaxCredits = maxInput.value.trim();
            const hasMinCreditFilter = Boolean(selectedMinCredits || minInput.validity.badInput);
            const hasMaxCreditFilter = Boolean(selectedMaxCredits || maxInput.validity.badInput);
            const creditBasis = matrixCreditBasis();
            const creditBounds = matrixCreditFilterState();
            const creditError = document.getElementById("matrix-credit-filter-error");
            if (creditError) {
              creditError.textContent = creditBounds.error;
              creditError.hidden = !creditBounds.error;
            }
            minInput.setAttribute("aria-invalid", String(Boolean(creditBounds.error)));
            maxInput.setAttribute("aria-invalid", String(Boolean(creditBounds.error)));
            minInput.setAttribute("aria-label", "Minimum " + creditBasis + " credits");
            maxInput.setAttribute("aria-label", "Maximum " + creditBasis + " credits");
            let totalVisible = 0;
            document.querySelectorAll("[data-matrix-candidate]").forEach((row) => {
              const matchesTask = matchesCapabilityFacets(
                [{ domain: row.dataset.taskDomain }],
                selectedDomains,
              );
              const haystack = [
                row.dataset.modelName,
                row.dataset.modelId,
                row.dataset.providerId,
                row.dataset.providerName,
              ].filter(Boolean).join(" ").toLowerCase();
              const matchesSearch = !selectedSearch
                || haystack.includes(selectedSearch.toLowerCase());
              const matchesProvider = !selectedProvider
                || row.dataset.providerId === selectedProvider;
              const inputCredit = row.dataset.creditInput === ""
                ? null : Number(row.dataset.creditInput);
              const outputCredit = row.dataset.creditOutput === ""
                ? null : Number(row.dataset.creditOutput);
              const matchesCredits = matchesCapabilityCreditBounds(
                inputCredit,
                outputCredit,
                creditBounds,
                creditBasis,
              );
              const matches = matchesTask && matchesSearch
                && matchesProvider && matchesCredits;
              row.hidden = !matches;
              if (matches) totalVisible++;
            });
            const activeCount = [
              selectedSearch,
              selectedProvider,
              selectedDomains.length,
              hasMinCreditFilter,
              hasMaxCreditFilter,
              creditBasis === "output",
            ].filter(Boolean).length;
            document.querySelectorAll(".domain-pool").forEach((card) => {
              const cardVisible = card.querySelectorAll(
                "[data-matrix-candidate]:not([hidden])",
              ).length > 0;
              card.hidden = activeCount > 0 && !cardVisible;
            });
            document.querySelectorAll(".matrix-domain-group").forEach((group) => {
              const groupVisible = group.querySelectorAll(
                ".domain-pool:not([hidden])",
              ).length > 0;
              group.hidden = activeCount > 0 && !groupVisible;
            });
            const resultCount = document.getElementById("matrix-result-count");
            if (resultCount) {
              resultCount.textContent = String(totalVisible) + " "
                + (totalVisible === 1 ? "result" : "results");
            }
            const countBadge = document.getElementById("matrix-active-filter-count");
            if (countBadge) countBadge.textContent = String(activeCount);
            const clearButton = document.getElementById("clear-matrix-filters");
            if (clearButton) clearButton.disabled = activeCount === 0;
            const emptyNotice = document.getElementById("matrix-filter-empty");
            if (emptyNotice) emptyNotice.hidden = activeCount === 0 || totalVisible > 0;
            const chips = document.getElementById("matrix-active-filter-chips");
            if (chips) {
              chips.replaceChildren();
              const addChip = (filter, label) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "filter-chip";
                button.dataset.clearMatrixFilter = filter;
                button.setAttribute("aria-label", "Remove " + filter + " filter");
                button.append(document.createTextNode(String(label) + " "));
                const close = document.createElement("span");
                close.setAttribute("aria-hidden", "true");
                close.textContent = "×";
                button.append(close);
                button.addEventListener("click", () => clearMatrixFilter(filter));
                chips.append(button);
              };
              if (selectedSearch) addChip("search", "Search: " + selectedSearch);
              if (selectedProvider) {
                const option = providerSelect.options[providerSelect.selectedIndex];
                addChip("provider", option?.textContent || selectedProvider);
              }
              if (selectedDomains.length) addChip(
                "domain",
                "Task domain: " + selectedDomains.join(", "),
              );
              if (hasMinCreditFilter) addChip(
                "minCredits",
                "Min credits: " + (selectedMinCredits || "Invalid value"),
              );
              if (hasMaxCreditFilter) addChip(
                "maxCredits",
                "Max credits: " + (selectedMaxCredits || "Invalid value"),
              );
              if (creditBasis === "output") addChip(
                "creditBasis",
                "Credit basis: Output",
              );
            }
          }
          function persistMatrixFilters() {
            const state = vscode.getState() ?? {};
            vscode.setState({
              ...state,
              matrixFilterDomains: matrixSelectedValues("matrix-filter-domain"),
              matrixFilterProvider:
                document.getElementById("matrix-filter-provider")?.value ?? "",
              matrixFilterSearch:
                document.getElementById("matrix-filter-search")?.value ?? "",
              matrixFilterMinCredits:
                document.getElementById("matrix-filter-min-credits")?.value ?? "",
              matrixFilterMaxCredits:
                document.getElementById("matrix-filter-max-credits")?.value ?? "",
              matrixFilterCreditBasis: matrixCreditBasis(),
            });
          }
          function clearMatrixFilter(filter) {
            if (filter === "search") document.getElementById("matrix-filter-search").value = "";
            if (filter === "provider") document.getElementById("matrix-filter-provider").value = "";
            if (filter === "domain") {
              setMultiSelectValues(document.getElementById("matrix-filter-domain"), []);
            }
            if (filter === "minCredits") {
              document.getElementById("matrix-filter-min-credits").value = "";
            }
            if (filter === "maxCredits") {
              document.getElementById("matrix-filter-max-credits").value = "";
            }
            if (filter === "creditBasis") setMatrixCreditBasis("input");
            applyMatrixFilters();
            persistMatrixFilters();
          }
          function restoreMatrixFilters() {
            if (!document.getElementById("matrix-filter-search")) return;
            const state = vscode.getState() ?? {};
            setMultiSelectValues(
              document.getElementById("matrix-filter-domain"),
              normalizeCapabilityFilterSelections(state.matrixFilterDomains),
            );
            document.getElementById("matrix-filter-provider").value =
              typeof state.matrixFilterProvider === "string"
                ? state.matrixFilterProvider : "";
            document.getElementById("matrix-filter-search").value =
              typeof state.matrixFilterSearch === "string"
                ? state.matrixFilterSearch : "";
            document.getElementById("matrix-filter-min-credits").value =
              typeof state.matrixFilterMinCredits === "string"
                ? state.matrixFilterMinCredits : "";
            document.getElementById("matrix-filter-max-credits").value =
              typeof state.matrixFilterMaxCredits === "string"
                ? state.matrixFilterMaxCredits : "";
            setMatrixCreditBasis(state.matrixFilterCreditBasis);
            applyMatrixFilters();
          }
          function capabilityCreditFilterState() {
            const minInput = document.getElementById("capability-filter-min-credits");
            const maxInput = document.getElementById("capability-filter-max-credits");
            return parseCapabilityCreditBounds(
              minInput?.value ?? "",
              maxInput?.value ?? "",
              {
                minBadInput: Boolean(minInput?.validity.badInput),
                maxBadInput: Boolean(maxInput?.validity.badInput),
              },
            );
          }
          function syncCapabilityChipSelection() {
            const selectedDomains = new Set(capabilitySelectedValues("capability-filter-domain"));
            document.querySelectorAll("[data-domain-chip]").forEach((button) => {
              const value = button.dataset.domainChip ?? "";
              const selected = value === ""
                ? selectedDomains.size === 0
                : selectedDomains.has(value);
              button.classList.toggle("selected", selected);
              button.setAttribute("aria-pressed", String(selected));
            });
          }
          function applyCapabilityFilters() {
            const domainSelect = document.getElementById("capability-filter-domain");
            const providerSelect = document.getElementById("capability-filter-provider");
            const searchInput = document.getElementById("capability-filter-search");
            const minInput = document.getElementById("capability-filter-min-credits");
            const maxInput = document.getElementById("capability-filter-max-credits");
            if (!domainSelect || !providerSelect || !searchInput
              || !minInput || !maxInput) return;
            syncCapabilityChipSelection();
            const selectedDomains = capabilitySelectedValues("capability-filter-domain");
            const selectedProvider = providerSelect.value.trim();
            const selectedSearch = searchInput.value.trim();
            const selectedMinCredits = minInput.value.trim();
            const selectedMaxCredits = maxInput.value.trim();
            const creditBasis = capabilityCreditBasis();
            const creditBounds = capabilityCreditFilterState();
            const hasMinCreditFilter = Boolean(selectedMinCredits || minInput.validity.badInput);
            const hasMaxCreditFilter = Boolean(selectedMaxCredits || maxInput.validity.badInput);
            const creditError = document.getElementById("capability-credit-filter-error");
            if (creditError) {
              creditError.textContent = creditBounds.error;
              creditError.hidden = !creditBounds.error;
            }
            minInput.setAttribute("aria-invalid", String(Boolean(creditBounds.error)));
            maxInput.setAttribute("aria-invalid", String(Boolean(creditBounds.error)));
            minInput.setAttribute("aria-label", "Minimum " + creditBasis + " credits");
            maxInput.setAttribute("aria-label", "Maximum " + creditBasis + " credits");
            let totalVisible = 0;
            document.querySelectorAll(".provider-group.capability-provider").forEach((group) => {
              let providerVisible = 0;
              group.querySelectorAll("[data-provider-model]").forEach((row) => {
                let capabilities = [];
                try {
                  capabilities = JSON.parse(row.dataset.capabilities || "[]");
                } catch { capabilities = []; }
                const matchesDomain = matchesCapabilityFacets(
                  capabilities,
                  selectedDomains,
                );
                const matchesProvider = !selectedProvider || row.dataset.providerId === selectedProvider;
                const haystack = [
                  row.dataset.modelName,
                  row.dataset.modelId,
                  row.dataset.providerId,
                  row.dataset.providerName,
                ].filter(Boolean).join(" ").toLowerCase();
                const matchesSearch = !selectedSearch || haystack.includes(selectedSearch.toLowerCase());
                const inputCredit = row.dataset.creditInput === ""
                  ? null : Number(row.dataset.creditInput);
                const outputCredit = row.dataset.creditOutput === ""
                  ? null : Number(row.dataset.creditOutput);
                const matchesCredits = matchesCapabilityCreditBounds(
                  inputCredit,
                  outputCredit,
                  creditBounds,
                  creditBasis,
                );
                const matches = matchesDomain && matchesProvider
                  && matchesSearch && matchesCredits;
                row.hidden = !matches;
                if (matches) {
                  providerVisible++;
                  totalVisible++;
                }
              });
              group.hidden = providerVisible === 0 && Boolean(
                selectedDomains.length || selectedProvider || selectedSearch
                  || hasMinCreditFilter || hasMaxCreditFilter,
              );
            });
            const emptyNotice = document.getElementById("capability-filter-empty");
            if (emptyNotice) {
              emptyNotice.hidden = totalVisible > 0 || (!selectedDomains.length
                && !selectedProvider && !selectedSearch
                && !hasMinCreditFilter && !hasMaxCreditFilter);
            }
            const resultCount = document.getElementById("capability-result-count");
            if (resultCount) resultCount.textContent = String(totalVisible) + " " + (totalVisible === 1 ? "result" : "results");
            const activeCount = [
              selectedSearch,
              selectedProvider,
              selectedDomains.length,
              hasMinCreditFilter,
              hasMaxCreditFilter,
              creditBasis === "output",
            ].filter(Boolean).length;
            const countBadge = document.getElementById("active-filter-count");
            if (countBadge) countBadge.textContent = String(activeCount);
            const clearButton = document.getElementById("clear-capability-filters");
            if (clearButton) clearButton.disabled = activeCount === 0;
            const chips = document.getElementById("active-filter-chips");
            if (chips) {
              chips.replaceChildren();
              const addChip = (filter, label) => {
                const button = document.createElement("button");
                button.type = "button";
                button.className = "filter-chip";
                button.dataset.clearFilter = filter;
                button.setAttribute("aria-label", "Remove " + filter + " filter");
                button.append(document.createTextNode(String(label) + " "));
                const close = document.createElement("span");
                close.setAttribute("aria-hidden", "true");
                close.textContent = "×";
                button.append(close);
                button.addEventListener("click", () => clearCapabilityFilter(filter));
                chips.append(button);
              };
              if (selectedSearch) addChip("search", "Search: " + selectedSearch);
              if (selectedProvider) {
                const providerOption = providerSelect.options[providerSelect.selectedIndex];
                addChip("provider", providerOption?.textContent || selectedProvider);
              }
              if (selectedDomains.length) addChip(
                "domain",
                "Task domain: " + selectedDomains.join(", "),
              );
              if (hasMinCreditFilter) addChip(
                "minCredits",
                "Min credits: " + (selectedMinCredits || "Invalid value"),
              );
              if (hasMaxCreditFilter) addChip(
                "maxCredits",
                "Max credits: " + (selectedMaxCredits || "Invalid value"),
              );
              if (creditBasis === "output") addChip("creditBasis", "Credit basis: Output");
            }
          }
          function persistCapabilityFilters() {
            const domains = capabilitySelectedValues("capability-filter-domain");
            const provider = document.getElementById("capability-filter-provider")?.value ?? "";
            const search = document.getElementById("capability-filter-search")?.value.trim() ?? "";
            const minCredits = document.getElementById("capability-filter-min-credits")?.value ?? "";
            const maxCredits = document.getElementById("capability-filter-max-credits")?.value ?? "";
            const creditBasis = capabilityCreditBasis();
            vscode.setState({
              ...(vscode.getState() ?? {}),
              capabilityFilterDomains: domains,
              capabilityFilterProvider: provider,
              capabilityFilterSearch: search,
              capabilityFilterMinCredits: minCredits,
              capabilityFilterMaxCredits: maxCredits,
              capabilityFilterCreditBasis: creditBasis,
            });
            vscode.postMessage({
              type: "setCapabilityFilter",
              domains,
              provider,
              search,
              minCredits,
              maxCredits,
              creditBasis,
            });
          }
          function clearCapabilityFilter(filter) {
            if (filter === "search") document.getElementById("capability-filter-search").value = "";
            if (filter === "provider") document.getElementById("capability-filter-provider").value = "";
            if (filter === "domain") {
              setMultiSelectValues(document.getElementById("capability-filter-domain"), []);
            }
            if (filter === "minCredits") document.getElementById("capability-filter-min-credits").value = "";
            if (filter === "maxCredits") document.getElementById("capability-filter-max-credits").value = "";
            if (filter === "creditBasis") setCapabilityCreditBasis("input");
            applyCapabilityFilters();
            persistCapabilityFilters();
          }
          let capabilitySortState = { column: "", direction: "ascending" };
          const capabilitySortSelect = document.getElementById("capability-sort");
          const capabilitySortDirection = document.getElementById("capability-sort-direction");
          const capabilitySortStatus = document.getElementById("capability-sort-status");
          function updateCapabilitySortControls() {
            const ascending = capabilitySortState.direction === "ascending";
            if (capabilitySortDirection) {
              capabilitySortDirection.textContent = ascending ? "Ascending ↑" : "Descending ↓";
              capabilitySortDirection.setAttribute(
                "aria-label",
                "Switch to " + (ascending ? "descending" : "ascending") + " order",
              );
              capabilitySortDirection.disabled = !capabilitySortState.column;
            }
            if (capabilitySortStatus) {
              const selectedLabel = capabilitySortSelect?.selectedOptions[0]?.textContent
                ?? "Default order";
              capabilitySortStatus.textContent = capabilitySortState.column
                ? "Sorted within each provider by " + selectedLabel + " (" + (ascending ? "ascending" : "descending") + ")."
                : "Default inventory order";
            }
          }
          function applyCapabilitySort() {
            document.querySelectorAll(".capability-provider .capability-card-grid").forEach((grid) => {
              const numeric = ["enabled", "input", "output", "cacheRead", "cacheWrite", "longContext"].includes(capabilitySortState.column);
              const cards = [...grid.querySelectorAll("[data-provider-model]")];
              cards.sort((left, right) => {
                const originalOrder = Number(left.dataset.originalIndex) - Number(right.dataset.originalIndex);
                if (!capabilitySortState.column) return originalOrder;
                const property = "sort" + capabilitySortState.column[0].toUpperCase() + capabilitySortState.column.slice(1);
                const leftValue = left.dataset[property] ?? "";
                const rightValue = right.dataset[property] ?? "";
                let comparison = 0;
                if (numeric) {
                  const leftNumber = leftValue === "" ? null : Number(leftValue);
                  const rightNumber = rightValue === "" ? null : Number(rightValue);
                  if (leftNumber === null && rightNumber !== null) return 1;
                  else if (leftNumber !== null && rightNumber === null) return -1;
                  else if (leftNumber !== null && rightNumber !== null) comparison = leftNumber - rightNumber;
                } else {
                  comparison = leftValue.localeCompare(rightValue, undefined, { sensitivity: "base", numeric: true });
                }
                if (comparison === 0) {
                  return originalOrder;
                }
                return comparison * (capabilitySortState.direction === "ascending" ? 1 : -1);
              });
              cards.forEach((card) => grid.append(card));
            });
            updateCapabilitySortControls();
          }
          capabilitySortSelect?.addEventListener("change", () => {
            capabilitySortState = {
              column: capabilitySortSelect.value,
              direction: "ascending",
            };
            applyCapabilitySort();
          });
          capabilitySortDirection?.addEventListener("click", () => {
            if (!capabilitySortState.column) return;
            capabilitySortState.direction = capabilitySortState.direction === "ascending"
              ? "descending" : "ascending";
            applyCapabilitySort();
          });
          updateCapabilitySortControls();
          applyCapabilitySort();
          document.querySelectorAll("[data-matrix-domain-chip]").forEach((button) => {
            button.addEventListener("click", () => {
              const select = document.getElementById("matrix-filter-domain");
              const value = button.dataset.matrixDomainChip ?? "";
              if (!value) {
                setMultiSelectValues(select, []);
              } else {
                const option = Array.from(select?.options ?? [])
                  .find((entry) => entry.value === value);
                if (option) option.selected = !option.selected;
              }
              applyMatrixFilters();
              persistMatrixFilters();
            });
          });
          ["domain", "provider"].forEach((filter) => {
            document.getElementById("matrix-filter-" + filter)?.addEventListener(
              "change",
              () => {
                applyMatrixFilters();
                persistMatrixFilters();
              },
            );
          });
          document.getElementById("matrix-filter-search")?.addEventListener("input", () => {
            applyMatrixFilters();
            persistMatrixFilters();
          });
          ["min-credits", "max-credits"].forEach((filter) => {
            document.getElementById("matrix-filter-" + filter)?.addEventListener(
              "input",
              () => {
                applyMatrixFilters();
                persistMatrixFilters();
              },
            );
          });
          document.querySelectorAll('input[name="matrix-credit-basis"]').forEach((radio) =>
            radio.addEventListener("change", () => {
              applyMatrixFilters();
              persistMatrixFilters();
            }));
          document.getElementById("clear-matrix-filters")?.addEventListener("click", () => {
            document.getElementById("matrix-filter-search").value = "";
            document.getElementById("matrix-filter-provider").value = "";
            setMultiSelectValues(document.getElementById("matrix-filter-domain"), []);
            document.getElementById("matrix-filter-min-credits").value = "";
            document.getElementById("matrix-filter-max-credits").value = "";
            setMatrixCreditBasis("input");
            applyMatrixFilters();
            persistMatrixFilters();
          });
          restoreMatrixFilters();
          document.querySelectorAll("[data-domain-chip]").forEach((button) => {
            button.addEventListener("click", () => {
              const select = document.getElementById("capability-filter-domain");
              if (!select) return;
              const value = button.dataset.domainChip ?? "";
              if (!value) {
                setMultiSelectValues(select, []);
              } else {
                const option = Array.from(select.options).find((entry) => entry.value === value);
                if (option) option.selected = !option.selected;
              }
              applyCapabilityFilters();
              persistCapabilityFilters();
            });
          });
          ["domain", "provider"].forEach((filter) => {
            document.getElementById("capability-filter-" + filter)?.addEventListener("change", () => {
              applyCapabilityFilters();
              persistCapabilityFilters();
            });
          });
          document.getElementById("capability-filter-search")?.addEventListener("input", () => {
            applyCapabilityFilters();
            window.clearTimeout(window.__aroCapabilitySearchTimer);
            window.__aroCapabilitySearchTimer = window.setTimeout(persistCapabilityFilters, 250);
          });
          ["min-credits", "max-credits"].forEach((filter) => {
            document.getElementById("capability-filter-" + filter)?.addEventListener("input", () => {
              applyCapabilityFilters();
              window.clearTimeout(window.__aroCapabilityCreditTimer);
              window.__aroCapabilityCreditTimer = window.setTimeout(persistCapabilityFilters, 250);
            });
          });
          document.querySelectorAll('input[name="capability-credit-basis"]').forEach((radio) =>
            radio.addEventListener("change", () => {
              applyCapabilityFilters();
              persistCapabilityFilters();
            }));
          document.querySelectorAll("[data-clear-filter]").forEach((button) =>
            button.addEventListener("click", () => clearCapabilityFilter(button.dataset.clearFilter)));
          document.getElementById("clear-capability-filters")?.addEventListener("click", () => {
            document.getElementById("capability-filter-search").value = "";
            document.getElementById("capability-filter-provider").value = "";
            setMultiSelectValues(document.getElementById("capability-filter-domain"), []);
            document.getElementById("capability-filter-min-credits").value = "";
            document.getElementById("capability-filter-max-credits").value = "";
            setCapabilityCreditBasis("input");
            applyCapabilityFilters();
            persistCapabilityFilters();
          });
        </script></body></html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "setRoutingEnabled") {
        if (!["on", "off", "inherit"].includes(message.value)
          || (activeTargetType === "global" && message.value === "inherit")) return;
        try {
          if (activeTargetType === "workspace") {
            const current = readWorkspaceModelPolicyFile();
            if (!current.filePath || current.error) {
              throw new Error(current.error ?? "Workspace policy location is unavailable.");
            }
            const document = { ...(current.rawDocument ?? { version: POLICY_SCHEMA_VERSION }) };
            if (message.value === "inherit") delete document.enabled;
            else document.enabled = message.value === "on";
            fs.mkdirSync(path.dirname(current.filePath), { recursive: true });
            fs.writeFileSync(current.filePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
            workspaceFileState = readWorkspaceModelPolicyFile();
            if (workspaceFileState.error) throw new Error(workspaceFileState.error);
          } else {
            assertGlobalPolicyWritable();
            const current = getStoredGlobalPolicy();
            if (current !== undefined && (!current || typeof current !== "object" || Array.isArray(current))) {
              throw new Error("Global model settings must be an object.");
            }
            await context.globalState.update(MODEL_POLICY_KEY, {
              ...current,
              enabled: message.value === "on",
            });
          }
          policy = getModelPolicyFromWorkspaceDocument(workspaceFileState.document);
          render();
          treeChanges.fire();
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not change Routing Matrix enablement: ${error.message}`);
          render();
        }
        return;
      }
      if (message?.type === "openResearcherSettings") {
        await vscode.commands.executeCommand(
          "aro-mgmt.openModelCapabilityResearcherSettings",
        );
        return;
      }
      if (message?.type === "researchModelCapabilities") {
        await vscode.commands.executeCommand("aro-mgmt.researchModelCapabilities");
        return;
      }
      if (message?.type === "researchProviderCapabilities") {
        await vscode.commands.executeCommand(
          "aro-mgmt.researchModelCapabilities",
          { vendor: message.provider },
        );
        return;
      }
      if (timingEnabled && message?.type === "renderReady") {
        if (!["initial", "models-populated"].includes(message.stage)) return;
        if (readinessLogged.has(message.stage)) return;
        readinessLogged.add(message.stage);
        if (!firstVisibleHandshakeLogged) {
          firstVisibleHandshakeLogged = true;
          logModelSettingsTiming(
            openId,
            `first visible content handshake (two animation frames; ${message.stage} render)`,
            openStartedAt,
          );
        }
        if (message.stage === "models-populated") {
          logModelSettingsTiming(
            openId,
            "models-populated visible handshake (two animation frames)",
            openStartedAt,
          );
        }
        return;
      }
      if (message?.type === "editProviderDisplayName") {
        if (modelInventoryStatus !== "loaded") return;
        const providerId = typeof message.provider === "string" ? message.provider.trim() : "";
        const providerModels = allModelOptions.filter((model) =>
          typeof model.vendor === "string" && model.vendor.trim() === providerId,
        );
        if (!providerId || providerModels.length === 0) return;
        const result = await editProviderDisplayName({
          providerId,
          globalState: context.globalState,
          showInputBox: (options) => vscode.window.showInputBox(options),
        });
        if (result.error) {
          void vscode.window.showErrorMessage(result.error.message);
        } else if (result.updated) {
          render();
        }
        return;
      }
      if (message?.type === "exportCapabilities"
        || message?.type === "importCapabilities") {
        if (modelInventoryStatus !== "loaded") return;
        const providers = groupModelsByProvider(allModelOptions)
          .map((group) => {
            const id = typeof group.members[0]?.vendor === "string"
              ? group.members[0].vendor.trim()
              : "";
            if (!id || !group.members.every((model) =>
              typeof model.vendor === "string" && model.vendor.trim() === id,
            )) return null;
            return {
              id,
              name: getProviderDisplayName(
                id,
                context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
              ),
            };
          })
          .filter(Boolean);
        await handleCapabilityTransferMessage(
          message,
          providers,
          capabilityTransferHandlers,
        );
        return;
      }
      if (message.type === "refreshModels") {
        await refreshModelInventory({ force: true, explicitRefresh: true });
        return;
      }
      if (message.type === "setCapabilityFilter" || message.type === "filterCapabilities") {
        selectedCapabilityDomainFilter = normalizeCapabilityFilterSelections(
          message.domains ?? message.domain,
        );
        selectedCapabilityProviderFilter = typeof message.provider === "string" ? message.provider : "";
        selectedCapabilitySearchFilter = typeof message.search === "string" ? message.search : "";
        selectedCapabilityMinCreditsFilter = typeof message.minCredits === "string"
          ? message.minCredits
          : "";
        selectedCapabilityMaxCreditsFilter = typeof message.maxCredits === "string"
          ? message.maxCredits
          : "";
        selectedCapabilityCreditBasisFilter = message.creditBasis === "output"
          ? "output"
          : "input";
        return;
      }
      if (message.type === "select") {
        if (!["global", "workspace"].includes(message.targetType)) return;
        if (message.targetType === "workspace" && !workspaceFileState.filePath) {
          void vscode.window.showErrorMessage(
            workspaceFileState.error ?? "Open a workspace folder to edit workspace model settings.",
          );
          return;
        }
        activeTargetType = message.targetType;
        render();
        return;
      }
      if (message.type === "selectSection") {
        if (!["matrix", "capabilities"].includes(message.section)) return;
        setActiveSection(message.section);
        render();
        return;
      }
      if (message.type === "clearAllCapabilities") {
        if (getModelCapabilities().length === 0) return;
        const confirmation = await vscode.window.showWarningMessage(
          "Clear all stored model capability declarations? This affects every provider and cannot be undone. Model enablement and Routing Matrix assignments will not be changed.",
          { modal: true },
          "Clear all",
        );
        if (confirmation !== "Clear all") return;
        await context.globalState.update(MODEL_CAPABILITIES_KEY, []);
        if (getDomainSuitability().writable) {
          await context.globalState.update(MODEL_DOMAIN_SUITABILITY_KEY, domainSuitabilityState([]));
        }
        render();
        void vscode.window.showInformationMessage("Cleared all model capability declarations.");
        return;
      }
      if (["addCapability", "updateCapability", "deleteCapability"].includes(message.type)) {
        if (modelInventoryStatus !== "loaded") return;
        const capabilities = getModelCapabilities();
        if (message.type === "addCapability") {
          const validation = validateModelCapability(message, {
            models: allModelOptions,
            domains: [...capabilityDomainNames],
            existing: capabilities,
          });
          if (!validation.valid) {
            void vscode.window.showErrorMessage(validation.reason);
            return;
          }
          capabilities.push(validation.capability);
        } else {
          if (!Number.isInteger(message.index)
            || message.index < 0 || message.index >= capabilities.length) return;
          const current = capabilities[message.index];
          if (message.type === "deleteCapability") {
            if (isCapabilityReferencedByMatrix(getModelPolicy(), current)) {
              void vscode.window.showErrorMessage(
                "This capability is used by a Routing Matrix assignment. Explicitly change or clear that assignment before deleting the capability.",
              );
              return;
            }
            capabilities.splice(message.index, 1);
          } else {
            const updated = {
              id: current.id,
              vendor: current.vendor,
              domain: message.domain,
            };
            const validation = validateModelCapability(updated, {
              models: allModelOptions,
              domains: [...capabilityDomainNames],
              existing: capabilities.filter((_, index) => index !== message.index),
            });
            if (!validation.valid) {
              void vscode.window.showErrorMessage(validation.reason);
              return;
            }
            if (updated.domain !== current.domain
              && isCapabilityReferencedByMatrix(getModelPolicy(), current)) {
              void vscode.window.showErrorMessage(
                "This capability is used by a Routing Matrix assignment. Explicitly change or clear that assignment before updating it.",
              );
              return;
            }
            capabilities[message.index] = validation.capability;
          }
        }
        await context.globalState.update(MODEL_CAPABILITIES_KEY, capabilities);
        const suitability = getDomainSuitability();
        const retainedEvaluations = suitability.evaluations.filter((entry) =>
          capabilities.some((capability) => capability.id === entry.id
            && capability.vendor === entry.vendor && capability.domain === entry.domain),
        );
        if (retainedEvaluations.length !== suitability.evaluations.length) {
          await context.globalState.update(
            MODEL_DOMAIN_SUITABILITY_KEY,
            domainSuitabilityState(retainedEvaluations),
          );
        }
        render();
        return;
      }
      if (message.type === "setEnablementMode") {
        if (activeTargetType !== "workspace"
          || !["inherit", "restrict"].includes(message.mode)) return;
        const draft = currentDraft();
        if (message.mode === "inherit") {
          draft.disabledModels = null;
        } else if (!Array.isArray(draft.disabledModels)) {
          draft.disabledModels = [];
        }
        render();
        return;
      }
      if (message.type === "setModelEnabled") {
        if (!available.length || typeof message.enabled !== "boolean") return;
        const model = allModelOptions.find((candidate) =>
          candidate.id === message.id && candidate.vendor === message.vendor,
        );
        if (!model || !model.vendor) return;
        const draft = currentDraft();
        const globalDisabled = savedScopeDraft("global").disabledModels;
        if (activeTargetType === "workspace"
          && !isModelEnabled(model, globalDisabled)) return;
        if (activeTargetType === "workspace" && !Array.isArray(draft.disabledModels)) return;
        const disabled = (draft.disabledModels ?? []).map(({ id, vendor }) => ({ id, vendor }));
        const existingIndex = disabled.findIndex((candidate) =>
          candidate.id === model.id && candidate.vendor === model.vendor,
        );
        if (!message.enabled && existingIndex < 0) {
          disabled.push({ id: model.id, vendor: model.vendor });
        } else if (message.enabled && existingIndex >= 0) {
          disabled.splice(existingIndex, 1);
        }
        draft.disabledModels = disabled;
        render();
        return;
      }
      if (message.type === "setProviderEnabled") {
        if (!available.length
          || typeof message.provider !== "string"
          || !message.provider.trim()
          || typeof message.enabled !== "boolean") return;
        const providerModels = allModelOptions.filter((candidate) =>
          typeof candidate.vendor === "string"
          && candidate.vendor.trim() === message.provider,
        );
        if (providerModels.length === 0) return;
        const draft = currentDraft();
        const globalDisabled = savedScopeDraft("global").disabledModels;
        if ((activeTargetType === "workspace"
          && (!Array.isArray(draft.disabledModels)
            || providerModels.some((model) => !isModelEnabled(model, globalDisabled))))) return;
        const disabled = (draft.disabledModels ?? []).map(({ id, vendor }) => ({ id, vendor }));
        for (const model of providerModels) {
          const existingIndex = disabled.findIndex((candidate) =>
            candidate.id === model.id && candidate.vendor === model.vendor,
          );
          if (!message.enabled && existingIndex < 0) {
            disabled.push({ id: model.id, vendor: model.vendor });
          } else if (message.enabled && existingIndex >= 0) {
            disabled.splice(existingIndex, 1);
          }
        }
        draft.disabledModels = disabled;
        render();
        return;
      }
      if (message.type === "setPin") {
        if (!domainTabNames.has(message.domain)) return;
        const draft = currentDraft();
        if (message.model === null) {
          delete draft.pins[message.domain];
        } else {
          const model = allModelOptions.find((candidate) =>
            candidate.id === message.model?.id && candidate.vendor === message.model?.vendor);
          if (!model) return;
          draft.pins[message.domain] = { vendor: model.vendor, id: model.id };
        }
        render();
        return;
      }
      if (message.type === "qualityOverride") {
        if (!domainTabNames.has(message.domain)
          || !["exclude", "restore"].includes(message.action)) return;
        const result = await updateQualityEvidence((store) => setOverride(store, {
          domain: message.domain,
          vendor: message.model?.vendor,
          id: message.model?.id,
          action: message.action,
        }));
        if (result?.error) {
          void vscode.window.showErrorMessage("The model exclusion was not updated.");
        }
        render();
        return;
      }
      if (message.type === "updateCandidatePool") {
        if (!domainTabNames.has(message.domain)
          || !["add", "remove", "move"].includes(message.action)) return;
        if (message.action === "move") {
          if (message.scope !== activeTargetType
            || message.sourceDomain !== message.domain
            || !Number.isInteger(message.fromIndex)
            || !Number.isInteger(message.toIndex)
            || typeof message.model?.vendor !== "string"
            || typeof message.model?.id !== "string") return;
        }
        const draft = currentDraft();
        let current = draft.domains[message.domain];
        if (!Array.isArray(current)) {
          const globalDraft = activeTargetType === "workspace"
            ? savedScopeDraft("global")
            : draft;
          const candidatePolicy = {
            domains: globalDraft.domains,
            mode: globalDraft.mode ?? "auto",
            modes: {
              ...policyModes,
              system: globalDraft.mode ?? "auto",
            },
            disabledModels: globalDraft.disabledModels,
            workspacePolicy: activeTargetType === "workspace" ? {
              version: POLICY_SCHEMA_VERSION,
              domains: draft.domains,
              mode: draft.mode ?? "auto",
              disabledModels: draft.disabledModels,
            } : null,
          };
          const inherited = resolveModelCandidatePool(candidatePolicy, {
            domain: message.domain,
          });
          current = inherited.candidates ?? [];
        }
        let candidate = null;
        let identity = "";
        if (message.action === "add") {
          candidate = modelOptions.find((model) =>
            model.id === message.model?.id && model.vendor === message.model?.vendor,
          );
          if (!candidate) return;
        } else if (message.action === "remove") {
          candidate = current.find((model) =>
            model.id === message.model?.id && model.vendor === message.model?.vendor,
          );
          if (!candidate) return;
          identity = `${candidate.vendor}\u0000${candidate.id}`;
        } else {
          candidate = current.find((model) =>
            model.id === message.model?.id && model.vendor === message.model?.vendor,
          );
          if (!candidate) return;
          const sourceIdentity = `${candidate.vendor}\u0000${candidate.id}`;
          const sourceIndex = current.findIndex((model) =>
            `${model.vendor}\u0000${model.id}` === sourceIdentity,
          );
          if (sourceIndex !== message.fromIndex
            || message.fromIndex < 0
            || message.fromIndex >= current.length
            || message.toIndex < 0
            || message.toIndex >= current.length) return;
          identity = sourceIdentity;
        }
        draft.domains[message.domain] = updateModelCandidatePool(
          current,
          message.action,
          identity,
          candidate,
          message.action === "move" ? message.toIndex : undefined,
        );
        render();
        return;
      }
      if (message.type === "save") {
        const draft = currentDraft();
        try {
          if (activeTargetType === "workspace") {
            workspaceFileState = readWorkspaceModelPolicyFile();
            if (!workspaceFileState.filePath || workspaceFileState.error) {
              throw new Error(workspaceFileState.error
                ?? "The current workspace does not have a writable settings-file location.");
            }
            const rawDocument = workspaceFileState.rawDocument;
            const document = {
              ...rawDocument,
              ...normalizeWorkspaceModelPolicy({
                version: POLICY_SCHEMA_VERSION,
                ...(workspaceFileState.document.enabled !== undefined ? { enabled: workspaceFileState.document.enabled } : {}),
                mode: draft.mode,
                domains: draft.domains,
                pins: draft.pins,
                disabledModels: Array.isArray(draft.disabledModels)
                  ? draft.disabledModels
                  : null,
              }),
            };
            fs.mkdirSync(path.dirname(workspaceFileState.filePath), { recursive: true });
            fs.writeFileSync(
              workspaceFileState.filePath,
              `${JSON.stringify(document, null, 2)}\n`,
              "utf8",
            );
            workspaceFileState = readWorkspaceModelPolicyFile();
            if (workspaceFileState.error) throw new Error(workspaceFileState.error);
          } else {
            assertGlobalPolicyWritable();
            const rawStored = getStoredGlobalPolicy();
            const normalized = normalizeModelPolicy({
              ...rawStored,
              domains: draft.domains,
              pins: draft.pins,
              disabledModels: draft.disabledModels ?? [],
            });
            await context.globalState.update(MODEL_POLICY_KEY, {
              ...rawStored,
              ...normalized,
              schemaVersion: POLICY_SCHEMA_VERSION,
            });
            const storedModes = normalizeModelPolicyModes(
              context.globalState.get(MODEL_POLICY_MODE_KEY),
            );
            storedModes.system = draft.mode;
            await context.globalState.update(MODEL_POLICY_MODE_KEY, storedModes);
          }
          policy = getModelPolicyFromWorkspaceDocument(workspaceFileState.document);
          policyModes = getModelPolicyModes();
          scopeDrafts.delete(currentScopeKey());
          render();
          treeChanges.fire();
          void vscode.window.showInformationMessage(
            `Saved ${activeTargetType === "workspace" ? "Workspace" : "Global"} model settings.`,
          );
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not save model settings: ${error.message}`);
        }
        return;
      }
      if (message.type === "discard") {
        scopeDrafts.delete(currentScopeKey());
        render();
        return;
      }
      if (message.type === "reset") {
        const draft = currentDraft();
        draft.domains = {};
        draft.pins = {};
        render();
      }
    });



    const readinessLogged = new Set();
    let firstVisibleHandshakeLogged = false;
    settleInventory();
    renderWithTiming("initial");
    async function refreshModelInventory({
      renderLoading = true,
      force = false,
      explicitRefresh = false,
    } = {}) {
      const requestId = ++modelInventoryRequest;
      modelInventoryStatus = "loading";
      modelInventoryError = null;
      if (renderLoading) render();
      const modelSelectionTimer = startModelSettingsTiming(
        openId,
        "vscode.lm.selectChatModels()",
        openStartedAt,
      );
      let selectedModels;
      let inventoryPending = false;
      let inventoryError = null;
      try {
        const refreshed = await refreshModelInventorySnapshot({
          force,
          explicitRefresh,
        });
        inventoryPending = refreshed.pending === true;
        selectedModels = refreshed.models;
      } catch (error) {
        inventoryError = error?.message ?? String(error);
      } finally {
        endModelSettingsTiming(modelSelectionTimer);
      }
      if (requestId !== modelInventoryRequest || modelSettingsState?.panel !== panel) return;
      if (inventoryPending) {
        if (available.length === 0) {
          available = configuredModelInventory();
          modelInventorySource = available.length ? "configured" : "unavailable";
        } else if (modelInventorySource !== "configured") {
          modelInventorySource = "saved";
        }
        modelInventoryStatus = "pending";
        modelInventoryError = null;
      } else if (inventoryError === null) {
        available = selectedModels;
        modelInventoryStatus = "loaded";
        modelInventoryError = null;
        modelInventorySource = "live";
        try {
          await retryAutomaticAgentClassificationAfterInventoryRefresh(selectedModels);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Inventory refreshed, but automatic agent classification could not be completed: ${error?.message ?? error}. Retry after the inventory is available.`,
          );
        }
      } else {
        if (available.length === 0) {
          available = configuredModelInventory();
          modelInventorySource = available.length ? "configured" : "unavailable";
        } else if (modelInventorySource !== "configured") {
          modelInventorySource = "saved";
        }
        modelInventoryStatus = "error";
        modelInventoryError = inventoryError;
      }
      if (timingEnabled) {
        logModelSettingsTiming(
          openId,
          `selectChatModels result count=${available.length}${modelInventoryStatus === "pending" ? " (pending; late result allowed)" : modelInventoryStatus === "error" ? " (rejected)" : ""}`,
          openStartedAt,
        );
      }
      refreshModelOptions();
      renderWithTiming("models-populated");
      if (inventoryError !== null) {
        void vscode.window.showErrorMessage(
          `Live provider inventory rejected: ${inventoryError}. Saved or configured models remain editable but cannot be used as a live routing success. Refresh inventory to retry.`,
          "Refresh inventory",
        ).then((action) => {
          if (action === "Refresh inventory" && modelSettingsState?.panel === panel) {
            return refreshModelInventory({ force: true, explicitRefresh: true });
          }
          return undefined;
        });
      }
    }
    function settleInventory() {
      const inventory = readCurrentModelInventorySnapshot(
        context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      if (isLiveModelInventory(inventory)) {
        available = Array.isArray(inventory.models)
          ? inventory.models.map((model) => ({
            ...model,
            vendor: model.vendor,
            id: model.id,
            name: model.name ?? model.id,
          }))
          : [];
        modelInventoryStatus = "loaded";
        modelInventoryError = null;
        modelInventorySource = "live";
      } else {
        if (available.length === 0) {
          available = configuredModelInventory();
          modelInventorySource = available.length ? "configured" : "unavailable";
        } else if (modelInventorySource !== "configured") {
          modelInventorySource = "saved";
        }
        modelInventoryStatus = "error";
        modelInventoryError = inventory.reason
          ?? "The VS Code Chat model inventory is unavailable.";
      }
      refreshModelOptions();
      renderWithTiming("models-populated");
    }
    modelSettingsState = {
      panel,
      select: selectModelSettings,
      refresh: render,
      settleInventory,
      refreshInventory: () => refreshModelInventory({
        force: true,
        explicitRefresh: true,
      }),
      refreshInventoryIfNeeded: async () => {
        const inventory = readCurrentModelInventorySnapshot(
          context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
        );
        if (isLiveModelInventory(inventory)) return false;
        if (terminalModelInventoryGeneration?.state === "REJECTED") return false;
        await refreshModelInventory({
          force: false,
          explicitRefresh: false,
        });
        return true;
      },
    };
    panel.onDidDispose(() => {
      if (modelSettingsState?.panel === panel) {
        modelSettingsState = null;
      }
    });
    if (selection?.refreshInventory) {
      void modelSettingsState.refreshInventory?.();
    } else if (requestedSection === "matrix") {
      void modelSettingsState.refreshInventoryIfNeeded?.();
    }
  }

  function toAgentNode(agent, { checkable = true, description } = {}) {
    const node = new vscode.TreeItem(agent.name, vscode.TreeItemCollapsibleState.None);
    node.id = `aro-mgmt.agent.${agent.id}`;
    node.agent = agent;
    node.contextValue = "agent";
    const domain = typeof agent.domain === "string"
      && agent.domain.trim()
      && agent.domain !== "Miscellaneous"
      ? agent.domain.trim()
      : "";
    node.description = description ?? domain;
    node.tooltip = domain
      ? `Select to open Model Settings for the ${domain} domain.`
      : "Select to open Model Settings.";
    node.command = {
      command: "aro-mgmt.openModelSettings",
      title: `Show ${agent.name} in Model Settings`,
      arguments: [{
        agentId: agent.id,
        targetType: "domain",
        targetId: agent.domain,
      }],
    };
    if (checkable && agent.manageable !== false) {
      node.checkboxState = agent.enabled
        ? vscode.TreeItemCheckboxState.Checked
        : vscode.TreeItemCheckboxState.Unchecked;
    } else {
      node.iconPath = new vscode.ThemeIcon("lock");
    }
    return node;
  }

  let initialTreeFillStarted = false;
  let pluginSupportCache = null;
  let marketplaceRegisteredCache = null;

  async function refreshPluginDetection() {
    const detectionStartedAt = startTiming("Plugin support and marketplace detection");
    try {
      pluginSupportCache = await detectPluginSupport(vscode);
      marketplaceRegisteredCache = await checkMarketplaceRegisteredImpl(vscode);
    } finally {
      endTiming("Plugin support and marketplace detection", detectionStartedAt);
    }
    treeChanges.fire();
  }

  const agentManagerTree = {
    onDidChangeTreeData: treeChanges.event,
    getTreeItem: (element) => element,
    async getChildren(element) {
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
        return element.members.map((agent) => toAgentNode(agent, {
          checkable: agent.manageable !== false && !isAlwaysEnabled(agent.id),
          description: agent.manageable === false ? "External agent" : "",
        }));
      }
      if (element) {
        return [];
      }

      try {
        applyAgentCatalog(
          discoverHostAgents(),
        );
      } catch (error) {
        const unavailable = new vscode.TreeItem(
          "Agents unavailable",
          vscode.TreeItemCollapsibleState.None,
        );
        unavailable.description = error.message;
        unavailable.iconPath = new vscode.ThemeIcon("warning");
        unavailable.command = {
          command: "aro-mgmt.retryAgentDiscovery",
          title: "Retry agent discovery",
        };
        if (initialTreeFillStartedAt !== null) {
          endTiming("Initial agent tree getChildren fill", initialTreeFillStartedAt);
        }
        return [unavailable];
      }
      const statusNode = (label, description, icon) => {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
        item.description = description;
        if (icon) {
          item.iconPath = new vscode.ThemeIcon(icon);
        }
        return item;
      };
      const sectionNode = (label, icon, children) => {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = new vscode.ThemeIcon(icon);
        item.children = children;
        return item;
      };

      const commandNode = (label, icon, command, title) => {
        const item = statusNode(label, "", icon);
        item.command = { command, title };
        return item;
      };
      const inventoryNode = commandNode(
        "Inventory",
        "list-tree",
        "aro-mgmt.openAgentInventory",
        "Open Agent Inventory",
      );
      let agentsChildren = [
        commandNode(
          "Classification",
          "gear",
          "aro-mgmt.openAgentCatalog",
          "Open Agent Classification",
        ),
        inventoryNode,
      ];

      const agentInventory = sectionNode(
        "Agents",
        "organization",
        agentsChildren,
      );

      const marketplace = sectionNode("Marketplace", "globe", [
        commandNode(
          "Add Marketplace",
          "add",
          "aro-mgmt.addMarketplace",
          "Add the Aro Marketplace",
        ),
        commandNode(
          "Browse Marketplace",
          "globe",
          "aro-mgmt.openMarketplace",
          "Open Copilot Plugin Marketplace",
        ),
        commandNode(
          "Agents",
          "extensions",
          "aro-mgmt.installAroAgents",
          "Install Aro Agents plugin",
        ),
        commandNode(
          "Skills",
          "extensions",
          "aro-mgmt.installAroSkills",
          "Install Aro Skills plugin",
        ),
      ]);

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
        commandNode("Health", "pulse", "aro-mgmt.openRoutingHealth", "Open Health"),
        commandNode("Requests", "issue-opened", "aro-mgmt.openRequests", "Open Requests"),
        commandNode("Routing Insights", "graph", "aro-mgmt.openRoutingInsights", "Open Routing Insights"),
        commandNode("Judge Metrics", "graph", "aro-mgmt.openJudgeMetrics", "Open Judge Metrics"),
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

  function getCombinedJudgeVerdicts() {
    const workspaceVerdicts = normalizeJudgeVerdictHistory(
      context.workspaceState.get(JUDGE_VERDICTS_KEY, []),
    );
    const globalVerdicts = normalizeJudgeVerdictHistory(
      context.globalState.get(JUDGE_VERDICTS_GLOBAL_KEY, []),
    );
    const seen = new Set();
    return [...workspaceVerdicts, ...globalVerdicts]
      .filter((record) => {
        const identity = record.requestId
          ? `request:${record.requestId}:${record.reviewPhase}`
          : `${record.agentId || record.workerName}:${record.timestamp}`;
        return seen.has(identity) ? false : (seen.add(identity), true);
      })
      .sort((a, b) => (b.timestamp || 0) - (a.timestamp || 0));
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  const registrationStartedAt = startTiming("Tree provider and command registration");
  const agentTreeView = vscode.window.createTreeView("aro-mgmt.agentManagement", {
    treeDataProvider: agentManagerTree,
  });
  agentTreeView.onDidChangeCheckboxState(async (event) => {
    for (const [element, state] of event.items) {
      if (element.provider) {
        try {
          await setAgentGroupEnabled(
            element.provider,
            state === vscode.TreeItemCheckboxState.Checked,
          );
        } catch (error) {
          vscode.window.showErrorMessage(
            `Could not update ${element.provider.name}: ${error.message}`,
          );
          treeChanges.fire();
        }
        continue;
      }
      if (!element.agent
        || element.agent.manageable === false
        || isAlwaysEnabled(element.agent.id)) {
        continue;
      }
      if (isAgentGroupDisabled(element.agent)) {
        treeChanges.fire();
        continue;
      }
      const enabled = state === vscode.TreeItemCheckboxState.Checked;
      try {
        await setAgentEnabled(element.agent.id, enabled);
      } catch (error) {
        vscode.window.showErrorMessage(
          `Could not update ${element.agent.name}: ${error.message}`,
        );
        treeChanges.fire();
      }
    }
  });

  context.subscriptions.push(
    output,
    treeChanges,
    agentTreeView,
    registerModelPolicyTool(),
    registerModelCapabilityResearchTools(),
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
        () => regressionView.show(),
      ),
      vscode.commands.registerCommand(regressionContributionIds.runCommand, async (options) => {
        try {
          const result = options?.action === "startBatchAutomation"
            ? await regressionRunner.startBatchAutomation(
              options.batchId,
              options.preflight,
            )
            : await regressionRunner.begin({
              catalogId: options?.catalogId,
              runId: options?.runId,
              batchId: options?.batchId,
              preflight: options?.preflight,
              explicitConfirmation: options?.explicitConfirmation,
            });
          if (!["AWAITING_CALLBACK", "PASS", "FAIL", "NOT_EXECUTABLE"]
            .includes(result.outcome)) {
            const reason = result.errors?.join(" ") || "Regression execution did not complete.";
            output.appendLine(
              `[Aro Management regression] ERROR execution incomplete: ${result.outcome}: ${reason}`,
            );
            regressionView.refresh();
            return {
              accepted: false,
              outcome: result.outcome,
              reason,
              activeCorrelationIds: (await regressionRunner.list()).flatMap((run) =>
                run.attempts.filter((attempt) =>
                  ["PREFLIGHT", "EXECUTING", "CANCELLING"]
                    .includes(attempt.state))
                  .map((attempt) => attempt.correlationId)),
              runId: result.runId,
              correlationId: result.correlationId,
              requestId: result.requestId,
            };
          }
          regressionView.refresh();
          return {
            accepted: true,
            outcome: result.outcome,
            runId: result.runId,
            correlationId: result.correlationId,
            requestId: result.requestId,
          };
        } catch (error) {
          output.appendLine(
            `[Aro Management regression] ERROR execution failed: ${error?.message
              || "runner did not return an accepted result."}`,
          );
          regressionView.refresh();
          return {
            accepted: false,
            outcome: "EXECUTION_FAILED",
            reason: error?.message || "Regression Language Model execution failed.",
            activeCorrelationIds: (await regressionRunner.list()).flatMap((run) =>
              run.attempts.filter((attempt) =>
                ["PREFLIGHT", "EXECUTING", "CANCELLING"]
                  .includes(attempt.state))
                .map((attempt) => attempt.correlationId)),
            runId: error?.runId,
            correlationId: error?.correlationId,
            requestId: error?.requestId,
          };
        }
      }),
    ] : []),
    vscode.commands.registerCommand("aro-mgmt.openModelSettings", openModelSettings),
    vscode.commands.registerCommand("aro-mgmt.openModelCapabilities", (selection) =>
      openModelSettings({ ...selection, section: "capabilities" })),
    vscode.commands.registerCommand(
      "aro-mgmt.openModelCapabilityResearcherSettings",
      openModelCapabilityResearcherSettings,
    ),
    vscode.commands.registerCommand("aro-mgmt.researchModelCapabilities", async (promptOverride) => {
      const researchOptions = promptOverride && typeof promptOverride === "object"
        ? promptOverride
        : {};
      const prompt = typeof promptOverride === "string"
        ? promptOverride
        : typeof researchOptions.prompt === "string"
          ? researchOptions.prompt
          : context.globalState.get(
            MODEL_CAPABILITY_RESEARCH_PROMPT_KEY,
            DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT,
          );
      if (typeof prompt !== "string"
        || prompt.length > MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH) {
        void vscode.window.showErrorMessage(
          `Research instructions must be text no longer than ${MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH} characters.`,
        );
        return;
      }
      if (typeof promptOverride === "string" || typeof researchOptions.prompt === "string") {
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_PROMPT_KEY, prompt);
      }
      const currentRun = getModelCapabilityResearchRun();
      if (currentRun?.status === "running") {
        const requestedVendor = typeof researchOptions.vendor === "string"
          && researchOptions.vendor.trim()
          ? researchOptions.vendor.trim()
          : null;
        const requestedProviderName = requestedVendor
          ? getProviderDisplayName(
            requestedVendor,
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          )
          : "All providers";
        const selection = await vscode.window.showQuickPick([
          {
            label: `Resume ${currentRun.providerName} research`,
            description: "Resume only the existing run; the requested scope will not start",
            action: "resume",
          },
          {
            label: `Stop ${currentRun.providerName} and start ${requestedProviderName}`,
            description: "Saved research stays; results from the old batch will be rejected",
            action: "replace",
          },
        ], {
          title: "Model capability research is already running",
          placeHolder: "Resume the current run or replace it with this scope",
          ignoreFocusOut: true,
        });
        if (!selection) return;
        if (selection.action === "resume") {
          try {
            await resumeModelCapabilityResearchRun(currentRun);
          } catch (error) {
            await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
              ...currentRun,
              status: "error",
              error: error.message,
            });
            void vscode.window.showErrorMessage(
              `Could not resume Model Capability Research: ${error.message}`,
            );
          }
          return;
        }
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
          ...currentRun,
          status: "cancelled",
          cancelledAt: new Date().toISOString(),
          cancelReason: "replaced-by-new-research-scope",
        });
      }
      const run = {
        id: crypto.randomUUID(),
        status: "running",
        vendor: typeof researchOptions.vendor === "string" && researchOptions.vendor.trim()
          ? researchOptions.vendor.trim()
          : null,
        providerName: typeof researchOptions.vendor === "string" && researchOptions.vendor.trim()
          ? getProviderDisplayName(
            researchOptions.vendor.trim(),
            context.globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
          )
          : "All providers",
        nextBatchNumber: 1,
        exhaustedKeys: [],
        activeBatch: null,
        startedAt: new Date().toISOString(),
      };
      try {
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, run);
        await startNextModelCapabilityResearchBatch(run);
      } catch (error) {
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
          ...run,
          status: "error",
          error: error.message,
        });
        void vscode.window.showErrorMessage(
          `Could not start Model Capability Researcher: ${error.message}`,
        );
      }
    }),
    vscode.commands.registerCommand("aro-mgmt.resumeModelCapabilityResearch", async () => {
      const currentRun = getModelCapabilityResearchRun();
      if (!currentRun) {
        void vscode.window.showInformationMessage(
          "No saved model capability research run is available. Start Research all to begin.",
        );
        return;
      }
      try {
        await resumeModelCapabilityResearchRun(currentRun);
      } catch (error) {
        await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
          ...currentRun,
          status: "error",
          error: error.message,
        });
        void vscode.window.showErrorMessage(
          `Could not resume Model Capability Research: ${error.message}`,
        );
      }
    }),
    vscode.commands.registerCommand("aro-mgmt.stopModelCapabilityResearch", async () => {
      const run = getModelCapabilityResearchRun();
      if (!run || run.status !== "running") {
        void vscode.window.showInformationMessage("No model capability research run is active.");
        return;
      }
      await context.globalState.update(MODEL_CAPABILITY_RESEARCH_RUN_KEY, {
        ...run,
        status: "cancelled",
        cancelledAt: new Date().toISOString(),
      });
      void vscode.window.showInformationMessage(
        "Model capability research stopped. Saved progress is preserved; use Resume research to continue.",
      );
    }),
    vscode.commands.registerCommand("aro-mgmt.openAgentCatalog", openAgentCatalog),
    vscode.commands.registerCommand("aro-mgmt.openAgentInventory", openAgentInventory),
    vscode.commands.registerCommand("aro-mgmt.addMarketplace", async () => {
      try {
        const added = await ensureMarketplaceRegistered(vscode);
        await vscode.window.showInformationMessage(
          added
            ? "Aro marketplace added."
            : "Aro marketplace is already registered.",
        );
      } catch (error) {
        await vscode.window.showErrorMessage(
          `Could not add the Aro marketplace: ${error.message}`,
        );
      }
    }),
    vscode.commands.registerCommand("aro-mgmt.openMarketplace", async () => {
      try {
        await ensureMarketplaceRegistered(vscode);
      } catch (error) {
        await vscode.window.showErrorMessage(
          `Could not register the Aro marketplace: ${error.message}`,
        );
        return;
      }
      await vscode.commands.executeCommand("aiCustomization.openMarketplace", {
        section: "plugins",
        searchQuery: "",
        sourceId: "pluginMarketplaces.github:utopikprompt/aro-marketplace",
      });
    }),
    vscode.commands.registerCommand("aro-mgmt.retryAgentDiscovery", () => {
      treeChanges.fire();
      void scheduleAutomaticAgentClassification();
    }),
    vscode.commands.registerCommand("aro-mgmt.openRoutingHealth", openRoutingHealth),
    vscode.commands.registerCommand("aro-mgmt.openRoutingInsights", openRoutingInsights),
    vscode.commands.registerCommand("aro-mgmt.openRequests", openMissingAgentRequests),
    vscode.commands.registerCommand("aro-mgmt.openJudgeMetrics", openJudgeMetrics),
    vscode.commands.registerCommand("aro-mgmt.installAroAgents", () => installAroAgents(vscode)),
    vscode.commands.registerCommand("aro-mgmt.installAroSkills", () => installAroSkills(vscode)),
    vscode.commands.registerCommand("aro-mgmt.openDiagnostics", () => {
      refreshDiagnostics(true);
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
      const document = await vscode.workspace.openTextDocument(
        vscode.Uri.file(item.agent.filePath),
      );
      await vscode.window.showTextDocument(document, { preview: true });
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

  void applyAgentContextKeys();
}

function compareVersions(a, b) {
  if (a === b) return 0;
  if (!a || !b) return null;

  const aParts = a.split('.').map(p => parseInt(p, 10) || 0);
  const bParts = b.split('.').map(p => parseInt(p, 10) || 0);

  const maxLength = Math.max(aParts.length, bParts.length);
  for (let i = 0; i < maxLength; i++) {
    const aVal = i < aParts.length ? aParts[i] : 0;
    const bVal = i < bParts.length ? bParts[i] : 0;

    if (aVal < bVal) return -1;
    if (aVal > bVal) return 1;
  }

  return 0;
}

async function detectPluginSupport(vscode) {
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

module.exports = { activate, deactivate };
