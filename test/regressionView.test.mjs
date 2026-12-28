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
    updatedAt: "2026-01-01T00:00:00.000Z",
    progress: {
      completed,
      total: 20,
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
  await waitFor(() => webview.html.includes('id="runs-title"'));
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
  return html.slice(
    html.indexOf('id="new-run-panel"'),
    html.indexOf('id="runs-panel"'),
  );
}

function runsPanel(html) {
  return html.slice(
    html.indexOf('id="runs-panel"'),
    html.indexOf("<script>"),
  );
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
} = {}) {
  let messageHandler = null;
  let disposeHandler = null;
  let runnerAutomationStatus = automationStatus;
  const postedMessages = [];
  const copiedTexts = [];
  const informationMessages = [];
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
    createBatch: async ({ catalogIds, stopAfterThreeFails = true }) => {
      const created = batch({ completed: 0 });
      created.id = `batch-created-${batches.length + 1}`;
      created.stopAfterThreeFails = stopAfterThreeFails;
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
  };
  const view = createRegressionView({
    vscode: {
      ViewColumn: { Active: 1 },
      window: {
        createWebviewPanel: () => panel,
        showWarningMessage,
        showErrorMessage() {},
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
  await waitFor(() => webview.html.includes('id="runs-title"'));
  return {
    webview,
    webviewState,
    view,
    runner,
    batches,
    postedMessages,
    copiedTexts,
    informationMessages,
    send: (message) => messageHandler(message),
    setExecutionResult: (result) => { executionResult = result; },
    addWebviewMessageHandler: (handler) => webviewMessageHandlers.add(handler),
    dispose: () => disposeHandler(),
  };
}

function renderWebviewScript(harness) {
  const script = harness.webview.html.match(/<script>\s*([\s\S]*?)\s*<\/script>/)?.[1];
  assert.ok(script, "rendered webview script is present");
  const startButton = {
    dataset: {
      enabled: harness.webview.html.match(
        /id="startRegression"[\s\S]*?data-enabled="([^"]*)"/,
      )?.[1] ?? "false",
    },
    disabled: /id="startRegression"[\s\S]*?disabled/.test(
      harness.webview.html.slice(
        harness.webview.html.indexOf('id="startRegression"'),
        harness.webview.html.indexOf("</button>",
          harness.webview.html.indexOf('id="startRegression"')) + 9,
      ),
    ),
    addEventListener(type, handler) {
      if (type === "click") this.clickHandler = handler;
    },
  };
  const status = {
    hidden: true,
    innerHTML: "",
    textContent: "",
    append(node) {
      this.textContent += node.textContent;
    },
  };
  const stopAfterThreeFails = {
    checked: true,
  };
  const nodes = new Map([
    ["startRegression", startButton],
    ["execution-status", status],
    ["stopAfterThreeFails", stopAfterThreeFails],
  ]);
  const scenarioInputs = [...harness.webview.html.matchAll(
    /class="scenario" data-scenario="([^"]+)" checked/g,
  )].map(([, scenario]) => ({
    checked: true,
    dataset: { scenario },
    addEventListener() {},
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
      if (selector === "[data-tab]") return tabButtons;
      if (selector === "[data-tab-panel]") return tabPanels;
      return [];
    },
    createTextNode: (textContent) => ({ textContent }),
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
    tabButtons,
    tabPanels,
  };
}

test("runner readiness is based on the local catalog, not a private model request", async () => {
  const harness = await renderHarness({
    batches: [batch()],
  });

  assert.match(harness.webview.html, /<span class="play-icon"[^>]*>▶<\/span>Start run/);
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
  await waitFor(() => webview.html.includes('id="runs-title"'));
  assert.equal(catalogReads, 1);
});

test("confirmed start immediately publishes observable execution progress", async () => {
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

  assert.equal(commandOptions.action, "startBatchAutomation");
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

test("confirmed new run switches to Runs and stays expanded while Chat handoff is pending", async () => {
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
  await waitFor(() => commandOptions !== undefined);

  const createdBatchId = commandOptions.batchId;
  assert.equal(harness.webviewState.activeTab, "runs");
  assert.equal(harness.webviewState.selectedBatchId, createdBatchId);
  assert.equal(harness.webviewState.expandedBatchId, createdBatchId);
  assert.match(
    harness.webview.html,
    new RegExp(`id="run-results-${createdBatchId}"`),
  );
  assert.equal(rendered.tabPanels.find(
    (panel) => panel.dataset.tabPanel === "runs",
  ).hidden, false);

  await harness.view.refresh();
  const refreshed = renderWebviewScript(harness);
  assert.equal(refreshed.tabButtons.find(
    (button) => button.dataset.tab === "runs",
  )["aria-selected"], "true");
  assert.equal(refreshed.tabPanels.find(
    (panel) => panel.dataset.tabPanel === "runs",
  ).hidden, false);
  assert.match(
    harness.webview.html,
    new RegExp(`class="batch-card selected">[\\s\\S]*?data-batch="${createdBatchId}"`),
  );
  assert.match(
    harness.webview.html,
    new RegExp(`id="run-results-${createdBatchId}"`),
  );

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

  await rendered.clickStart();
  await waitFor(() => commandOptions !== undefined);
  await waitFor(() => rendered.status.textContent.includes(failure));

  assert.equal(confirmations, 1);
  assert.equal(harness.webviewState.activeTab, "runs");
  assert.equal(commandOptions.action, "startBatchAutomation");
  assert.match(commandOptions.batchId, /^batch-created-/);
  assert.equal(harness.webviewState.selectedBatchId, commandOptions.batchId);
  assert.equal(harness.webviewState.expandedBatchId, commandOptions.batchId);
  assert.match(rendered.status.textContent, /Action needed:|Latest result:/);
  assert.ok(rendered.status.textContent.includes(failure));
  assert.ok(harness.postedMessages.some((message) =>
    message.type === "executionProgress"));
});

test("default regression view lists concise runs and keeps scenario tables collapsed", async () => {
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
  assert.match(start, /<span class="play-icon"[^>]*>▶<\/span>Start run/);
  assert.match(visible, /<strong>1<\/strong><span>Passed<\/span>/);
  assert.match(visible, /<strong>2<\/strong><span>Failed<\/span>/);
  assert.match(visible, /3\/20 complete/);
  assert.match(visible, /Runs/);
  assert.match(visible, /batch-newest/);
  assert.match(visible, /batch-older/);
  assert.match(visible, /2026-01-01T00:00:00\.000Z/);
  assert.match(visible, /Complete/);
  assert.equal((visible.match(/class="batch-card/g) ?? []).length, 2);
  assert.doesNotMatch(visible, /id="run-results-/);
  assert.doesNotMatch(visible, /RP-01|fingerprint-private|route.*single/i);
  assert.match(
    start,
    /<details id="catalog-expectations">\s*<summary>Catalog expectations and scenario selection<\/summary>/,
  );
  assert.doesNotMatch(
    start,
    /<details id="catalog-expectations"[^>]* open>/,
  );
  assert.doesNotMatch(
    html,
    /Batch JSON|report JSON|Create a batch to generate a report/i,
  );
  assert.doesNotMatch(html, /Progress data/i);
  assert.doesNotMatch(html, /chronological log|event log/i);
});

test("expanded FAIL row offers persisted expected, observed, mismatch, and callback details", async () => {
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
  assert.doesNotMatch(harness.webview.html, /Failure details/);
  await harness.send({
    type: "toggleRun",
    batchId: currentBatch.id,
    expandedBatchId: currentBatch.id,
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

test("expanded FAIL row exposes Copy failure details and copies a concise persisted diagnostic", async () => {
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

  await harness.send({
    type: "toggleRun",
    batchId: currentBatch.id,
    expandedBatchId: currentBatch.id,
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

test("expanded FAIL row exposes details and copies its execution diagnostic", async () => {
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
  await harness.send({
    type: "toggleRun",
    batchId: currentBatch.id,
    expandedBatchId: currentBatch.id,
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
    /id="startRegression"[\s\S]*?disabled>\s*<span class="play-icon"[^>]*>▶<\/span>Start run/,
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
  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Start run/);
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Start again<\/button>/);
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
  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Start run/);
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Start again<\/button>/);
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

  assert.match(visible, /id="startRegression"[\s\S]*?data-enabled="true"[\s\S]*?<span class="play-icon"[^>]*>▶<\/span>Start run/);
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

test("FAIL scenario exposes Start again without exposing stale failure blocking", async () => {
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
  assert.match(visible, /<span class="play-icon"[^>]*>▶<\/span>Start again<\/button>/);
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

test("expanding a prior run reveals its scenario table and selection survives rerenders and panel reopen", async () => {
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
  assert.doesNotMatch(harness.webview.html, /id="run-results-/);

  await harness.send({
    type: "toggleRun",
    batchId: previousBatch.id,
    expandedBatchId: previousBatch.id,
  });
  assert.match(harness.webview.html, /Scenario 2/);
  assert.match(harness.webview.html, /Required judge tool is unavailable\./);
  assert.match(
    harness.webview.html,
    /<th>Scenario<\/th><th>Outcome<\/th><th>State<\/th><th>Controls<\/th>/,
  );
  assert.match(harness.webview.html, /Complete; no more updates are expected/);
  assert.match(harness.webview.html, />Failed<\/span>/);
  assert.doesNotMatch(harness.webview.html, /Progress data/i);
  assert.match(harness.webview.html, /aria-expanded="true"/);
  assert.match(
    harness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-previous"/,
  );

  latestBatch.updatedAt = "2026-01-03T00:00:00.000Z";
  await harness.view.refresh();
  assert.match(
    harness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-previous"/,
  );
  assert.match(
    harness.webview.html,
    /aria-expanded="true"[\s\S]*?data-batch="batch-previous"/,
  );
  assert.match(
    harness.webview.html,
    /scrollY: window\.scrollY/,
  );
  assert.match(
    harness.webview.html,
    /window\.scrollTo\(0, savedState\.scrollY\)/,
  );
  assert.match(
    harness.webview.html,
    /catalogExpectations\.open = savedState\.catalogExpectationsOpen/,
  );
  assert.match(
    harness.webview.html,
    /updateState\(\{ catalogExpectationsOpen: catalogExpectations\.open \}\)/,
  );
  assert.match(harness.webview.html, /savedState\.expandedBatchId/);
  assert.match(harness.webview.html, /type: "restoreSelection", \.\.\.savedState/);

  harness.dispose();
  harness.view.show();
  await waitFor(() => harness.webview.html.includes('id="runs-title"'));
  assert.match(
    harness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-previous"/,
  );
  assert.match(harness.webview.html, /aria-expanded="true"/);
});

test("run row click intentionally expands and collapses while saving selection state", async () => {
  const newest = { ...batch(), id: "batch-newest" };
  const previous = { ...batch({ completed: 2 }), id: "batch-previous" };
  const harness = await renderHarness({
    batches: [newest, previous],
    runs: [],
  });
  let webview = renderWebviewScript(harness);
  await webview.clickBatch(previous.id);

  assert.match(harness.webview.html, /id="run-results-batch-previous"/);
  assert.equal(harness.webviewState.selectedBatchId, previous.id);
  assert.equal(harness.webviewState.expandedBatchId, previous.id);

  webview = renderWebviewScript(harness);
  await webview.clickBatch(previous.id);
  assert.doesNotMatch(harness.webview.html, /id="run-results-batch-previous"/);
  assert.equal(harness.webviewState.selectedBatchId, previous.id);
  assert.equal(harness.webviewState.expandedBatchId, null);
});

test("reload restores a previously selected and expanded run from webview state", async () => {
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

  const webview = renderWebviewScript(harness);
  await webview.settle();

  assert.match(
    harness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-previous"/,
  );
  assert.match(harness.webview.html, /id="run-results-batch-previous"/);
});

test("selected run falls back only after its batch disappears", async () => {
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
  await harness.send({
    type: "toggleRun",
    batchId: previousBatch.id,
    expandedBatchId: previousBatch.id,
  });
  await harness.view.refresh();
  assert.match(
    harness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-previous"/,
  );
  assert.match(harness.webview.html, /aria-expanded="true"/);

  const batches = [latestBatch, previousBatch];
  const secondHarness = await renderHarness({
    batches,
    runs,
  });
  await secondHarness.send({
    type: "toggleRun",
    batchId: previousBatch.id,
    expandedBatchId: previousBatch.id,
  });
  batches.pop();
  await secondHarness.view.refresh();
  assert.match(
    secondHarness.webview.html,
    /class="batch-card selected">[\s\S]*?data-batch="batch-latest"/,
  );
  assert.doesNotMatch(secondHarness.webview.html, /aria-expanded="true"/);
});

test("tab selection persists across refresh and webview reopen", async () => {
  const harness = await renderHarness({
    batches: [batch()],
    savedWebviewState: { activeTab: "new-run" },
  });
  let rendered = renderWebviewScript(harness);

  await rendered.clickTab("runs");
  assert.equal(harness.webviewState.activeTab, "runs");
  assert.equal(rendered.tabPanels.find(
    (panel) => panel.dataset.tabPanel === "runs",
  ).hidden, false);

  await harness.view.refresh();
  rendered = renderWebviewScript(harness);
  assert.equal(
    rendered.tabButtons.find((button) => button.dataset.tab === "runs")
      ["aria-selected"],
    "true",
  );

  harness.dispose();
  harness.view.show();
  await waitFor(() => harness.webview.html.includes('id="runs-title"'));
  rendered = renderWebviewScript(harness);
  assert.equal(harness.webviewState.activeTab, "runs");
  assert.equal(
    rendered.tabButtons.find((button) => button.dataset.tab === "runs")
      ["aria-selected"],
    "true",
  );
});

test("New run includes a checked Stop after 3 fails checkbox", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  const panel = newRunPanel(harness.webview.html);
  assert.match(
    panel,
    /<input type="checkbox" id="stopAfterThreeFails" checked>\s*Stop after 3 fails/,
  );
});

test("New run wires Stop after 3 fails through batch creation and automation", async () => {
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
    stopAfterThreeFails: false,
  });

  assert.equal(harness.batches.length, 1);
  assert.equal(harness.batches[0].stopAfterThreeFails, false);
  assert.equal(commandOptions.action, "startBatchAutomation");
  assert.equal(commandOptions.stopAfterThreeFails, false);
});

test("new-run controls and catalog selection occur only in the New run tab", async () => {
  const harness = await renderHarness({ batches: [batch()] });
  const start = newRunPanel(harness.webview.html);
  const previous = runsPanel(harness.webview.html);

  assert.equal((harness.webview.html.match(/id="startRegression"/g) ?? []).length, 1);
  assert.match(start, /id="startRegression"/);
  assert.match(start, /class="scenario"/);
  assert.match(start, /Catalog expectations and scenario selection/);
  assert.doesNotMatch(previous, /id="startRegression"|class="scenario"|Catalog expectations/);
  assert.doesNotMatch(start, /class="batch-row"/);
});

test("run expansion renders one results table only inside the Runs tab", async () => {
  const currentBatch = batch({ completed: 2 });
  const harness = await renderHarness({ batches: [currentBatch] });
  await harness.send({
    type: "toggleRun",
    batchId: currentBatch.id,
    expandedBatchId: currentBatch.id,
  });

  const start = newRunPanel(harness.webview.html);
  const previous = runsPanel(harness.webview.html);
  assert.doesNotMatch(start, /id="run-results-|<th>Scenario<\/th>/);
  assert.equal((previous.match(/id="run-results-/g) ?? []).length, 1);
  assert.equal((previous.match(/<th>Scenario<\/th><th>Outcome<\/th>/g) ?? []).length, 1);
  assert.equal((harness.webview.html.match(/id="run-results-/g) ?? []).length, 1);
});

test("each run card exposes a confirmed Delete run control and deletion refreshes empty state", async () => {
  const first = batch({ completed: 2 });
  first.id = "batch-delete-first";
  const harness = await renderHarness({
    batches: [first],
    showWarningMessage: async (message, options, action) =>
      action === "Delete regression run" ? "Delete regression run" : "Start automated regression",
  });

  assert.match(runsPanel(harness.webview.html),
    /data-action="delete-batch"[\s\S]*?data-batch="batch-delete-first"[\s\S]*?>Delete run<\/button>/);

  await harness.send({
    type: "deleteBatch",
    batchId: first.id,
  });

  assert.match(harness.webview.html, /No regression runs yet/);
  assert.doesNotMatch(harness.webview.html, /batch-delete-first/);
  assert.equal(harness.postedMessages.some((message) =>
    message.type === "deleteResult"
    && message.outcome === "DELETE_COMPLETED"), true);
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
  await waitFor(() => webview.html.includes('id="runs-title"'));

  assert.notEqual(webview.html.trim(), "");
  assert.match(webview.html, /<main>[\s\S]*<h1 id="overview-title">Regression<\/h1>/);
  assert.match(webview.html, /Runs/);
});
