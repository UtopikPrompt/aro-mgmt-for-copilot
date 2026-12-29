import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { CONTROL_COMMANDS, normalizeDefaultRoutingScope } = require("../dist/host/routingControlView.cjs");

test("routing commands remain canonical", () => {
  assert.equal(CONTROL_COMMANDS.openControlCenter, "aro-mgmt.openControlCenter");
  assert.equal(CONTROL_COMMANDS.openRoutingHealth, "aro-mgmt.openRoutingHealth");
});

test("routing scope defaults safely", () => {
  assert.equal(normalizeDefaultRoutingScope("workspace"), "workspace");
  assert.equal(normalizeDefaultRoutingScope("unknown"), "global");
});
