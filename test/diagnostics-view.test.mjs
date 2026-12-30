import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("Diagnostics uses a Lit entry point", () => {
  const source = fs.readFileSync("src/webviews/pages/diagnostics.ts", "utf8");
  assert.match(source, /aro-diagnostics-page/);
});

test("Diagnostics refresh posts state without replacing its HTML", () => {
  const source = fs.readFileSync("src/diagnostics-view.ts", "utf8");
  const renderBlock = source.slice(source.indexOf("function render"), source.indexOf("async function show"));
  assert.doesNotMatch(renderBlock, /setAroWebviewHtml/);
  assert.match(renderBlock, /postMessage/);
});
