import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const { createRegressionView } = require("../src/regressionView.js");
const { createRegressionRunner } = require("../src/regressionRunner.js");

const entries = Array.from({ length: 20 }, (_, index) => ({
  id: `RP-${String(index + 1).padStart(2, "0")}`,
  title: `Scenario ${index + 1}`,
  expected: { route: "single" },
}));

function batch({ completed = 0, eligible = true, reason = null } = {}) {
  return {
    id: "batch-private-123",
    state: "EXECUTING",
    onFailPolicy: "stopAfterThree",
    updatedAt: "2026-01-01T00:00:00.000Z",
    progress: {
      completed,
      total: 20,
      onFailPolicy: "stopAfterThree",
      nextCatalogId: completed < 20 ? entries[completed].id : null,
      canStartAutomation: eligible,
      outcomes: entries.slice(0, completed).map((entry, index) => ({
        catalogId: entry.id,
        outcome: index === 1 ? "FAIL" : index === 2 ? "FAIL" : "PASS",
      })),
      executionEligibility: {
        eligible,
        activeCorrelationIds: [],
        reason,
      },
    },
  };
}

async function renderView({
  batches = [],
  runs = [],
  writable = true,
  readOnlyReason = null,
  executionResult = null,
  automationStatus = null,
} = {}) {
  const webview = { html: "", async postMessage() {} };
  const panel = {
    webview,
    reveal() {},
    onDidDispose() {},
  };
  webview.onDidReceiveMessage = () => {};
  const runner = {
    initialized: Promise.resolve(),
    readCatalog: () => ({
      executable: true,
      errors: [],
      entries,
      fingerprint: "fingerprint-private",
    }),
    health: () => ({ writable, readOnlyReason }),
    automationStatus: () => automationStatus,
    settleExpiredExecutions: async () => {},
    listBatches: async () => batches,
    list: async () => runs,
    lastExecutionResult: () => executionResult,
  };
  const vscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => panel },
  };

  await createRegressionView({
    vscode,
    context: {},
    runner,
    runCommandId: "run-regression",
  }).show();
  await waitFor(() => webview.html.includes('id="scenario-list-section"'));
  return webview.html;
}

async function waitFor(predicate) {
  for (let index = 0; index < 100; index += 1) {
    if (predicate()) return;
    await new Promise((resolve) => setImmediate(resolve));
  }
  assert.fail("condition was not reached");
}

function newRunPanel(html) {
  const start = html.indexOf('<section id="scenario-list-section"');
  const end = html.indexOf('<div class="stats"', start >= 0 ? start : 0);
  if (end < 0) {
    const history = html.indexOf('<section id="run-history"', start >= 0 ? start : 0);
    return html.slice(
      start >= 0 ? start : 0,
      history >= 0 ? history : html.indexOf("<script>"),
    );
  }
  return html.slice(start >= 0 ? start : 0, end);
}

function runsPanel(html) {
  const stats = html.indexOf('<div class="stats"');
  const history = html.indexOf('<section id="run-history"');
  const start = stats >= 0 ? stats : history >= 0 ? history : html.indexOf("<script>");
  return html.slice(start >= 0 ? start : 0, html.indexOf("<script>"));
}

function defaultView(html) {
  return html.slice(0, html.indexOf("<script>"));
}

async function renderHarness({
  batches = [],
  runs = [],
  savedWebviewState = {},
  automationStatus = null,
  executionResult = null,
  executeCommand = async () => ({
    accepted: true,
    outcome: "AWAITING_CALLBACK",
  }),
  showWarningMessage = async () => "Start automated regression",
  controlResult = { id: "run-active" },
} = {}) {
  let messageHandler = null;
  let disposeHandler = null;
  let runnerAutomationStatus = automationStatus;
  const postedMessages = [];
  const copiedTexts = [];
  const informationMessages = [];
  const errorMessages = [];
  const warningMessages = [];
  const controlCalls = [];
  const webviewMessageHandlers = new Set();

  const webviewState = { ...savedWebviewState };
  const webview = {
    html: "",
    async postMessage(message) {
      postedMessages.push(message);
      for (const handler of webviewMessageHandlers) handler({ data: message });
    },
    onDidReceiveMessage(handler) {
      messageHandler = handler;
    },
  };
  const panel = {
    webview,
    reveal() {},
    onDidDispose(handler) {
      disposeHandler = handler;
    },
  };
  const runner = {
    initialized: Promise.resolve(),
    readCatalog: () => ({
      executable: true,
      errors: [],
      entries,
      fingerprint: "fingerprint-private",
    }),
    health: () => ({
      writable: true,
      readOnlyReason: null,
    }),
    automationStatus: () => runnerAutomationStatus,
    settleExpiredExecutions: async () => {},
    createBatch: async ({ catalogIds, onFailPolicy = "stopAfterThree" }) => {
      const created = batch({ completed: 0 });
      created.id = `batch-created-${batches.length + 1}`;
      created.catalogIds = [...catalogIds];
      created.selectedCatalogIds = [...catalogIds];
      created.onFailPolicy = onFailPolicy;
      created.consecutiveFails = 0;
      created.progress.total = catalogIds.length;
      created.progress.outcomes = catalogIds.map((catalogId) => ({
        catalogId,
        outcome: "NOT_STARTED",
      }));
      batches.push(created);
      return created;
    },
    getBatch: async (id) => batches.find((candidate) => candidate.id === id) ?? null,
    get: async (id) => runs.find((candidate) => candidate.id === id) ?? null,
    deleteBatch: async (id) => {
      const index = batches.findIndex((candidate) => candidate.id === id);
      if (index >= 0) batches.splice(index, 1);
      for (let runIndex = runs.length - 1; runIndex >= 0; runIndex -= 1) {
        if (runs[runIndex].batchId === id) runs.splice(runIndex, 1);
      }
      return {
        accepted: index >= 0,
        outcome: index >= 0 ? "DELETE_COMPLETED" : "DELETE_FAILED",
        reason: index >= 0
          ? "The regression run and its scenario results were deleted."
          : "The regression run no longer exists.",
        activeCorrelationIds: [],
      };
    },
    resetRegressionState: async () => {
      batches.splice(0);
      runs.splice(0);
      runnerAutomationStatus = null;
      executionResult = {
        accepted: true,
        outcome: "RESET_COMPLETED",
        reason: "A fresh writable v3 regression store was initialized.",
        activeCorrelationIds: [],
      };
      return executionResult;
    },
    listBatches: async () => batches,
    list: async () => runs,
    lastExecutionResult: () => executionResult,
    cancel: async (...args) => {
      controlCalls.push(["cancel", ...args]);
      return controlResult;
    },
    finalizeUnknown: async (...args) => {
      controlCalls.push(["finalizeUnknown", ...args]);
      return controlResult;
    },
    skip: async (...args) => {
      controlCalls.push(["skip", ...args]);
      return controlResult;
    },
  };
  const view = createRegressionView({
    vscode: {
      ViewColumn: { Active: 1 },
      window: {
        createWebviewPanel: () => panel,
        showWarningMessage: async (...args) => {
          warningMessages.push(args[0]);
          return showWarningMessage(...args);
        },
        showErrorMessage(message) {
          errorMessages.push(message);
        },
        showInformationMessage(message) {
          informationMessages.push(message);
        },
      },
      env: {
        clipboard: {
          async writeText(text) {
            copiedTexts.push(text);
          },
        },
      },
      commands: {
        executeCommand,
      },
    },
    context: {},
    runner,
    runCommandId: "run-regression",
  });
  view.show();
  await waitFor(() => webview.html.includes('id="scenario-list-section"'));
  return {
    webview,
    webviewState,
    view,
    runner,
    batches,
    postedMessages,
    copiedTexts,
    informationMessages,
    errorMessages,
    warningMessages,
    controlCalls,
    send: (message) => messageHandler(message),
    setExecutionResult: (result) => { executionResult = result; },
    addWebviewMessageHandler: (handler) => webviewMessageHandlers.add(handler),
    dispose: () => disposeHandler(),
  };
}

