import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const manifest = require("../package.json");

test("Plus is an optional explicit Management command", async () => {
  assert.ok(manifest.contributes.commands.some(
    (entry) => entry.command === "aro-mgmt.openPlus",
  ));
  assert.ok(manifest.activationEvents.includes("onCommand:aro-mgmt.openPlus"));
  for (const command of [
    "aro-mgmt.openPlusHealth",
    "aro-mgmt.openPlusProposals",
    "aro-mgmt.openPlusCommandBoundary",
    "aro-mgmt.openPlusCompatibility",
    "aro-mgmt.openPlusReadiness",
    "aro-mgmt.openPlusFailureDisposition",
  ]) {
    assert.ok(manifest.contributes.commands.some((entry) => entry.command === command));
    assert.ok(manifest.activationEvents.includes(`onCommand:${command}`));
  }
  assert.equal(Object.hasOwn(manifest, "extensionDependencies"), false);

  const source = await readFile("src/extension.js", "utf8");
  const aroPlus = source.slice(
    source.indexOf('const aroPlus = sectionNode("Aro Plus"'),
    source.indexOf("if (initialTreeFillStartedAt", source.indexOf('const aroPlus = sectionNode("Aro Plus"')),
  );
  assert.match(aroPlus, /"Aro Plus".*"aro-mgmt\.openPlus"/s);
  assert.match(source, /return \[agentInventory,\s*marketplace,\s*modelPolicy,\s*operations,\s*aroPlus\]/);
  assert.match(source, /registerCommand\("aro-mgmt\.openPlus", openPlusPage\)/);
});

test("Management tree folders stay collapsed and page leaves stay non-collapsible", async () => {
  const source = await readFile("src/extension.js", "utf8");

  const sectionNodeStart = source.indexOf("const sectionNode =");
  const sectionNodeEnd = source.indexOf("const commandNode =", sectionNodeStart);
  const sectionNode = source.slice(sectionNodeStart, sectionNodeEnd);
  assert.match(sectionNode, /vscode\.TreeItemCollapsibleState\.Collapsed/);
  assert.doesNotMatch(sectionNode, /\.command\s*=|item\.command/);

  const statusNodeStart = source.indexOf("const statusNode =");
  const statusNodeEnd = source.indexOf("const sectionNode =", statusNodeStart);
  const statusNode = source.slice(statusNodeStart, statusNodeEnd);
  assert.match(statusNode, /vscode\.TreeItemCollapsibleState\.None/);

  const commandNodeStart = source.indexOf("const commandNode =", sectionNodeEnd);
  const commandNodeEnd = source.indexOf("const inventoryNode =", commandNodeStart);
  const commandNode = source.slice(commandNodeStart, commandNodeEnd);
  assert.match(commandNode, /item\.command\s*=\s*\{\s*command,\s*title\s*\}/);

  const aroPlusStart = source.indexOf('const aroPlus = sectionNode("Aro Plus"');
  const aroPlusEnd = source.indexOf("if (initialTreeFillStartedAt", aroPlusStart);
  const aroPlus = source.slice(aroPlusStart, aroPlusEnd);
  const operationsStart = source.indexOf('const operations = sectionNode("Operations"');
  const operationsEnd = source.indexOf("const aroPlus =", operationsStart);
  const operations = source.slice(operationsStart, operationsEnd);
  assert.doesNotMatch(operations, /Aro Plus|sectionNode\("Plus"/);
  assert.match(aroPlus, /sectionNode\("Aro Plus",\s*"sparkle",\s*\[/);
  const expectedPlusLeaves = [
    "Plus Overview",
    "Plus Health",
    "Plus Proposals",
    "Plus Command Boundary",
    "Plus Compatibility",
    "Plus Readiness",
    "Plus Failure Disposition",
  ];
  for (const label of expectedPlusLeaves) {
    assert.match(aroPlus, new RegExp(`commandNode\\("${label}"`));
  }
  assert.equal(
    (aroPlus.match(/commandNode\("/g) || []).length,
    expectedPlusLeaves.length,
  );
  assert.doesNotMatch(aroPlus, /commandNode\("Aro Plus",\s*"sparkle"/);
  assert.match(source, /return \[agentInventory,\s*marketplace,\s*modelPolicy,\s*operations,\s*aroPlus\]/);
});

test("Plus remains a leaf command and reuses the existing Plus panel", async () => {
  const extensionSource = await readFile("src/extension.js", "utf8");
  const plusSource = await readFile("src/plusPage.js", "utf8");

  assert.match(extensionSource, /commandNode\("Plus Overview",\s*"home",\s*"aro-mgmt\.openPlus",\s*"Open Plus Overview"\)/);
  assert.doesNotMatch(extensionSource.slice(
    extensionSource.indexOf('const operations = sectionNode("Operations"'),
    extensionSource.indexOf("if (initialTreeFillStartedAt",
      extensionSource.indexOf('const operations = sectionNode("Operations"')),
  ), /sectionNode\("Plus"[^]*commandNode\("Plus"[^]*aro-mgmt\.openPlus/);
  assert.match(plusSource, /if \(panel\) \{\s*panel\.reveal\(vscode\.ViewColumn\.Active\);\s*await refresh\(\);\s*return;/);
  assert.doesNotMatch(plusSource, /createWebviewPanel\([^]*createWebviewPanel/);
});

test("Plus discovery does not run during Management startup activation", async () => {
  const source = await readFile("src/extension.js", "utf8");
  const activation = source.slice(
    source.indexOf("async function activate"),
    source.indexOf("async function selectModelsForDisplay"),
  );
  assert.match(activation, /createPlusPage\(vscode,\s*context,\s*"overview"\)/);
  assert.doesNotMatch(activation, /readPlusIntegration|\.activate\(\)/);
});
