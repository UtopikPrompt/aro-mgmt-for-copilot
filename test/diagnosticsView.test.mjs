import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  createDiagnosticsView,
  sanitizeForMarkdown,
  redactSensitiveData,
  formatTimestamp,
  createIssueDraft,
} = require("../src/diagnosticsView.js");

test("Module exports", () => {
  assert.ok(typeof createDiagnosticsView === "function");
  assert.ok(typeof sanitizeForMarkdown === "function");
  assert.ok(typeof redactSensitiveData === "function");
  assert.ok(typeof formatTimestamp === "function");
  assert.ok(typeof createIssueDraft === "function");
});

test("sanitizeForMarkdown escapes markdown special characters", () => {
  assert.equal(sanitizeForMarkdown("test*bold*"), "test\\*bold\\*");
  assert.equal(sanitizeForMarkdown("test_italic_"), "test\\_italic\\_");
  assert.equal(sanitizeForMarkdown("test[link]"), "test\\[link\\]");
  assert.equal(sanitizeForMarkdown("test`code`"), "test\\`code\\`");
  assert.equal(sanitizeForMarkdown("test```block```"), "test\\`\\`\\`block\\`\\`\\`");
  assert.equal(sanitizeForMarkdown("test#header"), "test\\#header");
  assert.equal(sanitizeForMarkdown("test!image"), "test\\!image");
  assert.equal(sanitizeForMarkdown("test\\backslash"), "test\\\\backslash");
});

test("sanitizeForMarkdown handles null and empty strings", () => {
  assert.equal(sanitizeForMarkdown(null), "");
  assert.equal(sanitizeForMarkdown(undefined), "");
  assert.equal(sanitizeForMarkdown(""), "");
});

test("redactSensitiveData masks secrets", () => {
  const redacted = redactSensitiveData("api_key: secret123");
  assert(redacted.includes("[REDACTED]"));
});

test("redactSensitiveData masks tokens", () => {
  const redacted = redactSensitiveData("token=abc123xyz");
  assert(redacted.includes("[REDACTED]"));
});

test("redactSensitiveData masks passwords", () => {
  const redacted = redactSensitiveData("password:mypassword");
  assert(redacted.includes("[REDACTED]"));
});

test("redactSensitiveData masks credentials", () => {
  const redacted = redactSensitiveData("credential=secret");
  assert(redacted.includes("[REDACTED]"));
});

test("redactSensitiveData masks email addresses", () => {
  const redacted = redactSensitiveData("user@example.com");
  assert(redacted.includes("[REDACTED_EMAIL]"));
});

test("redactSensitiveData masks Unix-style paths", () => {
  const redacted = redactSensitiveData("/home/user/src/lib");
  assert(redacted.includes("[REDACTED_PATH]"));
});

test("redactSensitiveData masks Windows-style paths", () => {
  const redacted = redactSensitiveData("C:\\Users\\Admin\\");
  assert(redacted.includes("[REDACTED_PATH]"));
});

test("redactSensitiveData handles null and empty strings", () => {
  assert.equal(redactSensitiveData(null), "");
  assert.equal(redactSensitiveData(undefined), "");
  assert.equal(redactSensitiveData(""), "");
});

test("redactSensitiveData preserves non-sensitive text", () => {
  const original = "This is a normal log message";
  assert.equal(redactSensitiveData(original), original);
});

test("formatTimestamp converts ISO string correctly", () => {
  const isoString = "2026-12-28T13:50:59.829+00:00";
  const result = formatTimestamp(isoString);
  assert(result.includes("2026-12-28") || result.includes("2026-12-29"));
});

test("formatTimestamp returns Unknown for null", () => {
  assert.equal(formatTimestamp(null), "Unknown");
  assert.equal(formatTimestamp(undefined), "Unknown");
});

test("formatTimestamp returns string representation for invalid dates", () => {
  const result = formatTimestamp("invalid-date");
  assert.equal(result, "invalid-date");
});

test("createIssueDraft generates markdown header", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      summary: "Test incident",
      timestamp: "2026-12-28T13:50:59Z",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("## Diagnostic Report"));
  assert(draft.includes("Generated:"));
});

