import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { CONTROL_COMMANDS, normalizeDefaultRoutingScope } = require("../dist/host/routing-control-view.cjs");

test("routing commands remain canonical", () => {
  assert.equal(CONTROL_COMMANDS.openControlCenter, "aro-mgmt.openControlCenter");
  assert.equal(CONTROL_COMMANDS.openRoutingHealth, "aro-mgmt.openRoutingHealth");
});

test("routing scope defaults safely", () => {
  assert.equal(normalizeDefaultRoutingScope("workspace"), "workspace");
  assert.equal(normalizeDefaultRoutingScope("unknown"), "global");
});

test("routing matrix preserves editable policy behavior", () => {
  const pageSource = fs.readFileSync("src/webviews/pages/routing-matrix.ts", "utf8");
  const hostSource = fs.readFileSync("src/extension.ts", "utf8");

  assert.match(pageSource, /setRoutingEnabled/);
  assert.match(pageSource, /setModelEnabled/);
  assert.match(pageSource, /setDomainModel/);
  assert.match(pageSource, /type: "save"/);
  assert.match(pageSource, /type: "reset"/);
  assert.match(hostSource, /message\.type === "setRoutingEnabled"/);
  assert.match(hostSource, /message\.type === "setModelEnabled"/);
  assert.match(hostSource, /message\.type === "setDomainModel"/);
  assert.match(hostSource, /context\.globalState\.update\(MODEL_POLICY_KEY/);
});