function renderWebviewScript(harness) {
  const script = harness.webview.html.match(/<script>\s*([\s\S]*?)\s*<\/script>/)?.[1];
  assert.ok(script, "rendered webview script is present");
  const startMarkupPresent = harness.webview.html.includes('id="startRegression"');
  const startButton = {
    dataset: {
      enabled: startMarkupPresent
        ? harness.webview.html.match(
          /id="startRegression"[\s\S]*?data-enabled="([^"]*)"/,
        )?.[1] ?? "false"
        : "true",
    },
    disabled: startMarkupPresent
      ? /id="startRegression"[\s\S]*?disabled/.test(
        harness.webview.html.slice(
          harness.webview.html.indexOf('id="startRegression"'),
          harness.webview.html.indexOf("</button>",
            harness.webview.html.indexOf('id="startRegression"')) + 9,
        ),
      )
      : false,
    addEventListener(type, handler) {
      if (type === "click") this.clickHandler = handler;
    },
  };
  const status = {
    hidden: true,
    innerHTML: "",
    textContent: "",
    replaceChildren() {
      this.textContent = "";
    },
    append(node) {
      this.textContent += node.textContent;
    },
  };
  const onFailPolicy = {
    value: "stopAfterThree",
  };
  const selectAll = {
    addEventListener(type, handler) {
      if (type === "click") this.clickHandler = handler;
    },
  };
  const selectNone = {
    addEventListener(type, handler) {
      if (type === "click") this.clickHandler = handler;
    },
  };
  const nodes = new Map([
    ["startRegression", startButton],
    ["execution-status", status],
    ["onFailPolicy", onFailPolicy],
    ["selectAll", selectAll],
    ["selectNone", selectNone],
  ]);
  let scenarioInputs = [...harness.webview.html.matchAll(
    /class="scenario" data-scenario="([^"]+)"([^>]*)>/g,
  )].map(([, scenario, attributes]) => ({
    checked: /\bchecked\b/.test(attributes),
    dataset: { scenario },
    addEventListener(type, handler) {
      if (type === "change") this.changeHandler = handler;
    },
  }));
  if (scenarioInputs.length === 0) {
    scenarioInputs = entries.map((entry) => ({
      checked: true,
      dataset: { scenario: entry.id },
      addEventListener(type, handler) {
        if (type === "change") this.changeHandler = handler;
      },
    }));
  }
  const scenarioRows = [...harness.webview.html.matchAll(
    /data-scenario-row="([^"]+)"/g,
  )].map(([, scenario]) => ({
    dataset: { scenarioRow: scenario },
  }));
  const tabButtons = [...harness.webview.html.matchAll(
    /<button class="tab" id="tab-([^"]+)"[\s\S]*?data-tab="([^"]+)">[^<]+<\/button>/g,
  )].map(([, id, tab]) => ({
    dataset: { tab },
    id: `tab-${id}`,
    tabIndex: tab === "new-run" ? 0 : -1,
    setAttribute(name, value) {
      this[name] = value;
    },
    addEventListener(type, handler) {
      this[`${type}Handler`] = handler;
    },
    focus() {
      this.focused = true;
    },
  }));
  const tabPanels = ["new-run", "runs"].map((tab) => ({
    dataset: { tabPanel: tab },
    hidden: tab !== "new-run",
  }));
  const batchButtons = [...harness.webview.html.matchAll(
    /<button class="batch-row"[\s\S]*?data-batch="([^"]+)"/g,
  )].map(([, batchId]) => ({
    dataset: { batch: batchId },
    addEventListener(type, handler) {
      if (type === "click") this.clickHandler = handler;
    },
  }));
  const document = {
    getElementById: (id) => nodes.get(id) ?? null,
    querySelectorAll: (selector) => {
      if (selector === ".batch-row[data-batch]") return batchButtons;
      if (selector === ".scenario" || selector === ".scenario:checked") {
        return selector.endsWith(":checked")
          ? scenarioInputs.filter((input) => input.checked)
          : scenarioInputs;
      }
      if (selector === "[data-scenario-row]") return scenarioRows;
      if (selector === "[data-tab]") return tabButtons;
      if (selector === "[data-tab-panel]") return tabPanels;
      return [];
    },
    createTextNode: (textContent) => ({ textContent }),
    createElement: () => ({
      textContent: "",
      className: "",
      dataset: {},
      addEventListener() {},
      append(...nodes) {
        this.textContent = (this.textContent || "") +
          nodes.map((node) => node.textContent ?? "").join("");
      },
    }),
  };
  const window = {
    scrollY: 0,
    addEventListener(type, handler) {
      if (type === "message") harness.addWebviewMessageHandler(handler);
    },
    scrollTo() {},
  };
  let lastMessage = Promise.resolve();
  runInNewContext(script, {
    acquireVsCodeApi: () => ({
      getState: () => harness.webviewState,
      setState: (next) => Object.assign(harness.webviewState, next),
      postMessage: (message) => {
        lastMessage = Promise.resolve(harness.send(message));
        return lastMessage;
      },
    }),
    document,
    window,
    requestAnimationFrame: (callback) => callback(),
  });
  return {
    async clickStart() {
      assert.equal(typeof startButton.clickHandler, "function");
      startButton.clickHandler({ currentTarget: startButton });
    },
    clickSelectAll() {
      assert.equal(typeof selectAll.clickHandler, "function");
      selectAll.clickHandler();
    },
    clickSelectNone() {
      assert.equal(typeof selectNone.clickHandler, "function");
      selectNone.clickHandler();
    },
    changeScenario(scenario, checked) {
      const input = scenarioInputs.find((candidate) =>
        candidate.dataset.scenario === scenario);
      assert.ok(input, `scenario ${scenario} is rendered`);
      assert.equal(typeof input.changeHandler, "function");
      input.checked = checked;
      input.changeHandler();
    },
    async clickTab(tab) {
      const button = tabButtons.find((candidate) => candidate.dataset.tab === tab);
      assert.ok(button, `tab ${tab} is rendered`);
      assert.equal(typeof button.clickHandler, "function");
      button.clickHandler();
    },
    async clickBatch(batchId) {
      const button = batchButtons.find((candidate) =>
        candidate.dataset.batch === batchId);
      assert.ok(button, `run ${batchId} is rendered`);
      assert.equal(typeof button.clickHandler, "function");
      button.clickHandler();
      await lastMessage;
    },
    async settle() {
      await lastMessage;
    },
    startButton,
    status,
    scenarioInputs,
    tabButtons,
    tabPanels,
  };
}

test("runner readiness is based on the local catalog, not a private model request", async () => {
  const harness = await renderHarness({
    batches: [batch()],
  });

  assert.match(harness.webview.html, /<span class="play-icon"[^>]*>▶<\/span>Run batch/);
  assert.match(harness.webview.html, /Copilot Chat/i);
  assert.doesNotMatch(harness.webview.html, /selectChatModels|model-unavailable/);
});

test("show creates and paints the webview before slow runner readiness resolves", async () => {
  let resolveReady;
  let panelCreated = false;
  let catalogReads = 0;
  const initialized = new Promise((resolve) => { resolveReady = resolve; });
  const webview = {
    html: "",
    async postMessage() {},
    onDidReceiveMessage() {},
  };
  const panel = {
    webview,
    reveal() {},
    onDidDispose() {},
  };
  const view = createRegressionView({
    vscode: {
      ViewColumn: { Active: 1 },
      window: { createWebviewPanel: () => { panelCreated = true; return panel; } },
    },
    context: {},
    runner: {
      initialized,
      readCatalog: () => {
        catalogReads += 1;
        return { executable: true, errors: [], entries, fingerprint: "fingerprint" };
      },
      health: () => ({ writable: true, readOnlyReason: null }),
      automationStatus: () => null,
      settleExpiredExecutions: async () => {},
      listBatches: async () => [],
      list: async () => [],
    },
    runCommandId: "run-regression",
  });

  view.show();
  assert.equal(panelCreated, true);
  assert.match(webview.html, /<h1>Regression<\/h1>/);
  assert.match(webview.html, /role="status"[^>]*>Loading regression runs/);
  assert.equal(catalogReads, 0);
  resolveReady();
  await waitFor(() => webview.html.includes('id="scenario-list-section"'));
  assert.equal(catalogReads, 1);
});

