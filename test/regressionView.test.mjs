import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("Regression Runner is a Lit entry point", () => {
  const source = fs.readFileSync("src/webviews/pages/regressionRunner.ts", "utf8");
  assert.match(source, /aro-regression-runner-page/);
  assert.match(source, /LitElement|AroLitPage/);
});
