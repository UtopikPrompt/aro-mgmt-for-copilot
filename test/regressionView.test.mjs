import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("Regression Runner is a Lit entry point", () => {
  const source = fs.readFileSync("src/webviews/pages/regressionRunner.ts", "utf8");
  assert.match(source, /aro-regression-runner-page/);
  assert.match(source, /LitElement|AroLitPage/);
});

test("Regression host loads readCatalog into its state payload", () => {
  const source = fs.readFileSync("src/regressionView.ts", "utf8");
  assert.match(source, /readCatalog/);
  assert.match(source, /payload:\s*\{\s*status,\s*catalog\s*\}/);
});

test("Regression host initializes HTML only while creating the panel", () => {
  const source = fs.readFileSync("src/regressionView.ts", "utf8");
  const renderBlock = source.slice(source.indexOf("async function render"), source.indexOf("async function show"));
  assert.doesNotMatch(renderBlock, /setAroWebviewHtml/);
});
