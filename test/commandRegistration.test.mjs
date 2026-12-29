import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const extensionSource = readFileSync(
  fileURLToPath(new URL("../src/extension.js", import.meta.url)),
  "utf8",
);
const packageJson = JSON.parse(readFileSync(
  fileURLToPath(new URL("../package.json", import.meta.url)),
  "utf8",
));

const registeredCommandIds = [...extensionSource.matchAll(
  /registerCommand\(\s*"([^"]+)"/g,
)].map((match) => match[1]);

test("every command is registered exactly once so activate does not throw", () => {
  const seen = new Set();
  const duplicates = new Set();
  for (const id of registeredCommandIds) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  assert.deepEqual([...duplicates], []);
});

test("aro-mgmt.openJudgeMetrics is activated, contributed, and registered", () => {
  const command = "aro-mgmt.openJudgeMetrics";
  assert.ok(packageJson.activationEvents.includes(`onCommand:${command}`));
  assert.ok(packageJson.contributes.commands.some((entry) => entry.command === command));
  assert.equal(registeredCommandIds.filter((id) => id === command).length, 1);
});

test("regression run command wires batch Continue to the runner", () => {
  assert.match(extensionSource, /\["continueBatchAutomation", "continueBatch"\]\.includes\(options\?\.action\)/);
  assert.match(extensionSource, /regressionRunner\.continueBatchAutomation\(/);
});

test("regression run command routes batch rerun separately from Continue", () => {
  assert.match(extensionSource, /\["rerunBatchAutomation", "rerunBatch"\]\.includes\(options\?\.action\)/);
  assert.match(extensionSource, /regressionRunner\.rerunBatchAutomation\(/);
});

test("routing toggle is activated, contributed, and registered", () => {
  const command = "aro-mgmt.toggleRoutingEnabled";
  assert.ok(packageJson.activationEvents.includes(`onCommand:${command}`));
  assert.ok(packageJson.contributes.commands.some((entry) => entry.command === command));
  assert.equal(registeredCommandIds.filter((id) => id === command).length, 1);
  assert.match(extensionSource, /async function toggleRoutingEnabled/);
  assert.match(extensionSource, /const nextEnabled = !isModelPolicyEnabled\(policy\)/);
});

test("Control Center is activated, contributed, and registered", () => {
  const command = "aro-mgmt.openControlCenter";
  assert.ok(packageJson.activationEvents.includes(`onCommand:${command}`));
  assert.ok(packageJson.contributes.commands.some((entry) => entry.command === command));
  assert.equal(registeredCommandIds.filter((id) => id === command).length, 1);
  assert.match(extensionSource, /async function openControlCenter\(\)/);
  assert.match(extensionSource, /renderControlCenterDashboard/);
  assert.match(extensionSource, /dashboardAction/);
  assert.match(extensionSource, /refreshModelInventorySnapshot/);
  assert.match(extensionSource, /message\?\.type !== "openControl"/);
});

test("Routing settings use standard configuration and policy fallback semantics", () => {
  const configuration = packageJson.contributes.configuration;
  assert.equal(configuration.title, "Aro Management");
  assert.equal(configuration.properties["aro-mgmt.routing.enabled"].type, "boolean");
  assert.equal(configuration.properties["aro-mgmt.routing.enabled"].default, true);
  assert.equal(configuration.properties["aro-mgmt.routing.defaultScope"].default, "global");
  assert.deepEqual(
    configuration.properties["aro-mgmt.routing.defaultScope"].enum,
    ["global", "workspace"],
  );
  assert.match(extensionSource, /if \(globalPolicy\.enabled === undefined\)/);
  assert.match(extensionSource, /globalPolicy\.enabled = getRoutingEnabledSetting\(\)/);
  assert.match(extensionSource, /let activeTargetType[\s\S]*getRoutingDefaultScopeSetting\(\)/);
});

test("Agents view contributes concise Control Center, Routing Matrix, Insights, and refresh title actions", () => {
  const titleMenus = packageJson.contributes.menus["view/title"];
  const agentsMenus = titleMenus.filter((entry) =>
    entry.when === "view == aro-mgmt.agentManagement");
  assert.deepEqual(
    agentsMenus.map((entry) => entry.command),
    [
      "aro-mgmt.openControlCenter",
      "aro-mgmt.openModelSettings",
      "aro-mgmt.openRoutingInsights",
      "aro-mgmt.refreshAgentDiscovery",
    ],
  );
  for (const entry of agentsMenus) {
    assert.equal(entry.group, "navigation");
  }
});

test("Agent refresh updates the tree and open Agents panel", () => {
  assert.match(
    extensionSource,
    /vscode\.commands\.registerCommand\("aro-mgmt\.refreshAgentDiscovery"[\s\S]*?treeChanges\.fire\(\)[\s\S]*?agentCatalogState\?\.refresh\?\./,
  );
  assert.doesNotMatch(extensionSource, /const unavailable = new vscode\.TreeItem\(\s*"Agents unavailable"/);
});

test("every onCommand activation event has a registered command", () => {
  const unregistered = packageJson.activationEvents
    .filter((event) => event.startsWith("onCommand:"))
    .map((event) => event.slice("onCommand:".length))
    .filter((id) => !registeredCommandIds.includes(id));
  assert.deepEqual(unregistered, []);
});