test("confirmed rerun immediately publishes observable execution progress", async () => {
  let release;
  const currentBatch = batch();
  let commandOptions;
  const execution = new Promise((resolve) => { release = resolve; });
  const harness = await renderHarness({
    batches: [currentBatch],
    executeCommand: async (_command, options) => {
      commandOptions = options;
      return execution;
    },
  });

  const start = harness.send({
    type: "startBatch",
    batchId: currentBatch.id,
    catalogIds: [],
  });
  for (let index = 0; index < 100; index += 1) {
    if (harness.postedMessages.some((message) =>
      message.type === "executionProgress")) break;
    await new Promise((resolve) => setImmediate(resolve));
  }

  assert.equal(commandOptions.action, "rerunBatchAutomation");
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionProgress"
    && /Copilot Chat.*Aro/i.test(message.message)));

  release({ accepted: true, outcome: "AWAITING_CALLBACK" });
  await start;
});

test("Continue sends the batch Continue action and opens the next pending scenario", async () => {
  let release;
  let commandOptions;
  const currentBatch = batch({ completed: 1, eligible: true, reason: "Handoff is eligible." });
  currentBatch.progress.nextCatalogId = "RP-02";
  currentBatch.progress.continueCatalogId = "RP-02";
  currentBatch.progress.canContinue = true;
  currentBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
    { catalogId: "RP-02", outcome: "NOT_STARTED" },
  ];
  const execution = new Promise((resolve) => { release = resolve; });
  const harness = await renderHarness({
    batches: [currentBatch],
    executeCommand: async (_command, options) => {
      commandOptions = options;
      return execution;
    },
  });

  const continued = harness.send({
    type: "continueBatch",
    batchId: currentBatch.id,
    catalogId: "RP-02",
  });
  await waitFor(() => commandOptions !== undefined);
  release({ accepted: true, outcome: "AWAITING_CALLBACK" });
  await continued;

  assert.equal(commandOptions.action, "continueBatchAutomation");
  assert.equal(commandOptions.batchId, currentBatch.id);
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionProgress"
    && /next NOT_STARTED scenario/i.test(message.message)));
});

test("confirmed new run becomes the current run while Chat handoff is pending", async () => {
  let release;
  let commandOptions;
  const execution = new Promise((resolve) => { release = resolve; });
  const harness = await renderHarness({
    executeCommand: async (_command, options) => {
      commandOptions = options;
      return execution;
    },
  });
  const rendered = renderWebviewScript(harness);

  await rendered.clickStart();
  await new Promise((resolve) => setImmediate(resolve));
  assert.ok(commandOptions, `posted=${JSON.stringify(harness.postedMessages)}`);

  const createdBatchId = commandOptions.batchId;
  assert.equal(harness.webviewState.selectedBatchId, createdBatchId);
  assert.equal(harness.webviewState.expandedBatchId, createdBatchId);
  assert.match(harness.webview.html, new RegExp(`data-batch="${createdBatchId}"`));
  assert.doesNotMatch(harness.webview.html, /class="tab"|tab-panel/);

  await harness.view.refresh();
  const refreshed = renderWebviewScript(harness);
  assert.match(harness.webview.html, new RegExp(`data-batch="${createdBatchId}"`));

  release({ accepted: true, outcome: "AWAITING_CALLBACK" });
  await rendered.settle();
});

test("rendered Start run click confirms, starts execution, and shows exact failure", async () => {
  const currentBatch = batch();
  const failure = "The exact Aro tool set is unavailable: aroPrepareDispatch.";
  let confirmations = 0;
  let commandOptions;
  let harness;
  harness = await renderHarness({
    batches: [currentBatch],
    showWarningMessage: async () => {
      confirmations += 1;
      return "Start automated regression";
    },
    executeCommand: async (_command, options) => {
      commandOptions = options;
      harness.setExecutionResult({
        accepted: false,
        outcome: "FAIL",
        scope: "global",
        reason: failure,
      });
      return { accepted: false, outcome: "FAIL", reason: failure, scope: "global" };
    },
  });
  const rendered = renderWebviewScript(harness);

  await harness.send({
    type: "startBatch",
    catalogIds: entries.map((entry) => entry.id),
  });

  assert.equal(confirmations, 1);
  assert.equal(commandOptions.action, "startBatchAutomation");
  assert.match(commandOptions.batchId, /^batch-created-/);
  assert.equal(harness.webviewState.selectedBatchId, commandOptions.batchId);
  assert.equal(harness.webviewState.expandedBatchId, commandOptions.batchId);
  assert.match(rendered.status.textContent, /Action needed|Latest result/);
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionError"
    && message.message.includes(failure)));
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionProgress"));
});

