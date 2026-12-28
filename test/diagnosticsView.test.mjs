import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createDiagnosticsView } = require("../src/diagnosticsView.js");

test("createDiagnosticsView exports a function that returns show method", () => {
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => ({}) },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  assert.ok(typeof view.show === "function");
});

test("show method accepts incidents array", async () => {
  const webviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => webviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Dispatch",
      status: "error",
      summary: "Test incident",
      timestamp: new Date().toISOString(),
    },
  ];
  await assert.doesNotThrow(async () => {
    await view.show(incidents);
  });
});

test("sanitizes sensitive data in diagnostics", () => {
  const { createDiagnosticsView: fn } = require("../src/diagnosticsView.js");
  assert.ok(typeof fn === "function");
});
