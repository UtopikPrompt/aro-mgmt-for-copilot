import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  PLUS_STATES,
} = require("../src/plusIntegration.js");
const {
  renderPlusHtml,
  renderState,
  renderPageState,
  PLUS_PAGE_IDS,
  handlePlusMessage,
  createPlusPage,
} = require("../src/plusPage.js");

test("Plus page renders loading, failure, no-data, and proposal states", () => {
  for (const state of [
    PLUS_STATES.LOADING,
    PLUS_STATES.NOT_INSTALLED,
    PLUS_STATES.DISABLED,
    PLUS_STATES.INCOMPATIBLE,
    PLUS_STATES.UNAVAILABLE,
  ]) {
    assert.match(renderState({ state }), /section class="state/);
  }
  assert.match(
    renderState({ state: PLUS_STATES.READY, dataStatus: "NO_DATA", proposals: [] }),
    /No proposals are currently available/,
  );
  assert.match(
    renderState({
      state: PLUS_STATES.READY,
      dataStatus: "READY",
      proposals: [{ id: "<script>", state: "review", risk: "low" }],
    }),
    /&lt;script&gt;/,
  );
});

test("Plus page renders accessible status cards and proposal hierarchy", () => {
  const loading = renderState({ state: PLUS_STATES.LOADING });
  assert.match(loading, /role="status"/);
  assert.match(loading, /aria-live="polite"/);
  assert.match(loading, /Refreshing Plus status/);

  const unavailable = renderState({ state: PLUS_STATES.UNAVAILABLE });
  assert.match(unavailable, /role="alert"/);
  assert.match(unavailable, /status-card/);
  assert.match(unavailable, /Refresh status/);

  const ready = renderState({
    state: PLUS_STATES.READY,
    dataStatus: "READY",
    proposals: [{ id: "p-1", state: "review", risk: "low" }],
  });
  assert.match(ready, /status-grid/);
  assert.match(ready, /aria-labelledby="proposal-heading"/);
  assert.match(ready, /<caption class="sr-only">Provider proposal summaries<\/caption>/);
  assert.match(ready, /<th scope="col">Proposal<\/th>/);
  assert.match(ready, /data-label="Proposal"/);
  assert.match(ready, /read-only mode/);

  const noData = renderState({
    state: PLUS_STATES.READY,
    dataStatus: "NO_DATA",
    proposals: [],
  });
  assert.match(noData, /No proposals available/);
  assert.match(noData, /Refresh status/);
});

test("Plus page surfaces shell state and audit without changing NO_DATA", () => {
  const noData = renderState({
    state: PLUS_STATES.READY,
    dataStatus: "NO_DATA",
    proposals: [],
    shellStatus: {
      operationalState: "permanently-inactive",
      operationalActivation: false,
      startupActivated: false,
      proposalMutation: false,
      persistence: "none",
    },
  });
  assert.match(noData, /Shell health/);
  assert.match(noData, /permanently-inactive/);
  assert.match(noData, /Proposal mutation: disabled/);
  assert.match(noData, /No proposals available/);
});

test("Plus page uses a nonce CSP and contains no provider links", () => {
  const html = renderPlusHtml({
    state: PLUS_STATES.READY,
    dataStatus: "READY",
    proposals: [{ id: "p-1", state: "review", risk: "low", url: "https://bad.invalid" }],
  }, "fixed-nonce");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'nonce-fixed-nonce'/);
  assert.match(html, /<script nonce="fixed-nonce">/);
  assert.doesNotMatch(html, /https:\/\/bad\.invalid/);
  assert.doesNotMatch(html, /href=/);
});

