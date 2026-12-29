import test from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const extensionSource = readFileSync(
  fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
  "utf8",
);
const regressionHostSource = readFileSync(
  fileURLToPath(new URL("../src/host/regression.ts", import.meta.url)),
  "utf8",
);
const packageJson = JSON.parse(readFileSync(
  fileURLToPath(new URL("../package.json", import.meta.url)),
  "utf8",
));

test("deleted Specialist agent is no longer registered in chatAgents", () => {
  const chatAgents = packageJson.contributes.chatAgents ?? [];
  assert.equal(
    chatAgents.some((entry) => /SpecificationAndCodeReviewer\.agent\.md$/i.test(entry.path)),
    false,
  );
  assert.equal(existsSync("agents/SpecificationAndCodeReviewer.agent.md"), false);
});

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
  assert.match(regressionHostSource, /\["continueBatchAutomation", "continueBatch"\]\.includes\(/);
  assert.match(regressionHostSource, /runner\.continueBatchAutomation\(/);
});

test("regression run command routes batch rerun separately from Continue", () => {
  assert.match(regressionHostSource, /\["rerunBatchAutomation", "rerunBatch"\]\.includes\(/);
  assert.match(regressionHostSource, /runner\.rerunBatchAutomation\(/);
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
  assert.match(extensionSource, /refreshModelInventorySnapshot/);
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
