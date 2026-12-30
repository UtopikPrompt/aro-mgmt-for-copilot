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

test("routing matrix and capabilities preserve their separate behaviors", () => {
  const pageSource = fs.readFileSync("src/webviews/pages/routing-matrix.ts", "utf8");
  const hostSource = fs.readFileSync("src/extension.ts", "utf8");

  assert.match(pageSource, /setRoutingEnabled/);
  assert.match(pageSource, /setModelEnabled/);
  assert.match(pageSource, /addModelDomain/);
  assert.match(pageSource, /removeModelDomain/);
  assert.match(pageSource, /type: "save"/);
  assert.match(pageSource, /type: "reset"/);
  assert.match(pageSource, /Domain rankings/);
  assert.match(pageSource, /Assignments save immediately/);
  assert.match(pageSource, /Inherit Global/);
  assert.match(hostSource, /message\.type === "setRoutingEnabled"/);
  assert.match(hostSource, /message\.type === "setModelEnabled"/);
  assert.match(hostSource, /message\.type === "addModelDomain"/);
  assert.match(hostSource, /message\.type === "removeModelDomain"/);
  assert.match(hostSource, /changeModelCapabilityDomain/);
  assert.match(hostSource, /MODEL_CAPABILITIES_KEY,\s*normalizeModelCapabilities/);
  assert.match(hostSource, /context\.globalState\.update\(MODEL_POLICY_KEY/);
  assert.doesNotMatch(pageSource, /setDomainModel/);
  assert.doesNotMatch(hostSource, /message\.type === "setDomainModel"/);
});

test("routing matrix payload exposes every canonical domain with ranked candidates", () => {
  const hostSource = fs.readFileSync("src/extension.ts", "utf8");

  assert.match(hostSource, /MODEL_POLICY_DOMAINS\.map\(\(domain\)/);
  assert.match(hostSource, /resolveEffectiveModelAssignment/);
  assert.match(hostSource, /assignment\.candidates/);
  assert.match(hostSource, /rankReason/);
  assert.match(hostSource, /inputCost: cost\.input/);
  assert.match(hostSource, /outputCost: cost\.output/);
});
