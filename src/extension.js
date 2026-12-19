const vscode = require("vscode");
const crypto = require("node:crypto");
const fs = require("node:fs");
const path = require("node:path");
const { collectDiagnostics } = require("./diagnostics");
const { normalizeMarketplaceRef, checkMarketplaceRegistered: checkMarketplaceRegisteredImpl } = require("./marketplaceDetection");
const { showMarketplaceNotification, installAroAgents, installAroSkills, installAroPlugins } = require("./marketplaceNotification");
const {
  createCapabilityTransferHandlers,
  handleCapabilityTransferMessage,
} = require("./capabilityTransfer");
const {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  normalizeModelInventorySelection,
  createModelInventorySnapshot,
  readFreshModelInventorySnapshot,
} = require("./modelInventorySnapshot");
const {
  PROVIDER_DISPLAY_NAMES_KEY,
  getProviderDisplayName,
  editProviderDisplayName,
} = require("./providerDisplayNames");
const {
  MANAGEMENT_EXTENSION_ID,
  MARKETPLACE_REGISTERED_KEY,
  migrateAgentIds,
  migrateAgentCatalog,
  DISABLED_AGENTS_KEY,
  DISABLED_AGENT_GROUPS_KEY,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  groupAgentsByProvider,
  isAlwaysEnabled,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  MODEL_PREFERENCES_KEY,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  AGENT_CATALOG_SHOW_ARO_KEY,
  MODEL_CAPABILITIES_KEY,
  MODEL_CAPABILITY_RANKINGS_KEY,
  MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
  MODEL_AVAILABILITY_KEY,
  applyAvailabilityObservation,
  MODEL_POLICY_DOMAINS,
  DIFFICULTIES,
  resolveModelPolicyDomain,
  cleanModelPolicyDomainState,
  defaultModelCapabilities,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  MISSING_AGENT_REQUESTS_KEY,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  NO_RIGHT_FIT_ISSUE_TYPE,
  NO_RIGHT_FIT_LABEL,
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
  deduplicateMissingAgentRequests,
  summarizeMissingAgentRequests,
  normalizeJudgeVerdictHistory,
  normalizeJudgeVerdictRecord,
  normalizeJudgeContextRecord,
  getJudgeContextByRequestId,
  migrateJudgeVerdictsFromRoutingHistory,
  summarizeJudgeVerdicts,
  summarizeJudgeMetrics,
  summarizeModelJudgeEvidence,
  normalizeModelPreferences,
  updateModelPreference,
  isModelDownranked,
  normalizeModelPolicy,
  isModelPolicyEnabled,
  normalizeWorkspaceModelPolicy,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  resolveEffectiveEligibleModels,
  normalizeDifficultyMap,
  normalizeModelCandidate,
  normalizeModelCapabilities,
  normalizeModelCapabilityRankings,
  normalizeModelCapabilityResearchProgress,
  normalizeModelAvailabilityState,
  isModelQuarantined,
  claimExpiredQuarantineProbe,
  hasExpiredQuarantineProbeClaim,
  validateModelCapability,
  isCapabilityReferencedByMatrix,
  updateModelCandidatePool,
  resolveModelPolicy,
  resolveModelCandidatePool,
  normalizeModelPolicyMode,
  normalizeModelPolicyModes,
  resolveEffectiveModelAssignment,
  adaptiveModelRecommendation,
  getModelInputCost,
  resolveModelCostProfile,
  summarizeRoutingHistory,
  normalizeRoutingHistory,
  verifiedRoutingHistory,
  routingInsightsEvidence,
  normalizeRoutingRecord,
} = require("./agentManager");

const MODEL_CAPABILITY_RESEARCH_PROMPT_KEY = "aro-mgmt.modelCapabilityResearchPrompt.v1";
const MODEL_CAPABILITY_RESEARCH_RUN_KEY = "aro-mgmt.modelCapabilityResearchRun.v1";
const MODEL_CAPABILITY_RESEARCH_BATCH_SIZE = 10;
const MODEL_CAPABILITY_RESEARCH_MAX_BATCH_ATTEMPTS = 3;
const MODEL_POLICY_INVENTORY_TIMEOUT_MS = 1000;
const DEFAULT_MODEL_CAPABILITY_RESEARCH_PROMPT = [
  "Use reputable model and benchmark registries as discovery sources, then verify exact model versions and task relevance against fetched official and independent public sources.",
  "Treat easy, standard, and complex as task-complexity labels, not model size or provider marketing; do not infer them from an overall leaderboard rank.",
  "Add only positive capability declarations supported by fetched official and independent public sources for the exact model and task; never remove existing declarations.",
  "Record benchmark scores only when the exact models were tested on the same benchmark version, task, metric, scale, and scoring direction.",
  "Process only the exact tuple batch provided by the research controller, persist every examined tuple, and do not claim completion until progress.complete is true.",
  "Mark blocked tuples resumable, never call an unsearched tuple unsupported, and report completed/blocked/unexamined counts.",
  "Routing uses comparable benchmark order only as a default; verified routing outcomes and user preferences take precedence, and incomparable results stay tied.",
].join("\n");
const MAX_MODEL_CAPABILITY_RESEARCH_PROMPT_LENGTH = 8000;

function createModelPolicyInventoryCancellationError() {
  const error = new Error("Model inventory request was cancelled.");
  error.name = "CancellationError";
  return error;
}