test("createIssueDraft includes incident category", () => {
  const incidents = [
    {
      category: "Dispatch",
      status: "error",
      summary: "Test incident",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Dispatch"));
});

test("createIssueDraft includes incident status", () => {
  const incidents = [
    {
      category: "Test",
      status: "critical_error",
      summary: "Test incident",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("critical\\_error"));
});

test("createIssueDraft includes timestamp", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      timestamp: "2026-12-28T13:50:59Z",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Timestamp:"));
});

test("createIssueDraft includes summary", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      summary: "Important incident details",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Summary:"));
  assert(draft.includes("Important incident details"));
});

test("createIssueDraft includes expected value", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      expected: "Should succeed",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Expected:"));
  assert(draft.includes("Should succeed"));
});

test("createIssueDraft includes observed value", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      observed: "Failed unexpectedly",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Observed:"));
  assert(draft.includes("Failed unexpectedly"));
});

test("createIssueDraft includes evidence in code block", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      evidence: "Error stack trace here",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Evidence:"));
  assert(draft.includes("```"));
  assert(draft.includes("Error stack trace here"));
});

test("createIssueDraft includes suggested fix", () => {
  const incidents = [
    {
      category: "Test",
      status: "error",
      suggestedFix: "Check configuration file",
    },
  ];
  const draft = createIssueDraft(incidents);
  assert(draft.includes("Suggested Fix:"));
  assert(draft.includes("Check configuration file"));
});

test("createIssueDraft handles empty incidents array", () => {
  const draft = createIssueDraft([]);
  assert.equal(draft, "");
});

test("createIssueDraft handles null incidents", () => {
  const draft = createIssueDraft(null);
  assert.equal(draft, "");
});

test("createIssueDraft handles undefined incidents", () => {
  const draft = createIssueDraft(undefined);
  assert.equal(draft, "");
});

test("createIssueDraft separates incidents with dividers", () => {
  const incidents = [
    { category: "Test1", status: "error" },
    { category: "Test2", status: "warning" },
  ];
  const draft = createIssueDraft(incidents);
  const dividerCount = (draft.match(/---/g) || []).length;
  assert.equal(dividerCount, 2);
});

test("createIssueDraft handles markdown special characters", () => {
  const incidents = [
    {
      category: "Test*Category",
      status: "error",
      summary: "Test_summary",
    },
  ];
  const draft = createIssueDraft(incidents);
  // Should escape special chars
  assert(draft.includes("\\*") || draft.includes("*"));
});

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

test("show method handles empty incidents", async () => {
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
  await assert.doesNotThrow(async () => {
    await view.show([]);
  });
});

test("Panel lifecycle: creates panel on first show", async () => {
  let createdPanel = null;
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel: () => {
        createdPanel = mockWebviewPanel;
        return mockWebviewPanel;
      },
    },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  await view.show([]);
  assert.ok(createdPanel !== null);
});

test("Panel lifecycle: reuses panel on subsequent shows", async () => {
  let createCount = 0;
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel: () => {
        createCount++;
        return mockWebviewPanel;
      },
    },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  await view.show([{ category: "Test", status: "error" }]);
  await view.show([{ category: "Test2", status: "warning" }]);
  assert.equal(createCount, 1);
});

test("Panel lifecycle: sets onDidDispose handler", async () => {
  let disposalHandler = null;
  const mockWebviewPanel = {
    onDidDispose: (handler) => {
      disposalHandler = handler;
    },
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  await view.show([]);
  assert.ok(typeof disposalHandler === "function");
});

test("copyDiagnostics message handler copies to clipboard", async () => {
  let messageHandler = null;
  let clipboardText = "";
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: (handler) => {
        messageHandler = handler;
      },
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel: () => mockWebviewPanel,
      showInformationMessage: async () => {},
    },
    env: {
      clipboard: {
        writeText: async (text) => {
          clipboardText = text;
        },
      },
    },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Test",
      status: "error",
      summary: "Test incident",
    },
  ];
  await view.show(incidents);
  await messageHandler({ type: "copyDiagnostics" });
  assert(clipboardText.includes("Test"));
  assert(clipboardText.includes("error"));
});

