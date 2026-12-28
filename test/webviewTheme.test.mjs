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

test("Aro Operations webviews share a VS Code theme and accessibility foundation", () => {
  assert.match(themeSource, /--vscode-foreground/);
  assert.match(themeSource, /prefers-reduced-motion/);
  assert.match(themeSource, /:where\(button, input, select, textarea, summary, \[tabindex\]\):focus-visible/);
  assert.match(themeSource, /@media \(max-width: 760px\)/);
  assert.match(themeSource, /\.notice/);
  assert.match(themeSource, /\.table-wrap/);
  assert.match(themeSource, /\.status-ready/);
  assert.match(themeSource, /\.empty/);
});

test("Regression setup status has plain next steps and accessible live status", () => {
  assert.match(regressionStatusSource, /<h1>Regression setup needed<\/h1>/);
  assert.match(regressionStatusSource, /role="status" aria-live="polite"/);
  assert.match(regressionStatusSource, /<summary>Technical details<\/summary>/);
  assert.match(regressionStatusSource, /Open regression documentation/);
  assert.match(regressionStatusSource, /Copy setup steps/);
  assert.doesNotMatch(regressionStatusSource, /Production installations intentionally include status/);
});

test("Regression runner uses plain outcome terminology and live recovery cues", () => {
  assert.match(regressionSource, /Loading regression runs/);
  assert.match(regressionSource, /Could not run/);
  assert.match(regressionSource, /Stop tracking/);
  assert.match(regressionSource, /Mark result unknown/);
  assert.match(regressionSource, /Skip scenario/);
  assert.match(regressionSource, /Skip this active callback-waiting regression scenario/);
  assert.match(regressionSource, /role="alert"[\s\S]*aria-live="assertive"/);
  assert.match(regressionSource, /No regression runs yet/);
  assert.match(regressionSource, /Reset local regression state/);
  assert.match(regressionSource, /BLOCKED: "Action needed"/);
  assert.doesNotMatch(regressionSource, /BLOCKED: "Blocked"/);
});

test("Operations webviews consume the shared theme without changing Routing Matrix", () => {
  assert.match(extensionSource, /require\("\.\/webviewTheme"\)/);
  assert.match(extensionSource, /\$\{ARO_OPERATIONS_CSS\}/);
  assert.match(regressionStatusSource, /require\("\.\/webviewTheme"\)/);
  assert.match(regressionStatusSource, /\$\{ARO_OPERATIONS_CSS\}/);
  assert.match(regressionSource, /require\("\.\/webviewTheme"\)/);
  assert.match(regressionSource, /\$\{ARO_OPERATIONS_CSS\}/);

  const matrixStart = extensionSource.indexOf("async function openModelSettings");
  const matrixEnd = extensionSource.indexOf("  async function", matrixStart + 1);
  const matrixSource = extensionSource.slice(matrixStart, matrixEnd);
  assert.doesNotMatch(matrixSource, /\$\{ARO_OPERATIONS_CSS\}/);
});
