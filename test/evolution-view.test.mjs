import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const pageSource = fs.readFileSync("src/webviews/pages/evolution.ts", "utf8");
const hostSource = fs.readFileSync("src/extension.ts", "utf8");
const messageSource = fs.readFileSync("src/webviews/messages.ts", "utf8");

test("Evolution is the dashboard immediately after Agents in command order", () => {
  const commands = manifest.contributes.commands.map(({ command }) => command);
  assert.equal(
    commands.indexOf("aro-mgmt.openEvolution"),
    commands.indexOf("aro-mgmt.openAgentCatalog") + 1,
  );
  assert.match(pageSource, /this\.renderPage\("Aro Evolution"/);
  assert.match(pageSource, /Evolution dashboard summary/);
  assert.match(pageSource, /Proposal review dashboard/);
});

test("Evolution has search and category, type, and status review filters", () => {
  assert.match(pageSource, /type="search"/);
  assert.match(pageSource, /Proposal categories/);
  assert.match(pageSource, /All types/);
  assert.match(pageSource, /All statuses/);
  assert.match(pageSource, /Needs review/);
  assert.match(pageSource, /Marketplace/);
  assert.match(pageSource, /\["Agents", "Skills", "Publishing"\]/);
  assert.doesNotMatch(pageSource, /Requests/);
});

test("Evolution has no manual Agent or Skill creation controls or editor flow", () => {
  for (const forbidden of [
    "New agent",
    "New skill",
    "Create proposal",
    "newProposal",
    "seedProposal",
    "saveProposal",
    "editProposal",
    "renderEditor",
  ]) {
    assert.doesNotMatch(pageSource, new RegExp(forbidden));
    assert.doesNotMatch(messageSource, new RegExp(forbidden));
    assert.doesNotMatch(hostSource, new RegExp(`case "${forbidden}"`));
  }
});

test("New, Update, and Publication proposals have review semantics", () => {
  for (const kind of ["New", "Update", "Publication"]) {
    assert.match(pageSource, new RegExp(kind));
  }
  assert.doesNotMatch(pageSource, /\bImprove\b|Optimization/);
  for (const field of ["Source:", "Evidence:", "Reason", "review", "Destination"]) {
    assert.match(pageSource, new RegExp(field));
  }
  assert.match(pageSource, /approveProposal/);
  assert.match(pageSource, /dismissProposal/);
  assert.match(pageSource, /restoreProposal/);
  assert.match(pageSource, /nothing is published automatically/i);
});

test("host-message contracts cover only supported review and draft actions", () => {
  for (const message of [
    "selectItem",
    "approveProposal",
    "dismissProposal",
    "restoreProposal",
    "previewUpstream",
    "closeDetail",
  ]) {
    assert.match(pageSource, new RegExp(`type: "${message}"`));
    assert.match(messageSource, new RegExp(`type: "${message}"`));
    assert.match(hostSource, new RegExp(`case "${message}"`));
  }
});

test("Evolution reuses its existing host panel and persists the active category tab", () => {
  assert.match(hostSource, /if \(evolutionState\?\.panel\)/);
  assert.match(hostSource, /evolutionState\.panel\.reveal\(vscode\.ViewColumn\.Active\)/);
  assert.match(hostSource, /switchAroWorkbenchPage\([\s\S]*?"evolution"/);
  assert.match(hostSource, /showAroWorkbench\(\{[\s\S]*?page: "evolution"/);
  assert.match(hostSource, /"aro-mgmt\.evolution",\s*persistedUiState/);
  assert.match(pageSource, /this\.post\(\{ type: "setTab", tab \}\)/);
  assert.match(hostSource, /serializeProposalStore\(normalizedProposalState\.records\)/);
  assert.match(hostSource, /workspaceState\.update\(PROPOSAL_STORE_KEY, serializedProposalState\)/);
});

test("all Aro webviews route through the one shared workbench editor", () => {
  const tsSources = [
    fs.readFileSync("src/host/panels.ts", "utf8"),
    hostSource,
    fs.readFileSync("src/diagnostics-view.ts", "utf8"),
    fs.readFileSync("src/regression-view.ts", "utf8"),
    fs.readFileSync("src/regression-status-view.ts", "utf8"),
  ].join("\n");
  const directPanelCreations = tsSources.match(/window\.createWebviewPanel\(/g) ?? [];
  assert.equal(directPanelCreations.length, 1);
  assert.match(tsSources, /"aro-mgmt\.workbench"/);
  assert.match(tsSources, /replaceAroWorkbenchMessageListener/);
  assert.match(tsSources, /switchAroWorkbenchPage/);
});

test("Evolution exposes loading and empty/error-safe responsive states", () => {
  assert.match(pageSource, /aro-empty-state heading="No proposals match"/);
  assert.match(pageSource, /change the search or filters/i);
  assert.match(pageSource, /aro-status-notice tone="attention"/);
  assert.match(pageSource, /@media \(max-width: 700px\)/);
  assert.match(pageSource, /minmax\(0, 1fr\)/);
});

test("Evolution labels development samples and keeps their review actions ephemeral", () => {
  assert.match(pageSource, /Development-only sample fixture/);
  assert.match(pageSource, /not persisted/i);
  assert.match(pageSource, /npm run dev:clean/);
  assert.match(pageSource, /Sample · Dev only/);
  assert.match(pageSource, /Capability fingerprint:/);
  assert.match(pageSource, /Evidence privacy/);
  assert.match(pageSource, /\?disabled=\$\{developmentSample\}/);
  assert.match(hostSource, /loadDevelopmentEvolutionSamples/);
  assert.match(hostSource, /vscode\.ExtensionMode\.Development/);
  assert.match(hostSource, /developmentSampleReviews/);
  assert.match(hostSource, /uiState\.selectedId\?\.startsWith\("sample:"\)/);
});