test("default one-page regression view shows scenarios and folds prior batches", async () => {
  const first = { ...batch({ completed: 3 }), id: "batch-newest" };
  const second = {
    ...batch({ completed: 1 }),
    id: "batch-older",
    state: "COMPLETE",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  const html = await renderView({ batches: [first, second] });
  const start = newRunPanel(html);
  const visible = runsPanel(html);

  assert.match(html, /<h1 id="overview-title">Regression<\/h1>/);
  assert.match(start, /<span class="play-icon"[^>]*>▶<\/span>Run batch/);
  assert.match(start, /data-action="rerun-batch"[\s\S]*?data-batch="batch-newest"[\s\S]*?>\s*<span class="play-icon"[^>]*>▶<\/span>Rerun batch<\/button>/);
  assert.match(start, /data-action="delete-batch"[\s\S]*?data-batch="batch-newest"[\s\S]*?>Delete run<\/button>/);
  assert.match(html, /<strong>1<\/strong><span>Passed<\/span>/);
  assert.match(html, /<strong>2<\/strong><span>Failed<\/span>/);
  assert.match(html, /3\/20 complete/);
  assert.doesNotMatch(html, /Current run|id="current-run-section"|current-run-card/);
  assert.match(html, /batch-newest/);
  assert.match(html, /batch-older/);
  assert.match(html, /2026-01-01T00:00:00\.000Z/);
  assert.match(html, /Complete/);
  assert.equal((visible.match(/class="batch-card/g) ?? []).length, 1);
  assert.doesNotMatch(html, /id="run-results-|<th>Scenario<\/th>/);
  assert.doesNotMatch(html, /Catalog expectations|catalog-expectations|class="tab"|tab-panel/);
  assert.doesNotMatch(
    html,
    /Batch JSON|report JSON|Create a batch to generate a report/i,
  );
  assert.doesNotMatch(html, /Progress data/i);
  assert.doesNotMatch(html, /chronological log|event log/i);
});

test("FAIL row offers persisted expected, observed, mismatch, and callback details", async () => {
  const currentBatch = batch({ completed: 3 });
  const expectedResult = { route: ["single", "live"] };
  const observedResult = { route: "competitive" };
  const harness = await renderHarness({
    batches: [currentBatch],
    runs: [{
      id: "run-failed",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{ id: "attempt-failed", correlationId: "correlation-failed", state: "FAIL" }],
      events: [{
        type: "completion",
        correlationId: "correlation-failed",
        outcome: "FAIL",
        expectedResult,
        result: observedResult,
        comparison: {
          mismatches: [{
            field: "route",
            expected: ["single", "live"],
            observed: "competitive",
          }],
        },
        evidence: {
          checks: [{ name: "aro-regression-completion-callback", outcome: "passed" }],
        },
      }],
    }],
  });
  const report = harness.webview.html.slice(
    harness.webview.html.indexOf('<details class="failure-details">'),
    harness.webview.html.indexOf(
      "</details>",
      harness.webview.html.indexOf('<details class="failure-details">'),
    ),
  );
  assert.match(report, /Failure details/);
  assert.match(report, /Mismatched fields:[\s\S]*route/);
  assert.match(report, /Expected[\s\S]*Observed/);
  assert.match(report, /one of: single, live/);
  assert.match(report, /competitive/);
  assert.match(report, /aro-regression-completion-callback: passed/);
  assert.match(report, /not the Chat transcript/);
});

test("FAIL row exposes Copy failure details and copies a concise persisted diagnostic", async () => {
  const currentBatch = batch({ completed: 3 });
  const harness = await renderHarness({
    batches: [currentBatch],
    runs: [{
      id: "run-failed-copy",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{
        id: "attempt-failed-copy",
        correlationId: "correlation-failed-copy",
        state: "FAIL",
        terminalReason: "Completion callback rejected the observed route.",
      }],
      events: [{
        type: "completion",
        correlationId: "correlation-failed-copy",
        outcome: "FAIL",
        reason: "The route result did not match catalog expectations.",
        expectedResult: { route: ["single", "live"], status: "ready" },
        result: { route: "competitive", status: "ready" },
        comparison: {
          mismatches: [{
            field: "route",
            expected: ["single", "live"],
            observed: "competitive",
          }],
        },
        evidence: {
          checks: [
            { name: "callback-attestation", outcome: "passed" },
            { name: "worktree-preserved", outcome: "failed" },
          ],
        },
      }],
    }],
  });

  assert.match(harness.webview.html,
    /data-action="copy-failure"[\s\S]*?data-run="run-failed-copy"[\s\S]*?>Copy failure details<\/button>/);

  await harness.send({
    type: "copyFailure",
    runId: "run-failed-copy",
    batchId: currentBatch.id,
  });

  assert.equal(harness.copiedTexts.length, 1);
  const text = harness.copiedTexts[0];
  assert.match(text, /Scenario: RP-02 — Scenario 2/);
  assert.match(text, new RegExp(`Run ID: run-failed-copy`));
  assert.match(text, new RegExp(`Batch ID: ${currentBatch.id}`));
  assert.match(text, /Mismatch fields: route/);
  assert.match(text, /route: expected=\[?single, live\]?; observed=competitive/);
  assert.match(text, /callback-attestation: passed/);
  assert.match(text, /worktree-preserved: failed/);
  assert.match(text, /Recorded failure reason: The route result did not match catalog expectations\./);
  assert.ok(harness.informationMessages.some((message) =>
    /Failure details copied/.test(message)));
});

test("FAIL copy never invents a mismatch when comparison payload is missing", async () => {
  const currentBatch = batch({ completed: 3 });
  const harness = await renderHarness({
    batches: [currentBatch],
    runs: [{
      id: "run-fail-no-comparison",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{
        id: "attempt-fail-no-comparison",
        correlationId: "correlation-fail-no-comparison",
        state: "FAIL",
        terminalOutcome: "FAIL",
        terminalReason: "Callback was terminal but omitted comparison details.",
      }],
      events: [{
        type: "completion",
        correlationId: "correlation-fail-no-comparison",
        outcome: "FAIL",
        reason: "Callback was terminal but omitted comparison details.",
        evidence: { checks: [] },
      }],
    }],
  });
  await harness.send({
    type: "copyFailure",
    runId: "run-fail-no-comparison",
    batchId: currentBatch.id,
  });
  const text = harness.copiedTexts[0];
  assert.match(text, /Outcome: FAIL/);
  assert.match(text, /Mismatch fields: none recorded/);
  assert.match(text, /No comparable expected\/observed payload was recorded/);
  assert.doesNotMatch(text, /Observed values differ|fields differ/i);
});

test("FAIL row exposes details and copies its execution diagnostic", async () => {
  const currentBatch = batch({ completed: 3 });
  currentBatch.progress.outcomes[1].outcome = "PASS";
  const reason = "Aro's Preflight Judge tool is not exposed in this Chat session.";
  const harness = await renderHarness({
    batches: [currentBatch],
    runs: [{
      id: "run-blocked",
      batchId: currentBatch.id,
      catalogId: "RP-03",
      attempts: [{
        id: "attempt-blocked",
        correlationId: "correlation-blocked",
        requestId: "request-blocked",
        state: "FAIL",
        terminalOutcome: "FAIL",
        outcomeScope: "scenario",
        outcomeReason: reason,
      }],
      events: [{
        type: "completion",
        correlationId: "correlation-blocked",
        requestId: "request-blocked",
        outcome: "FAIL",
        reason,
        scope: "scenario",
        evidence: {
          checks: [
            { name: "aro-regression-completion-callback", outcome: "passed" },
            { name: "required-preflight-tool", outcome: "unavailable" },
          ],
        },
      }],
    }],
  });
  const visible = harness.webview.html;

  assert.match(visible, />Failed<\/span>/);
  assert.match(visible, /Scenario 3/);
  assert.match(visible, new RegExp(reason.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")));
  assert.match(visible, /<details class="failure-details">/);
  assert.match(visible, /Failure details/);
  assert.match(visible, /required-preflight-tool: unavailable/);
  assert.match(visible, /data-action="copy-failure"[\s\S]*?>Copy failure details<\/button>/);

  await harness.send({
    type: "copyFailure",
    runId: "run-blocked",
    batchId: currentBatch.id,
  });
  assert.equal(harness.copiedTexts.length, 1);
  const text = harness.copiedTexts[0];
  assert.match(text, /Aro regression failure/);
  assert.match(text, /Outcome: FAIL/);
  assert.match(text, /Recorded failure reason: Aro's Preflight Judge tool is not exposed/);
  assert.match(text, /aro-regression-completion-callback: passed/);
  assert.match(text, /required-preflight-tool: unavailable/);
  assert.doesNotMatch(text, /Mismatch fields:.*route/);
});

test("running view shows waiting status with expiry and plain recovery actions", async () => {
  const currentBatch = batch({ completed: 1 });
  currentBatch.progress.executionEligibility.activeCorrelationIds = ["correlation-private"];
  const html = await renderView({
    batches: [currentBatch],
    automationStatus: {
      active: true,
      batchId: currentBatch.id,
      correlationId: "correlation-private",
      cancellable: true,
    },
    runs: [{
      id: "run-private",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      attempts: [{
        id: "attempt-private",
        correlationId: "correlation-private",
        requestId: "request-private",
        state: "EXECUTING",
        expiresAt: "2026-01-01T00:30:00.000Z",
      }],
      events: [],
    }],
  });
  const visible = defaultView(html);

  assert.match(
    visible,
    /id="startRegression"[\s\S]*?disabled>\s*<span class="play-icon"[^>]*>▶<\/span>Run batch/,
  );
  assert.match(visible, /Waiting for Aro to finish/i);
  assert.match(visible, /2026-01-01T00:30:00\.000Z/);
  assert.match(visible, />Stop tracking<\/button>/);
  assert.match(visible, />Mark result failed<\/button>/);
  assert.doesNotMatch(
    visible.replace(/<[^>]+>/g, " "),
    /correlation-private|attempt-private/,
  );
});

test("active EXECUTING status remains visible and offers a refresh action without local cancellation", async () => {
  const currentBatch = batch({ completed: 1 });
  currentBatch.progress.executionEligibility.activeCorrelationIds = ["correlation-private"];
  const html = await renderView({
    batches: [currentBatch],
    automationStatus: {
      active: true,
      batchId: currentBatch.id,
      correlationId: "correlation-private",
      cancellable: false,
    },
    runs: [{
      id: "run-private",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{
        id: "attempt-private",
        correlationId: "correlation-private",
        state: "EXECUTING",
      }],
      events: [],
    }],
  });
  const visible = defaultView(html);

  assert.match(visible, /Aro is running Scenario 2 in Copilot Chat/);
  assert.match(visible, /data-control="refresh">Refresh<\/button>/);
  assert.doesNotMatch(visible, />Stop tracking<\/button>/);
});

test("paused batch with a terminal result offers Continue only for the next NOT_STARTED scenario", async () => {
  const currentBatch = batch({ completed: 1, eligible: true, reason: "Handoff is eligible." });
  currentBatch.progress.nextCatalogId = "RP-02";
  currentBatch.progress.continueCatalogId = "RP-02";
  currentBatch.progress.canContinue = true;
  currentBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
    { catalogId: "RP-02", outcome: "NOT_STARTED" },
  ];
  const html = await renderView({
    batches: [currentBatch],
  });
  const visible = defaultView(html);

  assert.match(
    visible,
    /data-action="continue-batch"[\s\S]*?data-catalog="RP-02"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Continue/,
  );
  assert.match(
    newRunPanel(html),
    /<\/ul>\s*<div class="toolbar batch-actions">[\s\S]*?<label class="on-fail-policy"[\s\S]*?data-action="continue-batch"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Continue/,
  );
});

test("stale RUNNING batch with a terminal result and no callback offers Continue", async () => {
  const currentBatch = batch({ completed: 2, eligible: true, reason: "Handoff is eligible." });
  currentBatch.state = "RUNNING";
  currentBatch.progress.nextCatalogId = "RP-03";
  currentBatch.progress.continueCatalogId = "RP-03";
  currentBatch.progress.canContinue = true;
  currentBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
    { catalogId: "RP-02", outcome: "PASS" },
    { catalogId: "RP-03", outcome: "NOT_STARTED" },
  ];
  const html = await renderView({
    batches: [currentBatch],
  });
  const visible = defaultView(html);

  assert.match(
    visible,
    /data-action="continue-batch"[\s\S]*?data-catalog="RP-03"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Continue/,
  );
  assert.doesNotMatch(visible, /Waiting for Aro/i);
});

test("Continue is hidden for active callbacks, complete batches, global blockers, and cancellation", async () => {
  const activeBatch = batch({ completed: 1, eligible: false, reason: "Active callback." });
  activeBatch.progress.nextCatalogId = null;
  activeBatch.progress.canContinue = false;
  activeBatch.progress.executionEligibility.activeCorrelationIds = ["correlation-active"];
  activeBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
  ];

  const completeBatch = batch({ completed: 20, eligible: false, reason: "Batch complete." });
  completeBatch.progress.completed = 20;
  completeBatch.progress.nextCatalogId = null;
  completeBatch.progress.canContinue = false;
  completeBatch.progress.executionEligibility.eligible = false;
  completeBatch.progress.outcomes = entries.map((entry) => ({
    catalogId: entry.id,
    outcome: "PASS",
  }));

  const globalBatch = batch({ completed: 1, eligible: false, reason: "Global blocker." });
  globalBatch.progress.nextCatalogId = null;
  globalBatch.progress.canContinue = false;
  globalBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "FAIL", scope: "global" },
    { catalogId: "RP-02", outcome: "NOT_STARTED" },
  ];

  const cancelledBatch = batch({ completed: 1, eligible: false, reason: "Cancelled." });
  cancelledBatch.state = "CANCELLED";
  cancelledBatch.progress.nextCatalogId = null;
  cancelledBatch.progress.canContinue = false;
  cancelledBatch.progress.outcomes = [
    { catalogId: "RP-01", outcome: "CANCELLED" },
  ];

  const html = await renderView({
    batches: [activeBatch, completeBatch, globalBatch, cancelledBatch],
  });
  assert.doesNotMatch(defaultView(html), /data-action="continue-batch"/);
});