async function selectModelPolicyInventory({ selectModels, token, timeoutMs }) {
  if (token?.isCancellationRequested) {
    throw createModelPolicyInventoryCancellationError();
  }
  let timer;
  let cancellationListener;
  const timeout = new Promise((_, reject) => {
    timer = setTimeout(() => {
      reject(new Error(`Model inventory request timed out after ${timeoutMs} ms.`));
    }, timeoutMs);
  });
  const cancellation = new Promise((_, reject) => {
    if (!token) return;
    const cancel = () => reject(createModelPolicyInventoryCancellationError());
    if (token.isCancellationRequested) {
      cancel();
      return;
    }
    cancellationListener = token.onCancellationRequested?.(cancel);
  });
  try {
    return await Promise.race([
      Promise.resolve().then(selectModels),
      timeout,
      cancellation,
    ]);
  } finally {
    clearTimeout(timer);
    cancellationListener?.dispose?.();
  }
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
  modelPolicyInventoryTimeoutMs = MODEL_POLICY_INVENTORY_TIMEOUT_MS,
} = {}) {
  const output = vscode.window.createOutputChannel("Aro Management");
  void showMarketplaceNotification(vscode, context);
  async function selectModelsForDisplay() {
    return vscode.lm.selectChatModels();
  }
  let modelInventoryRefreshSequence = 0;
  let modelInventorySnapshotWriteQueue = Promise.resolve();
  let activationModelInventoryRefreshPromise = null;
  async function refreshModelInventorySnapshot({ token } = {}) {
    const requestId = ++modelInventoryRefreshSequence;
    const selectedModels = await selectModelPolicyInventory({
      selectModels: selectModelsForDisplay,
      token,
      timeoutMs: modelPolicyInventoryTimeoutMs,
    });
    const { identities, uniqueModels } =
      normalizeModelInventorySelection(selectedModels);
    const snapshot = createModelInventorySnapshot(identities);
    const committed = await (modelInventorySnapshotWriteQueue =
      modelInventorySnapshotWriteQueue.catch(() => {}).then(async () => {
        if (requestId !== modelInventoryRefreshSequence) return false;
        await context.workspaceState.update(MODEL_INVENTORY_SNAPSHOT_KEY, snapshot);
        return requestId === modelInventoryRefreshSequence;
      }));
    return { models: uniqueModels, snapshot, committed };
  }
  const activationStartedAt = performance.now();
  const timingEnabled = Boolean(vscode.ExtensionMode)
    && context.extensionMode === vscode.ExtensionMode.Development;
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
  const managementExtension = vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID);

  const stateMigrationStartedAt = startTiming("Extension state migration");
  const storedDisabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
  const disabledAgents = migrateAgentIds(storedDisabledAgents);
  if (JSON.stringify(disabledAgents) !== JSON.stringify(storedDisabledAgents)) {
    await context.globalState.update(DISABLED_AGENTS_KEY, disabledAgents);
  }
  const storedDisabledAgentGroups = context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []);
  const disabledAgentGroups = Array.isArray(storedDisabledAgentGroups)
    ? [...new Set(storedDisabledAgentGroups.filter((group) => typeof group === "string"))]
    : [];
  if (JSON.stringify(disabledAgentGroups) !== JSON.stringify(storedDisabledAgentGroups)) {
    await context.globalState.update(DISABLED_AGENT_GROUPS_KEY, disabledAgentGroups);
  }
  const storedAgentCatalog = context.globalState.get(AGENT_CATALOG_KEY, {});
  const migratedAgentCatalog = migrateAgentCatalog(storedAgentCatalog);
  const cleanedDomainState = cleanModelPolicyDomainState({
    catalog: migratedAgentCatalog,
    policy: context.globalState.get(MODEL_POLICY_KEY),
    modes: context.globalState.get(MODEL_POLICY_MODE_KEY),
    capabilities: context.globalState.get(MODEL_CAPABILITIES_KEY),
  });
  if (JSON.stringify(cleanedDomainState.catalog) !== JSON.stringify(storedAgentCatalog)) {
    await context.globalState.update(AGENT_CATALOG_KEY, cleanedDomainState.catalog);
  }
  if (JSON.stringify(cleanedDomainState.policy) !== JSON.stringify(
    context.globalState.get(MODEL_POLICY_KEY),
  )) {
    await context.globalState.update(MODEL_POLICY_KEY, cleanedDomainState.policy);
  }
  if (JSON.stringify(cleanedDomainState.modes) !== JSON.stringify(
    context.globalState.get(MODEL_POLICY_MODE_KEY),
  )) {
    await context.globalState.update(MODEL_POLICY_MODE_KEY, cleanedDomainState.modes);
  }
  if (JSON.stringify(cleanedDomainState.capabilities) !== JSON.stringify(
    context.globalState.get(MODEL_CAPABILITIES_KEY),
  )) {
    await context.globalState.update(MODEL_CAPABILITIES_KEY, cleanedDomainState.capabilities);
  }
  endTiming("Extension state migration", stateMigrationStartedAt);

  const agentDiscoveryStartedAt = startTiming("Agent discovery");
  let discoveredAgents = [];
  try {
    discoveredAgents = applyAgentCatalog(getAgents(vscode, disabledAgents));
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

  function getModelPolicy() {
    const globalPolicy = context.globalState.get(MODEL_POLICY_KEY);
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
    const stored = context.globalState.get(MODEL_CAPABILITIES_KEY, []);
    return normalizeModelCapabilities(stored);
  }

  function getModelCapabilityRankings() {
    return normalizeModelCapabilityRankings(
      context.globalState.get(MODEL_CAPABILITY_RANKINGS_KEY, []),
    );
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
    return `${tuple.vendor}/${tuple.id}|${tuple.domain}|${tuple.difficulty}`;
  }

  function isResearchTupleComplete(tuple, capabilities, progressByKey) {
    const progress = progressByKey.get(researchTupleKey(tuple));
    const coverageComplete = progress?.status === "supported"
      || progress?.status === "unsupported";
    const declared = capabilities.some((capability) =>
      capability.id === tuple.id && capability.vendor === tuple.vendor
      && capability.domain === tuple.domain
      && capability.difficulty === tuple.difficulty,
    );
    return coverageComplete && (!declared || progress.rankingReviewed === true);
  }

  async function getPendingModelCapabilityResearchTuples(
    excludedKeys = [],
    modelInventory,
    scopedVendor,
  ) {
    const models = modelInventory ?? await vscode.lm.selectChatModels();
    const validModels = models.filter((model) =>
      typeof model?.id === "string" && model.id
      && typeof model?.vendor === "string" && model.vendor.trim(),
    ).filter((model) => !scopedVendor || model.vendor.trim() === scopedVendor);
    const capabilities = getModelCapabilities();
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
        for (const difficulty of ["easy", "standard", "complex"]) {
          const tuple = {
            id: model.id,
            vendor: model.vendor.trim(),
            domain,
            difficulty,
          };
          if (!isResearchTupleComplete(tuple, capabilities, progressByKey)
            && !excluded.has(researchTupleKey(tuple))) {
            pending.push(tuple);
          }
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
      `- ${tuple.vendor}/${tuple.id} | ${tuple.domain} | ${tuple.difficulty}`,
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
      `Read aroGetModelCapabilityResearchContext with ${contextInput} for the scoped inventory, declarations, rankings, and coverageProgress ledger.`,
      "For every listed tuple, save a supported/unsupported coverage assessment based on fetched official and independent public sources; if evidence cannot be completed, mark it blocked with a concrete reason. For every declared tuple, include a matching ranking assessment and mark rankingReviewed only when that assessment is saved.",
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
    const models = await vscode.lm.selectChatModels();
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
            ? `Model capability research completed for ${run.providerName}: every provider model/domain/difficulty tuple and required ranking was reviewed.`
            : "Model capability research completed: every detected model/domain/difficulty tuple and required ranking was reviewed.",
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
      const capabilities = getModelCapabilities();
      const progressByKey = new Map(getModelCapabilityResearchProgress().map((entry) => [
        researchTupleKey(entry),
        entry,
      ]));
      const unfinished = resumedRun.activeBatch.tuples.filter((tuple) =>
        !isResearchTupleComplete(tuple, capabilities, progressByKey),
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

    const capabilities = getModelCapabilities();
    const progressByKey = new Map(getModelCapabilityResearchProgress().map((entry) => [
      researchTupleKey(entry),
      entry,
    ]));
    const unfinished = run.activeBatch.tuples.filter((tuple) =>
      !isResearchTupleComplete(tuple, capabilities, progressByKey),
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
    setTimeout(() => {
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
        .finally(() => scheduledResearchContinuations.delete(batchId));
    }, 1000);
  }

  function getScopedModelPreferences(scope) {
    const state = scope === "workspace" ? context.workspaceState : context.globalState;
    return normalizeModelPreferences(state.get(MODEL_PREFERENCES_KEY, []));
  }

  function getEffectiveModelPreferences(scope) {
    const globalPreferences = getScopedModelPreferences("global");
    return scope === "workspace"
      ? normalizeModelPreferences([
        ...globalPreferences,
        ...getScopedModelPreferences("workspace"),
      ])
      : globalPreferences;
  }

  async function setModelPreference(change) {
    if (!["global", "workspace"].includes(change?.scope)) {
      throw new Error("Choose Global or Workspace preference scope.");
    }
    if (change.scope === "workspace" && !getWorkspaceKey()) {
      throw new Error("Open a workspace folder to save a Workspace model preference.");
    }
    const state = change.scope === "workspace" ? context.workspaceState : context.globalState;
    const result = updateModelPreference(
      state.get(MODEL_PREFERENCES_KEY, []),
      change,
    );
    if (!result.accepted) throw new Error(result.reason);
    if (result.changed) {
      await state.update(MODEL_PREFERENCES_KEY, result.preferences);
      modelSettingsState?.refresh?.();
      routingInsightsState?.refresh?.();
    }
    return result;
  }

  async function seedDefaultModelCapabilities(models) {
    if (context.globalState.get(MODEL_CAPABILITIES_KEY) !== undefined) return;
    const defaults = defaultModelCapabilities(models);
    if (defaults.length === 0) return;
    await context.globalState.update(MODEL_CAPABILITIES_KEY, defaults);
  }

  function getModelPolicyFromWorkspaceDocument(workspaceDocument) {
    const globalPolicy = normalizeModelPolicy(
      context.globalState.get(MODEL_POLICY_KEY),
    );
    const workspaceKey = getWorkspaceKey();
    const globalModes = normalizeModelPolicyModes(
      context.globalState.get(MODEL_POLICY_MODE_KEY),
    );
    return {
      ...(globalPolicy.enabled !== undefined ? { enabled: globalPolicy.enabled } : {}),
      domains: globalPolicy.domains,
      mode: globalModes.system ?? "auto",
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
    if (!isObject(value) || value.version !== 1) {
      return "must use JSON schema version 1.";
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
      for (const [domain, assignments] of Object.entries(value.domains)) {
        if (!isObject(assignments)) return `domains.${domain} must be an object.`;
        for (const [difficulty, selection] of Object.entries(assignments)) {
          if (!DIFFICULTIES.includes(difficulty)) {
            return `domains.${domain}.${difficulty} is not a supported difficulty.`;
          }
          const candidates = Array.isArray(selection) ? selection : [selection];
          if (!candidates.every(validCandidate)) {
            return `domains.${domain}.${difficulty} must contain valid model identities.`;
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
      return {
        filePath: location.filePath,
        document: normalizeWorkspaceModelPolicy(value),
        rawDocument: value,
        error: null,
      };
    }

    const current = readExistingFile();
    return current.missing
      ? { filePath: location.filePath, document: empty, error: null }
      : current;
  }

  function cleanWorkspaceModelPolicyFile() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    const workspaceUri = folders.length === 1
      ? folders[0].uri
      : folders.length > 1
        ? vscode.workspace.workspaceFile
        : null;
    if (!workspaceUri?.fsPath || (workspaceUri.scheme
      && workspaceUri.scheme !== "file")) {
      if (folders.length > 0) {
        output.appendLine(
          "[Aro Management] Skipped persisted model-policy domain cleanup: the workspace file is not on a safely accessible local filesystem.",
        );
      }
      return;
    }
    const root = folders.length === 1
      ? workspaceUri.fsPath
      : path.dirname(workspaceUri.fsPath);
    const filePath = path.join(root, ".vscode", "aro-model-policy.json");
    let document;
    try {
      document = JSON.parse(fs.readFileSync(filePath, "utf8"));
    } catch (error) {
      if (error.code !== "ENOENT") {
        output.appendLine(
          `[Aro Management] Could not clean workspace model-policy domains at ${filePath}: ${error.message}`,
        );
      }
      return;
    }
    const validationError = workspaceModelPolicyError(document, true);
    if (validationError) {
      output.appendLine(
        `[Aro Management] Skipped persisted model-policy domain cleanup at ${filePath}: ${validationError}`,
      );
      return;
    }
    const originalDomains = document.domains;
    if (!originalDomains || typeof originalDomains !== "object" || Array.isArray(originalDomains)) {
      return;
    }
    const domains = Object.fromEntries(Object.entries(originalDomains).filter(([domain]) =>
      MODEL_POLICY_DOMAINS.includes(domain),
    ));
    if (JSON.stringify(domains) === JSON.stringify(originalDomains)) return;
    try {
      fs.writeFileSync(filePath, `${JSON.stringify({ ...document, domains }, null, 2)}\n`, "utf8");
    } catch (error) {
      output.appendLine(
        `[Aro Management] Could not persist workspace model-policy domain cleanup at ${filePath}: ${error.message}`,
      );
    }
  }

  cleanWorkspaceModelPolicyFile();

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

  function getRoutingMatrixDomainNames(agents = [], policy = null) {
    const globalPolicy = normalizeModelPolicy(
      context.globalState.get(MODEL_POLICY_KEY),
    );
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
    const models = await vscode.lm.selectChatModels();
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
      `The complete modelPolicyDomain registry is exactly: ${MODEL_POLICY_DOMAINS.join(", ")}.`,
      "Also assign a separate modelPolicyDomain from that exact registry. Do not use the display domain as a substitute.",
      "Choose the closest supported modelPolicyDomain; use General when no narrower domain is justified. Return the exact spelling and case. Never invent, alias, or alter a modelPolicyDomain.",
      "Return a JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Display domain","modelPolicyDomain":"Canonical model-policy domain","description":"Short evidence summary","source":"Aro"}]}',
      "Do not include markdown, comments, or agents not in the inventory.",
      "Preserve the agent id exactly.",
    ].join("\n");
    const prompt = [
      typeof customPrompt === "string" && customPrompt.trim()
        ? customPrompt.trim()
        : defaultInstructions,
      "Output requirements: return only a valid JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Display domain","modelPolicyDomain":"Canonical model-policy domain","description":"Short evidence summary","source":"Aro"}]}',
      `Every modelPolicyDomain must exactly match one value in this registry: ${MODEL_POLICY_DOMAINS.join(", ")}. Keep domain and modelPolicyDomain separate.`,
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
      const modelPolicyDomain = resolveModelPolicyDomain(entry.modelPolicyDomain);
      if (!modelPolicyDomain) {
        throw new Error(`Classifier returned a noncanonical model-policy domain for ${entry.id}.`);
      }
      return {
        id: entry.id,
        domain: entry.domain.trim(),
        modelPolicyDomain,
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

  function registerRoutingTools() {
    const routingTool = vscode.lm.registerTool("aroRecordRoutingOutcome", {
      async invoke({ input }) {
        const record = normalizeRoutingRecord({
          ...input,
          timestamp: new Date().toISOString(),
        });
        if (!record) throw new Error("Invalid routing outcome.");
        const current = normalizeRoutingHistory(
          context.workspaceState.get(ROUTING_HISTORY_KEY, []),
        );
        const next = [...current, record].slice(-100);
        await context.workspaceState.update(ROUTING_HISTORY_KEY, next);
        treeChanges.fire();
        modelSettingsState?.refresh?.();
        routingHealthState?.refresh?.();
        return createLanguageModelToolResult({ recorded: true, total: next.length });
      },
    });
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
        const now = new Date().toISOString();
        const record = normalizeMissingAgentRequest({
          ...input,
          id: crypto.randomUUID(),
          status: "review",
          createdAt: now,
          updatedAt: now,
        });
        if (!record) {
          throw new Error(
            "Invalid NO_RIGHT_FIT request. event must be NO_RIGHT_FIT, targetRepository must be UtopikPrompt/aro-agents-for-copilot, and requestedTask/suggestedRole must be sanitized.",
          );
        }
        const current = normalizeMissingAgentRequestHistory(
          context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, []),
        );
        const deduplication = deduplicateMissingAgentRequests(current, record);
        if (deduplication.duplicate) {
          const existing = deduplication.existing;
          const next = current.map((entry) =>
            entry.id === existing.id
              ? { ...entry, updatedAt: now }
              : entry,
          );
          await context.workspaceState.update(MISSING_AGENT_REQUESTS_KEY, next);
          treeChanges.fire();
          routingInsightsState?.refresh?.();
          if (typeof openMissingAgentRequests === "function") {
            openMissingAgentRequests(existing.id);
          }
          return createLanguageModelToolResult({
            recorded: true,
            duplicate: true,
            id: existing.id,
            dedupKey: existing.dedupKey,
            state: existing.status,
            targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
            issueCreated: false,
          });
        }
        const next = [...current, record].slice(-200);
        await context.workspaceState.update(MISSING_AGENT_REQUESTS_KEY, next);
        treeChanges.fire();
        routingInsightsState?.refresh?.();
        if (typeof openMissingAgentRequests === "function") {
          openMissingAgentRequests(record.id);
        }
        return createLanguageModelToolResult({
          recorded: true,
          duplicate: false,
          id: record.id,
          dedupKey: record.dedupKey,
          state: record.status,
          targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
          issueCreated: false,
        });
      },
    });
    const judgeContextTool = vscode.lm.registerTool("aroBeginJudgeContext", {
      async invoke({ input }) {
        const contextRecord = normalizeJudgeContextRecord({ ...input });
        if (!contextRecord) throw new Error("Invalid judge context");
        const current = context.workspaceState.get(JUDGE_CONTEXT_KEY, []);
        const next = [...current, contextRecord].slice(-100);
        await context.workspaceState.update(JUDGE_CONTEXT_KEY, next);
        return createLanguageModelToolResult({ recorded: true, total: next.length });
      },
    });

    const judgeVerdictTool = vscode.lm.registerTool("aroRecordJudgeVerdict", {
      async invoke({ input }) {
        const contextRecords = context.workspaceState.get(JUDGE_CONTEXT_KEY, []);
        const requestId = input?.requestId;
        const contextRecord = requestId ? getJudgeContextByRequestId(contextRecords, requestId) : null;
        const record = normalizeJudgeVerdictRecord({ ...input }, contextRecord);
        if (!record) throw new Error("Invalid judge verdict");

        const currentWorkspace = context.workspaceState.get(JUDGE_VERDICTS_KEY, []);
        const currentGlobal = context.globalState.get(JUDGE_VERDICTS_GLOBAL_KEY, []);
        const hasIdentity = Boolean(record.requestId && record.reviewPhase);
        const sameVerdict = (candidate) => (
          hasIdentity
          && candidate?.requestId === record.requestId
          && candidate?.reviewPhase === record.reviewPhase
        );
        const existing = currentWorkspace.find(sameVerdict)
          || currentGlobal.find(sameVerdict);
        if (existing) {
          judgeMetricsState?.refresh?.();
          return createLanguageModelToolResult({
            recorded: true,
            duplicate: true,
            total: currentWorkspace.length,
          });
        }

        const nextWorkspace = [...currentWorkspace, record].slice(-100);
        const nextGlobal = [...currentGlobal, record].slice(-100);
        await context.workspaceState.update(JUDGE_VERDICTS_KEY, nextWorkspace);
        await context.globalState.update(JUDGE_VERDICTS_GLOBAL_KEY, nextGlobal);

        judgeMetricsState?.refresh?.();
        return createLanguageModelToolResult({ recorded: true, total: nextWorkspace.length });
      },
    });
    return vscode.Disposable ? vscode.Disposable.from(
      routingTool,
      feedbackTool,
      missingAgentRequestTool,
      judgeContextTool,
      judgeVerdictTool,
    ) : {
      dispose() {
        routingTool.dispose?.();
        feedbackTool.dispose?.();
        missingAgentRequestTool.dispose?.();
        judgeContextTool.dispose?.();
        judgeVerdictTool.dispose?.();
      },
    };
  }

  function applyAgentCatalog(agents) {
    const catalog = getAgentCatalog();
    return agents.map((agent) => {
      const entry = catalog[agent.id];
      const provider = agent.manageable === false
        ? (agent.provenance === "Workspace agent" ? "Workspace" : "User")
        : agent.provider || "Other";
      const domain = entry && typeof entry.domain === "string" && entry.domain.trim()
        ? entry.domain.trim()
        : agent.domain || "Miscellaneous";
      const modelPolicyDomain = resolveModelPolicyDomain(entry?.modelPolicyDomain);
      if (!entry || typeof entry.domain !== "string" || !entry.domain.trim()) {
        return {
          ...agent,
          provider,
          domain,
          modelPolicyDomain,
        };
      }
      return {
        ...agent,
        domain,
        modelPolicyDomain,
        provider,
      };
    });
  }

  function registerAgentCatalogTools() {
    return [
      vscode.lm.registerTool("aroGetAgentCatalog", {
        async invoke(invocation = {}) {
          const input = invocation?.input;
          if (
            input !== undefined
            && (!input || typeof input !== "object" || Array.isArray(input))
          ) {
            throw new Error("Invalid agent catalog input.");
          }
          const hasIds = input !== undefined && Object.hasOwn(input, "ids");
          const hasName = input !== undefined && Object.hasOwn(input, "name");
          const hasSelector = input !== undefined && Object.hasOwn(input, "selector");
          if ([hasIds, hasName, hasSelector].filter(Boolean).length > 1) {
            throw new Error("Provide only one agent catalog selector.");
          }
          const ids = hasIds ? input.ids : undefined;
          if (
            hasIds
            && (
              !Array.isArray(ids)
              || ids.length > 100
              || ids.some((id) =>
                typeof id !== "string" || id.trim().length === 0 || id.length > 300)
            )
          ) {
            throw new Error("Invalid agent catalog IDs.");
          }
          const name = hasName ? input.name : undefined;
          if (
            hasName
            && (
              typeof name !== "string"
              || name.trim().length === 0
              || name.length > 300
            )
          ) {
            throw new Error("Invalid agent catalog name.");
          }
          const selector = hasSelector ? input.selector : undefined;
          if (
            hasSelector
            && (
              typeof selector !== "string"
              || selector.trim().length === 0
              || selector.length > 300
            )
          ) {
            throw new Error("Invalid agent catalog selector.");
          }
          const agents = applyAgentCatalog(
            getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
          );
          if (hasIds) {
            const requestedIds = new Set(ids);
            return createLanguageModelToolResult({
              agents: agents
                .filter((agent) => requestedIds.has(agent.id))
                .map((agent) => ({
                  id: agent.id,
                  modelPolicyDomain: agent.modelPolicyDomain,
                  tools: readAgentSourceTools(agent.source),
                })),
            });
          }
          if (hasName) {
            const matches = agents
              .filter((agent) => agent.name === name)
              .map((agent) => ({
                id: agent.id,
                name: agent.name,
                modelPolicyDomain: agent.modelPolicyDomain,
                tools: readAgentSourceTools(agent.source),
              }));
            return createLanguageModelToolResult({
              agents: matches,
              ...(matches.length > 1 ? { ambiguous: true } : {}),
            });
          }
          if (hasSelector) {
            const idMatch = agents.find((agent) => (
              agent.id === selector
              || agent.runtimeId === selector
              || agent.fileId === selector
              || (typeof agent.filePath === "string"
                && path.basename(agent.filePath).replace(/\.agent\.md$/i, "") === selector)
            ));
            const matches = idMatch
              ? [idMatch]
              : agents.filter((agent) => agent.name === selector);
            return createLanguageModelToolResult({
              agents: matches.map((agent) => ({
                id: agent.id,
                name: agent.name,
                modelPolicyDomain: agent.modelPolicyDomain,
                tools: readAgentSourceTools(agent.source),
              })),
              ...(matches.length > 1 ? { ambiguous: true } : {}),
            });
          }
          const catalog = getAgentCatalog();
          return createLanguageModelToolResult({
            agents: applyAgentCatalog(agents).map((agent) => ({
              id: agent.id,
              name: agent.name,
              domain: agent.domain,
              modelPolicyDomain: agent.modelPolicyDomain,
              description: agent.source?.match(/^---[\s\S]*?description:\s*(.+)$/m)?.[1]?.trim() ?? "",
              tools: readAgentSourceTools(agent.source),
              catalogEntry: catalog[agent.id] ?? null,
            })),
          });
        },
      }),
      vscode.lm.registerTool("aroUpdateAgentCatalog", {
        async invoke({ input }) {
          if (!Array.isArray(input.entries)) throw new Error("Invalid catalog entries.");
          const next = { ...getAgentCatalog() };
          for (const entry of input.entries) {
            if (!entry || typeof entry.id !== "string" || !entry.id) continue;
            if (typeof entry.domain !== "string" || !entry.domain.trim()) continue;
            const existing = next[entry.id] ?? {};
            const policy = getModelPolicy();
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
            };
          }
          await context.globalState.update(AGENT_CATALOG_KEY, next);
          treeChanges.fire();
          return createLanguageModelToolResult({ updated: Object.keys(next).length });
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

  function registerModelPolicyTool() {
    return vscode.lm.registerTool("aroGetModelPolicy", {
      prepareInvocation({ input }) {
        return {
          invocationMessage: `Reading model policy for ${input.domain ?? "system"} / ${input.difficulty}`,
        };
      },
      async invoke({ input }) {
        if (!["easy", "standard", "complex"].includes(input.difficulty)) {
          throw new Error("Invalid difficulty.");
        }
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

        if (input.domain !== undefined && input.domain !== null
          && input.domain !== "" && !resolveModelPolicyDomain(input.domain)) {
          throw new Error("Model-policy domain must exactly match the canonical registry.");
        }
        const policy = getModelPolicy();
        if (!isModelPolicyEnabled(policy)) {
          return createLanguageModelToolResult({
            domain: resolvePolicyDomain(input.domain),
            difficulty: input.difficulty,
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
        const inventory = readFreshModelInventorySnapshot(
          context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
        );
        if (inventory.inventoryStatus !== "cached-fresh") {
          return createLanguageModelToolResult({
            domain: resolvePolicyDomain(input.domain),
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
            inventoryStatus: inventory.inventoryStatus,
            inventoryAgeMs: inventory.inventoryAgeMs,
            ...(inventory.inventoryCheckedAt
              ? { inventoryCheckedAt: inventory.inventoryCheckedAt }
              : {}),
            reason: inventory.reason,
            candidates: [],
            moreCandidatesAvailable: false,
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
        const capabilities = getModelCapabilities();
        const availabilityState = normalizeModelAvailabilityState(
          context.workspaceState.get(MODEL_AVAILABILITY_KEY, {}),
        );
        const now = Date.now();
        const domain = resolvePolicyDomain(input.domain);
        const excludedIdentities = new Set(excludeModels.map((model) =>
          `${model.vendor}\u0000${model.id}`,
        ));
        const disabledModels = effectiveDisabledModels(policy);
        const routableModels = eligibleModels.filter((model) => {
          if (excludedIdentities.has(`${model.vendor}\u0000${model.id}`)) return false;
          if (!getAgentModelArgument(model)) return false;
          if (isModelQuarantined(availabilityState, model, now)) return false;
          const availabilityRecord = availabilityState[`${model.vendor}\u0000${model.id}`];
          return !availabilityRecord?.quarantinedUntil
            || !hasExpiredQuarantineProbeClaim(availabilityState, model, now);
        });
        const preferences = getEffectiveModelPreferences("workspace");
        const capabilityRankings = getModelCapabilityRankings();
        const history = normalizeRoutingHistory(
          context.workspaceState.get(ROUTING_HISTORY_KEY, []),
        );
        const resolved = resolveEffectiveModelAssignment({
          policy,
          target: {
            ...input,
            domain,
          },
          history,
          capabilities,
          capabilityRankings,
          preferences,
          eligibleModels: routableModels,
          availabilityState,
          now,
        });
        const resolvedDifficulty = resolved?.difficulty ?? input.difficulty;
        const difficultyOrder = ["complex", "standard", "easy"];
        const diagnosticDifficulties = difficultyOrder.slice(
          difficultyOrder.indexOf(input.difficulty),
          resolved?.eligible
            ? difficultyOrder.indexOf(resolvedDifficulty) + 1
            : difficultyOrder.length,
        );
        const diagnosticIdentities = new Set();
        const candidateDiagnostics = diagnosticDifficulties.flatMap((difficulty) => {
          const assignment = resolveModelCandidatePool(policy, {
            ...input,
            domain,
            difficulty,
          }, capabilities);
          return (assignment.candidates ?? []).flatMap((candidate) => {
            const identity = `${candidate.vendor}\u0000${candidate.id}`;
            if (diagnosticIdentities.has(identity)) return [];
            diagnosticIdentities.add(identity);
            const detectedModel = available.find((model) =>
              model.id === candidate.id && model.vendor === candidate.vendor,
            );
            const capabilityDeclared = normalizeModelCapabilities(capabilities).some((entry) =>
              entry.id === candidate.id
              && entry.vendor === candidate.vendor
              && entry.domain === domain
              && entry.difficulty === difficulty,
            );
            const status = !isModelEnabled(candidate, disabledModels)
              ? "disabled-by-policy"
              : !detectedModel
                ? "not-detected"
                : !capabilityDeclared
                  ? "capability-not-declared"
                  : isModelQuarantined(availabilityState, candidate, now)
                    ? "quarantined"
                    : excludedIdentities.has(identity)
                      ? "excluded-by-previous-lookup"
                      : !getAgentModelArgument(detectedModel)
                        ? "unsupported-for-agent-routing"
                        : "not-eligible";
            return [{ vendor: candidate.vendor, id: candidate.id, status }];
          });
        });
        const candidateExclusionReason = candidateDiagnostics.length
          ? ` Candidate status: ${candidateDiagnostics.map(({ vendor, id, status }) =>
            `${vendor}/${id}: ${status}`,
          ).join("; ")}.`
          : "";
        const adaptive = adaptiveModelRecommendation({
          history,
          eligibleModels: routableModels,
          capabilities,
          capabilityRankings,
          preferences,
          domain,
          difficulty: resolvedDifficulty,
        });
        if (!resolved || resolved.source === "none") {
          return createLanguageModelToolResult({
            ...inventoryMetadata,
            domain,
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
            reason: `${resolved?.reason ?? "No eligible model is available for the current policy."}${candidateExclusionReason}`,
            learningMode: adaptive.mode,
            rankBasis: adaptive.rankBasis,
            exactSamples: adaptive.exactSamples,
            pooledSamples: adaptive.pooledSamples,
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
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
            reason: `No eligible model is available for the current policy.${candidateExclusionReason}`,
            learningMode: adaptive.mode,
            rankBasis: adaptive.rankBasis,
            exactSamples: adaptive.exactSamples,
            pooledSamples: adaptive.pooledSamples,
            candidateDiagnostics,
            moreCandidatesAvailable: false,
          });
        }
        const orderedCandidates = resolved.candidates ?? [resolved];
        const selected = orderedCandidates[0] ?? resolved;
        const selectedAvailability = availabilityState[
          `${selected.vendor}\u0000${selected.id}`
        ];
        if (selectedAvailability?.quarantinedUntil
          && selectedAvailability.quarantinedUntil <= now
          && !claimExpiredQuarantineProbe(availabilityState, selected, now)) {
          throw new Error("The selected model's quarantine probe was already claimed.");
        }
        return createLanguageModelToolResult({
          ...inventoryMetadata,
          domain,
          difficulty: input.difficulty,
          resolvedDifficulty,
          source: resolved.source,
          configured: true,
          eligible: true,
          modelId: selected.id,
          vendor: selected.vendor,
          modelName: selected.name,
          modelArgument: getAgentModelArgument(selected),
          candidates: [{
            ...selected,
            eligible: true,
            modelArgument: getAgentModelArgument(selected),
          }],
          moreCandidatesAvailable: orderedCandidates.length > 1,
          learningMode: adaptive.mode,
          rankBasis: resolved.rankBasis ?? adaptive.rankBasis,
          exactSamples: adaptive.exactSamples,
          pooledSamples: adaptive.pooledSamples,
          learningScore: adaptive.score,
          ...(resolved.requestedDifficulty !== resolved.difficulty
            ? { fallbackFromDifficulty: resolved.requestedDifficulty }
            : {}),
        });
      },
    });
  }

  function registerModelPreferenceTool() {
    return vscode.lm.registerTool("aroSetModelPreference", {
      prepareInvocation({ input }) {
        return {
          invocationMessage: `Updating model priority for ${input?.domain ?? "the selected domain"}`,
        };
      },
      async invoke({ input }) {
        if (input?.confirmed !== true) {
          throw new Error("Confirm the exact model, domain, difficulty, and scope before saving.");
        }
        if (!MODEL_POLICY_DOMAINS.includes(input.domain)) {
          throw new Error("Model preference domain must exactly match the canonical registry.");
        }
        if (input.action === "downrank") {
          const models = await vscode.lm.selectChatModels();
          if (!Array.isArray(models) || !models.some((model) =>
            model?.id === input.id && model?.vendor === input.vendor,
          )) {
            throw new Error("The requested model identity is not in the current Chat model inventory.");
          }
        } else if (input.action !== "restore") {
          throw new Error("Choose downrank or restore.");
        }
        const result = await setModelPreference(input);
        return createLanguageModelToolResult({
          accepted: true,
          changed: result.changed,
          action: input.action,
          scope: input.scope,
          modelId: input.id,
          vendor: input.vendor,
          domain: input.domain,
          difficulty: input.difficulty,
          note: "This preference changes ranking only; it does not change eligibility or outcome evidence.",
        });
      },
    });
  }

  function registerModelAvailabilityObservationTool() {
    return vscode.lm.registerTool("aroRecordModelAvailabilityObservation", {
      async invoke({ input }) {
        const current = normalizeModelAvailabilityState(
          context.workspaceState.get(MODEL_AVAILABILITY_KEY, {}),
        );
        const transition = applyAvailabilityObservation(current, input);
        if (!transition.accepted) {
          throw new Error("Provide only a closed typed synthetic failure or verified resolved-model success observation.");
        }
        await context.workspaceState.update(MODEL_AVAILABILITY_KEY, transition.state);
        return createLanguageModelToolResult({
          accepted: true,
          state: transition.state,
          quarantined: transition.quarantined ?? false,
          quarantinedUntil: transition.quarantinedUntil ?? null,
          note: "Synthetic state transition only; this does not detect or verify a live runtime failure or model resolution.",
        });
      },
    });
  }

  function registerModelCapabilityResearchTools() {
    const readContext = vscode.lm.registerTool("aroGetModelCapabilityResearchContext", {
      async invoke({ input } = {}) {
        const detectedModels = await vscode.lm.selectChatModels();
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
        const tupleCount = validModels.length * MODEL_POLICY_DOMAINS.length * 3;
        const requestedOffset = Number.isInteger(input?.offset) && input.offset >= 0
          ? input.offset
          : 0;
        const requestedLimit = Number.isInteger(input?.limit) && input.limit > 0
          ? Math.min(input.limit, 100)
          : 100;
        const offset = Math.min(requestedOffset, tupleCount);
        const difficulties = ["easy", "standard", "complex"];
        const existingCapabilities = getModelCapabilities().filter((entry) =>
          !requestedVendor || entry.vendor === requestedVendor,
        );
        const existingRankings = getModelCapabilityRankings().filter((entry) =>
          !requestedVendor || entry.vendor === requestedVendor,
        );
        const progressEntries = getModelCapabilityResearchProgress();
        const researchRun = activeRun;
        const progressByKey = new Map(progressEntries.map((entry) => [
          `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}`,
          entry,
        ]));
        const tuples = [];
        for (const model of validModels) {
          for (const domain of MODEL_POLICY_DOMAINS) {
            for (const difficulty of difficulties) {
              const capability = {
                id: model.id,
                vendor: model.vendor,
                domain,
                difficulty,
              };
              const key = `${model.vendor}/${model.id}|${domain}|${difficulty}`;
              tuples.push({
                ...capability,
                declared: existingCapabilities.some((entry) =>
                  entry.id === model.id && entry.vendor === model.vendor
                  && entry.domain === domain && entry.difficulty === difficulty,
                ),
                progress: progressByKey.get(key) ?? null,
                rankingReviewed: progressByKey.get(key)?.rankingReviewed === true,
                rankingPresent: existingRankings.some((entry) =>
                  entry.id === model.id && entry.vendor === model.vendor
                  && entry.domain === domain && entry.difficulty === difficulty,
                ),
              });
            }
          }
        }
        const currentProgress = progressEntries.filter((entry) =>
          !requestedVendor || entry.vendor === requestedVendor,
        );
        const coverageCompleted = currentProgress.filter((entry) =>
          entry.status === "supported" || entry.status === "unsupported",
        ).length;
        const declaredKeys = new Set(existingCapabilities.map((entry) =>
          `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}`,
        ));
        const progressByCurrentKey = new Map(currentProgress.map((entry) => [
          `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}`,
          entry,
        ]));
        const rankingsPending = tuples.filter((tuple) => {
          const key = `${tuple.vendor}/${tuple.id}|${tuple.domain}|${tuple.difficulty}`;
          return declaredKeys.has(key)
            && progressByCurrentKey.get(key)?.rankingReviewed !== true;
        }).length;
        const completed = tuples.filter((tuple) => {
          const key = `${tuple.vendor}/${tuple.id}|${tuple.domain}|${tuple.difficulty}`;
          const progress = progressByCurrentKey.get(key);
          const coverageDone = progress?.status === "supported"
            || progress?.status === "unsupported";
          return coverageDone
            && (!declaredKeys.has(key) || progress.rankingReviewed === true);
        }).length;
        const counts = {
          total: tupleCount,
          completed,
          coverageCompleted,
          supported: currentProgress.filter((entry) => entry.status === "supported").length,
          unsupported: currentProgress.filter((entry) => entry.status === "unsupported").length,
          blocked: currentProgress.filter((entry) => entry.status === "blocked").length,
          rankingsPending,
          unexamined: tupleCount - coverageCompleted,
        };
        const page = tuples.slice(offset, offset + requestedLimit);
        return createLanguageModelToolResult({
          domains: [...MODEL_POLICY_DOMAINS],
          difficulties,
          models: validModels,
          existingCapabilities,
          existingRankings,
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
        const rankingAssessments = input?.rankingAssessments ?? [];
        const coverageAssessments = input?.coverageAssessments ?? [];
        if (!Array.isArray(proposals) || proposals.length > 100
          || !Array.isArray(rankingAssessments) || rankingAssessments.length > 100
          || !Array.isArray(coverageAssessments) || coverageAssessments.length > 100
          || (proposals.length === 0 && rankingAssessments.length === 0
            && coverageAssessments.length === 0)) {
          throw new Error(
            "Provide up to 100 capability proposals, benchmark assessments, or coverage assessments per batch.",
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
            ...rankingAssessments,
            ...coverageAssessments,
          ].some((entry) => !entry || !batchKeys.has(researchTupleKey(entry)));
          if (outOfBatch) {
            throw new Error(
              "Research updates must be limited to tuples in the active batch.",
            );
          }
        }
        const models = await vscode.lm.selectChatModels();
        const current = getModelCapabilities();
        const next = [...current];
        const currentRankings = getModelCapabilityRankings();
        const nextRankings = [...currentRankings];
        const currentProgress = getModelCapabilityResearchProgress();
        const nextProgress = [...currentProgress];
        const known = new Set(current.map((capability) =>
          `${capability.vendor}/${capability.id}|${capability.domain}|${capability.difficulty}`,
        ));
        const additions = [];
        const alreadyPresent = [];
        const ranked = [];
        const unranked = [];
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
                difficulty: proposal?.difficulty,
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
            invalid.push("Each proposal needs verified official and independent HTTPS sources from distinct public hosts.");
            continue;
          }

          const key = `${validation.capability.vendor}/${validation.capability.id}`
            + `|${validation.capability.domain}|${validation.capability.difficulty}`;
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

        const seenAssessments = new Set();
        for (const assessment of rankingAssessments) {
          if (!assessment || typeof assessment.id !== "string"
            || typeof assessment.vendor !== "string"
            || !models.some((model) =>
              model?.id === assessment.id && model?.vendor === assessment.vendor,
            )
            || !MODEL_POLICY_DOMAINS.includes(assessment.domain)
            || !["easy", "standard", "complex"].includes(assessment.difficulty)) {
            invalid.push("Each benchmark assessment must identify an exact detected model and canonical task tuple.");
            continue;
          }
          const tuple = {
            id: assessment.id,
            vendor: assessment.vendor,
            domain: assessment.domain,
            difficulty: assessment.difficulty,
          };
          const key = `${tuple.vendor}/${tuple.id}|${tuple.domain}|${tuple.difficulty}`;
          if (seenAssessments.has(key)) {
            invalid.push("A benchmark assessment batch cannot repeat a model/task tuple.");
            continue;
          }
          seenAssessments.add(key);
          if (!next.some((capability) =>
            capability.id === tuple.id && capability.vendor === tuple.vendor
            && capability.domain === tuple.domain
            && capability.difficulty === tuple.difficulty,
          )) {
            invalid.push("Benchmark assessments require a declared model capability for the same task tuple.");
            continue;
          }

          const existingIndex = nextRankings.findIndex((entry) =>
            `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}` === key,
          );
          if (assessment.ranking === null) {
            if (existingIndex >= 0) nextRankings.splice(existingIndex, 1);
            unranked.push(tuple);
            continue;
          }

          const ranking = assessment.ranking;
          if (!ranking || typeof ranking.benchmark !== "string"
            || !ranking.benchmark.trim() || ranking.benchmark.length > 200
            || typeof ranking.version !== "string" || !ranking.version.trim()
            || ranking.version.length > 100
            || typeof ranking.metric !== "string" || !ranking.metric.trim()
            || ranking.metric.length > 200
            || typeof ranking.scale !== "string" || !ranking.scale.trim()
            || ranking.scale.length > 100
            || !["higher", "lower"].includes(ranking.direction)
            || typeof ranking.score !== "number" || !Number.isFinite(ranking.score)
            || typeof ranking.evidence !== "string"
            || ranking.evidence.trim().length < 40
            || ranking.evidence.trim().length > 1000) {
            invalid.push("Each benchmark rank needs an exact benchmark/version, metric, scale, direction, finite score, and evidence summary.");
            continue;
          }
          const validatedSources = validatePublicResearchSources(ranking.sources);
          if (!validatedSources.valid) {
            invalid.push("Each benchmark rank needs verified official and independent HTTPS sources from distinct public hosts.");
            continue;
          }
          const normalizedRanking = {
            ...tuple,
            benchmark: ranking.benchmark.trim(),
            version: ranking.version.trim(),
            metric: ranking.metric.trim(),
            scale: ranking.scale.trim(),
            direction: ranking.direction,
            score: ranking.score,
            evidence: ranking.evidence.trim(),
            sources: validatedSources.sources,
          };
          if (existingIndex >= 0) nextRankings.splice(existingIndex, 1);
          nextRankings.push(normalizedRanking);
          ranked.push(normalizedRanking);
        }

        const seenCoverage = new Set();
        for (const assessment of coverageAssessments) {
          if (!assessment || typeof assessment.id !== "string"
            || typeof assessment.vendor !== "string"
            || !models.some((model) =>
              model?.id === assessment.id && model?.vendor === assessment.vendor,
            )
            || !MODEL_POLICY_DOMAINS.includes(assessment.domain)
            || !["easy", "standard", "complex"].includes(assessment.difficulty)
            || !["supported", "unsupported", "blocked"].includes(assessment.status)) {
            invalid.push("Each coverage assessment must identify an exact detected tuple and supported/unsupported/blocked status.");
            continue;
          }
          const tuple = {
            id: assessment.id,
            vendor: assessment.vendor,
            domain: assessment.domain,
            difficulty: assessment.difficulty,
          };
          const key = `${tuple.vendor}/${tuple.id}|${tuple.domain}|${tuple.difficulty}`;
          if (seenCoverage.has(key)) {
            invalid.push("A coverage batch cannot repeat a model/task tuple.");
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
            capability.id === tuple.id && capability.vendor === tuple.vendor
            && capability.domain === tuple.domain
            && capability.difficulty === tuple.difficulty,
          )) {
            invalid.push("A supported coverage assessment requires an existing or proposed declaration for the same tuple.");
            continue;
          }
          const rankingReviewed = assessment.rankingReviewed === true;
          if (assessment.status === "blocked" && rankingReviewed) {
            invalid.push("Blocked coverage cannot be marked ranking-reviewed.");
            continue;
          }
          if (rankingReviewed && next.some((capability) =>
            capability.id === tuple.id && capability.vendor === tuple.vendor
            && capability.domain === tuple.domain
            && capability.difficulty === tuple.difficulty,
          ) && !rankingAssessments.some((rankingAssessment) =>
            rankingAssessment?.id === tuple.id
            && rankingAssessment?.vendor === tuple.vendor
            && rankingAssessment?.domain === tuple.domain
            && rankingAssessment?.difficulty === tuple.difficulty,
          )) {
            invalid.push("Marking a declared tuple ranking-reviewed requires a matching benchmark assessment or explicit null rank.");
            continue;
          }
          const progress = {
            ...tuple,
            status: assessment.status,
            rankingReviewed,
            evidence: assessment.evidence.trim(),
            sources: validatedSources.sources,
          };
          const existingIndex = nextProgress.findIndex((entry) =>
            `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}` === key,
          );
          if (existingIndex >= 0) nextProgress.splice(existingIndex, 1);
          nextProgress.push(progress);
          progressUpdated.push(progress);
        }

        if (invalid.length > 0) {
          throw new Error(`No capability, benchmark, or coverage data were changed. ${[...new Set(invalid)].join(" ")}`);
        }
        if (additions.length > 0) {
          await context.globalState.update(MODEL_CAPABILITIES_KEY, next);
        }
        if (rankingAssessments.length > 0) {
          await context.globalState.update(
            MODEL_CAPABILITY_RANKINGS_KEY,
            normalizeModelCapabilityRankings(nextRankings),
          );
        }
        if (coverageAssessments.length > 0) {
          await context.globalState.update(
            MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
            normalizeModelCapabilityResearchProgress(nextProgress),
          );
        }
        if (additions.length > 0 || rankingAssessments.length > 0
          || coverageAssessments.length > 0) {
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
          ranked,
          unranked,
          progressUpdated,
          total: next.length,
          rankingsTotal: normalizeModelCapabilityRankings(nextRankings).length,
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
          getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
        ).filter((agent) => agent.id !== "Aro"
          || context.globalState.get(AGENT_CATALOG_SHOW_ARO_KEY, false) === true);
      } catch (error) {
        inventoryError = error?.message ?? String(error);
      }

      const rows = agents.map((agent) => {
        const enabled = isAgentEnabled(agent);
        const locked = agent.manageable === false
          || isAlwaysEnabled(agent.id)
          || isAgentGroupDisabled(agent);
        const provider = agent.provider ?? agent.provenance ?? "Unknown";
        const source = agent.manageable === false ? "Discovered" : "Extension";
        return `<tr data-agent-row data-search="${escapeHtml(`${agent.name} ${agent.id} ${agent.domain ?? ""} ${provider}`.toLowerCase())}">
          <td><strong>${escapeHtml(agent.name)}</strong><br><span class="muted">${escapeHtml(agent.id)}</span></td>
          <td>${escapeHtml(agent.domain || "Unclassified")}</td>
          <td>${escapeHtml(provider)}<br><span class="muted">${source}</span></td>
          <td><label class="toggle"><input type="checkbox" data-agent-toggle data-id="${escapeHtml(agent.id)}" ${enabled ? "checked" : ""} ${locked ? "disabled" : ""}>${enabled ? "Enabled" : "Disabled"}</label></td>
        </tr>`;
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
          .table-wrap { overflow-x: auto; border: 1px solid var(--border); border-radius: 4px; }
          table { width: 100%; border-collapse: collapse; } th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: middle; }
          th { color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
          tr:last-child td { border-bottom: 0; } .toggle { display: inline-flex; align-items: center; gap: 7px; white-space: nowrap; }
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
              <thead><tr><th>Agent</th><th>Domain</th><th>Source</th><th>Enabled</th></tr></thead>
              <tbody>${rows || `<tr><td colspan="4">${emptyMessage || "Inventory unavailable."}</td></tr>`}${agents.length ? '<tr data-no-results hidden><td colspan="4">No matching agents.</td></tr>' : ""}</tbody>
            </table></div>
            <p class="muted">External agents and always-enabled agents are read-only. Provider-level enablement remains available in the Agents tree.</p>
          </main>
          <script>
            const vscode = acquireVsCodeApi();
            document.getElementById("refresh").addEventListener("click", () => vscode.postMessage({ type: "refresh" }));
            document.getElementById("filter").addEventListener("input", (event) => {
              const query = event.target.value.trim().toLowerCase();
              const rows = [...document.querySelectorAll("[data-agent-row]")];
              let visibleCount = 0;
              rows.forEach((row) => {
                row.hidden = !row.dataset.search.includes(query);
                if (!row.hidden) visibleCount++;
              });
              const empty = document.querySelector("[data-no-results]");
              if (empty) empty.hidden = visibleCount > 0;
            });
            document.querySelectorAll("[data-agent-toggle]").forEach((toggle) => {
              toggle.addEventListener("change", () => vscode.postMessage({
                type: "setAgentEnabled",
                id: toggle.dataset.id,
                enabled: toggle.checked
              }));
            });
          </script>
        </body></html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "refresh") {
        render();
        return;
      }
      if (message?.type !== "setAgentEnabled"
        || typeof message.id !== "string"
        || typeof message.enabled !== "boolean") return;
      let agent;
      try {
        agent = getAgents(
          vscode,
          context.globalState.get(DISABLED_AGENTS_KEY, []),
        ).find((candidate) => candidate.id === message.id);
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

  async function openAgentCatalog() {
    if (agentCatalogState?.panel) {
      agentCatalogState.panel.reveal(vscode.ViewColumn.Active);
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
    const defaultClassifierPrompt = [
      "Classify these VS Code agents into concise human-readable domains.",
      `The complete modelPolicyDomain registry is exactly: ${MODEL_POLICY_DOMAINS.join(", ")}.`,
      "Also assign a separate modelPolicyDomain from that exact registry. Do not use the display domain as a substitute.",
      "Choose the closest supported modelPolicyDomain; use General when no narrower domain is justified. Return the exact spelling and case. Never invent, alias, or alter a modelPolicyDomain.",
      "Use agent names, descriptions, tools, and provenance as evidence.",
    ].join("\n");
    let classifierPrompt = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
      defaultClassifierPrompt,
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
        render();
        void vscode.window.showInformationMessage("Saved Agent Catalog settings.");
        return;
      }
      if (message.type === "resetPrompt") {
        classifierPrompt = defaultClassifierPrompt;
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, classifierPrompt);
        render();
        return;
      }
      if (message.type === "classify") {
        let targets;
        try {
          targets = applyAgentCatalog(
            getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
          );
        } catch {
          targets = [];
        }
        if (targets.length === 0) {
          void vscode.window.showWarningMessage("No agents are available for classification.");
          return;
        }
        try {
          const entries = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: "Classifying agent domains", cancellable: false },
            () => classifyAgentsWithLanguageModel(
              targets,
              message.modelId,
              typeof message.prompt === "string" ? message.prompt : classifierPrompt,
            ),
          );
          if (entries.length === 0) throw new Error("The classifier returned no valid entries.");
          const catalog = getAgentCatalog();
          for (const entry of entries) {
            const existing = catalog[entry.id];
            catalog[entry.id] = {
              domain: entry.domain,
              modelPolicyDomain: entry.modelPolicyDomain,
              description: entry.description,
              source: typeof existing?.source === "string" && existing.source.trim() ? existing.source.trim() : "Aro",
            };
          }
          await context.globalState.update(AGENT_CATALOG_KEY, catalog);
          await context.globalState.update(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, message.modelId);
          await context.globalState.update(
            AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
            typeof message.prompt === "string" ? message.prompt : classifierPrompt,
          );
          classifierModelId = message.modelId;
          classifierPrompt = typeof message.prompt === "string" ? message.prompt : classifierPrompt;
          treeChanges.fire();
          render();
          void vscode.window.showInformationMessage(`Classified ${entries.length} agent${entries.length === 1 ? "" : "s"}.`);
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not classify the agent catalog: ${error.message}`);
        }
        return;
      }
    });

    render();
    void (async () => {
      try {
        availableModels = await selectModelsForDisplay();
        if (!classifierModelId && availableModels.length > 0) {
          classifierModelId = availableModels[0].id;
        }
      } catch {
        availableModels = [];
      }
      render();
    })();
    agentCatalogState = { panel };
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
        missingAgentRequestsState.refresh();
      }
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.requests",
      "Requests",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let focusId = typeof focusRecordId === "string" ? focusRecordId : null;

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
        for (const agent of getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, []))) {
          for (const toolName of readAgentSourceTools(agent.source) ?? []) add(toolName);
        }
      } catch {
        // Harness tool discovery remains the source of truth; agent definitions are supplemental.
      }

      return [...names.keys()].sort((left, right) => left.localeCompare(right));
    }

    function getRecords() {
      return normalizeMissingAgentRequestHistory(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, []),
      );
    }

    async function saveRecords(next) {
      const normalized = normalizeMissingAgentRequestHistory(next);
      await context.workspaceState.update(MISSING_AGENT_REQUESTS_KEY, normalized);
      treeChanges.fire();
      routingInsightsState?.refresh?.();
      render();
    }

    function openExternal(url) {
      let uri;
      try {
        uri = typeof vscode.Uri?.parse === "function"
          ? vscode.Uri.parse(url)
          : { value: url };
      } catch {
        uri = { value: url };
      }
      if (typeof vscode.env?.openExternal === "function") {
        void vscode.env.openExternal(uri);
      }
    }

    function buildIssueTarget(record) {
      const title = `Missing agent: ${record.suggestedRole}`.slice(0, 300);
      const requiredTools = record.requiredTools.length
        ? record.requiredTools.join(", ")
        : "Not specified";
      const body = [
        "**Requested capability**",
        "",
        record.requestedTask,
        "",
        "**Why an agent is needed**",
        "",
        record.reason || "No dedicated specialist or safe fallback currently covers this capability.",
        "",
        "**Suggested agent**",
        "",
        `- Name: ${record.suggestedRole}`,
        `- Required tools: ${requiredTools}`,
        `- Repository: ${NO_RIGHT_FIT_TARGET_REPOSITORY}`,
        "",
        "**Acceptance criteria**",
        "",
        "- Defines the agent scope and trigger",
        "- Declares the required tools",
        "- Includes implementation and validation instructions",
        "- Is routed before the Emergency Generalist fallback",
        "",
        "_This draft was opened only after explicit user review. Search for existing issues before submitting. No issue was created automatically._",
      ].join("\n");
      return { title, body };
    }

    function buildIssueDraftUrl(record) {
      const { title, body } = buildIssueTarget(record);
      return `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/new?title=${encodeURIComponent(title)}&body=${encodeURIComponent(body)}&type=${encodeURIComponent(NO_RIGHT_FIT_ISSUE_TYPE)}&labels=${encodeURIComponent(NO_RIGHT_FIT_LABEL)}`;
    }

    function render() {
      const records = getRecords();
      const summary = summarizeMissingAgentRequests(records);
      const statusLabel = {
        review: "For review",
        edited: "Edited",
        reviewed: "Reviewed",
        deferred: "Deferred",
        suppressed: "Suppressed",
        routed: "Draft opened for review",
        duplicate: "Existing issue",
        dismissed: "No action",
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
        const duplicateUrl = record.existingIssue?.url
          ? record.existingIssue.url
          : `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues?q=${encodeURIComponent(`is:issue ${record.dedupKey}`)}`;
        const canFile = !["suppressed", "deferred", "duplicate", "dismissed"].includes(record.status);
        const workflowActions = [
          record.status === "review"
            ? `<button class="action primary" data-action="review" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">✓</span>Review</button>`
            : `<button class="action${!canFile && (record.status !== "duplicate" || !record.existingIssue) ? " primary" : ""}" data-action="restore" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">↶</span>Restore to review</button>`,
          canFile
            ? `<button class="action${record.status !== "review" && record.status !== "routed" ? " primary" : ""}" data-action="file" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">↗</span>File report</button>`
            : "",
          record.status === "routed"
            ? `<button class="action primary" data-action="open-draft" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">↗</span>Open draft</button>`
            : "",
          `<button class="action" data-action="defer" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">◷</span>Defer</button>`,
          `<button class="action" data-action="suppress" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">⊘</span>Suppress</button>`,
        ].join("");
        const existingActions = record.existingIssue
          ? `<button class="action${record.status === "duplicate" ? " primary" : ""}" data-action="open-existing" data-id="${escapeHtml(record.id)}" data-url="${escapeHtml(record.existingIssue.url)}"><span class="button-icon" aria-hidden="true">↗</span>Open existing</button>
             <button class="action" data-action="no-action" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">—</span>No action</button>
             <button class="action" data-action="append-comment" data-id="${escapeHtml(record.id)}" data-url="${escapeHtml(record.existingIssue.url)}"><span class="button-icon" aria-hidden="true">+</span>Append via issue specialist</button>`
          : "";
        return `
          <details class="request ${isFocus ? "focus" : ""}" data-request-id="${escapeHtml(record.id)}" ${isFocus ? "open" : ""}>
            <summary>
              <span class="folder-icon" aria-hidden="true">&#128193;</span>
              <span class="folder-title">
                <strong>${escapeHtml(record.suggestedRole)}</strong>
                <small>${escapeHtml(record.requestedTask)}</small>
              </span>
              <span class="status">${escapeHtml(statusLabel[record.status] ?? record.status)}</span>
            </summary>
            <div class="request-content">
              <div class="edit-form">
                <label>Suggested role
                  <input data-edit-role="${escapeHtml(record.id)}" maxlength="300" value="${escapeHtml(record.suggestedRole)}">
                </label>
                <label>Requested task
                  <input data-edit-task="${escapeHtml(record.id)}" maxlength="500" value="${escapeHtml(record.requestedTask)}">
                </label>
                <label>Required tools
                  <details class="tool-picker">
                    <summary>${record.requiredTools.length
            ? `${record.requiredTools.length} selected`
            : "Choose tools"}</summary>
                    <div class="tool-options">
                      ${toolOptions}
                    </div>
                  </details>
                  <input type="hidden" data-edit-tools="${escapeHtml(record.id)}" value="${escapeHtml(record.requiredTools.join(", "))}">
                </label>
                <label>Reason
                  <textarea data-edit-reason="${escapeHtml(record.id)}" maxlength="1000">${escapeHtml(record.reason)}</textarea>
                </label>
                <label>Evidence
                  <textarea data-edit-evidence="${escapeHtml(record.id)}" maxlength="1500">${escapeHtml(record.evidence)}</textarea>
                </label>
                <button class="action" data-action="edit" data-id="${escapeHtml(record.id)}">Save edit</button>
              </div>
              <details class="technical-details">
                <summary>Details</summary>
                <dl class="preview">
                  <div><dt>Target repository</dt><dd>${escapeHtml(record.targetRepository)}</dd></div>
                  <div><dt>Dedup key</dt><dd><code>${escapeHtml(record.dedupKey)}</code></dd></div>
                  <div><dt>Attempted specialists</dt><dd>${escapeHtml(record.attemptedSpecialists.join(", ") || "None recorded")}</dd></div>
                  <div><dt>Searched specialists</dt><dd>${escapeHtml(record.searchedSpecialists.join(", ") || "None recorded")}</dd></div>
                  <div><dt>Required tools</dt><dd>${escapeHtml(record.requiredTools.join(", ") || "None recorded")}</dd></div>
                  <div><dt>Privacy preview</dt><dd>${escapeHtml(record.privacy.redactions.join(", ") || "No sensitive categories detected")}</dd></div>
                  <div><dt>Duplicate status</dt><dd>${escapeHtml(record.duplicateStatus)}</dd></div>
                </dl>
              </details>
              <div class="request-action-area">
                <div class="action-heading"><strong>Actions</strong><span>Choose the next step, then review the result.</span></div>
                <div class="request-actions">
                  <div class="action-group">
                    ${workflowActions}
                    ${existingActions}
                  </div>
                  <div class="destructive-actions">
                    <button class="action danger" data-action="delete" data-id="${escapeHtml(record.id)}"><span class="button-icon" aria-hidden="true">×</span>Delete</button>
                  </div>
                </div>
              </div>
            </div>
          </details>`;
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
              .page-head { display: flex; justify-content: space-between; align-items: flex-start; gap: 16px; }
              .summary { display: grid; grid-template-columns: repeat(4, minmax(100px, 1fr)); gap: 8px; margin: 18px 0; }
              .metric { padding: 10px 12px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
              .metric span { display: block; color: var(--muted); font-size: 11px; } .metric strong { font-size: 18px; }
              .notice { padding: 10px 12px; border: 1px solid var(--border); border-left: 3px solid var(--vscode-focusBorder); border-radius: 4px; color: var(--muted); background: var(--raised); }
              .request { margin-top: 12px; border: 1px solid var(--border); border-radius: 5px; background: var(--raised); overflow: hidden; }
              .request.focus { border-left: 3px solid var(--vscode-focusBorder); }
              .request > summary { display: grid; grid-template-columns: 22px minmax(0, 1fr) auto; align-items: center; gap: 9px; min-height: 54px; padding: 10px 12px; cursor: pointer; list-style: none; }
              .request > summary::-webkit-details-marker { display: none; }
              .request > summary::before { content: "▸"; color: var(--muted); }
              .request[open] > summary::before { content: "▾"; }
              .folder-icon { display: none; }
              .folder-title { min-width: 0; } .folder-title strong, .folder-title small { display: block; overflow: hidden; text-overflow: ellipsis; white-space: nowrap; }
              .folder-title small { color: var(--muted); margin-top: 2px; }
              .request-content { padding: 0 12px 12px; border-top: 1px solid var(--border); }
              .status { align-self: start; padding: 3px 7px; border: 1px solid var(--border); border-radius: 999px; color: var(--muted); white-space: nowrap; }
              .preview { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 18px; margin: 12px 0; }
              .preview div { min-width: 0; } dt { color: var(--muted); font-size: 11px; } dd { margin: 2px 0 0; overflow-wrap: anywhere; }
              code { overflow-wrap: anywhere; }
              .edit-form { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 8px 12px; padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--vscode-editor-background); }
              .edit-form label { display: grid; gap: 4px; min-width: 0; }
              .edit-form label:nth-last-of-type(2), .edit-form label:nth-last-of-type(1) { grid-column: 1 / -1; }
              .edit-form .action { justify-self: start; grid-column: 1 / -1; }
              .tool-picker { border: 1px solid var(--vscode-input-border); border-radius: 3px; background: var(--vscode-input-background); }
              .tool-picker summary { padding: 7px 8px; cursor: pointer; }
              .tool-options { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 4px 8px; max-height: 220px; overflow: auto; padding: 7px 8px 9px; border-top: 1px solid var(--border); }
              .tool-option { display: flex !important; grid-template-columns: none !important; align-items: center; gap: 6px !important; margin: 0 !important; }
              .tool-option input { width: auto; min-height: auto; margin: 0; }
              .technical-details { margin-top: 10px; color: var(--muted); }
              .technical-details summary { cursor: pointer; }
              .request-action-area { margin-top: 12px; padding-top: 10px; border-top: 1px solid var(--border); }
              .action-heading { display: flex; align-items: baseline; gap: 8px; margin-bottom: 7px; }
              .action-heading span { color: var(--muted); font-size: 11px; }
              .request-actions, .action-group { display: flex; flex-wrap: wrap; align-items: center; gap: 6px; }
              .request-actions { justify-content: space-between; }
              .action-group { min-width: 0; }
              .destructive-actions { margin-left: auto; padding-left: 10px; border-left: 1px solid var(--border); }
              .action { display: inline-flex; align-items: center; gap: 6px; min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
              .action.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
              .action.danger { background: transparent; color: var(--vscode-errorForeground); border: 1px solid var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground)); }
              .button-icon { display: inline-flex; width: 13px; justify-content: center; font-size: 14px; line-height: 1; }
              .edit { margin-top: 10px; } .edit label { display: grid; gap: 4px; margin: 8px 0; }
              input, textarea { width: 100%; min-height: 30px; padding: 7px 8px; border: 1px solid var(--vscode-input-border); border-radius: 3px; background: var(--vscode-input-background); color: var(--vscode-input-foreground); font: inherit; }
              textarea { min-height: 72px; resize: vertical; }
              @media (max-width: 760px) { .page { padding: 17px 14px; } .summary { grid-template-columns: repeat(2, minmax(100px, 1fr)); } .preview, .edit-form { grid-template-columns: 1fr; } .tool-options { grid-template-columns: 1fr; } .edit-form label:nth-last-of-type(2), .edit-form label:nth-last-of-type(1), .edit-form .action { grid-column: 1; } .page-head { display: block; } .request > summary { grid-template-columns: 18px minmax(0, 1fr); } .request > summary .status { grid-column: 2; justify-self: start; } .request-actions { align-items: stretch; } .destructive-actions { width: 100%; margin-left: 0; padding: 8px 0 0; border-left: 0; border-top: 1px solid var(--border); } }
            </style>
          </head>
          <body>
            <header class="topbar">Aro Management / Requests</header>
            <main class="page">
              <header class="page-head">
                <div><h1>Requests</h1><p class="muted">Review NO_RIGHT_FIT and missing-agent requests before any issue-filing route.</p></div>
              </header>
              <p class="notice"><strong>Privacy-safe preview.</strong> Secrets, personal data, absolute paths, source content, prompts, logs, and unrelated source are excluded or replaced with redaction labels. No issue is created automatically.</p>
              <div class="summary" aria-label="Request summary">
                <div class="metric"><span>Total</span><strong>${summary.total}</strong></div>
                <div class="metric"><span>For review</span><strong>${summary.review}</strong></div>
                <div class="metric"><span>Deferred</span><strong>${summary.deferred}</strong></div>
                <div class="metric"><span>Suppressed</span><strong>${summary.suppressed}</strong></div>
              </div>
              ${rows || '<p class="notice">No missing-agent requests.</p>'}
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.querySelectorAll("[data-tool-checkbox]").forEach((checkbox) => {
                checkbox.addEventListener("change", () => {
                  const id = checkbox.dataset.toolCheckbox;
                  const selected = [...document.querySelectorAll('[data-tool-checkbox="' + id + '"]:checked')]
                    .map((item) => item.value);
                  const hidden = document.querySelector('[data-edit-tools="' + id + '"]');
                  if (hidden) hidden.value = selected.join(", ");
                  const picker = checkbox.closest(".tool-picker");
                  const summary = picker?.querySelector("summary");
                  if (summary) summary.textContent = selected.length ? selected.length + " selected" : "Choose tools";
                });
              });
              document.querySelectorAll("[data-action]").forEach((button) => {
                button.addEventListener("click", () => {
                  const id = button.dataset.id;
                  const action = button.dataset.action;
                  if (action === "edit") {
                    vscode.postMessage({
                      type: "editMissingAgentRequest",
                      id,
                      requestedTask: document.querySelector('[data-edit-task="' + id + '"]').value,
                      reason: document.querySelector('[data-edit-reason="' + id + '"]').value,
                      suggestedRole: document.querySelector('[data-edit-role="' + id + '"]').value,
                      evidence: document.querySelector('[data-edit-evidence="' + id + '"]').value,
                      requiredTools: document.querySelector('[data-edit-tools="' + id + '"]').value
                    });
                    return;
                  }
                  vscode.postMessage({
                    type: action === "open-existing"
                      ? "openExistingMissingAgentIssue"
                      : action === "append-comment"
                        ? "appendMissingAgentComment"
                        : action === "open-draft"
                          ? "openMissingAgentIssueDraft"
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
                    url: button.dataset.url
                  });
                });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (!message || typeof message.id !== "string") return;
      const current = getRecords();
      const found = current.find((record) => record.id === message.id);
      if (!found) return;
      const now = new Date().toISOString();

      if (message.type === "reviewMissingAgentRequest") {
        await saveRecords(current.map((record) =>
          record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              status: "reviewed",
              reviewedAt: now,
              updatedAt: now,
            })
            : record,
        ));
        return;
      }
      if (message.type === "editMissingAgentRequest") {
        await saveRecords(current.map((record) =>
          record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              requestedTask: typeof message.requestedTask === "string" ? message.requestedTask : record.requestedTask,
              reason: typeof message.reason === "string" ? message.reason : record.reason,
              suggestedRole: typeof message.suggestedRole === "string" ? message.suggestedRole : record.suggestedRole,
              evidence: typeof message.evidence === "string" ? message.evidence : record.evidence,
              requiredTools: typeof message.requiredTools === "string"
                ? message.requiredTools.split(",").map((tool) => tool.trim()).filter(Boolean)
                : record.requiredTools,
              dedupKey: "",
              status: "edited",
              reviewedAt: null,
              updatedAt: now,
            })
            : record,
        ));
        return;
      }
      if (message.type === "deferMissingAgentRequest") {
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "deferred", deferredAt: now, updatedAt: now })
          : record));
        return;
      }
      if (message.type === "suppressMissingAgentRequest") {
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "suppressed", suppressedAt: now, updatedAt: now })
          : record));
        return;
      }
      if (message.type === "restoreMissingAgentRequest") {
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "review", updatedAt: now })
          : record));
        return;
      }
      if (message.type === "dismissMissingAgentRequest") {
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "dismissed", updatedAt: now })
          : record));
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
        await saveRecords(current.filter((record) => record.id !== message.id));
        void vscode.window.showInformationMessage("Deleted the local missing-agent request. GitHub issues were not changed.");
        return;
      }
      if (message.type === "openExistingMissingAgentIssue") {
        openExternal(typeof message.url === "string" && message.url
          ? message.url
          : `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues?q=${encodeURIComponent(`is:issue ${found.dedupKey}`)}`);
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "duplicate", duplicateStatus: "existing", updatedAt: now })
          : record));
        return;
      }
      if (message.type === "appendMissingAgentComment") {
        const issueUrl = typeof message.url === "string" && message.url
          ? message.url
          : `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues`;
        openExternal(issueUrl);
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({ ...record, status: "duplicate", duplicateStatus: "append-via-issue-specialist", updatedAt: now })
          : record));
        return;
      }
      if (message.type === "fileMissingAgentRequest") {
        if (["suppressed", "deferred", "duplicate", "dismissed"].includes(found.status)) return;
        if (found.existingIssue?.url) {
          openExternal(found.existingIssue.url);
          await saveRecords(current.map((record) => record.id === message.id
            ? normalizeMissingAgentRequest({
              ...record,
              status: "duplicate",
              duplicateStatus: "existing",
              updatedAt: now,
            })
            : record));
          void vscode.window.showInformationMessage(
            `Opened the existing issue instead of creating a duplicate in ${NO_RIGHT_FIT_TARGET_REPOSITORY}.`,
          );
          return;
        }
        const draftUrl = buildIssueDraftUrl(found);
        const next = current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({
            ...record,
            status: "routed",
            reviewedAt: record.reviewedAt ?? now,
            routedAt: now,
            duplicateStatus: "draft-opened-explicit-review",
            updatedAt: now,
          })
          : record);
        await saveRecords(next);
        openExternal(draftUrl);
        void vscode.window.showInformationMessage(
          `Opened a sanitized issue draft in ${NO_RIGHT_FIT_TARGET_REPOSITORY}. No issue was created automatically; submit only after duplicate review.`,
        );
        return;
      }
      if (message.type === "openMissingAgentIssueDraft") {
        if (["suppressed", "deferred", "dismissed"].includes(found.status)) return;
        const url = buildIssueDraftUrl(found);
        openExternal(url);
        await saveRecords(current.map((record) => record.id === message.id
          ? normalizeMissingAgentRequest({
            ...record,
            status: "routed",
            reviewedAt: record.reviewedAt ?? now,
            routedAt: record.routedAt ?? now,
            duplicateStatus: "draft-opened-explicit-review",
            updatedAt: now,
          })
          : record));
        return;
      }
    });

    missingAgentRequestsState = { panel, focusRecordId: focusId, refresh: render };
    panel.onDidDispose(() => {
      if (missingAgentRequestsState?.panel === panel) missingAgentRequestsState = null;
    });
    render();
  }

  async function openRoutingInsights() {
    if (routingInsightsState?.panel) {
      routingInsightsState.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.routingInsights",
      "Routing Insights",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let preferenceScope = getWorkspaceKey() ? "workspace" : "global";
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
      const missingAgentRequests = normalizeMissingAgentRequestHistory(
        context.workspaceState.get(MISSING_AGENT_REQUESTS_KEY, []),
      );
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
        const key = `${modelId}|${record.domain}|${record.difficulty}`;
        if (!modelGroups.has(key)) {
          modelGroups.set(key, {
            modelId,
            domain: record.domain,
            difficulty: record.difficulty,
            approved: 0,
            rejected: 0,
            revision: 0,
            needsInput: 0,
            total: 0,
            inputCost: getModelInputCost({ id: modelId }),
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
          || left.difficulty.localeCompare(right.difficulty)
          || right.approved - left.approved
          || left.modelId.localeCompare(right.modelId),
        )
        .map((row) => `
          <tr>
            <td><strong>${escapeHtml(row.modelId)}</strong></td>
            <td>${escapeHtml(row.domain)}</td>
            <td>${escapeHtml(row.difficulty)}</td>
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
      const effectivePreferences = getEffectiveModelPreferences(preferenceScope);
      const eligibleTaskModels = new Set();
      let eligibilityError = null;
      if (modelInventoryStatus === "loaded") {
        try {
          const policy = getModelPolicy();
          const capabilities = getModelCapabilities();
          const availabilityState = normalizeModelAvailabilityState(
            context.workspaceState.get(MODEL_AVAILABILITY_KEY, {}),
          );
          const assignments = new Map();
          for (const row of modelGroups.values()) {
            const taskKey = `${row.domain}\u0000${row.difficulty}`;
            if (!assignments.has(taskKey)) {
              assignments.set(taskKey, resolveEffectiveModelAssignment({
                policy,
                target: { domain: row.domain, difficulty: row.difficulty },
                history,
                capabilities,
                capabilityRankings: normalizeModelCapabilityRankings(
                  context.globalState.get(MODEL_CAPABILITY_RANKINGS_KEY, []),
                ),
                preferences: effectivePreferences,
                eligibleModels: modelInventory,
                availabilityState,
              }));
            }
            const assignment = assignments.get(taskKey);
            if (assignment.eligible && assignment.candidates.some((candidate) =>
              candidate.id === row.modelId,
            )) {
              eligibleTaskModels.add(`${taskKey}\u0000${row.modelId}`);
            }
          }
        } catch (error) {
          eligibilityError = error?.message ?? String(error);
        }
      }
      const rankingRows = [...modelGroups.values()]
        .sort((left, right) =>
          left.domain.localeCompare(right.domain)
          || left.difficulty.localeCompare(right.difficulty)
          || left.modelId.localeCompare(right.modelId),
        )
        .map((row) => {
          const learnedThreshold = row.difficulty === "complex" ? 2 : 1;
          const preferenceSet = effectivePreferences.some((preference) =>
            preference.id === row.modelId
            && preference.domain === row.domain
            && preference.difficulty === row.difficulty,
          );
          const taskKey = `${row.domain}\u0000${row.difficulty}`;
          const eligible = eligibleTaskModels.has(`${taskKey}\u0000${row.modelId}`);
          const rankBasis = modelInventoryStatus === "loading"
            ? "Checking eligibility…"
            : modelInventoryStatus === "error" || eligibilityError
              ? "Eligibility unavailable"
              : !eligible
                ? "Not in eligible pool"
                : row.total >= learnedThreshold
                  ? "Learned"
                  : "Default · Low confidence";
          return `<tr>
            <td class="model-name">${escapeHtml(row.modelId)}</td>
            <td>${escapeHtml(row.domain)} · ${escapeHtml(row.difficulty)}</td>
            <td>${row.total} exact outcome${row.total === 1 ? "" : "s"}</td>
            <td>${escapeHtml(rankBasis)}</td>
            <td>${preferenceSet ? '<span class="badge">Downranked</span>' : "None"}</td>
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
              .preference-form { display: flex; flex-wrap: wrap; align-items: end; gap: 8px; margin: 12px 0; }
              .preference-form label { display: grid; gap: 4px; min-width: 150px; color: var(--muted); }
              select { min-height: 30px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); border-radius: 3px; }
              .action { min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; cursor: pointer; background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); white-space: nowrap; }
              .action:disabled { opacity: .55; cursor: default; } .action + .action { margin-left: 4px; }
              .error { color: var(--vscode-errorForeground); } .section-head { align-items: center; margin: 12px 0 8px; }
              .badge { color: var(--vscode-editorWarning-foreground); font-size: 11px; }
              @media (max-width: 760px) { .page { padding: 17px 14px; } .page-head { display: block; } }
              @media (max-width: 440px) { .topbar { padding: 7px 10px; } .page { padding: 14px 10px; } }
            </style>
          </head>
          <body>
            <header class="topbar">Aro Management / Routing Insights</header>
            <main class="page">
              <header class="page-head">
                <div><h1>Routing Insights</h1><p class="subtle">Review verified outcome evidence. Set rank preferences and task priority in Routing Matrix.</p></div>
                <div>
                  <button class="action" id="open-requests">Requests (${missingAgentSummary.total})</button>
                  <button class="action" id="reset">Reset</button>
                </div>
              </header>
              <div class="notice warning"><strong>Runtime verification incomplete.</strong> Learned rankings are evidence summaries, not live fallback dispatch.</div>
              ${eligibilityError ? `<p class="error" role="alert">Could not resolve current model eligibility: ${escapeHtml(eligibilityError)}</p>` : ""}
              <div class="notice info"><strong>How ranking works.</strong> Verified outcomes inform Aro's learned order. With limited evidence, Aro uses a default order and shows that uncertainty. Manual task priority is managed in Routing Matrix.</div>
              <div class="table-wrap section"><table>
                <thead><tr><th>Model</th><th>Task</th><th>Evidence</th><th>Rank basis</th><th>Preference</th></tr></thead>
                <tbody>${rankingRows || '<tr><td colspan="5">No verified model-specific outcomes recorded.</td></tr>'}</tbody>
              </table></div>
              <section class="section">
                <div class="section-head"><h2>Verified outcomes</h2></div>
                <div class="table-wrap"><table>
                  <thead>
                    <tr>
                      <th>Verified model</th>
                      <th>Domain</th>
                      <th>Difficulty</th>
                      <th>Total</th>
                      <th>Approved</th>
                      <th>Rejected</th>
                      <th>Revision</th>
                      <th>Needs input</th>
                      <th>Input cost</th>
                    </tr>
                  </thead>
                  <tbody>${rows || '<tr><td colspan="9">No verified routing outcomes recorded.</td></tr>'}</tbody>
                </table></div>
              </section>
              <section class="section">
                <div class="section-head"><h2>Missing-agent requests</h2></div>
                <p class="notice">NO_RIGHT_FIT records remain pending here until an explicit review decision. Suppress and defer are local-only states; Filing routes to ${escapeHtml(NO_RIGHT_FIT_TARGET_REPOSITORY)} only after review and no issue is created by this panel automatically.</p>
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
              document.getElementById("open-requests")?.addEventListener("click", () => {
                vscode.postMessage({ type: "openRequests" });
              });
              document.getElementById("reset").addEventListener("click", () => {
                vscode.postMessage({ type: "resetRoutingInsights" });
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
      if (message.type !== "resetRoutingInsights") return;
      const confirmation = await vscode.window.showWarningMessage(
        "Reset all routing outcomes and user-reported feedback records?",
        { modal: true },
        "Reset",
      );
      if (confirmation !== "Reset") return;
      await context.workspaceState.update(ROUTING_HISTORY_KEY, []);
      await context.workspaceState.update(USER_FEEDBACK_KEY, []);
      treeChanges.fire();
      render();
      routingHealthState?.refresh?.();
      void vscode.window.showInformationMessage("Reset routing and feedback records.");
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

    routingInsightsState = { panel, refresh: render };
    panel.onDidDispose(() => {
      if (routingInsightsState?.panel === panel) routingInsightsState = null;
    });
    render();
    void (async () => {
      try {
        const models = await selectModelsForDisplay();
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
      } catch (error) {
        modelInventoryStatus = "error";
        modelInventoryError = error?.message ?? String(error);
      }
      if (routingInsightsState?.panel === panel) render();
    })();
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

    function render() {
      const history = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const verifiedEvents = verifiedRoutingHistory(history);
      const health = summarizeRoutingHistory(verifiedEvents);
      const metrics = [
        ["Verified outcomes", health.total],
        ["Approved", health.approved],
        ["Needs revision", health.needs_revision],
        ["Rejected", health.rejected],
        ["Needs input", health.needs_input],
        ["Verified model resolution", health.resolvedModelVerified],
      ].map(([label, count]) => `
        <div class="metric">
          <span>${escapeHtml(label)}</span>
          <strong>${count}</strong>
        </div>`).join("");
      const recentOutcomes = verifiedEvents.slice(-8).reverse().map((record) => {
        const worker = record.workerName || record.agentId || "Unknown worker";
        const details = [
          ["Judge verdict", record.judgeVerdict],
          ["Requested model", record.requestedModelId],
          ["Verified model", record.requestedModelVerifiedId],
          ["Resolved model verified", record.resolvedModelVerified ? "Yes" : "No"],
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
            <p>${escapeHtml(record.difficulty)} · ${escapeHtml(record.domain)}</p>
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
              .health-grid { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 10px; margin: 16px 0 24px; }
              .health-item { min-width: 0; padding: 13px; border: 1px solid var(--vscode-panel-border); border-radius: 4px; background: var(--vscode-editorWidget-background); }
              .health-item strong { display: block; margin: 5px 0; }
              @media (max-width: 640px) { .health-grid { grid-template-columns: 1fr; } }
            </style>
          </head>
          <body>
            <main class="page">
              <div class="topbar">Aro Management / Health</div>
              <header class="header page-header">
                <div><h1>Health</h1><p>Policy candidates and runtime dispatch are separate. This page reports verified routing outcomes only.</p></div>
                <button class="action" id="routing-insights">Routing Insights</button>
              </header>
              <div class="notice" role="note"><strong>Runtime verification incomplete.</strong> Aro does not have a verified typed dispatch-failure signal or resolved-model identity for automatic retries.</div>
              <section class="health-grid" aria-label="Runtime verification status">
                <div class="health-item"><span>Model identity</span><strong>Not verified</strong><span>Requested model may differ from resolved model.</span></div>
                <div class="health-item"><span>Failure signal</span><strong>Not connected</strong><span>Free-form errors are not used for retries.</span></div>
                <div class="health-item"><span>Automatic retry</span><strong>Not active</strong><span>Candidate ranking alone does not retry dispatch.</span></div>
              </section>
              <section class="metrics" aria-label="Verified routing outcome counts">${metrics}</section>
              <section class="section panel" aria-labelledby="recent-heading">
                <div class="section-head"><div><h2 id="recent-heading">Recent verified events</h2><p class="muted small">Only events with verified model resolution are shown.</p></div></div>
                ${recentOutcomes
          ? `<ol class="outcomes">${recentOutcomes}</ol>`
          : '<p class="empty">No verified dispatch events to show.</p>'}
              </section>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.getElementById("routing-insights").addEventListener("click", () => {
                vscode.postMessage({ type: "openRoutingInsights" });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage((message) => {
      if (message.type === "openRoutingInsights") {
        void openRoutingInsights();
      }
    });

    routingHealthState = { panel, refresh: render };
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
        const phaseJudgeName = record.reviewPhase === "preflight"
          ? "Aro · Preflight Judge"
          : record.reviewPhase === "final" || record.reviewPhase === "review"
            ? "Aro · Quality Judge"
            : "Unknown";
        const phaseJudgeId = record.reviewPhase === "preflight"
          ? "PreflightJudge"
          : record.reviewPhase === "final" || record.reviewPhase === "review"
            ? "QualityJudge"
            : "Unknown";
        const judgeName = record.judgeName || phaseJudgeName;
        const judgeId = record.judgeId || phaseJudgeId;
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
        ? `<tr><td colspan="8" class="muted">No Judge verdicts recorded yet. Run a worker review through Judge to populate this view.</td></tr>`
        : allVerdicts.map((record) => {
          const judge = getJudgeDisplay(record);
          const agentJudged = getAgentJudgedDisplay(record);
          const model = getModelDisplay(record);
          const domain = escapeHtml(record.domain || "Unknown");
          const difficulty = escapeHtml(record.difficulty || "standard");
          const request = escapeHtml(record.requestId || "—");
          const verdict = escapeHtml(record.verdict);
          const timestamp = record.timestamp ? new Date(record.timestamp).toLocaleString() : "—";
          return `<tr><td>${timestamp}</td><td>${verdict}</td><td>${judge}</td><td>${agentJudged}</td><td>${model}</td><td>${domain}</td><td>${difficulty}</td><td>${request}</td></tr>`;
        }).join("");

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
          <h2>Recent Verdicts</h2>
          <table>
            <thead><tr><th>Timestamp</th><th>Verdict</th><th>Judge</th><th>Agent judged</th><th>Model</th><th>Domain</th><th>Difficulty</th><th>Request</th></tr></thead>
            <tbody>${verdictRows}</tbody>
          </table>
          <div class="actions">
            <button type="button" onclick="refresh()">Refresh</button>
            <button type="button" id="reset" onclick="clearAll()">Reset</button>
          </div>
          <script>
            const vscode = acquireVsCodeApi();
            function refresh() { vscode.postMessage({ command: "refresh" }); }
            function clearAll() { vscode.postMessage({ command: "clearAll" }); }
          </script>
          </main>
        </body></html>`;
    }

    panel.webview.onDidReceiveMessage((message) => {
      if (message.command === "refresh" || message.type === "refresh") {
        render();
      } else if (message.command === "clearAll" || message.type === "resetJudgeMetrics") {
        void vscode.window.showInformationMessage("Clearing all Judge verdicts...");
        void context.workspaceState.update(JUDGE_VERDICTS_KEY, []);
        void context.globalState.update(JUDGE_VERDICTS_GLOBAL_KEY, []);
        judgeMetricsState = null;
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
    let available = [];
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
      agents = applyAgentCatalog(getAgents(vscode, disabledAgents));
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
    let selectedCapabilityDomainFilter = typeof selection?.capabilityDomain === "string"
      ? selection.capabilityDomain
      : (selection?.section === "capabilities" && typeof selection?.domain === "string" ? selection.domain : "");
    let selectedCapabilityDifficultyFilter = typeof selection?.capabilityDifficulty === "string"
      ? selection.capabilityDifficulty
      : "";

    function setActiveSection(section) {
      activeSection = section;
      panel.title = activeSection === "capabilities" ? "Model Capabilities" : "Routing Matrix";
    }

    let allModelOptions = [];
    let modelOptions = [];
    let modelInventoryStatus = "loading";
    let modelInventoryError = null;
    let modelInventoryRequest = 0;
    function refreshModelOptions() {
      allModelOptions = available
        .slice()
        .sort((left, right) =>
          `${left.name ?? left.id}`.localeCompare(right.name ?? right.id),
        )
        .map((model) => ({
          ...model,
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
      const availabilityState = normalizeModelAvailabilityState(
        context.workspaceState.get(MODEL_AVAILABILITY_KEY, {}),
      );
      return modelOptions.filter((model) =>
        !isModelQuarantined(availabilityState, model),
      );
    }
    const domainTabNames = new Set(getRoutingMatrixDomainNames(agents, policy));
    const capabilityDomainNames = new Set([
      ...MODEL_POLICY_DOMAINS,
      ...domainTabNames,
    ]);
    function showCapabilityImportPreview(preview) {
      const providerName = escapeHtml(preview.document.provider.name);
      const additions = new Set(preview.additions.map((capability) =>
        `${capability.id}|${capability.domain}|${capability.difficulty}`,
      ));
      const modelRows = preview.document.models.map((model) => {
        const declarations = model.capabilities.length === 0
          ? `<p class="empty">No capabilities declared.</p>`
          : model.capabilities.map((declaration) => {
            const difficulties = declaration.difficulties.map((label) => {
              const difficulty = label.toLowerCase();
              const key = `${model.id}|${declaration.domainTask}|${difficulty}`;
              return `<li>${escapeHtml(label)}${additions.has(key)
                ? " · will be added"
                : " · already declared"}</li>`;
            }).join("");
            return `<div class="declaration"><strong>${escapeHtml(declaration.domainTask)}</strong><ul>${difficulties}</ul></div>`;
          }).join("");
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
    let selectedDomainId = domainTabNames.has(selection?.targetId)
      ? selection.targetId
      : null;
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
      if (domainTabNames.has(selection?.targetId)) selectedDomainId = selection.targetId;
      if (typeof selection?.capabilityDomain === "string") {
        selectedCapabilityDomainFilter = selection.capabilityDomain;
      } else if (selection?.section === "capabilities" && typeof selection?.domain === "string") {
        selectedCapabilityDomainFilter = selection.domain;
      }
      if (typeof selection?.capabilityDifficulty === "string") {
        selectedCapabilityDifficultyFilter = selection.capabilityDifficulty;
      }
      render();
    }

    async function selectModelSettings(selection, section) {
      applySelection(selection, section);
      if (activeSection === "capabilities" && modelInventoryStatus === "loaded") {
        try {
          await seedDefaultModelCapabilities(allModelOptions);
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not initialize default model capabilities: ${error.message}`,
          );
        }
        render();
      }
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
        const domains = {};
        for (const domain of domainTabNames) {
          const current = policy.domains[domain] ?? {};
          const assignments = normalizeDifficultyMap(current);
          if (Object.keys(assignments).length) domains[domain] = assignments;
        }
        return {
          domains,
          mode: policy.mode ?? "auto",
          disabledModels: policy.disabledModels,
        };
      }
      return {
        domains: normalizeWorkspaceModelPolicy(workspaceFileState.document).domains,
        mode: normalizeWorkspaceModelPolicy(workspaceFileState.document).mode,
        disabledModels: normalizeWorkspaceModelPolicy(workspaceFileState.document).disabledModels,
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
        const localAssignments = normalizeDifficultyMap(draft.domains[domain]);
        const inheritedAssignments = normalizeDifficultyMap(globalDomains[domain]);
        for (const difficulty of ["easy", "standard", "complex"]) {
          const hasLocalPool = Object.hasOwn(localAssignments, difficulty);
          const localCandidates = localAssignments[difficulty] ?? [];
          const candidates = localCandidates.length
            ? localCandidates
            : hasLocalPool
              ? []
              : inheritedAssignments[difficulty] ?? [];
          for (const model of candidates) {
            const detected = modelInventoryStatus !== "loaded"
              || allModelOptions.some((candidate) =>
                candidate.id === model.id && candidate.vendor === model.vendor,
              );
            if (!isModelEnabled(model, disabledModels) || !detected) {
              conflicts.push({
                domain,
                difficulty,
                model,
                inherited: localCandidates.length === 0,
              });
            }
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
      const conflicts = assignmentConflicts(activeDraft);
      const hasInventory = modelInventoryStatus === "loaded";
      const effectiveDisabled = effectiveDraftDisabledModels(activeTargetType, activeDraft);
      const inheritsGlobalEligibility = isWorkspace
        && !Array.isArray(activeDraft.disabledModels);
      const routingHistory = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const modelCapabilities = getModelCapabilities();
      const activePreferences = getEffectiveModelPreferences(activeTargetType);
      const globalScopedPreferences = getScopedModelPreferences("global");
      const workspaceScopedPreferences = getScopedModelPreferences("workspace");
      const modelAvailabilityState = normalizeModelAvailabilityState(
        context.workspaceState.get(MODEL_AVAILABILITY_KEY, {}),
      );
      const routableModelIdentities = new Set(autoRoutableModelOptions().map((model) =>
        `${model.vendor}\u0000${model.id}`,
      ));
      const globalDraft = isWorkspace ? savedScopeDraft("global") : activeDraft;
      const effectivePolicy = {
        domains: globalDraft.domains,
        disabledModels: globalDraft.disabledModels,
        mode: isWorkspace ? policy.mode : mode,
        workspacePolicy: isWorkspace ? {
          version: 1,
          domains: activeDraft.domains,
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
      if (!selectedDomainId || !domainTabNames.has(selectedDomainId)) {
        selectedDomainId = domainTabNames.has("Code")
          ? "Code"
          : sortedPolicyDomains[0] ?? null;
      }
      const domainOptions = sortedPolicyDomains.map((domain) =>
        `<option data-domain-option="${escapeHtml(domain)}" value="${escapeHtml(domain)}" ${domain === selectedDomainId ? "selected" : ""}>${escapeHtml(domain)}</option>`,
      ).join("");
      const difficultyCards = selectedDomainId
        ? ["easy", "standard", "complex"].map((difficulty) => {
          const domain = selectedDomainId;
          const target = {
            domain,
            difficulty,
            ...(isWorkspace ? { workspaceId: getWorkspaceKey() } : {}),
          };
          const pool = resolveModelCandidatePool(effectivePolicy, target, modelCapabilities);
          const poolCandidates = (pool.candidates ?? []).map((candidate) => ({
            ...candidate,
            name: allModelOptions.find((model) =>
              model.id === candidate.id && model.vendor === candidate.vendor,
            )?.name ?? candidate.name ?? candidate.id,
          }));
          const adaptive = adaptiveModelRecommendation({
            history: routingHistory,
            eligibleModels: poolCandidates.filter((candidate) =>
              routableModelIdentities.has(`${candidate.vendor}\u0000${candidate.id}`),
            ),
            capabilities: modelCapabilities,
            capabilityRankings: getModelCapabilityRankings(),
            preferences: activePreferences,
            domain,
            difficulty,
          });
          const selectedIdentities = new Set(poolCandidates.map((candidate) =>
            `${candidate.vendor}\u0000${candidate.id}`,
          ));
          const options = modelOptions
            .filter((model) =>
              !selectedIdentities.has(`${model.vendor}\u0000${model.id}`),
            )
            .map((model) =>
              `<option value="${escapeHtml(JSON.stringify([model.vendor, model.id]))}">${escapeHtml(model.name)} (${escapeHtml(model.vendor)})</option>`,
            ).join("");
          const manualPool = pool.configured === true;
          const learningLabel = manualPool
            ? "Manual pool rank"
            : adaptive.rankBasis === "learned"
              ? `Learned order · ${adaptive.exactSamples} exact outcomes`
              : adaptive.rankBasis === "preference"
                ? "User preference changes rank only"
                : adaptive.rankBasis === "benchmark"
                  ? "Comparable benchmark rank · default order"
                  : adaptive.recommended
                    ? "Default order · Low confidence"
                    : modelInventoryStatus === "loading"
                      ? "Checking candidate availability"
                      : modelInventoryStatus === "error"
                        ? "Candidate availability unavailable"
                        : modelInventoryStatus === "loaded"
                          ? "No eligible candidates"
                          : "Candidate availability unavailable";
          const rankedCandidates = manualPool
            ? poolCandidates.filter((candidate) =>
              routableModelIdentities.has(`${candidate.vendor}\u0000${candidate.id}`)
              && isModelEnabled(candidate, effectiveDisabled)
              && !isModelQuarantined(modelAvailabilityState, candidate)
              && normalizeModelCapabilities(modelCapabilities).some((entry) =>
                entry.id === candidate.id
                && entry.vendor === candidate.vendor
                && entry.domain === domain
                && entry.difficulty === difficulty,
              ),
            )
            : adaptive.candidates;
          const displayedIdentities = new Set(rankedCandidates.map((candidate) =>
            `${candidate.vendor}\u0000${candidate.id}`,
          ));
          const inactiveConfiguredCandidates = poolCandidates.filter((candidate) =>
            !displayedIdentities.has(`${candidate.vendor}\u0000${candidate.id}`),
          );
          const candidateStats = new Map(adaptive.candidates.map((candidate) => [
            `${candidate.vendor}\u0000${candidate.id}`,
            candidate,
          ]));
          const rowCandidates = manualPool
            ? poolCandidates
            : [...rankedCandidates, ...inactiveConfiguredCandidates];
          let eligibleRank = 0;
          const candidateRows = rowCandidates
            .map((candidate) => {
              const identityKey = `${candidate.vendor}\u0000${candidate.id}`;
              const stats = candidateStats.get(identityKey);
              const isRanked = displayedIdentities.has(identityKey);
              if (isRanked) eligibleRank += 1;
              const status = isRanked
                ? "Eligible in last inventory check"
                : modelInventoryStatus === "loading"
                  ? "Checking availability"
                  : modelInventoryStatus === "error"
                    ? "Inventory unavailable"
                    : !allModelOptions.some((model) =>
                      model.id === candidate.id && model.vendor === candidate.vendor,
                    )
                      ? "Not detected"
                      : !isModelEnabled(candidate, effectiveDisabled)
                        ? "Disabled"
                        : isModelQuarantined(
                          modelAvailabilityState,
                          candidate,
                        )
                          ? "Quarantined · synthetic status"
                          : "Capability not declared";
              const evidence = stats?.capabilityBenchmarkRank
                ? `Benchmark #${stats.capabilityBenchmarkRank} · ${stats.capabilityBenchmark} ${stats.capabilityBenchmarkVersion} · ${stats.capabilityBenchmarkMetric} ${stats.capabilityBenchmarkScore} ${stats.capabilityBenchmarkScale}`
                : stats?.exactSamples > 0
                  ? `${stats.exactSamples} exact · ${stats.pooledSamples} related`
                  : isRanked ? "Default · Low confidence" : status;
              const downranked = isModelDownranked(
                activePreferences,
                candidate,
                domain,
                difficulty,
              );
              const globalDownranked = isModelDownranked(
                globalScopedPreferences,
                candidate,
                domain,
                difficulty,
              );
              const workspaceDownranked = isModelDownranked(
                workspaceScopedPreferences,
                candidate,
                domain,
                difficulty,
              );
              const identity = escapeHtml(JSON.stringify([candidate.vendor, candidate.id]));
              const poolIndex = poolCandidates.findIndex((item) =>
                item.vendor === candidate.vendor && item.id === candidate.id,
              );
              const globalPreferenceControl = globalDownranked
                ? `<button class="action rank-preference" data-preference-action="restore" data-preference-scope="global" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}">Global Restore</button>`
                : `<button class="action rank-preference" data-preference-action="downrank" data-preference-scope="global" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}">Global Downrank</button>`;
              const workspacePreferenceControl = workspaceDownranked
                ? `<button class="action rank-preference" data-preference-action="restore" data-preference-scope="workspace" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}">Workspace Restore</button>`
                : `<button class="action rank-preference" data-preference-action="downrank" data-preference-scope="workspace" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}" ${getWorkspaceKey() ? "" : "disabled"}>Workspace Downrank</button>`;
              return `<li class="priority-item ${isRanked ? "" : "ineligible"}" draggable="${manualPool ? "true" : "false"}" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}" data-pool-index="${poolIndex}"><span class="priority-number">${isRanked ? eligibleRank : "—"}</span><span class="candidate-info"><strong>${escapeHtml(candidate.name ?? candidate.id)}</strong><span>${escapeHtml(candidate.vendor)} · ${escapeHtml(status)} · ${escapeHtml(evidence)}${downranked ? " · Downranked" : ""}</span></span><span class="priority-actions">${globalPreferenceControl}${workspacePreferenceControl}<button class="candidate-move" data-direction="-1" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}" data-pool-index="${poolIndex}" ${poolIndex <= 0 ? "disabled" : ""} aria-label="Move ${escapeHtml(candidate.name ?? candidate.id)} up" title="Move up">↑</button><button class="candidate-move" data-direction="1" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}" data-pool-index="${poolIndex}" ${poolIndex >= poolCandidates.length - 1 ? "disabled" : ""} aria-label="Move ${escapeHtml(candidate.name ?? candidate.id)} down" title="Move down">↓</button><button class="exclude-button candidate-remove" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" data-model="${identity}" aria-label="Remove ${escapeHtml(candidate.name ?? candidate.id)} from this candidate pool" title="Remove from candidate pool"><span class="exclude-icon" aria-hidden="true"></span></button></span></li>`;
            }).join("");
          const emptyPoolMessage = poolCandidates.length === 0
            ? `<p class="empty-pool">No candidates. Aro will use the selected Chat model.</p>`
            : modelInventoryStatus === "loading"
              ? `<p class="empty-pool">Checking candidate availability…</p>`
              : modelInventoryStatus === "error"
                ? `<p class="empty-pool">Candidate availability could not be checked. Refresh the detected model inventory.</p>`
                : rankedCandidates.length === 0
                  ? `<p class="empty-pool">No eligible candidates. Aro will use the selected Chat model.</p>`
                  : "";
          const poolSource = pool.source === "capability"
            ? "Derived from Model Capabilities"
            : pool.source === "workspace"
              ? "Workspace pool"
              : pool.source === "domain"
                ? isWorkspace ? "Inherited Global pool" : "Global pool"
                : "No pool configured";
          return `<section class="difficulty-card" data-domain="${escapeHtml(domain)}" data-difficulty-card="${difficulty}">
              <div class="difficulty-title"><h2>${difficulty[0].toUpperCase()}${difficulty.slice(1)}</h2><span class="muted small">${escapeHtml(poolSource)}</span></div>
              <div class="section">
                <div class="section-head"><h3>Candidate ranking</h3><span class="muted small">${escapeHtml(learningLabel)}</span></div>
                ${emptyPoolMessage}
                <ol class="priority-list">${candidateRows || `<li class="empty-list">No candidates in this pool.</li>`}</ol>
              </div>
              <div class="section candidate-add">
                <label class="field-label" for="candidate-${difficulty}">Add candidate</label>
                <select class="matrix-assignment" id="candidate-${difficulty}" data-domain="${escapeHtml(domain)}" data-difficulty="${difficulty}" aria-label="${escapeHtml(`${domain} ${difficulty} candidate to add`)}">
                  <option value="">Choose an enabled model…</option>
                  ${options}
                </select>
              </div>
            </section>`;
        }).join("")
        : `<p class="notice">No model-policy domains are available.</p>`;
      const fileError = workspaceFileState.error
        ? `<p class="error" role="alert">${escapeHtml(workspaceFileState.error)}</p>`
        : "";
      const fileLabel = isWorkspace
        ? `<p class="file-path">Workspace file: ${escapeHtml(workspaceFileState.filePath ?? "Unavailable")}</p>`
        : "";
      const inventoryMessage = modelInventoryStatus === "loading"
        ? `<p class="inventory-state" role="status">Loading detected Copilot chat models…</p>`
        : modelInventoryStatus === "error"
          ? `<p class="inventory-state error" role="alert">Could not load detected models: ${escapeHtml(modelInventoryError ?? "Unknown error")}. Model enablement cannot be changed until the inventory loads.</p>`
          : allModelOptions.length === 0
            ? `<p class="inventory-state" role="status">No detected chat models. An empty inventory does not imply access or permission; there are currently no models to offer for routing.</p>`
            : "";
      const conflictNotice = conflicts.length
        ? `<div class="error" role="status"><p>${conflicts.length} Routing Matrix assignment${conflicts.length === 1 ? " refers" : "s refer"} to a disabled or unavailable model. The saved assignment is preserved and will not be offered for new routing. Choose an enabled model or explicitly clear the assignment if you want to repair it.</p><ul>${conflicts.map((conflict) => `<li>${escapeHtml(conflict.domain)} \u00b7 ${escapeHtml(conflict.difficulty)}: ${escapeHtml(conflict.model.name ?? conflict.model.id)}${conflict.inherited ? " (inherited Global)" : ""}</li>`).join("")}</ul><button class="action section-link" data-section="matrix">Open Routing Matrix</button></div>`
        : "";
      const capabilityDomainOptions = [...capabilityDomainNames]
        .sort((left, right) => left.localeCompare(right))
        .map((domain) => `<option value="${escapeHtml(domain)}">${escapeHtml(domain)}</option>`)
        .join("");
      const capabilityFilterDomainOptions = [
        `<option value="">All domains</option>`,
        ...[...capabilityDomainNames]
          .sort((left, right) => left.localeCompare(right))
          .map((domain) => `<option value="${escapeHtml(domain)}" ${domain === selectedCapabilityDomainFilter ? "selected" : ""}>${escapeHtml(domain)}</option>`),
      ].join("");
      const capabilityFilterDifficultyOptions = [
        `<option value="">All difficulties</option>`,
        ...DIFFICULTIES.map((difficulty) => {
          const label = `${difficulty[0].toUpperCase()}${difficulty.slice(1)}`;
          return `<option value="${difficulty}" ${difficulty === selectedCapabilityDifficultyFilter ? "selected" : ""}>${label}</option>`;
        }),
      ].join("");
      const workspaceEligibility = isWorkspace
        ? `<fieldset class="eligibility-mode" aria-describedby="workspace-enablement-help"><legend>Workspace model enablement</legend><label><input type="radio" name="eligibility-mode" data-eligibility-mode="inherit" ${inheritsGlobalEligibility ? "checked" : ""}> Use Global enabled models</label><label><input type="radio" name="eligibility-mode" data-eligibility-mode="restrict" ${inheritsGlobalEligibility ? "" : "checked"}> Restrict further</label><p id="workspace-enablement-help">Inherited controls are disabled because they follow Global. Choose <strong>Restrict further</strong> to stage additional Workspace disablements. Global disabled models remain unavailable; Workspace may disable additional models.</p></fieldset>`
        : "";
      let totalMatchingModels = 0;
      const capabilityGroups = modelInventoryStatus === "loaded"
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
          const providerNameControls = canTransferProvider && providerId === "customendpoint"
            ? `<button class="action" data-provider-display-name-edit="${escapeHtml(providerId)}">Edit name</button>`
            : "";
          const transferControls = canTransferProvider
            ? `<span class="provider-transfer"><button class="action" data-capability-export="${escapeHtml(providerId)}">Export JSON</button><button class="action" data-capability-import="${escapeHtml(providerId)}">Import JSON</button></span>`
            : "";
          const providerResearchButton = canTransferProvider
            ? `<button class="action provider-research" type="button" data-research-provider="${escapeHtml(providerId)}" aria-label="Research capabilities for ${escapeHtml(providerDisplayName)}">Research</button>`
            : "";
          const providerCount = `<span class="provider-count">${enabledCount} of ${group.members.length} enabled</span>`;
          const showCacheColumns = group.members.some((model) => {
            const profile = resolveModelCostProfile(model);
            return profile.cacheRead !== null || profile.cacheWrite !== null;
          });
          const showLongContextColumn = group.members.some((model) =>
            resolveModelCostProfile(model).longContext !== null,
          );
          const models = group.members.map((model) => {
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
                <select data-cap-difficulty="${index}" aria-label="Capability difficulty for ${escapeHtml(model.name)}">
                  ${["easy", "standard", "complex"].map((difficulty) =>
              `<option value="${difficulty}" ${difficulty === capability.difficulty ? "selected" : ""}>${difficulty[0].toUpperCase()}${difficulty.slice(1)}</option>`,
            ).join("")}
                </select>
                <button class="action capability-update" data-index="${index}">Update</button>
                <button class="action capability-delete" data-index="${index}">Delete</button>
              </div>`).join("");
            const declarationSummary = declared.map(({ capability }) => {
              const difficulty = `${capability.difficulty[0].toUpperCase()}${capability.difficulty.slice(1)}`;
              return `<span class="pill capability" data-difficulty="${difficulty}">${escapeHtml(capability.domain)} · ${difficulty}</span>`;
            }).join("");
            const enabledStatus = enabled
              ? "Enabled in Chat policy · agent routability is unverified"
              : "Disabled in Chat policy · excluded from policy candidates";
            const costProfile = resolveModelCostProfile(model);
            model.costProfile = costProfile;
            const matchesFilter = (!selectedCapabilityDomainFilter && !selectedCapabilityDifficultyFilter)
              || declared.some(({ capability }) => {
                const matchDomain = !selectedCapabilityDomainFilter || capability.domain === selectedCapabilityDomainFilter;
                const matchDiff = !selectedCapabilityDifficultyFilter || capability.difficulty.toLowerCase() === selectedCapabilityDifficultyFilter.toLowerCase();
                return matchDomain && matchDiff;
              });
            if (matchesFilter) {
              providerMatchingCount++;
              totalMatchingModels++;
            }
            const capabilitiesPayload = escapeHtml(JSON.stringify(
              declared.map(({ capability }) => ({
                domain: capability.domain,
                difficulty: capability.difficulty.toLowerCase(),
              }))
            ));
            return `<tr data-provider-model data-capabilities="${capabilitiesPayload}"${matchesFilter ? "" : " hidden"}>
              <td><span class="model-name">${escapeHtml(model.name)}</span><br><span class="model-meta">${modelHasProvider
                ? `${escapeHtml(model.vendor)} · ${escapeHtml(model.id)}`
                : `Provider metadata unavailable · ${escapeHtml(model.id)}`}</span></td>
              <td><label class="model-enabled"><input type="checkbox" data-enabled-model data-model-id="${escapeHtml(model.id)}" data-model-vendor="${escapeHtml(model.vendor ?? "")}" aria-label="Enable ${escapeHtml(model.name)} in Chat policy" ${enabled ? "checked" : ""} ${canEditEnabled ? "" : "disabled"} ${isWorkspace && inheritsGlobalEligibility ? 'title="Inherited from Global. Choose Restrict further to stage model changes." data-inherited-control="true"' : isWorkspace && !isModelEnabled(model, savedScopeDraft("global").disabledModels) ? 'title="Globally disabled and cannot be re-enabled in Workspace." data-globally-disabled-control="true"' : ""}>Enabled</label></td>
              <td>${declarationSummary || `<span class="unknown-capability">Unknown · no capabilities declared.</span>`}<br><small class="model-enabled-status">${escapeHtml(enabledStatus)}</small><details class="capability-editor" data-capability-editor="${escapeHtml(`${model.vendor ?? ""}/${model.id}`)}"><summary>Edit declarations</summary><article class="capability-model">
                ${declarations || `<p class="unknown-capability">No declarations to edit.</p>`}
                <div class="capability-add-row">
                  <select data-add-domain="${escapeHtml(model.vendor ?? "")}/${escapeHtml(model.id)}" aria-label="New capability domain for ${escapeHtml(model.name)}">
                    <option value="">Choose domain…</option>${capabilityDomainOptions}
                  </select>
                  <select data-add-difficulty="${escapeHtml(model.vendor ?? "")}/${escapeHtml(model.id)}" aria-label="New capability difficulty for ${escapeHtml(model.name)}">
                    <option value="">Choose difficulty…</option><option value="easy">Easy</option><option value="standard">Standard</option><option value="complex">Complex</option>
                  </select>
                  <button class="action capability-add" data-model-id="${escapeHtml(model.id)}" data-model-vendor="${escapeHtml(model.vendor ?? "")}" ${modelHasProvider ? "" : "disabled"}>Add capability</button>
                </div>
              </article></details></td>
              <td><span class="cost-value cost-input">${costProfile.input === null ? "—" : costProfile.input.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></td>
              <td><span class="cost-value cost-output">${costProfile.output === null ? "—" : costProfile.output.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></td>
              ${showCacheColumns
                ? `<td><span class="cost-value cost-cache-read">${costProfile.cacheRead === null ? "—" : costProfile.cacheRead.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><br><small>Read</small></td>
                   <td><span class="cost-value cost-cache-write">${costProfile.cacheWrite === null ? "—" : costProfile.cacheWrite.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span><br><small>Write</small></td>`
                : ""}
              ${showLongContextColumn
                ? `<td><span class="cost-value cost-long-context">${costProfile.longContext === null ? "—" : costProfile.longContext.toLocaleString(undefined, { maximumFractionDigits: 6 })}</span></td>`
                : ""}
              <td><span class="badge">Not verified</span></td>
            </tr>`;
          }).join("");
          const isProviderHidden = (Boolean(selectedCapabilityDomainFilter) || Boolean(selectedCapabilityDifficultyFilter)) && providerMatchingCount === 0;
          const modelListId = `capability-models-${groupIndex}`;
          return `<section class="provider-group capability-provider"${isProviderHidden ? " hidden" : ""}><details data-provider-details="${escapeHtml(providerId || group.name)}"><summary class="provider-disclosure"><span class="provider-disclosure-icon" aria-hidden="true">▸</span><span>${escapeHtml(providerDisplayName)}</span><small>Vendor ID: ${escapeHtml(providerId || group.name)}</small></summary><div class="capability-model-list" id="${modelListId}"><table><thead><tr><th>Model</th><th>Enabled</th><th>Declared capabilities</th><th><span>Credits / 1M</span><br><small>Input</small></th><th><span>Credits / 1M</span><br><small>Output</small></th>${showCacheColumns ? '<th><span>Credits / 1M</span><br><small>Cache read</small></th><th><span>Credits / 1M</span><br><small>Cache write</small></th>' : ""}${showLongContextColumn ? '<th><span>Credits / 1M</span><br><small>Long context</small></th>' : ""}<th>Runtime</th></tr></thead><tbody>${models}</tbody></table></div></details><div class="provider-actions">${providerCount}${providerResearchButton}${providerToggle ? ` ${providerToggle}` : ""}${providerNameControls ? ` ${providerNameControls}` : ""}${transferControls ? ` ${transferControls}` : ""}</div></section>`;
        }).join("")
        : "";
      const capabilityPage = `<section class="view-page">
        <div class="page-head"><div><h1>Capabilities</h1><p class="subtle">Enable providers or individual models, then declare where each model is suitable. Research all providers at once or use a provider's Research button. Declarations do not prove runtime availability.</p></div></div>
        <div class="capability-research">
          <button class="action primary" id="research-model-capabilities" aria-label="Research all capabilities"><span class="research-icon" aria-hidden="true"></span>Research all</button>
          <button class="action" id="refresh-models" ${modelInventoryStatus === "loading" ? "disabled" : ""}>Refresh</button>
          <button class="action" id="clear-all-capabilities" ${modelCapabilities.length === 0 ? "disabled" : ""}>Clear all</button>
          <button class="action toolbar-end" id="researcher-settings">Research settings</button>
        </div>
        <div class="toolbar capability-filters">
          <label class="field-label" for="capability-filter-domain">Domain</label>
          <select id="capability-filter-domain" aria-label="Filter models by domain" ${modelInventoryStatus === "loading" ? "disabled" : ""}>${capabilityFilterDomainOptions}</select>
          <label class="field-label" for="capability-filter-difficulty">Difficulty</label>
          <select id="capability-filter-difficulty" aria-label="Filter models by difficulty" ${modelInventoryStatus === "loading" ? "disabled" : ""}>${capabilityFilterDifficultyOptions}</select>
        </div>
        <p class="evidence-mode">Uses the currently selected VS Code Chat model (not a per-agent model setting). Automatically chains bounded batches for the selected scope; progress is saved and only comparable benchmark results rank candidates.</p>
        <p class="muted small">Difficulty: <span class="pill capability" data-difficulty="Easy">Easy</span><span class="pill capability" data-difficulty="Standard">Standard</span><span class="pill capability" data-difficulty="Complex">Complex</span></p>
        <p class="scope-note">All detected models are Enabled by default. Workspace inherits Global defaults and may disable additional models, but cannot re-enable Globally disabled models. Capability declarations are independent suitability information; missing declarations mean unknown, not General.</p>
        ${fileLabel}
        ${workspaceEligibility}
        ${inventoryMessage}
        ${conflictNotice}
        ${modelInventoryStatus === "loaded" && allModelOptions.length > 0 && modelCapabilities.length === 0
          ? `<p class="unknown-capability">No model capabilities declared. All model/domain/difficulty suitability is currently unknown.</p>`
          : ""}
        <p class="notice" id="capability-filter-empty"${totalMatchingModels === 0 && (selectedCapabilityDomainFilter || selectedCapabilityDifficultyFilter) ? "" : " hidden"}>No models match the selected domain and difficulty filter.</p>
        ${capabilityGroups}
        <div class="actions">
          <button class="action primary" id="save" ${isDirty && hasInventory && !(isWorkspace && (!hasWorkspaceFile || workspaceFileState.error)) ? "" : "disabled"}>Save</button>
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
        <div class="toolbar">
          <label class="field-label" for="domain">Domain</label>
          <select id="domain">${domainOptions}</select>
          <button class="action toolbar-end" id="refresh-routing-models" ${modelInventoryStatus === "loading" ? "disabled" : ""}>Refresh inventory</button>
        </div>
        ${fileLabel}
        ${conflictNotice}
        ${inventoryMessage}
        <div class="difficulty-stack">${difficultyCards}</div>
        <div class="actions">
          <button class="action primary" id="save" ${isDirty && hasInventory && !(isWorkspace && (!hasWorkspaceFile || workspaceFileState.error)) ? "" : "disabled"}>Save</button>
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
          .matrix-head { align-items: center; flex-wrap: wrap; margin-bottom: 8px; }
          .routing-controls { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 8px; margin-left: auto; max-width: 100%; }
          .routing-status { display: flex; flex-wrap: wrap; gap: 8px; }
          .toolbar-end { margin-left: auto; } .field-label { font-size: 12px; }
          .notice { padding: 10px 12px; color: var(--muted); border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
          .notice strong { color: var(--vscode-foreground); } .notice.info { border-left: 3px solid var(--accent); }
          .notice.warning, .error { border-left: 3px solid var(--vscode-errorForeground); }
          .action { min-height: 30px; padding: 6px 12px; border: 0; border-radius: 4px; color: var(--secondary-text); background: var(--secondary); }
          .action.primary { color: var(--button-text); background: var(--button); }
          .difficulty-stack { display: grid; gap: 12px; margin-top: 16px; }
          .difficulty-card { padding: 14px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
          .difficulty-title, .section-head { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
          .section { margin-top: 16px; } .section-head { margin-bottom: 8px; }
          .priority-list { margin: 0; padding: 0; list-style: none; }
          .priority-item { display: grid; grid-template-columns: 28px minmax(0, 1fr) auto; align-items: center; gap: 10px; padding: 9px 0; border-bottom: 1px solid var(--border); }
          .priority-item[draggable="true"] { cursor: grab; } .priority-item[draggable="true"]:active { cursor: grabbing; }
          .priority-actions { display: flex; align-items: center; gap: 4px; }
          .rank-preference { min-height: 28px; padding: 4px 7px; font-size: 11px; white-space: nowrap; }
          .candidate-move { min-width: 30px; min-height: 30px; padding: 4px 7px; }
          .priority-item:last-child { border-bottom: 0; } .priority-item.ineligible { opacity: .78; }
          .priority-number { color: var(--muted); text-align: center; font-weight: 600; }
          .candidate-info { display: grid; gap: 2px; min-width: 0; overflow-wrap: anywhere; }
          .candidate-info span { color: var(--muted); font-size: 11px; }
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
          .pill[data-difficulty="Easy"]::before { background: var(--vscode-charts-green); } .pill[data-difficulty="Standard"]::before { background: var(--vscode-charts-blue); } .pill[data-difficulty="Complex"]::before { background: var(--vscode-charts-orange); }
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
          .capability-model-list { margin-top: 10px; overflow-x: auto; }
          .capability-model-list table { width: 100%; border-collapse: collapse; background: var(--surface); }
          .capability-model-list th, .capability-model-list td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: middle; }
          .capability-model-list th { color: var(--muted); font-size: 11px; font-weight: 600; white-space: nowrap; }
          .model-name { font-weight: 600; } .model-meta, .model-enabled-status, .unknown-capability { color: var(--muted); font-size: 11px; }
          .badge { color: var(--vscode-editorWarning-foreground); font-size: 11px; white-space: nowrap; }
          .capability-editor { margin-top: 6px; color: var(--muted); font-size: 11px; }
          .capability-editor summary { cursor: pointer; } .capability-editor .capability-model { margin-top: 6px; color: var(--vscode-foreground); font-size: 13px; }
          .capability-model { padding: 10px; border: 1px solid var(--border); border-radius: 4px; background: var(--surface); }
          .capability-model-header { display: flex; align-items: flex-start; justify-content: space-between; flex-wrap: wrap; gap: 8px 12px; }
          .capability-model-identity { min-width: 0; flex: 1 1 180px; overflow-wrap: anywhere; }
          .capability-model h3, .capability-model p { margin: 4px 0; } .model-id, .model-enabled-status, .unknown-capability { color: var(--muted); }
          .model-enabled-control { min-width: 0; max-width: 100%; margin-left: auto; text-align: right; } .model-enabled-status { display: block; overflow-wrap: anywhere; }
          .capability-row, .capability-add-row { display: grid; grid-template-columns: auto minmax(120px, 1fr) minmax(120px, 1fr) auto auto; align-items: center; gap: 6px; margin-top: 8px; }
          .capability-add-row { grid-template-columns: minmax(120px, 1fr) minmax(120px, 1fr) auto; }
          .eligibility-mode label { display: inline-flex; gap: 6px; margin: 4px 16px 4px 0; } .eligibility-mode p { color: var(--muted); }
          select { min-height: 30px; background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); border: 1px solid var(--vscode-dropdown-border); border-radius: 3px; }
          .file-path { overflow-wrap: anywhere; } .error { padding: 10px; color: var(--vscode-errorForeground); }
          @media (max-width: 760px) { .page { padding: 17px 14px; } .page-head { display: block; } .page-head.matrix-head { display: flex; } .status-line { margin-top: 10px; } }
          @media (max-width: 440px) { .topbar { padding: 7px 10px; } .page { padding: 14px 10px; } .scope { gap: 5px; } .scope .field-label { display: none; } .candidate-add { grid-template-columns: 1fr; } .priority-item { grid-template-columns: 22px minmax(0, 1fr) auto; } .capability-row, .capability-add-row { grid-template-columns: 1fr; } }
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
          }
          ${timingEnabled ? `const readinessStage = ${JSON.stringify(readinessStage ?? "")};
          if (readinessStage) {
            requestAnimationFrame(() => requestAnimationFrame(() => {
              vscode.postMessage({ type: "renderReady", stage: readinessStage });
            }));
          }` : ""}
          const selectedDomain = ${JSON.stringify(selectedDomainId ?? "")};
          if (selectedDomain) {
            const selectedRow = [...document.querySelectorAll("[data-domain-row]")]
              .find((row) => row.dataset.domainRow === selectedDomain);
            selectedRow?.scrollIntoView({ block: "center" });
          }
          document.getElementById("target-type")?.addEventListener("change", (event) => {
            vscode.postMessage({ type: "select", targetType: event.target.value });
          });
          document.getElementById("domain")?.addEventListener("change", (event) => {
            vscode.postMessage({ type: "selectDomain", domain: event.target.value });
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
            vscode.postMessage({ type: "updateCandidatePool", action: "add", domain: select.dataset.domain, difficulty: select.dataset.difficulty,
              model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".candidate-remove").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            vscode.postMessage({ type: "updateCandidatePool", action: "remove", domain: button.dataset.domain,
              difficulty: button.dataset.difficulty, model: { vendor: identity[0], id: identity[1] } });
          }));
          document.querySelectorAll(".rank-preference").forEach((button) => button.addEventListener("click", () => {
            let identity;
            try { identity = JSON.parse(button.dataset.model); } catch { return; }
            if (!Array.isArray(identity) || identity.length !== 2) return;
            const action = button.dataset.preferenceAction;
            const scope = button.dataset.preferenceScope;
            const modelName = button.closest(".priority-item")?.querySelector(".candidate-info strong")?.textContent ?? identity[1];
            if (action === "downrank" && !window.confirm(\`Downrank \${modelName} for \${button.dataset.domain} · \${button.dataset.difficulty} in exact \${scope[0].toUpperCase()}\${scope.slice(1)} scope?\`)) return;
            vscode.postMessage({
              type: "modelPreference",
              action,
              scope,
              vendor: identity[0],
              id: identity[1],
              domain: button.dataset.domain,
              difficulty: button.dataset.difficulty,
              confirmed: true
            });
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
              sourceDifficulty: button.dataset.difficulty,
              domain: button.dataset.domain,
              difficulty: button.dataset.difficulty,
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
                '.priority-item[data-domain="' + row.dataset.domain + '"][data-difficulty="' + row.dataset.difficulty + '"][data-pool-index="' + fromIndex + '"]',
              );
              if (!sourceRow) return;
              let sourceIdentity;
              try { sourceIdentity = JSON.parse(sourceRow.dataset.model); } catch { return; }
              vscode.postMessage({
                type: "updateCandidatePool",
                action: "move",
                scope: document.getElementById("target-type")?.value,
                sourceDomain: row.dataset.domain,
                sourceDifficulty: row.dataset.difficulty,
                domain: row.dataset.domain,
                difficulty: row.dataset.difficulty,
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
            const difficulty = modelCard?.querySelector("[data-add-difficulty]")?.value;
            vscode.postMessage({ type: "addCapability", id: button.dataset.modelId, vendor: button.dataset.modelVendor, domain, difficulty });
          }));
          document.querySelectorAll(".capability-update").forEach((button) => button.addEventListener("click", () => {
            const index = button.dataset.index;
            const row = button.closest(".capability-row");
            vscode.postMessage({ type: "updateCapability", index: Number(index),
              domain: row?.querySelector("[data-cap-domain]")?.value,
              difficulty: row?.querySelector("[data-cap-difficulty]")?.value });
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
          function applyCapabilityFilters() {
            const domainSelect = document.getElementById("capability-filter-domain");
            const difficultySelect = document.getElementById("capability-filter-difficulty");
            if (!domainSelect || !difficultySelect) return;
            const selectedDomain = domainSelect.value.trim();
            const selectedDifficulty = difficultySelect.value.trim().toLowerCase();
            let totalVisible = 0;
            document.querySelectorAll(".provider-group.capability-provider").forEach((group) => {
              let providerVisible = 0;
              group.querySelectorAll("[data-provider-model]").forEach((row) => {
                let capabilities = [];
                try {
                  capabilities = JSON.parse(row.dataset.capabilities || "[]");
                } catch { capabilities = []; }
                const matches = (!selectedDomain && !selectedDifficulty) || capabilities.some((cap) => {
                  const matchDomain = !selectedDomain || cap.domain === selectedDomain;
                  const matchDiff = !selectedDifficulty || cap.difficulty === selectedDifficulty;
                  return matchDomain && matchDiff;
                });
                row.hidden = !matches;
                if (matches) {
                  providerVisible++;
                  totalVisible++;
                }
              });
              group.hidden = providerVisible === 0 && (Boolean(selectedDomain) || Boolean(selectedDifficulty));
            });
            const emptyNotice = document.getElementById("capability-filter-empty");
            if (emptyNotice) {
              emptyNotice.hidden = totalVisible > 0 || (!selectedDomain && !selectedDifficulty);
            }
          }
          document.getElementById("capability-filter-domain")?.addEventListener("change", (event) => {
            applyCapabilityFilters();
            vscode.setState({
              ...(vscode.getState() ?? {}),
              capabilityFilterDomain: event.target.value,
            });
            vscode.postMessage({
              type: "setCapabilityFilter",
              domain: event.target.value,
              difficulty: document.getElementById("capability-filter-difficulty")?.value ?? "",
            });
          });
          document.getElementById("capability-filter-difficulty")?.addEventListener("change", (event) => {
            applyCapabilityFilters();
            vscode.setState({
              ...(vscode.getState() ?? {}),
              capabilityFilterDifficulty: event.target.value,
            });
            vscode.postMessage({
              type: "setCapabilityFilter",
              domain: document.getElementById("capability-filter-domain")?.value ?? "",
              difficulty: event.target.value,
            });
          });
        </script></body></html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message?.type === "modelPreference") {
        if (!["global", "workspace"].includes(message.scope)
          || !["downrank", "restore"].includes(message.action)
          || typeof message.id !== "string"
          || typeof message.vendor !== "string"
          || !MODEL_POLICY_DOMAINS.includes(message.domain)
          || !["easy", "standard", "complex"].includes(message.difficulty)
          || message.confirmed !== true) return;
        if (message.action === "downrank" && modelInventoryStatus === "loaded"
          && !allModelOptions.some((model) =>
            model.id === message.id && model.vendor === message.vendor,
          )) {
          void vscode.window.showErrorMessage(
            "Choose a model from the current Chat model inventory.",
          );
          return;
        }
        try {
          const result = await setModelPreference(message);
          render();
          if (result.changed) {
            void vscode.window.showInformationMessage(
              message.action === "downrank"
                ? `${message.scope === "global" ? "Global" : "Workspace"} model downrank saved.`
                : `${message.scope === "global" ? "Global" : "Workspace"} model downrank restored.`,
            );
          }
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not update model preference: ${error.message}`);
        }
        return;
      }
      if (message?.type === "setRoutingEnabled") {
        if (!["on", "off", "inherit"].includes(message.value)
          || (activeTargetType === "global" && message.value === "inherit")) return;
        try {
          if (activeTargetType === "workspace") {
            const current = readWorkspaceModelPolicyFile();
            if (!current.filePath || current.error) {
              throw new Error(current.error ?? "Workspace policy location is unavailable.");
            }
            const document = { ...(current.rawDocument ?? { version: 1 }) };
            if (message.value === "inherit") delete document.enabled;
            else document.enabled = message.value === "on";
            fs.mkdirSync(path.dirname(current.filePath), { recursive: true });
            fs.writeFileSync(current.filePath, `${JSON.stringify(document, null, 2)}\n`, "utf8");
            workspaceFileState = readWorkspaceModelPolicyFile();
            if (workspaceFileState.error) throw new Error(workspaceFileState.error);
          } else {
            const current = context.globalState.get(MODEL_POLICY_KEY);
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
        await refreshModelInventory();
        return;
      }
      if (message.type === "selectDomain") {
        if (!domainTabNames.has(message.domain)) return;
        selectedDomainId = message.domain;
        render();
        return;
      }
      if (message.type === "setCapabilityFilter" || message.type === "filterCapabilities") {
        selectedCapabilityDomainFilter = typeof message.domain === "string" ? message.domain : "";
        selectedCapabilityDifficultyFilter = typeof message.difficulty === "string" ? message.difficulty : "";
        render();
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
        if (activeSection === "capabilities" && modelInventoryStatus === "loaded") {
          try {
            await seedDefaultModelCapabilities(allModelOptions);
          } catch (error) {
            void vscode.window.showErrorMessage(
              `Could not initialize default model capabilities: ${error.message}`,
            );
          }
        }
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
        await context.globalState.update(MODEL_CAPABILITY_RANKINGS_KEY, []);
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
              difficulty: message.difficulty,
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
            if ((updated.domain !== current.domain || updated.difficulty !== current.difficulty)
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
        const remainingCapabilityKeys = new Set(capabilities.map((capability) =>
          `${capability.vendor}/${capability.id}|${capability.domain}|${capability.difficulty}`,
        ));
        const capabilityRankings = getModelCapabilityRankings();
        const retainedRankings = capabilityRankings.filter((ranking) =>
          remainingCapabilityKeys.has(
            `${ranking.vendor}/${ranking.id}|${ranking.domain}|${ranking.difficulty}`,
          ),
        );
        if (retainedRankings.length !== capabilityRankings.length) {
          await context.globalState.update(
            MODEL_CAPABILITY_RANKINGS_KEY,
            retainedRankings,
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
        if (modelInventoryStatus !== "loaded"
          || typeof message.enabled !== "boolean") return;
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
        if (modelInventoryStatus !== "loaded"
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
      if (message.type === "updateCandidatePool") {
        if (!domainTabNames.has(message.domain)
          || !["easy", "standard", "complex"].includes(message.difficulty)
          || !["add", "remove", "move"].includes(message.action)) return;
        if (message.action === "move") {
          if (message.scope !== activeTargetType
            || message.sourceDomain !== message.domain
            || message.sourceDifficulty !== message.difficulty
            || !Number.isInteger(message.fromIndex)
            || !Number.isInteger(message.toIndex)
            || typeof message.model?.vendor !== "string"
            || typeof message.model?.id !== "string") return;
        }
        const draft = currentDraft();
        const assignmentsDraft = normalizeDifficultyMap(draft.domains[message.domain]);
        if (!Object.hasOwn(assignmentsDraft, message.difficulty)) {
          const globalDraft = activeTargetType === "workspace"
            ? savedScopeDraft("global")
            : draft;
          const candidatePolicy = {
            domains: globalDraft.domains,
            mode: globalDraft.mode ?? "auto",
            disabledModels: globalDraft.disabledModels,
            workspacePolicy: activeTargetType === "workspace" ? {
              domains: draft.domains,
              mode: draft.mode ?? "auto",
              disabledModels: draft.disabledModels,
            } : null,
          };
          const inherited = resolveModelCandidatePool(candidatePolicy, {
            domain: message.domain,
            difficulty: message.difficulty,
          }, getModelCapabilities());
          assignmentsDraft[message.difficulty] = inherited.candidates ?? [];
        }
        const current = assignmentsDraft[message.difficulty] ?? [];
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
        const assignments = updateModelCandidatePool(
          assignmentsDraft,
          message.difficulty,
          message.action,
          identity,
          candidate,
          message.action === "move" ? message.toIndex : undefined,
        );
        if (Object.keys(assignments).length) draft.domains[message.domain] = assignments;
        else delete draft.domains[message.domain];
        render();
        return;
      }
      if (message.type === "save") {
        const draft = currentDraft();
        try {
          if (modelInventoryStatus !== "loaded") {
            throw new Error("Wait for the detected model inventory to load before saving model settings.");
          }
          if (activeTargetType === "workspace") {
            workspaceFileState = readWorkspaceModelPolicyFile();
            if (!workspaceFileState.filePath || workspaceFileState.error) {
              throw new Error(workspaceFileState.error
                ?? "The current workspace does not have a writable settings-file location.");
            }
            const document = {
              ...workspaceFileState.rawDocument, ...normalizeWorkspaceModelPolicy({
                version: 1,
                ...(workspaceFileState.document.enabled !== undefined ? { enabled: workspaceFileState.document.enabled } : {}),
                mode: draft.mode,
                domains: draft.domains,
                disabledModels: Array.isArray(draft.disabledModels)
                  ? draft.disabledModels
                  : null,
              })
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
            const rawStored = context.globalState.get(MODEL_POLICY_KEY);
            const stored = { ...rawStored, ...normalizeModelPolicy(rawStored) };
            stored.domains = {};
            stored.disabledModels = draft.disabledModels ?? [];
            for (const [domain, assignments] of Object.entries(draft.domains)) {
              const normalized = normalizeDifficultyMap(assignments);
              if (Object.keys(normalized).length) stored.domains[domain] = normalized;
            }
            await context.globalState.update(MODEL_POLICY_KEY, stored);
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
        render();
      }
    });



    const readinessLogged = new Set();
    let firstVisibleHandshakeLogged = false;
    renderWithTiming("initial");
    async function refreshModelInventory({ renderLoading = true } = {}) {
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
      let inventoryError = null;
      try {
        const refreshed = await refreshModelInventorySnapshot();
        selectedModels = refreshed.models;
      } catch (error) {
        inventoryError = error?.message ?? String(error);
      } finally {
        endModelSettingsTiming(modelSelectionTimer);
      }
      if (requestId !== modelInventoryRequest || modelSettingsState?.panel !== panel) return;
      if (inventoryError === null) {
        available = selectedModels;
        modelInventoryStatus = "loaded";
        modelInventoryError = null;
        if (activeSection === "capabilities") {
          try {
            await seedDefaultModelCapabilities(selectedModels);
          } catch (error) {
            void vscode.window.showErrorMessage(
              `Could not initialize default model capabilities: ${error.message}`,
            );
          }
        }
      } else {
        available = [];
        modelInventoryStatus = "error";
        modelInventoryError = inventoryError;
      }
      if (timingEnabled) {
        logModelSettingsTiming(
          openId,
          `selectChatModels result count=${available.length}${modelInventoryStatus === "error" ? " (failed)" : ""}`,
          openStartedAt,
        );
      }
      refreshModelOptions();
      renderWithTiming("models-populated");
    }
    void refreshModelInventory({ renderLoading: false });
    modelSettingsState = {
      panel,
      select: selectModelSettings,
      refresh: render,
    };
    panel.onDidDispose(() => {
      if (modelSettingsState?.panel === panel) {
        modelSettingsState = null;
      }
    });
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
      marketplaceRegisteredCache = await checkMarketplaceRegistered(vscode, context);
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

      let agents;
      try {
        agents = applyAgentCatalog(
          getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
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
      const showAroInAgentCatalog = context.globalState.get(
        AGENT_CATALOG_SHOW_ARO_KEY,
        false,
      ) === true;
      const catalogAgents = agents.filter(
        (agent) => agent.id !== "Aro" || showAroInAgentCatalog,
      );
      const disabledGroups = context.globalState.get(DISABLED_AGENT_GROUPS_KEY, []);
      const effectiveCatalogAgents = catalogAgents.map((agent) => ({
        ...agent,
        enabled: isAgentEnabled(
          agent,
          context.globalState.get(DISABLED_AGENTS_KEY, []),
          disabledGroups,
        ),
      }));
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
      const inventoryNode = sectionNode(
        "Inventory",
        "list-tree",
        [
          ...["Plugin", "Extension"].flatMap((sourceType) => {
            const providers = groupAgentsByProvider(effectiveCatalogAgents)
              .filter((provider) => provider.sourceType === sourceType);
            if (providers.length === 0) return [];
            return [sectionNode(
              sourceType,
              "extensions",
              providers.map((provider) => buildProviderNode(provider)),
            )];
          }),
          ...groupAgentsByProvider(effectiveCatalogAgents)
            .filter((provider) => provider.sourceType === "Workspace" || provider.sourceType === "User")
            .map((provider) => sectionNode(
              provider.sourceType,
              provider.sourceType === "Workspace" ? "folder" : "account",
              provider.members.map((agent) => toAgentNode(agent, {
                checkable: false,
                description: [
                  "External · discovered",
                  agent.domain && agent.domain !== "Miscellaneous" ? agent.domain : "",
                ].filter(Boolean).join(" · "),
              })),
            )),
          ...(catalogAgents.length === 0
            ? [statusNode("No agents discovered", "Agent discovery completed successfully.", "search")]
            : []),
        ],
      );

      function buildProviderNode(provider) {
        const groupCanBeDisabled = provider.members.some(
          (agent) => agent.manageable !== false && !isAlwaysEnabled(agent.id),
        );
        const providerNode = sectionNode(
          provider.name,
          "extensions",
          provider.members.map((agent) => toAgentNode(agent, {
            checkable: agent.manageable !== false && !isAlwaysEnabled(agent.id),
            description: [
              agent.manageable === false ? "External · discovered" : "",
              agent.domain && agent.domain !== "Miscellaneous" ? agent.domain : "",
            ].filter(Boolean).join(" · "),
          })),
        );
        if (groupCanBeDisabled) {
          providerNode.provider = provider;
          providerNode.checkboxState = disabledGroups.includes(provider.name)
            ? vscode.TreeItemCheckboxState.Unchecked
            : vscode.TreeItemCheckboxState.Checked;
        }
        providerNode.description = groupCanBeDisabled
          ? `Enable group · ${provider.members.length}`
          : String(provider.members.length);
        if (groupCanBeDisabled) {
          providerNode.tooltip = "Enable group. Disabling this provider temporarily disables its agents without changing their individual preferences.";
        }
        return providerNode;
      }
      inventoryNode.command = {
        command: "aro-mgmt.openAgentInventory",
        title: "Open Agent Inventory",
      };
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

      const marketplace = sectionNode("Marketplace", "plug", [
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
      const operations = sectionNode("Operations", "tools", [
        commandNode("Health", "pulse", "aro-mgmt.openRoutingHealth", "Open Health"),
        commandNode("Requests", "issue-opened", "aro-mgmt.openRequests", "Open Requests"),
        commandNode("Routing Insights", "graph", "aro-mgmt.openRoutingInsights", "Open Routing Insights"),
        commandNode("Judge Metrics", "graph", "aro-mgmt.openJudgeMetrics", "Open Judge Metrics"),
      ]);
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
          ? `request:${record.requestId}:${record.reviewPhase || "unknown"}`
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
    registerModelPreferenceTool(),
    registerModelAvailabilityObservationTool(),
    registerModelCapabilityResearchTools(),
    registerRoutingTools(),
    ...registerAgentCatalogTools(),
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
    vscode.commands.registerCommand("aro-mgmt.retryAgentDiscovery", () => {
      treeChanges.fire();
    }),
    vscode.commands.registerCommand("aro-mgmt.openRoutingHealth", openRoutingHealth),
    vscode.commands.registerCommand("aro-mgmt.openRoutingInsights", openRoutingInsights),
    vscode.commands.registerCommand("aro-mgmt.openRequests", openMissingAgentRequests),
    vscode.commands.registerCommand("aro-mgmt.openMissingAgentRequests", openMissingAgentRequests),
    vscode.commands.registerCommand("aro-mgmt.openJudgeMetrics", openJudgeMetrics),
    vscode.commands.registerCommand("aro-mgmt.openModelLearning", openRoutingInsights),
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
  logTiming("Activation complete");

  activationModelInventoryRefreshPromise = refreshModelInventorySnapshot();
  void activationModelInventoryRefreshPromise.catch(() => {
    // Activation inventory refresh is best-effort; a previous successful snapshot is preserved.
  });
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
