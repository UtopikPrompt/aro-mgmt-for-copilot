import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const themePath = fileURLToPath(new URL("../src/webviewTheme.js", import.meta.url));
const themeSource = readFileSync(themePath, "utf8");
const extensionSource = readFileSync(
  fileURLToPath(new URL("../src/extension.js", import.meta.url)),
  "utf8",
);
const regressionStatusSource = readFileSync(
  fileURLToPath(new URL("../src/regressionStatusView.js", import.meta.url)),
  "utf8",
);
const regressionSource = readFileSync(
  fileURLToPath(new URL("../src/regressionView.js", import.meta.url)),
  "utf8",
);
const componentIndexSource = readFileSync(
  fileURLToPath(new URL("../src/webview/components/index.ts", import.meta.url)),
  "utf8",
);

test("Aro Operations webviews share a VS Code theme and accessibility foundation", () => {
  assert.match(themeSource, /--vscode-foreground/);
  assert.match(themeSource, /--aro-space-1: 6px/);
  assert.match(themeSource, /--aro-space-2: 12px/);
  assert.match(themeSource, /--aro-space-3: 18px/);
  assert.match(themeSource, /--aro-space-4: 24px/);
  assert.match(themeSource, /--aro-radius-control: 4px/);
  assert.match(themeSource, /--aro-radius-panel: 6px/);
  assert.match(themeSource, /--aro-content-width: 1120px/);
  assert.match(themeSource, /prefers-reduced-motion/);
  assert.match(themeSource, /:where\(button, input, select, textarea, summary, \[tabindex\]\):focus-visible/);
  assert.match(themeSource, /--vscode-button-secondaryHoverBackground/);
  assert.match(themeSource, /border: 1px solid var\(--vscode-button-border/);
  assert.match(themeSource, /button:disabled, \.action:disabled/);
  assert.match(themeSource, /@media \(max-width: 760px\)/);
  assert.match(themeSource, /\.notice/);
  assert.match(themeSource, /\.table-wrap/);
  assert.match(themeSource, /\.status-ready/);
  assert.match(themeSource, /\.empty/);
  assert.match(themeSource, /@media \(forced-colors: active\)/);
  assert.match(themeSource, /2px solid Highlight/);
});

test("Lit component exports include the complete shared design-system surface", () => {
  for (const component of [
    "aro-action-button",
    "aro-badge",
    "aro-card",
    "aro-data-table",
    "aro-dialog",
    "aro-empty-state",
    "aro-page",
    "aro-page-header",
    "aro-section-header",
    "aro-status-notice",
    "aro-toolbar",
  ]) {
    assert.match(componentIndexSource, new RegExp(component));
  }
});

test("Regression setup status uses Lit components with plain next steps", () => {
  assert.match(regressionStatusSource, /<aro-page>/);
  assert.match(regressionStatusSource, /<h1 class="aro-page-title">Regression setup needed<\/h1>/);
  assert.match(regressionStatusSource, /<aro-status-notice>/);
  assert.match(regressionStatusSource, /regressionStatus\.js/);
  assert.match(regressionStatusSource, /<summary>Technical details<\/summary>/);
  assert.match(regressionStatusSource, /Open regression documentation/);
  assert.match(regressionStatusSource, /Copy setup steps/);
  assert.doesNotMatch(regressionStatusSource, /Production installations intentionally include status/);
});

test("Regression runner uses plain outcome terminology and live recovery cues", () => {
  assert.match(regressionSource, /Loading regression runs/);
  assert.match(regressionSource, /Failed/);
  assert.match(regressionSource, /play-icon[\s\S]*▶/);
  assert.match(regressionSource, /Stop tracking/);
  assert.match(regressionSource, /Mark result failed/);
  assert.match(regressionSource, /Skip scenario/);
  assert.match(regressionSource, /Skip this active callback-waiting regression scenario/);
  assert.match(regressionSource, /role="alert"[\s\S]*aria-live="assertive"/);
  assert.doesNotMatch(regressionSource, /id="current-run-section"|<h2[^>]*>Current run<\/h2>|current-run-card/);
  assert.match(regressionSource, /rerun-batch/);
  assert.match(regressionSource, /Delete run/);
  assert.match(regressionSource, /Reset local regression state/);
  assert.match(regressionSource, /BLOCKED: "Action needed"/);
  assert.doesNotMatch(regressionSource, /BLOCKED: "Blocked"/);
  assert.doesNotMatch(regressionSource, /Catalog expectations|catalog-expectations|class="tab"|tab-panel/);
});

test("Regression action controls have classic button surfaces and semantic button elements", () => {
  assert.match(regressionSource, /\.action \{/);
  assert.match(regressionSource, /border: 1px solid var\(--vscode-button-border/);
  assert.match(regressionSource, /border-radius: 4px/);
  assert.match(regressionSource, /padding: 7px 12px/);
  assert.match(regressionSource, /\.action:hover:not\(:disabled\)/);
  assert.match(regressionSource, /\.action:active:not\(:disabled\)/);
  assert.match(regressionSource, /\.action:disabled/);
  assert.match(regressionSource, /\.action:focus-visible/);
  assert.doesNotMatch(regressionSource, /<button(?![^>]*\btype="button")[^>]*>/);
});

test("Operations webviews consume the shared theme without changing Routing Matrix", () => {
  assert.match(extensionSource, /require\("\.\/webviewTheme"\)/);
  assert.match(extensionSource, /\$\{ARO_OPERATIONS_CSS\}/);
  assert.match(regressionStatusSource, /require\("\.\/webviewTheme"\)/);
  assert.match(regressionStatusSource, /\$\{ARO_OPERATIONS_CSS\}/);
  assert.match(regressionSource, /require\("\.\/webviewTheme"\)/);
  assert.match(regressionSource, /\$\{ARO_OPERATIONS_CSS\}/);

  const matrixStart = extensionSource.indexOf(":root { color-scheme: light dark; --surface:");
  const matrixEnd = extensionSource.indexOf("</style></head>", matrixStart);
  const matrixSource = extensionSource.slice(matrixStart, matrixEnd);
  assert.doesNotMatch(matrixSource, /ARO_OPERATIONS_CSS/);
});