test("reloaded stale active state is not presented as a stoppable request", async () => {
  const currentBatch = batch({ completed: 1 });
  currentBatch.progress.executionEligibility.activeCorrelationIds = ["correlation-stale"];
  currentBatch.progress.executionEligibility.eligible = false;
  currentBatch.progress.executionEligibility.reason =
    "Handoff blocked while an active regression correlation is awaiting settlement.";
  const html = await renderView({
    batches: [currentBatch],
    runs: [{
      id: "run-stale",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      attempts: [{
        id: "attempt-stale",
        correlationId: "correlation-stale",
        state: "EXECUTING",
      }],
      events: [],
    }],
  });
  const visible = defaultView(html);

  assert.doesNotMatch(visible, />Stop tracking<\/button>/);
  assert.match(visible, /<strong>Action needed<\/strong>/);
  assert.match(visible, /active regression correlation is awaiting settlement/i);
});

test("reset from stale EXECUTING state clears batches and reports RESET_COMPLETED", async () => {
  const staleBatch = batch({ completed: 1 });
  staleBatch.progress.nextCatalogId = null;
  staleBatch.progress.canContinue = false;
  staleBatch.progress.executionEligibility.activeCorrelationIds = ["correlation-stale"];
  staleBatch.progress.executionEligibility.eligible = false;
  staleBatch.progress.executionEligibility.reason =
    "Handoff blocked while an active regression correlation is awaiting settlement.";
  const staleRun = {
    id: "run-stale",
    batchId: staleBatch.id,
    catalogId: "RP-02",
    title: "Scenario 2",
    attempts: [{
      id: "attempt-stale",
      correlationId: "correlation-stale",
      state: "EXECUTING",
    }],
    events: [],
  };
  const batches = [staleBatch];
  const runs = [staleRun];
  const harness = await renderHarness({
    batches,
    runs,
    savedWebviewState: {
      selectedBatchId: staleBatch.id,
      expandedBatchId: staleBatch.id,
    },
    automationStatus: {
      active: true,
      cancellable: true,
      correlationId: "correlation-stale",
      batchId: staleBatch.id,
    },
    showWarningMessage: async () => "Reset regression state",
  });

  const resetScript = renderWebviewScript(harness);
  await harness.send({ type: "resetState" });

  assert.deepEqual(batches, []);
  assert.deepEqual(runs, []);
  assert.equal(harness.webviewState.selectedBatchId ?? null, null);
  assert.equal(harness.webviewState.expandedBatchId ?? null, null);
  assert.equal(resetScript.status.hidden, true);
  assert.equal(resetScript.startButton.disabled, false);
  assert.equal(resetScript.startButton.dataset.enabled, "true");
  await resetScript.settle();
  const resetMessage = harness.postedMessages.find((message) =>
    message.type === "resetResult");
  assert.ok(resetMessage);
  assert.equal(resetMessage.outcome, "RESET_COMPLETED");
  assert.deepEqual(resetMessage.activeCorrelationIds, []);
  assert.doesNotMatch(harness.webview.html, /Waiting for Aro/i);
  assert.doesNotMatch(harness.webview.html, /correlation-stale/);
  assert.doesNotMatch(defaultView(harness.webview.html), /class="running-status"/);
  assert.doesNotMatch(defaultView(harness.webview.html), /<strong>Action needed<\/strong>/);
  assert.doesNotMatch(defaultView(harness.webview.html), /State reset/);
  assert.deepEqual(
    [...harness.postedMessages].reverse().find((message) =>
      message.type === "selectionState"),
    {
      type: "selectionState",
      selectedBatchId: null,
      expandedBatchId: null,
    },
  );
});

test("FAIL scenario exposes retry eligibility instead of handoff-blocked cancellation", async () => {
  const currentBatch = batch({ completed: 0, eligible: true, reason: "Handoff is eligible." });
  currentBatch.progress.completed = 0;
  currentBatch.progress.nextCatalogId = "RP-02";
  currentBatch.progress.outcomes = [{
    catalogId: "RP-02",
    outcome: "FAIL",
  }];
  const html = await renderView({
    batches: [currentBatch],
    runs: [{
      id: "run-unknown",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{
        id: "attempt-unknown",
        correlationId: "correlation-unknown",
        state: "FAIL",
        terminalOutcome: "FAIL",
      }],
      events: [],
    }],
  });
  const visible = defaultView(html);

  assert.doesNotMatch(visible, /Handoff blocked because RP-02 is FAIL/);
  assert.doesNotMatch(visible, /<strong>Action needed<\/strong>/);
  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Run batch/);
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Rerun<\/button>/);
});

test("locally cancelled scenario exposes retry eligibility instead of handoff-blocked cancellation", async () => {
  const currentBatch = batch({ completed: 0, eligible: true, reason: "Handoff is eligible." });
  currentBatch.progress.completed = 0;
  currentBatch.progress.nextCatalogId = "RP-02";
  currentBatch.progress.outcomes = [{
    catalogId: "RP-02",
    outcome: "CANCELLED",
  }];
  const html = await renderView({
    batches: [currentBatch],
    runs: [{
      id: "run-cancelled",
      batchId: currentBatch.id,
      catalogId: "RP-02",
      title: "Scenario 2",
      attempts: [{
        id: "attempt-cancelled",
        correlationId: "correlation-cancelled",
        state: "CANCELLED",
        terminalOutcome: "CANCELLED",
      }],
      events: [],
    }],
  });
  const visible = defaultView(html);

  assert.doesNotMatch(visible, /Handoff blocked because RP-02 is CANCELLED/);
  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Run batch/);
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Rerun<\/button>/);
});

