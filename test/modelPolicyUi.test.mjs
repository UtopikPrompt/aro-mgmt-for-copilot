import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

test("Model Policy UI does not render the Routing Matrix assignment conflict alert", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /conflictNotice/);
  assert.doesNotMatch(source, /live-policy conflict/);
  assert.doesNotMatch(source, /Open Routing Matrix<\/button>/);
});
