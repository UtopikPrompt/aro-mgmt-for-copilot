import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("Diagnostics uses a Lit entry point", () => {
  const source = fs.readFileSync("src/webviews/pages/diagnostics.ts", "utf8");
  assert.match(source, /aro-diagnostics-page/);
});