test("cancelled and aborted callback state does not disable New run or retain executionError", async () => {
  const cancelledBatch = batch({ completed: 0, eligible: false, reason: "Handoff blocked because RP-01 is CANCELLED." });
  cancelledBatch.state = "CANCELLED";
  cancelledBatch.progress.nextCatalogId = null;
  cancelledBatch.progress.canContinue = false;
  cancelledBatch.progress.executionEligibility.activeCorrelationIds = [];
  cancelledBatch.progress.outcomes = [{
    catalogId: "RP-01",
    outcome: "CANCELLED",
  }];
  const cancellation = {
    accepted: false,
    outcome: "CALLBACK_CANCELLED",
    settleReason: "cancelled",
    reason: "Local callback tracking was cancelled; no callback result was claimed.",
    activeCorrelationIds: [],
  };
  const html = await renderView({
    batches: [cancelledBatch],
    runs: [{
      id: "run-cancelled",
      batchId: cancelledBatch.id,
      catalogId: "RP-01",
      attempts: [{
        id: "attempt-cancelled",
        correlationId: "correlation-cancelled",
        state: "CANCELLED",
        terminalOutcome: "CANCELLED",
      }],
      events: [],
    }],
    executionResult: cancellation,
  });
  const visible = defaultView(html);

  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Run batch/);
  assert.doesNotMatch(visible, /Handoff blocked because RP-01 is CANCELLED/);
  assert.doesNotMatch(visible, /Local callback tracking was cancelled/i);
  assert.doesNotMatch(visible, />Stop tracking<\/button>/);
  assert.doesNotMatch(visible, /class="running-status"/);

  const harness = await renderHarness({
    batches: [cancelledBatch],
    runs: [{
      id: "run-cancelled",
      batchId: cancelledBatch.id,
      catalogId: "RP-01",
      attempts: [{
        id: "attempt-cancelled",
        correlationId: "correlation-cancelled",
        state: "CANCELLED",
        terminalOutcome: "CANCELLED",
      }],
      events: [],
    }],
    executionResult: cancellation,
  });
  const rendered = renderWebviewScript(harness);

  await harness.send({
    type: "executionError",
    outcome: "CALLBACK_CANCELLED",
    settleReason: "cancelled",
    message: cancellation.reason,
  });

  assert.equal(rendered.status.hidden, true);
  assert.equal(rendered.startButton.disabled, false);
  assert.equal(rendered.startButton.dataset.enabled, "true");
  assert.doesNotMatch(rendered.status.textContent, /callback tracking was cancelled/i);
});

test("FAIL scenario exposes Rerun without exposing stale failure blocking", async () => {
  const currentBatch = batch({ completed: 1, eligible: true, reason: "Handoff is eligible." });
  currentBatch.progress.completed = 1;
  currentBatch.progress.nextCatalogId = "RP-04";
  currentBatch.progress.outcomes = [{
    catalogId: "RP-04",
    outcome: "FAIL",
  }];
  const html = await renderView({
    batches: [currentBatch],
    runs: [{
      id: "run-not-executable",
      batchId: currentBatch.id,
      catalogId: "RP-04",
      title: "Scenario 4",
      attempts: [{
        id: "attempt-not-executable",
        correlationId: "correlation-not-executable",
        state: "FAIL",
        terminalOutcome: "FAIL",
        outcomeReason: "A required preflight check is unavailable.",
      }],
      events: [{
        type: "completion",
        correlationId: "correlation-not-executable",
        outcome: "FAIL",
        reason: "A required preflight check is unavailable.",
      }],
    }],
  });
  const visible = defaultView(html);

  assert.doesNotMatch(visible, /Handoff blocked because RP-04 is FAIL/);
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Rerun<\/button>/);
});

test("blocked view exposes the reason and only essential recovery actions", async () => {
  const html = await renderView({
    writable: false,
    readOnlyReason: "Regression state is unreadable and was preserved.",
  });
  const visible = defaultView(html);

  assert.match(visible, /<strong>Action needed<\/strong>/);
  assert.match(visible, /Regression state is unreadable and was preserved\./);
  assert.match(visible, />Adjust setup and start again<\/button>/);
  assert.match(visible, />Reset local regression state<\/button>/);
  assert.doesNotMatch(visible, /Export evidence|Batch JSON/);
});

test("a prior batch is folded and read-only below the current batch", async () => {
  const previousBatch = {
    ...batch({ completed: 2 }),
    id: "batch-previous",
    updatedAt: "2026-01-01T00:00:00.000Z",
  };
  previousBatch.progress.outcomes[1].outcome = "FAIL";
  const latestBatch = {
    ...batch({ completed: 4 }),
    id: "batch-latest",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  const runs = [{
    id: "run-blocked",
    batchId: previousBatch.id,
    catalogId: "RP-02",
    title: "Scenario 2",
    attempts: [{
      id: "attempt-blocked",
      correlationId: "correlation-blocked",
      state: "FAIL",
      outcomeReason: "Required judge tool is unavailable.",
    }],
    events: [],
  }];
  const harness = await renderHarness({
    batches: [latestBatch, previousBatch],
    runs,
  });
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
  assert.match(harness.webview.html, /Run 2026-01-01T00:00:00\.000Z/);
  assert.match(harness.webview.html, /RP-02/);
  assert.doesNotMatch(harness.webview.html, /id="run-results-|<th>Scenario<\/th>/);
  assert.doesNotMatch(harness.webview.html, /Progress data/i);

  latestBatch.updatedAt = "2026-01-03T00:00:00.000Z";
  await harness.view.refresh();
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
  assert.match(
    harness.webview.html,
    /scrollY: window\.scrollY/,
  );
  assert.match(
    harness.webview.html,
    /window\.scrollTo\(0, savedState\.scrollY\)/,
  );
  assert.match(harness.webview.html, /type: "restoreSelection", \.\.\.savedState/);

  harness.dispose();
  harness.view.show();
  await waitFor(() => harness.webview.html.includes('id="scenario-list-section"'));
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
});

test("prior batch history is folded by default without row actions", async () => {
  const newest = { ...batch(), id: "batch-newest" };
  const previous = { ...batch({ completed: 2 }), id: "batch-previous" };
  const harness = await renderHarness({
    batches: [newest, previous],
    runs: [],
  });
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
  assert.doesNotMatch(harness.webview.html, /id="run-results-/);
  const history = harness.webview.html.slice(
    harness.webview.html.indexOf('<section id="run-history"'),
  );
  assert.doesNotMatch(history, /data-action="rerun-scenario"|data-action="run-scenario"|>Stop<\/button>/);
});

test("reload keeps the current batch visible and prior batch folded", async () => {
  const latest = { ...batch(), id: "batch-newest" };
  const previous = { ...batch({ completed: 2 }), id: "batch-previous" };
  const harness = await renderHarness({
    batches: [latest, previous],
    runs: [],
    savedWebviewState: {
      selectedBatchId: previous.id,
      expandedBatchId: previous.id,
    },
  });
  assert.match(harness.webview.html, /data-batch="batch-previous"/);
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
});

test("current batch falls back to a remaining batch after the selected batch disappears", async () => {
  const previousBatch = {
    ...batch({ completed: 1 }),
    id: "batch-previous",
  };
  const latestBatch = {
    ...batch({ completed: 2 }),
    id: "batch-latest",
    updatedAt: "2026-01-02T00:00:00.000Z",
  };
  const runs = [];
  const harness = await renderHarness({
    batches: [latestBatch, previousBatch],
    runs,
  });
  await harness.view.refresh();
  assert.match(harness.webview.html, /data-batch="batch-latest"/);
  assert.match(harness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);

  const batches = [latestBatch, previousBatch];
  const secondHarness = await renderHarness({
    batches,
    runs,
  });
  batches.pop();
  await secondHarness.view.refresh();
  assert.match(secondHarness.webview.html, /data-batch="batch-latest"/);
  assert.doesNotMatch(secondHarness.webview.html, /<details class="batch-card run-history-card"[^>]*>/);
});

test("the one-page view has no tabs and remains stable across refresh and reopen", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  assert.doesNotMatch(harness.webview.html, /class="tab"|tab-panel|data-tab=/);

  await harness.view.refresh();
  assert.doesNotMatch(harness.webview.html, /class="tab"|tab-panel|data-tab=/);

  harness.dispose();
  harness.view.show();
  await waitFor(() => harness.webview.html.includes('id="scenario-list-section"'));
  assert.doesNotMatch(harness.webview.html, /class="tab"|tab-panel|data-tab=/);
});

test("New run includes an On fail dropdown defaulted to Stop after 3", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  const panel = newRunPanel(harness.webview.html);
  assert.match(
    panel,
    /<label class="on-fail-policy" for="onFailPolicy">\s*On fail\s*<select id="onFailPolicy">[\s\S]*<option value="stop"[^>]*>Stop<\/option>\s*<option value="stopAfterThree"[^>]*selected[^>]*>Stop after 3<\/option>\s*<option value="continue"[^>]*>Continue<\/option>\s*<\/select>/,
  );
});

test("batch controls sit below the scenario list in the scenario section", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  const panel = newRunPanel(harness.webview.html);
  const selectionToolbar = panel.match(
    /<div class="toolbar scenario-selection-actions">([\s\S]*?)<\/div>\s*<ul class="scenario-list">/,
  );
  const batchToolbar = panel.match(
    /<\/ul>\s*<div class="toolbar batch-actions">([\s\S]*?)<\/div>/,
  );

  assert.ok(selectionToolbar, "scenario selection toolbar is rendered");
  assert.match(selectionToolbar[1], /id="selectAll"/);
  assert.match(selectionToolbar[1], /id="selectNone"/);
  assert.doesNotMatch(selectionToolbar[1], /stopAfterThreeFails|startRegression/);
  assert.ok(batchToolbar, "batch controls toolbar is rendered after the scenario list");
  assert.match(batchToolbar[1], /for="onFailPolicy"/);
  assert.match(batchToolbar[1], /<select id="onFailPolicy">/);
  assert.doesNotMatch(batchToolbar[1], /stopAfterThreeFails|type="checkbox"/);
  assert.match(batchToolbar[1], /id="startRegression"/);
});

