import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  EVOLUTION_STATES,
} = require("../src/evolutionIntegration.js");
const {
  renderEvolutionHtml,
  renderState,
  handleEvolutionMessage,
  createEvolutionPage,
} = require("../src/evolutionPage.js");

test("Evolution page renders loading, failure, no-data, and proposal states", () => {
  for (const state of [
    EVOLUTION_STATES.LOADING,
    EVOLUTION_STATES.NOT_INSTALLED,
    EVOLUTION_STATES.DISABLED,
    EVOLUTION_STATES.INCOMPATIBLE,
    EVOLUTION_STATES.UNAVAILABLE,
  ]) {
    assert.match(renderState({ state }), /section class="state/);
  }
  assert.match(
    renderState({ state: EVOLUTION_STATES.READY, dataStatus: "NO_DATA", proposals: [] }),
    /No proposals are currently available/,
  );
  assert.match(
    renderState({
      state: EVOLUTION_STATES.READY,
      dataStatus: "READY",
      proposals: [{ id: "<script>", state: "review", risk: "low" }],
    }),
    /&lt;script&gt;/,
  );
});

test("Evolution page uses a nonce CSP and contains no provider links", () => {
  const html = renderEvolutionHtml({
    state: EVOLUTION_STATES.READY,
    dataStatus: "READY",
    proposals: [{ id: "p-1", state: "review", risk: "low", url: "https://bad.invalid" }],
  }, "fixed-nonce");
  assert.match(html, /Content-Security-Policy/);
  assert.match(html, /script-src 'nonce-fixed-nonce'/);
  assert.match(html, /<script nonce="fixed-nonce">/);
  assert.doesNotMatch(html, /https:\/\/bad\.invalid/);
  assert.doesNotMatch(html, /href=/);
});

test("Evolution messages are strictly allowlisted and click-gated", async () => {
  const calls = [];
  const vscode = {
    commands: { executeCommand: async (...args) => calls.push(["command", ...args]) },
    env: { openExternal: async (uri) => calls.push(["external", uri]) },
    Uri: { parse: (value) => value },
  };
  let retries = 0;
  const options = { vscode, refresh: async () => { retries++; } };
  assert.equal(await handleEvolutionMessage({ type: "unknown", url: "https://bad.invalid" }, options), false);
  assert.equal(calls.length, 0);
  await handleEvolutionMessage({ type: "openExtensions" }, options);
  await handleEvolutionMessage({ type: "openSettings" }, options);
  await handleEvolutionMessage({ type: "openDocs" }, options);
  await handleEvolutionMessage({ type: "retry" }, options);
  assert.equal(calls.length, 3);
  assert.equal(retries, 1);
  assert.match(calls[0][2], /^@id:/);
  assert.match(calls[1][2], /^@ext:/);
});

test("Evolution page reuses its panel instead of creating or activating again on reveal", async () => {
  let created = 0;
  let activations = 0;
  let dispose;
  const panel = {
    reveal() {},
    webview: {
      onDidReceiveMessage() { return { dispose() {} }; },
      html: "",
    },
    onDidDispose(callback) { dispose = callback; },
  };
  const vscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel() { created++; return panel; },
    },
    extensions: {
      getExtension() {
        return {
          isActive: false,
          activate: async () => {
            activations++;
            return {
              apiVersion: "1.0.0",
              supportedMajorVersions: [1],
              getProviderInfo: () => ({
                name: "aro-evolution-for-copilot",
                apiVersion: "1.0.0",
                supportedMajorVersions: [1],
              }),
              listProposals: () => ({ status: "NO_DATA", proposals: [] }),
            };
          },
        };
      },
    },
  };
  const open = createEvolutionPage(vscode, { subscriptions: [] });
  await open();
  await open();
  assert.equal(created, 1);
  assert.equal(activations, 1);
  dispose();
});
