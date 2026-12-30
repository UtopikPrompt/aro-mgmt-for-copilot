import assert from "node:assert/strict";
import test from "node:test";
import fs from "node:fs";

test("extension host delegates lifecycle and orchestration to focused modules", () => {
  const source = fs.readFileSync("src/extension.ts", "utf8");
  for (const module of [
    "./host/shared",
    "./host/model-inventory",
    "./host/dispatch",
    "./host/diagnostics",
    "./host/regression",
  ]) {
    assert.match(source, new RegExp(module.replaceAll("/", "\\/").replaceAll(".", "\\.")));
  }
  assert.ok(fs.existsSync("src/host/panels.ts"));
  assert.ok(fs.existsSync("src/host/shared.ts"));
  assert.ok(fs.existsSync("src/host/model-inventory.ts"));
  assert.ok(fs.existsSync("src/host/dispatch.ts"));
  assert.ok(fs.existsSync("src/host/diagnostics.ts"));
  assert.ok(fs.existsSync("src/host/regression.ts"));
});

test("monolithic Lit HTML remnants are absent from extension host", () => {
  const source = fs.readFileSync("src/extension.ts", "utf8");
  assert.doesNotMatch(source, /panel\.webview\.html\s*=/);
  assert.doesNotMatch(source, /<table\b|<details\b|<div class=/);
});