test("New run wires the On fail policy through batch creation and automation", async () => {
  let commandOptions = null;
  const harness = await renderHarness({
    executeCommand: async (_commandId, options) => {
      commandOptions = options;
      return { accepted: true, outcome: "AWAITING_CALLBACK" };
    },
  });

  await harness.send({
    type: "startBatch",
    catalogIds: ["RP-01"],
    onFailPolicy: "continue",
  });

  assert.equal(harness.batches.length, 1);
  assert.equal(harness.batches[0].onFailPolicy, "continue");
  assert.equal(commandOptions.action, "startBatchAutomation");
  assert.equal(commandOptions.onFailPolicy, "continue");
});

test("batch controls and catalog selection occur together near the top of the one-page view", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  const start = newRunPanel(harness.webview.html);
  const previous = runsPanel(harness.webview.html);

  assert.equal((harness.webview.html.match(/id="startRegression"/g) ?? []).length, 1);
  assert.match(start, /id="startRegression"/);
  assert.doesNotMatch(start, /Catalog expectations|catalog-expectations/);
  assert.doesNotMatch(harness.webview.html, /class="tab"|tab-panel/);
  assert.doesNotMatch(previous, /id="startRegression"/);
});

test("Select all and Select none control every merged scenario checkbox", async () => {
  const current = batch();
  current.catalogIds = entries.map((entry) => entry.id);
  current.selectedCatalogIds = [...current.catalogIds];
  const harness = await renderHarness({ batches: [current] });
  const rendered = renderWebviewScript(harness);

  assert.equal(rendered.scenarioInputs.length, 20);
  assert.equal(rendered.scenarioInputs.every((input) => input.checked), true);
  assert.equal(rendered.startButton.disabled, false);

  rendered.clickSelectNone();
  assert.equal(rendered.scenarioInputs.every((input) => input.checked === false), true);
  assert.equal(rendered.startButton.disabled, true);

  rendered.changeScenario("RP-01", true);
  assert.equal(rendered.startButton.disabled, false);

  rendered.changeScenario("RP-01", false);
  assert.equal(rendered.startButton.disabled, true);

  rendered.clickSelectAll();
  assert.equal(rendered.scenarioInputs.every((input) => input.checked), true);
  assert.equal(rendered.startButton.disabled, false);

  await rendered.clickStart();
  await rendered.settle();
  const created = harness.batches.find((candidate) =>
    candidate.id.startsWith("batch-created-"));
  assert.ok(created);
  assert.deepEqual(
    created.catalogIds,
    entries.map((entry) => entry.id),
  );
});

test("Select none prevents a start click from falling back to all scenarios", async () => {
  const harness = await renderHarness({ batches: [] });
  const rendered = renderWebviewScript(harness);

  rendered.clickSelectNone();
  await rendered.clickStart();
  await rendered.settle();

  assert.equal(rendered.startButton.disabled, true);
  assert.equal(harness.batches.length, 0);
});

test("scenario outcomes render as a top list and never as an expanded results table", async () => {
  const currentBatch = batch({ completed: 2 });
  const harness = await renderHarness({ batches: [currentBatch] });
  const previous = runsPanel(harness.webview.html);
  assert.match(harness.webview.html, /id="scenario-list-section"/);
  assert.match(harness.webview.html, /class="scenario-list"/);
  assert.doesNotMatch(harness.webview.html, /id="run-results-|<th>Scenario<\/th><th>Outcome<\/th>/);
  assert.doesNotMatch(previous, /<table/);
});

test("scenario rows expose Run, Rerun, and Stop controls without a catalog expectations table", async () => {
  const emptyHarness = await renderHarness({ batches: [], runs: [] });
  assert.match(emptyHarness.webview.html, /id="scenario-list-section"/);
  assert.match(emptyHarness.webview.html, /data-action="run-scenario"/);
  assert.match(emptyHarness.webview.html, /<span class="play-icon"[^>]*>▶<\/span>Run<\/button>/);
  assert.doesNotMatch(emptyHarness.webview.html,
    /Catalog expectations|catalog-expectations|class="tab"|tab-panel/);

  const current = batch({ completed: 4 });
  current.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
    { catalogId: "RP-02", outcome: "NOT_STARTED" },
    { catalogId: "RP-03", outcome: "FAIL" },
    { catalogId: "RP-04", outcome: "EXECUTING" },
    { catalogId: "RP-05", outcome: "NOT_STARTED" },
  ];
  current.progress.nextCatalogId = "RP-02";
  const harness = await renderHarness({
    batches: [current],
    runs: [
      {
        id: "run-pass",
        batchId: current.id,
        catalogId: "RP-01",
        attempts: [{ id: "attempt-pass", correlationId: "correlation-pass", state: "PASS", terminalOutcome: "PASS" }],
        events: [],
      },
      {
        id: "run-fail",
        batchId: current.id,
        catalogId: "RP-03",
        attempts: [{ id: "attempt-fail", correlationId: "correlation-fail", state: "FAIL", terminalOutcome: "FAIL" }],
        events: [],
      },
      {
        id: "run-active",
        batchId: current.id,
        catalogId: "RP-04",
        attempts: [{ id: "attempt-active", correlationId: "correlation-active", state: "EXECUTING", expiresAt: "2026-01-01T00:30:00.000Z", requestId: "request-active" }],
        events: [],
      },
      {
        id: "run-dirty",
        batchId: current.id,
        catalogId: "RP-05",
        attempts: [{ id: "attempt-dirty", correlationId: "correlation-dirty", state: "FAIL", terminalOutcome: "FAIL" }],
        events: [],
      },
    ],
  });
  assert.match(harness.webview.html,
    /data-action="run-scenario"[\s\S]*?data-catalog="RP-02"/);
  assert.match(harness.webview.html,
    /data-action="rerun-scenario"[\s\S]*?data-catalog="RP-03"/);
  assert.match(harness.webview.html,
    /data-action="rerun-scenario"[\s\S]*?data-catalog="RP-05"/);
  assert.match(harness.webview.html,
    /data-control="cancel"[\s\S]*?data-correlation="correlation-active"[\s\S]*?>Stop<\/button>/);
  assert.match(harness.webview.html,
    /data-control="unknown"[\s\S]*?data-correlation="correlation-active"[\s\S]*?>Mark failed<\/button>/);
  assert.match(harness.webview.html,
    /data-control="skip"[\s\S]*?data-request="request-active"[\s\S]*?>Skip<\/button>/);
});