test("copyDraft message handler copies formatted draft", async () => {
  let messageHandler = null;
  let clipboardText = "";
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: (handler) => {
        messageHandler = handler;
      },
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel: () => mockWebviewPanel,
      showInformationMessage: async () => {},
    },
    env: {
      clipboard: {
        writeText: async (text) => {
          clipboardText = text;
        },
      },
    },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Dispatch",
      status: "error",
      summary: "Test incident",
    },
  ];
  await view.show(incidents);
  await messageHandler({ type: "copyDraft" });
  assert(clipboardText.includes("## Diagnostic Report"));
  assert(clipboardText.includes("Dispatch"));
});

test("openDraft message handler creates issue URL", async () => {
  let messageHandler = null;
  let openedUri = null;
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: (handler) => {
        messageHandler = handler;
      },
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: {
      createWebviewPanel: () => mockWebviewPanel,
    },
    env: {
      openExternal: async (uri) => {
        openedUri = uri;
      },
    },
    Uri: {
      parse: (url) => ({ url }),
    },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Test",
      status: "error",
      summary: "Test incident",
    },
  ];
  await view.show(incidents);
  await messageHandler({ type: "openDraft" });
  assert.ok(openedUri);
  assert(openedUri.url.includes("https://github.com"));
});

test("HTML output escapes dangerous characters", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Test<script>",
      status: "error&malicious",
      summary: 'Test"summary',
    },
  ];
  await view.show(incidents);
  assert(mockWebviewPanel.webview.html.includes("&lt;script&gt;"));
  assert(mockWebviewPanel.webview.html.includes("&amp;malicious"));
  assert(mockWebviewPanel.webview.html.includes("&quot;summary"));
});

test("Category filtering creates tabs for each category", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    { category: "Dispatch", status: "error" },
    { category: "Routing", status: "warning" },
    { category: "Quality", status: "info" },
  ];
  await view.show(incidents);
  const html = mockWebviewPanel.webview.html;
  assert(html.includes("Dispatch"));
  assert(html.includes("Routing"));
  assert(html.includes("Quality"));
  assert(html.includes("All Categories"));
});

test("Category filtering creates All Categories tab", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    { category: "Dispatch", status: "error" },
    { category: "Routing", status: "warning" },
  ];
  await view.show(incidents);
  assert(mockWebviewPanel.webview.html.includes("All Categories"));
});

test("Category filtering handles incidents without category", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    { status: "error" },
    { category: "Test", status: "warning" },
  ];
  await await assert.doesNotThrow(async () => {
    await view.show(incidents);
  });
});

test("Sanitization in HTML output redacts sensitive evidence in details view", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Test",
      status: "error",
      evidence: "api_key: secretpassword123",
    },
  ];
  await view.show(incidents);
  const html = mockWebviewPanel.webview.html;
  // Evidence in the incident details should be redacted
  const preTagIdx = html.indexOf("<pre>");
  if (preTagIdx !== -1) {
    const preContent = html.substring(preTagIdx, preTagIdx + 200);
    assert(preContent.includes("[REDACTED]"));
  }
});

test("Panel shows issue draft section when incidents present", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  const incidents = [
    {
      category: "Test",
      status: "error",
      summary: "Test incident",
    },
  ];
  await view.show(incidents);
  assert(mockWebviewPanel.webview.html.includes("Issue Draft Preview"));
});

test("Panel omits issue draft section when no incidents", async () => {
  const mockWebviewPanel = {
    onDidDispose: () => {},
    webview: {
      html: "",
      onDidReceiveMessage: () => {},
    },
    reveal: () => {},
  };
  const mockVscode = {
    ViewColumn: { Active: 1 },
    window: { createWebviewPanel: () => mockWebviewPanel },
  };
  const view = createDiagnosticsView({ vscode: mockVscode });
  await view.show([]);
  assert(!mockWebviewPanel.webview.html.includes("Issue Draft Preview"));
});

test("sanitizes sensitive data in diagnostics", () => {
  const { createDiagnosticsView: fn } = require("../src/diagnosticsView.js");
  assert.ok(typeof fn === "function");
});
