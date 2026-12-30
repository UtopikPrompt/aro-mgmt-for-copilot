import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("Regression Runner is a Lit entry point", () => {
  const source = fs.readFileSync("src/webviews/pages/regression-runner.ts", "utf8");
  assert.match(source, /aro-regression-runner-page/);
  assert.match(source, /LitElement|AroLitPage/);
});

test("Regression host loads readCatalog into its state payload", () => {
  const source = fs.readFileSync("src/regression-view.ts", "utf8");
  assert.match(source, /readCatalog/);
  assert.match(source, /payload:\s*\{\s*status:\s*\{\s*runs,\s*batches\s*\},\s*catalog\s*\}/);
  assert.match(source, /startBatchAutomation/);
  assert.match(source, /continueBatchAutomation/);
  assert.match(source, /deleteBatch/);
  assert.match(source, /resetRegressionState/);
});

test("Regression host initializes HTML only while creating the panel", () => {
  const source = fs.readFileSync("src/regression-view.ts", "utf8");
  const renderBlock = source.slice(source.indexOf("async function render"), source.indexOf("async function show"));
  assert.doesNotMatch(renderBlock, /setAroWebviewHtml/);
});

test("Regression operations require explicit UI attestations and host confirmation", () => {
  const litSource = fs.readFileSync("src/webviews/pages/regression-runner.ts", "utf8");
  const hostSource = fs.readFileSync("src/regression-view.ts", "utf8");
  assert.match(litSource, /preflight-confirmed/);
  assert.match(litSource, /preflight-worktree/);
  assert.match(litSource, /preflight-profile/);
  assert.match(hostSource, /isExplicitRegressionPreflight/);
  assert.match(hostSource, /Confirm and start/);
  assert.match(hostSource, /Confirm and continue/);
  assert.match(hostSource, /Confirm and rerun/);
  assert.match(hostSource, /worktree:\s*"preserved"/);
  assert.match(hostSource, /profileIsolation:\s*"user-attested"/);
  assert.doesNotMatch(hostSource, /\{\s*confirmed:\s*true,\s*source:/);
});
