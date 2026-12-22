import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import Module from "node:module";
import vm from "node:vm";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const crypto = require("node:crypto");
const manifest = require("../package.json");
const {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  MODEL_INVENTORY_SNAPSHOT_TTL_MS,
  createModelInventorySnapshot,
} = require("../src/modelInventorySnapshot.js");
class LanguageModelTextPart {
  constructor(value) {
    this.value = value;
  }
}

class LanguageModelToolResult {
  constructor(content) {
    this.content = content;
  }
}

function parseLanguageModelToolResult(result) {
  assert.ok(result instanceof LanguageModelToolResult, "tool returns LanguageModelToolResult");
  assert.equal(result.content.length, 1, "tool result contains one JSON text part");
  assert.ok(
    result.content[0] instanceof LanguageModelTextPart,
    "tool result content is a LanguageModelTextPart",
  );
  return JSON.parse(result.content[0].value);
}

async function invokeTool(harness, name, invocation = {}) {
  const tool = harness.tools.get(name);
  assert.ok(tool, `${name} tool is registered`);
  return parseLanguageModelToolResult(await tool.invoke(invocation));
}

function createTestCancellationToken() {
  let cancelled = false;
  let listener;
  let listenerDisposals = 0;
  return {
    token: {
      get isCancellationRequested() {
        return cancelled;
      },
      onCancellationRequested(callback) {
        listener = callback;
        return {
          dispose() {
            listenerDisposals += 1;
            listener = undefined;
          },
        };
      },
    },
    cancel() {
      if (cancelled) return;
      cancelled = true;
      listener?.();
    },
    get listenerDisposals() {
      return listenerDisposals;
    },
  };
}

function getRoutingDifficultyCard(html, domain, difficulty) {
  const escapedDomain = domain.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  return html.match(new RegExp(
    `<section class="difficulty-card" data-domain="${escapedDomain}" data-difficulty-card="${difficulty}">([\\s\\S]*?)<\\/section>`,
  ))?.[1];
}

function assertRoutingHeader(html, scope) {
  const match = html.match(/<div class="page-head matrix-head">([\s\S]*?)<\/div>\s*<\/div>\s*<div class="routing-status">([\s\S]*?)<\/div>/);
  assert.ok(match, "routing controls share the title header and status follows it");
  assert.match(match[1], /<h1>Routing Matrix<\/h1>/);
  assert.match(match[1], new RegExp(`<label for="routing-enabled">Routing Matrix ${scope}</label>\\s*<select id="routing-enabled"`));
  assert.match(match[2], /Saved immediately\./);
  assert.doesNotMatch(html, /How routing works|routing-help/);
  assert.match(html, /\.matrix-head \{ align-items: center; flex-wrap: wrap;/);
  assert.match(html, /\.routing-controls \{[^}]*justify-content: flex-end;[^}]*margin-left: auto;/);
  assert.match(html, /@media \(max-width: 760px\) \{[^}]*\}[^}]*\.page-head \{ display: block; \} \.page-head\.matrix-head \{ display: flex; \}/);
}

function executeModelSettingsScript(html, initialState, capabilityEditors = []) {
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Model Settings renders an inline script");
  let state = initialState;
  const vscode = {
    getState: () => state,
    setState: (nextState) => {
      state = nextState;
    },
    postMessage() { },
  };
  vm.runInNewContext(scriptMatch[1], {
    acquireVsCodeApi: () => vscode,
    document: {
      getElementById: () => null,
      querySelectorAll: (selector) => selector === "[data-capability-editor]"
        ? capabilityEditors
        : [],
    },
    window: { confirm: () => true },
  });
  return () => state;
}

function executeRequestsActionScript(html, panel, datasets) {
  const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(scriptMatch, "Requests renders an inline script");
  const listeners = new Map();
  const sent = [];
  const pending = [];
  const alerts = [];
  const buttons = new Map();
  for (const [selector, dataset] of Object.entries(datasets)) {
    const details = {
      open: false,
      addEventListener() { },
    };
    const button = {
      dataset,
      disabled: false,
      textContent: selector,
      parentElement: details,
      attributes: {},
      addEventListener(event, callback) {
        listeners.set(`${selector}:${event}`, callback);
      },
      setAttribute(name, value) {
        this.attributes[name] = value;
      },
    };
    buttons.set(selector, button);
  }
  const document = {
    getElementById: () => null,
    querySelector: () => null,
    querySelectorAll(selector) {
      const button = buttons.get(selector);
      return button ? [button] : [];
    },
    createElement: () => ({
      dataset: {},
      className: "",
      textContent: "",
      append() { },
      addEventListener() { },
      setAttribute() { },
    }),
  };
  const vscode = {
    postMessage(message) {
      sent.push(message);
      const response = panel.webview.receiveMessage(message);
      pending.push(response);
      return response;
    },
  };
  vm.runInNewContext(scriptMatch[1], {
    acquireVsCodeApi: () => vscode,
    document,
    window: {
      alert: (message) => alerts.push(message),
      confirm: () => true,
    },
  });
  return {
    alerts,
    sent,
    buttons,
    async click(selector) {
      const listener = listeners.get(`${selector}:click`);
      assert.equal(typeof listener, "function", `${selector} click handler is attached`);
      listener({ preventDefault() { } });
      await Promise.all(pending);
      await new Promise((resolve) => setImmediate(resolve));
    },
  };
}

const {
  getAgentId,
  migrateAgentIds,
  migrateAgentCatalog,
  MANAGEMENT_EXTENSION_ID,
  DISABLED_AGENTS_KEY,
  DISABLED_AGENT_GROUPS_KEY,
  AGENT_CATALOG_KEY,
  getAgentDisplayName,
  getAgents,
  getDisabledContextKey,
  AGENT_CATALOG_SHOW_ARO_KEY,
  getAgentDomain,
  groupAgentsByDomain,
  groupAgentsByProvider,
  getExtensionProviderName,
  getCopilotPluginInstallationStates,
  getCopilotPluginStateReason,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  MODEL_CAPABILITIES_KEY,
  MODEL_CAPABILITY_RANKINGS_KEY,
  MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
  MODEL_AVAILABILITY_KEY,
  MODEL_PREFERENCES_KEY,
  AVAILABILITY_FAILURE_WINDOW_MS,
  AVAILABILITY_QUARANTINE_MS,
  AVAILABILITY_FAILURE_THRESHOLD,
  MODEL_POLICY_DOMAINS,
  resolveModelPolicyDomain,
  cleanModelPolicyDomainState,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  JUDGE_VERDICTS_KEY,
  JUDGE_VERDICTS_GLOBAL_KEY,
  JUDGE_CONTEXT_KEY,
  normalizeModelPolicy,
  normalizeModelCandidateList,
  normalizeModelAvailabilityState,
  applyAvailabilityObservation,
  isModelQuarantined,
  claimExpiredQuarantineProbe,
  normalizeDisabledModels,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  resolveEffectiveEligibleModels,
  normalizeWorkspaceModelPolicy,
  setModelAssignment,
  updateModelCandidatePool,
  resolveModelPolicy,
  normalizeModelPolicyModes,
  resolveModelPolicyMode,
  resolveAutoModelAssignment,
  resolveEffectiveModelAssignment,
  normalizeModelCapabilities,
  normalizeModelCapabilityRankings,
  validateModelCapability,
  isCapabilityReferencedByMatrix,
  adaptiveModelRecommendation,
  getModelInputCost,
  resolveModelCostProfile,
  parseAgentName,
  normalizeRoutingHistory,
  verifiedRoutingHistory,
  routingInsightsEvidence,
  summarizeRoutingHistory,
  normalizeMissingAgentRequest,
  createMissingAgentLocalIssueDraft,
  buildMissingAgentIssueDraftBody,
  normalizeUserFeedbackRecord,
  normalizeUserFeedbackHistory,
  normalizeModelPreferences,
  isModelDownranked,
  normalizeJudgeVerdictRecord,
  normalizeJudgeVerdictHistory,
  normalizeJudgeContextRecord,
  getJudgeContextByRequestId,
  summarizeJudgeVerdicts,
  summarizeTopJudgeModels,
  DEFECT_CATEGORIES,
  SCOPE_VIOLATION_TYPES,
  DEFECT_SEVERITIES,
  calculatePercentile,
  calculateRevisionMetrics,
  calculateLatencyPercentiles,
  calculateEvidenceCompletenessMetrics,
  calculateDefectCategoryMetrics,
  calculateScopeViolationMetrics,
  calculateConsistencyMetrics,
  summarizeJudgeMetrics,
  summarizeModelJudgeEvidence,
  MISSING_AGENT_REQUESTS_KEY,
  MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
} = require("../src/agentManager.js");

async function openModelSettingsHarness({
  workspaceFolders = [],
  workspaceFile,
  globalEntries = [],
  workspaceEntries = [],
  models = [],
  modelSelectionPromise,
  modelSelectionFactory,
  openSettings = true,
  isolateAgentDiscovery = false,
  developmentMode = false,
  discoveredAgents = null,
  executeCommand,
  quickPick,
  inputBox,
  warningConfirmation,
  warningUiAvailable = true,
  installConfirmation = "Continue",
  modelPolicyInventoryTimeoutMs,
  marketplaceEntries = [],
  copilotPluginStates,
  runtimeLanguageModelTools,
  marketplaceUpdate,
  workspaceUpdate,
} = {}) {
  const globalValues = new Map(globalEntries);
  const workspaceValues = new Map(workspaceEntries);
  const commands = new Map();
  const tools = new Map();
  const errors = [];
  const messages = [];
  const warningMessages = [];
  const timingLogs = [];
  let modelSelectionCalls = 0;
  const panels = [];
  const openedDocuments = [];
  const externalUris = [];
  const shownDocuments = [];
  const configurationUpdates = [];
  let configuredMarketplaceEntries = marketplaceEntries;
  let settingsPanel;
  let treeDataProvider;
  let treeCheckboxHandler;
  const scheduledResearchContinuations = [];
  const disposable = { dispose() { } };
  const vscode = {
    ExtensionMode: { Development: "development" },
    ConfigurationTarget: { Global: 1 },
    LanguageModelTextPart,
    LanguageModelToolResult,
    LanguageModelChatMessage: { User: (text) => ({ text }) },
    CancellationTokenSource: class {
      token = {};
      dispose() { }
    },
    ProgressLocation: { Notification: 1 },
    EventEmitter: class {
      event() { }
      fire() { }
    },
    ViewColumn: { One: 1, Active: 1 },
    StatusBarAlignment: { Left: 1 },
    TreeItemCheckboxState: { Checked: 1, Unchecked: 0 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class {
      constructor(label, collapsibleState) {
        this.label = label;
        this.collapsibleState = collapsibleState;
      }
    },
    Uri: {
      file: (fsPath) => ({ fsPath }),
      parse: (value) => ({ value }),
    },
    ThemeIcon: class {
      constructor(id) {
        this.id = id;
      }
    },
    extensions: {
      getExtension() {
        return undefined;
      },
    },
    commands: {
      executeCommand: executeCommand ?? (async () => undefined),
      registerCommand(name, callback) {
        commands.set(name, callback);
        return disposable;
      },
    },
    lm: {
      tools: runtimeLanguageModelTools,
      selectChatModels: async () => {
        modelSelectionCalls += 1;
        return modelSelectionFactory
          ? modelSelectionFactory()
          : modelSelectionPromise ?? models;
      },
      registerTool(name, provider) {
        tools.set(name, provider);
        return disposable;
      },
    },
    workspace: {
      name: "repo",
      workspaceFolders,
      workspaceFile,
      getConfiguration(section) {
        if (section !== "chat") {
          return {
            get: () => undefined,
            inspect: () => undefined,
            update: async () => undefined,
          };
        }
        return {
          get(key) {
            if (key === "plugins.marketplaces") return configuredMarketplaceEntries;
            return undefined;
          },
          inspect(key) {
            if (key === "plugins.marketplaces") {
              return { globalValue: configuredMarketplaceEntries };
            }
            if (key === "plugins.enabled") {
              return { defaultValue: true };
            }
            return undefined;
          },
          async update(key, value, target) {
            configurationUpdates.push({ key, value, target });
            if (marketplaceUpdate) {
              await marketplaceUpdate(key, value, target);
            }
            if (key === "plugins.marketplaces") {
              configuredMarketplaceEntries = value;
            }
          },
        };
      },
      async openTextDocument(uri) {
        const document = {
          uri: Object.hasOwn(uri, "content")
            ? { ...uri, scheme: "untitled" }
            : uri,
        };
        openedDocuments.push(document);
        return document;
      },
    },
    window: {
      createStatusBarItem() {
        return { command: undefined, text: "", tooltip: "", show() { }, dispose() { } };
      },
      createOutputChannel: () => ({
        clear() { },
        append() { },
        appendLine(line) { timingLogs.push(line); },
        show() { },
      }),
      createTreeView(_id, options) {
        treeDataProvider = options.treeDataProvider;
        return {
          onDidChangeCheckboxState(callback) {
            treeCheckboxHandler = callback;
            return disposable;
          },
        };
      },
      showQuickPick: (...args) => quickPick?.(...args),
      showInputBox: (...args) => inputBox?.(...args),
      showTextDocument: async (document, options) => {
        shownDocuments.push({ document, options });
      },
      createWebviewPanel(viewType, title) {
        const panel = {
          viewType,
          title,
          visible: true,
          revealCalls: 0,
          viewStateChangeHandlers: [],
          webview: {
            html: "",
            receiveMessageHandlers: [],
            onDidReceiveMessage(callback) {
              this.receiveMessageHandlers.push(callback);
              this.receiveMessage = async (message) => {
                for (const handler of this.receiveMessageHandlers) await handler(message);
              };
            },
          },
          onDidDispose() { },
          onDidChangeViewState(callback) {
            this.viewStateChangeHandlers.push(callback);
          },
          reveal() {
            this.revealCalls += 1;
            const wasVisible = this.visible;
            this.visible = true;
            if (!wasVisible) {
              for (const handler of this.viewStateChangeHandlers) {
                handler({ webviewPanel: this });
              }
            }
          },
        };
        panels.push(panel);
        if (viewType === "aro-mgmt.modelSettings") settingsPanel = panel;
        return panel;
      },
      withProgress: (_options, task) => task(),
      showInformationMessage(message) {
        messages.push(message);
        return installConfirmation;
      },
      showErrorMessage(message) { errors.push(message); },
      showWarningMessage: warningUiAvailable
        ? async (...args) => {
          warningMessages.push(args);
          if (typeof warningConfirmation === "function") {
            return warningConfirmation(...args);
          }
          if (warningConfirmation !== undefined) return warningConfirmation;
          const buttons = args.filter((argument) => typeof argument === "string");
          return buttons[buttons.length - 1] ?? "Reset";
        }
        : undefined,
    },
    env: {
      openExternal: async (uri) => externalUris.push(uri),
      remoteName: undefined,
      clipboard: { writeText: async () => undefined },
    },
  };
  const context = {
    subscriptions: [],
    extensionMode: developmentMode ? vscode.ExtensionMode.Development : "production",
    globalState: {
      get: (key, fallback) => globalValues.has(key) ? globalValues.get(key) : fallback,
      update: async (key, value) => globalValues.set(key, value),
    },
    workspaceState: {
      get: (key, fallback) => workspaceValues.has(key) ? workspaceValues.get(key) : fallback,
      update: async (key, value) => {
        if (workspaceUpdate) await workspaceUpdate(key, value);
        workspaceValues.set(key, value);
      },
    },
  };
  const extensionPath = require.resolve("../src/extension.js");
  const originalLoad = Module._load;
  delete require.cache[extensionPath];
  Module._load = function loadWithVscode(request, parent, isMain) {
    if (request === "vscode") return vscode;
    const loaded = originalLoad.call(this, request, parent, isMain);
    if (isolateAgentDiscovery && request === "./agentManager"
      && parent?.filename === extensionPath) {
      return {
        ...loaded,
        getCopilotPluginInstallationStates: () => copilotPluginStates
          ?? loaded.getCopilotPluginInstallationStates(),
        getAgents: (...args) => typeof discoveredAgents === "function"
          ? discoveredAgents(...args)
          : discoveredAgents ?? [],
      };
    }
    return loaded;
  };
  let extension;
  try {
    extension = require(extensionPath);
  } finally {
    Module._load = originalLoad;
  }
  await extension.activate(context, {
    modelPolicyInventoryTimeoutMs,
    scheduleModelCapabilityResearchContinuation(callback) {
      const task = { callback, cancelled: false };
      scheduledResearchContinuations.push(task);
      return task;
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  if (openSettings) {
    await commands.get("aro-mgmt.openModelSettings")();
    await new Promise((resolve) => setImmediate(resolve));
  }
  return {
    settingsPanel,
    panels,
    commands,
    treeDataProvider,
    async setTreeCheckboxState(element, state) {
      await treeCheckboxHandler({ items: [[element, state]] });
    },
    globalValues,
    workspaceValues,
    tools,
    errors,
    messages,
    warningMessages,
    timingLogs,
    openedDocuments,
    externalUris,
    shownDocuments,
    configurationUpdates,
    async flushScheduledResearchContinuations() {
      while (scheduledResearchContinuations.length > 0) {
        const task = scheduledResearchContinuations.shift();
        if (!task.cancelled) await task.callback();
        await new Promise((resolve) => setImmediate(resolve));
      }
    },
    get modelSelectionCalls() {
      return modelSelectionCalls;
    },
    rootPath: workspaceFolders[0]?.uri?.fsPath,
    async dispose() {
      delete require.cache[extensionPath];
    },
  };
}

test("missing-agent tool records, deduplicates, and requests focus in the Requests panel", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  assert.ok(tool);
  const request = (task, role) => ({
    event: "NO_RIGHT_FIT",
    requested_task: task,
    attempted_specialists: ["Aro · First Specialist"],
    searched_specialists: ["Aro · First Specialist", "Aro · Generalist"],
    required_tools: ["read", "edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: role,
    evidence: "Roster and tool checks completed.",
    dedup_key: `nmr-test-${role.toLowerCase().replaceAll(" ", "-")}`,
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  });

  const first = parseLanguageModelToolResult(await tool.invoke({
    input: request("Implement a webview request", "VS Code UI Specialist"),
  }));
  assert.equal(first.recorded, true);
  assert.equal(first.outcome, "recorded");
  assert.equal(first.duplicate, false);
  assert.equal(first.panelOpened, true);
  assert.equal(first.focusRequested, true);
  assert.match(first.message, /panel was opened and refreshed; focus was requested/i);

  const requestsPanel = harness.panels.find((panel) =>
    panel.viewType === "aro-mgmt.requests");
  assert.ok(requestsPanel);
  assert.match(
    requestsPanel.webview.html,
    new RegExp(`class="request focus" data-request-id="${first.id}" tabindex="-1"`),
  );
  assert.match(requestsPanel.webview.html, /scrollIntoView\(\{ block: "center" \}\)/);
  assert.match(requestsPanel.webview.html, /focusedRequest\.focus\(\{ preventScroll: true \}\)/);

  const second = parseLanguageModelToolResult(await tool.invoke({
    input: request("Build a deployment workflow", "Deployment Specialist"),
  }));
  assert.equal(second.duplicate, false);
  assert.match(
    requestsPanel.webview.html,
    new RegExp(`class="request focus" data-request-id="${second.id}" tabindex="-1"`),
  );
  const repeated = parseLanguageModelToolResult(await tool.invoke({
    input: request("Implement a webview request", "VS Code UI Specialist"),
  }));
  assert.equal(repeated.recorded, false);
  assert.equal(repeated.outcome, "duplicate");
  assert.equal(repeated.duplicate, true);
  assert.equal(repeated.id, first.id);
  assert.equal(repeated.focusRequested, true);
  assert.match(repeated.message, /panel was opened and refreshed; focus was requested/i);
  assert.equal(requestsPanel.revealCalls, 2);
  assert.equal(harness.panels.filter((panel) =>
    panel.viewType === "aro-mgmt.requests").length, 1);
  assert.match(
    requestsPanel.webview.html,
    new RegExp(`class="request focus" data-request-id="${first.id}" tabindex="-1"`),
  );
  assert.doesNotMatch(
    requestsPanel.webview.html,
    new RegExp(`class="request focus" data-request-id="${second.id}" tabindex="-1"`),
  );

  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.schemaVersion, 2);
  assert.equal(store.records.length, 2);
  assert.ok(harness.messages.some((message) =>
    /Duplicate missing-agent request/.test(message)));
  await harness.dispose();
});

test("Requests reject blank edits and show a user-facing validation message", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add a bounded request editing flow",
    requiredTools: ["read", "edit"],
    suggestedRole: "VS Code Requests Specialist",
    scopeExclusions: "Keep GitHub behavior unchanged.",
    acceptanceCriteria: "Blank edits are rejected and valid edits persist.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  assert.ok(panel);

  const validEdit = {
    type: "editMissingAgentRequest",
    id: record.id,
    suggestedRole: "Local Requests Specialist",
    requestedTask: "Persist a valid request edit",
    requiredTools: "read, edit",
    scopeExclusions: "Limit changes to Requests.",
    acceptanceCriteria: "All five essential fields remain populated.",
    reason: "",
    evidence: "",
  };
  for (const field of [
    "suggestedRole",
    "requestedTask",
    "requiredTools",
    "scopeExclusions",
    "acceptanceCriteria",
  ]) {
    await panel.webview.receiveMessage({ ...validEdit, [field]: "  " });
    assert.deepEqual(
      harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY).records,
      [record],
      `${field} remains unchanged after a blank edit`,
    );
  }
  assert.equal(harness.warningMessages.length, 5);
  for (const [message] of harness.warningMessages) {
    assert.equal(message, "Complete all five essential fields. Nothing was saved.");
  }
  await harness.dispose();
});

test("Requests review and save existing requests without a local request form detour", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add a local request creation flow",
    requiredTools: ["read", "edit"],
    suggestedRole: "VS Code Requests Specialist",
    scopeExclusions: "Limit changes to the local Requests form; exclude GitHub mutations.",
    acceptanceCriteria: "All five fields save, edit, and reach local agent creation.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  assert.ok(panel);
  assert.doesNotMatch(panel.webview.html, /Create a local request/);
  assert.doesNotMatch(panel.webview.html, /createLocalMissingAgentRequest/);
  assert.doesNotMatch(panel.webview.html, /id="create-local-request"/);
  for (const label of [
    "Suggested agent name",
    "Reusable agent responsibility",
    "Required tools",
    "Scope / exclusions",
    "Acceptance criteria",
  ]) {
    assert.match(panel.webview.html, new RegExp(label));
  }
  assert.match(panel.webview.html, /Why it is needed \(optional\)/);
  assert.match(panel.webview.html, /Supporting notes \(optional\)/);
  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.schemaVersion, 2);
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].status, "review");
  assert.equal(store.records[0].targetRepository, NO_RIGHT_FIT_TARGET_REPOSITORY);
  assert.deepEqual(store.records[0].requiredTools, ["read", "edit"]);
  assert.equal(
    store.records[0].scopeExclusions,
    "Limit changes to the local Requests form; exclude GitHub mutations.",
  );
  assert.equal(
    store.records[0].acceptanceCriteria,
    "All five fields save, edit, and reach local agent creation.",
  );
  assert.equal(harness.externalUris.length, 0);
  assert.match(panel.webview.html, /Local · For review/);

  await panel.webview.receiveMessage({
    type: "editMissingAgentRequest",
    id: record.id,
    suggestedRole: "Local Requests Specialist",
    requestedTask: "Add and review a local request creation flow",
    scopeExclusions: "Limit changes to Requests; keep issue routing unchanged.",
    acceptanceCriteria: "All five fields remain editable and locally persisted.",
    reason: "Review the request before choosing a GitHub action.",
    requiredTools: "read, edit, webview",
    evidence: "Edited locally before filing.",
  });
  const edited = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY)
    .records.find((entry) => entry.id === record.id);
  assert.equal(edited.status, "edited");
  assert.equal(edited.suggestedRole, "Local Requests Specialist");
  assert.equal(edited.scopeExclusions, "Limit changes to Requests; keep issue routing unchanged.");
  assert.equal(
    edited.acceptanceCriteria,
    "All five fields remain editable and locally persisted.",
  );
  assert.equal(edited.reason, "Review the request before choosing a GitHub action.");
  assert.equal(edited.evidence, "Edited locally before filing.");
  assert.equal(harness.externalUris.length, 0);

  await panel.webview.receiveMessage({
    type: "reviewMissingAgentRequest",
    id: record.id,
  });
  const reviewed = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY)
    .records.find((entry) => entry.id === record.id);
  assert.equal(reviewed.status, "reviewed");
  assert.equal(harness.externalUris.length, 0);
  await harness.dispose();
});

test("Requests detail buttons drive host handlers and visible state transitions", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Implement a functional request action",
    attemptedSpecialists: ["Aro · First Specialist"],
    searchedSpecialists: ["Aro · First Specialist"],
    requiredTools: ["read", "edit"],
    reason: "No safely fitting exposed specialist.",
    suggestedRole: "VS Code Webview Specialist",
    evidence: "Functional handler coverage.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  const aiDraft = createMissingAgentLocalIssueDraft(record);
  const model = {
    id: "draft-model",
    vendor: "copilot",
    name: "Draft model",
    async sendRequest() {
      return {
        text: (async function* text() {
          yield JSON.stringify(aiDraft);
        }()),
      };
    },
  };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [model],
    warningConfirmation: (...args) => args.includes("Generate draft")
      ? "Generate draft"
      : "Check GitHub",
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((candidate) =>
    candidate.viewType === "aro-mgmt.requests");
  assert.ok(panel);
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async (url, options) => {
    assert.equal(options.method, "GET");
    assert.match(url, /\/search\/issues/);
    return {
      ok: true,
      async json() {
        return { items: [] };
      },
    };
  };
  try {
    const generate = executeRequestsActionScript(panel.webview.html, panel, {
      "[data-request-details-summary]": {},
      "[data-generate-draft]": { generateDraft: record.id },
    });
    await generate.click("[data-request-details-summary]");
    assert.equal(
      generate.buttons.get("[data-request-details-summary]").parentElement.open,
      true,
    );
    assert.equal(generate.sent.length, 0);
    await generate.click("[data-generate-draft]");
    assert.equal(generate.sent.length, 1);
    assert.equal(generate.sent[0].type, "generateMissingAgentIssueDraft");
    assert.equal(generate.sent[0].id, record.id);
    assert.equal(generate.buttons.get("[data-generate-draft]").disabled, true);
    assert.match(panel.webview.html, /Draft preview/);
    assert.match(panel.webview.html, /Schema-validated\. Review before saving\./);

    const check = executeRequestsActionScript(panel.webview.html, panel, {
      "[data-search-duplicates]": { searchDuplicates: record.id },
    });
    await check.click("[data-search-duplicates]");
    assert.equal(check.sent.length, 1);
    assert.equal(check.sent[0].type, "searchMissingAgentDuplicates");
    assert.equal(check.sent[0].id, record.id);
    assert.equal(check.buttons.get("[data-search-duplicates]").disabled, true);
    assert.match(panel.webview.html, /No matching issue found\./);

    await panel.webview.receiveMessage({
      type: "generateMissingAgentIssueDraft",
    });
    assert.ok(harness.warningMessages.some(([message]) =>
      /request identifier is missing/i.test(message)));
  } finally {
    globalThis.fetch = originalFetch;
    await harness.dispose();
  }
});

test("missing-agent tool initializes absent state and appends to canonical current stores", async () => {
  const input = (task) => ({
    event: "NO_RIGHT_FIT",
    requested_task: task,
    attempted_specialists: ["Aro · Generalist"],
    searched_specialists: ["Aro · Generalist"],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: "Canonical Store Specialist",
    evidence: "Canonical request-store regression coverage.",
    dedup_key: "nmr-canonical-store-input",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  });
  const existing = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Existing canonical request",
    attemptedSpecialists: [],
    searchedSpecialists: [],
    requiredTools: ["read"],
    reason: "Preserve the populated v2 request.",
    suggestedRole: "Existing Specialist",
    evidence: "Existing canonical regression fixture.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
    id: "nmr-12345678-1234-4123-8123-123456789abc",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
  });
  const cases = [
    ["absent", []],
    ["null absent", [[MISSING_AGENT_REQUESTS_KEY, null]]],
    ["empty without quarantine", [[
      MISSING_AGENT_REQUESTS_KEY,
      { schemaVersion: 2, records: [] },
    ]]],
    ["empty with quarantine", [[
      MISSING_AGENT_REQUESTS_KEY,
      { schemaVersion: 2, records: [], quarantine: [] },
    ]]],
    ["populated", [[
      MISSING_AGENT_REQUESTS_KEY,
      { schemaVersion: 2, records: [existing], quarantine: [] },
    ]]],
  ];

  for (const [name, workspaceEntries] of cases) {
    const harness = await openModelSettingsHarness({
      openSettings: false,
      workspaceEntries,
    });
    const result = parseLanguageModelToolResult(await harness.tools
      .get("aroRecordMissingAgentRequest")
      .invoke({ input: input(`Record through ${name}`) }));
    assert.equal(result.recorded, true, name);
    assert.equal(result.outcome, "recorded", name);
    assert.equal(result.panelOpened, true, name);
    assert.equal(result.focusRequested, true, name);
    const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
    assert.equal(store.schemaVersion, 2, name);
    assert.equal(store.records.length, name === "populated" ? 2 : 1, name);
    assert.ok(harness.panels.find((panel) =>
      panel.viewType === "aro-mgmt.requests")?.webview.html.includes(result.id), name);
    await harness.dispose();
  }
});

test("unlinked reviewed request opens the canonical GitHub draft only after the draft action", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add an unlisted VS Code capability",
    attemptedSpecialists: ["Aro · Generalist"],
    searchedSpecialists: ["Aro · Generalist"],
    requiredTools: ["webview"],
    scopeExclusions: "Limit the agent to repository-local webview work.",
    acceptanceCriteria: "The agent provides the requested UI capability with focused tests.",
    reason: "No specialist exposes the required webview tool.",
    suggestedRole: "VS Code UI Specialist",
    evidence: "Roster and tool checks completed.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  assert.ok(record);
  const draft = createMissingAgentLocalIssueDraft(record);
  const expectedUrl = `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/new?${new URLSearchParams({
    title: draft.title,
    body: buildMissingAgentIssueDraftBody(draft, record),
  })}`;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  assert.equal(harness.externalUris.length, 0);
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  assert.ok(panel);

  await panel.webview.receiveMessage({
    type: "fileMissingAgentRequest",
    id: record.id,
  });

  assert.deepEqual(harness.externalUris, [{ value: expectedUrl }]);
  const updated = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY)
    .records.find((entry) => entry.id === record.id);
  assert.equal(updated.status, "routed");
  await harness.dispose();
});

test("draft-ready routed request keeps Create local agent beside GitHub check", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add an unlisted VS Code capability locally",
    attemptedSpecialists: ["Aro · Generalist"],
    searchedSpecialists: ["Aro · Generalist"],
    requiredTools: ["webview"],
    scopeExclusions: "Limit the agent to repository-local webview work.",
    acceptanceCriteria: "The agent provides the requested UI capability with focused tests.",
    reason: "No specialist exposes the required webview tool.",
    suggestedRole: "VS Code UI Specialist",
    evidence: "Roster and tool checks completed.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "routed",
  });
  const commandCalls = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    executeCommand: async (...args) => commandCalls.push(args),
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("The draft-ready create local agent action must not call GitHub APIs.");
  };
  try {
    await harness.commands.get("aro-mgmt.openRequests")();
    const panel = harness.panels.find((entry) =>
      entry.viewType === "aro-mgmt.requests");
    assert.ok(panel);
    assert.match(
      panel.webview.html,
      /class="action primary" data-action="check-github"[^>]*>[^]*Check GitHub[^]*data-action="create-local-agent"[^>]*>[^]*Create local agent/,
    );

    const createLocalAgent = executeRequestsActionScript(panel.webview.html, panel, {
      "[data-action]": { action: "create-local-agent", id: record.id },
    });
    await createLocalAgent.click("[data-action]");

    assert.equal(
      createLocalAgent.sent[0].type,
      "createLocalAgentFromMissingAgentRequest",
    );
    const chatCall = commandCalls.find(([command]) =>
      command === "workbench.action.chat.open");
    assert.ok(chatCall);
    assert.match(chatCall[1].query, /^\/create-agent /);
  } finally {
    globalThis.fetch = originalFetch;
    await harness.dispose();
  }
});

test("reviewed request can create a local agent without GitHub access", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add an unlisted VS Code capability locally",
    attemptedSpecialists: ["Aro · Generalist"],
    searchedSpecialists: ["Aro · Generalist"],
    requiredTools: ["webview"],
    scopeExclusions: "Limit the agent to repository-local webview work.",
    acceptanceCriteria: "The agent provides the requested UI capability with focused tests.",
    reason: "No specialist exposes the required webview tool.",
    suggestedRole: "VS Code UI Specialist",
    evidence: "Roster and tool checks completed.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  const commandCalls = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    executeCommand: async (...args) => commandCalls.push(args),
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, {
      schemaVersion: 2,
      records: [record],
    }]],
  });
  const originalFetch = globalThis.fetch;
  globalThis.fetch = async () => {
    throw new Error("The create local agent action must not call GitHub APIs.");
  };
  try {
    await harness.commands.get("aro-mgmt.openRequests")();
    const panel = harness.panels.find((entry) =>
      entry.viewType === "aro-mgmt.requests");
    assert.ok(panel);
    assert.match(
      panel.webview.html,
      /class="action primary" data-action="create-local-agent"[^>]*>[^]*Create local agent[^]*data-action="file"[^>]*>[^]*Open GitHub draft/,
    );
    assert.match(panel.webview.html, /Save changes/);

    const createLocalAgent = executeRequestsActionScript(panel.webview.html, panel, {
      "[data-action]": { action: "create-local-agent", id: record.id },
    });
    await createLocalAgent.click("[data-action]");

    assert.equal(
      createLocalAgent.sent[0].type,
      "createLocalAgentFromMissingAgentRequest",
    );
    assert.equal(harness.externalUris.length, 0);
    assert.equal(harness.openedDocuments.length, 0);
    assert.equal(harness.shownDocuments.length, 0);
    const chatCall = commandCalls.find(([command]) =>
      command === "workbench.action.chat.open");
    assert.ok(chatCall);
    assert.equal(chatCall[1].mode, "agent");
    assert.equal(chatCall[1].isPartialQuery, false);
    assert.match(chatCall[1].query, /^\/create-agent /);
    assert.match(chatCall[1].query, /Suggested agent name: VS Code UI Specialist/);
    assert.match(chatCall[1].query, /Reusable responsibility or example task: Add an unlisted VS Code capability locally/);
    assert.match(chatCall[1].query, /Required tools: webview/);
    assert.match(
      chatCall[1].query,
      /Scope \/ exclusions: Limit the agent to repository-local webview work\./,
    );
    assert.match(
      chatCall[1].query,
      /Acceptance criteria: The agent provides the requested UI capability with focused tests\./,
    );
    assert.match(chatCall[1].query, /broad, capability-based, reusable agent description/);
    assert.match(chatCall[1].query, /concrete examples and validation cases/);
    assert.match(
      chatCall[1].query,
      /Never use a generalist name for a narrowly scoped agent/,
    );
    assert.doesNotMatch(chatCall[1].query, /Reason:|Evidence:/);
    assert.match(chatCall[1].query, /Create an actual local agent artifact/);
    assert.doesNotMatch(chatCall[1].query, /Open GitHub draft|github\.com/);
    const stored = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY)
      .records.find((entry) => entry.id === record.id);
    assert.equal(stored.status, "reviewed");
  } finally {
    globalThis.fetch = originalFetch;
    await harness.dispose();
  }
});

test("missing-agent tool blocks malformed and future stores without mutation or success-shaped results", async () => {
  const input = {
    event: "NO_RIGHT_FIT",
    requested_task: "Do not overwrite an unsupported request store",
    attempted_specialists: [],
    searched_specialists: [],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: "Blocked Store Specialist",
    evidence: "Malformed and future store regression coverage.",
    dedup_key: "nmr-blocked-store",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  };
  const cases = [
    ["malformed missing schema", {
      records: [],
    }],
    ["future", {
      schemaVersion: 99,
      records: [],
    }],
  ];

  for (const [name, initialStore] of cases) {
    const harness = await openModelSettingsHarness({
      openSettings: false,
      workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, initialStore]],
    });
    const result = parseLanguageModelToolResult(await harness.tools
      .get("aroRecordMissingAgentRequest")
      .invoke({ input }));
    assert.equal(result.recorded, false, name);
    assert.equal(result.outcome, "blocked", name);
    assert.equal(result.readOnly, true, name);
    assert.equal(result.requiredSchemaVersion, 2, name);
    assert.equal(
      result.actualSchemaVersion,
      99 === initialStore.schemaVersion ? 99 : "missing",
      name,
    );
    assert.match(result.reason, /required schema version 2.*actual schema version/i, name);
    assert.match(result.action, /No data was changed, reset, or migrated/i, name);
    const repairAvailable = name === "malformed missing schema";
    assert.equal(result.repairAvailable, repairAvailable, name);
    assert.equal(result.panelOpened, repairAvailable, name);
    assert.equal(result.focusRequested, repairAvailable, name);
    assert.deepEqual(
      harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
      initialStore,
      name,
    );
    assert.equal(harness.panels.some((panel) =>
      panel.viewType === "aro-mgmt.requests"), repairAvailable, name);
    if (repairAvailable) {
      const panel = harness.panels.find((entry) =>
        entry.viewType === "aro-mgmt.requests");
      assert.match(panel.webview.html, /Requests need repair/);
      assert.match(panel.webview.html, /Repair requests/);
      assert.match(panel.webview.html, /id="cancel-repair">Cancel/);
      assert.match(result.message, /retry the request/i);
      assert.doesNotMatch(JSON.stringify(panel.webview.html), /synthetic-private-value/);
    }
    await harness.dispose();
  }
});

test("missing-agent repair requires confirmation and preserves the raw store under quarantine", async () => {
  const rawStore = { records: [], syntheticMarker: "synthetic-private-value" };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, rawStore]],
    warningConfirmation: "Cancel",
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  assert.ok(panel);
  await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    rawStore,
  );
  assert.equal(
    harness.workspaceValues.has(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    false,
  );
  assert.equal(harness.warningMessages.length, 1);

  const confirmed = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, rawStore]],
    warningConfirmation: "Repair",
  });
  await confirmed.commands.get("aro-mgmt.openRequests")();
  const confirmedPanel = confirmed.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  await confirmedPanel.webview.receiveMessage({
    type: "repairMissingAgentRequests",
  });
  assert.deepEqual(
    confirmed.workspaceValues.get(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    rawStore,
  );
  assert.deepEqual(
    confirmed.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    { schemaVersion: 2, records: [] },
  );
  assert.match(confirmedPanel.webview.html, /Repaired\. Retry the request\./);
  assert.ok(confirmed.panels.some((entry) =>
    entry.viewType === "aro-mgmt.requests"));
  assert.equal(
    confirmed.warningMessages.some((args) =>
      args.includes("Repair") && args.includes("Cancel")),
    true,
  );
  await confirmed.dispose();
  await harness.dispose();
});

test("missing-agent repair aborts when the latest state changed", async () => {
  const original = { records: [], syntheticMarker: "original" };
  const changed = { schemaVersion: 2, records: [], syntheticMarker: "changed" };
  let harness;
  harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, original]],
    warningConfirmation: () => {
      harness.workspaceValues.set(MISSING_AGENT_REQUESTS_KEY, changed);
      return "Repair";
    },
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    changed,
  );
  assert.equal(
    harness.workspaceValues.has(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    false,
  );
  assert.match(panel.webview.html, /No agent requests saved locally\./);
  assert.equal(
    harness.warningMessages.some((args) =>
      String(args[0]).includes("changed while repair was pending")),
    true,
  );
  await harness.dispose();
});

test("missing-agent repair reuses an identical canonical backup without overwriting it", async () => {
  const rawStore = { records: [], syntheticMarker: "identical-backup" };
  const backupWrites = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [
      [MISSING_AGENT_REQUESTS_KEY, rawStore],
      [MISSING_AGENT_REQUESTS_QUARANTINE_KEY, rawStore],
    ],
    warningConfirmation: "Repair",
    workspaceUpdate: async (key) => {
      if (key === MISSING_AGENT_REQUESTS_QUARANTINE_KEY) backupWrites.push(key);
    },
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });

  assert.deepEqual(backupWrites, []);
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    rawStore,
  );
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    { schemaVersion: 2, records: [] },
  );
  await harness.dispose();
});

test("missing-agent repair preserves a different canonical backup at an additional key", async () => {
  const rawStore = { records: [], syntheticMarker: "new-malformed-store" };
  const preservedBackup = { records: [], syntheticMarker: "older-backup" };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [
      [MISSING_AGENT_REQUESTS_KEY, rawStore],
      [MISSING_AGENT_REQUESTS_QUARANTINE_KEY, preservedBackup],
    ],
    warningConfirmation: "Repair",
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });

  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    preservedBackup,
  );
  const additionalEntries = [...harness.workspaceValues.entries()]
    .filter(([key]) => key.startsWith(
      `${MISSING_AGENT_REQUESTS_QUARANTINE_KEY}.`,
    ));
  assert.equal(additionalEntries.length, 1);
  assert.deepEqual(additionalEntries[0][1], rawStore);
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    { schemaVersion: 2, records: [] },
  );
  await harness.dispose();
});

test("missing-agent repair skips occupied additional backup keys", async () => {
  const originalNow = Date.now;
  const originalRandomUuid = crypto.randomUUID;
  const timestamp = 1700000000000;
  Date.now = () => timestamp;
  crypto.randomUUID = () => "fixed-random";
  const occupiedKey =
    `${MISSING_AGENT_REQUESTS_QUARANTINE_KEY}.${timestamp}.0.fixed-random`;
  const rawStore = { records: [], syntheticMarker: "collision-test" };
  try {
    const harness = await openModelSettingsHarness({
      openSettings: false,
      workspaceEntries: [
        [MISSING_AGENT_REQUESTS_KEY, rawStore],
        [MISSING_AGENT_REQUESTS_QUARANTINE_KEY, { existing: true }],
        [occupiedKey, { occupied: true }],
      ],
      warningConfirmation: "Repair",
    });
    await harness.commands.get("aro-mgmt.openRequests")();
    const panel = harness.panels.find((entry) =>
      entry.viewType === "aro-mgmt.requests");
    await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });

    assert.deepEqual(harness.workspaceValues.get(occupiedKey), { occupied: true });
    const expectedKey =
      `${MISSING_AGENT_REQUESTS_QUARANTINE_KEY}.${timestamp}.1.fixed-random`;
    assert.deepEqual(harness.workspaceValues.get(expectedKey), rawStore);
  } finally {
    Date.now = originalNow;
    crypto.randomUUID = originalRandomUuid;
  }
});

test("missing-agent repair does not reset live state when backup or reset writes fail", async (t) => {
  const rawStore = { records: [], syntheticMarker: "write-failure" };
  for (const failingKey of [
    MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
    MISSING_AGENT_REQUESTS_KEY,
  ]) {
    await t.test(failingKey, async () => {
      const harness = await openModelSettingsHarness({
        openSettings: false,
        workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, rawStore]],
        warningConfirmation: "Repair",
        workspaceUpdate: async (key) => {
          if (key === failingKey) throw new Error(`synthetic ${key} failure`);
        },
      });
      await harness.commands.get("aro-mgmt.openRequests")();
      const panel = harness.panels.find((entry) =>
        entry.viewType === "aro-mgmt.requests");
      await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });

      assert.deepEqual(
        harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
        rawStore,
      );
      assert.equal(
        harness.workspaceValues.has(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
        failingKey !== MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
      );
      await harness.dispose();
    });
  }
});

test("missing-agent repair aborts reset when state changes after backup write", async () => {
  const rawStore = { records: [], syntheticMarker: "before-backup" };
  const changed = { records: [], syntheticMarker: "after-backup" };
  let harness;
  harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceEntries: [[MISSING_AGENT_REQUESTS_KEY, rawStore]],
    warningConfirmation: "Repair",
    workspaceUpdate: async (key) => {
      if (key === MISSING_AGENT_REQUESTS_QUARANTINE_KEY) {
        harness.workspaceValues.set(MISSING_AGENT_REQUESTS_KEY, changed);
      }
    },
  });
  await harness.commands.get("aro-mgmt.openRequests")();
  const panel = harness.panels.find((entry) =>
    entry.viewType === "aro-mgmt.requests");
  await panel.webview.receiveMessage({ type: "repairMissingAgentRequests" });

  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY),
    changed,
  );
  assert.deepEqual(
    harness.workspaceValues.get(MISSING_AGENT_REQUESTS_QUARANTINE_KEY),
    rawStore,
  );
  assert.match(panel.webview.html, /Requests need repair/);
  await harness.dispose();
});

test("concurrent same-key missing-agent requests record once and report one duplicate", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceUpdate: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
  });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  const input = {
    event: "NO_RIGHT_FIT",
    requested_task: "Implement the same missing capability",
    attempted_specialists: ["Aro · Generalist"],
    searched_specialists: ["Aro · Generalist"],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: "Concurrent Capability Specialist",
    evidence: "Concurrent same-key regression coverage.",
    dedup_key: "nmr-concurrent-same-key",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  };

  const results = await Promise.all([
    tool.invoke({ input }),
    tool.invoke({ input }),
  ].map(async (invocation) =>
    parseLanguageModelToolResult(await invocation)));

  assert.equal(results.filter((result) => result.outcome === "recorded").length, 1);
  assert.equal(results.filter((result) => result.outcome === "duplicate").length, 1);
  assert.equal(new Set(results.map((result) => result.id)).size, 1);
  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].dedupKey, results[0].dedupKey);
  await harness.dispose();
});

test("concurrent different-key missing-agent requests preserve both records", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceUpdate: async () => {
      await new Promise((resolve) => setTimeout(resolve, 10));
    },
  });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  const input = (key, task) => ({
    event: "NO_RIGHT_FIT",
    requested_task: task,
    attempted_specialists: ["Aro · Generalist"],
    searched_specialists: ["Aro · Generalist"],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: `Concurrent ${key} Specialist`,
    evidence: "Concurrent different-key regression coverage.",
    dedup_key: `nmr-concurrent-${key}`,
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  });

  const results = await Promise.all([
    tool.invoke({ input: input("first", "Implement the first missing capability") }),
    tool.invoke({ input: input("second", "Implement the second missing capability") }),
  ].map(async (invocation) =>
    parseLanguageModelToolResult(await invocation)));

  assert.ok(results.every((result) => result.outcome === "recorded"));
  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.records.length, 2);
  assert.equal(new Set(results.map((result) => result.dedupKey)).size, 2);
  assert.deepEqual(
    new Set(store.records.map((record) => record.dedupKey)),
    new Set(results.map((result) => result.dedupKey)),
  );
  await harness.dispose();
});

test("missing-agent request transaction queue recovers after a rejected write", async () => {
  let updateAttempts = 0;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceUpdate: async (key) => {
      if (key !== MISSING_AGENT_REQUESTS_KEY) return;
      updateAttempts += 1;
      if (updateAttempts === 1) throw new Error("simulated request-store failure");
    },
  });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  const input = {
    event: "NO_RIGHT_FIT",
    requested_task: "Implement queue recovery coverage",
    attempted_specialists: ["Aro · Generalist"],
    searched_specialists: ["Aro · Generalist"],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: "Queue Recovery Specialist",
    evidence: "Rejected transaction regression coverage.",
    dedup_key: "nmr-queue-recovery",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  };

  await assert.rejects(tool.invoke({ input }), /simulated request-store failure/);
  const recovered = parseLanguageModelToolResult(await tool.invoke({ input }));

  assert.equal(recovered.outcome, "recorded");
  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].dedupKey, recovered.dedupKey);
  await harness.dispose();
});

test("concurrent tool recording and Requests edit preserve latest request state", async () => {
  let requestUpdateCount = 0;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceUpdate: async (key) => {
      if (key !== MISSING_AGENT_REQUESTS_KEY) return;
      requestUpdateCount += 1;
      if (requestUpdateCount === 2) {
        await new Promise((resolve) => setTimeout(resolve, 20));
      }
      if (requestUpdateCount === 3) {
        await new Promise((resolve) => setTimeout(resolve, 40));
      }
    },
  });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  const input = (key, task) => ({
    event: "NO_RIGHT_FIT",
    requested_task: task,
    attempted_specialists: ["Aro · Generalist"],
    searched_specialists: ["Aro · Generalist"],
    required_tools: ["edit"],
    reason: "No safely fitting exposed specialist.",
    suggested_role: `Concurrent UI ${key} Specialist`,
    evidence: "Concurrent tool and webview regression coverage.",
    dedup_key: `nmr-concurrent-ui-${key}`,
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [],
      raw_sensitive_values_included: false,
    },
  });
  const initial = parseLanguageModelToolResult(await tool.invoke({
    input: input("initial", "Edit this intended request"),
  }));
  const panel = harness.panels.find((entry) => entry.viewType === "aro-mgmt.requests");
  assert.ok(panel);

  const recording = tool.invoke({
    input: input("new", "Preserve this concurrently recorded request"),
  });
  await new Promise((resolve) => setTimeout(resolve, 1));
  const editing = panel.webview.receiveMessage({
    type: "editMissingAgentRequest",
    id: initial.id,
    requestedTask: "Edited request on latest state",
    reason: "No safely fitting exposed specialist.",
    suggestedRole: "Concurrent UI initial Specialist",
    evidence: "Concurrent tool and webview regression coverage.",
    requiredTools: "edit, search",
    scopeExclusions: "Keep the regression test local.",
    acceptanceCriteria: "Concurrent updates preserve the latest saved request.",
  });
  const [recordingResult] = await Promise.all([recording, editing]);
  const recorded = parseLanguageModelToolResult(recordingResult);

  const store = harness.workspaceValues.get(MISSING_AGENT_REQUESTS_KEY);
  assert.equal(store.records.length, 2);
  assert.equal(
    store.records.find((record) => record.id === initial.id).requestedTask,
    "Edited request on latest state",
  );
  assert.ok(store.records.some(
    (record) => record.id === recorded.id,
  ));
  await harness.dispose();
});

test("missing-agent tool surfaces an actionable rejection for invalid canonical input", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  const tool = harness.tools.get("aroRecordMissingAgentRequest");
  await assert.rejects(
    tool.invoke({
      input: {
        event: "MISSING_SPECIALIST",
        requested_task: "Implement a webview request",
        attempted_specialists: [],
        searched_specialists: [],
        required_tools: [],
        reason: "No route",
        suggested_role: "UI Specialist",
        evidence: "Checked",
        dedup_key: "nmr-test-ui",
        target_repository: "someone-else/repository",
        privacy: {
          redactions: [],
          raw_sensitive_values_included: false,
        },
      },
    }),
    /canonical snake_case schema.*event=NO_RIGHT_FIT.*remove unsupported\/legacy fields/i,
  );
  assert.equal(harness.workspaceValues.has(MISSING_AGENT_REQUESTS_KEY), false);
  assert.equal(harness.panels.some((panel) =>
    panel.viewType === "aro-mgmt.requests"), false);
  await harness.dispose();
});

test("Model Settings timing distinguishes visible initial and populated renders in development", async () => {
  const privateModel = {
    id: "private-model-id",
    vendor: "private-vendor",
    name: "private model name",
  };
  let resolveModels;
  const pendingModels = new Promise((resolve) => {
    resolveModels = resolve;
  });
  const harness = await openModelSettingsHarness({
    developmentMode: true,
    isolateAgentDiscovery: true,
    modelSelectionPromise: pendingModels,
  });

  try {
    const panel = harness.settingsPanel;
    assert.ok(panel.webview.html.includes('const readinessStage = "initial";'));
    assert.match(panel.webview.html, /Loading detected Copilot chat models/);
    assert.match(panel.webview.html, /<p class="inventory-state" role="status">Loading detected Copilot chat models/);
    assert.match(panel.webview.html, /id="refresh-routing-models" disabled/);
    assert.match(panel.webview.html, /id="save" disabled/);
    assert.match(panel.webview.html, /requestAnimationFrame\(\(\) => requestAnimationFrame/);
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("initial Model Policy HTML generation/assignment completed in")));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("workspace policy file load/migration completed in")));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("synchronous getAgents() completed in")));
    assert.ok(!harness.timingLogs.some((line) =>
      line.includes("vscode.lm.selectChatModels() completed in")));

    await panel.webview.receiveMessage({ type: "renderReady", stage: "initial" });
    resolveModels([privateModel]);
    await new Promise((resolve) => setImmediate(resolve));

    assert.ok(panel.webview.html.includes('const readinessStage = "models-populated";'));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("vscode.lm.selectChatModels() completed in")));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("selectChatModels result count=1")));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("models-populated Model Policy HTML generation/assignment completed in")));
    await panel.webview.receiveMessage({ type: "renderReady", stage: "models-populated" });
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("first visible content handshake (two animation frames; initial render)")));
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("models-populated visible handshake (two animation frames)")));

    const settingsPanelCount = harness.panels.length;
    panel.visible = false;
    await harness.commands.get("aro-mgmt.openModelSettings")();
    assert.equal(harness.panels.length, settingsPanelCount);
    assert.ok(harness.timingLogs.some((line) =>
      line.includes("existing panel reveal and selection completed in")));

    const logs = harness.timingLogs.join("\n");
    assert.ok(!logs.includes(privateModel.id));
    assert.ok(!logs.includes(privateModel.vendor));
    assert.ok(!logs.includes(privateModel.name));
  } finally {
    await harness.dispose();
  }

  const productionHarness = await openModelSettingsHarness({
    isolateAgentDiscovery: true,
    models: [privateModel],
  });
  try {
    assert.deepEqual(productionHarness.timingLogs, []);
    assert.ok(!productionHarness.settingsPanel.webview.html.includes("readinessStage"));
  } finally {
    await productionHarness.dispose();
  }
});

test("normal mode uses the real vscode.lm.selectChatModels inventory", async () => {
  const privateModel = {
    id: "private-model-id",
    vendor: "private-vendor",
    name: "private model name",
  };
  const harness = await openModelSettingsHarness({
    developmentMode: false,
    models: [privateModel],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const html = harness.settingsPanel.webview.html;
    assert.ok(html.includes(privateModel.name));
  } finally {
    await harness.dispose();
  }
});

test("Model Settings ignores a stale overlapping inventory failure", async () => {
  let rejectInitial;
  const initialInventory = new Promise((_resolve, reject) => {
    rejectInitial = reject;
  });
  let resolveRefresh;
  const refreshedInventory = new Promise((resolve) => {
    resolveRefresh = resolve;
  });
  let selectionCount = 0;
  const freshModel = { id: "fresh-model", vendor: "copilot", name: "Fresh model" };
  const harness = await openModelSettingsHarness({
    isolateAgentDiscovery: true,
    modelSelectionFactory: () => {
      selectionCount += 1;
      return selectionCount === 1 ? initialInventory : refreshedInventory;
    },
  });

  try {
    const panel = harness.settingsPanel;
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.equal(selectionCount, 1);
    const refresh = panel.webview.receiveMessage({ type: "refreshModels" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(selectionCount, 2);
    resolveRefresh([freshModel]);
    await refresh;
    assert.match(panel.webview.html, /data-model-id="fresh-model"/);

    rejectInitial(new Error("stale inventory failure"));
    await new Promise((resolve) => setImmediate(resolve));
    await panel.webview.receiveMessage({ type: "select", targetType: "global" });

    assert.doesNotMatch(panel.webview.html, /stale inventory failure/);
    assert.match(panel.webview.html, /data-model-id="fresh-model"/);
    assert.doesNotMatch(panel.webview.html, /Could not load detected models/);
  } finally {
    await harness.dispose();
  }
});

test("activation registers tree and commands without awaiting setContext", async () => {
  const setContextCalls = [];
  const harness = await openModelSettingsHarness({
    developmentMode: true,
    isolateAgentDiscovery: true,
    openSettings: false,
    globalEntries: [[DISABLED_AGENTS_KEY, ["worker-two"]]],
    discoveredAgents: [
      { id: "worker-one", name: "Worker One", domain: "Engineering", enabled: true },
      { id: "worker-two", name: "Worker Two", domain: "Engineering", enabled: false },
    ],
    executeCommand: (command, key, value) => {
      if (command === "setContext") {
        setContextCalls.push({ key, value });
        // Never settles: activation must not depend on setContext completion.
        return new Promise(() => { });
      }
      return Promise.resolve();
    },
  });

  try {
    // Tree provider and commands are registered even though no setContext
    // call ever completed.
    assert.ok(harness.treeDataProvider);
    assert.ok(harness.commands.has("aro-mgmt.openModelSettings"));
    assert.ok(!harness.commands.has("aro-mgmt.openEligibleModels"));
    assert.ok(harness.commands.has("aro-mgmt.openRoutingHealth"));
    assert.ok(harness.commands.has("aro-mgmt.runHealthCheck"));
    const rootNodes = await harness.treeDataProvider.getChildren();
    assert.ok(rootNodes.length > 0);

    // The context keys were still issued for every manageable agent.
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(setContextCalls, [
      { key: getDisabledContextKey("worker-one"), value: false },
      { key: getDisabledContextKey("worker-two"), value: true },
    ]);

    // Registration and activation complete before the deferred phases start,
    // and the pending setContext phase never reports completion.
    const indexOf = (needle) =>
      harness.timingLogs.findIndex((line) => line.includes(needle));
    const registrationCompleted = indexOf("Tree provider and command registration completed");
    const activationComplete = indexOf("Activation complete");
    const setContextStarted = indexOf("setContext calls started");
    assert.ok(registrationCompleted !== -1);
    assert.ok(activationComplete !== -1);
    assert.ok(setContextStarted !== -1);
    assert.ok(registrationCompleted < setContextStarted);
    assert.ok(activationComplete < setContextStarted);
    assert.equal(indexOf("setContext calls completed"), -1);
  } finally {
    await harness.dispose();
  }
});

test("Aro catalog visibility is opt-in, persistent, immediate, and does not affect other agents", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    discoveredAgents: [
      { id: "Aro", name: "Aro", domain: "Orchestrator", enabled: true },
      { id: "Worker", name: "Worker", domain: "Engineering", enabled: true },
      {
        id: "ExternalWorker",
        name: "External Worker",
        domain: "Healthcare",
        enabled: true,
        manageable: false,
        provenance: "Workspace agent",
      },
      {
        id: "ExternalUser",
        name: "External User",
        domain: "Operations",
        enabled: true,
        manageable: false,
        provenance: "User agent",
      },
    ],
  });
  const getCatalog = async () => (await harness.treeDataProvider.getChildren())[0];
  const getInventory = (agentsNode) =>
    agentsNode.children.find((child) => child.label === "Inventory");

  try {
    let catalog = await getCatalog();
    assert.equal(catalog.label, "Agents");
    const classificationSettings = catalog.children.find(
      (item) => item.label === "Classification",
    );
    assert.ok(classificationSettings, "settings must be a direct child of Agents");
    assert.equal(classificationSettings.label, "Classification");
    assert.equal(classificationSettings.command.command, "aro-mgmt.openAgentCatalog");
    const inventory = getInventory(catalog);
    assert.equal(inventory.command.command, "aro-mgmt.openAgentInventory");
    assert.equal(inventory.collapsibleState, 0, "Inventory must be a direct action");
    assert.equal(inventory.children, undefined, "Inventory must not expose tree children");
    assert.equal(harness.globalValues.has(AGENT_CATALOG_SHOW_ARO_KEY), false);

    await harness.commands.get(inventory.command.command)();
    const inventoryPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentInventory",
    );
    assert.match(inventoryPanel.webview.html, /<h1>Inventory<\/h1>/);
    assert.match(inventoryPanel.webview.html, /External Worker/);
    assert.match(inventoryPanel.webview.html, /Engineering/);
    await harness.commands.get(classificationSettings.command.command)();
    const settingsPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentCatalog",
    );
    assert.match(settingsPanel.webview.html, /<h1>Classification<\/h1>/);
    assert.ok(settingsPanel.webview.html.includes("Show Aro in Agent Catalog"));
    assert.match(settingsPanel.webview.html, /id="show-aro" type="checkbox" >/);

    await settingsPanel.webview.receiveMessage({
      type: "toggleAroVisibility",
      show: true,
    });
    assert.equal(harness.globalValues.get(AGENT_CATALOG_SHOW_ARO_KEY), true);
    catalog = await getCatalog();
    await inventoryPanel.webview.receiveMessage({ type: "refresh" });
    assert.match(inventoryPanel.webview.html, /data-id="Aro"[^>]*checked disabled/);
    assert.match(inventoryPanel.webview.html, /data-id="Worker"[^>]*checked/);
    assert.match(inventoryPanel.webview.html, /data-id="ExternalWorker"[^>]*checked disabled/);
    assert.match(inventoryPanel.webview.html, /data-inventory-group data-search="[^"]*workspace/);
    assert.match(inventoryPanel.webview.html, /data-inventory-group data-search="[^"]*user/);

    await settingsPanel.webview.receiveMessage({
      type: "toggleAroVisibility",
      show: false,
    });
    assert.equal(harness.globalValues.get(AGENT_CATALOG_SHOW_ARO_KEY), false);
    await inventoryPanel.webview.receiveMessage({ type: "refresh" });
    assert.doesNotMatch(inventoryPanel.webview.html, /data-id="Aro"/);
    assert.match(inventoryPanel.webview.html, /data-id="Worker"/);
    assert.match(inventoryPanel.webview.html, /data-id="ExternalUser"/);
    assert.match(settingsPanel.webview.html, /id="show-aro" type="checkbox" >/);
    await inventoryPanel.webview.receiveMessage({
      type: "setAgentEnabled",
      id: "Worker",
      enabled: false,
    });
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENTS_KEY), ["Worker"]);
  } finally {
    await harness.dispose();
  }
});

test("agent inventory groups are accessible collapsibles and sort agents within each group", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    discoveredAgents: [
      { id: "Zulu", name: "Zulu", domain: "Testing", provider: "Second Provider", enabled: true },
      { id: "Alpha", name: "Alpha", domain: "Code", provider: "Second Provider", enabled: true },
      { id: "Mike", name: "Mike", domain: "Operations", provider: "First Provider", enabled: true },
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.openAgentInventory")();
    const inventoryPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentInventory",
    );
    const html = inventoryPanel.webview.html;

    assert.match(html, /data-agent-group-fold aria-expanded="true" aria-controls="inventory-agent-row-[^"]+" aria-label="Collapse [^"]+"/);
    assert.match(html, /data-inventory-group data-search="[^"]+" data-group-key="[^"]+" data-group-label="[^"]+"/);
    assert.match(html, /data-sort-column="agent" aria-sort="none"[\s\S]*data-sort="agent"/);
    assert.match(html, /data-sort-column="domain" aria-sort="none"[\s\S]*data-sort="domain"/);
    assert.match(html, /data-sort-column="source" aria-sort="none"[\s\S]*data-sort="source"/);
    assert.match(html, /class="sort-indicator" aria-hidden="true">↕<\/span>/);
    assert.match(html, /rows\.forEach\(\(row\) => group\.append\(row\)\)/);
    assert.match(html, /groups\.forEach\(\(group\) => \{[\s\S]*group\.querySelectorAll\("\[data-agent-row\]"\)[\s\S]*rows\.sort/);
    assert.match(html, /row\.hidden = !matches \|\| collapsed/);
    assert.match(html, /group\.hidden = groupMatches === 0/);
    assert.match(html, /if \(collapsedGroups\.has\(group\.dataset\.groupKey\)\)/);
    assert.match(html, /aria-expanded", String\(!collapsed\)/);
    assert.match(html, /header\.setAttribute\("aria-sort", active \? sortState\.direction : "none"\)/);
    assert.match(html, /sortState\.column === column[\s\S]*"descending"/);
    assert.match(html, /data-original-index="\d+"/);
  } finally {
    await harness.dispose();
  }
});

test("provider group enablement is independent and preserves individual agent preferences", async () => {
  const contextCalls = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    globalEntries: [
      [DISABLED_AGENTS_KEY, ["Worker Two"]],
      [AGENT_CATALOG_SHOW_ARO_KEY, true],
    ],
    discoveredAgents: [
      { id: "Aro", name: "Aro", provider: "Example Provider", enabled: true },
      { id: "Worker One", name: "Worker One", provider: "Example Provider", enabled: true },
      { id: "Worker Two", name: "Worker Two", provider: "Example Provider", enabled: false },
    ],
    executeCommand: (command, key, value) => {
      if (command === "setContext") contextCalls.push({ key, value });
      return Promise.resolve();
    },
  });
  try {
    await harness.commands.get("aro-mgmt.openAgentInventory")();
    const inventoryPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentInventory",
    );
    assert.match(inventoryPanel.webview.html, /data-agent-group-toggle data-provider="Example Provider" checked/);
    assert.match(inventoryPanel.webview.html, /data-agent-row[\s\S]*data-id="Worker One" checked/);
    assert.match(inventoryPanel.webview.html, /data-agent-row[\s\S]*data-id="Worker Two"  >Disabled/);

    await inventoryPanel.webview.receiveMessage({
      type: "setAgentGroupEnabled",
      provider: "Example Provider",
      enabled: false,
    });
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENTS_KEY), ["Worker Two"]);
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENT_GROUPS_KEY), ["Example Provider"]);
    assert.match(inventoryPanel.webview.html, /data-agent-group-toggle data-provider="Example Provider" >/);
    assert.match(inventoryPanel.webview.html, /data-id="Aro"[^>]*checked disabled/);
    assert.ok(contextCalls.some((call) =>
      call.key === getDisabledContextKey("Worker One") && call.value === true));
    assert.ok(contextCalls.some((call) =>
      call.key === getDisabledContextKey("Worker Two") && call.value === true));
    assert.ok(contextCalls
      .filter((call) => call.key === getDisabledContextKey("Aro"))
      .every((call) => call.value === false), "Aro's context stays enabled");

    await inventoryPanel.webview.receiveMessage({
      type: "setAgentEnabled",
      id: "Worker One",
      enabled: true,
    });
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENTS_KEY), ["Worker Two"]);
    assert.match(inventoryPanel.webview.html, /data-id="Worker One"[^>]*disabled/);

    await inventoryPanel.webview.receiveMessage({
      type: "setAgentGroupEnabled",
      provider: "Example Provider",
      enabled: true,
    });
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENTS_KEY), ["Worker Two"]);
    assert.deepEqual(harness.globalValues.get(DISABLED_AGENT_GROUPS_KEY), []);
    assert.match(inventoryPanel.webview.html, /data-agent-group-toggle data-provider="Example Provider" checked/);
    assert.match(inventoryPanel.webview.html, /data-id="Worker One" checked/);
    assert.match(inventoryPanel.webview.html, /data-id="Worker Two"  >Disabled/, "the individual disabled preference is restored");
  } finally {
    await harness.dispose();
  }
});

test("agent discovery failure differs from successful empty discovery and retry reruns discovery", async () => {
  let shouldFail = true;
  let discoveryCalls = 0;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    discoveredAgents: () => {
      discoveryCalls += 1;
      if (shouldFail) throw new Error("temporary discovery failure");
      return [];
    },
  });

  try {
    const unavailable = await harness.treeDataProvider.getChildren();
    assert.equal(unavailable[0].label, "Agents unavailable");
    assert.match(unavailable[0].description, /temporary discovery failure/);
    assert.equal(unavailable[0].command.command, "aro-mgmt.retryAgentDiscovery");

    const callsBeforeRetry = discoveryCalls;
    await harness.commands.get(unavailable[0].command.command)();
    shouldFail = false;
    const successfulEmpty = await harness.treeDataProvider.getChildren();
    assert.equal(discoveryCalls, callsBeforeRetry + 1, "retry should invoke discovery again");
    assert.equal(successfulEmpty[0].label, "Agents");
    const inventory = successfulEmpty[0].children
      .find((child) => child.label === "Inventory");
    assert.equal(inventory.children, undefined);
    await harness.commands.get(inventory.command.command)();
    const inventoryPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentInventory",
    );
    assert.match(inventoryPanel.webview.html, /No agents discovered\./);
    assert.ok(!successfulEmpty.some((item) => item.label === "Agents unavailable"));
  } finally {
    await harness.dispose();
  }
});

test("Aro plugin installs target the Aro marketplace without extra prompts", async () => {
  const executedCommands = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    executeCommand: async (...args) => {
      executedCommands.push(args);
    },
  });

  try {
    await new Promise((resolve) => setTimeout(resolve, 10));
    const messagesBefore = harness.messages.length;
    await harness.commands.get("aro-mgmt.installAroAgents")();
    await harness.commands.get("aro-mgmt.installAroSkills")();
    assert.deepEqual(
      harness.externalUris.map((uri) => uri.value),
      [
        "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agents&harness=copilot",
        "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-skills&harness=copilot",
      ],
    );
    assert.equal(messagesBefore, harness.messages.length);
    await harness.commands.get("aro-mgmt.openMarketplace")();
    assert.deepEqual(executedCommands, [
      [
        "aiCustomization.openMarketplace",
        {
          section: "plugins",
          searchQuery: "",
          sourceId: "pluginMarketplaces.github:utopikprompt/aro-marketplace",
        },
      ],
    ]);
    assert.deepEqual(harness.configurationUpdates, [{
      key: "plugins.marketplaces",
      value: ["UtopikPrompt/aro-marketplace"],
      target: 1,
    }]);
  } finally {
    await harness.dispose();
  }
});

test("Add Marketplace is idempotent and never opens Browse", async () => {
  const executedCommands = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    marketplaceEntries: ["UtopikPrompt/aro-marketplace"],
    executeCommand: async (...args) => {
      executedCommands.push(args);
    },
  });

  try {
    assert.ok(harness.commands.has("aro-mgmt.addMarketplace"));
    await harness.commands.get("aro-mgmt.addMarketplace")();
    await harness.commands.get("aro-mgmt.addMarketplace")();

    assert.deepEqual(harness.configurationUpdates, []);
    assert.deepEqual(executedCommands, []);
    assert.deepEqual(harness.messages.slice(-2), [
      "Aro marketplace is already registered.",
      "Aro marketplace is already registered.",
    ]);
  } finally {
    await harness.dispose();
  }
});

test("activation registers and preserves entries; Browse Marketplace opens without duplicate updates", async () => {
  const operations = [];
  const existing = [
    "other/marketplace",
    { source: "github", repo: "another/marketplace" },
  ];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    marketplaceEntries: existing,
    marketplaceUpdate: async () => {
      operations.push("registered");
    },
    executeCommand: async (command, args) => {
      operations.push(["opened", command, args]);
    },
  });

  try {
    assert.deepEqual(operations, ["registered"]);
    await harness.commands.get("aro-mgmt.openMarketplace")();
    assert.deepEqual(operations, [
      "registered",
      [
        "opened",
        "aiCustomization.openMarketplace",
        {
          section: "plugins",
          searchQuery: "",
          sourceId: "pluginMarketplaces.github:utopikprompt/aro-marketplace",
        },
      ],
    ]);
    assert.deepEqual(harness.configurationUpdates, [{
      key: "plugins.marketplaces",
      value: [...existing, "UtopikPrompt/aro-marketplace"],
      target: 1,
    }]);
  } finally {
    await harness.dispose();
  }
});

test("activation registers the Aro marketplace and activation continues after errors", async () => {
  const errorsBeforeActivationComplete = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    marketplaceEntries: [
      "other/marketplace",
      "other/marketplace",
    ],
    marketplaceUpdate: async () => {
      throw new Error("settings are locked");
    },
  });

  try {
    errorsBeforeActivationComplete.push(...harness.errors);
    assert.deepEqual(errorsBeforeActivationComplete, [
      "Could not register the Aro marketplace: settings are locked",
    ]);
    assert.ok(harness.commands.has("aro-mgmt.openMarketplace"));
    assert.match(
      harness.timingLogs.join("\n"),
      /Could not register the Aro marketplace: settings are locked/,
    );
  } finally {
    await harness.dispose();
  }
});

test("Browse Marketplace does not update an already registered object entry", async () => {
  const executedCommands = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    marketplaceEntries: [
      { source: "github", repo: "utopikprompt/aro-marketplace" },
      "other/marketplace",
    ],
    executeCommand: async (...args) => executedCommands.push(args),
  });

  try {
    await harness.commands.get("aro-mgmt.openMarketplace")();
    assert.deepEqual(harness.configurationUpdates, []);
    assert.deepEqual(executedCommands, [[
      "aiCustomization.openMarketplace",
      {
        section: "plugins",
        searchQuery: "",
        sourceId: "pluginMarketplaces.github:utopikprompt/aro-marketplace",
      },
    ]]);
  } finally {
    await harness.dispose();
  }
});

test("Browse Marketplace reports registration errors without opening", async () => {
  const executedCommands = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    marketplaceUpdate: async () => {
      throw new Error("settings are locked");
    },
    executeCommand: async (...args) => executedCommands.push(args),
  });

  try {
    await harness.commands.get("aro-mgmt.openMarketplace")();
    assert.deepEqual(executedCommands, []);
    assert.deepEqual(harness.errors, [
      "Could not register the Aro marketplace: settings are locked",
      "Could not register the Aro marketplace: settings are locked",
    ]);
  } finally {
    await harness.dispose();
  }
});

test("tree context-menu contributions target only existing tree item types", () => {
  const manifest = JSON.parse(fs.readFileSync(
    new URL("../package.json", import.meta.url),
    "utf8",
  ));
  const menu = manifest.contributes.menus["view/item/context"];
  const itemTypes = menu.map((entry) => entry.when.match(/viewItem == ([\w-]+)/)?.[1]);
  assert.deepEqual(itemTypes, ["agent"]);
  assert.ok(menu.every((entry) => entry.command === "aro-mgmt.showAgentContent"));
});

test("agent-row Open Source context action opens the selected agent file", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
  });

  try {
    const manifest = JSON.parse(fs.readFileSync(
      new URL("../package.json", import.meta.url),
      "utf8",
    ));
    assert.ok(manifest.contributes.menus["view/item/context"].some(
      (entry) => entry.command === "aro-mgmt.showAgentContent"
        && entry.when.includes("viewItem == agent"),
    ));

    const agent = { filePath: "C:\\agents\\Example.agent.md" };
    await harness.commands.get("aro-mgmt.showAgentContent")({ agent });
    assert.deepEqual(harness.openedDocuments, [
      { uri: { fsPath: agent.filePath } },
    ]);
    assert.deepEqual(harness.shownDocuments, [{
      document: harness.openedDocuments[0],
      options: { preview: true },
    }]);
  } finally {
    await harness.dispose();
  }
});

test("routing history is normalized and summarized", () => {
  const history = normalizeRoutingHistory([
    { difficulty: "standard", outcome: "approved", workerName: "Worker", resolvedModelVerified: true },
    { difficulty: "complex", outcome: "needs_revision", workerName: "Worker", resolvedModelVerified: false },
  ]);
  assert.equal(history.length, 2);
  const summary = summarizeRoutingHistory(history);
  assert.equal(summary.total, 2);
  assert.equal(summary.approved, 1);
  assert.equal(summary.needs_revision, 1);
  assert.equal(summary.resolvedModelVerified, 1);
});

test("user feedback validates category and explicit attribution states without retaining free text", () => {
  const valid = {
    id: "feedback-1",
    timestamp: "2026-12-07T16:30:00.000Z",
    category: "tool",
    modelId: "vendor/model-2",
    modelAttribution: "corrected",
    domain: "Database",
    domainAttribution: "corrected",
    difficulty: "unknown",
    difficultyAttribution: "unknown",
    prompt: "must not persist",
    response: "must not persist",
    note: "must not persist",
  };
  const record = normalizeUserFeedbackRecord(valid);
  assert.deepEqual(record, {
    id: "feedback-1",
    timestamp: "2026-12-07T16:30:00.000Z",
    category: "tool",
    modelId: "vendor/model-2",
    modelAttribution: "corrected",
    domain: "Database",
    domainAttribution: "corrected",
    difficulty: "Unknown",
    difficultyAttribution: "unknown",
    ignoredAt: null,
  });
  assert.equal(normalizeUserFeedbackRecord({ ...valid, category: "rejected" }), null);
  assert.equal(normalizeUserFeedbackRecord({ ...valid, difficulty: "trivial" }), null);
  assert.equal(normalizeUserFeedbackRecord({ ...valid, modelAttribution: "inferred" }), null);
  assert.equal(normalizeUserFeedbackRecord({ ...valid, domain: " ".repeat(1) }), null);
  assert.equal(normalizeUserFeedbackHistory([valid, { ...valid, id: "" }]).length, 1);
  for (const category of ["model_answer", "agent_prompt", "tool", "process", "not_sure"]) {
    const confirmed = normalizeUserFeedbackRecord({
      ...valid,
      category,
      modelAttribution: "confirmed",
      domainAttribution: "confirmed",
      difficulty: "standard",
      difficultyAttribution: "confirmed",
    });
    assert.equal(confirmed.category, category);
    assert.equal(confirmed.difficultyAttribution, "confirmed");
  }
});

test("all registered language-model tools return JSON text result envelopes", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    warningConfirmation: "Cancel",
  });
  try {
    assert.deepEqual(await invokeTool(harness, "aroRecordRoutingOutcome", {
      input: { difficulty: "standard", outcome: "approved" },
    }), { recorded: true, total: 1 });
    assert.deepEqual(await invokeTool(harness, "aroRecordUserFeedback", {
      input: {
        category: "tool",
        modelId: "Unknown",
        modelAttribution: "unknown",
        domain: "Unknown",
        domainAttribution: "unknown",
        difficulty: "unknown",
        difficultyAttribution: "unknown",
      },
    }), { recorded: false });
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog"), { agents: [] });
    assert.deepEqual(await invokeTool(harness, "aroUpdateAgentCatalog", {
      input: { entries: [{ id: "worker", domain: "Code" }] },
    }), { updated: 1 });
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog"), { agents: [] });
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { difficulty: "standard" },
    });
    assert.equal(policy.configured, false);
    assert.equal(policy.eligible, false);
    assert.deepEqual(await invokeTool(harness, "aroGetModelCapabilityResearchContext"), {
      domains: MODEL_POLICY_DOMAINS,
      difficulties: ["easy", "standard", "complex"],
      models: [],
      existingCapabilities: [],
      existingRankings: [],
      progress: {
        total: 0,
        completed: 0,
        coverageCompleted: 0,
        supported: 0,
        unsupported: 0,
        blocked: 0,
        rankingsPending: 0,
        unexamined: 0,
        offset: 0,
        limit: 100,
        nextOffset: null,
        complete: true,
      },
      researchRun: null,
      coverageProgress: [],
      inventory: {
        totalModels: 0,
        scopedModels: 0,
        vendor: null,
      },
      tuples: [],
    });
  } finally {
    await harness.dispose();
  }
});

test("agent catalog keeps the legacy full result and bounds filtered metadata requests", async () => {
  const firstCatalogEntry = {
    domain: "Engineering",
    modelPolicyDomain: "Code",
    description: "Verified code metadata",
    source: "manual",
  };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    discoveredAgents: [
      {
        id: "worker-a",
        runtimeId: "runtime-worker-a",
        name: "Worker A",
        domain: "Miscellaneous",
        source: "---\ndescription: Worker A description\ntools: [read, 'mcp/*']\n---\nInstructions",
      },
      {
        id: "worker-b",
        name: "Worker B",
        domain: "Data",
        source: "---\ntools: []\n---\nInstructions",
      },
      { id: "worker-b-duplicate", name: "Worker B", domain: "Research", source: "" },
    ],
    globalEntries: [[AGENT_CATALOG_KEY, { "worker-a": firstCatalogEntry }]],
  });

  try {
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog"), {
      agents: [
        {
          id: "worker-a",
          name: "Worker A",
          domain: "Engineering",
          modelPolicyDomain: "Code",
          description: "Worker A description",
          tools: ["read", "mcp/*"],
          catalogEntry: firstCatalogEntry,
        },
        {
          id: "worker-b",
          name: "Worker B",
          domain: "Data",
          modelPolicyDomain: null,
          description: "",
          tools: [],
          catalogEntry: null,
        },
        {
          id: "worker-b-duplicate",
          name: "Worker B",
          domain: "Research",
          modelPolicyDomain: null,
          description: "",
          tools: null,
          catalogEntry: null,
        },
      ],
    });

    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: ["unknown-agent", "worker-b", "worker-a", "worker-a"] },
    }), {
      agents: [
        { id: "worker-a", modelPolicyDomain: "Code", tools: ["read", "mcp/*"] },
        { id: "worker-b", modelPolicyDomain: null, tools: [] },
      ],
    });
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: ["unknown-agent"] },
    }), { agents: [] }, "unknown IDs must not fall back to the full catalog");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: [] },
    }), { agents: [] });
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "Worker A" },
    }), {
      agents: [{
        id: "worker-a",
        name: "Worker A",
        modelPolicyDomain: "Code",
        tools: ["read", "mcp/*"],
      }],
    });
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "worker a" },
    }), { agents: [] }, "name matching must be exact and case-sensitive");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "Missing Worker" },
    }), { agents: [] }, "unknown names must not fall back to the full catalog");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "Worker B" },
    }), {
      agents: [
        { id: "worker-b", name: "Worker B", modelPolicyDomain: null, tools: [] },
        { id: "worker-b-duplicate", name: "Worker B", modelPolicyDomain: null, tools: null },
      ],
      ambiguous: true,
    }, "duplicate exact names must be explicitly ambiguous");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "worker-a" },
    }), {
      agents: [{
        id: "worker-a",
        name: "Worker A",
        modelPolicyDomain: "Code",
        tools: ["read", "mcp/*"],
      }],
    }, "selector must match a runtime/file ID");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "runtime-worker-a" },
    }), {
      agents: [{
        id: "worker-a",
        name: "Worker A",
        modelPolicyDomain: "Code",
        tools: ["read", "mcp/*"],
      }],
    }, "selector must match an exposed runtime ID");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "Worker A" },
    }), {
      agents: [{
        id: "worker-a",
        name: "Worker A",
        modelPolicyDomain: "Code",
        tools: ["read", "mcp/*"],
      }],
    }, "selector must match an exact frontmatter display name");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "worker a" },
    }), { agents: [] }, "flexible selector matching remains exact and case-sensitive");
    assert.deepEqual(await invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "Worker B" },
    }), {
      agents: [
        { id: "worker-b", name: "Worker B", modelPolicyDomain: null, tools: [] },
        { id: "worker-b-duplicate", name: "Worker B", modelPolicyDomain: null, tools: null },
      ],
      ambiguous: true,
    });
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: null },
    }), /Invalid agent catalog IDs/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: Array(101).fill("worker-a") },
    }), /Invalid agent catalog IDs/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: ["x".repeat(301)] },
    }), /Invalid agent catalog IDs/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "" },
    }), /Invalid agent catalog name/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { name: "x".repeat(301) },
    }), /Invalid agent catalog name/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { ids: [], selector: "Worker A" },
    }), /only one agent catalog selector/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "" },
    }), /Invalid agent catalog selector/);
    await assert.rejects(invokeTool(harness, "aroGetAgentCatalog", {
      input: { selector: "x".repeat(301) },
    }), /Invalid agent catalog selector/);
  } finally {
    await harness.dispose();
  }
});

test("researched model capabilities merge for detected models from any provider", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const customEndpointModel = {
    id: "private-model",
    vendor: "customendpoint",
    name: "Private model",
  };
  const proposal = {
    ...model,
    domain: "Code",
    difficulty: "complex",
    evidence: "Two current sources support this exact model for complex coding tasks.",
    sources: [
      {
        title: "Official model documentation",
        url: "https://provider-a.example.com/models/model-a",
        type: "official",
      },
      {
        title: "Independent coding evaluation",
        url: "https://benchmark.example.org/results/model-a",
        type: "independent",
      },
    ],
  };
  const customEndpointProposal = {
    ...customEndpointModel,
    domain: "Code",
    difficulty: "standard",
    evidence: "Two current sources support this exact model for standard coding tasks.",
    sources: [
      {
        title: "Official model documentation",
        url: "https://provider-a.example.com/models/private-model",
        type: "official",
      },
      {
        title: "Independent coding evaluation",
        url: "https://benchmark.example.org/results/private-model",
        type: "independent",
      },
    ],
  };
  const initial = [{
    id: "existing-model",
    vendor: "provider-a",
    domain: "Research",
    difficulty: "standard",
  }];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [
      model,
      customEndpointModel,
      { id: "unknown-provider-model", name: "Unknown provider model" },
    ],
    globalEntries: [[MODEL_CAPABILITIES_KEY, initial]],
  });

  try {
    const inventory = await invokeTool(harness, "aroGetModelCapabilityResearchContext");
    assert.deepEqual(inventory.models, [
      { id: model.id, vendor: model.vendor, name: model.name },
      { id: customEndpointModel.id, vendor: customEndpointModel.vendor, name: customEndpointModel.name },
    ]);
    assert.deepEqual(inventory.existingCapabilities, initial);
    assert.deepEqual(inventory.existingRankings, []);

    const result = await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: { proposals: [proposal, customEndpointProposal] },
    });
    assert.deepEqual(result.added, [
      {
        id: model.id,
        vendor: model.vendor,
        domain: proposal.domain,
        difficulty: proposal.difficulty,
        evidence: proposal.evidence,
        sources: proposal.sources,
      },
      {
        id: customEndpointModel.id,
        vendor: customEndpointModel.vendor,
        domain: customEndpointProposal.domain,
        difficulty: customEndpointProposal.difficulty,
        evidence: customEndpointProposal.evidence,
        sources: customEndpointProposal.sources,
      },
    ]);
    assert.deepEqual(result.alreadyPresent, []);
    assert.equal(result.total, 3);
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), [
      ...initial,
      {
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "complex",
      },
      {
        id: customEndpointModel.id,
        vendor: customEndpointModel.vendor,
        domain: "Code",
        difficulty: "standard",
      },
    ]);

    const repeated = await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: { proposals: [proposal, customEndpointProposal] },
    });
    assert.deepEqual(repeated.added, []);
    assert.equal(repeated.alreadyPresent.length, 2);
    assert.equal(repeated.total, 3);
  } finally {
    await harness.dispose();
  }
});

test("benchmark assessments persist comparable scores and clear researched unranked tuples", async () => {
  const models = [
    { id: "model-a", vendor: "provider-a", name: "Model A" },
    { id: "model-b", vendor: "provider-b", name: "Model B" },
  ];
  const capabilities = models.map((model) => ({
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  }));
  const ranking = (score) => ({
    benchmark: "Coding Tasks",
    version: "2026.1",
    metric: "pass@1",
    scale: "0-100 percent",
    direction: "higher",
    score,
    evidence: "Both exact model versions were measured on the same coding task benchmark.",
    sources: [
      {
        title: "Official model benchmark report",
        url: "https://provider-a.example.com/evals/coding",
        type: "official",
      },
      {
        title: "Independent benchmark results",
        url: "https://benchmarks.example.org/coding",
        type: "independent",
      },
    ],
  });
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models,
    globalEntries: [
      [MODEL_CAPABILITIES_KEY, capabilities],
      [MODEL_CAPABILITY_RANKINGS_KEY, [{
        id: "model-a",
        vendor: "provider-a",
        domain: "Code",
        difficulty: "standard",
        ...ranking(40),
      }]],
    ],
  });

  try {
    const assessments = await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: {
        proposals: [],
        rankingAssessments: [
          {
            id: "model-a",
            vendor: "provider-a",
            domain: "Code",
            difficulty: "standard",
            ranking: ranking(62),
          },
          {
            id: "model-b",
            vendor: "provider-b",
            domain: "Code",
            difficulty: "standard",
            ranking: ranking(81),
          },
        ],
      },
    });
    assert.equal(assessments.ranked.length, 2);
    assert.deepEqual(
      harness.globalValues.get(MODEL_CAPABILITY_RANKINGS_KEY)
        .map(({ id, score }) => ({ id, score })),
      [{ id: "model-a", score: 62 }, { id: "model-b", score: 81 }],
    );

    await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: {
        proposals: [],
        rankingAssessments: [{
          id: "model-a",
          vendor: "provider-a",
          domain: "Code",
          difficulty: "standard",
          ranking: null,
        }],
      },
    });
    assert.deepEqual(
      harness.globalValues.get(MODEL_CAPABILITY_RANKINGS_KEY).map((entry) => entry.id),
      ["model-b"],
    );
  } finally {
    await harness.dispose();
  }
});

test("research context pages all tuples and resumes persisted coverage progress", async () => {
  const models = Array.from({ length: 4 }, (_, index) => ({
    id: `model-${index}`,
    vendor: `provider-${index}`,
    name: `Model ${index}`,
  }));
  const sources = [
    {
      title: "Official model documentation",
      url: "https://provider.example.com/models",
      type: "official",
    },
    {
      title: "Independent task evaluation",
      url: "https://evaluation.example.org/models",
      type: "independent",
    },
  ];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models,
  });

  try {
    const firstPage = await invokeTool(harness, "aroGetModelCapabilityResearchContext", {
      input: { offset: 0, limit: 100 },
    });
    assert.equal(firstPage.progress.total, 132);
    assert.equal(firstPage.tuples.length, 100);
    assert.equal(firstPage.progress.nextOffset, 100);

    const blockedTuple = firstPage.tuples[0];
    const supportedTuple = firstPage.tuples[1];
    const proposal = {
      id: supportedTuple.id,
      vendor: supportedTuple.vendor,
      domain: supportedTuple.domain,
      difficulty: supportedTuple.difficulty,
      evidence: "Fetched sources directly support this exact model for this task.",
      sources,
    };
    await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: {
        proposals: [proposal],
        coverageAssessments: [
          {
            ...blockedTuple,
            status: "blocked",
            rankingReviewed: false,
            evidence: "The public evidence source could not be reached in this run.",
            sources: [],
          },
          {
            ...supportedTuple,
            status: "supported",
            rankingReviewed: false,
            evidence: proposal.evidence,
            sources,
          },
        ],
      },
    });

    const resumedPage = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: 0, limit: 100 } },
    );
    assert.equal(resumedPage.progress.completed, 0);
    assert.equal(resumedPage.progress.coverageCompleted, 1);
    assert.equal(resumedPage.progress.supported, 1);
    assert.equal(resumedPage.progress.blocked, 1);
    assert.equal(resumedPage.progress.rankingsPending, 1);
    assert.equal(resumedPage.progress.unexamined, 131);
    assert.equal(resumedPage.tuples[0].progress.status, "blocked");
    assert.equal(resumedPage.tuples[1].progress.status, "supported");
    assert.equal(
      harness.globalValues.get(MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY).length,
      2,
    );

    await invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: {
        proposals: [],
        rankingAssessments: [{
          id: supportedTuple.id,
          vendor: supportedTuple.vendor,
          domain: supportedTuple.domain,
          difficulty: supportedTuple.difficulty,
          ranking: null,
        }],
        coverageAssessments: [{
          ...supportedTuple,
          status: "supported",
          rankingReviewed: true,
          evidence: proposal.evidence,
          sources,
        }],
      },
    });
    const finishedPage = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: 0, limit: 100 } },
    );
    assert.equal(finishedPage.progress.completed, 1);
    assert.equal(finishedPage.progress.rankingsPending, 0);

    const lastPage = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: finishedPage.progress.nextOffset, limit: 100 } },
    );
    assert.equal(lastPage.tuples.length, 32);
    assert.equal(lastPage.progress.nextOffset, null);
    assert.equal(lastPage.progress.complete, false);
  } finally {
    await harness.dispose();
  }
});

test("resuming a research batch skips tuples already persisted as complete", async () => {
  const completedTuple = {
    id: "model-a",
    vendor: "provider-a",
    domain: "General",
    difficulty: "easy",
  };
  const unfinishedTuple = {
    ...completedTuple,
    domain: "Code",
  };
  const run = {
    id: "run-a",
    status: "cancelled",
    vendor: null,
    providerName: "All providers",
    nextBatchNumber: 2,
    exhaustedKeys: [],
    activeBatch: {
      id: "batch-a",
      number: 1,
      attempt: 2,
      tuples: [completedTuple, unfinishedTuple],
    },
  };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [{ id: "model-a", vendor: "provider-a", name: "Model A" }],
    globalEntries: [
      ["aro-mgmt.modelCapabilityResearchRun.v1", run],
      ["aro-mgmt.modelCapabilityResearchProgress.v1", [{
        ...completedTuple,
        status: "unsupported",
        rankingReviewed: false,
        evidence: "Completed research for this exact tuple.",
        sources: [
          { title: "Official documentation", url: "https://provider.example.com/model", type: "official" },
          { title: "Independent evaluation", url: "https://evaluation.example.org/model", type: "independent" },
        ],
      }]],
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.resumeModelCapabilityResearch")();
    const resumedRun = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.deepEqual(resumedRun.activeBatch.tuples, [unfinishedTuple]);
    assert.equal(resumedRun.activeBatch.attempt, 1);
    assert.notEqual(resumedRun.activeBatch.id, run.activeBatch.id);
  } finally {
    await harness.dispose();
  }
});

test("Model Capability Researcher automatically chains bounded batches to completion", async () => {
  const commandCalls = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [{ id: "model-a", vendor: "provider-a", name: "Model A" }],
    executeCommand: async (...args) => commandCalls.push(args),
  });
  const sources = [
    {
      title: "Official model documentation",
      url: "https://provider.example.com/models",
      type: "official",
    },
    {
      title: "Independent task evaluation",
      url: "https://evaluation.example.org/models",
      type: "independent",
    },
  ];
  try {
    await harness.commands.get("aro-mgmt.researchModelCapabilities")();
    let run = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.equal(run.status, "running");
    assert.equal(run.activeBatch.tuples.length, 10);
    const firstBatchTuples = run.activeBatch.tuples;
    await harness.commands.get("aro-mgmt.stopModelCapabilityResearch")();
    assert.equal(
      harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1").status,
      "cancelled",
    );
    await harness.commands.get("aro-mgmt.resumeModelCapabilityResearch")();
    run = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.equal(run.status, "running");
    assert.deepEqual(run.activeBatch.tuples, firstBatchTuples);
    let batchCount = 0;
    while (run.status === "running") {
      batchCount += 1;
      const currentBatch = run.activeBatch;
      await invokeTool(harness, "aroApplyModelCapabilityResearch", {
        input: {
          researchBatchId: currentBatch.id,
          proposals: [],
          coverageAssessments: currentBatch.tuples.map((tuple) => ({
            ...tuple,
            status: "unsupported",
            rankingReviewed: false,
            evidence: "Fetched sources were reviewed for this exact task and do not support suitability.",
            sources,
          })),
        },
      });
      await harness.flushScheduledResearchContinuations();
      run = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    }

    assert.equal(run.status, "completed");
    assert.equal(batchCount, 4);
    assert.equal(
      commandCalls.filter(([command]) => command === "workbench.action.chat.open").length,
      5,
    );
    const finalContext = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: 0, limit: 100 } },
    );
    assert.equal(finalContext.progress.completed, 33);
    assert.equal(finalContext.progress.unexamined, 0);
    assert.equal(finalContext.progress.complete, true);
  } finally {
    await harness.dispose();
  }
});

test("Model Capability Researcher scopes a complete run to the provider button clicked", async () => {
  const commandCalls = [];
  const models = [
    { id: "codestral-2508", vendor: "customendpoint", name: "Codestral 2508" },
    { id: "other-model", vendor: "provider-b", name: "Other Model" },
  ];
  const harness = await openModelSettingsHarness({
    models,
    globalEntries: [[
      "aro-mgmt.providerDisplayNames.v1",
      { customendpoint: "Mistral DC" },
    ]],
    executeCommand: async (...args) => commandCalls.push(args),
  });
  const sources = [
    {
      title: "Official model documentation",
      url: "https://provider.example.com/models",
      type: "official",
    },
    {
      title: "Independent task evaluation",
      url: "https://evaluation.example.org/models",
      type: "independent",
    },
  ];
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /data-research-provider="customendpoint"[^>]*>Research<\/button>/,
    );
    await harness.settingsPanel.webview.receiveMessage({
      type: "researchProviderCapabilities",
      provider: "customendpoint",
    });
    assert.ok(commandCalls.some(([command, options]) =>
      command === "aro-mgmt.researchModelCapabilities"
      && options.vendor === "customendpoint",
    ));
    await harness.commands.get("aro-mgmt.researchModelCapabilities")({
      vendor: "customendpoint",
    });
    let run = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.equal(run.vendor, "customendpoint");
    assert.equal(run.providerName, "Mistral DC");
    assert.ok(run.activeBatch.tuples.every((tuple) => tuple.vendor === "customendpoint"));
    const firstChat = commandCalls.find(([command]) =>
      command === "workbench.action.chat.open",
    )?.[1];
    assert.match(firstChat.query, /Provider scope: Mistral DC \(vendor ID customendpoint\)/);
    assert.match(firstChat.query, /"vendor":"customendpoint"/);

    await assert.rejects(
      invokeTool(harness, "aroApplyModelCapabilityResearch", {
        input: {
          researchBatchId: run.activeBatch.id,
          proposals: [],
          coverageAssessments: [{
            id: "other-model",
            vendor: "provider-b",
            domain: "General",
            difficulty: "easy",
            status: "unsupported",
            rankingReviewed: false,
            evidence: "This tuple is outside the selected provider's research scope.",
            sources,
          }],
        },
      }),
      /limited to tuples in the active batch/,
    );

    let batchCount = 0;
    while (run.status === "running") {
      batchCount += 1;
      const currentBatch = run.activeBatch;
      assert.ok(currentBatch.tuples.every((tuple) => tuple.vendor === "customendpoint"));
      await invokeTool(harness, "aroApplyModelCapabilityResearch", {
        input: {
          researchBatchId: currentBatch.id,
          proposals: [],
          coverageAssessments: currentBatch.tuples.map((tuple) => ({
            ...tuple,
            status: "unsupported",
            rankingReviewed: false,
            evidence: "Fetched sources were reviewed for this exact task and do not support suitability.",
            sources,
          })),
        },
      });
      await harness.flushScheduledResearchContinuations();
      run = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    }

    assert.equal(run.status, "completed");
    assert.equal(batchCount, 4);
    const providerContext = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: 0, limit: 100, vendor: "customendpoint" } },
    );
    assert.equal(providerContext.inventory.totalModels, 2);
    assert.equal(providerContext.inventory.scopedModels, 1);
    assert.equal(providerContext.progress.total, 33);
    assert.equal(providerContext.progress.completed, 33);
    assert.equal(providerContext.progress.complete, true);
    assert.ok(providerContext.tuples.every((tuple) => tuple.vendor === "customendpoint"));

    const fullContext = await invokeTool(
      harness,
      "aroGetModelCapabilityResearchContext",
      { input: { offset: 0, limit: 100 } },
    );
    assert.equal(fullContext.progress.total, 66);
    assert.equal(fullContext.progress.completed, 33);
    assert.equal(fullContext.progress.complete, false);
    assert.equal(
      harness.globalValues.get(MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY)
        .some((tuple) => tuple.vendor === "provider-b"),
      false,
    );
  } finally {
    await harness.dispose();
  }
});

test("starting another research scope offers safe resume or replacement", async () => {
  let quickPickItems = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [
      { id: "model-a", vendor: "provider-a", name: "Model A" },
      { id: "model-b", vendor: "provider-b", name: "Model B" },
    ],
    quickPick: async (items) => {
      quickPickItems = items;
      return items.find((item) => item.action === "replace");
    },
  });
  try {
    await harness.commands.get("aro-mgmt.researchModelCapabilities")({
      vendor: "provider-a",
    });
    const previousRun = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.equal(previousRun.vendor, "provider-a");

    await harness.commands.get("aro-mgmt.researchModelCapabilities")();
    const replacedRun = harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1");
    assert.equal(replacedRun.vendor, null);
    assert.notEqual(replacedRun.id, previousRun.id);
    assert.ok(quickPickItems.some((item) =>
      item.action === "resume" && item.label.includes("provider-a"),
    ));
    assert.ok(quickPickItems.some((item) =>
      item.action === "replace" && item.label.includes("All providers"),
    ));

    await assert.rejects(
      invokeTool(harness, "aroApplyModelCapabilityResearch", {
        input: {
          researchBatchId: previousRun.activeBatch.id,
          proposals: [{}],
          coverageAssessments: [],
        },
      }),
      /requires the researchBatchId for its active batch/,
    );
  } finally {
    await harness.dispose();
  }
});

test("researched model capability batches reject unsupported evidence without partial writes", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const existing = [{
    id: "existing-model",
    vendor: "provider-a",
    domain: "Research",
    difficulty: "standard",
  }];
  const validProposal = {
    ...model,
    domain: "Code",
    difficulty: "complex",
    evidence: "Two current sources support this exact model for complex coding tasks.",
    sources: [
      {
        title: "Official model documentation",
        url: "https://provider-a.example.com/models/model-a",
        type: "official",
      },
      {
        title: "Independent coding evaluation",
        url: "https://benchmark.example.org/results/model-a",
        type: "independent",
      },
    ],
  };
  const invalidProposal = {
    ...validProposal,
    domain: "Not a canonical domain",
  };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [model],
    globalEntries: [[MODEL_CAPABILITIES_KEY, existing]],
  });

  try {
    await assert.rejects(invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: { proposals: [validProposal, invalidProposal] },
    }), /No capability, benchmark, or coverage data were changed/);
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), existing);

    await assert.rejects(invokeTool(harness, "aroApplyModelCapabilityResearch", {
      input: {
        proposals: [{
          ...validProposal,
          sources: [
            validProposal.sources[0],
            { ...validProposal.sources[1], url: "http://benchmark.example.org/results/model-a" },
          ],
        }],
        coverageAssessments: [{
          id: "model-a",
          vendor: "provider-a",
          domain: "Code",
          difficulty: "standard",
          status: "supported",
          rankingReviewed: true,
          evidence: "Both exact model versions were measured on the same coding task benchmark.",
          sources: [
            {
              title: "Official model benchmark report",
              url: "https://provider-a.example.com/evals/coding",
              type: "official",
            },
            {
              title: "Independent benchmark results",
              url: "https://benchmarks.example.org/coding",
              type: "independent",
            },
          ],
        }],
      },
    }), /official and independent HTTPS sources/);
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), existing);
  } finally {
    await harness.dispose();
  }
});

test("agent catalog preserves display domains without inferring model-policy domains", async () => {
  const agentId = "GeneralCodingSpecialist";
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    discoveredAgents: [{
      id: agentId,
      name: "Aro · General Coding Specialist",
      domain: "Miscellaneous",
      source: "",
    }],
    globalEntries: [[AGENT_CATALOG_KEY, {
      [agentId]: { domain: "General Coding" },
    }]],
  });

  try {
    const catalog = await invokeTool(harness, "aroGetAgentCatalog");
    assert.equal(catalog.agents[0].domain, "General Coding");
    assert.equal(catalog.agents[0].modelPolicyDomain, null);

    await invokeTool(harness, "aroUpdateAgentCatalog", {
      input: {
        entries: [{
          id: agentId,
          domain: "General Coding",
          modelPolicyDomain: "Code",
        }],
      },
    });
    assert.equal(
      harness.globalValues.get(AGENT_CATALOG_KEY)[agentId].modelPolicyDomain,
      "Code",
    );
    assert.equal(
      (await invokeTool(harness, "aroGetAgentCatalog")).agents[0].modelPolicyDomain,
      "Code",
    );
    await assert.rejects(invokeTool(harness, "aroUpdateAgentCatalog", {
      input: {
        entries: [{
          id: agentId,
          domain: "General Coding",
          modelPolicyDomain: "code",
        }],
      },
    }), /Noncanonical model policy domain/);
    assert.equal(
      harness.globalValues.get(AGENT_CATALOG_KEY)[agentId].modelPolicyDomain,
      "Code",
    );
  } finally {
    await harness.dispose();
  }
});

test("agent classifier saves a canonical model-policy domain separately from its display domain", async () => {
  let classifierPrompt = "";
  let classifierEntry = {
    id: "Worker",
    domain: "Infrastructure specialist",
    modelPolicyDomain: "Infrastructure",
    description: "Infrastructure work",
  };
  const model = {
    id: "classifier-model",
    vendor: "copilot",
    name: "Classifier Model",
    async sendRequest(messages) {
      classifierPrompt = messages[0].text;
      return {
        text: (async function* responseText() {
          yield JSON.stringify({ entries: [classifierEntry] });
        })(),
      };
    },
  };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    models: [model],
    discoveredAgents: [{
      id: "Worker",
      name: "Worker",
      domain: "Miscellaneous",
      source: "",
    }],
  });

  try {
    await harness.commands.get("aro-mgmt.openAgentCatalog")();
    const settingsPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.agentCatalog",
    );
    await new Promise((resolve) => setImmediate(resolve));
    await settingsPanel.webview.receiveMessage({
      type: "classify",
      modelId: model.id,
      prompt: "",
    });

    assert.match(classifierPrompt, /"modelPolicyDomain":"Canonical model-policy domain"/);
    assert.match(classifierPrompt, /"modelPolicyDomains":\s*\[/);
    assert.match(classifierPrompt, /"AI"/);
    assert.deepEqual(harness.globalValues.get(AGENT_CATALOG_KEY).Worker, {
      domain: "Infrastructure specialist",
      modelPolicyDomain: "Infrastructure",
      description: "Infrastructure work",
      source: "Aro",
    });
    await harness.commands.get("aro-mgmt.openModelSettings")();
    const matrixPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.modelSettings",
    );
    assert.match(
      matrixPanel.webview.html,
      /data-domain-option="Infrastructure"/,
    );
    assert.doesNotMatch(
      matrixPanel.webview.html,
      /data-domain-option="Healthcare"/,
    );
    classifierEntry = { ...classifierEntry, modelPolicyDomain: "infrastructure" };
    await settingsPanel.webview.receiveMessage({
      type: "classify",
      modelId: model.id,
      prompt: "",
    });
    assert.match(harness.errors.join("\n"), /noncanonical model-policy domain/);
    assert.equal(
      harness.globalValues.get(AGENT_CATALOG_KEY).Worker.modelPolicyDomain,
      "Infrastructure",
      "invalid classifier output must not overwrite the persisted catalog",
    );
  } finally {
    await harness.dispose();
  }
});

test("optional feedback is workspace-scoped, reviewable, auditable, and separate from outcomes", async () => {
  const initialOutcome = {
    timestamp: "2026-12-07T16:00:00.000Z",
    domain: "Code",
    difficulty: "standard",
    requestedModelId: "model-1",
    requestedModelVerifiedId: "model-1",
    resolvedModelVerified: true,
    outcome: "approved",
  };
  const candidates = [
    { id: "model-1", vendor: "vendor", name: "Model one" },
    { id: "model-2", vendor: "vendor", name: "Model two" },
  ];
  const capabilities = candidates.map((model) => ({
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  }));
  const recommendationBeforeFeedback = adaptiveModelRecommendation({
    history: [initialOutcome],
    eligibleModels: candidates,
    capabilities,
    domain: "Code",
    difficulty: "standard",
  }).recommended.id;
  const globalFeedback = [{ id: "global-record", timestamp: "unchanged" }];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    workspaceEntries: [[ROUTING_HISTORY_KEY, [initialOutcome]]],
    globalEntries: [[USER_FEEDBACK_KEY, globalFeedback]],
    warningConfirmation: async (message, options, save, cancel) => {
      if (save !== "Save feedback") return save;
      assert.equal(harness.workspaceValues.has(USER_FEEDBACK_KEY), false);
      assert.match(message, /Category: model_answer/);
      assert.match(message, /Model: vendor\/model-2 \(corrected\)/);
      assert.match(message, /Domain: Database \(corrected\)/);
      assert.match(message, /Difficulty: Unknown \(unknown\)/);
      assert.match(message, /no prompt, response, or free-text note is stored/);
      assert.deepEqual(options, { modal: true });
      assert.equal(save, "Save feedback");
      assert.equal(cancel, "Cancel");
      return save;
    },
  });
  try {
    const tool = harness.tools.get("aroRecordUserFeedback");
    assert.ok(tool, "feedback tool is registered");
    await assert.rejects(
      tool.invoke({
        input: {
          category: "rejected",
          modelId: "model-1",
          modelAttribution: "confirmed",
          domain: "Code",
          domainAttribution: "confirmed",
          difficulty: "standard",
          difficultyAttribution: "confirmed",
        }
      }),
      /Invalid user-reported feedback/,
    );
    assert.equal(harness.workspaceValues.has(USER_FEEDBACK_KEY), false);

    parseLanguageModelToolResult(await tool.invoke({
      input: {
        category: "model_answer",
        modelId: "vendor/model-2",
        modelAttribution: "corrected",
        domain: "Database",
        domainAttribution: "corrected",
        difficulty: "unknown",
        difficultyAttribution: "unknown",
        prompt: "do not store",
        response: "do not store",
        note: "do not store",
      }
    }));
    assert.equal(harness.warningMessages.length, 1);
    const records = harness.workspaceValues.get(USER_FEEDBACK_KEY);
    assert.equal(records.length, 1);
    assert.equal(records[0].modelId, "vendor/model-2");
    assert.equal(records[0].modelAttribution, "corrected");
    assert.equal(records[0].domain, "Database");
    assert.equal(records[0].difficulty, "Unknown");
    assert.equal(records[0].difficultyAttribution, "unknown");
    assert.equal(Object.hasOwn(records[0], "prompt"), false);
    assert.equal(Object.hasOwn(records[0], "response"), false);
    assert.equal(Object.hasOwn(records[0], "note"), false);
    assert.deepEqual(harness.globalValues.get(USER_FEEDBACK_KEY), globalFeedback);
    assert.deepEqual(harness.workspaceValues.get(ROUTING_HISTORY_KEY), [initialOutcome]);
    assert.equal(routingInsightsEvidence(
      harness.workspaceValues.get(ROUTING_HISTORY_KEY),
      "Code",
    ).length, 1);
    assert.equal(adaptiveModelRecommendation({
      history: harness.workspaceValues.get(ROUTING_HISTORY_KEY),
      eligibleModels: candidates,
      capabilities,
      domain: "Code",
      difficulty: "standard",
    }).recommended.id, recommendationBeforeFeedback);

    await harness.commands.get("aro-mgmt.openRoutingInsights")();
    const panel = harness.panels.find((item) => item.viewType === "aro-mgmt.routingInsights");
    assert.ok(panel);
    assert.match(panel.webview.html, /User-reported feedback/);
    assert.match(panel.webview.html, /not a model-quality verdict/);
    assert.match(panel.webview.html, /vendor\/model-2 \(corrected\)/);
    assert.match(panel.webview.html, /no prompt or response content is collected/);
    const id = records[0].id;
    await panel.webview.receiveMessage({ type: "feedbackAction", action: "ignore", id });
    const ignored = harness.workspaceValues.get(USER_FEEDBACK_KEY);
    assert.ok(ignored[0].ignoredAt);
    assert.equal(ignored[0].id, id);
    assert.match(panel.webview.html, /Ignored \/ misattributed/);
    assert.deepEqual(harness.workspaceValues.get(ROUTING_HISTORY_KEY), [initialOutcome]);

    await panel.webview.receiveMessage({ type: "feedbackAction", action: "restore", id });
    assert.equal(harness.workspaceValues.get(USER_FEEDBACK_KEY)[0].ignoredAt, null);
    await panel.webview.receiveMessage({ type: "feedbackAction", action: "delete", id });
    assert.deepEqual(harness.workspaceValues.get(USER_FEEDBACK_KEY), []);
    assert.deepEqual(harness.workspaceValues.get(ROUTING_HISTORY_KEY), [initialOutcome]);
  } finally {
    await harness.dispose();
  }
});

test("user feedback is not persisted on cancel, dismissal, or unavailable consent UI", async () => {
  const input = {
    category: "tool",
    modelId: "model-1",
    modelAttribution: "confirmed",
    domain: "Code",
    domainAttribution: "confirmed",
    difficulty: "standard",
    difficultyAttribution: "confirmed",
  };
  const cases = [
    { name: "cancel", warningConfirmation: "Cancel" },
    { name: "dismissal", warningConfirmation: () => undefined },
    { name: "consent failure", warningConfirmation: () => { throw new Error("UI failed"); } },
    { name: "unavailable UI", warningUiAvailable: false },
  ];

  for (const scenario of cases) {
    const harness = await openModelSettingsHarness({
      openSettings: false,
      isolateAgentDiscovery: true,
      ...scenario,
    });
    try {
      const result = await invokeTool(harness, "aroRecordUserFeedback", { input });
      assert.deepEqual(result, { recorded: false }, scenario.name);
      assert.equal(harness.workspaceValues.has(USER_FEEDBACK_KEY), false, scenario.name);
      assert.equal(
        harness.warningMessages.length,
        scenario.warningUiAvailable === false ? 0 : 1,
        scenario.name,
      );
    } finally {
      await harness.dispose();
    }
  }
});

test("Model pages follow the requested tree and Health retains its Routing Insights link and reset", async () => {
  const recentOutcomes = [
    "approved",
    "approved",
    "approved",
    "approved",
    "needs_revision",
    "rejected",
    "needs_input",
    "approved",
  ].map((outcome, index) => ({
    timestamp: `2026-12-07T16:3${index}:00.000Z`,
    difficulty: "complex",
    domain: index === 7 ? "Code" : "Other",
    workerName: index === 7 ? "Worker <One>" : `Worker ${index}`,
    judgeVerdict: index === 7 ? "APPROVED" : outcome,
    outcome,
    requestedModelId: index === 7 ? "copilot/gpt-test" : "copilot/model",
    requestedModelVerifiedId: index === 7 ? "copilot/gpt-test" : "",
    resolvedModelVerified: index === 7 || index === 4,
  }));
  const harness = await openModelSettingsHarness({
    openSettings: false,
    isolateAgentDiscovery: true,
    copilotPluginStates: {
      "aro-agents": "Installed",
      "aro-skills": "Missing",
    },
    runtimeLanguageModelTools: manifest.contributes.languageModelTools,
    workspaceEntries: [[ROUTING_HISTORY_KEY, [
      {
        timestamp: "2026-12-07T16:00:00.000Z",
        outcome: "approved",
        workerName: "Old Worker",
        resolvedModelVerified: true,
      },
      ...recentOutcomes,
    ]]],
  });

  try {
    const rootItems = await harness.treeDataProvider.getChildren();
    assert.deepEqual(rootItems.map((item) => item.label), [
      "Agents",
      "Marketplace",
      "Models",
      "Operations",
    ]);
    const marketplace = rootItems[1];
    assert.equal(marketplace.iconPath.id, "globe");
    assert.deepEqual(marketplace.children.map((item) => item.label), [
      "Add Marketplace",
      "Browse Marketplace",
      "Agents",
      "Skills",
    ]);
    assert.equal(
      marketplace.children[1].command.command,
      "aro-mgmt.openMarketplace",
    );
    assert.equal(
      marketplace.children[1].command.title,
      "Open Copilot Plugin Marketplace",
    );
    const routingHealth = rootItems[3].children.find((item) => item.label === "Health");
    assert.equal(routingHealth.collapsibleState, 0);
    assert.equal(routingHealth.command.command, "aro-mgmt.openRoutingHealth");
    assert.deepEqual(rootItems[2].children.map((item) => item.label), [
      "Capabilities",
      "Routing Matrix",
    ]);
    assert.deepEqual(rootItems[3].children.map((item) => item.label), [
      "Health",
      "Requests",
      "Routing Insights",
      "Judge Metrics",
    ]);
    assert.equal(
      harness.commands.has("aro-mgmt.openRoutingHealth"),
      true,
    );
    assert.equal(
      harness.commands.has("aro-mgmt.openModelLearning"),
      true,
    );
    assert.equal(
      harness.commands.has("aro-mgmt.openRoutingInsights"),
      true,
    );

    await harness.commands.get(routingHealth.command.command)();
    const routingPanel = harness.panels.find((panel) => panel.viewType === "aro-mgmt.routingHealth");
    assert.ok(routingPanel);
    assert.match(routingPanel.webview.html, /<h1>Health<\/h1>/);
    assert.doesNotMatch(routingPanel.webview.html, /Runtime verification incomplete/);
    assert.match(
      routingPanel.webview.html,
      /<h2 id="services-heading">Aro services state<\/h2>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro Management<\/span>\s*<strong>Active<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Copilot Chat<\/span>\s*<strong>Missing<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro Agents<\/span>\s*<strong>Installed<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro Skills<\/span>\s*<strong>Missing<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro Skills<\/span>\s*<strong>Missing<\/strong>\s*<span class="health-item-detail">Plugin not installed<\/span>/,
    );
    assert.doesNotMatch(
      routingPanel.webview.html,
      /<span>Aro Agents<\/span>\s*<strong>Installed<\/strong>\s*<span class="health-item-detail">/,
    );
    assert.match(
      routingPanel.webview.html,
      /<h2 id="mcp-health-heading">Aro MCP health<\/h2>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro MCP server<\/span>\s*<strong>Unavailable<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Aro tool inventory<\/span>\s*<strong>Connected<\/strong>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<p>12 configured Aro tools present in this extension:<\/p>/,
    );
    assert.match(
      routingPanel.webview.html,
      /<span>Record Aro routing outcome<\/span>\s*<strong>Connected<\/strong>/,
    );
    assert.ok(routingPanel.webview.html.includes(
      '<button class="action" id="routing-insights">Routing Insights</button>',
    ));
    assert.match(routingPanel.webview.html, /Verified outcomes<\/span>\s*<strong>3<\/strong>/);
    assert.match(routingPanel.webview.html, /Approved<\/span>\s*<strong>2<\/strong>/);
    assert.match(routingPanel.webview.html, /Needs revision<\/span>\s*<strong>1<\/strong>/);
    assert.match(routingPanel.webview.html, /Rejected<\/span>\s*<strong>0<\/strong>/);
    assert.match(routingPanel.webview.html, /Needs input<\/span>\s*<strong>0<\/strong>/);
    assert.match(routingPanel.webview.html, /Verified model resolution<\/span>\s*<strong>3<\/strong>/);
    assert.equal((routingPanel.webview.html.match(/class="outcome"/g) ?? []).length, 3);
    assert.ok(routingPanel.webview.html.includes("Old Worker"));
    assert.ok(routingPanel.webview.html.includes("Worker &lt;One&gt;"));
    assert.ok(routingPanel.webview.html.includes("APPROVED"));
    assert.ok(routingPanel.webview.html.includes("copilot/gpt-test"));
    assert.ok(routingPanel.webview.html.includes("Recent verified events"));

    await invokeTool(harness, "aroRecordRoutingOutcome", {
      input: {
        domain: "Code",
        difficulty: "standard",
        outcome: "approved",
        workerName: "Recorded while open",
      }
    });
    assert.match(routingPanel.webview.html, /Verified outcomes<\/span>\s*<strong>3<\/strong>/);
    assert.ok(!routingPanel.webview.html.includes("Recorded while open"));

    await routingPanel.webview.receiveMessage({ type: "openRoutingInsights" });
    await new Promise((resolve) => setImmediate(resolve));
    const insightsPanel = harness.panels.find((panel) => panel.viewType === "aro-mgmt.routingInsights");
    assert.ok(insightsPanel);
    assert.ok(insightsPanel.webview.html.includes('<button class="action" id="reset">Reset</button>'));
    assert.ok(insightsPanel.webview.html.includes("copilot/gpt-test"));
    assert.match(insightsPanel.webview.html, /<th>Model<\/th><th>Task<\/th><th>Evidence<\/th><th>Rank basis<\/th><th>Preference<\/th>/);
    assert.ok(insightsPanel.webview.html.includes("1 exact outcome"));
    assert.ok(insightsPanel.webview.html.includes("Not in eligible pool"));
    await insightsPanel.webview.receiveMessage({ type: "resetRoutingInsights" });
    assert.deepEqual(harness.workspaceValues.get(ROUTING_HISTORY_KEY), []);
    assert.match(routingPanel.webview.html, /Verified outcomes<\/span>\s*<strong>0<\/strong>/);
    assert.ok(routingPanel.webview.html.includes("No verified dispatch events to show."));

    harness.workspaceValues.set(ROUTING_HISTORY_KEY, [{
      timestamp: "2026-12-07T16:39:00.000Z",
      difficulty: "easy",
      domain: "Code",
      workerName: "Added while hidden",
      outcome: "needs_input",
    }]);
    routingPanel.visible = false;
    await harness.commands.get(routingHealth.command.command)();
    assert.equal(
      harness.panels.filter((panel) => panel.viewType === "aro-mgmt.routingHealth").length,
      1,
    );
    assert.equal(routingPanel.visible, true);
    assert.match(routingPanel.webview.html, /Verified outcomes<\/span>\s*<strong>0<\/strong>/);
    assert.ok(!routingPanel.webview.html.includes("Added while hidden"));
  } finally {
    await harness.dispose();
  }
});

test("Health reports unknown and unavailable Aro tool inventories with actionable reasons", async () => {
  for (const testCase of [
    {
      runtimeLanguageModelTools: undefined,
      status: "Unknown",
      reason: /VS Code did not expose a tool inventory\./,
    },
    {
      runtimeLanguageModelTools: [],
      status: "Unavailable",
      reason: /0 of 12 configured Aro tools are exposed\./,
    },
  ]) {
    const harness = await openModelSettingsHarness({
      openSettings: false,
      isolateAgentDiscovery: true,
      runtimeLanguageModelTools: testCase.runtimeLanguageModelTools,
    });
    try {
      await harness.commands.get("aro-mgmt.openRoutingHealth")();
      const panel = harness.panels.find(
        (candidate) => candidate.viewType === "aro-mgmt.routingHealth",
      );
      assert.ok(panel);
      assert.match(
        panel.webview.html,
        new RegExp(
          `<span>Aro tool inventory</span>\\s*<strong>${testCase.status}</strong>`,
        ),
      );
      assert.match(panel.webview.html, testCase.reason);
      assert.match(
        panel.webview.html,
        new RegExp(
          `<span>Record Aro routing outcome</span>\\s*<strong>${testCase.status}</strong>`,
        ),
      );
    } finally {
      await harness.dispose();
    }
  }
});

test("Routing Insights marks evidence Learned only for models in the current eligible candidate pool", async () => {
  const model = { id: "learning-model", vendor: "copilot", name: "Learning model" };
  const harness = await openModelSettingsHarness({
    models: [model],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: {
          Code: {
            standard: [{ id: model.id, vendor: model.vendor }],
          },
        },
      }],
      [MODEL_CAPABILITIES_KEY, [{
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }]],
    ],
    workspaceEntries: [[ROUTING_HISTORY_KEY, [{
      timestamp: "2026-12-07T16:39:00.000Z",
      difficulty: "standard",
      domain: "Code",
      requestedModelId: model.id,
      requestedModelVerifiedId: model.id,
      resolvedModelVerified: true,
      outcome: "approved",
    }]]],
  });
  try {
    await harness.commands.get("aro-mgmt.openRoutingInsights")();
    await new Promise((resolve) => setImmediate(resolve));
    const panel = harness.panels.find((candidate) =>
      candidate.viewType === "aro-mgmt.routingInsights",
    );
    assert.ok(panel);
    assert.doesNotMatch(panel.webview.html, /Runtime verification incomplete/);
    assert.match(panel.webview.html, /<td>Learned<\/td>/);
    assert.ok(!panel.webview.html.includes("Not in eligible pool"));
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix provides exact scoped rank preferences without changing Matrix pools", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-learning-preferences-"));
  const model = { id: "learning-model", vendor: "copilot", name: "Learning model" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    models: [model],
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: {
        Code: {
          standard: [{ id: model.id, vendor: model.vendor }],
        },
      },
    }]],
  });
  try {
    const panel = harness.panels.find((candidate) => candidate.viewType === "aro-mgmt.modelSettings");
    assert.ok(panel);
    assert.match(panel.webview.html, /Global Downrank/);
    assert.match(panel.webview.html, /Workspace Downrank/);

    await panel.webview.receiveMessage({
      type: "modelPreference",
      action: "downrank",
      scope: "global",
      vendor: model.vendor,
      id: model.id,
      domain: "Code",
      difficulty: "standard",
      confirmed: true,
    });
    assert.equal(normalizeModelPreferences(
      harness.globalValues.get(MODEL_PREFERENCES_KEY),
    ).length, 1);

    await panel.webview.receiveMessage({
      type: "modelPreference",
      action: "downrank",
      scope: "workspace",
      vendor: model.vendor,
      id: model.id,
      domain: "Code",
      difficulty: "standard",
      confirmed: true,
    });
    assert.equal(normalizeModelPreferences(
      harness.workspaceValues.get(MODEL_PREFERENCES_KEY),
    ).length, 1);
    assert.equal(normalizeModelPreferences(
      harness.globalValues.get(MODEL_PREFERENCES_KEY),
    ).length, 1);
    assert.deepEqual(
      harness.globalValues.get(MODEL_POLICY_KEY).domains.Code.standard,
      [{ id: model.id, vendor: model.vendor }],
    );

    await panel.webview.receiveMessage({
      type: "modelPreference",
      action: "restore",
      scope: "workspace",
      vendor: model.vendor,
      id: model.id,
      domain: "Code",
      difficulty: "standard",
      confirmed: true,
    });
    assert.deepEqual(harness.workspaceValues.get(MODEL_PREFERENCES_KEY), []);
    assert.equal(normalizeModelPreferences(
      harness.globalValues.get(MODEL_PREFERENCES_KEY),
    ).length, 1);

    await harness.commands.get("aro-mgmt.openRoutingInsights")();
    const insights = harness.panels.find((candidate) =>
      candidate.viewType === "aro-mgmt.routingInsights",
    );
    assert.ok(insights);
    assert.ok(!insights.webview.html.includes("id=\"downrank\""));
    assert.ok(!insights.webview.html.includes("Rank preference"));

    await harness.commands.get("aro-mgmt.openModelLearning")();
    const aliasPanel = harness.panels.find((candidate) =>
      candidate.viewType === "aro-mgmt.routingInsights",
    );
    assert.ok(aliasPanel);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("model settings Routing Insights evidence counts only verified routing records", () => {
  const evidence = routingInsightsEvidence([
    {
      domain: "Code",
      difficulty: "standard",
      requestedModelId: "gpt-small",
      resolvedModelVerified: true,
      outcome: "approved",
    },
    {
      domain: "Code",
      difficulty: "standard",
      requestedModelVerifiedId: "gpt-verified",
      resolvedModelVerified: true,
      outcome: "approved",
    },
    {
      domain: "Code",
      difficulty: "standard",
      requestedModelId: "gpt-small",
      resolvedModelVerified: false,
      outcome: "rejected",
    },
    {
      domain: "Code",
      difficulty: "standard",
      requestedModelVerifiedId: "gpt-unverified",
      resolvedModelVerified: false,
      outcome: "rejected",
    },
    {
      domain: "Code",
      difficulty: "complex",
      requestedModelId: "gpt-large",
      resolvedModelVerified: false,
      outcome: "approved",
    },
  ], "Code");

  assert.equal(evidence.length, 2);
  assert.equal(evidence[0].outcome, "approved");
  assert.equal(evidence[0].difficulty, "standard");
  assert.equal(evidence[1].requestedModelVerifiedId, "gpt-verified");
});

test("agent domain fallback uses no filename-prefix inference", () => {
  assert.equal(getAgentDomain("NextJsSpecialist"), "Miscellaneous");
  assert.equal(getAgentDomain("KubernetesSpecialist"), "Miscellaneous");
  assert.equal(getAgentDomain("GitHubIssuesAndProjectsSpecialist"), "Miscellaneous");
  assert.equal(getAgentDomain("BusinessKnowledgeExpert"), "Miscellaneous");
  assert.equal(getAgentDomain("Aro"), "Orchestrator");
  assert.equal(
    getAgentDomain("CustomAgent", "---\ndescription: Specialized Kubernetes infrastructure operations\n---"),
    "Miscellaneous",
  );
});

test("model policy resolves Workspace overrides, Global inheritance, and no configured assignment", () => {
  const globalPolicy = normalizeModelPolicy({
    domains: {
      Code: { standard: { id: "domain", vendor: "copilot", name: "Domain" } },
    },
  });
  const policy = normalizeModelPolicy({
    domains: {
      Code: {
        standard: { id: "domain", vendor: "copilot", name: "Domain" },
      },
    },
    workspacePolicy: {
      version: 1,
      domains: {
        Code: { standard: { id: "workspace", vendor: "copilot", name: "Workspace" } },
      },
    },
  });

  assert.equal(resolveModelPolicy(globalPolicy, {
    domain: "Code",
    difficulty: "standard",
  }).source, "domain");
  assert.equal(resolveModelPolicy(globalPolicy, {
    domain: "Gov / Docs",
    difficulty: "standard",
  }).source, "none");
  assert.equal(resolveModelPolicy(globalPolicy, {
    domain: "Code",
    difficulty: "standard",
  }).id, "domain");
  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "standard",
  }).id, "workspace");
});

test("Workspace assignments override matching Global domain and difficulty entries", () => {
  const globalEasy = { id: "global-easy", vendor: "copilot", name: "Global easy" };
  const globalStandard = { id: "global-standard", vendor: "copilot", name: "Global standard" };
  const workspaceStandard = { id: "workspace-standard", vendor: "copilot", name: "Workspace standard" };
  const policy = normalizeModelPolicy({
    mode: "auto",
    domains: { Code: { easy: globalEasy, standard: globalStandard } },
    workspacePolicy: {
      mode: "manual",
      domains: { Code: { standard: [workspaceStandard] } },
    },
  });

  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "standard",
  }).id, workspaceStandard.id);
  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "easy",
  }).id, globalEasy.id);
  assert.deepEqual(normalizeWorkspaceModelPolicy({
    version: 1,
    mode: "manual",
    domains: { Code: { standard: workspaceStandard, invalid: globalEasy } },
  }), {
    version: 1,
    mode: "manual",
    domains: { Code: { standard: [workspaceStandard] } },
    disabledModels: null,
  });
});

test("unconfigured Global model enablement enables all models by default", () => {
  const first = { id: "model-a", vendor: "copilot", name: "Model A" };
  const duplicate = { id: "model-a", vendor: "copilot", name: "Updated name" };
  assert.deepEqual(normalizeModelPolicy({}).disabledModels, []);
  assert.deepEqual(normalizeDisabledModels([]), []);
  assert.deepEqual(normalizeDisabledModels([first, duplicate]), [
    { id: "model-a", vendor: "copilot" },
  ]);
  assert.equal(isModelEnabled(first, null), true);
  assert.equal(isModelEnabled(first, normalizeModelPolicy({}).disabledModels), true);
  assert.equal(isModelEnabled(first, []), true);
  assert.equal(isModelEnabled(first, [{ id: first.id, vendor: "other" }]), true);
  assert.equal(isModelEnabled(first, [{ id: first.id, vendor: first.vendor }]), false);
});

test("models group by provider metadata without inferring names and safely collect missing providers", () => {
  const grouped = groupModelsByProvider([
    { id: "a", name: "Claude like display", vendor: "provider-z" },
    { id: "b", name: "Model B", vendor: "provider-a" },
    { id: "c", name: "Name says OpenAI", vendor: "" },
    { id: "d", name: "No provider" },
  ]);
  assert.deepEqual(grouped.map((group) => group.name), [
    "Other / Unknown provider",
    "provider-a",
    "provider-z",
  ]);
  assert.deepEqual(grouped[0].members.map((model) => model.id), ["c", "d"]);
  assert.deepEqual(grouped[2].members.map((model) => model.id), ["a"]);
});

test("Workspace enablement inherits Global and can only disable additional models", () => {
  const globalModel = { id: "global", vendor: "provider", name: "Global" };
  const outsideGlobal = { id: "outside", vendor: "provider", name: "Outside" };
  const detectedModels = [globalModel, outsideGlobal];
  const policy = normalizeModelPolicy({
    disabledModels: [{ id: outsideGlobal.id, vendor: outsideGlobal.vendor }],
  });
  assert.deepEqual(effectiveDisabledModels(policy, null), [
    { id: outsideGlobal.id, vendor: outsideGlobal.vendor },
  ]);
  assert.deepEqual(effectiveDisabledModels(policy, {
    disabledModels: [{ id: globalModel.id, vendor: globalModel.vendor }],
  }), [
    { id: outsideGlobal.id, vendor: outsideGlobal.vendor },
    { id: globalModel.id, vendor: globalModel.vendor },
  ]);
  assert.deepEqual(resolveEffectiveEligibleModels({
    policy,
    workspacePolicy: { disabledModels: [] },
    detectedModels,
  }), [globalModel]);
  assert.deepEqual(resolveEffectiveEligibleModels({
    policy: normalizeModelPolicy({}),
    workspacePolicy: { disabledModels: [{ id: outsideGlobal.id, vendor: outsideGlobal.vendor }] },
    detectedModels,
  }), [globalModel]);
});

test("model assignment helper changes only the selected difficulty", async (t) => {
  const existing = {
    easy: { id: "easy-existing", vendor: "copilot", name: "Easy existing" },
    standard: { id: "standard-existing", vendor: "copilot", name: "Standard existing" },
    complex: { id: "complex-existing", vendor: "copilot", name: "Complex existing" },
  };
  const recommendation = {
    id: "recommended-model",
    vendor: "copilot",
    name: "Recommended model",
  };
  const updated = setModelAssignment(existing, "standard", recommendation);

  assert.deepEqual(updated, {
    easy: [existing.easy],
    standard: [recommendation],
    complex: [existing.complex],
  });

  await t.test("legacy assignments normalize to ordered identities without modifying saved data", () => {
    const legacy = { id: "legacy-id", vendor: "legacy-vendor", name: "Legacy model" };
    const ordered = normalizeModelCandidateList([
      legacy,
      { ...legacy, name: "Duplicate identity" },
      { id: "second", vendor: "second-vendor" },
    ]);
    assert.deepEqual(ordered, [
      legacy,
      { id: "second", vendor: "second-vendor", name: "second" },
    ]);
    assert.deepEqual(normalizeModelPolicy({
      domains: { Code: { standard: legacy } },
    }).domains.Code.standard, [legacy]);
    assert.deepEqual(normalizeWorkspaceModelPolicy({
      domains: { Code: { standard: legacy } },
    }).domains.Code.standard, [legacy]);
    assert.deepEqual(
      setModelAssignment({ standard: [legacy] }, "standard", [legacy]),
      { standard: [legacy] },
      "normalizing and explicitly saving the same list is idempotent",
    );
  });

  await t.test("candidate pool helper adds and removes exact vendor/id identities without reordering", () => {
    const first = { id: "same", vendor: "vendor-a", name: "A" };
    const second = { id: "same", vendor: "vendor-b", name: "B" };
    let assignments = updateModelCandidatePool({}, "standard", "add", "", first);
    assignments = updateModelCandidatePool(assignments, "standard", "add", "", second);
    assert.deepEqual(assignments.standard, [first, second]);
    assignments = updateModelCandidatePool(
      assignments,
      "standard",
      "remove",
      `${second.vendor}\u0000${second.id}`,
    );
    assert.deepEqual(assignments.standard, [first]);
    assignments = updateModelCandidatePool(
      assignments,
      "standard",
      "remove",
      `${first.vendor}\u0000${first.id}`,
    );
    assert.deepEqual(assignments.standard, []);
  });

  await t.test("candidate pool move validates exact identity and integer in-range indices", () => {
    const first = { id: "same", vendor: "vendor-a", name: "A" };
    const second = { id: "same", vendor: "vendor-b", name: "B" };
    const third = { id: "third", vendor: "vendor-c", name: "C" };
    let assignments = updateModelCandidatePool({}, "standard", "add", "", first);
    assignments = updateModelCandidatePool(assignments, "standard", "add", "", second);
    assignments = updateModelCandidatePool(assignments, "standard", "add", "", third);

    const moved = updateModelCandidatePool(
      assignments,
      "standard",
      "move",
      `${third.vendor}\u0000${third.id}`,
      third,
      0,
    );
    assert.deepEqual(moved.standard, [third, first, second]);

    assert.deepEqual(
      updateModelCandidatePool(assignments, "standard", "move", `${third.vendor}\u0000${third.id}`, third, 99).standard,
      assignments.standard,
    );
    assert.deepEqual(
      updateModelCandidatePool(assignments, "standard", "move", `${first.vendor}\u0000${first.id}`, third, 1).standard,
      assignments.standard,
    );
    assert.deepEqual(
      updateModelCandidatePool(assignments, "standard", "move", `${third.vendor}\u0000${third.id}`, third, 1.5).standard,
      assignments.standard,
    );
  });

  await t.test("availability quarantine uses closed typed observations, rolling threshold, cooldown and one probe claim", () => {
    const now = Date.parse("2026-12-01T12:00:00.000Z");
    const model = { vendor: "availability-test-vendor", id: "availability-test-model" };
    const failure = {
      kind: "availability_failure",
      failureType: "model_unavailable",
      ...model,
    };
    let state = {};
    const invalid = applyAvailabilityObservation(state, {
      ...failure,
      message: "free-form failure text",
    }, now);
    assert.equal(invalid.accepted, false);
    assert.deepEqual(invalid.state, {});
    for (let count = 0; count < AVAILABILITY_FAILURE_THRESHOLD - 1; count += 1) {
      const transition = applyAvailabilityObservation(
        state,
        failure,
        now + count * 1000,
      );
      assert.equal(transition.quarantined, false);
      state = transition.state;
    }
    const quarantinedAt = now + (AVAILABILITY_FAILURE_THRESHOLD - 1) * 1000;
    const transition = applyAvailabilityObservation(state, failure, quarantinedAt);
    state = transition.state;
    assert.equal(transition.quarantined, true);
    assert.equal(transition.quarantinedUntil, quarantinedAt + AVAILABILITY_QUARANTINE_MS);
    assert.equal(isModelQuarantined(state, model, quarantinedAt), true);
    assert.equal(isModelQuarantined(state, model, transition.quarantinedUntil - 1), true);
    assert.equal(isModelQuarantined(state, model, transition.quarantinedUntil), false);
    assert.equal(
      claimExpiredQuarantineProbe(state, model, transition.quarantinedUntil),
      true,
    );
    assert.equal(
      claimExpiredQuarantineProbe(state, model, transition.quarantinedUntil),
      false,
      "a concurrent/second policy request cannot claim another probe in this process",
    );
    const reQuarantined = applyAvailabilityObservation(
      state,
      failure,
      transition.quarantinedUntil + 1,
    );
    assert.equal(reQuarantined.quarantined, true);
    assert.equal(reQuarantined.quarantinedUntil, transition.quarantinedUntil + 1 + AVAILABILITY_QUARANTINE_MS);
    const recovered = applyAvailabilityObservation(reQuarantined.state, {
      kind: "verified_success",
      resolvedModelVerified: true,
      ...model,
    }, transition.quarantinedUntil + 2);
    assert.equal(recovered.accepted, true);
    assert.equal(recovered.state[`${model.vendor}\u0000${model.id}`], undefined);
    assert.deepEqual(normalizeModelAvailabilityState(recovered.state), {});
    assert.equal(AVAILABILITY_FAILURE_WINDOW_MS, 24 * 60 * 60 * 1000);
  });
  const policy = normalizeModelPolicy({
    domains: { Code: updated },
  });
  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "standard",
  }).id, recommendation.id);
  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "easy",
  }).id, existing.easy.id);
  assert.equal(resolveModelPolicy(policy, {
    domain: "Other",
    difficulty: "standard",
  }).source, "none");
});

test("model capability declarations normalize and reject duplicate or unknown associations", () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const capability = {
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  assert.deepEqual(normalizeModelCapabilities([capability, capability]), [capability]);
  assert.equal(validateModelCapability(capability, {
    models: [model],
    domains: MODEL_POLICY_DOMAINS,
  }).valid, true);
  assert.match(validateModelCapability(capability, {
    models: [model],
    domains: MODEL_POLICY_DOMAINS,
    existing: [capability],
  }).reason, /already exists/);
  assert.match(validateModelCapability({ ...capability, id: "unknown" }, {
    models: [model],
    domains: MODEL_POLICY_DOMAINS,
  }).reason, /not in the current inventory/);
  assert.match(validateModelCapability({ ...capability, domain: "Custom domain" }, {
    models: [model],
    domains: MODEL_POLICY_DOMAINS,
  }).reason, /existing model-policy domain/);
  assert.match(validateModelCapability({ ...capability, difficulty: "impossible" }, {
    models: [model],
    domains: MODEL_POLICY_DOMAINS,
  }).reason, /difficulty/);
});

test("capability deletion is blocked while its exact model remains explicitly assigned", () => {
  const capability = {
    id: "model-a",
    vendor: "provider-a",
    domain: "Code",
    difficulty: "standard",
  };
  assert.equal(isCapabilityReferencedByMatrix({
    domains: { Code: { standard: { id: "model-a", vendor: "provider-a" } } },
    workspacePolicy: { domains: {} },
  }, capability), true);
  assert.equal(isCapabilityReferencedByMatrix({
    domains: {},
    workspacePolicy: { domains: { Code: { standard: { id: "model-a", vendor: "provider-a" } } } },
  }, capability), true);
  assert.equal(isCapabilityReferencedByMatrix({
    domains: { Code: { standard: { id: "different-model", vendor: "provider-a" } } },
  }, capability), false);
});

test("fresh Global Model Capabilities enables detected models by default and groups by provider", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const harness = await openModelSettingsHarness({ models: [model] });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(harness.settingsPanel.webview.html, /<h1>Capabilities<\/h1>/);
    assert.match(harness.settingsPanel.webview.html, /<summary class="provider-disclosure"[^>]*>[\s\S]*?provider-a[\s\S]*?<\/summary>/);
    assert.match(harness.settingsPanel.webview.html, /class="capability-model-list" id="capability-models-0"/);
    assert.match(harness.settingsPanel.webview.html, /<th>Model<\/th><th>Enabled<\/th><th>Declared capabilities<\/th><th><span>Credits \/ 1M<\/span><br><small>Input<\/small><\/th><th><span>Credits \/ 1M<\/span><br><small>Output<\/small><\/th>.*?<th>Runtime<\/th>/);
    assert.match(harness.settingsPanel.webview.html, /<span class="model-name">Model A<\/span>/);
    assert.match(harness.settingsPanel.webview.html, /aria-label="Enable Model A in Chat policy" checked/);
    assert.match(harness.settingsPanel.webview.html, /<span class="badge">Not verified<\/span>/);
    assert.match(harness.settingsPanel.webview.html, /Enabled in Chat policy · agent routability is unverified/);
    assert.match(harness.settingsPanel.webview.html, /Unknown · no capabilities declared/);
    assert.doesNotMatch(harness.settingsPanel.webview.html, /missing declarations mean unknown, not General/);

    await harness.settingsPanel.webview.receiveMessage({
      type: "addCapability",
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    });
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), [{
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    }]);

    await harness.settingsPanel.webview.receiveMessage({
      type: "updateCapability",
      index: 0,
      domain: "Architecture",
      difficulty: "complex",
    });
    assert.equal(harness.globalValues.get(MODEL_CAPABILITIES_KEY)[0].domain, "Architecture");
    assert.equal(harness.globalValues.get(MODEL_CAPABILITIES_KEY)[0].difficulty, "complex");

    await harness.settingsPanel.webview.receiveMessage({
      type: "deleteCapability",
      index: 0,
    });
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), []);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities distinguishes Chat enablement from agent routability", async () => {
  const model = { id: "endpoint-model", vendor: "customendpoint", name: "Endpoint model" };
  const harness = await openModelSettingsHarness({ models: [model] });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /aria-label="Enable Endpoint model in Chat policy" checked/,
    );
    assert.match(
      harness.settingsPanel.webview.html,
      /Enabled in Chat policy · agent routability is unverified/,
    );
    assert.doesNotMatch(
      harness.settingsPanel.webview.html,
      /not routable to agents/,
    );
    assert.doesNotMatch(
      harness.settingsPanel.webview.html,
      /Available for new routing/,
    );
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities exposes a button that starts the research agent in Chat", async () => {
  const commandCalls = [];
  const harness = await openModelSettingsHarness({
    models: [{ id: "model-a", vendor: "provider-a", name: "Model A" }],
    executeCommand: async (...args) => commandCalls.push(args),
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /id="research-model-capabilities"[^>]*>[\s\S]*?<\/span>Research all<\/button>/,
    );
    assert.doesNotMatch(
      harness.settingsPanel.webview.html,
      /Automatically chains bounded batches for the selected scope|Workspace inherits Global defaults|Enable providers or individual models/,
    );
    assert.match(
      harness.settingsPanel.webview.html,
      /id="researcher-settings">Research settings<\/button>/,
    );

    await harness.settingsPanel.webview.receiveMessage({
      type: "researchModelCapabilities",
    });
    await harness.settingsPanel.webview.receiveMessage({
      type: "openResearcherSettings",
    });
    assert.ok(harness.commands.has("aro-mgmt.researchModelCapabilities"));
    assert.ok(harness.commands.has("aro-mgmt.openModelCapabilityResearcherSettings"));
    assert.ok(commandCalls.some(([command]) =>
      command === "aro-mgmt.researchModelCapabilities",
    ), "the Model Capabilities UI should reach the shared research command");
    await harness.commands.get("aro-mgmt.researchModelCapabilities")();
    assert.equal(
      harness.globalValues.get("aro-mgmt.modelCapabilityResearchRun.v1").vendor,
      null,
      "Research all starts the all-provider run without a provider picker",
    );

    const chatCall = commandCalls.find(([command]) =>
      command === "workbench.action.chat.open",
    );
    assert.ok(chatCall, "the command should open Chat");
    const newChatCall = commandCalls.find(([command]) =>
      command === "workbench.action.chat.newChat",
    );
    assert.ok(newChatCall, "the command should start a fresh chat");
    assert.ok(
      commandCalls.indexOf(newChatCall) < commandCalls.indexOf(chatCall),
      "the command should start a fresh chat before opening the researcher",
    );
    assert.equal(chatCall[1].mode, "Model Capability Researcher");
    assert.match(chatCall[1].query, /^Research only this bounded batch of exact model capability tuples/);
    assert.doesNotMatch(chatCall[1].query, /@Model Capability Researcher/);
    assert.match(chatCall[1].query, /Batch ID:/);
    assert.match(chatCall[1].query, /controller starts the next fresh chat/);
    assert.match(chatCall[1].query, /provider-a\/model-a \| General \| easy/);
    assert.equal(chatCall[1].isPartialQuery, false);
    assert.ok(harness.commands.has("aro-mgmt.resumeModelCapabilityResearch"));
    assert.ok(harness.commands.has("aro-mgmt.stopModelCapabilityResearch"));
    assert.ok(commandCalls.some(([command]) =>
      command === "aro-mgmt.openModelCapabilityResearcherSettings",
    ));
  } finally {
    await harness.dispose();
  }
});

test("Model Capability Researcher settings persist prompt scope and reuse the Chat agent", async () => {
  const promptKey = "aro-mgmt.modelCapabilityResearchPrompt.v1";
  const defaultPrompt = [
    "Use reputable model and benchmark registries as discovery sources, then verify exact model versions and task relevance against fetched official and independent public sources.",
    "Treat easy, standard, and complex as task-complexity labels, not model size or provider marketing; do not infer them from an overall leaderboard rank.",
    "Add only positive capability declarations supported by fetched official and independent public sources for the exact model and task; never remove existing declarations.",
    "Record benchmark scores only when the exact models were tested on the same benchmark version, task, metric, scale, and scoring direction.",
    "Process only the exact tuple batch provided by the research controller, persist every examined tuple, and do not claim completion until progress.complete is true.",
    "Mark blocked tuples resumable, never call an unsearched tuple unsupported, and report completed/blocked/unexamined counts.",
    "Routing uses comparable benchmark order only as a default; verified routing outcomes and user preferences take precedence, and incomparable results stay tied.",
  ].join("\n");
  const customPrompt = "Focus on Code and AI models; compare only current versions.";
  const commandCalls = [];
  const harness = await openModelSettingsHarness({
    openSettings: false,
    models: [{ id: "model-a", vendor: "provider-a", name: "Model A" }],
    executeCommand: async (...args) => commandCalls.push(args),
    globalEntries: [[promptKey, customPrompt]],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilityResearcherSettings")();
    const settingsPanel = harness.panels.find(
      (panel) => panel.viewType === "aro-mgmt.modelCapabilityResearcherSettings",
    );
    assert.ok(settingsPanel);
    assert.match(settingsPanel.webview.html, /Model Capability Researcher Settings/);
    assert.match(settingsPanel.webview.html, /currently selected VS Code Chat model/);
    assert.match(settingsPanel.webview.html, /not a per-agent model setting/);
    assert.match(settingsPanel.webview.html, /Additional research instructions \(applies to any run\)/);
    assert.match(settingsPanel.webview.html, /Research all capabilities/);
    assert.match(settingsPanel.webview.html, /Existing declarations are rechecked but never removed or overwritten/);
    assert.ok(harness.commands.has("aro-mgmt.openModelCapabilityResearcherSettings"));

    await settingsPanel.webview.receiveMessage({
      type: "saveSettings",
      prompt: customPrompt,
    });
    assert.equal(harness.globalValues.get(promptKey), customPrompt);
    assert.ok(harness.messages.includes("Saved Model Capability Researcher settings."));

    await settingsPanel.webview.receiveMessage({
      type: "research",
      prompt: customPrompt,
    });
    assert.ok(commandCalls.some(([command, prompt]) =>
      command === "aro-mgmt.researchModelCapabilities" && prompt === customPrompt,
    ), "the settings UI should reach the shared research command with its saved scope");

    await harness.commands.get("aro-mgmt.researchModelCapabilities")(customPrompt);
    const chatCall = commandCalls.find(([command]) =>
      command === "workbench.action.chat.open",
    );
    assert.ok(chatCall);
    assert.equal(chatCall[1].mode, "Model Capability Researcher");
    assert.match(chatCall[1].query, /^Research only this bounded batch of exact model capability tuples/);
    assert.doesNotMatch(chatCall[1].query, /@Model Capability Researcher/);
    assert.match(chatCall[1].query, /Additional research scope:/);
    assert.ok(chatCall[1].query.includes(customPrompt));
    assert.equal(chatCall[1].isPartialQuery, false);

    await settingsPanel.webview.receiveMessage({ type: "resetPrompt" });
    assert.equal(harness.globalValues.get(promptKey), defaultPrompt);
    assert.match(settingsPanel.webview.html, /Use reputable model and benchmark registries/);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities generated webview script is syntactically valid", async () => {
  const models = [{ id: "model-a", vendor: "provider-a", name: "Model A" }];
  const harness = await openModelSettingsHarness({ models });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const html = harness.settingsPanel.webview.html;
    const scriptMatch = html.match(/<script>([\s\S]*?)<\/script>/);
    assert.ok(scriptMatch, "Model Capabilities renders an inline script");
    assert.doesNotThrow(() => new vm.Script(scriptMatch[1]), "Model Capabilities inline script parses");
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities clear all requires confirmation and clears only capability data", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const capability = {
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  const policy = {
    domains: {
      Code: {
        standard: [model],
      },
    },
  };
  const harness = await openModelSettingsHarness({
    models: [model],
    warningConfirmation: (message, options, action) => {
      assert.match(message, /all stored model capability declarations/i);
      assert.deepEqual(options, { modal: true });
      assert.equal(action, "Clear all");
      return action;
    },
    globalEntries: [
      [MODEL_CAPABILITIES_KEY, [capability]],
      [MODEL_CAPABILITY_RANKINGS_KEY, [capability]],
      [MODEL_POLICY_KEY, policy],
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(harness.settingsPanel.webview.html, /id="clear-all-capabilities" >Clear all<\/button>/);

    await harness.settingsPanel.webview.receiveMessage({ type: "clearAllCapabilities" });

    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), []);
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITY_RANKINGS_KEY), []);
    assert.deepEqual(harness.globalValues.get(MODEL_POLICY_KEY), policy);
    assert.equal(harness.warningMessages.length, 1);
    assert.match(harness.settingsPanel.webview.html, /id="clear-all-capabilities" disabled>Clear all<\/button>/);
    assert.match(harness.settingsPanel.webview.html, /No model capabilities declared/);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities clear all does nothing when empty or cancelled", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const capability = {
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  const emptyHarness = await openModelSettingsHarness({
    models: [model],
    globalEntries: [[MODEL_CAPABILITIES_KEY, []]],
  });
  try {
    await emptyHarness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(emptyHarness.settingsPanel.webview.html, /id="clear-all-capabilities" disabled>Clear all<\/button>/);
    await emptyHarness.settingsPanel.webview.receiveMessage({ type: "clearAllCapabilities" });
    assert.deepEqual(emptyHarness.globalValues.get(MODEL_CAPABILITIES_KEY), []);
    assert.equal(emptyHarness.warningMessages.length, 0);
  } finally {
    await emptyHarness.dispose();
  }

  const cancelledHarness = await openModelSettingsHarness({
    models: [model],
    warningConfirmation: () => undefined,
    globalEntries: [[MODEL_CAPABILITIES_KEY, [capability]]],
  });
  try {
    await cancelledHarness.commands.get("aro-mgmt.openModelCapabilities")();
    const initialHtml = cancelledHarness.settingsPanel.webview.html;
    await cancelledHarness.settingsPanel.webview.receiveMessage({ type: "clearAllCapabilities" });
    assert.equal(cancelledHarness.warningMessages.length, 1);
    assert.deepEqual(cancelledHarness.globalValues.get(MODEL_CAPABILITIES_KEY), [capability]);
    assert.equal(cancelledHarness.settingsPanel.webview.html, initialHtml);
  } finally {
    await cancelledHarness.dispose();
  }
});

test("Model Capabilities keeps the Edit section expanded after deleting a capability", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const capability = {
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  const harness = await openModelSettingsHarness({
    models: [model],
    globalEntries: [[MODEL_CAPABILITIES_KEY, [capability]]],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const editorKey = `${model.vendor}/${model.id}`;
    const listeners = new Map();
    const editor = {
      dataset: { capabilityEditor: editorKey },
      open: false,
      addEventListener(type, listener) {
        listeners.set(type, listener);
      },
    };
    const getWebviewState = executeModelSettingsScript(
      harness.settingsPanel.webview.html,
      {},
      [editor],
    );
    editor.open = true;
    listeners.get("toggle")();
    const webviewState = getWebviewState();
    assert.deepEqual(Array.from(webviewState.expandedCapabilityEditors), [editorKey]);

    await harness.settingsPanel.webview.receiveMessage({
      type: "deleteCapability",
      index: 0,
    });
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), []);

    const rerenderedEditor = {
      dataset: { capabilityEditor: editorKey },
      open: false,
      addEventListener() { },
    };
    executeModelSettingsScript(
      harness.settingsPanel.webview.html,
      webviewState,
      [rerenderedEditor],
    );
    assert.equal(rerenderedEditor.open, true);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities folds provider model tables by default while preserving provider controls", async () => {
  const models = [
    { id: "model-a", vendor: "provider-a", name: "Model A" },
    { id: "model-a2", vendor: "provider-a", name: "Model A2" },
    { id: "model-b", vendor: "provider-b", name: "Model B" },
  ];
  const harness = await openModelSettingsHarness({ models });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const html = harness.settingsPanel.webview.html;
    const groups = [...html.matchAll(
      /<section class="provider-group capability-provider"><details data-provider-details="([^"]+)"><summary class="provider-disclosure">[\s\S]*?Vendor ID: ([^<]+)<\/small><\/summary><div class="capability-model-list" id="([^"]+)">/g,
    )];
    assert.equal(groups.length, 2, "each provider has its own initially folded model table");
    assert.doesNotMatch(html, /data-provider-disclosure=/);
    assert.match(html, /id="capability-models-0"/);
    assert.match(html, /id="capability-models-1"/);
    assert.match(html, /<\/details><div class="provider-actions">[\s\S]*?<label class="model-enabled provider-enabled"/,
      "provider controls remain beside the folder button");

    for (const [, provider, vendorLabel, modelListId] of groups) {
      assert.ok(provider, "provider identity is rendered");
      assert.ok(vendorLabel, "provider vendor label is rendered");
      assert.ok(modelListId, "model list has an ID");
    }
    assert.match(html, /details\.open = expandedProviders\.has\(provider\)/);
    assert.match(html, /expandedCapabilityProviders/);
    assert.match(html, /data-enabled-provider=/, "provider enablement is rendered");
    assert.match(html, /data-capability-export=/, "Export is rendered");
    assert.match(html, /data-capability-import=/, "Import is rendered");
    assert.match(html, /data-capability-export[\s\S]*?postMessage\(\{ type: "exportCapabilities"/);
    assert.match(html, /data-capability-import[\s\S]*?postMessage\(\{ type: "importCapabilities"/);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities filters models by domain and difficulty", async () => {
  const models = [
    { id: "model-a", vendor: "copilot", name: "Model A" },
    { id: "model-b", vendor: "mistral", name: "Model B" },
  ];
  const capabilities = [
    { vendor: "copilot", id: "model-a", domain: "Code", difficulty: "easy" },
    { vendor: "copilot", id: "model-a", domain: "Research", difficulty: "complex" },
    { vendor: "mistral", id: "model-b", domain: "Code", difficulty: "complex" },
  ];
  const harness = await openModelSettingsHarness({
    models,
    globalEntries: [[MODEL_CAPABILITIES_KEY, capabilities]],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    let html = harness.settingsPanel.webview.html;

    assert.match(html, /id="capability-filter-domain"/);
    assert.match(html, /id="capability-filter-difficulty"/);
    assert.match(html, /<option value="">All domains<\/option>/);
    assert.match(html, /<option value="">All difficulties<\/option>/);
    assert.match(html, /<option value="Code"/);
    assert.match(html, /<option value="easy">Easy<\/option>/);

    // Initial state: neither row is hidden
    assert.doesNotMatch(html, /<tr data-provider-model[^>]*hidden/);

    // Filter by domain: Code
    await harness.settingsPanel.webview.receiveMessage({
      type: "setCapabilityFilter",
      domain: "Code",
      difficulty: "",
    });
    html = harness.settingsPanel.webview.html;
    assert.match(html, /<option value="Code" selected>/);
    assert.doesNotMatch(html, /<tr data-provider-model[^>]*hidden/);

    // Filter by domain: Code and difficulty: easy
    await harness.settingsPanel.webview.receiveMessage({
      type: "setCapabilityFilter",
      domain: "Code",
      difficulty: "easy",
    });
    html = harness.settingsPanel.webview.html;
    assert.match(html, /<option value="easy" selected>/);
    assert.match(html, /<tr data-provider-model data-capabilities="[^"]*">\s*<td><span class="model-name">Model A<\/span>/);
    assert.match(html, /<tr data-provider-model data-capabilities="[^"]*" hidden>\s*<td><span class="model-name">Model B<\/span>/);
    assert.match(html, /<section class="provider-group capability-provider" hidden><details data-provider-details="mistral">/);
    assert.match(html, /<section class="provider-group capability-provider"><details data-provider-details="copilot">/);

    // Filter by domain with no match
    await harness.settingsPanel.webview.receiveMessage({
      type: "setCapabilityFilter",
      domain: "Security",
      difficulty: "",
    });
    html = harness.settingsPanel.webview.html;
    assert.match(html, /<p class="notice" id="capability-filter-empty">No models match the selected domain and difficulty filter.<\/p>/);

    // Reset filter
    await harness.settingsPanel.webview.receiveMessage({
      type: "setCapabilityFilter",
      domain: "",
      difficulty: "",
    });
    html = harness.settingsPanel.webview.html;
    assert.doesNotMatch(html, /<tr data-provider-model[^>]*hidden/);
    assert.match(html, /<p class="notice" id="capability-filter-empty" hidden>/);

    // Open with pre-selected capability filter
    await harness.commands.get("aro-mgmt.openModelCapabilities")({
      capabilityDomain: "Research",
      capabilityDifficulty: "complex",
    });
    html = harness.settingsPanel.webview.html;
    assert.match(html, /<option value="Research" selected>/);
    assert.match(html, /<option value="complex" selected>/);
    assert.match(html, /<tr data-provider-model data-capabilities="[^"]*">\s*<td><span class="model-name">Model A<\/span>/);
    assert.match(html, /<tr data-provider-model data-capabilities="[^"]*" hidden>\s*<td><span class="model-name">Model B<\/span>/);
  } finally {
    await harness.dispose();
  }
});

test("provider header displays and edits aliases while keeping the vendor ID visible", async () => {
  const model = { id: "model-a", vendor: "customendpoint", name: "Model A" };
  let inputValue;
  let inputOptions;
  const harness = await openModelSettingsHarness({
    models: [model],
    inputBox: async (options) => {
      inputOptions = options;
      return inputValue;
    },
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /<span>Custom Endpoint<\/span><small>Vendor ID: customendpoint<\/small>/,
    );
    assert.match(harness.settingsPanel.webview.html, /data-provider-display-name-edit="customendpoint"/);
    assert.match(harness.settingsPanel.webview.html, /postMessage\(\{ type: "editProviderDisplayName"/);

    inputValue = undefined;
    await harness.settingsPanel.webview.receiveMessage({
      type: "editProviderDisplayName",
      provider: "customendpoint",
    });
    assert.equal(harness.globalValues.has("aro-mgmt.providerDisplayNames.v1"), false);
    assert.equal(inputOptions.value, "Custom Endpoint");

    inputValue = "  Mistral DC  ";
    await harness.settingsPanel.webview.receiveMessage({
      type: "editProviderDisplayName",
      provider: "customendpoint",
    });
    assert.deepEqual(harness.globalValues.get("aro-mgmt.providerDisplayNames.v1"), {
      customendpoint: "Mistral DC",
    });
    assert.match(
      harness.settingsPanel.webview.html,
      /<span>Mistral DC<\/span><small>Vendor ID: customendpoint<\/small>/,
    );

    inputValue = " \t ";
    await harness.settingsPanel.webview.receiveMessage({
      type: "editProviderDisplayName",
      provider: "customendpoint",
    });
    assert.match(harness.errors.at(-1), /cannot be empty/);
    assert.deepEqual(harness.globalValues.get("aro-mgmt.providerDisplayNames.v1"), {
      customendpoint: "Mistral DC",
    });
  } finally {
    await harness.dispose();
  }
});

test("whitespace-only provider identity is rejected as malformed inventory", async () => {
  const model = { id: "unknown-model", vendor: " \t ", name: "Unknown Provider Model" };
  const harness = await openModelSettingsHarness({ models: [model] });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /Could not load detected models: The VS Code Chat model inventory contains a malformed model identity/,
    );
    assert.equal(
      harness.workspaceValues.has(MODEL_INVENTORY_SNAPSHOT_KEY),
      false,
    );
    assert.equal(harness.globalValues.has(MODEL_CAPABILITIES_KEY), false);
  } finally {
    await harness.dispose();
  }
});

test("fresh Workspace Model Capabilities inherits the Global default-enabled models", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-default-workspace-"));
  const models = [
    { id: "model-a", vendor: "provider-a", name: "Model A" },
    { id: "model-b", vendor: "provider-b", name: "Model B" },
  ];
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    models,
  });
  try {
    const panel = harness.settingsPanel;
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    assert.match(panel.webview.html, /data-eligibility-mode="inherit" checked/);
    for (const model of models) {
      assert.match(panel.webview.html, new RegExp(
        `data-model-id="${model.id}"[^>]*checked`,
      ));
    }
    assert.deepEqual(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels, []);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Model Enabled toggle persists independently from capability edits", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const newlyDetected = { id: "model-b", vendor: "provider-b", name: "Model B" };
  const harness = await openModelSettingsHarness({ models: [model] });
  let reloaded;
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(harness.settingsPanel.webview.html, /aria-label="Enable Model A in Chat policy" checked/);
    await harness.settingsPanel.webview.receiveMessage({
      type: "addCapability",
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    });
    assert.deepEqual(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels, [],
      "adding a capability must not alter model enablement");

    await harness.settingsPanel.webview.receiveMessage({
      type: "setModelEnabled",
      id: model.id,
      vendor: model.vendor,
      enabled: false,
    });
    await harness.settingsPanel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels, [
      { id: model.id, vendor: model.vendor },
    ]);
    assert.match(harness.settingsPanel.webview.html, /aria-label="Enable Model A in Chat policy"(?![^>]*checked)/);

    reloaded = await openModelSettingsHarness({
      models: [model, newlyDetected],
      globalEntries: [
        [MODEL_POLICY_KEY, harness.globalValues.get(MODEL_POLICY_KEY)],
        [MODEL_CAPABILITIES_KEY, harness.globalValues.get(MODEL_CAPABILITIES_KEY)],
      ],
    });
    await reloaded.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(reloaded.settingsPanel.webview.html, /aria-label="Enable Model A in Chat policy"(?![^>]*checked)/);
    assert.match(reloaded.settingsPanel.webview.html, /aria-label="Enable Model B in Chat policy" checked/,
      "newly detected models with no explicit choice default to enabled");
    assert.deepEqual(reloaded.globalValues.get(MODEL_CAPABILITIES_KEY), [
      { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" },
    ]);
    await reloaded.settingsPanel.webview.receiveMessage({
      type: "addCapability",
      id: model.id,
      vendor: model.vendor,
      domain: "Data",
      difficulty: "complex",
    });
    assert.deepEqual(normalizeModelPolicy(reloaded.globalValues.get(MODEL_POLICY_KEY)).disabledModels, [
      { id: model.id, vendor: model.vendor },
    ], "editing capabilities must not re-enable a disabled model");

    await reloaded.settingsPanel.webview.receiveMessage({
      type: "setModelEnabled",
      id: model.id,
      vendor: model.vendor,
      enabled: true,
    });
    await reloaded.settingsPanel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(normalizeModelPolicy(reloaded.globalValues.get(MODEL_POLICY_KEY)).disabledModels, []);
    assert.match(reloaded.settingsPanel.webview.html, /aria-label="Enable Model A in Chat policy" checked/);
    assert.deepEqual(reloaded.globalValues.get(MODEL_CAPABILITIES_KEY), [
      { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" },
      { id: model.id, vendor: model.vendor, domain: "Data", difficulty: "complex" },
    ], "toggling Enabled must not change capability declarations");
  } finally {
    await harness.dispose();
    await reloaded?.dispose();
  }
});

test("provider enablement toggles current models, persists per model, and preserves matrix assignments", async () => {
  const first = { id: "provider-model-a", vendor: "provider-a", name: "Provider A model A" };
  const second = { id: "provider-model-b", vendor: "provider-a", name: "Provider A model B" };
  const otherProvider = { id: "other-model", vendor: "provider-b", name: "Provider B model" };
  const newlyDetected = { id: "provider-model-new", vendor: "provider-a", name: "Provider A new model" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { easy: { id: first.id, vendor: first.vendor } } },
    }]],
    models: [first, second, otherProvider],
  });
  let reloaded;
  try {
    const panel = harness.settingsPanel;
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(panel.webview.html, /aria-label="Enable all models from provider-a" checked/);

    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: first.id,
      vendor: first.vendor,
      enabled: false,
    });
    assert.match(panel.webview.html, /data-enabled-provider="provider-a" data-indeterminate="true"/,
      "mixed model enablement should render an indeterminate provider control");
    assert.match(panel.webview.html, /checkbox\.indeterminate = checkbox\.dataset\.indeterminate === "true"/,
      "the webview must set the checkbox's indeterminate property");
    assert.doesNotMatch(panel.webview.html, /data-enabled-provider="provider-a"[^>]*checked/);

    await panel.webview.receiveMessage({
      type: "setProviderEnabled",
      provider: "provider-a",
      enabled: false,
    });
    assert.match(panel.webview.html, /aria-label="Enable all models from provider-a"(?![^>]*checked)/);
    assert.match(panel.webview.html, /data-model-id="provider-model-a"[^>]*aria-label="Enable Provider A model A in Chat policy"(?![^>]*checked)/);
    assert.match(panel.webview.html, /data-model-id="provider-model-b"[^>]*aria-label="Enable Provider A model B in Chat policy"(?![^>]*checked)/);
    assert.match(panel.webview.html, /data-model-id="other-model"[^>]*checked/,
      "a provider toggle must not affect other providers");

    await panel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels, [
      { id: first.id, vendor: first.vendor },
      { id: second.id, vendor: second.vendor },
    ], "provider enablement is persisted through ordinary per-model disabled entries");
    const savedAssignment = normalizeModelPolicy(
      harness.globalValues.get(MODEL_POLICY_KEY),
    ).domains.Code.easy;
    assert.equal(savedAssignment[0].id, first.id,
      "saving a provider toggle must preserve the Routing Matrix assignment");
    assert.equal(savedAssignment[0].vendor, first.vendor);

    reloaded = await openModelSettingsHarness({
      models: [first, second, newlyDetected, otherProvider],
      globalEntries: [[MODEL_POLICY_KEY, harness.globalValues.get(MODEL_POLICY_KEY)]],
    });
    await reloaded.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(reloaded.settingsPanel.webview.html, /data-enabled-provider="provider-a" data-indeterminate="true"/,
      "the new model defaults enabled while previously disabled models stay disabled");
    assert.match(reloaded.settingsPanel.webview.html, /data-model-id="provider-model-new"[^>]*checked/,
      "a provider toggle must not establish a provider-wide rule for future models");
    assert.deepEqual(
      normalizeModelPolicy(reloaded.globalValues.get(MODEL_POLICY_KEY)).disabledModels,
      [
        { id: first.id, vendor: first.vendor },
        { id: second.id, vendor: second.vendor },
      ],
      "no duplicate provider-level enablement state is stored",
    );

    await reloaded.settingsPanel.webview.receiveMessage({
      type: "setProviderEnabled",
      provider: "provider-a",
      enabled: true,
    });
    await reloaded.settingsPanel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(
      normalizeModelPolicy(reloaded.globalValues.get(MODEL_POLICY_KEY)).disabledModels,
      [],
      "enabling a provider removes its current models from the per-model disabled list",
    );
    const reloadedAssignment = normalizeModelPolicy(
      reloaded.globalValues.get(MODEL_POLICY_KEY),
    ).domains.Code.easy;
    assert.equal(reloadedAssignment[0].id, first.id);
    assert.equal(reloadedAssignment[0].vendor, first.vendor);
  } finally {
    await harness.dispose();
    await reloaded?.dispose();
  }
});

test("DiagramSpecialist is classified under Architecture domain", () => {
  assert.equal(getAgentDomain("DiagramSpecialist"), "Architecture");
});

test("one model persists and renders capabilities across multiple domains and difficulties", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const expected = [
    { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "easy" },
    { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" },
    { id: model.id, vendor: model.vendor, domain: "Data", difficulty: "complex" },
  ];
  const harness = await openModelSettingsHarness({ models: [model] });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    for (const capability of expected) {
      await harness.settingsPanel.webview.receiveMessage({
        type: "addCapability",
        ...capability,
      });
    }

    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), expected);
    const rows = [...harness.settingsPanel.webview.html.matchAll(
      /<div class="capability-row" data-capability-row="\d+">[\s\S]*?<\/div>/g,
    )].map(([row]) => row);
    assert.equal(rows.length, expected.length);
    for (const capability of expected) {
      assert.ok(rows.some((row) =>
        row.includes(`<option value="${capability.domain}" selected>${capability.domain}</option>`)
        && row.includes(`<option value="${capability.difficulty}" selected>${capability.difficulty[0].toUpperCase()}${capability.difficulty.slice(1)}</option>`),
      ), `UI renders ${capability.domain}/${capability.difficulty}`);
    }
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities seeds built-in defaults once and preserves them across reload", async () => {
  const models = [
    { id: "claude-haiku-5-5", vendor: "copilot", name: "Claude Haiku 5.5" },
    { id: "claude-sonnet-5-5", vendor: "copilot", name: "Claude Sonnet 5.5" },
    { id: "gemini-4-neon", vendor: "copilot", name: "Gemini 4 Neon" },
    { id: "gpt-6-2-sol", vendor: "copilot", name: "GPT-6.2 Sol" },
  ];
  const harness = await openModelSettingsHarness({ models });
  let reloaded;
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const seeded = harness.globalValues.get(MODEL_CAPABILITIES_KEY);
    assert.deepEqual(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels, [],
      "built-in capability seeding must not alter model enablement");
    assert.ok(seeded.some((entry) => entry.id === "claude-haiku-5-5"
      && entry.domain === "General" && entry.difficulty === "easy"));
    assert.ok(seeded.some((entry) => entry.id === "claude-sonnet-5-5"
      && entry.domain === "General" && entry.difficulty === "standard"));
    assert.ok(seeded.some((entry) => entry.id === "gemini-4-neon"
      && entry.domain === "General" && entry.difficulty === "complex"));
    assert.ok(seeded.some((entry) => entry.id === "gpt-6-2-sol"
      && entry.domain === "Infrastructure" && entry.difficulty === "standard"));
    assert.doesNotMatch(harness.settingsPanel.webview.html, /Unknown · no capabilities declared/);

    reloaded = await openModelSettingsHarness({
      models,
      globalEntries: [[MODEL_CAPABILITIES_KEY, seeded]],
    });
    await reloaded.commands.get("aro-mgmt.openModelCapabilities")();
    assert.deepEqual(reloaded.globalValues.get(MODEL_CAPABILITIES_KEY), seeded);
  } finally {
    await harness.dispose();
    await reloaded?.dispose();
  }
});

test("Opening Routing Matrix alone does not seed Model Capabilities", async () => {
  const harness = await openModelSettingsHarness({
    models: [{ id: "claude-haiku-5-5", vendor: "copilot", name: "Claude Haiku 5.5" }],
  });
  try {
    assert.match(harness.settingsPanel.webview.html, /<h1>Routing Matrix<\/h1>/);
    assert.equal(harness.globalValues.has(MODEL_CAPABILITIES_KEY), false);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities does not replace an explicitly empty profile with defaults", async () => {
  const models = [
    { id: "claude-haiku-5-5", vendor: "copilot", name: "Claude Haiku 5.5" },
  ];
  const harness = await openModelSettingsHarness({
    models,
    globalEntries: [[MODEL_CAPABILITIES_KEY, []]],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), []);
    assert.match(harness.settingsPanel.webview.html, /No model capabilities declared/);
  } finally {
    await harness.dispose();
  }
});

test("Model Capabilities keeps user edits instead of reseeding defaults", async () => {
  const models = [
    { id: "claude-haiku-5-5", vendor: "copilot", name: "Claude Haiku 5.5" },
    { id: "claude-sonnet-5-5", vendor: "copilot", name: "Claude Sonnet 5.5" },
  ];
  const harness = await openModelSettingsHarness({ models });
  let reloaded;
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const seeded = harness.globalValues.get(MODEL_CAPABILITIES_KEY);
    const editedIndex = seeded.findIndex((entry) => entry.id === "claude-haiku-5-5"
      && entry.domain === "General" && entry.difficulty === "easy");
    assert.notEqual(editedIndex, -1);
    await harness.settingsPanel.webview.receiveMessage({
      type: "updateCapability",
      index: editedIndex,
      domain: "Code",
      difficulty: "complex",
    });
    const edited = harness.globalValues.get(MODEL_CAPABILITIES_KEY);
    assert.ok(edited.some((entry) => entry.id === "claude-haiku-5-5"
      && entry.domain === "Code" && entry.difficulty === "complex"));
    assert.ok(!edited.some((entry) => entry.id === "claude-haiku-5-5"
      && entry.domain === "General" && entry.difficulty === "easy"));

    reloaded = await openModelSettingsHarness({
      models,
      globalEntries: [[MODEL_CAPABILITIES_KEY, edited]],
    });
    await reloaded.commands.get("aro-mgmt.openModelCapabilities")();
    assert.deepEqual(reloaded.globalValues.get(MODEL_CAPABILITIES_KEY), edited);
  } finally {
    await harness.dispose();
    await reloaded?.dispose();
  }
});

test("Model Capabilities cannot delete a declaration referenced by a Routing Matrix assignment", async () => {
  const model = { id: "model-a", vendor: "provider-a", name: "Model A" };
  const capability = {
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  const harness = await openModelSettingsHarness({
    models: [model],
    globalEntries: [
      [MODEL_CAPABILITIES_KEY, [capability]],
      [MODEL_POLICY_KEY, {
        domains: {
          Code: { standard: { id: model.id, vendor: model.vendor, name: model.name } },
        },
      }],
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await harness.settingsPanel.webview.receiveMessage({
      type: "deleteCapability",
      index: 0,
    });
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), [capability]);
    assert.match(harness.errors.join("\n"), /Explicitly change or clear/);
  } finally {
    await harness.dispose();
  }
});

test("candidate pool edits save and reset restores inherited Global policy", async () => {
  const workspaceId = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-recommendation-"));
  const explicitComplex = { id: "domain-complex", vendor: "copilot", name: "Domain complex" };
  const existingEasy = { id: "domain-easy", vendor: "copilot", name: "Domain easy" };
  const recommended = { id: "recommended", vendor: "copilot", name: "Recommended" };
  const modelPolicyKey = MODEL_POLICY_KEY;
  const globalValues = new Map([
    [modelPolicyKey, {
      domains: { Code: { easy: existingEasy, complex: explicitComplex } },
    }],
  ]);
  const workspaceValues = new Map();
  const commands = new Map();
  const panels = [];
  let settingsPanel;
  const disposable = { dispose() { } };
  const vscode = {
    EventEmitter: class {
      event() { }
      fire() { }
    },
    ViewColumn: { Active: 1 },
    TreeItemCheckboxState: { Checked: 1, Unchecked: 0 },
    TreeItemCollapsibleState: { None: 0, Collapsed: 1 },
    TreeItem: class { },
    ThemeIcon: class { },
    extensions: { getExtension: () => undefined },
    commands: {
      executeCommand: async () => undefined,
      registerCommand(name, callback) {
        commands.set(name, callback);
        return disposable;
      },
    },
    lm: {
      selectChatModels: async () => [recommended, existingEasy, explicitComplex],
      registerTool: () => disposable,
    },
    workspace: {
      name: "repo",
      workspaceFolders: [{ uri: { fsPath: workspaceId } }],
    },
    window: {
      createOutputChannel: () => ({ clear() { }, append() { }, show() { } }),
      createTreeView: () => ({ onDidChangeCheckboxState: () => disposable }),
      createWebviewPanel(viewType, title) {
        const panel = {
          viewType,
          title,
          visible: true,
          viewStateChangeHandlers: [],
          webview: {
            html: "",
            receiveMessageHandlers: [],
            onDidReceiveMessage(callback) {
              this.receiveMessageHandlers.push(callback);
              this.receiveMessage = async (message) => {
                for (const handler of this.receiveMessageHandlers) await handler(message);
              };
            },
          },
          onDidDispose() { },
          onDidChangeViewState(callback) {
            this.viewStateChangeHandlers.push(callback);
          },
          reveal() {
            const wasVisible = this.visible;
            this.visible = true;
            if (!wasVisible) {
              for (const handler of this.viewStateChangeHandlers) {
                handler({ webviewPanel: this });
              }
            }
          },
        };
        if (viewType === "aro-mgmt.modelSettings") settingsPanel = panel;
        panels.push(panel);
        return panel;
      },
      showInformationMessage() { },
    },
  };
  const context = {
    subscriptions: [],
    globalState: {
      get: (key, fallback) => globalValues.has(key) ? globalValues.get(key) : fallback,
      update: async (key, value) => globalValues.set(key, value),
    },
    workspaceState: {
      get: (key, fallback) => workspaceValues.has(key) ? workspaceValues.get(key) : fallback,
      update: async (key, value) => workspaceValues.set(key, value),
    },
    secrets: { get: async () => undefined },
  };

  const extensionPath = require.resolve("../src/extension.js");
  const originalLoad = Module._load;
  delete require.cache[extensionPath];
  Module._load = function loadWithVscode(request, parent, isMain) {
    if (request === "vscode") return vscode;
    return originalLoad.call(this, request, parent, isMain);
  };
  let extension;
  try {
    extension = require(extensionPath);
  } finally {
    Module._load = originalLoad;
  }

  try {
    await extension.activate(context);
    await commands.get("aro-mgmt.openModelSettings")({ targetId: "Code" });
    await new Promise((resolve) => setImmediate(resolve));
    assert.ok(settingsPanel.webview.html.includes("<h1>Routing Matrix</h1>"));
    assert.ok(settingsPanel.webview.html.includes('data-domain="Code" data-difficulty="standard"'));
    assert.equal((settingsPanel.webview.html.match(/<option value="(?:global|workspace)"/g) ?? []).length, 2);
    assert.ok(settingsPanel.webview.html.includes(">Global</option>"));
    assert.ok(settingsPanel.webview.html.includes(">Workspace</option>"));
    assert.ok(!settingsPanel.webview.html.includes("Advanced policy scopes"));
    await settingsPanel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "standard",
      model: { id: recommended.id, vendor: recommended.vendor },
    });
    assert.ok(settingsPanel.webview.html.includes("Unsaved changes"));
    await settingsPanel.webview.receiveMessage({ type: "save" });
    assert.equal(
      normalizeModelPolicy(globalValues.get(modelPolicyKey)).domains.Code.standard[0].id,
      recommended.id,
    );
    await settingsPanel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "complex",
      model: { id: recommended.id, vendor: recommended.vendor },
    });
    await settingsPanel.webview.receiveMessage({ type: "discard" });
    assert.equal(
      normalizeModelPolicy(globalValues.get(modelPolicyKey)).domains.Code.complex[0].id,
      explicitComplex.id,
    );
    await settingsPanel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "remove",
      domain: "Code",
      difficulty: "easy",
      model: { id: existingEasy.id, vendor: existingEasy.vendor },
    });
    await settingsPanel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "easy",
      model: { id: recommended.id, vendor: recommended.vendor },
    });
    await settingsPanel.webview.receiveMessage({ type: "save" });

    let savedPolicy = normalizeModelPolicy(globalValues.get(modelPolicyKey));
    assert.deepEqual(savedPolicy.domains.Code, {
      easy: [recommended],
      standard: [recommended],
      complex: [explicitComplex],
    });
    assert.equal(resolveModelPolicy(savedPolicy, {
      domain: "Code",
      difficulty: "standard",
    }).id, recommended.id);

    await settingsPanel.webview.receiveMessage({ type: "reset" });
    assert.ok(settingsPanel.webview.html.includes("Unsaved changes"));
    await settingsPanel.webview.receiveMessage({ type: "save" });
    savedPolicy = normalizeModelPolicy(globalValues.get(modelPolicyKey));
    assert.equal(savedPolicy.domains.Code, undefined);
    assert.equal(resolveModelPolicy(savedPolicy, {
      domain: "Code",
      difficulty: "standard",
    }).source, "none");
    assert.equal(resolveModelPolicy(savedPolicy, {
      domain: "Code",
      difficulty: "complex",
    }).source, "none");
  } finally {
    delete require.cache[extensionPath];
    fs.rmSync(workspaceId, { recursive: true, force: true });
  }
});

test("Global and Workspace tabs persist separately and workspace-file assignments take precedence", async (t) => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-"));
  const firstFolder = path.join(tempRoot, "first");
  const secondFolder = path.join(tempRoot, "second");
  const workspaceFile = path.join(tempRoot, "team.code-workspace");
  const settingsFile = path.join(tempRoot, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(firstFolder, { recursive: true });
  fs.mkdirSync(secondFolder, { recursive: true });
  fs.writeFileSync(workspaceFile, "{}", "utf8");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  const globalEasy = { id: "global-easy", vendor: "copilot", name: "Global easy" };
  const globalStandard = { id: "global-standard", vendor: "copilot", name: "Global standard" };
  const workspaceStandard = { id: "workspace-standard", vendor: "copilot", name: "Workspace standard" };
  const workspaceComplex = { id: "workspace-complex", vendor: "copilot", name: "Workspace complex" };
  const changedGlobal = { id: "changed-global", vendor: "copilot", name: "Changed global" };
  fs.writeFileSync(settingsFile, JSON.stringify({
    version: 1,
    mode: "auto",
    domains: { Code: { standard: workspaceStandard } },
  }), "utf8");
  const globalPolicy = {
    domains: {
      Code: { easy: globalEasy, standard: globalStandard },
      Data: { standard: [] },
    },
  };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [
      { uri: { fsPath: firstFolder } },
      { uri: { fsPath: secondFolder } },
    ],
    workspaceFile: { fsPath: workspaceFile, scheme: "file" },
    globalEntries: [[MODEL_POLICY_KEY, globalPolicy]],
    models: [globalEasy, globalStandard, workspaceStandard, workspaceComplex, changedGlobal],
  });

  await t.test("legacy Global and Workspace assignments resolve without read writes and migrate on explicit save", async () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-policy-list-migration-"));
    const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
    fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
    const globalStandard = { id: "global-standard", vendor: "vendor-global", name: "Global" };
    const globalComplex = { id: "global-complex", vendor: "vendor-global", name: "Global complex" };
    const workspaceStandard = { id: "workspace-standard", vendor: "vendor-workspace", name: "Workspace" };
    const oldGlobal = {
      domains: { Code: { standard: globalStandard, complex: globalComplex } },
    };
    const oldWorkspace = {
      version: 1,
      mode: "auto",
      domains: { Code: { standard: workspaceStandard } },
    };
    fs.writeFileSync(settingsFile, JSON.stringify(oldWorkspace), "utf8");
    const workspaceBytesBeforeRead = fs.readFileSync(settingsFile, "utf8");
    const harness = await openModelSettingsHarness({
      workspaceFolders: [{ uri: { fsPath: root } }],
      globalEntries: [
        [MODEL_POLICY_KEY, oldGlobal],
        [MODEL_CAPABILITIES_KEY, [
          globalStandard,
          workspaceStandard,
          globalComplex,
        ].map((model) => ({
          id: model.id,
          vendor: model.vendor,
          domain: "Code",
          difficulty: model === globalComplex ? "complex" : "standard",
        }))],
      ],
      models: [globalStandard, globalComplex, workspaceStandard],
    });
    try {
      const globalBytesBeforeRead = JSON.stringify(harness.globalValues.get(MODEL_POLICY_KEY));
      const workspacePolicyResult = await invokeTool(harness, "aroGetModelPolicy", {
        input: { domain: "Code", difficulty: "standard" },
      });
      assert.deepEqual(workspacePolicyResult.candidates.map(({ vendor, id }) => ({ vendor, id })), [
        { vendor: workspaceStandard.vendor, id: workspaceStandard.id },
      ], "Workspace list replaces Global candidates for the same cell");
      const inheritedPolicyResult = await invokeTool(harness, "aroGetModelPolicy", {
        input: { domain: "Code", difficulty: "complex" },
      });
      assert.deepEqual(inheritedPolicyResult.candidates.map(({ vendor, id }) => ({ vendor, id })), [
        { vendor: globalComplex.vendor, id: globalComplex.id },
      ], "an unset Workspace cell inherits the Global list");
      assert.equal(
        JSON.stringify(harness.globalValues.get(MODEL_POLICY_KEY)),
        globalBytesBeforeRead,
        "policy reads must not write/migrate Global settings",
      );
      assert.equal(
        fs.readFileSync(settingsFile, "utf8"),
        workspaceBytesBeforeRead,
        "policy reads must not write/migrate Workspace settings",
      );

      await harness.settingsPanel.webview.receiveMessage({ type: "select", targetType: "global" });
      await harness.settingsPanel.webview.receiveMessage({ type: "save" });
      assert.deepEqual(
        harness.globalValues.get(MODEL_POLICY_KEY).domains.Code.standard,
        [globalStandard],
      );
      await harness.settingsPanel.webview.receiveMessage({ type: "select", targetType: "workspace" });
      await harness.settingsPanel.webview.receiveMessage({ type: "save" });
      assert.deepEqual(
        JSON.parse(fs.readFileSync(settingsFile, "utf8")).domains.Code.standard,
        [workspaceStandard],
      );
    } finally {
      await harness.dispose();
      fs.rmSync(root, { recursive: true, force: true });
    }
  });

  try {
    const panel = harness.settingsPanel;
    assert.equal((panel.webview.html.match(/<option value="(?:global|workspace)"/g) ?? []).length, 2);
    assert.ok(panel.webview.html.includes(">Global</option>"));
    assert.ok(panel.webview.html.includes(">Workspace</option>"));
    assert.ok(!panel.webview.html.includes("Advanced policy scopes"));
    assert.ok(panel.webview.html.includes("<h1>Routing Matrix</h1>"));

    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    assertRoutingHeader(panel.webview.html, "Workspace override");
    assert.ok(panel.webview.html.includes("Workspace pool"));
    assert.ok(panel.webview.html.includes("aro-model-policy.json"));
    assert.deepEqual(
      [...panel.webview.html.matchAll(/data-difficulty-card="([^"]+)"/g)]
        .map(([, difficulty]) => difficulty),
      ["easy", "standard", "complex"],
    );
    assert.match(panel.webview.html, /<select id="domain">[\s\S]*<option data-domain-option="Code" value="Code" selected>/);
    await panel.webview.receiveMessage({ type: "selectDomain", domain: "Data" });
    assert.match(panel.webview.html, /<option data-domain-option="Data" value="Data" selected>/);
    assert.equal((panel.webview.html.match(/data-difficulty-card="[^"]+"/g) ?? []).length, 3);
    await panel.webview.receiveMessage({ type: "selectDomain", domain: "Code" });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "complex",
      model: { id: workspaceComplex.id, vendor: workspaceComplex.vendor },
    });
    await panel.webview.receiveMessage({ type: "save" });
    const storedWorkspace = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    assert.equal(storedWorkspace.version, 1);
    assert.equal(storedWorkspace.mode, "auto");
    assert.equal(storedWorkspace.domains.Code.complex[0].id, workspaceComplex.id);
    assert.equal(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).domains.Code.standard[0].id, globalStandard.id);

    await panel.webview.receiveMessage({ type: "select", targetType: "global" });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "standard",
      model: { id: changedGlobal.id, vendor: changedGlobal.vendor },
    });
    await panel.webview.receiveMessage({ type: "save" });
    const savedGlobal = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    const savedWorkspace = normalizeWorkspaceModelPolicy(JSON.parse(fs.readFileSync(settingsFile, "utf8")));
    assert.equal(savedGlobal.domains.Code.standard[0].id, globalStandard.id);
    assert.equal(savedGlobal.domains.Code.standard[1].id, changedGlobal.id);
    assert.equal(savedWorkspace.domains.Code.standard[0].id, workspaceStandard.id);

    const resolved = normalizeModelPolicy({
      ...savedGlobal,
      workspacePolicy: {
        mode: savedWorkspace.mode,
        domains: savedWorkspace.domains,
        disabledModels: savedWorkspace.disabledModels,
      },
    });
    assert.equal(resolveModelPolicy(resolved, {
      domain: "Code",
      difficulty: "standard",
    }).id, workspaceStandard.id);
    assert.equal(resolveModelPolicy(resolved, {
      domain: "Code",
      difficulty: "easy",
    }).id, globalEasy.id);
    assert.equal(
      fs.existsSync(path.join(firstFolder, ".vscode", "aro-model-policy.json")),
      false,
    );
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await panel.webview.receiveMessage({ type: "reset" });
    await panel.webview.receiveMessage({ type: "save" });
    const resetWorkspace = normalizeWorkspaceModelPolicy(JSON.parse(fs.readFileSync(settingsFile, "utf8")));
    assert.deepEqual(resetWorkspace.domains, {});
    assert.equal(normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).domains.Code.standard[0].id, globalStandard.id);
  } finally {
    await harness.dispose();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("model policy tool enforces effective Global and Workspace opt-outs for explicit and automatic models", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-tool-eligibility-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  const workspaceModel = { id: "mistral-large", vendor: "mistral", name: "Workspace allowed" };
  const globalModel = { id: "global-only", vendor: "copilot", name: "Global only" };
  const excludedModel = { id: "gpt-small", vendor: "copilot", name: "Workspace excluded" };
  const explicitModel = { id: "explicit-excluded", vendor: "copilot", name: "Explicit excluded" };
  fs.writeFileSync(settingsFile, JSON.stringify({
    version: 1,
    mode: "auto",
    domains: { Code: { easy: explicitModel } },
    disabledModels: [
      { id: globalModel.id, vendor: globalModel.vendor },
      { id: excludedModel.id, vendor: excludedModel.vendor },
      { id: explicitModel.id, vendor: explicitModel.vendor },
    ],
  }), "utf8");
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { easy: explicitModel, standard: workspaceModel } },
        disabledModels: [
          { id: globalModel.id, vendor: globalModel.vendor },
          { id: explicitModel.id, vendor: explicitModel.vendor },
        ],
      }],
      [MODEL_CAPABILITIES_KEY, [{
        id: workspaceModel.id,
        vendor: workspaceModel.vendor,
        domain: "Code",
        difficulty: "standard",
      }]],
    ],
    workspaceEntries: [[ROUTING_HISTORY_KEY, [
      { domain: "Code", difficulty: "standard", requestedModelId: excludedModel.id, resolvedModelVerified: true, outcome: "approved" },
      { domain: "Code", difficulty: "standard", requestedModelId: excludedModel.id, resolvedModelVerified: true, outcome: "approved" },
    ]]],
    models: [workspaceModel, globalModel, excludedModel, explicitModel],
  });

  try {
    const tool = harness.tools.get("aroGetModelPolicy");
    const explicit = parseLanguageModelToolResult(await tool.invoke({
      input: { domain: "Code", difficulty: "easy" },
    }));
    assert.equal(explicit.configured, false);
    assert.equal(explicit.eligible, false);
    assert.match(explicit.reason, /No eligible model/);
    assert.equal(explicit.modelArgument, undefined);
    assert.equal(explicit.modelId, undefined);

    const automatic = parseLanguageModelToolResult(await tool.invoke({
      input: { domain: "Code", difficulty: "standard" },
    }));
    assert.equal(automatic.source, "domain");
    assert.equal(automatic.learningMode, "capability");
    assert.equal(automatic.modelId, workspaceModel.id);
    assert.equal(automatic.eligible, true);
    assert.equal(automatic.modelArgument, `${workspaceModel.vendor}/${workspaceModel.id}`);
    assert.notEqual(automatic.modelId, excludedModel.id);
    assert.notEqual(automatic.modelId, globalModel.id);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("model policy uses a fresh inventory snapshot without a tool-time API call", async () => {
  const model = { id: "mai-code-2-flash", vendor: "copilot", name: "MAI Code 2 Flash" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, { domains: { Code: { easy: [model] } } }],
      [MODEL_CAPABILITIES_KEY, [{
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "easy",
      }]],
    ],
    models: [],
  });
  try {
    const inventoryReads = harness.modelSelectionCalls;
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(harness.modelSelectionCalls, inventoryReads);
    assert.equal(policy.inventoryStatus, "cached-fresh");
    assert.equal(typeof policy.inventoryCheckedAt, "string");
    assert.equal(policy.inventoryAgeMs >= 0, true);
    assert.equal(policy.eligible, false);
    assert.match(policy.reason, /copilot\/mai-code-2-flash: not-detected/);
    assert.deepEqual(policy.candidateDiagnostics, [{
      vendor: model.vendor,
      id: model.id,
      status: "not-detected",
    }]);

    const easyCell = getRoutingDifficultyCard(
      harness.settingsPanel.webview.html,
      "Code",
      "easy",
    );
    assert.match(easyCell, /Not detected/);
    assertRoutingHeader(harness.settingsPanel.webview.html, "Global default");
    assert.match(harness.settingsPanel.webview.html, /id="refresh-routing-models"/);
  } finally {
    await harness.dispose();
  }
});

test("model policy waits for a deferred activation inventory refresh", async () => {
  const model = { id: "fresh-model", vendor: "copilot", name: "Fresh Model" };
  let resolveModels;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelSelectionPromise: new Promise((resolve) => {
      resolveModels = resolve;
    }),
  });
  try {
    let settled = false;
    const invocation = invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    }).finally(() => {
      settled = true;
    });
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(settled, false);
    assert.equal(harness.modelSelectionCalls, 1);

    resolveModels([model]);
    const policy = await invocation;
    assert.equal(harness.modelSelectionCalls, 1);
    assert.equal(policy.inventoryStatus, "cached-fresh");
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY).models,
      [{ vendor: model.vendor, id: model.id }],
    );
  } finally {
    await harness.dispose();
  }
});

test("default inventory timeout permits slow VS Code model-provider initialization", async () => {
  const model = { id: "slow-model", vendor: "copilot", name: "Slow Model" };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelSelectionPromise: new Promise((resolve) => {
      setTimeout(() => resolve([model]), 1100);
    }),
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(policy.inventoryStatus, "cached-fresh");
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY).models,
      [{ vendor: model.vendor, id: model.id }],
    );
  } finally {
    await harness.dispose();
  }
});

test("model policy bounds a never-settling activation inventory refresh", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 10,
    modelSelectionPromise: new Promise(() => {}),
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(harness.modelSelectionCalls, 2);
    assert.equal(policy.inventoryStatus, "unavailable");
    assert.match(policy.reason, /snapshot is available/);
    assert.equal(policy.eligible, false);
  } finally {
    await harness.dispose();
  }
});

test("timed-out activation refresh preserves a previous successful snapshot", async () => {
  const previous = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "previous" }],
    Date.now() - 100,
  );
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 10,
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, previous]],
    modelSelectionPromise: new Promise(() => {}),
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      previous,
    );
    assert.equal(harness.modelSelectionCalls, 1);
    assert.equal(policy.inventoryStatus, "cached-fresh");
    assert.equal(policy.eligible, false);
  } finally {
    await harness.dispose();
  }
});

test("model policy invocation ignores cancellation of unrelated inventory refresh", async () => {
  const cancellation = createTestCancellationToken();
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 1000,
    modelSelectionPromise: new Promise(() => {}),
  });
  try {
    const reads = harness.modelSelectionCalls;
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
      token: cancellation.token,
    });
    cancellation.cancel();
    assert.equal(policy.inventoryStatus, "unavailable");
    assert.equal(harness.modelSelectionCalls, reads + 1);
    assert.equal(cancellation.listenerDisposals, 0);
  } finally {
    await harness.dispose();
  }
});

test("late inventory resolution cannot overwrite a successful snapshot after timeout", async () => {
  let resolveInventory;
  let inventoryReads = 0;
  const previous = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "previous" }],
    Date.now() - 100,
  );
  const model = {};
  Object.defineProperties(model, {
    id: {
      get() {
        inventoryReads += 1;
        return "late-model";
      },
    },
    vendor: {
      get() {
        inventoryReads += 1;
        return "copilot";
      },
    },
  });
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 10,
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, previous]],
    modelSelectionPromise: new Promise((resolve) => {
      resolveInventory = resolve;
    }),
  });
  try {
    await new Promise((resolve) => setTimeout(resolve, 20));
    resolveInventory([model]);
    await new Promise((resolve) => setImmediate(resolve));
    assert.equal(inventoryReads, 0);
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      previous,
    );
  } finally {
    await harness.dispose();
  }
});

test("activation and Model Settings persist normalized identity-only snapshots", async () => {
  const first = { vendor: " copilot ", id: " same ", name: "First" };
  const duplicate = { vendor: "copilot", id: "same", name: "Duplicate" };
  const activationHarness = await openModelSettingsHarness({
    openSettings: false,
    models: [first, duplicate],
  });
  try {
    assert.deepEqual(
      activationHarness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY).models,
      [{ vendor: "copilot", id: "same" }],
    );
  } finally {
    await activationHarness.dispose();
  }

  let calls = 0;
  const refreshed = { vendor: "customendpoint", id: "refreshed", name: "Refreshed" };
  const settingsHarness = await openModelSettingsHarness({
    modelSelectionFactory: () => ++calls === 1 ? [first] : [refreshed],
  });
  try {
    const snapshot = settingsHarness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY);
    assert.equal(snapshot.schema, 1);
    assert.deepEqual(snapshot.models, [{ vendor: refreshed.vendor, id: refreshed.id }]);
    assert.equal(typeof snapshot.checkedAt, "string");
    assert.equal(
      Object.keys(snapshot.models[0]).sort().join(","),
      "id,vendor",
    );
  } finally {
    await settingsHarness.dispose();
  }
});

test("failed Model Settings refresh preserves the previous inventory snapshot", async () => {
  const previous = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "previous" }],
  );
  const harness = await openModelSettingsHarness({
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, previous]],
    modelSelectionFactory: () => {
      throw new Error("offline");
    },
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(
      harness.settingsPanel.webview.html,
      /Could not refresh detected models: offline.*Showing the last saved inventory/s,
    );
    assert.match(harness.settingsPanel.webview.html, /data-model-id="previous"/);
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      previous,
    );
  } finally {
    await harness.dispose();
  }
});

test("configured identities remain editable without a snapshot and yield to live refresh", async () => {
  const named = { vendor: "copilot", id: "configured", name: "Configured by name" };
  const ranked = { vendor: "copilot", id: "ranked" };
  const disabled = { vendor: "copilot", id: "disabled" };
  const preferred = { vendor: "other", id: "preferred" };
  const live = { vendor: "copilot", id: "live", name: "Live model" };
  let calls = 0;
  const harness = await openModelSettingsHarness({
    modelPolicyInventoryTimeoutMs: 10,
    globalEntries: [
      [MODEL_CAPABILITIES_KEY, [
        { ...named, domain: "Code", difficulty: "easy" },
        { vendor: "copilot", id: "capability-only", domain: "Code", difficulty: "standard" },
      ]],
      [MODEL_CAPABILITY_RANKINGS_KEY, [{
        ...ranked,
        domain: "Code",
        difficulty: "easy",
        benchmark: "bench",
        version: "1",
        metric: "score",
        scale: "points",
        direction: "higher",
        score: 10,
        evidence: "verified",
        sources: [
          { title: "Official", url: "https://official.example/rank", type: "official" },
          { title: "Independent", url: "https://independent.example/rank", type: "independent" },
        ],
      }]],
      [MODEL_POLICY_KEY, {
        domains: { Code: { easy: [named] } },
        disabledModels: [disabled],
      }],
      [MODEL_PREFERENCES_KEY, [{
        ...preferred,
        domain: "Code",
        difficulty: "standard",
        preference: "downrank",
      }]],
    ],
    modelSelectionFactory: () => {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : [live];
    },
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const panel = harness.settingsPanel;
    assert.match(
      panel.webview.html,
      /Live provider inventory unavailable — showing configured models for editing only\. Routing availability is unverified\./,
    );
    assert.match(panel.webview.html, /class="inventory-state notice info" role="status"/);
    assert.doesNotMatch(panel.webview.html, /Could not load detected models/);
    assert.match(panel.webview.html, /id="refresh-models"/);
    assert.match(panel.webview.html, /Configured by name/);
    assert.match(panel.webview.html, /Configured\/saved/);
    for (const identity of [
      named.id, ranked.id, disabled.id, preferred.id, "capability-only",
    ]) {
      const rows = panel.webview.html.match(
        new RegExp(`data-enabled-model[^>]*data-model-id="${identity}"`, "g"),
      ) ?? [];
      assert.equal(rows.length, 1, `${identity} should appear once`);
    }

    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: named.id,
      vendor: named.vendor,
      enabled: false,
    });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      domain: "Code",
      difficulty: "standard",
      action: "add",
      model: { vendor: "copilot", id: "capability-only" },
    });
    assert.doesNotMatch(panel.webview.html, /id="save" disabled/);
    await panel.webview.receiveMessage({ type: "save" });
    const savedPolicy = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    assert.deepEqual(
      savedPolicy.disabledModels,
      [
        { vendor: disabled.vendor, id: disabled.id },
        { vendor: named.vendor, id: named.id },
      ],
    );
    assert.equal(savedPolicy.domains.Code.standard[0].id, "capability-only");

    const policyBeforeRefresh = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(policyBeforeRefresh.inventoryStatus, "cached-fresh");
    assert.equal(policyBeforeRefresh.eligible, false);

    await panel.webview.receiveMessage({ type: "refreshModels" });
    assert.equal(calls, 3);
    assert.match(panel.webview.html, /Live model/);
    assert.doesNotMatch(
      panel.webview.html,
      new RegExp(`data-enabled-model[^>]*data-model-id="${named.id}"`),
    );
    assert.doesNotMatch(
      panel.webview.html,
      /Live provider inventory unavailable/,
    );
  } finally {
    await harness.dispose();
  }
});

test("never-settling inventory keeps stale saved models editable and retry recovers", async () => {
  const previous = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "previous" }],
    Date.now() - MODEL_INVENTORY_SNAPSHOT_TTL_MS - 1000,
  );
  const recovered = { vendor: "copilot", id: "recovered", name: "Recovered" };
  let calls = 0;
  const harness = await openModelSettingsHarness({
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, previous]],
    modelPolicyInventoryTimeoutMs: 10,
    modelSelectionFactory: () => {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : [recovered];
    },
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await new Promise((resolve) => setTimeout(resolve, 20));
    const panel = harness.settingsPanel;
    assert.match(panel.webview.html, /Could not refresh detected models/);
    assert.match(panel.webview.html, /data-model-id="previous"/);
    assert.match(
      panel.webview.html,
      /data-model-id="previous"[^>]*checked[^>]*>/,
    );

    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: "previous",
      vendor: "copilot",
      enabled: false,
    });
    assert.doesNotMatch(panel.webview.html, /id="save" disabled/);
    await panel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels,
      [{ vendor: "copilot", id: "previous" }],
    );

    await panel.webview.receiveMessage({ type: "refreshModels" });
    assert.equal(calls, 2);
    assert.match(panel.webview.html, /data-model-id="recovered"/);
    assert.doesNotMatch(panel.webview.html, /Could not refresh detected models/);
  } finally {
    await harness.dispose();
  }
});

test("stale inventory triggers exactly one force refresh and recovers", async () => {
  const model = { id: "recovered-model", vendor: "copilot", name: "Recovered Model" };
  const stale = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "stale-model" }],
    Date.now() - MODEL_INVENTORY_SNAPSHOT_TTL_MS - 1000,
  );
  let calls = 0;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 10,
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, stale]],
    globalEntries: [
      [MODEL_POLICY_KEY, { domains: { Code: { easy: [model] } } }],
      [MODEL_CAPABILITIES_KEY, [{
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "easy",
      }]],
    ],
    modelSelectionFactory: () => {
      calls += 1;
      return calls === 1 ? new Promise(() => {}) : [model];
    },
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(calls, 2);
    assert.equal(harness.modelSelectionCalls, 2);
    assert.equal(policy.inventoryStatus, "cached-fresh");
    assert.equal(policy.eligible, true);
    assert.equal(policy.modelArgument, "recovered-model");
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY).models,
      [{ vendor: model.vendor, id: model.id }],
    );
  } finally {
    await harness.dispose();
  }
});

test("failed force refresh preserves stale inventory and returns unavailable", async () => {
  const stale = createModelInventorySnapshot(
    [{ vendor: "copilot", id: "preserved-model" }],
    Date.now() - MODEL_INVENTORY_SNAPSHOT_TTL_MS - 1000,
  );
  let calls = 0;
  const harness = await openModelSettingsHarness({
    openSettings: false,
    modelPolicyInventoryTimeoutMs: 10,
    workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, stale]],
    modelSelectionFactory: () => {
      calls += 1;
      if (calls === 1) return new Promise(() => {});
      throw new Error("inventory refresh unavailable");
    },
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(calls, 2);
    assert.equal(policy.inventoryStatus, "unavailable");
    assert.match(policy.reason, /stale|expired/);
    assert.equal(policy.eligible, false);
    assert.deepEqual(
      harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      stale,
    );
  } finally {
    await harness.dispose();
  }
});

test("expired and malformed inventory snapshots revalidate once and stay unavailable on refresh failure", async () => {
  const snapshotCases = [
    {
      name: "expired",
      value: createModelInventorySnapshot(
        [{ vendor: "copilot", id: "old" }],
        Date.now() - MODEL_INVENTORY_SNAPSHOT_TTL_MS - 1000,
      ),
      reason: /expired/,
    },
    {
      name: "malformed",
      value: {
        schema: 1,
        checkedAt: new Date().toISOString(),
        models: [{ vendor: "copilot", id: "bad", name: "not identity-only" }],
      },
      reason: /malformed/,
    },
  ];

  for (const snapshotCase of snapshotCases) {
    await test(snapshotCase.name, async () => {
      let harnessCalls = 0;
      const harness = await openModelSettingsHarness({
        openSettings: false,
        workspaceEntries: [[MODEL_INVENTORY_SNAPSHOT_KEY, snapshotCase.value]],
        modelPolicyInventoryTimeoutMs: 10,
        modelSelectionFactory: () => {
          if (harnessCalls === 0) {
            harnessCalls += 1;
            return new Promise(() => {});
          }
          harnessCalls += 1;
          throw new Error("inventory refresh unavailable");
        },
      });
      try {
        const policy = await invokeTool(harness, "aroGetModelPolicy", {
          input: { domain: "Code", difficulty: "easy" },
        });
        assert.equal(policy.inventoryStatus, "unavailable");
        assert.match(policy.reason, snapshotCase.reason);
        assert.equal(harness.modelSelectionCalls, 2);
        assert.deepEqual(
          harness.workspaceValues.get(MODEL_INVENTORY_SNAPSHOT_KEY),
          snapshotCase.value,
        );
      } finally {
        await harness.dispose();
      }
    });
  }
});

test("disabled matrix bypasses missing inventory and tool-time selection", async () => {
  const harness = await openModelSettingsHarness({
    openSettings: false,
    globalEntries: [[MODEL_POLICY_KEY, { enabled: false }]],
    modelSelectionPromise: new Promise(() => {}),
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(policy.disabled, true);
    assert.equal(policy.inventoryStatus, undefined);
    assert.equal(harness.modelSelectionCalls, 0);
  } finally {
    await harness.dispose();
  }
});

test("model policy tool accepts exact canonical domain names only", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-domain-case-"));
  const model = {
    id: "claude-fable-5.2",
    vendor: "copilot",
    name: "Claude Fable 5.2",
  };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [
      [MODEL_CAPABILITIES_KEY, [{
        id: model.id,
        vendor: model.vendor,
        domain: "Architecture",
        difficulty: "complex",
      }]],
      [MODEL_POLICY_KEY, {
        domains: { Architecture: { complex: [model] } },
      }],
    ],
    models: [model],
  });

  try {
    await assert.rejects(
      invokeTool(harness, "aroGetModelPolicy", {
        input: { domain: "architecture", difficulty: "complex" },
      }),
      /exactly match the canonical registry/,
    );
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Architecture", difficulty: "complex" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.domain, "Architecture");
    assert.equal(policy.modelId, model.id);
    assert.equal(policy.modelArgument, model.id);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("model policy tool rejects the former General Coding alias", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-general-coding-"));
  const model = {
    id: "codestral-2508",
    vendor: "mistral",
    name: "Codestral 2508",
  };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [[MODEL_CAPABILITIES_KEY, [{
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    }]]],
    models: [model],
  });

  try {
    await assert.rejects(
      invokeTool(harness, "aroGetModelPolicy", {
        input: { domain: "general coding", difficulty: "standard" },
      }),
      /exactly match the canonical registry/,
    );
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("custom endpoint models are routable to agents like other vendors", () => {
  const customEndpointModel = {
    id: "codestral-2508",
    vendor: "customendpoint",
    name: "Codestral 2508",
  };
  const policy = normalizeModelPolicy({
    domains: { Code: { easy: customEndpointModel } },
  });
  const resolved = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code", difficulty: "easy" },
    capabilities: [
      { id: customEndpointModel.id, vendor: customEndpointModel.vendor, domain: "Code", difficulty: "easy" },
    ],
    eligibleModels: [customEndpointModel],
  });
  assert.equal(resolved.eligible, true);
  assert.equal(resolved.id, customEndpointModel.id);
});

test("custom endpoint policy uses its Capabilities provider name as the model group", async () => {
  const model = { id: "codestral-2508", vendor: "customendpoint", name: "Codestral 2508" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, { domains: { Code: { easy: model } } }],
      [MODEL_CAPABILITIES_KEY, [
        { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "easy" },
      ]],
      ["aro-mgmt.providerDisplayNames.v1", { customendpoint: "Mistral DC" }],
    ],
    models: [model],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.modelArgument, "customendpoint/Mistral DC/codestral-2508");
    assert.equal(policy.candidates[0].modelArgument, policy.modelArgument);
  } finally {
    await harness.dispose();
  }
});

test("custom endpoint policy uses the default provider name when no alias is set", async () => {
  const model = { id: "codestral-2508", vendor: "customendpoint", name: "Codestral 2508" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, { domains: { Code: { easy: model } } }],
      [MODEL_CAPABILITIES_KEY, [
        { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "easy" },
      ]],
    ],
    models: [model],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.modelArgument, "customendpoint/Custom Endpoint/codestral-2508");
  } finally {
    await harness.dispose();
  }
});

test("customendpoint provider name is editable while other provider names are display-only", async () => {
  const harness = await openModelSettingsHarness({
    models: [
      { id: "codestral-2508", vendor: "customendpoint", name: "Codestral 2508" },
      { id: "gpt-5", vendor: "copilot", name: "GPT-5" },
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const html = harness.settingsPanel.webview.html;
    assert.match(html, /data-provider-display-name-edit="customendpoint"/);
    assert.doesNotMatch(html, /data-provider-display-name-edit="copilot"/);
    assert.equal((html.match(/data-provider-display-name-edit=/g) ?? []).length, 1);
  } finally {
    await harness.dispose();
  }
});


test("Auto derives an unconfigured candidate pool from declared capabilities", async () => {
  const model = {
    id: "gpt-small",
    vendor: "copilot",
    name: "GPT Small",
  };
  const capabilities = [
    { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" },
  ];
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_CAPABILITIES_KEY, capabilities]],
    models: [model],
  });

  try {
    const automatic = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.equal(automatic.configured, true);
    assert.equal(automatic.eligible, true);
    assert.equal(automatic.modelArgument, model.id);
    assert.deepEqual(automatic.candidates.map((candidate) => candidate.id), [model.id]);
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), capabilities);
  } finally {
    await harness.dispose();
  }
});

test("model policy keeps an eligible exact-complexity assignment", async () => {
  const complex = { id: "complex-model", vendor: "copilot", name: "Complex" };
  const standard = { id: "standard-model", vendor: "copilot", name: "Standard" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { complex: [complex], standard: [standard] } },
      }],
      [MODEL_CAPABILITIES_KEY, [
        { id: complex.id, vendor: complex.vendor, domain: "Code", difficulty: "complex" },
        { id: standard.id, vendor: standard.vendor, domain: "Code", difficulty: "standard" },
      ]],
    ],
    models: [standard, complex],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "complex" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.difficulty, "complex");
    assert.equal(policy.resolvedDifficulty, "complex");
    assert.equal(policy.modelId, complex.id);
  } finally {
    await harness.dispose();
  }
});

test("model policy falls back one complexity level when exact is unavailable", async () => {
  const standard = { id: "standard-model", vendor: "copilot", name: "Standard" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_CAPABILITIES_KEY, [{
      id: standard.id,
      vendor: standard.vendor,
      domain: "Code",
      difficulty: "standard",
    }]]],
    models: [standard],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "complex" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.difficulty, "complex");
    assert.equal(policy.resolvedDifficulty, "standard");
    assert.equal(policy.fallbackFromDifficulty, "complex");
    assert.equal(policy.modelId, standard.id);
  } finally {
    await harness.dispose();
  }
});

test("model policy falls back when an explicit exact-complexity assignment is unavailable", async () => {
  const complex = { id: "complex-model", vendor: "copilot", name: "Complex" };
  const standard = { id: "standard-model", vendor: "copilot", name: "Standard" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { complex: [complex], standard: [standard] } },
      }],
      [MODEL_CAPABILITIES_KEY, [
        { id: standard.id, vendor: standard.vendor, domain: "Code", difficulty: "standard" },
      ]],
    ],
    models: [standard],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "complex" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.difficulty, "complex");
    assert.equal(policy.resolvedDifficulty, "standard");
    assert.equal(policy.fallbackFromDifficulty, "complex");
    assert.equal(policy.modelId, standard.id);
  } finally {
    await harness.dispose();
  }
});

test("model policy falls back multiple complexity levels until eligible", async () => {
  const easy = { id: "easy-model", vendor: "copilot", name: "Easy" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_CAPABILITIES_KEY, [{
      id: easy.id,
      vendor: easy.vendor,
      domain: "Code",
      difficulty: "easy",
    }]]],
    models: [easy],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "complex" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.resolvedDifficulty, "easy");
    assert.equal(policy.modelId, easy.id);
  } finally {
    await harness.dispose();
  }
});

test("model policy omits the model when no lower-complexity fallback is eligible", async () => {
  const model = { id: "undeclared-model", vendor: "copilot", name: "Undeclared" };
  const harness = await openModelSettingsHarness({
    models: [model],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "complex" },
    });
    assert.equal(policy.eligible, false);
    assert.equal(policy.modelId, undefined);
    assert.equal(policy.modelArgument, undefined);
  } finally {
    await harness.dispose();
  }
});

test("an explicitly empty pool remains empty instead of deriving from capabilities", async () => {
  const model = { id: "gpt-small", vendor: "copilot", name: "GPT Small" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, { domains: { Code: { standard: [] } } }],
      [MODEL_CAPABILITIES_KEY, [
        { id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" },
      ]],
    ],
    models: [model],
  });

  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.equal(policy.eligible, false);
    assert.equal(policy.modelArgument, undefined);
    assert.deepEqual(policy.candidates, []);
  } finally {
    await harness.dispose();
  }
});

test("Auto returns one ranked candidate at a time without inventing ineligible models", async () => {
  const alpha = { id: "alpha", vendor: "vendor-a", name: "Alpha" };
  const beta = { id: "beta", vendor: "vendor-b", name: "Beta" };
  const disabled = { id: "disabled", vendor: "vendor-c", name: "Disabled" };
  const undeclared = { id: "undeclared", vendor: "vendor-d", name: "Undeclared" };
  const endpoint = { id: "endpoint", vendor: "customendpoint", name: "Endpoint" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [alpha, beta, disabled, undeclared, endpoint] } },
        disabledModels: [{ id: disabled.id, vendor: disabled.vendor }],
      }],
      [MODEL_CAPABILITIES_KEY, [alpha, beta, disabled, endpoint].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [beta, disabled, endpoint, undeclared, alpha],
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.equal(policy.eligible, true);
    assert.equal(policy.modelId, alpha.id, "existing name-based Auto ranking remains first");
    assert.deepEqual(policy.candidates.map(({ vendor, id }) => ({ vendor, id })), [
      { vendor: alpha.vendor, id: alpha.id },
    ]);
    assert.equal(policy.candidates[0].eligible, true);
    assert.equal(policy.moreCandidatesAvailable, true);

    const next = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [{ vendor: alpha.vendor, id: alpha.id }],
      },
    });
    assert.equal(next.modelId, beta.id);
    assert.deepEqual(next.candidates.map((candidate) => candidate.id), [beta.id]);
    assert.equal(next.moreCandidatesAvailable, true);

    const last = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [
          { vendor: alpha.vendor, id: alpha.id },
          { vendor: beta.vendor, id: beta.id },
        ],
      },
    });
    assert.equal(last.modelId, endpoint.id);
    assert.equal(last.moreCandidatesAvailable, false);

    const exhausted = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [
          { vendor: alpha.vendor, id: alpha.id },
          { vendor: beta.vendor, id: beta.id },
          { vendor: endpoint.vendor, id: endpoint.id },
        ],
      },
    });
    assert.equal(exhausted.eligible, false);
    assert.deepEqual(exhausted.candidates, []);
    assert.equal(exhausted.moreCandidatesAvailable, false);

    await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [{ vendor: "", id: alpha.id }],
      },
    }), /excludeModels must contain at most 100 exact vendor\/id pairs/);
  } finally {
    await harness.dispose();
  }
});

test("typed synthetic availability tool persists workspace quarantine and policy excludes it until verified recovery", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-quarantine-workspace-"));
  const primary = { id: "availability-primary", vendor: "availability-vendor", name: "Primary" };
  const alternative = { id: "availability-alternative", vendor: "backup-vendor", name: "Backup" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [primary, alternative] } },
      }],
      [MODEL_CAPABILITIES_KEY, [primary, alternative].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [primary, alternative],
  });
  try {
    const observation = {
      kind: "availability_failure",
      failureType: "model_unavailable",
      vendor: primary.vendor,
      id: primary.id,
    };
    await assert.rejects(
      harness.tools.get("aroRecordModelAvailabilityObservation").invoke({
        input: { ...observation, message: "do not accept free text" },
      }),
      /closed typed synthetic/,
    );
    for (let count = 0; count < AVAILABILITY_FAILURE_THRESHOLD; count += 1) {
      await invokeTool(harness, "aroRecordModelAvailabilityObservation", {
        input: observation,
      });
    }
    const persisted = normalizeModelAvailabilityState(
      harness.workspaceValues.get(MODEL_AVAILABILITY_KEY),
    );
    assert.ok(persisted[`${primary.vendor}\u0000${primary.id}`].quarantinedUntil > Date.now());
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.deepEqual(policy.candidates.map((candidate) => candidate.id), [alternative.id]);
    assert.equal(persisted[`${primary.vendor}\u0000${primary.id}`].id, primary.id,
      "quarantine retains the model identity and history in persisted state");

    await invokeTool(harness, "aroRecordModelAvailabilityObservation", {
      input: {
        kind: "verified_success",
        resolvedModelVerified: true,
        vendor: primary.vendor,
        id: primary.id,
      },
    });
    assert.deepEqual(
      normalizeModelAvailabilityState(harness.workspaceValues.get(MODEL_AVAILABILITY_KEY)),
      {},
    );
    const recovered = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [{ vendor: alternative.vendor, id: alternative.id }],
      },
    });
    assert.equal(recovered.modelId, primary.id);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("expired quarantine permits one policy probe slot per candidate in this extension process", async () => {
  const primary = { id: "expired-primary", vendor: "expired-vendor", name: "Primary" };
  const fallback = { id: "expired-fallback", vendor: "fallback-vendor", name: "Fallback" };
  const harness = await openModelSettingsHarness({
    workspaceEntries: [[MODEL_AVAILABILITY_KEY, {
      [`${primary.vendor}\u0000${primary.id}`]: {
        vendor: primary.vendor,
        id: primary.id,
        failures: [Date.now() - 3 * 60 * 60 * 1000],
        quarantinedUntil: Date.now() - 1,
      },
    }]],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [primary, fallback] } },
      }],
      [MODEL_CAPABILITIES_KEY, [primary, fallback].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [primary, fallback],
  });
  try {
    const first = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    const second = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [{ vendor: first.vendor, id: first.modelId }],
      },
    });
    assert.notEqual(second.modelId, first.modelId);
    assert.deepEqual(new Set([first.modelId, second.modelId]), new Set([primary.id, fallback.id]));
    const exhausted = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [
          { vendor: first.vendor, id: first.modelId },
          { vendor: second.vendor, id: second.modelId },
        ],
      },
    });
    assert.equal(exhausted.eligible, false);
  } finally {
    await harness.dispose();
  }
});

test("model policy domain registry accepts only exact canonical values", () => {
  assert.deepEqual(MODEL_POLICY_DOMAINS, [
    "General",
    "Code",
    "Infrastructure",
    "Data",
    "Security",
    "Business",
    "Architecture",
    "Research",
    "Content",
    "AI",
    "Orchestrator",
  ]);
  assert.equal(resolveModelPolicyDomain("Architecture"), "Architecture");
  assert.equal(resolveModelPolicyDomain("architecture"), null);
  assert.equal(resolveModelPolicyDomain("General Coding"), null);
  assert.equal(resolveModelPolicyDomain("Custom Domain"), null);
  assert.equal(resolveModelPolicyDomain("unregistered domain"), null);
  assert.deepEqual(normalizeModelPolicy({
    domains: {
      Code: { easy: { id: "valid", vendor: "copilot" } },
      "General Coding": { standard: { id: "legacy", vendor: "copilot" } },
    },
  }).domains, {
    Code: { easy: [{ id: "valid", vendor: "copilot", name: "valid" }] },
  });
  assert.deepEqual(normalizeModelCapabilities([
    { id: "valid", vendor: "copilot", domain: "AI", difficulty: "standard" },
    { id: "legacy", vendor: "copilot", domain: "ai", difficulty: "standard" },
  ]), [
    { id: "valid", vendor: "copilot", domain: "AI", difficulty: "standard" },
  ]);
  assert.deepEqual(cleanModelPolicyDomainState({
    catalog: { worker: { domain: "Human readable", modelPolicyDomain: "General Coding" } },
    policy: { domains: { Code: {}, Legal: {} } },
    modes: { domains: { Code: "manual", legal: "auto" } },
    capabilities: [{ domain: "Code" }, { domain: "Legal" }],
  }).capabilities, [{ domain: "Code" }]);
});

test("startup removes persisted noncanonical policy domains without remapping valid data", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-domain-cleanup-"));
  const workspaceSettingsPath = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(workspaceSettingsPath), { recursive: true });
  fs.writeFileSync(workspaceSettingsPath, JSON.stringify({
    version: 1,
    mode: "manual",
    domains: {
      Infrastructure: { standard: { id: "workspace-model", vendor: "copilot" } },
      Healthcare: { complex: { id: "legacy-workspace-model", vendor: "copilot" } },
    },
    disabledModels: [{ id: "disabled", vendor: "copilot" }],
    unrelatedSetting: { preserve: true },
  }, null, 2), "utf8");
  const validGlobalAssignment = { easy: { id: "global-model", vendor: "copilot" } };
  const harness = await openModelSettingsHarness({
    openSettings: false,
    workspaceFolders: [{ uri: { fsPath: root, scheme: "file" } }],
    globalEntries: [
      [AGENT_CATALOG_KEY, {
        legacy: {
          domain: "Healthcare display group",
          modelPolicyDomain: "Healthcare",
          description: "Preserve display metadata",
        },
        current: {
          domain: "Display label",
          modelPolicyDomain: "Code",
          description: "Preserve exact valid metadata",
        },
      }],
      [MODEL_POLICY_KEY, {
        domains: {
          Code: validGlobalAssignment,
          "General Coding": { standard: { id: "legacy-model", vendor: "copilot" } },
        },
        workspacePolicy: {
          domains: {
            Data: { complex: { id: "nested-valid", vendor: "copilot" } },
            Legal: { standard: { id: "nested-legacy", vendor: "copilot" } },
          },
        },
        unrelatedSetting: "preserve",
      }],
      [MODEL_POLICY_MODE_KEY, {
        system: "manual",
        domains: { Architecture: "auto", legal: "manual" },
        unrelatedSetting: "preserve",
      }],
      [MODEL_CAPABILITIES_KEY, [
        { id: "valid", vendor: "copilot", domain: "Research", difficulty: "standard" },
        { id: "legacy", vendor: "copilot", domain: "Legal", difficulty: "complex" },
      ]],
    ],
  });

  try {
    const catalog = harness.globalValues.get(AGENT_CATALOG_KEY);
    assert.equal(catalog.legacy.domain, "Healthcare display group");
    assert.equal(catalog.legacy.modelPolicyDomain, undefined);
    assert.equal(catalog.legacy.description, "Preserve display metadata");
    assert.equal(catalog.current.modelPolicyDomain, "Code");

    const policy = harness.globalValues.get(MODEL_POLICY_KEY);
    assert.deepEqual(policy.domains, { Code: validGlobalAssignment });
    assert.deepEqual(policy.workspacePolicy.domains, {
      Data: { complex: { id: "nested-valid", vendor: "copilot" } },
    });
    assert.equal(policy.unrelatedSetting, "preserve");
    const modes = harness.globalValues.get(MODEL_POLICY_MODE_KEY);
    assert.deepEqual(modes.domains, { Architecture: "auto" });
    assert.equal(modes.unrelatedSetting, "preserve");
    assert.deepEqual(harness.globalValues.get(MODEL_CAPABILITIES_KEY), [
      { id: "valid", vendor: "copilot", domain: "Research", difficulty: "standard" },
    ]);

    const workspacePolicy = JSON.parse(fs.readFileSync(workspaceSettingsPath, "utf8"));
    assert.deepEqual(workspacePolicy.domains, {
      Infrastructure: { standard: { id: "workspace-model", vendor: "copilot" } },
    });
    assert.equal(workspacePolicy.mode, "manual");
    assert.deepEqual(workspacePolicy.disabledModels, [
      { id: "disabled", vendor: "copilot" },
    ]);
    assert.deepEqual(workspacePolicy.unrelatedSetting, { preserve: true });
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Routing Matrix renders only active canonical domains and ignores display labels", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-active-domains-"));
  const workspaceSettingsPath = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(workspaceSettingsPath), { recursive: true });
  fs.writeFileSync(workspaceSettingsPath, JSON.stringify({
    version: 1,
    mode: "auto",
    domains: {
      Infrastructure: { standard: { id: "workspace", vendor: "copilot" } },
      Healthcare: { complex: { id: "legacy", vendor: "copilot" } },
    },
  }), "utf8");
  const harness = await openModelSettingsHarness({
    isolateAgentDiscovery: true,
    workspaceFolders: [{ uri: { fsPath: root, scheme: "file" } }],
    discoveredAgents: [{
      id: "Worker",
      name: "Worker",
      domain: "Miscellaneous",
      source: "",
    }],
    globalEntries: [
      [AGENT_CATALOG_KEY, {
        Worker: { domain: "Legal display label", modelPolicyDomain: "Architecture" },
      }],
      [MODEL_POLICY_KEY, {
        domains: {
          Code: { standard: { id: "global", vendor: "copilot" } },
          Legal: { complex: { id: "legacy", vendor: "copilot" } },
        },
      }],
      [MODEL_POLICY_MODE_KEY, {
        system: "auto",
        domains: { Data: "manual", legal: "auto" },
      }],
      [MODEL_CAPABILITIES_KEY, [
        { id: "model", vendor: "copilot", domain: "AI", difficulty: "easy" },
        { id: "legacy", vendor: "copilot", domain: "Healthcare", difficulty: "complex" },
      ]],
    ],
  });

  try {
    const rows = [...harness.settingsPanel.webview.html.matchAll(/data-domain-option="([^"]+)"/g)]
      .map(([, domain]) => domain)
      .sort();
    assert.deepEqual(rows, [
      "AI",
      "Architecture",
      "Code",
      "Data",
      "Infrastructure",
    ]);
    assert.doesNotMatch(harness.settingsPanel.webview.html, /data-domain-option="Legal"/);
    assert.doesNotMatch(harness.settingsPanel.webview.html, /data-domain-option="Healthcare"/);
    assert.doesNotMatch(harness.settingsPanel.webview.html, /General Coding/);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("unconfigured Workspace eligibility inherits restricted Global eligibility in the tool and UI", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-inherited-global-eligibility-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, JSON.stringify({
    version: 1,
    mode: "auto",
    domains: {},
  }), "utf8");
  const globallyAllowed = { id: "global-allowed", vendor: "copilot", name: "Global allowed" };
  const globallyExcluded = { id: "global-excluded", vendor: "copilot", name: "Global excluded" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [globallyAllowed] } },
        disabledModels: [{ id: globallyExcluded.id, vendor: globallyExcluded.vendor }],
      }],
      [MODEL_CAPABILITIES_KEY, [{
        id: globallyAllowed.id,
        vendor: globallyAllowed.vendor,
        domain: "Code",
        difficulty: "standard",
      }]],
    ],
    models: [globallyAllowed, globallyExcluded],
  });

  try {
    const resolved = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.equal(resolved.eligible, true);
    assert.equal(resolved.modelId, globallyAllowed.id);

    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(panel.webview.html, /Use Global enabled models/);
    assert.match(panel.webview.html, /Inherited controls are disabled/);
    assert.match(panel.webview.html, /Choose <strong>Restrict further<\/strong> to stage additional Workspace disablements/);
    assert.match(panel.webview.html, /Global disabled models remain unavailable/);
    assert.match(panel.webview.html, /data-model-id="global-allowed"[^>]*checked/);
    assert.match(panel.webview.html, /data-model-id="global-excluded"(?![^>]*checked)/);
    assert.match(panel.webview.html, /data-eligibility-mode="inherit" checked/);
    await panel.webview.receiveMessage({ type: "setEnablementMode", mode: "restrict" });
    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: globallyAllowed.id,
      vendor: globallyAllowed.vendor,
      enabled: false,
    });
    assert.match(panel.webview.html, /Disabled in Chat policy · excluded from policy candidates/);
    assert.match(panel.webview.html, /data-eligibility-mode="restrict" checked/);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Routing Matrix enablement persists independent of inventory and preserves scoped configuration", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-routing-enabled-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  const model = { id: "m", vendor: "copilot", name: "Model" };
  const global = { domains: { Code: { standard: [model] } }, disabledModels: [], extra: { keep: true } };
  const workspace = { version: 1, mode: "manual", domains: { Code: { easy: [] } }, extra: { keep: true } };
  fs.writeFileSync(settingsFile, JSON.stringify(workspace));
  let inventoryCalls = 0;
  let failInventory = true;
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [
      [MODEL_POLICY_KEY, global],
      [MODEL_POLICY_MODE_KEY, { system: "manual" }],
      [MODEL_CAPABILITIES_KEY, [{ id: model.id, vendor: model.vendor, domain: "Code", difficulty: "standard" }]],
    ],
    modelSelectionFactory: () => {
      inventoryCalls++;
      if (failInventory) throw new Error("offline");
      return [model];
    },
  });
  const input = { domain: "Code", difficulty: "standard" };
  try {
    const panel = harness.settingsPanel.webview;
    assert.match(panel.html, /Routing Matrix Global default/);
    assert.match(panel.html, /value="on" selected/);
    assertRoutingHeader(panel.html, "Global default");
    assert.doesNotMatch(panel.html, /<option value="inherit"/);
    assert.match(panel.html, /Global default: On/);
    assert.match(panel.html, /id="refresh-routing-models"/);
    assert.match(
      panel.html,
      /Live provider inventory unavailable — showing configured models for editing only\./,
    );
    let result = await invokeTool(harness, "aroGetModelPolicy", { input });
    assert.equal(result.inventoryStatus, "unavailable", "default is enabled");
    const before = inventoryCalls;
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "off" });
    result = await invokeTool(harness, "aroGetModelPolicy", { input });
    assert.equal(result.disabled, true);
    assert.equal(result.eligible, false);
    assert.deepEqual(result.candidates, []);
    assert.equal(inventoryCalls, before);
    assert.deepEqual(harness.globalValues.get(MODEL_POLICY_KEY), { ...global, enabled: false });
    assert.deepEqual(harness.globalValues.get(MODEL_POLICY_MODE_KEY), { system: "manual" });

    await panel.receiveMessage({ type: "select", targetType: "workspace" });
    assert.match(panel.html, /value="inherit" selected/);
    assert.match(panel.html, /Workspace effective: Off/);
    assertRoutingHeader(panel.html, "Workspace override");
    assert.match(panel.html, /Workspace effective: Off/);
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "on" });
    assert.deepEqual(JSON.parse(fs.readFileSync(settingsFile)), { ...workspace, enabled: true });
    result = await invokeTool(harness, "aroGetModelPolicy", { input });
    assert.equal(result.inventoryStatus, "unavailable", "workspace on overrides global off");
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "inherit" });
    assert.deepEqual(JSON.parse(fs.readFileSync(settingsFile)), workspace);
    assert.equal((await invokeTool(harness, "aroGetModelPolicy", { input })).disabled, true);

    await panel.receiveMessage({ type: "select", targetType: "global" });
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "on" });
    await panel.receiveMessage({ type: "select", targetType: "workspace" });
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "off" });
    assert.equal((await invokeTool(harness, "aroGetModelPolicy", { input })).disabled, true);
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "inherit" });
    failInventory = false;
    await panel.receiveMessage({ type: "refreshModels" });
    result = await invokeTool(harness, "aroGetModelPolicy", { input });
    assert.equal(result.eligible, true);
    assert.equal(result.modelId, "m");
    assert.deepEqual(JSON.parse(fs.readFileSync(settingsFile)), workspace);
    assert.deepEqual(harness.globalValues.get(MODEL_POLICY_KEY), { ...global, enabled: true });
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "off" });
    await panel.receiveMessage({ type: "save" });
    let savedWorkspace = JSON.parse(fs.readFileSync(settingsFile));
    assert.equal(savedWorkspace.enabled, false);
    assert.equal(savedWorkspace.mode, "manual");
    assert.deepEqual(savedWorkspace.domains, workspace.domains);
    assert.deepEqual(savedWorkspace.extra, workspace.extra);
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "inherit" });
    await panel.receiveMessage({ type: "select", targetType: "global" });
    await panel.receiveMessage({ type: "save" });
    assert.equal(harness.globalValues.get(MODEL_POLICY_KEY).enabled, true);
    assert.equal(harness.globalValues.get(MODEL_POLICY_MODE_KEY).system, "manual");
    assert.deepEqual(harness.globalValues.get(MODEL_POLICY_KEY).extra, global.extra);
    const reloaded = await openModelSettingsHarness({
      workspaceFolders: [{ uri: { fsPath: root } }],
      globalEntries: [...harness.globalValues.entries()],
      models: [model],
    });
    try {
      assert.equal((await invokeTool(reloaded, "aroGetModelPolicy", { input })).modelId, "m");
      await reloaded.settingsPanel.webview.receiveMessage({ type: "select", targetType: "workspace" });
      assert.match(reloaded.settingsPanel.webview.html, /value="inherit" selected/);
    } finally { await reloaded.dispose(); }
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("disabled policy does not hide invalid policy or request errors", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-routing-invalid-"));
  const file = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ version: 1, enabled: "off", domains: { Invalid: {} } }));
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [[MODEL_POLICY_KEY, { enabled: false }]],
    modelSelectionFactory: () => { throw new Error("must not check inventory"); },
  });
  try {
    await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    }), /enabled must be a boolean/);
    await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "invalid", difficulty: "standard" },
    }), /canonical registry/);
    const before = fs.readFileSync(file, "utf8");
    await harness.settingsPanel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await harness.settingsPanel.webview.receiveMessage({ type: "setRoutingEnabled", value: "on" });
    assert.equal(fs.readFileSync(file, "utf8"), before);
    assert.ok(harness.errors.some((message) => message.includes("enabled must be a boolean")));
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("semantically invalid workspace policies are reported and never rewritten", async () => {
  const legacyDomain = { Healthcare: { easy: { id: "legacy", vendor: "copilot" } } };
  const cases = [
    [{ mode: "invalid", domains: legacyDomain }, /mode must be auto or manual/],
    [{ mode: null, domains: legacyDomain }, /mode must be auto or manual/],
    [{ domains: { ...legacyDomain, Code: { easy: { id: "missing-vendor" } } } }, /domains\.Code\.easy/],
    [{ domains: { ...legacyDomain, Code: { standard: [{ id: "ok", vendor: "v" }, null] } } }, /domains\.Code\.standard/],
    [{ domains: { ...legacyDomain, Code: { unexpected: [] } } }, /supported difficulty/],
    [{ domains: { ...legacyDomain, Code: [] } }, /domains\.Code must be an object/],
    [{ domains: [] }, /domains must be an object/],
    [{ disabledModels: [{ id: "missing-vendor" }], domains: legacyDomain }, /disabledModels/],
    [{ disabledModels: "invalid", domains: legacyDomain }, /disabledModels/],
  ];
  for (const [invalid, errorPattern] of cases) {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-routing-invalid-fields-"));
    const file = path.join(root, ".vscode", "aro-model-policy.json");
    fs.mkdirSync(path.dirname(file), { recursive: true });
    const original = ` \r\n${JSON.stringify({ version: 1, ...invalid, extra: { preserve: true } })}\r\n`;
    fs.writeFileSync(file, original);
    const harness = await openModelSettingsHarness({
      workspaceFolders: [{ uri: { fsPath: root, scheme: "file" } }],
      models: [],
    });
    try {
      assert.deepEqual(fs.readFileSync(file), Buffer.from(original), "startup cleanup must not modify invalid policies");
      assert.ok(harness.errors.some((message) => errorPattern.test(message)));
      await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
        input: { domain: "Code", difficulty: "standard" },
      }), errorPattern);
      const panel = harness.settingsPanel.webview;
      await panel.receiveMessage({ type: "select", targetType: "workspace" });
      assert.match(panel.html, /id="routing-enabled" disabled/);
      assert.match(panel.html, /<p class="error" role="alert">/);
      for (const value of ["on", "off", "inherit"]) {
        await panel.receiveMessage({ type: "setRoutingEnabled", value });
        assert.deepEqual(fs.readFileSync(file), Buffer.from(original));
      }
      await panel.receiveMessage({ type: "save" });
      assert.deepEqual(fs.readFileSync(file), Buffer.from(original));
      assert.ok(harness.errors.some((message) =>
        message.includes("Could not change Routing Matrix enablement") && errorPattern.test(message)));
    } finally {
      await harness.dispose();
      fs.rmSync(root, { recursive: true, force: true });
    }
  }
});

test("workspace toggle revalidates externally edited policies and supports valid schema extensions", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-routing-revalidate-"));
  const file = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(file), { recursive: true });
  const valid = {
    version: 1,
    mode: "manual",
    domains: { Code: { easy: { id: "m", vendor: "v", extension: true }, standard: [] } },
    disabledModels: null,
    extensionData: { preserve: true },
  };
  fs.writeFileSync(file, JSON.stringify(valid));
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root, scheme: "file" } }],
    models: [],
  });
  try {
    const panel = harness.settingsPanel.webview;
    await panel.receiveMessage({ type: "select", targetType: "workspace" });
    await panel.receiveMessage({ type: "setRoutingEnabled", value: "off" });
    assert.deepEqual(JSON.parse(fs.readFileSync(file, "utf8")), { ...valid, enabled: false });
    for (const invalid of [
      { ...valid, mode: "invalid" },
      { ...valid, domains: { Code: { easy: [{ id: "bad" }] } } },
      { ...valid, domains: { Unknown: { easy: [] } } },
    ]) {
      const original = `\r\n${JSON.stringify(invalid)}\r\n`;
      fs.writeFileSync(file, original);
      await panel.receiveMessage({ type: "setRoutingEnabled", value: "on" });
      assert.deepEqual(fs.readFileSync(file), Buffer.from(original));
    }
    assert.ok(harness.errors.some((message) => message.includes("not a canonical domain")));
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("workspace settings parse errors are surfaced and never overwritten", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-invalid-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, "{ invalid", "utf8");
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    models: [],
  });

  try {
    assert.ok(harness.errors.some((message) => message.includes("Could not parse workspace model settings")));
    assert.ok(harness.settingsPanel.webview.html.includes('role="alert"'));
    await harness.settingsPanel.webview.receiveMessage({
      type: "select",
      targetType: "workspace",
    });
    await harness.settingsPanel.webview.receiveMessage({ type: "save" });
    await harness.settingsPanel.webview.receiveMessage({ type: "setRoutingEnabled", value: "off" });
    await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    }), /Could not parse workspace model settings/);
    assert.ok(harness.errors.some((message) => message.includes("Could not save model settings")));
    assert.equal(fs.readFileSync(settingsFile, "utf8"), "{ invalid");
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("unsaved multi-root workspaces cannot write workspace policies to an arbitrary folder", async () => {
  const tempRoot = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-policy-multiroot-"));
  const firstFolder = path.join(tempRoot, "first");
  const secondFolder = path.join(tempRoot, "second");
  fs.mkdirSync(firstFolder, { recursive: true });
  fs.mkdirSync(secondFolder, { recursive: true });
  const harness = await openModelSettingsHarness({
    workspaceFolders: [
      { uri: { fsPath: firstFolder } },
      { uri: { fsPath: secondFolder } },
    ],
  });

  try {
    assert.ok(harness.errors.some((message) => message.includes("Save the multi-root workspace file")));
    assert.match(
      harness.settingsPanel.webview.html,
      /<option value="workspace"[^>]*disabled/,
    );
    await harness.settingsPanel.webview.receiveMessage({
      type: "select",
      targetType: "workspace",
    });
    assert.ok(harness.errors.some((message) => message.includes("Save the multi-root workspace file")));
    await assert.rejects(invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    }), /Save the multi-root workspace file/);
    assert.equal(fs.existsSync(path.join(firstFolder, ".vscode")), false);
    assert.equal(fs.existsSync(path.join(secondFolder, ".vscode")), false);
  } finally {
    await harness.dispose();
    fs.rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("clearing the final candidate leaves an explicit empty pool for that difficulty", () => {
  const updated = setModelAssignment({
    easy: { id: "easy", vendor: "copilot", name: "Easy" },
    standard: { id: "standard", vendor: "copilot", name: "Standard" },
    complex: { id: "complex", vendor: "copilot", name: "Complex" },
  }, "standard", null);

  assert.deepEqual(Object.keys(updated), ["easy", "standard", "complex"]);
  const resolved = resolveModelPolicy(normalizeModelPolicy({
    domains: { Code: updated },
  }), {
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(resolved.source, "domain");
  assert.equal(resolved.configured, false);
  assert.deepEqual(resolved.candidates, []);
});

test("Global model modes normalize and resolve with auto default", () => {
  const modes = normalizeModelPolicyModes({
    system: "manual",
    domains: { Code: "auto", Infra: "invalid" },
  });
  assert.deepEqual(modes, {
    system: "manual",
    domains: { Code: "auto" },
  });
  assert.deepEqual(resolveModelPolicyMode(modes, { domain: "Code" }), {
    source: "domain",
    mode: "auto",
  });
  assert.deepEqual(resolveModelPolicyMode(modes, { domain: "Legal" }), {
    source: "system",
    mode: "manual",
  });
  assert.deepEqual(resolveModelPolicyMode({}, { domain: "Legal" }), {
    source: "default",
    mode: "auto",
  });
});

test("Auto resolution filters to declared capabilities, then prefers verified learning", () => {
  const models = [
    { id: "mai-code-2", name: "MAI Code 2", vendor: "copilot" },
    { id: "gpt-small", name: "GPT Small", vendor: "copilot" },
    { id: "unclassified", name: "Unclassified", vendor: "copilot" },
  ];
  const capabilities = [
    { id: "mai-code-2", vendor: "copilot", domain: "Code", difficulty: "standard" },
    { id: "gpt-small", vendor: "copilot", domain: "Code", difficulty: "standard" },
    { id: "unclassified", vendor: "copilot", domain: "Legal", difficulty: "standard" },
  ];
  const learnedHistory = [
    { domain: "Code", difficulty: "standard", requestedModelId: "gpt-small", resolvedModelVerified: true, outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelId: "gpt-small", resolvedModelVerified: true, outcome: "approved" },
  ];

  const learned = resolveAutoModelAssignment({
    history: learnedHistory,
    eligibleModels: models,
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(learned.source, "learned");
  assert.equal(learned.id, "gpt-small");

  const declaredOnly = resolveAutoModelAssignment({
    history: [],
    eligibleModels: models,
    capabilities,
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(declaredOnly.source, "capability");
  assert.equal(declaredOnly.id, "gpt-small");

  assert.equal(resolveAutoModelAssignment({
    history: [],
    eligibleModels: [],
    capabilities,
    domain: "Code",
    difficulty: "standard",
  }).source, "none");
  assert.equal(resolveAutoModelAssignment({
    history: [],
    eligibleModels: models,
    capabilities: [],
    domain: "General",
    difficulty: "standard",
  }).source, "none", "an unclassified model is never a General fallback");
});

test("Auto capability order uses only scores from a shared comparable benchmark", () => {
  const models = [
    { id: "model-a", name: "Alpha", vendor: "provider-a" },
    { id: "model-b", name: "Beta", vendor: "provider-b" },
  ];
  const capabilities = models.map((model) => ({
    id: model.id,
    vendor: model.vendor,
    domain: "Code",
    difficulty: "standard",
  }));
  const sources = [
    { title: "Official benchmark methodology", url: "https://provider.example.com/eval", type: "official" },
    { title: "Independent results", url: "https://benchmarks.example.org/results", type: "independent" },
  ];
  const rankings = [
    {
      id: "model-a",
      vendor: "provider-a",
      domain: "Code",
      difficulty: "standard",
      benchmark: "Coding Tasks",
      version: "2026.1",
      metric: "pass@1",
      scale: "0-100 percent",
      direction: "higher",
      score: 60,
      evidence: "Exact model result from the shared, task-matched benchmark.",
      sources,
    },
    {
      id: "model-b",
      vendor: "provider-b",
      domain: "Code",
      difficulty: "standard",
      benchmark: "Coding Tasks",
      version: "2026.1",
      metric: "pass@1",
      scale: "0-100 percent",
      direction: "higher",
      score: 80,
      evidence: "Exact model result from the shared, task-matched benchmark.",
      sources,
    },
  ];
  const comparable = adaptiveModelRecommendation({
    history: [],
    eligibleModels: models,
    capabilities,
    capabilityRankings: rankings,
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(comparable.rankBasis, "benchmark");
  assert.equal(comparable.recommended.id, "model-b");
  assert.deepEqual(comparable.candidates.map((candidate) => candidate.id), [
    "model-b",
    "model-a",
  ]);
  assert.equal(comparable.candidates[0].capabilityBenchmarkRank, 1);
  assert.equal(comparable.candidates[0].capabilityBenchmark, "Coding Tasks");
  assert.equal(comparable.candidates[0].capabilityBenchmarkMetric, "pass@1");
  const autoAssignment = resolveAutoModelAssignment({
    history: [],
    eligibleModels: models,
    capabilities,
    capabilityRankings: rankings,
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(autoAssignment.id, "model-b");
  assert.deepEqual(autoAssignment.candidates.map((candidate) => candidate.id), [
    "model-b",
    "model-a",
  ]);

  const incomparable = adaptiveModelRecommendation({
    history: [],
    eligibleModels: models,
    capabilities,
    capabilityRankings: rankings.map((ranking, index) => ({
      ...ranking,
      benchmark: `Different benchmark ${index}`,
    })),
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(incomparable.rankBasis, "default");
  assert.deepEqual(incomparable.candidates.map((candidate) => candidate.id), [
    "model-a",
    "model-b",
  ]);
});

test("effective resolution ranks configured candidate pools using declared capabilities", () => {
  const models = [
    { id: "mai-code-2", name: "MAI Code 2", vendor: "copilot" },
    { id: "gpt-small", name: "GPT Small", vendor: "copilot" },
    { id: "override-model", name: "Override model", vendor: "copilot" },
  ];
  const learnedHistory = [
    { domain: "Code", difficulty: "standard", requestedModelId: "gpt-small", resolvedModelVerified: true, outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelId: "gpt-small", resolvedModelVerified: true, outcome: "approved" },
  ];
  const policy = normalizeModelPolicy({
    domains: {
      Code: { standard: { id: "override-model", vendor: "copilot", name: "Override model" } },
    },
  });

  const overridden = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code", difficulty: "standard" },
    history: learnedHistory,
    capabilities: [
      { id: "override-model", vendor: "copilot", domain: "Code", difficulty: "standard" },
    ],
    eligibleModels: models,
  });
  assert.equal(overridden.source, "domain");
  assert.equal(overridden.id, "override-model");

  const auto = resolveEffectiveModelAssignment({
    policy: normalizeModelPolicy({
      domains: { Code: { standard: [{ id: "gpt-small", vendor: "copilot" }] } },
    }),
    target: { domain: "Code", difficulty: "standard" },
    history: learnedHistory,
    capabilities: [
      { id: "gpt-small", vendor: "copilot", domain: "Code", difficulty: "standard" },
    ],
    eligibleModels: models,
  });
  assert.equal(auto.source, "domain");
  assert.equal(auto.rankBasis, "manual");
  assert.equal(auto.id, "gpt-small");

  const fallback = resolveEffectiveModelAssignment({
    policy: normalizeModelPolicy({
      domains: { Code: { standard: [{ id: "mai-code-2", vendor: "copilot" }] } },
    }),
    target: { domain: "Code", difficulty: "standard" },
    history: [],
    capabilities: [
      { id: "mai-code-2", vendor: "copilot", domain: "Code", difficulty: "standard" },
    ],
    eligibleModels: models,
  });
  assert.equal(fallback.source, "domain");
  assert.equal(fallback.rankBasis, "manual");
  assert.equal(fallback.id, "mai-code-2");

  const manualMode = resolveEffectiveModelAssignment({
    policy: normalizeModelPolicy({
      mode: "manual",
    }),
    target: { domain: "Code", difficulty: "standard" },
    history: learnedHistory,
    eligibleModels: models,
  });
  assert.equal(manualMode.source, "none");

  const workspaceManualMode = resolveEffectiveModelAssignment({
    policy: normalizeModelPolicy({
      mode: "auto",
      workspacePolicy: { mode: "manual", domains: {}, disabledModels: null },
    }),
    target: { domain: "Code", difficulty: "standard" },
    history: learnedHistory,
    eligibleModels: models,
  });
  assert.equal(workspaceManualMode.source, "none");
});

test("effective model resolution excludes disallowed explicit and learned models", () => {
  const allowedModel = { id: "mai-code-2", vendor: "copilot", name: "Allowed model" };
  const excludedModel = { id: "gpt-small", vendor: "copilot", name: "Excluded model" };
  const policy = normalizeModelPolicy({
    disabledModels: [{ id: excludedModel.id, vendor: excludedModel.vendor }],
    domains: { Code: { easy: excludedModel } },
  });
  const inventory = [allowedModel, excludedModel];
  const explicit = resolveEffectiveModelAssignment({
    policy,
    target: { domain: "Code", difficulty: "easy" },
    eligibleModels: inventory,
  });
  assert.equal(explicit.source, "none");
  assert.equal(explicit.eligible, false);
  assert.match(explicit.reason, /No eligible model/);

  const automatic = resolveEffectiveModelAssignment({
    policy: normalizeModelPolicy({
      ...policy,
      domains: {
        Code: { standard: [allowedModel, excludedModel] },
      },
    }),
    target: { domain: "Code", difficulty: "standard" },
    history: [
      { domain: "Code", difficulty: "standard", requestedModelId: excludedModel.id, resolvedModelVerified: true, outcome: "approved" },
      { domain: "Code", difficulty: "standard", requestedModelId: excludedModel.id, resolvedModelVerified: true, outcome: "approved" },
    ],
    capabilities: [
      { id: allowedModel.id, vendor: allowedModel.vendor, domain: "Code", difficulty: "standard" },
      { id: excludedModel.id, vendor: excludedModel.vendor, domain: "Code", difficulty: "standard" },
    ],
    eligibleModels: inventory,
  });
  assert.equal(automatic.source, "domain");
  assert.equal(automatic.id, allowedModel.id);
});

test("explicitly disabled Global models reject explicit and learned choices", () => {
  const model = { id: "gpt-small", vendor: "copilot", name: "Detected model" };
  const policy = normalizeModelPolicy({
    domains: { Code: { standard: model } },
    disabledModels: [{ id: model.id, vendor: model.vendor }],
  });
  for (const mode of ["auto", "manual"]) {
    const result = resolveEffectiveModelAssignment({
      policy: { ...policy, mode },
      target: { domain: "Code", difficulty: "standard" },
      history: [
        { domain: "Code", difficulty: "standard", requestedModelId: model.id, resolvedModelVerified: true, outcome: "approved" },
        { domain: "Code", difficulty: "standard", requestedModelId: model.id, resolvedModelVerified: true, outcome: "approved" },
      ],
      eligibleModels: [model],
    });
    assert.equal(result.source, "none");
    assert.equal(result.eligible, false);
    assert.match(result.reason, /No model candidates are configured|No models declare a capability/);
  }
});

test("policy tool does not recommend an enabled model without a declared capability", async () => {
  const detectedModel = { id: "gpt-denied", vendor: "copilot", name: "GPT denied" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_POLICY_KEY, {}]],
    models: [detectedModel],
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.equal(policy.eligible, false);
    assert.equal(policy.modelArgument, undefined);
  } finally {
    await harness.dispose();
  }
});

test("confirmed downrank changes candidate rank but not eligibility and restore undoes it", async () => {
  const first = { id: "rank-first", vendor: "copilot", name: "Alpha" };
  const second = { id: "rank-second", vendor: "copilot", name: "Beta" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [first, second] } },
      }],
      [MODEL_CAPABILITIES_KEY, [first, second].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [first, second],
  });
  try {
    const policyInput = { domain: "Code", difficulty: "standard" };
    const before = await invokeTool(harness, "aroGetModelPolicy", { input: policyInput });
    assert.deepEqual(before.candidates.map((candidate) => candidate.id), [first.id]);
    assert.equal(before.moreCandidatesAvailable, true);

    const preference = {
      action: "downrank",
      scope: "workspace",
      vendor: first.vendor,
      id: first.id,
      domain: "Code",
      difficulty: "standard",
    };
    await assert.rejects(
      harness.tools.get("aroSetModelPreference").invoke({ input: preference }),
      /Confirm the exact model/,
    );
    assert.equal(harness.workspaceValues.has(MODEL_PREFERENCES_KEY), false);

    const saved = await invokeTool(harness, "aroSetModelPreference", {
      input: { ...preference, confirmed: true },
    });
    assert.equal(saved.changed, true);
    assert.match(saved.note, /does not change eligibility or outcome evidence/);
    assert.deepEqual(normalizeModelPreferences(
      harness.workspaceValues.get(MODEL_PREFERENCES_KEY),
    ), [{
      id: first.id,
      vendor: first.vendor,
      domain: "Code",
      difficulty: "standard",
      preference: "downrank",
    }]);

    const downranked = await invokeTool(harness, "aroGetModelPolicy", { input: policyInput });
    assert.deepEqual(downranked.candidates.map((candidate) => candidate.id), [first.id]);
    assert.equal(downranked.eligible, true);
    assert.equal(downranked.moreCandidatesAvailable, true);
    assert.equal(isModelDownranked(
      harness.workspaceValues.get(MODEL_PREFERENCES_KEY),
      first,
      "Code",
      "standard",
    ), true);

    await invokeTool(harness, "aroSetModelPreference", {
      input: { ...preference, action: "restore", confirmed: true },
    });
    const restored = await invokeTool(harness, "aroGetModelPolicy", { input: policyInput });
    assert.deepEqual(restored.candidates.map((candidate) => candidate.id), [first.id]);
    assert.deepEqual(harness.workspaceValues.get(MODEL_PREFERENCES_KEY), []);
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix ranks configured candidates in manual pool order", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-learning-"));
  const modelA = { id: "learned-a", vendor: "copilot", name: "Learned A" };
  const modelB = { id: "learned-b", vendor: "copilot", name: "Learned B" };
  const manualModel = { id: "manual-choice", vendor: "copilot", name: "Manual choice" };
  const globalValues = new Map([
    [MODEL_POLICY_KEY, {
      domains: {
        Code: {
          easy: [modelA, modelB],
          standard: [manualModel],
        },
      },
    }],
    [MODEL_CAPABILITIES_KEY, [
      ...[modelA, modelB].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "easy",
      })),
      {
        id: manualModel.id,
        vendor: manualModel.vendor,
        domain: "Code",
        difficulty: "standard",
      },
    ]],
  ]);
  const workspaceValues = new Map([[
    ROUTING_HISTORY_KEY,
    [
      { domain: "Code", difficulty: "easy", requestedModelId: modelA.id, resolvedModelVerified: true, outcome: "approved" },
      { domain: "Code", difficulty: "easy", requestedModelId: modelA.id, resolvedModelVerified: true, outcome: "approved" },
    ],
  ]]);
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [...globalValues],
    workspaceEntries: [...workspaceValues],
    models: [modelA, modelB, manualModel],
  });
  const cellFor = (html, difficulty) => {
    const card = getRoutingDifficultyCard(html, "Code", difficulty);
    assert.ok(card, `missing Code / ${difficulty} card`);
    return card;
  };
  try {
    const panel = harness.settingsPanel;
    assert.match(cellFor(panel.webview.html, "easy"), /Learned A/);
    assert.match(cellFor(panel.webview.html, "standard"), /Manual choice/);

    const record = harness.tools.get("aroRecordRoutingOutcome");
    for (let index = 0; index < 6; index++) {
      parseLanguageModelToolResult(await record.invoke({
        input: {
          domain: "Code",
          difficulty: "easy",
          requestedModelId: modelB.id,
          resolvedModelVerified: true,
          outcome: "approved",
        }
      }));
    }
    assert.match(cellFor(panel.webview.html, "easy"), /<span class="priority-number">1<\/span>[\s\S]*?<strong>Learned B<\/strong>/);
    assert.doesNotMatch(panel.webview.html, /data-mode="(?:auto|manual)"|apply-recommendation|candidate-order/);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }

});

test("Routing Matrix move ranks exact candidates and rejects invalid cross-cell moves", async () => {
  const first = { id: "move-first", vendor: "vendor-a", name: "Move first" };
  const second = { id: "move-second", vendor: "vendor-b", name: "Move second" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { standard: [first, second] } },
    }]],
    models: [first, second],
  });
  try {
    const panel = harness.settingsPanel;
    const standardCell = getRoutingDifficultyCard(panel.webview.html, "Code", "standard");
    assert.match(standardCell, /draggable="true"/);
    assert.match(standardCell, /Move Move first down/);
    assert.match(standardCell, /Move Move second up/);

    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "move",
      scope: "global",
      sourceDomain: "Code",
      sourceDifficulty: "standard",
      domain: "Code",
      difficulty: "standard",
      model: { id: second.id, vendor: second.vendor },
      fromIndex: 1,
      toIndex: 0,
    });
    await panel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY))
        .domains.Code.standard.map(({ vendor, id }) => ({ vendor, id })),
      [
        { vendor: second.vendor, id: second.id },
        { vendor: first.vendor, id: first.id },
      ],
    );

    const beforeInvalid = JSON.stringify(harness.globalValues.get(MODEL_POLICY_KEY));
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "move",
      scope: "global",
      sourceDomain: "Code",
      sourceDifficulty: "standard",
      domain: "Code",
      difficulty: "easy",
      model: { id: second.id, vendor: second.vendor },
      fromIndex: 0,
      toIndex: 1,
    });
    await panel.webview.receiveMessage({ type: "save" });
    assert.equal(JSON.stringify(harness.globalValues.get(MODEL_POLICY_KEY)), beforeInvalid);
  } finally {
    await harness.dispose();
  }
});

test("Workspace inherited pool edit uses saved Global rank instead of unsaved Global draft", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-inherited-global-rank-"));
  const first = { id: "saved-first", vendor: "vendor-a", name: "Saved first" };
  const second = { id: "unsaved-first", vendor: "vendor-b", name: "Unsaved first" };
  const added = { id: "workspace-added", vendor: "vendor-c", name: "Workspace added" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { standard: [first, second] } },
    }]],
    models: [first, second, added],
  });
  try {
    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "move",
      scope: "global",
      sourceDomain: "Code",
      sourceDifficulty: "standard",
      domain: "Code",
      difficulty: "standard",
      model: { id: second.id, vendor: second.vendor },
      fromIndex: 1,
      toIndex: 0,
    });

    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "standard",
      model: { id: added.id, vendor: added.vendor },
    });

    const standardCell = getRoutingDifficultyCard(panel.webview.html, "Code", "standard");
    const displayedOrder = standardCell.match(
      /<ol class="priority-list">([\s\S]*?)<\/ol>/,
    )?.[1];
    assert.ok(displayedOrder.indexOf("Saved first") < displayedOrder.indexOf("Unsaved first"));
    assert.doesNotMatch(displayedOrder, /Unsaved first[\s\S]*Saved first/);
    assert.ok(displayedOrder.indexOf("Unsaved first") < displayedOrder.indexOf("Workspace added"));

    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspace = JSON.parse(fs.readFileSync(
      path.join(root, ".vscode", "aro-model-policy.json"),
      "utf8",
    ));
    assert.deepEqual(
      savedWorkspace.domains.Code.standard.map(({ vendor, id }) => ({ vendor, id })),
      [
        { vendor: first.vendor, id: first.id },
        { vendor: second.vendor, id: second.id },
        { vendor: added.vendor, id: added.id },
      ],
    );
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Routing Matrix add and remove edit pool membership without exposing manual ordering", async () => {
  const first = { id: "first-choice", vendor: "vendor-a", name: "First choice" };
  const second = { id: "second-choice", vendor: "vendor-b", name: "Second choice" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { standard: [first] } },
    }]],
    models: [first, second],
  });
  try {
    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "standard",
      model: { id: second.id, vendor: second.vendor },
    });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "remove",
      domain: "Code",
      difficulty: "standard",
      model: { id: first.id, vendor: first.vendor },
    });
    await panel.webview.receiveMessage({ type: "save" });

    assert.deepEqual(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY))
        .domains.Code.standard.map(({ vendor, id }) => ({ vendor, id })),
      [
        { vendor: second.vendor, id: second.id },
      ],
    );
    assert.doesNotMatch(panel.webview.html, /data-mode="(?:auto|manual)"|candidate-order|apply-recommendation/);

    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "remove",
      domain: "Code",
      difficulty: "standard",
      model: { id: second.id, vendor: second.vendor },
    });
    await panel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY))
        .domains.Code.standard,
      [],
      "removing the last member persists an explicit empty pool",
    );
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix derives an unsaved Auto pool from matching Model Capabilities", async () => {
  const model = { id: "capability-default", vendor: "copilot", name: "Capability default" };
  const harness = await openModelSettingsHarness({
    globalEntries: [[MODEL_CAPABILITIES_KEY, [{
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    }]]],
    models: [model],
  });
  try {
    const standardCell = getRoutingDifficultyCard(
      harness.settingsPanel.webview.html,
      "Code",
      "standard",
    );
    assert.ok(standardCell, "expected a Standard policy cell");
    assert.match(standardCell, /Derived from Model Capabilities/);
    assert.match(standardCell, /<strong>Capability default<\/strong>/);
    assert.doesNotMatch(standardCell, /No candidates in this pool/);
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix displays only pool members in default rank with low confidence", async () => {
  const firstModel = { id: "auto-first", vendor: "copilot", name: "Alpha model" };
  const secondModel = { id: "auto-second", vendor: "copilot", name: "Beta model" };
  const undeclaredModel = { id: "auto-undeclared", vendor: "copilot", name: "Undeclared model" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [firstModel, secondModel, undeclaredModel] } },
      }],
      [MODEL_CAPABILITIES_KEY, [firstModel, secondModel].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [firstModel, secondModel, undeclaredModel],
  });
  try {
    const standardCell = getRoutingDifficultyCard(
      harness.settingsPanel.webview.html,
      "Code",
      "standard",
    );
    assert.ok(standardCell, "expected a Standard policy cell");
    assert.match(standardCell, /Manual pool rank/);
    assert.match(standardCell, /<strong>Alpha model<\/strong>/);
    const displayedOrder = standardCell.match(
      /<ol class="priority-list">([\s\S]*?)<\/ol>/,
    )?.[1];
    assert.ok(displayedOrder, "expected Auto candidate list");
    assert.ok(displayedOrder.indexOf("Alpha model") < displayedOrder.indexOf("Beta model"),
      "default ordering is displayed as a rank, not a configured fallback sequence");
    assert.match(displayedOrder, /Undeclared model[\s\S]*Capability not declared/);
    assert.doesNotMatch(displayedOrder, /candidate-order|Auto alternative/);
    assert.doesNotMatch(harness.settingsPanel.webview.html, /data-mode="(?:auto|manual)"|apply-recommendation/);
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix ranks only configured candidates and keeps ineligible pool members visible", async () => {
  const firstModel = { id: "preferred-model", vendor: "copilot", name: "Preferred model" };
  const secondModel = { id: "capable-alternative", vendor: "vendor-b", name: "Capable alternative" };
  const undeclaredModel = { id: "not-capable", vendor: "vendor-c", name: "Not capable" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [firstModel, secondModel, undeclaredModel] } },
      }],
      [MODEL_CAPABILITIES_KEY, [firstModel, secondModel].map((model) => ({
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }))],
    ],
    models: [firstModel, secondModel, undeclaredModel],
  });
  try {
    const policy = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "standard" },
    });
    assert.deepEqual(policy.candidates.map(({ vendor, id }) => ({ vendor, id })), [
      { vendor: firstModel.vendor, id: firstModel.id },
    ]);
    assert.equal(policy.moreCandidatesAvailable, true);

    const fallback = await invokeTool(harness, "aroGetModelPolicy", {
      input: {
        domain: "Code",
        difficulty: "standard",
        excludeModels: [{ vendor: secondModel.vendor, id: secondModel.id }],
      },
    });
    assert.deepEqual(fallback.candidates.map(({ vendor, id }) => ({ vendor, id })), [
      { vendor: firstModel.vendor, id: firstModel.id },
    ]);
    assert.equal(fallback.moreCandidatesAvailable, false);

    const standardCell = getRoutingDifficultyCard(
      harness.settingsPanel.webview.html,
      "Code",
      "standard",
    );
    assert.match(standardCell, /Manual pool rank/);
    const displayedOrder = standardCell.match(
      /<ol class="priority-list">([\s\S]*?)<\/ol>/,
    )?.[1];
    assert.ok(displayedOrder.indexOf("Preferred model")
      < displayedOrder.indexOf("Capable alternative"));
    assert.match(displayedOrder, /Not capable[\s\S]*Capability not declared/);
    assert.doesNotMatch(displayedOrder, /Auto alternative/);
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix does not mark custom endpoint pool members as agent-invocation unverified", async () => {
  const model = { id: "endpoint-model", vendor: "customendpoint", name: "Endpoint model" };
  const harness = await openModelSettingsHarness({
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [model] } },
      }],
      [MODEL_CAPABILITIES_KEY, [{
        id: model.id,
        vendor: model.vendor,
        domain: "Code",
        difficulty: "standard",
      }]],
    ],
    models: [model],
  });
  try {
    const standardCell = getRoutingDifficultyCard(
      harness.settingsPanel.webview.html,
      "Code",
      "standard",
    );
    assert.ok(standardCell, "expected a Standard policy cell");
    assert.doesNotMatch(standardCell, /Agent invocation unverified/);
    assert.match(standardCell, /Endpoint model/);
  } finally {
    await harness.dispose();
  }
});

test("equivalent verified quality prefers lower input cost", () => {
  const models = [
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", vendor: "copilot" },
    { id: "mai-code-2", name: "MAI Code 2", vendor: "copilot" },
  ];
  const history = [
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "claude-opus-5-5", resolvedModelVerified: true, outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "claude-opus-5-5", resolvedModelVerified: true, outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "mai-code-2", resolvedModelVerified: true, outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "mai-code-2", resolvedModelVerified: true, outcome: "approved" },
  ];
  const result = adaptiveModelRecommendation({
    history,
    eligibleModels: models,
    capabilities: models.map((model) => ({
      id: model.id,
      vendor: model.vendor,
      domain: "Code",
      difficulty: "standard",
    })),
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(result.mode, "learned");
  assert.equal(result.recommended.id, "mai-code-2");
  assert.equal(getModelInputCost(models[0]), 4);
  assert.equal(getModelInputCost(models[1]), 0.5);
});

test("resolveModelCostProfile extracts live top-level and nested cost fields defensively", () => {
  const topLevel = resolveModelCostProfile({
    id: "live-model",
    vendor: "provider",
    inputCost: 1.25,
    outputCost: "2.5",
    cacheReadCost: 0.125,
    cacheWriteCost: 0.25,
    longContextCost: 3,
  });
  assert.deepEqual(topLevel, {
    input: 1.25,
    output: 2.5,
    cacheRead: 0.125,
    cacheWrite: 0.25,
    longContext: 3,
  });

  const nested = resolveModelCostProfile({
    id: "nested-model",
    vendor: "provider",
    pricing: {
      input: 4,
      output: { credits: 5 },
      cacheRead: 0.5,
      cacheWrite: 0.75,
      longContext: 6,
    },
  });
  assert.equal(nested.input, 4);
  assert.equal(nested.output, 5);
  assert.equal(nested.cacheRead, 0.5);
  assert.equal(nested.cacheWrite, 0.75);
  assert.equal(nested.longContext, 6);

  const unknown = resolveModelCostProfile({
    id: "unknown-model",
    vendor: "provider",
    inputCost: -1,
  });
  assert.equal(unknown.input, null);
  assert.equal(unknown.output, null);
  assert.equal(unknown.cacheRead, null);
  assert.equal(unknown.cacheWrite, null);
  assert.equal(unknown.longContext, null);
});

test("resolveModelCostProfile uses only the known input snapshot and keeps custom endpoints unknown", () => {
  assert.equal(resolveModelCostProfile({ id: "claude-haiku-5-5", vendor: "copilot" }).input, 0.10);
  assert.equal(resolveModelCostProfile({ id: "unknown-model", vendor: "provider" }).input, null);

  const custom = resolveModelCostProfile({
    id: "claude-haiku-5-5",
    vendor: "customendpoint",
  });
  assert.equal(custom.input, null);
  assert.equal(custom.output, null);
  assert.equal(custom.cacheRead, null);
  assert.equal(custom.cacheWrite, null);
  assert.equal(custom.longContext, null);
});

test("Model Capabilities webview displays separated Credits per 1M cost columns", async () => {
  const harness = await openModelSettingsHarness({
    models: [
      {
        id: "model-priced",
        vendor: "provider-a",
        name: "Priced Model",
        inputCost: 1,
        outputCost: 2,
        cacheReadCost: 0.25,
        cacheWriteCost: 0.5,
        longContextCost: 3,
      },
      {
        id: "model-unpriced",
        vendor: "provider-a",
        name: "Unpriced Model",
      },
    ],
  });
  try {
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    const html = harness.settingsPanel.webview.html;
    assert.match(html, /Credits \/ 1M/);
    assert.match(html, /<small>Input<\/small>/);
    assert.match(html, /<small>Output<\/small>/);
    assert.match(html, /<small>Cache read<\/small>/);
    assert.match(html, /<small>Cache write<\/small>/);
    assert.match(html, /<small>Long context<\/small>/);
    assert.match(html, /class="cost-value cost-input">1<\/span>/);
    assert.match(html, /class="cost-value cost-output">2<\/span>/);
    assert.match(html, /class="cost-value cost-cache-read">[^<]*<\/span>/);
    assert.match(html, /class="cost-value cost-cache-write">[^<]*<\/span>/);
    assert.match(html, /class="cost-value cost-long-context">[^<]*<\/span>/);
  } finally {
    await harness.dispose();
  }
});

test("existing model-policy taxonomy contains General as a domain, not an Auto fallback", () => {
  assert.ok(MODEL_POLICY_DOMAINS.includes("General"));
  assert.ok(MODEL_POLICY_DOMAINS.includes("Code"));
  assert.equal(typeof MODEL_POLICY_DOMAINS[0], "string");
});

test("agent ids and names are derived from contributed agent files", () => {
  assert.equal(getAgentId("./agents/GeneralCodingSpecialist.agent.md"), "GeneralCodingSpecialist");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.agent.md"), "test");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.md"), "test");
  assert.equal(getAgentDisplayName("General Coding Specialist", "GeneralCodingSpecialist"), "General Coding Specialist");
  assert.equal(getAgentDisplayName("Next.js Specialist", "NextJsSpecialist"), "Next.js Specialist");
  assert.equal(getAgentDisplayName("Aro", "Aro"), "Aro");
  assert.equal(
    parseAgentName("---\nname: \"General Coding Specialist\"\n---\nInstructions", "fallback"),
    "General Coding Specialist",
  );
  assert.equal(parseAgentName("No frontmatter", "fallback"), "fallback");
});

test("renamed agent ids migrate disabled state and catalog entries", () => {
  assert.deepEqual(
    migrateAgentIds(["CodeGeneralist", "Generalist", "InfraKubernetesEngineer", "KubernetesEngineer", "CustomAgent"]),
    ["GeneralCodingSpecialist", "KubernetesSpecialist", "CustomAgent"],
  );
  assert.deepEqual(
    migrateAgentIds(["CodeGeneralist", "Generalist"]),
    ["GeneralCodingSpecialist"],
  );
  assert.deepEqual(
    migrateAgentCatalog({
      CodeGeneralist: { domain: "Code" },
      Generalist: { domain: "Existing" },
      InfraKubernetesEngineer: { domain: "Kubernetes" },
      KubernetesEngineer: { domain: "Kubernetes legacy" },
    }),
    {
      GeneralCodingSpecialist: { domain: "Existing" },
      KubernetesSpecialist: { domain: "Kubernetes legacy" },
    },
  );
});

test("agents are grouped by domain with Aro kept separate", () => {
  const agent = (id, name, domain) => ({ id, name, domain, enabled: true });
  const groups = groupAgentsByDomain([
    agent("Aro", "Aro", "Orchestrator"),
    agent("GeneralCodingSpecialist", "General Coding Specialist", "Software"),
    agent("KubernetesSpecialist", "Kubernetes Specialist", "Cloud Native"),
  ]);

  assert.deepEqual(groups.orchestrator.map((item) => item.id), ["Aro"]);
  const software = groups.domains.find((group) => group.name === "Software");
  const cloudNative = groups.domains.find((group) => group.name === "Cloud Native");
  assert.deepEqual(software.members.map((item) => item.id), ["GeneralCodingSpecialist"]);
  assert.deepEqual(cloudNative.members.map((item) => item.id), ["KubernetesSpecialist"]);
  assert.equal(groups.domains.some((group) => group.name === "Business"), false);
  assert.equal(getDisabledContextKey("Aro"), "aroMgmt.agentDisabled.Aro");
});

test("agents are grouped by provider with stable provider names", () => {
  const groups = groupAgentsByProvider([
    { id: "Aro", name: "Aro", provider: "Aro Management for Copilot", sourceType: "Copilot plugin", plugin: "aro-mgmt" },
    { id: "GeneralCodingSpecialist", name: "General Coding Specialist", provider: "Aro Agents for Copilot", sourceType: "Copilot plugin", plugin: "aro-agents" },
    { id: "WorkspaceAgent", name: "Workspace Agent", provenance: "Workspace agent" },
    { id: "UserAgent", name: "User Agent", provenance: "User agent" },
  ]);

  assert.deepEqual(groups.map((group) => group.name), [
    "aro-agents",
    "aro-mgmt",
    "Workspace",
    "User",
  ]);
  assert.deepEqual(groups[0].members.map((item) => item.id), ["GeneralCodingSpecialist"]);
  assert.deepEqual(groups[1].members.map((item) => item.id), ["Aro"]);
  assert.deepEqual(groups[2].members.map((item) => item.id), ["WorkspaceAgent"]);
  assert.deepEqual(groups[3].members.map((item) => item.id), ["UserAgent"]);
  assert.deepEqual(groups.map((group) => group.sourceType), [
    "Plugin",
    "Plugin",
    "Workspace",
    "User",
  ]);
});

test("extension provider names come from the plugin manifest", () => {
  assert.equal(
    getExtensionProviderName(
      { packageJSON: { displayName: "Example Agents", name: "example-agents" } },
      "Example.example-agents",
    ),
    "Example Agents",
  );
  assert.equal(
    getExtensionProviderName(
      { packageJSON: { name: "fallback-plugin-name" } },
      "Example.fallback",
    ),
    "fallback-plugin-name",
  );
});

test("getAgents combines Management agents with workers and keeps Aro enabled", () => {
  const agentsDir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-workers-"));
  const managementDir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-management-"));
  const thirdPartyDir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-third-party-"));
  try {
    fs.mkdirSync(path.join(agentsDir, "agents"));
    fs.mkdirSync(path.join(managementDir, "agents"));
    fs.mkdirSync(path.join(thirdPartyDir, "agents"));
    fs.writeFileSync(path.join(managementDir, "agents", "Aro.agent.md"), "---\nname: Aro\n---\n");
    fs.writeFileSync(path.join(managementDir, "agents", "QualityJudge.agent.md"), "---\nname: Aro · Quality Judge\n---\n");
    fs.writeFileSync(
      path.join(agentsDir, "agents", "GeneralCodingSpecialist.agent.md"),
      "---\nname: Aro · General Coding Specialist\n---\n",
    );
    fs.writeFileSync(
      path.join(thirdPartyDir, "agents", "ThirdParty.agent.md"),
      "---\nname: Third Party Specialist\n---\n",
    );
    const makeExtension = (extensionPath, chatAgents, displayName) => ({
      extensionPath,
      packageJSON: { displayName, contributes: { chatAgents } },
    });
    const vscode = {
      extensions: {
        all: [
          {
            id: "Example.third-party-plugin",
            extensionPath: thirdPartyDir,
            packageJSON: {
              displayName: "Third Party Plugin",
              contributes: {
                chatAgents: [{ path: "./agents/ThirdParty.agent.md" }],
              },
            },
          },
          {
            id: "Example.specialist-extension",
            extensionPath: agentsDir,
            packageJSON: {
              displayName: "Specialist Extension",
              contributes: {
                chatAgents: [
                  { path: "./agents/GeneralCodingSpecialist.agent.md" },
                ],
              },
            },
          },
        ],
        getExtension(id) {
          if (id === MANAGEMENT_EXTENSION_ID) {
            return makeExtension(managementDir, [
              { path: "./agents/Aro.agent.md" },
              { path: "./agents/QualityJudge.agent.md" },
            ], "Aro Management for Copilot");
          }
          return undefined;
        },
      },
    };

    const agents = getAgents(vscode, ["Aro", "QualityJudge", "GeneralCodingSpecialist"]);
    const aro = agents.find((agent) => agent.id === "Aro");
    const judge = agents.find((agent) => agent.id === "QualityJudge");
    const worker = agents.find((agent) => agent.id === "GeneralCodingSpecialist");
    const thirdParty = agents.find((agent) => agent.id === "ThirdParty");
    assert.equal(aro.enabled, true);
    assert.equal(aro.domain, "Orchestrator");
    assert.equal(aro.provider, "Aro Management for Copilot");
    assert.equal(judge.enabled, false);
    assert.equal(judge.domain, "Orchestrator");
    assert.equal(worker.enabled, false);
    assert.equal(worker.domain, "Miscellaneous");
    assert.equal(worker.provider, "Specialist Extension");
    assert.equal(thirdParty.provider, "Third Party Plugin");
  } finally {
    fs.rmSync(agentsDir, { recursive: true, force: true });
    fs.rmSync(managementDir, { recursive: true, force: true });
    fs.rmSync(thirdPartyDir, { recursive: true, force: true });
  }
});

test("getAgents discovers Copilot Native plugin agents", () => {
  const copilotHome = fs.mkdtempSync(path.join(os.tmpdir(), "aro-native-plugins-"));
  const pluginRoot = path.join(
    copilotHome,
    "installed-plugins",
    "aro-plugins",
    "aro-agents",
  );
  const agentsRoot = path.join(pluginRoot, "com.github.copilot", "agents");
  const userAgentsRoot = path.join(copilotHome, "agents");
  try {
    fs.mkdirSync(agentsRoot, { recursive: true });
    fs.mkdirSync(userAgentsRoot, { recursive: true });
    fs.writeFileSync(
      path.join(pluginRoot, "plugin.json"),
      JSON.stringify({ name: "aro-agents" }),
    );
    fs.writeFileSync(
      path.join(agentsRoot, "GeneralCodingSpecialist.agent.md"),
      "---\nname: Aro · General Coding Specialist\n---\n",
    );
    fs.writeFileSync(
      path.join(userAgentsRoot, "GeneralCodingSpecialist.agent.md"),
      "---\nname: Mirrored user agent\n---\n",
    );

    const agents = getAgents({
      extensions: { all: [], getExtension: () => undefined },
      workspace: { workspaceFolders: [] },
    }, [], copilotHome);

    const worker = agents.find(
      (agent) => agent.id === "GeneralCodingSpecialist",
    );
    assert.ok(worker);
    assert.equal(worker.provider, "aro-agents");
    assert.equal(worker.provenance, "Copilot plugin (aro-plugins)");
    assert.equal(worker.sourceType, "Copilot plugin");
    assert.equal(worker.marketplace, "aro-plugins");
    assert.equal(worker.plugin, "aro-agents");
    assert.equal(worker.providerDisplay, "aro-plugins");
    assert.equal(worker.runtimeStatus, "Installed");
    assert.equal(worker.manageable, false);
  } finally {
    fs.rmSync(copilotHome, { recursive: true, force: true });
  }
});

test("Copilot plugin service states come only from readable native manifests", () => {
  const copilotHome = fs.mkdtempSync(path.join(process.cwd(), ".aro-plugin-state-"));
  const installedRoot = path.join(copilotHome, "installed-plugins");
  const marketplaceRoot = path.join(installedRoot, "aro-plugins");
  try {
    assert.equal(getCopilotPluginStateReason("Missing"), "Plugin not installed");
    assert.equal(getCopilotPluginStateReason("Unknown"), "Plugin state could not be verified");
    assert.equal(getCopilotPluginStateReason("Installed"), null);
    assert.deepEqual(getCopilotPluginInstallationStates(
      ["aro-agents", "aro-skills"],
      copilotHome,
    ), {
      "aro-agents": "Unknown",
      "aro-skills": "Unknown",
    });

    fs.mkdirSync(marketplaceRoot, { recursive: true });
    assert.deepEqual(getCopilotPluginInstallationStates(
      ["aro-agents", "aro-skills"],
      copilotHome,
    ), {
      "aro-agents": "Missing",
      "aro-skills": "Missing",
    });

    const agentsRoot = path.join(marketplaceRoot, "aro-agents");
    fs.mkdirSync(agentsRoot);
    fs.writeFileSync(
      path.join(agentsRoot, "plugin.json"),
      JSON.stringify({ name: "aro-agents" }),
    );
    assert.deepEqual(getCopilotPluginInstallationStates(
      ["aro-agents", "aro-skills"],
      copilotHome,
    ), {
      "aro-agents": "Installed",
      "aro-skills": "Missing",
    });

    fs.writeFileSync(path.join(agentsRoot, "plugin.json"), "{ invalid");
    assert.deepEqual(getCopilotPluginInstallationStates(
      ["aro-agents", "aro-skills"],
      copilotHome,
    ), {
      "aro-agents": "Unknown",
      "aro-skills": "Unknown",
    });
  } finally {
    fs.rmSync(copilotHome, { recursive: true, force: true });
  }
});

test("discoverCopilotPluginAgents handles _direct marketplace", () => {
  const copilotHome = path.join(os.tmpdir(), "aro-direct-marketplace-" + Date.now());
  const pluginRoot = path.join(copilotHome, "installed-plugins", "_direct", "my-custom-plugin");
  const agentsRoot = path.join(pluginRoot, "com.github.copilot", "agents");

  try {
    fs.mkdirSync(agentsRoot, { recursive: true });
    fs.writeFileSync(
      path.join(pluginRoot, "plugin.json"),
      JSON.stringify({ name: "my-custom-plugin" }),
    );
    fs.writeFileSync(
      path.join(agentsRoot, "CustomAgent.agent.md"),
      "---\nname: Custom Agent\n---\n",
    );

    const agentsById = new Map();
    const { discoverCopilotPluginAgents } = require("../src/agentManager");
    discoverCopilotPluginAgents(agentsById, [], copilotHome);

    const agent = agentsById.get("CustomAgent");
    assert.ok(agent);
    assert.equal(agent.provider, "my-custom-plugin");
    assert.equal(agent.provenance, "Copilot plugin (_direct)");
    assert.equal(agent.sourceType, "Copilot plugin");
    assert.equal(agent.marketplace, "_direct");
    assert.equal(agent.plugin, "my-custom-plugin");
    assert.equal(agent.providerDisplay, "_direct");
    assert.equal(agent.runtimeStatus, "Installed");
    assert.equal(agent.manageable, false);
  } finally {
    fs.rmSync(copilotHome, { recursive: true, force: true });
  }
});

test("Model Capabilities enables models and preserves disabled Routing Matrix assignments", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-model-eligibility-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  const restricted = { id: "restricted", vendor: "copilot", name: "Restricted model" };
  const allowed = { id: "allowed", vendor: "copilot", name: "Allowed model" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { easy: restricted } },
    }]],
    models: [restricted, allowed],
  });

  try {
    const panel = harness.settingsPanel;
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(panel.webview.html, /<h1>Capabilities<\/h1>/);
    assert.equal(panel.title, "Model Capabilities");
    assert.doesNotMatch(panel.webview.html, /Model Policy destinations|<h1>Model Policy<\/h1>/);
    assert.match(panel.webview.html, /provider-group/);
    assert.doesNotMatch(panel.webview.html, /class="difficulty-card"/);
    assert.doesNotMatch(panel.webview.html, /Eligible Models/,
      "there is no separate Eligible Models page or tab");
    assert.match(panel.webview.html, /data-model-id="restricted"[^>]*checked/);
    assert.match(panel.webview.html, /data-model-id="allowed"[^>]*checked/);

    await harness.commands.get("aro-mgmt.openModelSettings")();
    assert.match(panel.webview.html, /<h1>Routing Matrix<\/h1>/);
    assert.equal(panel.title, "Routing Matrix");
    assert.doesNotMatch(panel.webview.html, /Model Policy destinations|<h1>Model Policy<\/h1>/);
    assert.match(panel.webview.html, /<section class="difficulty-card"/);
    assert.doesNotMatch(panel.webview.html, /<fieldset class="provider-group">/);
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: restricted.id,
      vendor: restricted.vendor,
      enabled: false,
    });
    assert.match(panel.webview.html, /assignment refers to a disabled or unavailable model/);
    assert.doesNotMatch(panel.webview.html, /id="save" disabled/);
    assert.equal(
      harness.globalValues.get(MODEL_POLICY_KEY).domains.Code.easy.id,
      restricted.id,
      "staging an enablement change must not mutate the saved assignment",
    );

    await panel.webview.receiveMessage({ type: "save" });
    const savedGlobal = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    assert.equal(savedGlobal.domains.Code.easy[0].id, restricted.id,
      "saving enablement must leave the saved matrix assignment untouched");
    assert.deepEqual(savedGlobal.disabledModels, [
      { id: restricted.id, vendor: restricted.vendor },
    ]);

    await harness.commands.get("aro-mgmt.openModelSettings")();
    assert.match(panel.webview.html, /<strong>Restricted model<\/strong><span>copilot · Disabled · Disabled/);
    assert.match(panel.webview.html, /assignment refers to a disabled or unavailable model/);
    assert.doesNotMatch(panel.webview.html, /<option value="copilot\/restricted"/,
      "disabled models must not appear among new Routing Matrix choices");
    const resolved = await invokeTool(harness, "aroGetModelPolicy", {
      input: { domain: "Code", difficulty: "easy" },
    });
    assert.equal(resolved.configured, false);
    assert.equal(resolved.eligible, false);
    assert.match(resolved.reason, /No eligible model/);

    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(panel.webview.html, /Use Global enabled models/);
    await panel.webview.receiveMessage({ type: "setEnablementMode", mode: "restrict" });
    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: allowed.id,
      vendor: allowed.vendor,
      enabled: false,
    });
    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspace = normalizeWorkspaceModelPolicy(
      JSON.parse(fs.readFileSync(settingsFile, "utf8")),
    );
    assert.deepEqual(savedWorkspace.disabledModels, [
      { id: allowed.id, vendor: allowed.vendor },
    ]);
    assert.deepEqual(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).disabledModels,
      [{ id: restricted.id, vendor: restricted.vendor }],
      "Workspace enablement must not overwrite Global enablement",
    );

    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: restricted.id,
      vendor: restricted.vendor,
      enabled: true,
    });
    await panel.webview.receiveMessage({ type: "save" });
    assert.deepEqual(
      JSON.parse(fs.readFileSync(settingsFile, "utf8")).disabledModels,
      [{ id: allowed.id, vendor: allowed.vendor }],
      "Workspace cannot enable a model disabled Globally",
    );
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Model Settings surfaces empty and failed model inventory without treating it as permission", async () => {
  const emptyHarness = await openModelSettingsHarness({
    isolateAgentDiscovery: true,
    models: [],
  });

  test("Model Capabilities reject missing provider identity as malformed inventory", async () => {
    const modelWithoutProvider = {
      id: "providerless-id",
      name: "OpenAI GPT by name only",
    };
    const harness = await openModelSettingsHarness({
      isolateAgentDiscovery: true,
      models: [modelWithoutProvider],
    });
    try {
      await harness.commands.get("aro-mgmt.openModelCapabilities")();
      assert.match(
        harness.settingsPanel.webview.html,
        /Could not load detected models: The VS Code Chat model inventory contains a malformed model identity/,
      );
      assert.equal(harness.workspaceValues.has(MODEL_INVENTORY_SNAPSHOT_KEY), false);
    } finally {
      await harness.dispose();
    }
  });
  const failedHarness = await openModelSettingsHarness({
    isolateAgentDiscovery: true,
    modelSelectionPromise: Promise.reject(new Error("inventory unavailable")),
  });

  try {
    assert.match(emptyHarness.settingsPanel.webview.html, /No detected chat models/);
    assert.match(failedHarness.settingsPanel.webview.html, /Could not load detected models: inventory unavailable/);
    await emptyHarness.commands.get("aro-mgmt.openModelCapabilities")();
    await failedHarness.commands.get("aro-mgmt.openModelCapabilities")();
    assert.match(emptyHarness.settingsPanel.webview.html, /No detected chat models/);
    assert.doesNotMatch(emptyHarness.settingsPanel.webview.html, /<input type="checkbox" data-enabled-model/);
    assert.match(failedHarness.settingsPanel.webview.html, /Could not load detected models: inventory unavailable/);
    assert.match(failedHarness.settingsPanel.webview.html, /id="refresh-models"/);
    assert.doesNotMatch(failedHarness.settingsPanel.webview.html, /<input type="checkbox" data-enabled-model/);
    assert.match(failedHarness.settingsPanel.webview.html, /id="save" disabled/);
  } finally {
    await emptyHarness.dispose();
    await failedHarness.dispose();
  }
});

test("Workspace model disablement preserves inherited Global assignments as unavailable", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-workspace-eligibility-conflict-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  const inherited = { id: "inherited-global", vendor: "copilot", name: "Inherited Global" };
  const workspaceChoice = { id: "workspace-choice", vendor: "copilot", name: "Workspace choice" };
  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    globalEntries: [[MODEL_POLICY_KEY, {
      domains: { Code: { standard: inherited } },
    }]],
    models: [inherited, workspaceChoice],
  });

  try {
    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    await harness.commands.get("aro-mgmt.openModelCapabilities")();
    await panel.webview.receiveMessage({ type: "setEnablementMode", mode: "restrict" });
    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: inherited.id,
      vendor: inherited.vendor,
      enabled: false,
    });
    assert.match(panel.webview.html, /assignment refers to a disabled or unavailable model/);
    assert.match(panel.webview.html, /inherited Global/i);
    assert.doesNotMatch(panel.webview.html, /id="save" disabled/);
    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspaceBeforeMatrix = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    assert.deepEqual(savedWorkspaceBeforeMatrix.domains, {},
      "saving enablement must not copy or rewrite inherited matrix assignments");
    assert.equal(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).domains.Code.standard[0].id,
      inherited.id,
    );

    await harness.commands.get("aro-mgmt.openModelSettings")();
    assert.match(panel.webview.html, /Inherited Global pool/);
    assert.match(panel.webview.html, /<strong>Inherited Global<\/strong><span>copilot · Disabled · Disabled/);
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "remove",
      domain: "Code",
      difficulty: "standard",
      model: { id: inherited.id, vendor: inherited.vendor },
    });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "standard",
      model: { id: workspaceChoice.id, vendor: workspaceChoice.vendor },
    });
    assert.doesNotMatch(panel.webview.html, /assignment refers to a disabled or unavailable model/);
    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspace = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    assert.equal(savedWorkspace.domains.Code.standard[0].id, workspaceChoice.id);
    assert.equal(
      normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY)).domains.Code.standard[0].id,
      inherited.id,
      "resolving a Workspace conflict must leave the Global assignment unchanged",
    );
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Routing Matrix Reset in Global scope clears candidate pools, preserves disabledModels and mode, and persists on Save", async () => {
  const modelA = { id: "model-a", vendor: "copilot", name: "Model A" };
  const modelB = { id: "model-b", vendor: "copilot", name: "Model B" };
  const modelC = { id: "model-c", vendor: "copilot", name: "Model C" };
  const harness = await openModelSettingsHarness({
    models: [modelA, modelB, modelC],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        mode: "manual",
        domains: { Code: { easy: [modelA] } },
        disabledModels: [{ id: modelB.id, vendor: modelB.vendor }],
      }],
      [MODEL_POLICY_MODE_KEY, { system: "manual" }],
    ],
  });

  try {
    const panel = harness.settingsPanel;
    assert.match(panel.webview.html, /<h1>Routing Matrix<\/h1>/);
    assert.match(panel.webview.html, /Model A/);
    assert.match(panel.webview.html, /No unsaved changes/);

    // Reset Routing Matrix
    await panel.webview.receiveMessage({ type: "reset" });
    assert.match(panel.webview.html, /Unsaved changes/);
    assert.match(panel.webview.html, /No candidates in this pool/);

    // Save
    await panel.webview.receiveMessage({ type: "save" });
    const savedGlobal = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    assert.deepEqual(savedGlobal.domains, {}, "Global candidate pools must be cleared");
    assert.deepEqual(
      savedGlobal.disabledModels,
      [{ id: modelB.id, vendor: modelB.vendor }],
      "Global disabledModels must remain untouched across Reset and Save",
    );
    assert.equal(savedGlobal.mode, "manual", "Global mode must remain untouched across Reset");

    // Verify staging an enablement change, then resetting Routing Matrix preserves the enablement change
    await panel.webview.receiveMessage({
      type: "setModelEnabled",
      id: modelC.id,
      vendor: modelC.vendor,
      enabled: false,
    });
    await panel.webview.receiveMessage({
      type: "updateCandidatePool",
      action: "add",
      domain: "Code",
      difficulty: "easy",
      model: { id: modelA.id, vendor: modelA.vendor },
    });
    await panel.webview.receiveMessage({ type: "reset" });
    await panel.webview.receiveMessage({ type: "save" });
    const resavedGlobal = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    assert.deepEqual(resavedGlobal.domains, {}, "Global candidate pools must be cleared after reset");
    assert.deepEqual(
      resavedGlobal.disabledModels,
      [
        { id: modelB.id, vendor: modelB.vendor },
        { id: modelC.id, vendor: modelC.vendor },
      ],
      "Staged enablement change must persist and not be cleared by matrix Reset",
    );
  } finally {
    await harness.dispose();
  }
});

test("Routing Matrix Reset in Workspace scope clears candidate pools, preserves disabledModels and mode, and persists on Save", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-matrix-reset-workspace-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });

  const modelA = { id: "model-a", vendor: "copilot", name: "Model A" };
  const modelB = { id: "model-b", vendor: "copilot", name: "Model B" };
  const globalModel = { id: "global-only", vendor: "copilot", name: "Global Model" };

  fs.writeFileSync(settingsFile, JSON.stringify({
    version: 1,
    mode: "manual",
    domains: { Code: { easy: [modelA] } },
    disabledModels: [{ id: modelB.id, vendor: modelB.vendor }],
  }, null, 2), "utf8");

  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    models: [modelA, modelB, globalModel],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [globalModel] } },
        disabledModels: [{ id: "global-disabled", vendor: "copilot" }],
      }],
    ],
  });

  try {
    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    assert.match(panel.webview.html, /Workspace override/);
    assert.match(panel.webview.html, /No unsaved changes/);

    // Reset Routing Matrix in Workspace
    await panel.webview.receiveMessage({ type: "reset" });
    assert.match(panel.webview.html, /Unsaved changes/);

    // Save
    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspace = normalizeWorkspaceModelPolicy(
      JSON.parse(fs.readFileSync(settingsFile, "utf8")),
    );
    assert.deepEqual(savedWorkspace.domains, {}, "Workspace candidate pools must be cleared");
    assert.deepEqual(
      savedWorkspace.disabledModels,
      [{ id: modelB.id, vendor: modelB.vendor }],
      "Workspace disabledModels must remain untouched across Reset and Save",
    );
    assert.equal(savedWorkspace.mode, "manual", "Workspace mode must remain untouched across Reset");

    // Global policy remains untouched
    const globalPolicy = normalizeModelPolicy(harness.globalValues.get(MODEL_POLICY_KEY));
    assert.equal(globalPolicy.domains.Code.standard[0].id, globalModel.id);
    assert.deepEqual(globalPolicy.disabledModels, [{ id: "global-disabled", vendor: "copilot" }]);
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Routing Matrix Reset in Workspace scope preserves inherited Global enablement (disabledModels: null)", async () => {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-matrix-reset-inherit-"));
  const settingsFile = path.join(root, ".vscode", "aro-model-policy.json");
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });

  const modelA = { id: "model-a", vendor: "copilot", name: "Model A" };
  const globalModel = { id: "global-only", vendor: "copilot", name: "Global Model" };

  fs.writeFileSync(settingsFile, JSON.stringify({
    version: 1,
    mode: "auto",
    domains: { Code: { complex: [modelA] } },
    disabledModels: null,
  }, null, 2), "utf8");

  const harness = await openModelSettingsHarness({
    workspaceFolders: [{ uri: { fsPath: root } }],
    models: [modelA, globalModel],
    globalEntries: [
      [MODEL_POLICY_KEY, {
        domains: { Code: { standard: [globalModel] } },
        disabledModels: [{ id: "global-disabled", vendor: "copilot" }],
      }],
    ],
  });

  try {
    const panel = harness.settingsPanel;
    await panel.webview.receiveMessage({ type: "select", targetType: "workspace" });
    assert.match(panel.webview.html, /Workspace override/);

    await panel.webview.receiveMessage({ type: "reset" });
    assert.match(panel.webview.html, /Unsaved changes/);

    await panel.webview.receiveMessage({ type: "save" });
    const savedWorkspace = normalizeWorkspaceModelPolicy(
      JSON.parse(fs.readFileSync(settingsFile, "utf8")),
    );
    assert.deepEqual(savedWorkspace.domains, {}, "Workspace candidate pools must be cleared");
    assert.equal(
      savedWorkspace.disabledModels,
      null,
      "Workspace inheriting Global enablement (disabledModels: null) must remain null across Reset and Save",
    );
  } finally {
    await harness.dispose();
    fs.rmSync(root, { recursive: true, force: true });
  }
});

test("Judge verdict normalization and summarization", () => {
  // Test normalizeJudgeVerdictRecord
  assert.deepEqual(normalizeJudgeVerdictRecord(null), null);
  assert.deepEqual(normalizeJudgeVerdictRecord(undefined), null);
  assert.deepEqual(normalizeJudgeVerdictRecord({}), null);
  assert.deepEqual(normalizeJudgeVerdictRecord({ verdict: "invalid" }), null);

  const validRecord = {
    verdict: "approved",
    reviewPhase: "preflight",
    agentId: "QualityJudge",
    workerName: "TestWorker",
    domain: "Code",
    difficulty: "standard",
    confidence: "high",
    timestamp: "2026-12-15T10:00:00.000Z"
  };

  const normalized = normalizeJudgeVerdictRecord(validRecord);
  assert.ok(normalized);
  assert.equal(normalized.verdict, "approved");
  assert.equal(normalized.reviewPhase, "preflight");
  assert.equal(normalized.agentId, "PreflightJudge");
  assert.equal(normalized.workerName, "TestWorker");
  assert.equal(normalized.domain, "Code");
  assert.equal(normalized.difficulty, "standard");

  // Test with invalid values
  const invalidRecord = {
    verdict: "approved",
    reviewPhase: "invalid_phase",
    agentId: 123,
    workerName: 456,
    domain: 789,
    difficulty: "invalid_difficulty",
    timestamp: 12345
  };

  const normalizedInvalid = normalizeJudgeVerdictRecord(invalidRecord);
  assert.ok(normalizedInvalid);
  assert.equal(normalizedInvalid.verdict, "approved");
  assert.equal(normalizedInvalid.reviewPhase, "unknown");
  assert.equal(normalizedInvalid.agentId, "");
  assert.equal(normalizedInvalid.workerName, "");
  assert.equal(normalizedInvalid.domain, "Unknown");
  assert.equal(normalizedInvalid.difficulty, "standard");
  assert.ok(typeof normalizedInvalid.timestamp === "string");

  // Test normalizeJudgeVerdictHistory
  assert.deepEqual(normalizeJudgeVerdictHistory(null), []);
  assert.deepEqual(normalizeJudgeVerdictHistory(undefined), []);
  assert.deepEqual(normalizeJudgeVerdictHistory([]), []);
  assert.deepEqual(normalizeJudgeVerdictHistory([null, undefined, {}]), []);

  const history = [validRecord, { verdict: "rejected", reviewPhase: "final" }, null, {}];
  const normalizedHistory = normalizeJudgeVerdictHistory(history);
  assert.equal(normalizedHistory.length, 2);
  assert.equal(normalizedHistory[0].verdict, "approved");
  assert.equal(normalizedHistory[1].verdict, "rejected");

  // Test summarizeJudgeVerdicts
  const summary = summarizeJudgeVerdicts(history);
  assert.equal(summary.total, 2);
  assert.equal(summary.approved, 1);
  assert.equal(summary.rejected, 1);
  assert.equal(summary.needs_revision, 0);
  assert.equal(summary.needs_input, 0);
  assert.equal(summary.records.length, 2);
});

test("Judge Metrics panel displays verdict distribution and recent verdicts", async () => {
  const verdicts = [
    { verdict: "approved", reviewPhase: "preflight", judgeId: "PreflightJudge", judgeName: "Aro · Preflight Judge", judgedAgentId: "worker-001", judgedAgentName: "Worker1", domain: "Code", difficulty: "standard", timestamp: "2026-12-15T10:00:00.000Z" },
    { verdict: "rejected", reviewPhase: "final", judgeId: "QualityJudge", judgeName: "Aro · Quality Judge", judgedAgentId: "worker-002", judgedAgentName: "Worker2", domain: "Code", difficulty: "complex", timestamp: "2026-12-15T11:00:00.000Z" },
    { verdict: "needs_revision", reviewPhase: "preflight", judgeId: "PreflightJudge", judgeName: "Aro · Preflight Judge", judgedAgentId: "worker-003", judgedAgentName: "Worker3", domain: "Research", difficulty: "standard", timestamp: "2026-12-15T12:00:00.000Z" },
    { verdict: "needs_input", reviewPhase: "final", judgeId: "QualityJudge", judgeName: "Aro · Quality Judge", judgedAgentId: "worker-004", judgedAgentName: "Worker4", domain: "Data", difficulty: "easy", timestamp: "2026-12-15T13:00:00.000Z" },
    { verdict: "approved", reviewPhase: "final", judgeId: "QualityJudge", judgeName: "Aro · Quality Judge", judgedAgentId: "worker-005", judgedAgentName: "Worker5", domain: "Code", difficulty: "complex", timestamp: "2026-12-15T14:00:00.000Z" },
  ];

  const harness = await openModelSettingsHarness({
    workspaceEntries: [[JUDGE_VERDICTS_KEY, verdicts]],
  });

  try {
    await harness.commands.get("aro-mgmt.openJudgeMetrics")();
    const panel = harness.panels.find((item) => item.viewType === "aro-mgmt.judgeMetrics");
    assert.ok(panel);
    assert.equal(panel.title, "Judge Metrics");

    const html = panel.webview.html;
    assert.match(html, /<h1>Judge Metrics<\/h1>/);
    assert.match(html, /Verdict Distribution/);
    assert.match(html, /Recent Verdicts/);

    // Check Recent Verdicts table columns
    assert.match(html, /<th>Timestamp<\/th><th>Verdict<\/th><th>Judge<\/th><th>Agent judged<\/th><th>Model<\/th><th>Domain<\/th><th>Difficulty<\/th><th>Request<\/th>/);

    // Check distribution counts
    assert.match(html, /Total[\s\S]*?<strong>5<\/strong>/);
    assert.match(html, /Approved[\s\S]*?<strong>2<\/strong>/);
    assert.match(html, /Needs revision[\s\S]*?<strong>1<\/strong>/);
    assert.match(html, /Rejected[\s\S]*?<strong>1<\/strong>/);
    assert.match(html, /Needs input[\s\S]*?<strong>1<\/strong>/);

    // Check recent verdicts
    assert.match(html, /Worker5/);
    assert.match(html, /Worker4/);
    assert.match(html, /Worker3/);
    assert.match(html, /approved/);
    assert.match(html, /rejected/);
    assert.match(html, /needs_revision/);
    assert.match(html, /needs_input/);

    // Check reset button
    assert.match(html, /id="reset"/);
  } finally {
    await harness.dispose();
  }
});

test("Judge Metrics charts top model verdicts and collapses recent verdicts", async () => {
  const verdicts = [
    {
      verdict: "approved",
      requestedModelVerifiedId: "model-top",
      resolvedModelId: "model-top",
      resolvedModelVendor: "vendor",
      resolvedModelVerified: true,
      requestId: "chart-request-1",
    },
    {
      verdict: "needs_revision",
      requestedModelVerifiedId: "model-top",
      resolvedModelId: "model-top",
      resolvedModelVendor: "vendor",
      resolvedModelVerified: true,
      requestId: "chart-request-2",
    },
    {
      verdict: "rejected",
      requestedModelVerifiedId: "model-top",
      resolvedModelId: "model-top",
      resolvedModelVendor: "vendor",
      resolvedModelVerified: true,
      requestId: "chart-request-3",
    },
    {
      verdict: "needs_input",
      requestedModelVerifiedId: "model-second",
      requestId: "chart-request-4",
    },
  ];
  const harness = await openModelSettingsHarness({
    workspaceEntries: [[JUDGE_VERDICTS_KEY, verdicts]],
  });

  try {
    await harness.commands.get("aro-mgmt.openJudgeMetrics")();
    const panel = harness.panels.find(
      (candidate) => candidate.viewType === "aro-mgmt.judgeMetrics",
    );
    assert.ok(panel);
    const html = panel.webview.html;
    assert.match(html, /Verdict Results by Top Models/);
    assert.match(html, /<strong>model-top<\/strong><span>3 samples · 75%<\/span>/);
    assert.match(html, /aria-label="model-top: Approved 1, Needs Revision 1, Rejected 1, Needs Input 0"/);
    assert.match(html, /Approved <strong>1<\/strong> · 33%/);
    assert.match(html, /Needs Input <strong>0<\/strong> · 0%/);
    assert.match(html, /<span class="verdict-segment approved" style="width: 33\.33333333333333%" title="Approved: 1 · 33%">1 · 33%<\/span>/);
    assert.match(html, /<div class="verdict-bar" role="img" aria-label="model-top: [^"]*"><span class="verdict-segment approved"[^>]*>1 · 33%<\/span><span class="verdict-segment needs_revision"[^>]*>1 · 33%<\/span><span class="verdict-segment rejected"[^>]*>1 · 33%<\/span><\/div>/);
    assert.match(html, /<strong>model-second<\/strong><span>1 sample · 25%<\/span>/);
    assert.match(html, /<details class="recent-verdicts">/);
    assert.doesNotMatch(html, /<details class="recent-verdicts"[^>]* open/);
    assert.match(html, /<summary><h2>Recent Verdicts<\/h2><\/summary>/);
  } finally {
    await harness.dispose();
  }
});

test("Judge Metrics reset clears all verdicts", async () => {
  const verdicts = [
    { verdict: "approved", reviewPhase: "preflight", agentId: "PreflightJudge", workerName: "Worker1", domain: "Code", difficulty: "standard", timestamp: "2026-12-15T10:00:00.000Z" },
    { verdict: "rejected", reviewPhase: "final", agentId: "QualityJudge", workerName: "Worker2", domain: "Code", difficulty: "complex", timestamp: "2026-12-15T11:00:00.000Z" },
  ];

  const harness = await openModelSettingsHarness({
    workspaceEntries: [[JUDGE_VERDICTS_KEY, verdicts]],
    warningConfirmation: "Reset",
  });

  try {
    await harness.commands.get("aro-mgmt.openJudgeMetrics")();
    const panel = harness.panels.find((item) => item.viewType === "aro-mgmt.judgeMetrics");
    assert.ok(panel);

    // Verify initial state
    assert.equal(harness.workspaceValues.get(JUDGE_VERDICTS_KEY).length, 2);

    // Reset
    await panel.webview.receiveMessage({ type: "resetJudgeMetrics" });

    // Verify cleared
    assert.deepEqual(harness.workspaceValues.get(JUDGE_VERDICTS_KEY), []);

    // Verify UI shows empty state
    const html = panel.webview.html;
    assert.match(html, /No Judge verdicts recorded/);
    assert.match(html, /Recent Verdicts/);
    assert.match(html, /<th>Timestamp<\/th><th>Verdict<\/th><th>Judge<\/th><th>Agent judged<\/th><th>Model<\/th><th>Domain<\/th><th>Difficulty<\/th><th>Request<\/th>/);
  } finally {
    await harness.dispose();
  }
});

test("Judge Metrics panel displays empty state with Recent Verdicts section", async () => {
  const harness = await openModelSettingsHarness({
    workspaceEntries: [[JUDGE_VERDICTS_KEY, []]],
  });

  try {
    await harness.commands.get("aro-mgmt.openJudgeMetrics")();
    const panel = harness.panels.find((item) => item.viewType === "aro-mgmt.judgeMetrics");
    assert.ok(panel);
    assert.equal(panel.title, "Judge Metrics");

    const html = panel.webview.html;
    assert.match(html, /<h1>Judge Metrics<\/h1>/);
    assert.match(html, /Recent Verdicts/);
    assert.match(html, /<th>Timestamp<\/th><th>Verdict<\/th><th>Judge<\/th><th>Agent judged<\/th><th>Model<\/th><th>Domain<\/th><th>Difficulty<\/th><th>Request<\/th>/);
    assert.match(html, /No Judge verdicts recorded/);
  } finally {
    await harness.dispose();
  }
});

test("Judge verdicts are recorded and retained", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  try {
    await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: {
        verdict: "approved",
        agentId: "QualityJudge",
        workerName: "Aro · Quality Judge",
      },
    });
    await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: {
        verdict: "rejected",
        agentId: "QualityJudge",
        workerName: "Aro · Quality Judge",
      },
    });
    const verdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY) || [];
    assert.equal(verdicts.length, 2);
    assert.deepEqual(verdicts.map((record) => record.verdict), ["approved", "rejected"]);
  } finally {
    harness.dispose();
  }
});

test("Judge verdict tool creates a Judge Metrics record", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  try {
    await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: {
        verdict: "approved",
        agentId: "QualityJudge",
        workerName: "Aro · Quality Judge",
        reviewPhase: "final",
        domain: "Code",
        difficulty: "complex",
      },
    });
    const verdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY) || [];
    assert.equal(verdicts.length, 1);
    assert.equal(verdicts[0].verdict, "approved");
    assert.equal(verdicts[0].reviewPhase, "final");
    assert.equal(verdicts[0].domain, "Code");
    assert.equal(verdicts[0].difficulty, "complex");
  } finally {
    harness.dispose();
  }
});

test("aroRecordJudgeVerdict tool records verdicts correctly", async () => {
  const harness = await openModelSettingsHarness({});

  try {
    const initialVerdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY) || [];

    const result = await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: {
        verdict: "approved",
        reviewPhase: "preflight",
        agentId: "QualityJudge",
        workerName: "TestWorker",
        domain: "Code",
        difficulty: "standard",
        confidence: "high",
        timestamp: "2026-12-15T10:00:00.000Z",
        requestId: "req-123",
        latencyMs: 1500,
        revisionCount: 3,
        isConverged: true,
        evidenceCompleteness: 95,
        defectCategories: ["evidence_gap"],
        scopeViolations: ["read_only_violation"],
        consistencyScore: 90,
        acceptanceCriteriaMet: true
      }
    });

    assert.deepEqual(result, { recorded: true, total: initialVerdicts.length + 1 });

    const verdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY);
    assert.equal(verdicts.length, initialVerdicts.length + 1);
    const lastVerdict = verdicts[verdicts.length - 1];
    assert.equal(lastVerdict.verdict, "approved");
    assert.equal(lastVerdict.reviewPhase, "preflight");
    assert.equal(lastVerdict.agentId, "PreflightJudge");
    assert.equal(lastVerdict.workerName, "TestWorker");
    assert.equal(lastVerdict.domain, "Code");
    assert.equal(lastVerdict.difficulty, "standard");
    assert.equal(lastVerdict.confidence, "high");
    assert.ok(lastVerdict.timestamp);
    assert.equal(lastVerdict.requestId, "req-123");
    assert.equal(lastVerdict.latencyMs, 1500);
    assert.equal(lastVerdict.revisionCount, 3);
    assert.equal(lastVerdict.isConverged, true);
    assert.equal(lastVerdict.evidenceCompleteness, 95);
    assert.deepEqual(lastVerdict.defectCategories, ["evidence_gap"]);
    assert.deepEqual(lastVerdict.scopeViolations, ["read_only_violation"]);
    assert.equal(lastVerdict.consistencyScore, 90);
    assert.equal(lastVerdict.acceptanceCriteriaMet, true);
  } finally {
    await harness.dispose();
  }
});

test("aroRecordJudgeVerdict is idempotent by requestId and review phase", async () => {
  const harness = await openModelSettingsHarness({});
  try {
    const verdict = {
      verdict: "approved",
      reviewPhase: "preflight",
      requestId: "dedup-request",
      domain: "Code",
      difficulty: "standard",
    };

    assert.deepEqual(
      await invokeTool(harness, "aroRecordJudgeVerdict", { input: verdict }),
      { recorded: true, total: 1 },
    );
    assert.deepEqual(
      await invokeTool(harness, "aroRecordJudgeVerdict", {
        input: { ...verdict, confidence: "high" },
      }),
      { recorded: true, duplicate: true, total: 1 },
    );
    assert.equal(harness.workspaceValues.get(JUDGE_VERDICTS_KEY).length, 1);
    assert.equal(harness.globalValues.get(JUDGE_VERDICTS_GLOBAL_KEY).length, 1);

    await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: { ...verdict, reviewPhase: "final" },
    });
    assert.equal(
      harness.workspaceValues.get(JUDGE_VERDICTS_KEY).length,
      2,
      "the same request may have one verdict per review phase",
    );
  } finally {
    await harness.dispose();
  }
});

test("aroRecordJudgeVerdict deduplicates unsupported review phases after normalization", async () => {
  const harness = await openModelSettingsHarness({});
  try {
    const verdict = {
      verdict: "approved",
      reviewPhase: "dev-host-management-check",
      requestId: "unsupported-phase-dedup-request",
      domain: "Code",
      difficulty: "standard",
    };

    assert.deepEqual(
      await invokeTool(harness, "aroRecordJudgeVerdict", { input: verdict }),
      { recorded: true, total: 1 },
    );
    assert.deepEqual(
      await invokeTool(harness, "aroRecordJudgeVerdict", { input: verdict }),
      { recorded: true, duplicate: true, total: 1 },
    );

    const workspaceVerdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY);
    const globalVerdicts = harness.globalValues.get(JUDGE_VERDICTS_GLOBAL_KEY);
    assert.equal(workspaceVerdicts.length, 1);
    assert.equal(globalVerdicts.length, 1);
    assert.equal(workspaceVerdicts[0].reviewPhase, "unknown");
    assert.equal(globalVerdicts[0].reviewPhase, "unknown");
  } finally {
    await harness.dispose();
  }
});

test("aroRecordJudgeVerdict tool rejects invalid verdicts", async () => {
  const harness = await openModelSettingsHarness({});

  try {
    // Test invalid verdict
    await assert.rejects(
      invokeTool(harness, "aroRecordJudgeVerdict", {
        input: {
          verdict: "invalid",
          reviewPhase: "preflight"
        }
      }),
      /Invalid judge verdict/,
      "Invalid verdict should be rejected"
    );

    // Test missing required fields (verdict is required)
    await assert.rejects(
      invokeTool(harness, "aroRecordJudgeVerdict", {
        input: {
          reviewPhase: "preflight"
        }
      }),
      /Invalid judge verdict/,
      "Missing verdict should be rejected"
    );

    // Verify no verdicts were recorded
    const verdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY) || [];
    assert.equal(verdicts.length, 0);
  } finally {
    await harness.dispose();
  }
});

test("aroBeginJudgeContext tool records context correctly", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  try {
    const result = await invokeTool(harness, "aroBeginJudgeContext", {
      input: {
        requestId: "test-request-123",
        resolvedModelId: "gpt-4",
        resolvedModelVerified: true,
        requestedModelId: "gpt-4",
        requestedModelVerifiedId: "gpt-4",
        judgedAgentId: "TestWorker",
        judgedAgentName: "Test Worker",
        judgeId: "PreflightJudge",
        judgeName: "Aro · Preflight Judge",
        domain: "Code",
        difficulty: "complex",
      },
    });

    assert.deepEqual(result, { recorded: true, total: 1 });

    const contexts = harness.workspaceValues.get(JUDGE_CONTEXT_KEY) || [];
    assert.equal(contexts.length, 1);
    assert.equal(contexts[0].requestId, "test-request-123");
    assert.equal(contexts[0].resolvedModelId, "gpt-4");
    assert.equal(contexts[0].resolvedModelVerified, true);
    assert.equal(contexts[0].judgedAgentId, "TestWorker");
    assert.equal(contexts[0].domain, "Code");
  } finally {
    harness.dispose();
  }
});

test("aroBeginJudgeContext tool rejects invalid context", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  try {
    await assert.rejects(
      invokeTool(harness, "aroBeginJudgeContext", {
        input: {
          resolvedModelId: "gpt-4",
        },
      }),
      /Invalid judge context/,
      "Missing requestId should be rejected"
    );

    const contexts = harness.workspaceValues.get(JUDGE_CONTEXT_KEY) || [];
    assert.equal(contexts.length, 0);
  } finally {
    harness.dispose();
  }
});

test("aroRecordJudgeVerdict enriches record with context from requestId", async () => {
  const harness = await openModelSettingsHarness({ openSettings: false });
  try {
    // First, record a context
    await invokeTool(harness, "aroBeginJudgeContext", {
      input: {
        requestId: "test-request-456",
        resolvedModelId: "gpt-4",
        resolvedModelVerified: true,
        requestedModelId: "gpt-4",
        requestedModelVerifiedId: "gpt-4",
        judgedAgentId: "TestWorker",
        judgedAgentName: "Test Worker",
        judgeId: "PreflightJudge",
        judgeName: "Aro · Preflight Judge",
        domain: "Code",
        difficulty: "complex",
      },
    });

    // Then record a verdict with the same requestId
    await invokeTool(harness, "aroRecordJudgeVerdict", {
      input: {
        verdict: "approved",
        reviewPhase: "final",
        requestId: "test-request-456",
        agentId: "QualityJudge",
        workerName: "Aro · Quality Judge",
      },
    });

    const verdicts = harness.workspaceValues.get(JUDGE_VERDICTS_KEY) || [];
    assert.equal(verdicts.length, 1);

    const verdict = verdicts[0];
    assert.equal(verdict.verdict, "approved");
    assert.equal(verdict.requestId, "test-request-456");
    assert.equal(verdict.resolvedModelId, "gpt-4");
    assert.equal(verdict.resolvedModelVerified, true);
    assert.equal(verdict.judgedAgentId, "TestWorker");
    assert.equal(verdict.domain, "Code");
    assert.equal(verdict.difficulty, "complex");
  } finally {
    harness.dispose();
  }
});

test("Judge Metrics panel displays Slice 2 metrics sections", async () => {
  const verdicts = [
    {
      verdict: "approved",
      reviewPhase: "preflight",
      agentId: "PreflightJudge",
      workerName: "Worker1",
      domain: "Code",
      difficulty: "standard",
      timestamp: "2026-12-15T10:00:00.000Z",
      revisionCount: 2,
      isConverged: true,
      latencyMs: 1500,
      evidenceCompleteness: 95,
      defectCategories: ["evidence_gap"],
      scopeViolations: ["read_only_violation"],
      scopeAdherenceScore: 85,
      consistencyScore: 90
    },
    {
      verdict: "rejected",
      reviewPhase: "final",
      agentId: "QualityJudge",
      workerName: "Worker2",
      domain: "Code",
      difficulty: "complex",
      timestamp: "2026-12-15T11:00:00.000Z",
      revisionCount: 5,
      isConverged: false,
      latencyMs: 3000,
      evidenceCompleteness: 70,
      defectCategories: ["quality_issue", "process_error"],
      scopeViolations: ["scope_expansion"],
      scopeAdherenceScore: 60,
      consistencyScore: 70
    },
  ];

  const harness = await openModelSettingsHarness({
    workspaceEntries: [[JUDGE_VERDICTS_KEY, verdicts]],
  });

  try {
    await harness.commands.get("aro-mgmt.openJudgeMetrics")();
    const panel = harness.panels.find((item) => item.viewType === "aro-mgmt.judgeMetrics");
    assert.ok(panel);
    assert.equal(panel.title, "Judge Metrics");

    const html = panel.webview.html;
    assert.match(html, /<h1>Judge Metrics<\/h1>/);

    // Check all new metric sections are present
    assert.match(html, /Revision Convergence/);
    assert.match(html, /Latency Percentiles/);
    assert.match(html, /Evidence Completeness/);
    assert.match(html, /Defect Categories/);
    assert.match(html, /Scope Violations/);
    assert.match(html, /Consistency/);

    // Check specific metric values
    assert.match(html, /Total Tasks[\s\S]*?<strong>2<\/strong>/);
    assert.match(html, /Tasks with Revisions[\s\S]*?<strong>2<\/strong>/);
    assert.match(html, /Converged Tasks[\s\S]*?<strong>1<\/strong>/);
    assert.match(html, /P50 Latency[\s\S]*?<strong>2\.3s<\/strong>/);
    assert.match(html, /P90 Latency[\s\S]*?<strong>3s<\/strong>/);
    assert.match(html, /P99 Latency[\s\S]*?<strong>3s<\/strong>/);
    assert.match(html, /Avg Completeness[\s\S]*?<strong>82\.50%<\/strong>/);
    assert.match(html, /Total Defects[\s\S]*?<strong>3<\/strong>/);
    assert.match(html, /Total Violations[\s\S]*?<strong>2<\/strong>/);
    assert.match(html, /Avg Consistency Score[\s\S]*?<strong>80\.00%<\/strong>/);

    // Check tables are present for defect categories and scope violations
    assert.match(html, /<thead><tr><th>Category<\/th>/);
    assert.match(html, /<thead><tr><th>Violation Type<\/th>/);

  } finally {
    await harness.dispose();
  }
});

// Judge Metrics Slice 2 Tests
test("normalizeJudgeVerdictRecord handles Slice 2 fields correctly", () => {
  const record = {
    verdict: "approved",
    reviewPhase: "preflight",
    agentId: "PreflightJudge",
    workerName: "TestWorker",
    domain: "Code",
    difficulty: "standard",
    timestamp: "2026-12-15T10:00:00.000Z",
    requestId: "req-123",
    revisionCount: 3,
    isConverged: true,
    latencyMs: 1500,
    evidenceCompleteness: 95,
    defectCategories: ["evidence_gap", "quality_issue"],
    scopeViolations: ["read_only_violation"],
    consistencyScore: 90,
    acceptanceCriteriaMet: true
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.revisionCount, 3);
  assert.equal(normalized.isConverged, true);
  assert.equal(normalized.latencyMs, 1500);
  assert.equal(normalized.evidenceCompleteness, 95);
  assert.deepEqual(normalized.defectCategories, ["evidence_gap", "quality_issue"]);
  assert.deepEqual(normalized.scopeViolations, ["read_only_violation"]);
  assert.equal(normalized.consistencyScore, 90);
  assert.equal(normalized.acceptanceCriteriaMet, true);
  assert.equal(normalized.requestId, "req-123");
});

test("normalizeJudgeVerdictRecord validates Slice 2 fields correctly", () => {
  // Test invalid values are filtered out
  const record = {
    verdict: "approved",
    reviewPhase: "preflight",
    revisionCount: -1, // invalid
    isConverged: "yes", // invalid type
    latencyMs: -100, // invalid
    evidenceCompleteness: 150, // invalid
    defectCategories: ["invalid_category"], // invalid
    scopeViolations: ["invalid_violation"], // invalid
    consistencyScore: 150, // invalid
    acceptanceCriteriaMet: "yes" // invalid type
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.revisionCount, undefined);
  assert.equal(normalized.isConverged, undefined);
  assert.equal(normalized.latencyMs, undefined);
  assert.equal(normalized.evidenceCompleteness, undefined);
  assert.equal(normalized.defectCategories, undefined);
  assert.equal(normalized.scopeViolations, undefined);
  assert.equal(normalized.consistencyScore, undefined);
  assert.equal(normalized.acceptanceCriteriaMet, undefined);
});

test("normalizeJudgeVerdictRecord handles new model and worker fields correctly", () => {
  const record = {
    verdict: "approved",
    reviewPhase: "preflight",
    agentId: "PreflightJudge",
    workerName: "TestWorker",
    domain: "Code",
    difficulty: "standard",
    timestamp: "2026-12-15T10:00:00.000Z",
    requestId: "req-123",
    requestedModelId: "gpt-4",
    requestedModelVerifiedId: "gpt-4-verified",
    resolvedModelId: "gpt-4-resolved",
    resolvedModelVendor: "OpenAI",
    resolvedModelVerified: true,
    judgedAgentId: "TestWorker",
    judgedAgentName: "Test Worker Name"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.requestedModelId, "gpt-4");
  assert.equal(normalized.requestedModelVerifiedId, "gpt-4-verified");
  assert.equal(normalized.resolvedModelId, "gpt-4-resolved");
  assert.equal(normalized.resolvedModelVendor, "OpenAI");
  assert.equal(normalized.resolvedModelVerified, true);
  assert.equal(normalized.judgedAgentId, "TestWorker");
  assert.equal(normalized.judgedAgentName, "Test Worker Name");
  assert.equal(normalized.requestId, "req-123");
});

test("normalizeJudgeVerdictRecord never falls back to agentId and workerName for judged fields", () => {
  const record = {
    verdict: "approved",
    agentId: "WorkerAgent",
    workerName: "Worker Display Name",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
});

test("normalizeJudgeVerdictRecord defaults judgeId and judgeName to Judge", () => {
  const record = {
    verdict: "approved",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
});

test("normalizeJudgeVerdictRecord uses explicit judgeId and judgeName when provided", () => {
  const record = {
    verdict: "approved",
    judgeId: "CustomJudge",
    judgeName: "Custom Judge Name",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "CustomJudge");
  assert.equal(normalized.judgeName, "Custom Judge Name");
});

test("normalizeJudgeVerdictRecord migration: judge identities have no judged fields", () => {
  const record = {
    verdict: "approved",
    reviewPhase: "final",
    agentId: "QualityJudge",
    workerName: "Aro · Quality Judge",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
});

test("normalizeJudgeVerdictRecord never uses agentId as judgedAgentId fallback", () => {
  const record = {
    verdict: "approved",
    agentId: "WorkerAgent",
    workerName: "Worker Display Name",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
});

test("normalizeJudgeVerdictRecord model display fallback: requestedModelVerifiedId -> resolvedModelId -> requestedModelId -> Unknown/Unverified", () => {
  const record1 = {
    verdict: "approved",
    requestedModelVerifiedId: "model-verified",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized1 = normalizeJudgeVerdictRecord(record1);
  assert.equal(normalized1.requestedModelVerifiedId, "model-verified");

  const record2 = {
    verdict: "approved",
    resolvedModelId: "model-resolved",
    resolvedModelVerified: false,
    domain: "Code",
    difficulty: "standard"
  };
  const normalized2 = normalizeJudgeVerdictRecord(record2);
  assert.equal(normalized2.resolvedModelId, "model-resolved");
  assert.equal(normalized2.resolvedModelVerified, false);

  const record3 = {
    verdict: "approved",
    requestedModelId: "model-requested",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized3 = normalizeJudgeVerdictRecord(record3);
  assert.equal(normalized3.requestedModelId, "model-requested");

  const record4 = {
    verdict: "approved",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized4 = normalizeJudgeVerdictRecord(record4);
  assert.equal(normalized4.requestedModelVerifiedId, undefined);
  assert.equal(normalized4.resolvedModelId, undefined);
  assert.equal(normalized4.requestedModelId, undefined);
});

test("normalizeJudgeVerdictRecord rejects resolvedModelId='Judge'", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "QualityJudge",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
});

test("normalizeJudgeVerdictRecord fallback when resolvedModelId='Judge' with requestedModelVerifiedId", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "QualityJudge",
    requestedModelVerifiedId: "model-verified",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, "model-verified");
});


test("normalizeJudgeVerdictRecord rejects resolvedModelId equal to agentId", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "WorkerAgent",
    agentId: "WorkerAgent",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
});

test("normalizeJudgeVerdictRecord rejects resolvedModelId equal to judgeId", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "CustomJudge",
    judgeId: "CustomJudge",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
});

test("normalizeJudgeVerdictRecord never places judge in model fields", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "QualityJudge",
    requestedModelVerifiedId: "QualityJudge",
    requestedModelId: "QualityJudge",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
});

test("normalizeJudgeVerdictRecord never defaults Agent judged to Judge", () => {
  const record = {
    verdict: "approved",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
});


test("normalizeJudgeVerdictRecord handles workerName=unknown conservatively", () => {
  const record = {
    verdict: "approved",
    workerName: "unknown",
    agentId: "unknown",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
});

test("normalizeJudgeVerdictRecord rejects unknown in model fields", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "unknown",
    requestedModelId: "unknown",
    requestedModelVerifiedId: "unknown",
    domain: "Code",
    difficulty: "standard"
  };
  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, undefined);
});

// Attribution Handoff Tests
test("normalizeJudgeVerdictRecord handles complete attribution handoff correctly", () => {
  const record = {
    verdict: "approved",
    reviewPhase: "final",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    judgedAgentId: "aro-agents:BackendApiSpecialist",
    judgedAgentName: "Backend API Specialist",
    resolvedModelId: "gpt-4",
    resolvedModelVendor: "OpenAI",
    resolvedModelVerified: true,
    requestedModelId: "gpt-4",
    requestedModelVerifiedId: "gpt-4-verified",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.judgedAgentId, "aro-agents:BackendApiSpecialist");
  assert.equal(normalized.judgedAgentName, "Backend API Specialist");
  assert.equal(normalized.resolvedModelId, "gpt-4");
  assert.equal(normalized.resolvedModelVendor, "OpenAI");
  assert.equal(normalized.resolvedModelVerified, true);
  assert.equal(normalized.requestedModelId, "gpt-4");
  assert.equal(normalized.requestedModelVerifiedId, "gpt-4-verified");
});

test("normalizeJudgeVerdictRecord rejects Judge in judgedAgent fields", () => {
  const record = {
    verdict: "approved",
    judgedAgentId: "QualityJudge",
    judgedAgentName: "Aro · Quality Judge",
    judgeId: "CustomJudge",
    judgeName: "Custom Judge",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
  assert.equal(normalized.judgeId, "CustomJudge");
  assert.equal(normalized.judgeName, "Custom Judge");
});

test("normalizeJudgeVerdictRecord rejects Judge in all model fields", () => {
  const record = {
    verdict: "approved",
    resolvedModelId: "QualityJudge",
    requestedModelId: "QualityJudge",
    requestedModelVerifiedId: "QualityJudge",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    judgedAgentId: "TestWorker",
    judgedAgentName: "Test Worker",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, undefined);
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.judgedAgentId, "TestWorker");
  assert.equal(normalized.judgedAgentName, "Test Worker");
});

test("normalizeJudgeVerdictRecord rejects agentId in model fields", () => {
  const record = {
    verdict: "approved",
    agentId: "TestWorker",
    resolvedModelId: "TestWorker",
    requestedModelId: "TestWorker",
    requestedModelVerifiedId: "TestWorker",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    judgedAgentId: "TestWorker",
    judgedAgentName: "Test Worker",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, undefined);
  assert.equal(normalized.judgedAgentId, "TestWorker");
  assert.equal(normalized.judgedAgentName, "Test Worker");
});

test("normalizeJudgeVerdictRecord rejects judgeId in model fields", () => {
  const record = {
    verdict: "approved",
    judgeId: "CustomJudge",
    judgeName: "Custom Judge",
    resolvedModelId: "CustomJudge",
    requestedModelId: "CustomJudge",
    requestedModelVerifiedId: "CustomJudge",
    judgedAgentId: "TestWorker",
    judgedAgentName: "Test Worker",
    domain: "Code",
    difficulty: "standard"
  };

  const normalized = normalizeJudgeVerdictRecord(record);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
  assert.equal(normalized.requestedModelVerifiedId, undefined);
  assert.equal(normalized.judgeId, "CustomJudge");
  assert.equal(normalized.judgeName, "Custom Judge");
  assert.equal(normalized.judgedAgentId, "TestWorker");
});

// Context enrichment tests for attribution handoff
test("normalizeJudgeVerdictRecord enriches from context with requestId", () => {
  const contextRecord = {
    requestId: "req-123",
    judgedAgentId: "aro-agents:BackendApiSpecialist",
    judgedAgentName: "Backend API Specialist",
    resolvedModelId: "gpt-4",
    resolvedModelVendor: "OpenAI",
    resolvedModelVerified: true,
    requestedModelId: "gpt-4",
    requestedModelVerifiedId: "gpt-4-verified",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    domain: "Code",
    difficulty: "standard"
  };

  const verdictRecord = {
    verdict: "approved",
    reviewPhase: "final",
    requestId: "req-123"
  };

  const normalized = normalizeJudgeVerdictRecord(verdictRecord, contextRecord);
  assert.ok(normalized);
  assert.equal(normalized.judgedAgentId, "aro-agents:BackendApiSpecialist");
  assert.equal(normalized.judgedAgentName, "Backend API Specialist");
  assert.equal(normalized.resolvedModelId, "gpt-4");
  assert.equal(normalized.resolvedModelVendor, "OpenAI");
  assert.equal(normalized.resolvedModelVerified, true);
  assert.equal(normalized.requestedModelId, "gpt-4");
  assert.equal(normalized.requestedModelVerifiedId, "gpt-4-verified");
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.domain, "Code");
  assert.equal(normalized.difficulty, "standard");
});

test("normalizeJudgeVerdictRecord with context rejects unknown in judged fields", () => {
  const contextRecord = {
    requestId: "req-123",
    judgedAgentId: "unknown",
    judgedAgentName: "unknown",
    domain: "Code",
    difficulty: "standard"
  };

  const verdictRecord = {
    verdict: "approved",
    requestId: "req-123"
  };

  const normalized = normalizeJudgeVerdictRecord(verdictRecord, contextRecord);
  assert.ok(normalized);
  assert.equal(normalized.judgedAgentId, undefined);
  assert.equal(normalized.judgedAgentName, undefined);
});

test("normalizeJudgeVerdictRecord with context rejects unknown in model fields", () => {
  const contextRecord = {
    requestId: "req-123",
    resolvedModelId: "unknown",
    requestedModelId: "unknown",
    domain: "Code",
    difficulty: "standard"
  };

  const verdictRecord = {
    verdict: "approved",
    requestId: "req-123"
  };

  const normalized = normalizeJudgeVerdictRecord(verdictRecord, contextRecord);
  assert.ok(normalized);
  assert.equal(normalized.resolvedModelId, undefined);
  assert.equal(normalized.requestedModelId, undefined);
});

test("normalizeJudgeContextRecord stores all attribution fields", () => {
  const context = {
    requestId: "req-456",
    judgedAgentId: "aro-agents:BackendApiSpecialist",
    judgedAgentName: "Backend API Specialist",
    judgeId: "QualityJudge",
    judgeName: "Aro · Quality Judge",
    domain: "Code",
    difficulty: "standard",
    resolvedModelId: "gpt-4",
    resolvedModelVendor: "OpenAI",
    resolvedModelVerified: true,
    requestedModelId: "gpt-4",
    requestedModelVerifiedId: "gpt-4-verified"
  };

  const normalized = normalizeJudgeContextRecord(context);
  assert.ok(normalized);
  assert.equal(normalized.requestId, "req-456");
  assert.equal(normalized.judgedAgentId, "aro-agents:BackendApiSpecialist");
  assert.equal(normalized.judgedAgentName, "Backend API Specialist");
  assert.equal(normalized.judgeId, "QualityJudge");
  assert.equal(normalized.judgeName, "Aro · Quality Judge");
  assert.equal(normalized.domain, "Code");
  assert.equal(normalized.difficulty, "standard");
  assert.equal(normalized.resolvedModelId, "gpt-4");
  assert.equal(normalized.resolvedModelVendor, "OpenAI");
  assert.equal(normalized.resolvedModelVerified, true);
  assert.equal(normalized.requestedModelId, "gpt-4");
  assert.equal(normalized.requestedModelVerifiedId, "gpt-4-verified");
});

test("getJudgeContextByRequestId retrieves context for enrichment", () => {
  const contextRecords = [
    {
      requestId: "req-123",
      judgedAgentId: "aro-agents:BackendApiSpecialist",
      judgedAgentName: "Backend API Specialist",
      domain: "Code",
      difficulty: "standard"
    },
    {
      requestId: "req-456",
      judgedAgentId: "aro-agents:FrontendSpecialist",
      judgedAgentName: "Frontend Specialist",
      domain: "Content",
      difficulty: "easy"
    }
  ];

  const context = getJudgeContextByRequestId(contextRecords, "req-123");
  assert.ok(context);
  assert.equal(context.requestId, "req-123");
  assert.equal(context.judgedAgentId, "aro-agents:BackendApiSpecialist");
  assert.equal(context.judgedAgentName, "Backend API Specialist");
});

test("calculatePercentile computes percentiles correctly", () => {
  const sortedArray = [10, 20, 30, 40, 50, 60, 70, 80, 90, 100];

  assert.equal(calculatePercentile(sortedArray, 50), 55); // Median of even-length array
  assert.equal(calculatePercentile(sortedArray, 0), 10); // Minimum
  assert.equal(calculatePercentile(sortedArray, 100), 100); // Maximum
  assert.equal(calculatePercentile(sortedArray, 25), 32.5); // Q1
  assert.equal(calculatePercentile(sortedArray, 75), 77.5); // Q3
  assert.equal(calculatePercentile([], 50), null); // Empty array
});

test("calculateRevisionMetrics computes revision statistics correctly", () => {
  const records = [
    { revisionCount: 0, isConverged: true, convergenceIterations: 1 },
    { revisionCount: 2, isConverged: true, convergenceIterations: 3 },
    { revisionCount: 5, isConverged: false },
    { revisionCount: 1, isConverged: true, convergenceIterations: 2 },
  ];

  const metrics = calculateRevisionMetrics(records);
  assert.equal(metrics.totalTasks, 4);
  assert.equal(metrics.tasksWithRevisions, 3);
  assert.equal(metrics.averageRevisions, 2); // (0+2+5+1)/4 = 2
  assert.equal(metrics.convergedTasks, 3);
  assert.equal(metrics.convergenceRate, 75); // 3/4 * 100 = 75
  assert.equal(metrics.averageConvergenceIterations, 2); // (1+3+2)/3 = 2
});

test("calculateLatencyPercentiles computes latency percentiles correctly", () => {
  const records = [
    { latencyMs: 100 },
    { latencyMs: 200 },
    { latencyMs: 300 },
    { latencyMs: 400 },
    { latencyMs: 500 },
  ];

  const metrics = calculateLatencyPercentiles(records);
  assert.equal(metrics.p50, 300);
  assert.equal(metrics.p90, 460);
  assert.equal(metrics.p99, 496);
  assert.equal(metrics.min, 100);
  assert.equal(metrics.max, 500);
  assert.equal(metrics.average, 300);
  assert.equal(metrics.count, 5);
});

test("calculateEvidenceCompletenessMetrics computes evidence metrics correctly", () => {
  const records = [
    { evidenceCompleteness: 80 },
    { evidenceCompleteness: 90 },
    { evidenceCompleteness: 100 },
    { evidenceCompleteness: 70 },
  ];

  const metrics = calculateEvidenceCompletenessMetrics(records);
  assert.equal(metrics.average, 85);
  assert.equal(metrics.min, 70);
  assert.equal(metrics.max, 100);
  assert.equal(metrics.completeCount, 1);
  assert.equal(metrics.count, 4);
});

test("calculateDefectCategoryMetrics computes defect metrics correctly", () => {
  const records = [
    { defectCategories: ["evidence_gap", "quality_issue"] },
    { defectCategories: ["evidence_gap", "process_error"] },
    { defectCategories: ["quality_issue"] },
  ];

  const metrics = calculateDefectCategoryMetrics(records);
  assert.equal(metrics.totalDefects, 5);
  assert.equal(metrics.categories.length, 3);
  assert.equal(metrics.topCategory[0], "evidence_gap");
  assert.equal(metrics.topCategory[1], 2);
});

test("calculateScopeViolationMetrics computes scope violation metrics correctly", () => {
  const records = [
    { scopeViolations: ["read_only_violation", "scope_expansion"], scopeAdherenceScore: 80 },
    { scopeViolations: ["read_only_violation"], scopeAdherenceScore: 90 },
    { scopeAdherenceScore: 100 },
  ];

  const metrics = calculateScopeViolationMetrics(records);
  assert.equal(metrics.totalViolations, 3);
  assert.equal(metrics.tasksWithViolations, 2);
  assert.equal(metrics.averageAdherenceScore, 90);
  assert.equal(metrics.adherenceScoreCount, 3);
  assert.equal(metrics.violationTypes.length, 2);
});

test("calculateConsistencyMetrics computes consistency metrics correctly", () => {
  const records = [
    { consistencyScore: 85 },
    { consistencyScore: 90 },
    { consistencyScore: 75 },
    { consistencyScore: 95 },
  ];

  const metrics = calculateConsistencyMetrics(records);
  assert.equal(metrics.average, 86.25);
  assert.equal(metrics.min, 75);
  assert.equal(metrics.max, 95);
  assert.equal(metrics.highConsistencyCount, 3); // 85, 90, 95 >= 80
  assert.equal(metrics.count, 4);
});

test("verified Judge evidence can rank and summarize a model", () => {
  const judgeHistory = [
    {
      verdict: "approved",
      domain: "Code",
      difficulty: "standard",
      resolvedModelId: "model-a",
      resolvedModelVendor: "vendor",
      resolvedModelVerified: true,
      evidenceCompleteness: 90,
      consistencyScore: 95,
    },
    {
      verdict: "rejected",
      domain: "Code",
      difficulty: "standard",
      resolvedModelId: "model-b",
      resolvedModelVendor: "vendor",
      resolvedModelVerified: true,
      evidenceCompleteness: 40,
      consistencyScore: 50,
    },
  ];
  const evidence = summarizeModelJudgeEvidence(judgeHistory, {
    vendor: "vendor",
    id: "model-a",
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(evidence.sampleCount, 1);
  assert.equal(evidence.approvalRate, 1);
  assert.equal(evidence.evidenceAverage, 90);
  assert.equal(evidence.consistencyAverage, 95);

  const result = adaptiveModelRecommendation({
    judgeHistory,
    history: [],
    eligibleModels: [
      { id: "model-a", vendor: "vendor", name: "Model A" },
      { id: "model-b", vendor: "vendor", name: "Model B" },
    ],
    capabilities: [
      { id: "model-a", vendor: "vendor", domain: "Code", difficulty: "standard" },
      { id: "model-b", vendor: "vendor", domain: "Code", difficulty: "standard" },
    ],
    domain: "Code",
    difficulty: "standard",
  });
  assert.equal(result.mode, "learned");
  assert.equal(result.recommended.id, "model-a");
});

test("summarizeJudgeMetrics integrates all metric calculations", () => {
  const records = [
    { verdict: "approved", phase: "preflight", revisionCount: 1, isConverged: true, convergenceIterations: 2, latencyMs: 1000, evidenceCompleteness: 90, defectCategories: ["evidence_gap"], scopeViolations: [], scopeAdherenceScore: 95, consistencyScore: 85 },
    { verdict: "rejected", phase: "final", revisionCount: 3, isConverged: false, latencyMs: 2000, evidenceCompleteness: 70, defectCategories: ["quality_issue"], scopeViolations: ["read_only_violation"], scopeAdherenceScore: 70, consistencyScore: 60 },
  ];

  const metrics = summarizeJudgeMetrics(records);
  assert.ok(metrics.revisionMetrics);
  assert.ok(metrics.latencyMetrics);
  assert.ok(metrics.evidenceMetrics);
  assert.ok(metrics.defectMetrics);
  assert.ok(metrics.scopeMetrics);
  assert.ok(metrics.consistencyMetrics);

  assert.equal(metrics.revisionMetrics.totalTasks, 2);
  assert.equal(metrics.latencyMetrics.count, 2);
  assert.equal(metrics.evidenceMetrics.count, 2);
  assert.equal(metrics.defectMetrics.totalDefects, 2);
  assert.equal(metrics.scopeMetrics.totalViolations, 1);
  assert.equal(metrics.consistencyMetrics.count, 2);
});

test("summarizeTopJudgeModels ranks models by verdict sample count", () => {
  const records = [
    { verdict: "approved", resolvedModelId: "model-c", resolvedModelVendor: "vendor", resolvedModelVerified: true },
    { verdict: "approved", resolvedModelId: "model-a", resolvedModelVendor: "vendor", resolvedModelVerified: true },
    { verdict: "needs_revision", resolvedModelId: "model-a", resolvedModelVendor: "vendor", resolvedModelVerified: true },
    { verdict: "rejected", resolvedModelId: "model-a", resolvedModelVendor: "vendor", resolvedModelVerified: true },
    { verdict: "needs_input", requestedModelVerifiedId: "model-b" },
    { verdict: "approved", requestedModelVerifiedId: "model-b" },
    { verdict: "approved", requestedModelId: "model-d" },
    { verdict: "approved", requestedModelId: "model-e" },
    { verdict: "approved", requestedModelId: "model-f" },
    { verdict: "approved", resolvedModelId: "model-g" },
    { verdict: "approved" },
  ];

  const models = summarizeTopJudgeModels(records);
  assert.equal(models.length, 5);
  assert.deepEqual(models.slice(0, 2).map((model) => [model.label, model.sampleCount]), [
    ["model-a", 3],
    ["model-b", 2],
  ]);
  assert.deepEqual(models[0].byVerdict, {
    approved: 1,
    needs_revision: 1,
    rejected: 1,
    needs_input: 0,
  });
  assert.equal(summarizeTopJudgeModels(records, 2).length, 2);

  const metrics = summarizeJudgeMetrics(records);
  assert.deepEqual(metrics.topModels, models);
});

test("DEFECT_CATEGORIES, SCOPE_VIOLATION_TYPES, DEFECT_SEVERITIES constants are defined", () => {
  assert.ok(Array.isArray(DEFECT_CATEGORIES));
  assert.ok(DEFECT_CATEGORIES.includes("scope_violation"));
  assert.ok(DEFECT_CATEGORIES.includes("evidence_gap"));

  assert.ok(Array.isArray(SCOPE_VIOLATION_TYPES));
  assert.ok(SCOPE_VIOLATION_TYPES.includes("read_only_violation"));
  assert.ok(SCOPE_VIOLATION_TYPES.includes("scope_expansion"));

  assert.ok(Array.isArray(DEFECT_SEVERITIES));
  assert.ok(DEFECT_SEVERITIES.includes("low"));
  assert.ok(DEFECT_SEVERITIES.includes("critical"));
});

test("normalizeMarketplaceRef handles string and object marketplace references", () => {
  const { normalizeMarketplaceRef } = require("../src/marketplaceDetection");

  assert.equal(normalizeMarketplaceRef(null), null);
  assert.equal(normalizeMarketplaceRef(undefined), null);
  assert.equal(normalizeMarketplaceRef(""), null);

  assert.equal(normalizeMarketplaceRef("UtopikPrompt/aro-marketplace"), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef("UtopikPrompt/aro-marketplace"), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef("utopikprompt/aro-marketplace"), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef("  UtopikPrompt/aro-marketplace  "), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef({ source: "github", repo: "UtopikPrompt/aro-marketplace" }), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef({ source: "github", repo: "utopikprompt/aro-marketplace" }), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef({ owner: "UtopikPrompt", repo: "aro-marketplace" }), "UtopikPrompt/aro-marketplace");
  assert.equal(normalizeMarketplaceRef({ owner: "utopikprompt", repo: "aro-marketplace" }), "UtopikPrompt/aro-marketplace");

  assert.equal(normalizeMarketplaceRef("other/marketplace"), "other/marketplace");
  assert.equal(normalizeMarketplaceRef({ source: "github", repo: "other/marketplace" }), "other/marketplace");
  assert.equal(normalizeMarketplaceRef({ owner: "other", repo: "marketplace" }), "other/marketplace");

  assert.equal(normalizeMarketplaceRef({}), null);
  assert.equal(normalizeMarketplaceRef({ source: "other" }), null);
  assert.equal(normalizeMarketplaceRef({ repo: "only-repo" }), null);
});

test("checkMarketplaceRegistered detects marketplace from various configuration sources", async () => {
  const { MARKETPLACE_REGISTERED_KEY } = require("../src/agentManager");
  const { checkMarketplaceRegistered } = require("../src/marketplaceDetection");

  const mockVscode = {
    workspace: {
      getConfiguration: (section, scope) => {
        if (section === "chat") {
          return {
            get: (key) => {
              if (key === "plugins.marketplaces") {
                return ["UtopikPrompt/aro-marketplace"];
              }
              return undefined;
            },
            inspect: () => ({ defaultValue: true }),
          };
        }
        return {
          get: () => undefined,
          inspect: () => ({ defaultValue: true }),
        };
      },
      workspaceFolders: [{ uri: { fsPath: "/test" } }],
    },
  };

  const mockContext = {
    globalState: {
      get: (key, defaultValue) => {
        if (key === MARKETPLACE_REGISTERED_KEY) return false;
        return defaultValue;
      },
    },
  };

  const result = await checkMarketplaceRegistered(mockVscode, mockContext, MARKETPLACE_REGISTERED_KEY);
  assert.equal(result, true);

  const mockContextWithOverride = {
    globalState: {
      get: (key, defaultValue) => {
        if (key === MARKETPLACE_REGISTERED_KEY) return true;
        return defaultValue;
      },
    },
  };

  const resultWithOverride = await checkMarketplaceRegistered(mockVscode, mockContextWithOverride, MARKETPLACE_REGISTERED_KEY);
  assert.equal(resultWithOverride, true);

  const mockVscodeNoMarketplace = {
    workspace: {
      getConfiguration: (section, scope) => {
        if (section === "chat") {
          return {
            get: (key) => {
              if (key === "plugins.marketplaces") {
                return [];
              }
              return undefined;
            },
            inspect: () => ({ defaultValue: true }),
          };
        }
        return {
          get: () => undefined,
          inspect: () => ({ defaultValue: true }),
        };
      },
      workspaceFolders: [{ uri: { fsPath: "/test" } }],
    },
  };

  const resultNoMarketplace = await checkMarketplaceRegistered(mockVscodeNoMarketplace, mockContext, MARKETPLACE_REGISTERED_KEY);
  assert.equal(resultNoMarketplace, false);

  const resultWithoutAttestation = await checkMarketplaceRegistered(
    mockVscodeNoMarketplace,
    mockContextWithOverride,
    MARKETPLACE_REGISTERED_KEY,
    { includeAttestation: false },
  );
  assert.equal(
    resultWithoutAttestation,
    false,
    "startup reminders must ignore stale manual marketplace attestations",
  );
});

test("checkMarketplaceRegistered detects object-form marketplace references", async () => {
  const { MARKETPLACE_REGISTERED_KEY } = require("../src/agentManager");
  const { checkMarketplaceRegistered } = require("../src/marketplaceDetection");

  const mockVscode = {
    workspace: {
      getConfiguration: (section, scope) => {
        if (section === "chat") {
          return {
            get: (key) => {
              if (key === "plugins.marketplaces") {
                return [
                  { source: "github", repo: "UtopikPrompt/aro-marketplace" },
                  { owner: "UtopikPrompt", repo: "aro-marketplace" },
                ];
              }
              return undefined;
            },
            inspect: () => ({ defaultValue: true }),
          };
        }
        return {
          get: () => undefined,
          inspect: () => ({ defaultValue: true }),
        };
      },
      workspaceFolders: [{ uri: { fsPath: "/test" } }],
    },
  };

  const mockContext = {
    globalState: {
      get: (key, defaultValue) => {
        if (key === MARKETPLACE_REGISTERED_KEY) return false;
        return defaultValue;
      },
    },
  };

  const result = await checkMarketplaceRegistered(mockVscode, mockContext, MARKETPLACE_REGISTERED_KEY);
  assert.equal(result, true);
});