test("Skip forwards the exact row requestId and reports a missing requestId instead of guessing", async () => {
  const current = batch({ completed: 1 });
  const active = {
    id: "run-active",
    batchId: current.id,
    catalogId: "RP-01",
    attempts: [{ id: "attempt-active", correlationId: "correlation-active", state: "EXECUTING", requestId: "request-active" }],
    events: [],
  };
  const harness = await renderHarness({
    batches: [current],
    runs: [active],
    showWarningMessage: async () => "Skip scenario",
  });
  assert.match(harness.webview.html, /data-control="skip"[\s\S]*?data-request="request-active"/);

  await harness.send({
    type: "control",
    action: "skip",
    runId: "run-active",
    correlationId: "correlation-active",
    requestId: "request-active",
  });
  assert.deepEqual(harness.controlCalls, [["skip", "run-active", "correlation-active", "request-active"]]);

  await harness.send({
    type: "control",
    action: "skip",
    runId: "run-active",
    correlationId: "correlation-active",
  });
  assert.equal(harness.controlCalls.length, 1);
  assert.match(harness.errorMessages.at(-1), /request is not identified/);
});

test("stale control actions tell the operator nothing changed and Mark result failed copy records FAIL", async () => {
  const current = batch({ completed: 1 });
  const active = {
    id: "run-active",
    batchId: current.id,
    catalogId: "RP-01",
    attempts: [{ id: "attempt-active", correlationId: "correlation-active", state: "EXECUTING", requestId: "request-active" }],
    events: [],
  };
  const harness = await renderHarness({
    batches: [current],
    runs: [active],
    controlResult: null,
    showWarningMessage: async () => "Mark result failed",
  });

  await harness.send({
    type: "control",
    action: "unknown",
    runId: "run-active",
    correlationId: "correlation-active",
  });

  assert.deepEqual(harness.controlCalls, [["finalizeUnknown", "run-active", "correlation-active"]]);
  assert.match(harness.warningMessages.at(-1), /recorded as FAIL/);
  assert.doesNotMatch(harness.warningMessages.at(-1), /unknown/i);
  assert.match(harness.errorMessages.at(-1), /no longer active, so nothing was changed/);
});

test("rerunScenario reports a rejected command result as an execution error like runScenario", async () => {
  const current = batch({ completed: 1 });
  const failed = {
    id: "run-fail",
    batchId: current.id,
    catalogId: "RP-01",
    attempts: [{ id: "attempt-fail", correlationId: "correlation-fail", state: "FAIL", terminalOutcome: "FAIL" }],
    events: [],
  };
  const harness = await renderHarness({
    batches: [current],
    runs: [failed],
    showWarningMessage: async () => "Start scenario again",
    executeCommand: async () => ({ accepted: false, outcome: "BLOCKED", reason: "Preflight is not ready." }),
  });

  await harness.send({
    type: "rerunScenario",
    runId: "run-fail",
    catalogId: "RP-01",
    batchId: current.id,
  });

  assert.deepEqual(harness.errorMessages, ["Regression scenario did not start: Preflight is not ready."]);
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionError"
    && message.message === "Preflight is not ready."
    && message.outcome === "BLOCKED"));
});

test("individual rerun forwards exact run, batch, and scenario IDs through the run command", async () => {
  const current = batch({ completed: 1 });
  const failed = {
    id: "run-fail",
    batchId: current.id,
    catalogId: "RP-01",
    attempts: [{
      id: "attempt-fail",
      correlationId: "correlation-fail",
      requestId: "request-fail",
      state: "FAIL",
      terminalOutcome: "FAIL",
    }],
    events: [],
  };
  let commandOptions = null;
  const harness = await renderHarness({
    batches: [current],
    runs: [failed],
    showWarningMessage: async () => "Start scenario again",
    executeCommand: async (_command, options) => {
      commandOptions = options;
      return { accepted: true, outcome: "AWAITING_CALLBACK" };
    },
  });

  await harness.send({
    type: "rerunScenario",
    runId: "run-fail",
    catalogId: "RP-01",
    batchId: current.id,
  });

  assert.equal(commandOptions.runId, "run-fail");
  assert.equal(commandOptions.batchId, current.id);
  assert.equal(commandOptions.catalogId, "RP-01");
  assert.equal(commandOptions.explicitConfirmation, true);
});

test("run history exposes a confirmed Delete run control and deletion leaves the current run", async () => {
  const latest = batch({ completed: 2 });
  latest.id = "batch-current";
  const first = batch({ completed: 1 });
  first.id = "batch-delete-first";
  first.state = "COMPLETE";
  const harness = await renderHarness({
    batches: [latest, first],
    showWarningMessage: async (message, options, action) =>
      action === "Delete regression run" ? "Delete regression run" : "Start automated regression",
  });

  assert.match(harness.webview.html,
    /data-action="delete-batch"[\s\S]*?data-batch="batch-delete-first"[\s\S]*?>Delete run<\/button>/);
  assert.match(
    newRunPanel(harness.webview.html),
    /data-action="delete-batch"[\s\S]*?data-batch="batch-current"[\s\S]*?>Delete run<\/button>/,
  );

  await harness.send({
    type: "deleteBatch",
    batchId: first.id,
  });

  assert.match(harness.webview.html, /batch-current/);
  assert.doesNotMatch(harness.webview.html, /batch-delete-first/);
  assert.equal(harness.postedMessages.some((message) =>
    message.type === "deleteResult"
    && message.outcome === "DELETE_COMPLETED"), true);
});

test("dirty batch exposes Rerun batch and routes a fresh batch rerun", async () => {
  const latest = batch({ completed: 2 });
  latest.id = "batch-current";
  latest.state = "COMPLETE";
  latest.progress.outcomes = [
    { catalogId: "RP-01", outcome: "PASS" },
    { catalogId: "RP-02", outcome: "PASS" },
  ];
  const dirty = batch({ completed: 1 });
  dirty.id = "batch-dirty";
  dirty.state = "COMPLETE";
  dirty.progress.outcomes = [
    { catalogId: "RP-01", outcome: "FAIL" },
  ];
  let commandOptions = null;
  const harness = await renderHarness({
    batches: [latest, dirty],
    executeCommand: async (commandId, options) => {
      commandOptions = options;
      return { accepted: true, outcome: "AWAITING_CALLBACK" };
    },
  });

  assert.match(harness.webview.html,
    /data-action="rerun-batch"[\s\S]*?data-batch="batch-dirty"[\s\S]*?>\s*<span class="play-icon"[^>]*>▶<\/span>Rerun batch<\/button>/);

  await harness.send({
    type: "rerunBatch",
    batchId: dirty.id,
  });

  assert.equal(commandOptions.action, "rerunBatchAutomation");
  assert.equal(commandOptions.batchId, "batch-dirty");
});

test("real Regression runner renders non-empty webview root content", async () => {
  const state = new Map();
  const runner = createRegressionRunner({
    stateStore: {
      get: (key) => state.get(key),
      async update(key, value) {
        if (value === undefined) state.delete(key);
        else state.set(key, structuredClone(value));
      },
    },
    catalogPath: fileURLToPath(
      new URL("../docs/testing/regression-prompts.md", import.meta.url),
    ),
    execute: async () => ({
      accepted: false,
      outcome: "FAIL",
      reason: "Execution is not part of this render test.",
    }),
  });
  await runner.createBatch({ catalogIds: ["RP-01"] });

  const webview = {
    html: "",
    async postMessage() {},
    onDidReceiveMessage() {},
  };
  const panel = {
    webview,
    reveal() {},
    onDidDispose() {},
  };
  const vscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => panel },
  };

  const view = createRegressionView({
    vscode,
    context: {},
    runner,
    runCommandId: "run-regression",
  });
  view.show();
  await waitFor(() => webview.html.includes('id="scenario-list-section"'));

  assert.notEqual(webview.html.trim(), "");
  assert.match(webview.html, /<main>[\s\S]*<h1 id="overview-title">Regression<\/h1>/);
  assert.match(webview.html, /<section[^>]*id="scenario-list-section"[^>]*>[\s\S]*<h2[^>]*>Scenarios<\/h2>/);
  assert.match(webview.html, /<li[^>]*data-scenario-row="RP-01"|data-scenario="RP-01"/);
});
