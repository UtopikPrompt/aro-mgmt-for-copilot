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
  assert.match(pageSource, /@state\(\) private status: EvolutionStatus = "all"/);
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
  for (const field of ["Source", "Evidence", "Reason", "review", "Destination"]) {
    assert.match(pageSource, new RegExp(field));
  }
  assert.match(pageSource, /approveProposal/);
  assert.match(pageSource, /dismissProposal/);
  assert.match(pageSource, /restoreProposal/);
  assert.match(pageSource, /nothing is published automatically/i);
});

test("real and development-sample approval chooses a scope and installs, except publication", () => {
  assert.match(hostSource, /showQuickPick\(/);
  assert.match(hostSource, /picked: true,\s*value: "workspace"/);
  assert.match(hostSource, /value: "user"/);
  assert.match(hostSource, /installEvolutionDefinition\(proposal, roots, scope\.value\)/);
  assert.match(hostSource, /developmentSample === true/);
  assert.match(hostSource, /proposal\.type === "Publication"/);
  assert.match(hostSource, /developmentSampleReviews\[id\] = "approved"/);
  assert.match(hostSource, /installEvolutionDefinition\(proposal, roots, scope\.value\)/);
  assert.doesNotMatch(
    fs.readFileSync("src/evolution-installation.ts", "utf8"),
    /developmentSample.*cannot write/i,
  );
});

test("Evolution leads with a concise user-facing summary before collapsed advanced details", () => {
  for (const label of [
    "Capability / workflow",
    "Use it when",
    "Expected outcome",
    "What changes",
    "Intended trigger or use",
    "Change summary",
  ]) {
    assert.match(pageSource, new RegExp(label));
  }
  assert.ok(
    pageSource.indexOf('class="review-summary"')
      < pageSource.indexOf('class="advanced-details"'),
  );
  assert.match(pageSource, /<details class="advanced-details">/);
  assert.match(pageSource, /<details class="raw-definition">/);
  assert.doesNotMatch(pageSource, /<details[^>]*\sopen(?:=|>|\s)/);
  assert.match(pageSource, /Current definition unavailable/);
  assert.match(pageSource, /Proposed definition unavailable/);
});

test("host-message contracts cover only supported review and draft actions", () => {
  for (const message of [
    "selectItem",
    "approveProposal",
    "dismissProposal",
    "restoreProposal",
    "closeDetail",
  ]) {
    assert.match(pageSource, new RegExp(`type: "${message}"`));
    assert.match(messageSource, new RegExp(`type: "${message}"`));
    assert.match(hostSource, new RegExp(`case "${message}"`));
  }
  assert.match(messageSource, /type: "previewUpstream"/);
  assert.match(hostSource, /case "previewUpstream"/);
  assert.doesNotMatch(pageSource, /previewUpstream/);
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

test("Evolution and shared controls keep narrow layouts within the viewport", () => {
  const sharedSource = fs.readFileSync("src/webviews/pages/shared.ts", "utf8");
  const pageComponentSource = fs.readFileSync(
    "src/webviews/components/aro-page.ts",
    "utf8",
  );
  const noticeSource = fs.readFileSync(
    "src/webviews/components/aro-status-notice.ts",
    "utf8",
  );
  const actionSource = fs.readFileSync(
    "src/webviews/components/aro-action-button.ts",
    "utf8",
  );
  const dialogSource = fs.readFileSync(
    "src/webviews/components/aro-dialog.ts",
    "utf8",
  );

  assert.match(pageSource, /@media \(max-width: 300px\)/);
  assert.match(pageSource, /\.proposal-list \{[\s\S]*?grid-template-columns: minmax\(0, 1fr\)/);
  assert.doesNotMatch(
    pageSource,
    /\.proposal-list \s*\{[^}]*repeat\(\s*2,\s*minmax/,
  );
  assert.match(pageSource, /\.card-heading \{ flex-direction: column; \}/);
  assert.match(pageSource, /\.card-actions \{ display: grid; grid-template-columns: 1fr; \}/);
  assert.match(pageSource, /\.dialog-header \{ flex-direction: column; \}/);
  assert.match(pageSource, /\.evolution-stats \{ grid-template-columns: 1fr; \}/);
  assert.match(sharedSource, /overflow-wrap: anywhere/);
  assert.match(sharedSource, /\.aro-topbar \{[\s\S]*flex-wrap: wrap/);
  assert.match(pageComponentSource, /min-width: 0/);
  assert.match(noticeSource, /overflow-wrap: anywhere/);
  assert.match(actionSource, /max-width: 100%/);
  assert.match(dialogSource, /width: min\(var\(--aro-dialog-width, 560px\), 100%\)/);
});

test("Evolution labels development samples, installs their approvals, and keeps review state ephemeral", () => {
  assert.match(pageSource, /Development-only sample fixture/);
  assert.match(pageSource, /not persisted/i);
  assert.match(pageSource, /npm run dev:clean/);
  assert.match(pageSource, /Sample · Dev only/);
  assert.doesNotMatch(pageSource, /Simulate approve|Simulate dismiss|Simulate restore/);
  assert.match(pageSource, />Approve</);
  assert.match(pageSource, />Dismiss</);
  assert.match(pageSource, />Restore</);
  assert.match(
    pageSource,
    /approval installs the proposed definition; review status is ephemeral/,
  );
  assert.match(
    pageSource,
    /Publication samples are review-only/,
  );
  assert.match(pageSource, /Capability fingerprint/);
  assert.match(pageSource, /Evidence privacy/);
  assert.doesNotMatch(pageSource, /previewUpstream/);
  assert.match(hostSource, /loadDevelopmentEvolutionSamples/);
  assert.match(hostSource, /development-only Evolution sample\. Real GitHub drafts are disabled/);
  assert.match(hostSource, /vscode\.ExtensionMode\.Development/);
  assert.match(hostSource, /developmentSampleReviews/);
  assert.match(hostSource, /uiState\.selectedId\?\.startsWith\("sample:"\)/);
});