test("Plus messages are strictly allowlisted and click-gated", async () => {
  const calls = [];
  const vscode = {
    commands: { executeCommand: async (...args) => calls.push(["command", ...args]) },
    env: { openExternal: async (uri) => calls.push(["external", uri]) },
    Uri: { parse: (value) => value },
  };
  let retries = 0;
  const options = { vscode, refresh: async () => { retries++; } };
  assert.equal(await handlePlusMessage({ type: "unknown", url: "https://bad.invalid" }, options), false);
  assert.equal(calls.length, 0);
  await handlePlusMessage({ type: "openExtensions" }, options);
  await handlePlusMessage({ type: "openSettings" }, options);
  await handlePlusMessage({ type: "openDocs" }, options);
  await handlePlusMessage({ type: "retry" }, options);
  assert.equal(calls.length, 3);
  assert.equal(retries, 1);
  assert.match(calls[0][2], /^@id:/);
  assert.match(calls[1][2], /^@ext:/);
});

test("Plus page reuses its panel instead of creating or activating again on reveal", async () => {
  let created = 0;
  let activations = 0;
  let reveals = 0;
  let dispose;
  let provider;
  const panel = {
    reveal() { reveals++; },
    webview: {
      onDidReceiveMessage() { return { dispose() {} }; },
      html: "",
    },
    onDidDispose(callback) { dispose = callback; },
  };
  provider = {
    isActive: false,
    exports: undefined,
  };
  provider.activate = async () => {
    activations++;
    provider.isActive = true;
    provider.exports = {
      apiVersion: "1.0.0",
      supportedMajorVersions: [1],
      getProviderInfo: () => ({
        name: "aro-plus-for-copilot",
        apiVersion: "1.0.0",
        supportedMajorVersions: [1],
      }),
      listProposals: () => ({ status: "NO_DATA", proposals: [] }),
    };
    return provider.exports;
  };
  const vscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel() { created++; return panel; },
    },
    extensions: {
      getExtension() { return provider; },
    },
  };
  const open = createPlusPage(vscode, { subscriptions: [] });
  await open();
  await open();
  assert.equal(created, 1);
  assert.equal(reveals, 1);
  assert.equal(activations, 1);
  dispose();
});

test("Plus dedicated pages use real snapshot states and preserve read-only boundaries", () => {
  const ready = {
    state: PLUS_STATES.READY,
    dataStatus: "NO_DATA",
    proposals: [],
    provider: { name: "aro-plus-for-copilot", apiVersion: "1.2.3" },
  };
  assert.match(renderPageState(ready, PLUS_PAGE_IDS.HEALTH), /Shell health unavailable/);
  assert.match(renderPageState(ready, PLUS_PAGE_IDS.PROPOSALS), /No proposals available/);
  assert.match(renderPageState(ready, PLUS_PAGE_IDS.COMMAND_BOUNDARY), /never dispatches workers|never dispatches workers/i);
  assert.match(renderPageState(ready, PLUS_PAGE_IDS.COMPATIBILITY), /Provider API accepted/);
  const readiness = renderPageState(ready, PLUS_PAGE_IDS.READINESS);
  assert.match(readiness, /Provider ready; proposal data unavailable/);
  assert.match(readiness, /NO_DATA/);
  assert.doesNotMatch(readiness, /proposal readiness is available/i);
  assert.match(renderPageState(ready, PLUS_PAGE_IDS.FAILURE_DISPOSITION), /No failure disposition required/);
  for (const pageId of Object.values(PLUS_PAGE_IDS)) {
    const html = renderPlusHtml(ready, "fixed-nonce", pageId);
    assert.match(html, /Content-Security-Policy/);
    assert.match(html, /script-src 'nonce-fixed-nonce'/);
  }
});

test("Plus Proposals page includes a bounded process-local draft form", () => {
  const snapshot = {
    state: PLUS_STATES.READY,
    dataStatus: "NO_DATA",
    proposals: [],
  };
  const page = renderPlusHtml(snapshot, "fixed-nonce", PLUS_PAGE_IDS.PROPOSALS);
  assert.match(page, /New Aro Plus proposal/);
  assert.match(page, /process-local draft only/);
  assert.match(page, /name="requestedChange"/);
  assert.match(page, /name="evidence"/);
  assert.match(page, /name="risk"/);
  assert.match(page, /createProposal/);
});
