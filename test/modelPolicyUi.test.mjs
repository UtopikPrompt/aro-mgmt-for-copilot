import assert from "node:assert/strict";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  symlinkSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { tmpdir } from "node:os";
import { join } from "node:path";

const require = createRequire(import.meta.url);
const {
  matchesCapabilityCreditBounds,
  matchesCapabilityFacets,
  parseCapabilityCreditBounds,
  resolveModelCostProfile,
  resolveAgentClassification,
  getAgentDomain,
  getAgentDisplayName,
  parseAgentName,
  getAgents,
} = require("../src/agentManager.js");
const {
  describeDomainEvidence,
  summarizeModelEvidence,
} = require("../src/domainScore.js");
const {
  ARO_PROVENANCE,
  getAroProvenanceIcon,
  renderAroProvenanceIcon,
} = require("../src/webviewTheme.js");
const { collectDiagnostics } = require("../src/diagnostics.js");
const { aggregateAroHealth } = require("../src/healthStatus.js");

test("Agent discovery tolerates null and partial workspace folders", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-workspace-folders-"));
  const validRoot = join(tempRoot, "valid");
  const validAgentsDirectory = join(validRoot, ".github", "agents");
  const copilotHome = join(tempRoot, "copilot");
  mkdirSync(validAgentsDirectory, { recursive: true });
  writeFileSync(
    join(validAgentsDirectory, "ValidRoot.agent.md"),
    "---\nname: Valid Root\nmodelPolicyDomain: Architecture\n---\n",
  );

  try {
    const workspaceFolders = [
      null,
      {},
      { uri: null },
      { uri: {} },
      { uri: { fsPath: "" } },
      { uri: { fsPath: validRoot } },
    ];
    const vscode = {
      extensions: {
        all: [],
        getExtension: () => undefined,
      },
      workspace: { workspaceFolders },
    };

    let agents;
    assert.doesNotThrow(() => {
      agents = getAgents(vscode, copilotHome);
    });
    assert.ok(agents.some((agent) => agent.id === "ValidRoot"));

    vscode.workspace.workspaceFolders = null;
    assert.doesNotThrow(() => {
      getAgents(vscode, copilotHome);
    });
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("Agent discovery sorts null domains without throwing", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-null-domains-"));
  const workspaceRoot = join(tempRoot, "workspace");
  const agentsDirectory = join(workspaceRoot, ".github", "agents");
  const copilotHome = join(tempRoot, "copilot");
  mkdirSync(agentsDirectory, { recursive: true });
  writeFileSync(
    join(agentsDirectory, "Zulu.agent.md"),
    "---\nname: Zulu\n---\n",
  );
  writeFileSync(
    join(agentsDirectory, "Alpha.agent.md"),
    "---\nname: Alpha\n---\n",
  );

  try {
    const vscode = {
      extensions: {
        all: [],
        getExtension: () => undefined,
      },
      workspace: {
        workspaceFolders: [{ uri: { fsPath: workspaceRoot } }],
      },
    };

    let agents;
    assert.doesNotThrow(() => {
      agents = getAgents(vscode, copilotHome);
    });
    assert.equal(agents.filter((agent) => agent.domain === null).length, 2);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("Agent discovery keeps manifest and disk-only agents exposure unverified", () => {
  const extensionPath = fileURLToPath(new URL("..", import.meta.url));
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-agent-exposure-"));
  const copilotHome = join(tempRoot, "copilot");
  mkdirSync(join(copilotHome, "agents"), { recursive: true });
  writeFileSync(
    join(copilotHome, "agents", "DiskOnly.agent.md"),
    "---\nname: Disk Only\n---\n",
  );
  const vscode = {
    extensions: {
      all: [{
        id: "tests.chat-participants",
        extensionPath,
        packageJSON: {
          name: "tests-chat-participants",
          contributes: {
            chatParticipants: [{ path: "./agents/PreflightJudge.agent.md" }],
            chatAgents: [{ path: "./package.json" }],
          },
        },
      }],
      getExtension: () => undefined,
    },
    workspace: { workspaceFolders: [] },
  };

  try {
    const agents = getAgents(vscode, copilotHome);
    for (const id of ["PreflightJudge", "package.json", "DiskOnly"]) {
      const agent = agents.find((candidate) => candidate.id === id);
      assert.ok(agent, `missing discovered agent ${id}`);
      assert.equal(agent.runtimeIdentityAvailable, false);
      assert.equal(agent.runtimeExposed, false);
      assert.equal(agent.runtimeExposureState, "unverified");
      assert.equal(agent.runtimeExposureEvidence, null);
    }
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("Agent discovery skips missing contributions and recovers on refresh", () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-agent-missing-"));
  const extensionPath = join(tempRoot, "missing-contribution-extension");
  const copilotHome = join(tempRoot, "copilot");
  const validFile = join(extensionPath, "agents", "ValidAgent.agent.md");
  const missingFile = join(extensionPath, "agents", "DeletedAgent.agent.md");
  mkdirSync(join(extensionPath, "agents"), { recursive: true });
  mkdirSync(join(copilotHome, "agents"), { recursive: true });
  writeFileSync(
    validFile,
    "---\nname: \"Valid Agent\"\nmodelPolicyDomain: Architecture\n---\n",
  );

  try {
    symlinkSync(
      join(copilotHome, "agents", "RenamedAgent.agent.md"),
      join(copilotHome, "agents", "StaleAgent.agent.md"),
    );
    const vscode = {
      extensions: {
        all: [{
          id: "tests.stale-contribution",
          extensionPath,
          isActive: true,
          packageJSON: {
            name: "tests-stale-contribution",
            contributes: {
              chatAgents: [
                { path: "./agents/DeletedAgent.agent.md" },
                { path: "./agents/ValidAgent.agent.md" },
              ],
            },
          },
        }],
        getExtension: () => undefined,
      },
      workspace: { workspaceFolders: [] },
      lm: { tools: [] },
    };

    let agents;
    assert.doesNotThrow(() => {
      agents = getAgents(vscode, copilotHome);
    });
    assert.ok(agents.some((agent) => agent.id === "ValidAgent"));
    assert.ok(!agents.some((agent) => agent.id === "DeletedAgent"));
    assert.ok(!agents.some((agent) => agent.id === "StaleAgent"));

    writeFileSync(
      missingFile,
      "---\nname: \"Deleted Agent Restored\"\nmodelPolicyDomain: Code\n---\n",
    );
    const refreshed = getAgents(vscode, copilotHome);
    assert.ok(refreshed.some((agent) => agent.id === "DeletedAgent"));
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("Agent names and domains tolerate missing, empty, and malformed values", () => {
  assert.equal(parseAgentName(null, "Fallback"), "Fallback");
  assert.equal(parseAgentName("", "Fallback"), "Fallback");
  assert.equal(parseAgentName("---\nname:\n---\n", "Fallback"), "Fallback");
  assert.equal(parseAgentName("---\nname: ''\n---\n", "Fallback"), "Fallback");
  assert.equal(parseAgentName("---\nname: \"Valid Name\"\n---\n", "Fallback"), "Valid Name");
  assert.equal(getAgentDisplayName(null, "FallbackId"), "FallbackId");
  assert.equal(getAgentDisplayName("", "FallbackId"), "FallbackId");
  assert.equal(getAgentDisplayName("  ", "FallbackId"), "FallbackId");
  assert.equal(getAgentDisplayName({}, "FallbackId"), "FallbackId");
  assert.equal(getAgentDisplayName("  Valid Name  ", "FallbackId"), "Valid Name");

  assert.equal(getAgentDomain("Broken", null), null);
  assert.equal(getAgentDomain("Broken", ""), null);
  assert.equal(getAgentDomain("Broken", "---\nmodelPolicyDomain:\n---\n"), null);
  assert.equal(getAgentDomain("Broken", "---\nmodelPolicyDomain: UnknownDomain\n---\n"), null);
  assert.equal(getAgentDomain("Broken", "---\nmodelPolicyDomain: Architecture\n---\n"), "Architecture");
});

test("Shared provenance icons are compact, labeled, and icon-only by default", () => {
  assert.deepEqual(
    Object.fromEntries(Object.entries(ARO_PROVENANCE).map(([key, value]) => [key, value.icon])),
    {
      "aro-set-last": "✦",
      "user-set-last": "✎",
      inherited: "↳",
      "live-detected": "◉",
      "user-confirmed": "✓",
    },
  );
  const icon = renderAroProvenanceIcon("aro-set-last", {
    escapeHtml: (value) => String(value),
  });
  assert.match(icon, /role="img"/);
  assert.match(icon, /aria-label="Set automatically by Aro"/);
  assert.match(icon, /title="Set automatically by Aro"/);
  assert.match(icon, />✦<\/span>/);
  assert.doesNotMatch(icon, /aria-hidden="true">/);
  assert.equal(getAroProvenanceIcon("user-set-last"), "✎");
  assert.equal(getAroProvenanceIcon("inherited"), "↳");
  assert.equal(getAroProvenanceIcon("live-detected"), "◉");
  assert.equal(getAroProvenanceIcon("user-confirmed"), "✓");
});

test("Diagnostics uses the shared live/detected provenance icon", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/diagnostics.js", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(source, /◉/);
  assert.match(source, /getAroProvenanceIcon\("live-detected"\)/);

  const vscode = {
    version: "1.111.0",
    env: { appName: "Visual Studio Code", remoteName: null },
    extensions: {
      getExtension: () => ({
        isActive: true,
        packageJSON: {
          version: "0.1.14",
          contributes: { chatAgents: [{ path: "agents/Aro.agent.md" }], chatSkills: [{ path: "skills/Aro.skill.md" }] },
        },
      }),
    },
    workspace: { workspaceFolders: [] },
  };
  const text = collectDiagnostics(vscode);
  const liveDetectedIcon = getAroProvenanceIcon("live-detected");
  assert.match(text, /GitHub\.copilot-chat: detected/);
  assert.match(text, /Aro Agents native plugin: Unknown/);
});

test("Diagnostics tolerates null and malformed workspace folders", () => {
  const vscode = {
    version: "1.111.0",
    env: { appName: "Visual Studio Code", remoteName: null },
    extensions: { getExtension: () => undefined },
    workspace: { workspaceFolders: [null, {}, { name: "Partial", uri: null }] },
  };
  assert.doesNotThrow(() => collectDiagnostics(vscode));
  const text = collectDiagnostics(vscode);
  assert.match(text, /Workspace folders: 3/);
  assert.match(text, /Partial: unknown/);

  vscode.workspace.workspaceFolders = null;
  assert.doesNotThrow(() => collectDiagnostics(vscode));
});

test("Workspace policy and key helpers guard partial workspace folder entries", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(source, /function getWorkspaceModelPolicyFilePath\(\) \{\s+const folders = Array\.isArray\(vscode\.workspace\?\.\s*workspaceFolders\)/);
  assert.match(source, /const workspaceUri = folders\[0\]\?\.uri/);
  assert.match(source, /function getWorkspaceKey\(\) \{\s+const folders = Array\.isArray\(vscode\.workspace\?\.\s*workspaceFolders\)/);
  assert.match(source, /const root = folders\[0\]\?\.uri\?\.\s*fsPath/);
});

test("Agent view and webview use the Agents label", () => {
  const packageJson = JSON.parse(readFileSync(
    fileURLToPath(new URL("../package.json", import.meta.url)),
    "utf8",
  ));
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const view = packageJson.contributes.views["aro-mgmt"]
    .find((entry) => entry.id === "aro-mgmt.agentManagement");
  assert.equal(view.name, "Agents");
  assert.match(source, /"aro-mgmt.agentCatalog",\s*"Agents"/);
  assert.doesNotMatch(source, /"aro-mgmt.agentCatalog",\s*"Agent"/);
});

test("Agent page merges domain classification and routing preference controls", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openAgentCatalog");
  const end = source.indexOf("async function openMissingAgentRequests", start);
  assert.ok(start >= 0 && end > start);
  const agent = source.slice(start, end);

  assert.match(agent, /"Agents"/);
  assert.match(agent, /<h1>Agents<\/h1>/);
  assert.match(agent, /classifiedAgents = applyAgentCatalog\(discoverHostAgents\(\)\)/);
  assert.doesNotMatch(agent, /canonicalId !== "aro"|runtimeId !== "aro"|name !== "aro"|id !== "aro"/);
  assert.match(agent, /<th>Agent<\/th>/);
  assert.match(agent, /<th>Domain<\/th>/);
  assert.match(agent, /<th>Save<\/th>/);
  assert.match(agent, /<th>Clear<\/th>/);
  assert.match(agent, /data-domain-change/);
  assert.match(agent, /data-save/);
  assert.match(agent, /data-clear/);
  assert.match(agent, /renderAroProvenanceIcon\(provenanceKind/);
  assert.match(agent, /groupAgentsByProvider\(visibleAgents\)/);
  assert.match(agent, /agent-provider-group/);
  assert.match(agent, /readOnly \? "disabled" : ""/);
  assert.match(agent, /readOnly \|\| !domain \? "disabled" : ""/);
  assert.doesNotMatch(agent, /data-agent-preference|data-routing-preference|Host-managed/);
  assert.doesNotMatch(agent, /Read-only routing|Show Aro in Agent Catalog|toggleAroVisibility/);
  assert.doesNotMatch(agent, /<th>Set last by<\/th>|<th>Evidence<\/th>|<th>Actions<\/th>/);
  assert.doesNotMatch(source, /const inventoryNode|"Classification"/);
});

test("Agent names open definitions independently of edit status and no separate open column remains", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openAgentCatalog");
  const end = source.indexOf("async function openMissingAgentRequests", start);
  assert.ok(start >= 0 && end > start);
  const agentPage = source.slice(start, end);

  assert.match(agentPage, /<button class="agent-name-button" type="button" data-open-definition/);
  assert.match(agentPage, /title="Open definition"/);
  assert.match(agentPage, /aria-label="Open definition for \$\{escapeHtml\(agent\.name\)\}"/);
  assert.doesNotMatch(agentPage, /<th>Open<\/th>/);
  assert.doesNotMatch(agentPage, /<td><div class="row-action">.*open/);
  assert.doesNotMatch(agentPage, /const openButton|const openIcon/);
  assert.match(agentPage, /type: "openAgentDefinition"/);

  assert.match(source, /async function openAgentDefinition\(agent\)/);
  assert.match(source, /vscode\.Uri\.file\(agent\.filePath\)/);
  assert.match(source, /vscode\.workspace\.openTextDocument/);
  assert.match(source, /vscode\.window\.showTextDocument\(document, \{ preview: true \}\)/);
  assert.match(source, /vscode\.commands\.registerCommand\("aro-mgmt\.showAgentContent", async \(item\) => \{/);
  assert.match(agentPage, /if \(message\.type === "openAgentDefinition"\)/);
  assert.match(agentPage, /discoverHostAgents\(\)\.find\(\(candidate\) => candidate\.id === message\.id\)/);
});

test("Agent table prioritizes agent names while keeping domain and adjacent actions usable", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openAgentCatalog");
  const end = source.indexOf("async function openMissingAgentRequests", start);
  assert.ok(start >= 0 && end > start);
  const agentPage = source.slice(start, end);

  assert.match(agentPage, /\.classification-table \{ width: 100%; table-layout: fixed;/);
  assert.match(agentPage, /\.classification-table th:nth-child\(1\) \{ width: 55%; \}/);
  assert.match(agentPage, /\.classification-table th:nth-child\(2\) \{ width: 33%; \}/);
  assert.match(agentPage, /\.classification-table th:nth-child\(3\), \.classification-table th:nth-child\(4\) \{ width: 6%;/);
  assert.match(agentPage, /\.domain-control select \{ min-width: 180px; max-width: 100%; \}/);
  assert.match(agentPage, /\.classification-table td:nth-child\(3\), \.classification-table td:nth-child\(4\) \{ padding-inline: 2px;/);
  assert.match(agentPage, /const provenanceSlot = `<span class="domain-provenance-slot"[^>]*>\$\{provenanceIcon\}<\/span>`/);
  assert.match(agentPage, /\$\{provenanceSlot\}/);
  assert.match(agentPage, /\.domain-control \.domain-provenance-slot \{[^}]*flex: 0 0 calc\(1\.25em \+ 4px\);[^}]*width: calc\(1\.25em \+ 4px\);[^}]*height: 1\.25em;/);
  assert.match(agentPage, /groupAgentsByProvider\(visibleAgents\)/);
  assert.match(agentPage, /<button class="agent-name-button" type="button" data-open-definition/);
});

test("Routing Matrix stages routing enablement and scopes reset drafts explicitly", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /draftForScope\(targetType\)/);
  assert.match(source, /enabled: policy\.enabled !== false/);
  assert.match(source, /enabled: workspaceFileState\.document\.enabled/);
  assert.match(source, /candidateOrder: normalizeCandidateOrders\(policy\.candidateOrder\)/);
  assert.match(source, /candidateOrder: normalizeCandidateOrders\(workspace\.candidateOrder\)/);
  assert.match(source, /JSON\.stringify\(draft\.candidateOrder\)[\s\S]*JSON\.stringify\(saved\.candidateOrder\)/);
  assert.match(source, /effectiveDraftCandidateOrder/);
  assert.match(source, /scopeDrafts\.delete\(currentScopeKey\(\)\)/);
  assert.match(source, /<button class="action" id="reset">Reset<\/button>/);
  assert.match(source, /<button class="action primary" id="save"/);
  const routingEnabledStart = source.indexOf('if (message?.type === "setRoutingEnabled")');
  const routingEnabledEnd = source.indexOf('if (timingEnabled && message?.type === "renderReady")', routingEnabledStart);
  assert.ok(routingEnabledStart >= 0 && routingEnabledEnd > routingEnabledStart);
  const routingEnabledHandler = source.slice(routingEnabledStart, routingEnabledEnd);
  assert.doesNotMatch(routingEnabledHandler, /globalState\.update|fs\.writeFileSync/);
  assert.match(source, /getRoutingEnabledSetting\(\)/);
  assert.match(source, /getRoutingDefaultScopeSetting\(\)/);
  assert.match(source, /renderRoutingMatrixControl\(\{/);
});

test("Agent page uses frontmatter modelPolicyDomain as the only read-only rule", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openAgentCatalog");
  const end = source.indexOf("async function openMissingAgentRequests", start);
  assert.ok(start >= 0 && end > start);
  const classification = source.slice(start, end);

  assert.match(classification, /<h1>Agents<\/h1>/);
  assert.match(classification, /<th>Agent<\/th>/);
  assert.match(classification, /<th>Domain<\/th>/);
  assert.match(classification, /<th>Save<\/th>/);
  assert.match(classification, /<th>Clear<\/th>/);
  assert.match(classification, /<button class="agent-name-button" type="button" data-open-definition/);
  const agentHeader = classification.indexOf("<th>Agent</th>");
  const domainHeader = classification.indexOf("<th>Domain</th>");
  const saveHeader = classification.indexOf("<th>Save</th>");
  const clearHeader = classification.indexOf("<th>Clear</th>");
  assert.ok(agentHeader >= 0 && agentHeader < domainHeader);
  assert.ok(domainHeader < saveHeader);
  assert.ok(saveHeader < clearHeader);
  assert.doesNotMatch(classification, /Set last by|Evidence|Classifier settings|override|needs review|for review|agent-provenance-group/);
  assert.match(classification, /<select data-domain-change/);
  assert.match(classification, /title="Save"/);
  assert.match(classification, /title="Clear"/);
  assert.match(classification, /class="icon-glyph"/);
  assert.match(classification, /saveIcon = `<svg[\s\S]*?M2\.5 2\.5h9l2 2v9h-11z[\s\S]*?M5 13\.5v-5h6v5[\s\S]*?<\/svg>`/);
  assert.match(classification, /broomIcon = `<svg[\s\S]*?m14 2-7 7[\s\S]*?m9 7 3 3-5 5-4-4z[\s\S]*?M2\.5 14\.5h5[\s\S]*?<\/svg>`/);
  assert.match(classification, /title="Save" aria-label="Save domain assignment for \$\{escapeHtml\(agent\.name\)\}"/);
  assert.match(classification, /title="Clear" aria-label="Clear domain assignment for \$\{escapeHtml\(agent\.name\)\}"/);
  assert.doesNotMatch(classification, /eraser|m7\.5 2\.5-5\.5 5\.5|trash/i);
  assert.match(classification, /groupAgentsByProvider\(visibleAgents\)/);
  assert.match(classification, /escapeHtml\(providerGroup\.sourceType\)\}: \$\{escapeHtml\(providerGroup\.name\)\}/);
  assert.match(classification, /<details class="agent-provider-group"/);
  assert.match(classification, /hasAgentSourceModelPolicyDomain\(agent\.source\)/);
  assert.match(classification, /readOnly \? "disabled" : ""/);
  assert.match(classification, /readOnly \|\| !domain \? "disabled" : ""/);
  assert.match(classification, /classifiedAgents = applyAgentCatalog\(discoverHostAgents\(\)\)/);
  assert.match(source, /if \(hasAgentSourceModelPolicyDomain\(agent\.source\)\)/);
  assert.match(source, /This agent is read-only because modelPolicyDomain is declared in frontmatter/);
  assert.doesNotMatch(classification, /providerGroup\.name === "Aro Management for Copilot"|agent\.provider === "Aro Management for Copilot"|agent\.plugin === "aro-agents"|agent\.marketplace === "aro-agents"/);
  assert.doesNotMatch(classification, /id !== "aro"|canonicalId !== "aro"|runtimeId !== "aro"|name !== "aro"/);
  assert.match(classification, /renderAroProvenanceIcon\(provenanceKind, \{ escapeHtml \}\)/);
  assert.match(classification, /@media \(max-width: 760px\)/);
  assert.match(classification, /\.classification-table \{ display: block; \}/);
  assert.doesNotMatch(classification, /<th>Status \/ confidence<\/th>/);
  assert.doesNotMatch(classification, /Aro-set|User-set|Inherited<\/summary>/);
  assert.doesNotMatch(classification, /Read-only routing|Show Aro in Agent Catalog|toggleAroVisibility/);
});

test("Frontmatter modelPolicyDomain is fixed and overrides stale catalog guesses", () => {
  const staleHumanClassification = {
    status: "human-verified",
    method: "human",
    domain: "Product",
  };
  const resolved = resolveAgentClassification({
    catalogEntry: {
      domain: "Product",
      modelPolicyDomain: "Product",
      classification: staleHumanClassification,
    },
    declaredDomain: "Architecture",
  });
  assert.equal(resolved.status, "declared-verified");
  assert.equal(resolved.domain, "Architecture");
  assert.equal(resolved.method, "declared");

  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(source, /const domain = isVerifiedAgentClassification\(classification\)[\s\S]*?classification\.domain/);
  assert.match(source, /AGENT_CATALOG_CLASSIFIER_MODEL_KEY,\s*\n\s*""/);
  assert.match(source, /if \(!configuredModelId\)/);
  assert.match(source, /void scheduleAutomaticAgentClassification\(\{\s*\n\s*inventoryModels: availableModels/);
});

test("Installed copies without frontmatter show no domain unless a persisted record exists", () => {
  const pmeSource = [
    "---",
    "target: github-copilot",
    'name: "Aro · Product Modernization Expert"',
    "---",
  ].join("\n");
  assert.equal(getAgentDomain("ProductModernizationExpert", pmeSource), null);

  const unresolved = resolveAgentClassification({
    catalogEntry: {
      domain: "Architecture",
      modelPolicyDomain: "Architecture",
      classification: null,
    },
    declaredDomain: null,
  });
  assert.equal(unresolved.status, "unknown");
  assert.equal(unresolved.domain, undefined);

  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(extensionSource, /<option value="">No domain assigned<\/option>/);
  assert.doesNotMatch(extensionSource, /classification\.domain[\s\S]*resolveModelPolicyDomain\(agent\.domain\)/);
  assert.doesNotMatch(extensionSource, /entry && typeof entry\.domain === "string"/);
  assert.doesNotMatch(extensionSource, /classification\.domain[\s\S]*resolveModelPolicyDomain\(entry\.domain\)/);
});

test("Aro can fill only missing agent domain assignments through the existing setting flow", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.equal(getAgentDomain(
    "AgentOptimizer",
    "---\ntarget: github-copilot\nname: Agent Optimizer\n---\n",
  ), null);
  assert.equal(getAgentDomain(
    "DiagramSpecialist",
    "---\ntarget: github-copilot\nmodelPolicyDomain: Architecture\n---\n",
  ), "Architecture");
  assert.match(source, /setAgentClassification\(agent\.id, canonical, \{\s+source: "automatic",\s+method: "auto"/);
  assert.doesNotMatch(source, /resolveModelPolicyDomain\(agent\.domain\)/);
  assert.doesNotMatch(source, /resolveModelPolicyDomain\(target\.domain\)/);
  assert.doesNotMatch(source, /resolveModelPolicyDomain\(entry\.domain\)/);
  assert.match(source, /const domain = isVerifiedAgentClassification\(classification\)[\s\S]*?classification\.domain/);
  assert.match(source, /hasAgentSourceModelPolicyDomain\(agent\.source\)/);
  assert.match(source, /status: "auto-verified"/);
  assert.match(source, /method: "auto"/);
  assert.match(source, /source: "automatic"/);
  assert.doesNotMatch(source, /Domain assignment set by Aro|aro-catalog|override/i);
});

test("Agent domains have no inherited or live-inventory provenance setters", () => {
  const agentSource = readFileSync(
    fileURLToPath(new URL("../src/agentManager.js", import.meta.url)),
    "utf8",
  );
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(agentSource, /declared-verified[\s\S]*?inherited|setLastBy[\s\S]*?inherited/);
  assert.doesNotMatch(extensionSource, /classification\.setLastBy === "inherited"|: "live-detected";\s*\n\s*:?const provenanceIcon/);
  assert.match(extensionSource, /classification\.setLastBy === "user"/);
  assert.match(extensionSource, /classification\.setLastBy === "aro"/);
});

test("Aro overall health is exposed in the VS Code status bar with inventory evidence", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const healthSource = readFileSync(
    fileURLToPath(new URL("../src/healthStatus.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /createStatusBarItem\(\s*"aro-mgmt\.modelInventory",\s*vscode\.StatusBarAlignment\.Right,\s*1000000/);
  assert.match(source, /modelInventoryStatusBar\.command = "aro-mgmt\.openControlCenter"/);
  assert.match(source, /const aroStatusIcon = "\$\(aro-logo\)"/);
  assert.match(healthSource, /return "Healthy"/);
  assert.match(healthSource, /return "Degraded"/);
  assert.match(healthSource, /return "Checking"/);
  assert.match(healthSource, /return "Setup"/);
  assert.match(healthSource, /return "Unknown"/);
  assert.match(source, /accessibilityInformation[\s\S]*Aro Health:/);
  assert.match(source, /\$\{aroStatusIcon\} \${healthState}/);
  assert.match(source, /formatModelInventoryAge/);
  assert.match(source, /modelCount.*providerCount/);
  assert.match(source, /Terminal refresh:/);
  assert.match(source, /Inventory: (?:checking|fallback|stale|live|rejected|unavailable|unknown)/);
  assert.match(source, /\[Open Aro Health\]\(command:aro-mgmt\.openRoutingHealth\)/);
  assert.match(source, /\[Open Control Center\]\(command:aro-mgmt\.openControlCenter\)/);
  assert.match(source, /\[Refresh inventory\]\(command:aro-mgmt\.refreshModelInventory\)/);
  assert.match(source, /vscode\.commands\.registerCommand\("aro-mgmt\.refreshModelInventory"/);
  assert.match(source, /modelInventorySettlementChanges\.event\(updateModelInventoryStatusBar\)/);
});

test("Aro health aggregation reports Healthy, Degraded, Checking, Setup, and Unknown behavior", () => {
  const liveInventory = {
    inventoryStatus: "cached-fresh",
    modelsSource: "live",
    models: [{ vendor: "provider", id: "model" }],
  };
  const enabled = {
    copilotPresent: true,
    copilotActive: true,
    pluginSupport: "enabled",
    routingEnabled: true,
  };

  assert.equal(aggregateAroHealth({ ...enabled, inventory: liveInventory }), "Healthy");
  assert.equal(aggregateAroHealth({
    ...enabled,
    inventory: liveInventory,
    routingEnabled: false,
  }), "Degraded");
  assert.equal(aggregateAroHealth({
    ...enabled,
    inventory: liveInventory,
    inventoryState: "SUCCEEDED",
    activeGeneration: { state: "ACTIVE" },
  }), "Checking");
  assert.equal(aggregateAroHealth({
    ...enabled,
    inventory: { inventoryStatus: "pending" },
  }), "Checking");
  assert.equal(aggregateAroHealth({
    ...enabled,
    copilotPresent: false,
    inventory: liveInventory,
  }), "Setup");
  assert.equal(aggregateAroHealth({
    ...enabled,
    copilotActive: false,
    inventory: liveInventory,
  }), "Setup");
  assert.equal(aggregateAroHealth({
    ...enabled,
    pluginSupport: "disabled",
    inventory: liveInventory,
  }), "Setup");
  assert.equal(aggregateAroHealth({
    ...enabled,
    pluginSupport: "unknown",
    inventory: liveInventory,
  }), "Unknown");
  assert.equal(aggregateAroHealth({
    ...enabled,
    inventory: { inventoryStatus: "unavailable" },
  }), "Degraded");
});

test("Aro health aggregation treats normal saved fallback and missing plugin support conservatively", () => {
  const base = {
    copilotPresent: true,
    copilotActive: true,
    pluginSupport: "enabled",
    routingEnabled: true,
  };
  const savedFallback = {
    inventoryStatus: "cached-fresh",
    modelsSource: "identity-snapshot",
    models: [{ vendor: "provider", id: "configured" }],
  };
  const rejectedRefresh = {
    inventoryStatus: "cached-fresh",
    modelsSource: "identity-snapshot",
    models: [{ vendor: "provider", id: "configured" }],
  };

  assert.equal(aggregateAroHealth({ ...base, inventory: savedFallback }), "Degraded");
  assert.equal(aggregateAroHealth({
    ...base,
    inventory: rejectedRefresh,
    terminalGeneration: { state: "REJECTED" },
  }), "Degraded");
  assert.equal(aggregateAroHealth({
    ...base,
    pluginSupport: null,
    inventory: savedFallback,
  }), "Unknown");
  assert.equal(aggregateAroHealth({
    ...base,
    pluginSupport: undefined,
    inventory: savedFallback,
  }), "Unknown");
});

test("Status bar tooltip always includes model and provider counts, including zero counts", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /\$\{modelCount\} model\$\{modelCount === 1 \? "" : "s"\} · \$\{providerCount\} provider/);
  assert.match(source, /\$\{aroStatusIcon\} \$\{healthState\}/);
});

test("Status bar tooltip exposes stale snapshot evidence", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /cached-stale/);
  assert.match(source, /Inventory: stale/);
  assert.match(source, /Last checked:/);
  assert.match(source, /formatModelInventoryAge\(snapshotAge\)/);
});

test("Status bar tooltip exposes fallback evidence after a rejected live refresh with saved inventory", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /terminalModelInventoryGeneration\?\.state === "REJECTED"/);
  assert.match(source, /Inventory: fallback/);
  assert.match(source, /Terminal refresh: \${refreshState}/);
});

test("Status bar tooltip distinguishes rejected refresh from unavailable inventory", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /terminalModelInventoryGeneration\?\.state === "REJECTED"/);
  assert.match(source, /Inventory: rejected/);
  assert.match(source, /Inventory: unavailable/);
  assert.match(source, /\[Refresh inventory\]\(command:aro-mgmt\.refreshModelInventory\)/);
});

test("Routing Matrix navigation refreshes absent or stale inventory once and preserves cached inventory", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /refreshInventoryIfNeeded: async \(\) => \{/);
  assert.match(source, /if \(isLiveModelInventory\(inventory\)\) return false;/);
  assert.match(source, /if \(terminalModelInventoryGeneration\?\.state === "REJECTED"\) return false;/);
  assert.match(source, /else if \(requestedSection === "matrix"\) \{\s+await modelSettingsState\.refreshInventoryIfNeeded\?\.\(\);/);
  assert.match(source, /else if \(requestedSection === "matrix"\) \{\s+void modelSettingsState\.refreshInventoryIfNeeded\?\.\(\);/);
  assert.match(source, /if \(activeModelInventoryGeneration\) \{\s+return waitForModelPolicyInventory/);
  assert.match(source, /activationModelInventoryRefreshPromise\s*=\s*refreshModelInventorySnapshot\(\)[\s\S]*?Startup model inventory refresh failed/);
  assert.match(source, /let modelInventoryStatus = "idle"/);
  assert.match(source, /id="refresh-routing-models"/);
  assert.match(
    source,
    /message\.type === "refreshModels"[\s\S]*?refreshModelInventory\(\{ force: true, explicitRefresh: true \}\)/,
  );
});

test("Routing Matrix preserves cached ranks and scores while live inventory is loading", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /ROUTING_MATRIX_CACHE_KEY/);
  assert.match(source, /readRoutingMatrixCache\(/);
  assert.match(source, /createRoutingMatrixCache\(domainRankings\)/);
  assert.match(source, /const cachedRanking = modelInventoryStatus !== "loaded"/);
  assert.match(source, /rank: cached\.rank[\s\S]*rankOf: cached\.rankOf[\s\S]*rankReason: cached\.rankReason/);
  assert.match(source, /modelInventoryStatus === "loaded" && modelInventorySource === "live"/);
  assert.doesNotMatch(source, /domainRankings\.set\(domain, ranking\.candidates\)[\s\S]*?const rankedCandidates = ranking\.candidates/);
});

test("Unavailable model inventory uses Warning presentation and preserves Refresh inventory behavior", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const inventoryMessage =");
  const end = source.indexOf("const capabilityDomainOptions", start);
  assert.ok(start >= 0 && end > start);
  const inventoryMessage = source.slice(start, end);

  assert.match(inventoryMessage, /modelInventoryStatus === "error"/);
  assert.match(
    inventoryMessage,
    /compact-status compact-status-warning" role="alert" aria-label="Model inventory unavailable"[\s\S]*<\/span>Warning<\/span>/,
  );
  assert.doesNotMatch(inventoryMessage, /compact-status-error|<\/span>Error<\/span>/);
  assert.match(source, /\.compact-status-warning \{ color: var\(--vscode-editorWarning-foreground\); \}/);
  assert.doesNotMatch(source, /\.compact-status-error/);
  assert.match(source, /id="refresh-routing-models"[\s\S]*?>Refresh inventory<\/button>/);
  assert.match(source, /id="refresh-models"[\s\S]*?>Refresh inventory<\/button>/);
  assert.match(source, /Live provider inventory rejected:[\s\S]*"Refresh inventory"/);
  assert.match(
    source,
    /if \(action === "Refresh inventory" && modelSettingsState\?\.panel === panel\) \{\s+return refreshModelInventory\(\{ force: true, explicitRefresh: true \}\);/,
  );
});

test("Health view directs disabled routing users to the in-panel Routing Matrix control", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(source, /Enable routing in Model Policy settings/);
  assert.match(source, /Use the Routing Matrix control in this panel to enable routing/);
});

test("Health view renders provider inventory as compact status cards", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openRoutingHealth()");
  const end = source.indexOf("async function openJudgeMetrics()", start);
  const health = source.slice(start, end);
  assert.doesNotMatch(health, /inventory-notice|Models could not be checked|Checking available models/);
  assert.match(health, /<div class="section-head"><h2 id="provider-inventory-heading">Available models and routing impact<\/h2><button/);
  assert.match(health, /id="refresh-inventory"/);
  assert.match(health, />Refresh<\/button>/);
  assert.match(health, /<div class="health-grid" aria-label="Provider inventory assessment">/);
});

test("Health view uses plain-language provider and routing copy with technical details", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openRoutingHealth()");
  const end = source.indexOf("async function openJudgeMetrics()", start);
  const health = source.slice(start, end);

  assert.match(health, /<h2 id="provider-inventory-heading">Available models and routing impact<\/h2>/);
  assert.match(health, /Available models<\/span>/);
  assert.match(health, /Routing impact<\/span>/);
  assert.match(health, /Limited routing · saved choices/);
  assert.match(health, /Routing unavailable/);
  assert.match(health, /The live check could not finish/);
  assert.match(health, /title="\$\{escapeHtml\(\`\$\{detail\} \$\{technicalDetail\}\`\)\}"/);
  assert.match(health, /<h1>Health<\/h1>.*<p>See which models are available/);
  assert.match(health, /Available models<\/span>/);
  assert.match(health, /Routing impact<\/span>/);
  assert.match(health, /<span>Aro connection<\/span>/);
  assert.doesNotMatch(health, /Historical execution proof does not establish/);
  assert.doesNotMatch(health, /class="status-summary\b|class="banner\b|\.banner\s*\{/);
  assert.match(health, /<span>Routing impact<\/span>[\s\S]*<strong>[\s\S]*routingMatrixStatus/);
});

test("Health view adds restrained semantic status colors and dots", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openRoutingHealth()");
  const end = source.indexOf("async function refreshInventory()", start);
  assert.ok(start >= 0 && end > start);
  const health = source.slice(start, end);

  assert.match(health, /\.status-ready \{ border-left:/);
  assert.match(health, /\.status-attention \{ border-left:/);
  assert.match(health, /\.status-error \{ border-left:/);
  assert.match(health, /\.status-info \{ border-left:/);
  assert.match(health, /\.status-dot \{/);
  assert.match(health, /vscode-testing-iconPassed/);
  assert.match(health, /vscode-testing-iconQueued/);
  assert.match(health, /vscode-testing-iconFailed/);
  assert.match(health, /vscode-progressBar-background/);
  assert.doesNotMatch(health, /gradient\s*\(/);
  assert.match(health, /<span class="status-dot" aria-hidden="true"><\/span>/);
  assert.match(health, /@media \(max-width: 640px\)/);
  assert.doesNotMatch(health, /status-summary|<section class="banner/);
});

test("Health view gives rookie service, tool, outcome, and empty-state copy", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const copilotChatExtension = vscode.extensions.getExtension");
  const end = source.indexOf("async function refreshInventory()", start);
  assert.ok(start >= 0 && end > start);
  const health = source.slice(start, end);

  assert.match(health, /<h2 id="services-heading">Extensions and connections<\/h2>/);
  assert.match(health, /"Aro Management"/);
  assert.match(health, /"Copilot Chat"/);
  assert.match(health, /Setup needed|Needs activation|Ready/);
  assert.match(health, /<h2 id="language-model-tools-heading">Aro features in Copilot Chat<\/h2>/);
  assert.match(health, /Status unavailable|Needs attention|Ready/);
  assert.match(health, /Task complexity:/);
  assert.match(health, /Approved|Needs revision|Needs input|Rejected/);
  assert.match(health, /<summary>Technical outcome details<\/summary>/);
  assert.match(health, /No routing activity yet\. Run an Aro task in Copilot Chat to create a record\./);
  assert.doesNotMatch(health, /Judge verdict/);
  assert.doesNotMatch(health, /Execution-proven model/);
  assert.doesNotMatch(health, /Resolved during execution/);
  assert.doesNotMatch(health, /No execution-proven dispatch events/);
});

test("Judge Metrics places top-model verdict results before verdict distribution", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const judge = source.slice(source.indexOf("async function openJudgeMetrics()"));
  const notice = judge.indexOf('class="notice" role="status"');
  const summary = judge.indexOf('aria-label="Verdict summary"');
  const topModels = judge.indexOf("<h2>Verdict Results by Top Models</h2>");
  const verdictDistribution = judge.indexOf("<h2>Verdict distribution</h2>");

  assert.ok(notice >= 0);
  assert.ok(summary > notice);
  assert.ok(topModels > summary);
  assert.ok(verdictDistribution > topModels);
});

test("Operations views use canonical Judge labels and plain next steps", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const routingStart = source.indexOf("async function openRoutingInsights()");
  const healthStart = source.indexOf("async function openRoutingHealth()");
  const judgeStart = source.indexOf("async function openJudgeMetrics()");
  assert.ok(routingStart >= 0 && healthStart > routingStart && judgeStart > healthStart);
  const routing = source.slice(routingStart, healthStart);
  const health = source.slice(healthStart, judgeStart);
  const judge = source.slice(judgeStart);

  assert.match(routing, /Local agent draft ready/);
  assert.doesNotMatch(routing, /Local draft ready/);
  assert.doesNotMatch(routing, /domain-add-button|candidate-move|candidate-remove/);
  assert.match(routing, /Domain quality rank/);
  assert.match(routing, /<th>Approved<\/th>\s*<th>Needs revision<\/th>\s*<th>Needs input<\/th>\s*<th>Rejected<\/th>/);
  assert.match(routing, /No model results yet/);
  assert.match(routing, /No routing results yet/);

  assert.match(health, /Needs revision/);
  assert.match(health, /Needs input/);
  assert.doesNotMatch(health, /Changes needed|More information needed/);

  assert.match(judge, /Revisions and convergence/);
  assert.doesNotMatch(judge, /Needs Revision|Needs Input/);
  assert.match(judge, /Convergence means work reached a final answer/);
  assert.match(judge, /Consistency shows how closely Judge decisions agree/);
  assert.match(judge, /@media \(max-width: 760px\)/);
  assert.match(judge, /@media \(max-width: 440px\)/);
  assert.match(judge, /role="status" aria-live="polite"/);
  assert.match(judge, /Task complexity/);
  assert.match(judge, /Data confidence/);
  assert.match(judge, /Issue types/);
  assert.match(judge, /Scope misses/);
  assert.match(judge, /Model resolution details/);
  assert.match(judge, /Evidence Completeness/);
  assert.match(judge, /Defect Categories/);
  assert.match(judge, /Scope Violations/);
  assert.match(judge, /Verified Model Metrics/);
  assert.match(judge, /<header class="metrics-header">[\s\S]*<h1>Judge Metrics<\/h1>[\s\S]*Task complexity[\s\S]*<button type="button" id="refresh-metrics">Refresh<\/button>/);
  assert.match(judge, /<section aria-label="Verdict summary">/);
  assert.match(judge, /No issues recorded\./);
  assert.match(judge, /No scope misses recorded\./);
  assert.match(judge, /% of shown samples/);
  assert.match(judge, /<th>Details<\/th>/);
  assert.doesNotMatch(judge, /<th>Task domain<\/th>|<th>Capability evidence<\/th>|<th>Final linkage<\/th>/);
  assert.doesNotMatch(judge, /onclick="refresh"\(\)|<div class="actions">\s*<button type="button">Refresh/);
  assert.doesNotMatch(judge, /<h2>Evidence Completeness<\/h2>/);
  assert.doesNotMatch(judge, /<h2>Defect Categories<\/h2>/);
  assert.doesNotMatch(judge, /<h2>Scope Violations<\/h2>/);
  assert.doesNotMatch(judge, /<h2>Verified Model Metrics<\/h2>/);
});

test("Routing completion refreshes Routing Insights and Routing Health", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(
    source,
    /await context\.workspaceState\.update\(\s*ROUTING_HISTORY_KEY,[\s\S]*?routingInsightsState\?\.refresh\?\.\(\);\s*routingHealthState\?\.refresh\?\.\(\);/,
  );
});

test("Evolution uses clear proposal and next-step empty-state copy", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("async function openMissingAgentRequests");
  const end = source.indexOf("async function openRoutingInsights()", start);
  assert.ok(start >= 0 && end > start);
  const evolution = source.slice(start, end);

  assert.match(evolution, /async function openEvolution/);
  assert.match(evolution, /Aro Evolution/);
  assert.match(evolution, /Agents/);
  assert.match(evolution, /Skills/);
  assert.doesNotMatch(evolution, /openAgentSkillsSuggestions|openRequests|Agent & Skill Suggestions/);
});

test("Model Policy UI does not render the Routing Matrix assignment conflict alert", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /conflictNotice/);
  assert.doesNotMatch(source, /live-policy conflict/);
  assert.doesNotMatch(source, /Open Routing Matrix<\/button>/);
});

test("Routing Matrix uses one Save and Reset action model", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const matrixPage =");
  const end = source.indexOf("panel.webview.html =", start);
  const matrix = source.slice(start, end);

  assert.doesNotMatch(matrix, /Saved immediately|saves immediately|saved immediately/i);
  assert.match(matrix, /<button class="action primary" id="save"/);
  assert.match(matrix, /<button class="action" id="reset">Reset<\/button>/);
  assert.doesNotMatch(matrix, /id="discard"|Routing changes stay in the active|Unsaved changes|No unsaved changes/);
});

test("Candidate list uses dynamic candidate status with a native drag handle", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(source, /candidate-move|candidate-remove|domain-add-button|updateCandidatePool|qualityExclusion|data-pool-index/);
  assert.match(source, /class="candidate-drag-handle" draggable="true" data-candidate-drag-handle/);
  assert.match(source, /Aro automatic candidate ranking/);
  assert.match(source, /Candidate status/);
  assert.match(source, /addEventListener\("dragstart"/);
  assert.match(source, /addEventListener\("dragover"/);
  assert.match(source, /addEventListener\("drop"/);
  assert.match(source, /addEventListener\("dragend"/);
  assert.match(
    source,
    /type: "reorderCandidate",\s+domain,\s+vendor,\s+id,\s+toIndex,\s+candidateOrder/,
  );
  const reorderStart = source.indexOf('if (message.type === "reorderCandidate")');
  const reorderEnd = source.indexOf('if (message.type === "save")', reorderStart);
  const reorderHandler = source.slice(reorderStart, reorderEnd);
  assert.match(reorderHandler, /MODEL_POLICY_DOMAINS\.includes\(domain\)/);
  assert.match(reorderHandler, /Number\.isInteger\(message\.toIndex\)/);
  assert.match(reorderHandler, /Object\.keys\(candidate\)\.every/);
  assert.match(reorderHandler, /identities\.size !== message\.candidateOrder\.length/);
  assert.match(reorderHandler, /allowed\.has\(identity\)/);
  assert.match(reorderHandler, /candidateOrder\[(?:message\.)?toIndex\]\?\.vendor !== vendor/);
  const qualityEvidenceView = readFileSync(
    fileURLToPath(new URL("../src/qualityEvidenceView.js", import.meta.url)),
    "utf8",
  );
  assert.match(qualityEvidenceView, /configured: "Configured candidate order"/);
  assert.match(source, /\.candidate-status-item \{[^}]*border: 1px solid var\(--border\);[^}]*border-radius: 4px;/);
});

test("Setting UI uses neutral change copy instead of review terminology", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const transfer = readFileSync(
    fileURLToPath(new URL("../src/capabilityTransfer.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /Review the Routing Matrix|review the current changes/i);
  assert.doesNotMatch(transfer, /Review the Routing Matrix|review the current changes/i);
  assert.match(source, /Adjust the Routing Matrix settings/);
  assert.match(transfer, /Reopen the import to apply the current changes/);
});

test("Routing Matrix has no visible conflict or draft explanation block", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const matrixPage =");
  const end = source.indexOf("panel.webview.html =", start);
  const matrix = source.slice(start, end);
  assert.doesNotMatch(matrix, /Routing changes stay in the active|Status guide:|policy-status-line|No known conflicts|need attention|conflict/);
  assert.match(source, /scopeDrafts\.delete\(currentScopeKey\(\)\)/);
  assert.doesNotMatch(source, /orderChoiceRequired|pendingOrderConflict|chooseOrder/);
});

test("Capability provider actions use normal-flow wrapping at every width", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /\.provider-group\.capability-provider \{ display: flex; flex-direction: column; \}/);
  assert.match(source, /\.provider-group\.capability-provider > details \{ width: 100%; min-width: 0; \}/);
  assert.match(source, /\.provider-heading \{ position: relative;/);
  assert.match(source, /\.provider-title-controls \{ position: absolute;/);
  assert.match(source, /<\/details><div class="provider-title-controls">/);
  assert.doesNotMatch(source, /\.provider-actions\s*\{[^}]*position:\s*(?:absolute|fixed)/);
  assert.doesNotMatch(source, /left:\s*255px|right:\s*10px/);
});

test("Capability cards expose a concise visible icon legend", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /capability-chip-legend|Chip legend/);
  assert.match(source, /provider-title-controls/);
});

test("Routing Matrix explains technical eligibility statuses in plain language", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /Status guide:|Live-attested eligibility<\/b> means|Fallback<\/b> means/);
  assert.doesNotMatch(source, /Routing changes stay in the active|need attention|No known conflicts/);
});

test("Model Policy UI and routing metadata have no legacy order-choice flow", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /orderChoiceRequired|pendingOrderConflict|chooseOrder/);
  assert.doesNotMatch(source, /Order choice required|Previous list|Use this order/);
  assert.doesNotMatch(source, /migrationSource/);
});

test("Model Policy UI removes stale in-memory prices when live inventory is not accepted", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(
    source,
    /hasAcceptedLiveCostBasis = modelInventoryStatus === "loaded"\s+\&\& modelInventorySource === "live"/,
  );
  assert.match(
    source,
    /\.\.\.\(hasAcceptedLiveCostBasis \? model : \{\s+id: model\.id,\s+vendor: model\.vendor,\s+\}\)/,
  );
});

test("Capability Runtime column uses accessible colored status dots and subtle loading", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /data-runtime-status="\$\{runtimeStatus\.code\}"/);
  assert.match(source, /role="img" aria-label="\$\{escapeHtml\(runtimeStatus\.label\)\}"/);
  assert.match(source, /capability-runtime-status status-\$\{runtimeStatus\.tone\}/);
  assert.match(source, /status-live/);
  assert.match(source, /status-error/);
  assert.match(source, /status-pending/);
  assert.match(source, /runtime-degraded/);
  assert.match(source, /runtime-error/);
  assert.match(source, /compact-status compact-status-info/);
  assert.match(source, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /Checking model availability/);
  assert.doesNotMatch(source, /PENDING · The all-provider Chat model inventory is still resolving/);
});

test("Domain assignment rows collapse unranked detail into a warning tooltip and keep ranked text", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const assignmentSummary = assigned.map(");
  const end = source.indexOf("const executionProven", start);
  assert.ok(start >= 0 && end > start);
  const render = new Function(
    "assigned", "domainRankings", "model", "summarizeModelEvidence",
    "domainScoreRecords", "describeDomainEvidence", "escapeHtml",
    "resolveModelCostProfile", "modelInventoryStatus", "modelInventorySource",
    "renderAroProvenanceIcon",
    `${source.slice(start, end)}return assignmentSummary;`,
  );
  const escapeHtml = (value) => String(value)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const model = { id: "model", vendor: "vendor" };
  const renderRow = (rankings) => render(
    [{ capability: { domain: "Code" } }], rankings, model, summarizeModelEvidence,
    [], describeDomainEvidence, escapeHtml,
    resolveModelCostProfile, "idle", "configured", renderAroProvenanceIcon,
  );

  const unranked = renderRow(new Map());
  const detail = `${describeDomainEvidence(summarizeModelEvidence(model, "Code", []))}`;
  assert.match(detail, /Score unavailable \(evidence .+\) · confidence none · cost unavailable · latency unavailable/);
  assert.ok(unranked.includes(`class="fact-chip capability-rank-chip capability-rank-warning tone-medium"`));
  assert.ok(unranked.includes(`aria-hidden="true">—</span>`));
  assert.ok(unranked.includes(`fact-chip-icon-warning" aria-hidden="true">⚠</span>`));
  assert.doesNotMatch(unranked, /Not ranked|capability-score-chip|capability-cost-chip/);
  assert.ok(unranked.includes(`class="fact-chip capability-confidence-chip tone-none is-neutral"`));
  assert.ok(unranked.includes(`class="fact-chip-icon fact-chip-icon-confidence" aria-hidden="true">◉</span>`));
  assert.doesNotMatch(unranked, /capability-cost-chip|class="fact-chip-icon fact-chip-icon-dollar"/);
  assert.doesNotMatch(unranked, /capability-latency-chip/);
  assert.doesNotMatch(unranked, /fact-chip-dot/);
  assert.doesNotMatch(unranked, /Aro set it last|Aro-ranked domain assignment|✦/);
  assert.equal(unranked.replace(/<[^>]*>/g, ""), `Code×—⚠◉${detail}`);
  assert.equal(unranked.match(/<button/g)?.length, 1);
  assert.match(unranked, /<button type="button" class="domain-chip-remove" data-remove-model-domain="Code" data-model-vendor="vendor" data-model-id="model"/);
  assert.match(source, /\.capability-rank-warning:focus-visible \{ outline: 1px solid var\(--accent\);/);
  assert.match(source, /\.capability-rank-warning\.is-visually-hidden \{ position: absolute;[^}]*clip-path: inset\(50%\);/);
  assert.match(source, /\.capability-rank-tooltip \{ display: none;[^}]*color: var\(--vscode-foreground\); background: var\(--raised\); \}/);
  assert.match(source, /\.capability-rank-warning:focus-visible \+ \.capability-rank-tooltip \{ display: block; \}/);

  const entry = { ...model, rank: 1, rankOf: 2, qualityScore: null, evidenceState: '<"stale">' };
  const ranked = renderRow(new Map([["Code", [entry]]]));
  assert.ok(ranked.includes(
    `class="fact-chip capability-rank-chip rarity-uncommon" title="Uncommon rarity · Score 50/100" aria-label="Uncommon rarity · Score 50/100"`,
  ));
  assert.ok(ranked.includes(`>50/100</span>`));
  assert.doesNotMatch(ranked, /fact-chip-icon-rank.*>/);
  assert.doesNotMatch(ranked, /capability-score-chip|capability-cost-chip|capability-rank-warning|<"stale">|Rank/);

  const rarityFor = (rank, rankOf) => {
    const output = renderRow(new Map([["Code", [{
      ...model,
      rank,
      rankOf,
      qualityScore: null,
      confidence: 0.9,
      evidenceState: "stale",
      evaluatedAt: "2026-12-20",
      ageDays: 1,
      costUsd: null,
      latencyMs: null,
      provenance: { source: "test" },
    }]]]));
    const match = output.match(
      /class="fact-chip capability-rank-chip rarity-(poor|common|uncommon|rare|epic|legendary)"/,
    );
    assert.ok(match, `expected a rarity class for rank ${rank} of ${rankOf}`);
    const rarity = match[1];
    const label = `${rarity[0].toUpperCase()}${rarity.slice(1)}`;
    const score = Math.round(rank / rankOf * 100);
    const accessibleLabel = `${label} rarity · Score ${score}/100`;
    assert.ok(output.includes(
      `title="${accessibleLabel}" aria-label="${accessibleLabel}"`,
    ));
    assert.ok(output.includes(`>${score}/100</span>`));
    assert.doesNotMatch(output, /Rank #/);
    assert.doesNotMatch(output, /fact-chip-icon-rank.*>/);
    return rarity;
  };

  // Test score-based rarity mapping:
  // Score 0-19: poor, 20-39: common, 40-59: uncommon, 60-79: rare, 80-99: epic, 100: legendary
  for (const [rank, rankOf, expectedRarity] of [
    [1, 20, "poor"],       // score 5
    [4, 20, "common"],     // score 20
    [8, 20, "uncommon"],   // score 40
    [12, 20, "rare"],      // score 60
    [16, 20, "epic"],      // score 80
    [20, 20, "legendary"], // score 100
  ]) {
    assert.equal(rarityFor(rank, rankOf), expectedRarity, `Rank ${rank} of ${rankOf} should be ${expectedRarity}`);
  }

  // Test that qualityScore is no longer used for rarity (score-based only)
  const rarityForWithScore = (rank, rankOf, qualityScore) => {
    const output = renderRow(new Map([["Code", [{
      ...model,
      rank,
      rankOf,
      qualityScore,
      confidence: 0.9,
      evidenceState: "fresh",
      evaluatedAt: "2026-12-20",
      ageDays: 1,
      costUsd: null,
      latencyMs: null,
      provenance: { source: "test" },
    }]]]));
    const match = output.match(
      /class="fact-chip capability-rank-chip rarity-(poor|common|uncommon|rare|epic|legendary)"/,
    );
    return match ? match[1] : null;
  };

  // Even with high quality scores, score (from rank) determines rarity
  assert.equal(rarityForWithScore(16, 20, 100), "epic", "Rank 16/20 (score 80) should be epic regardless of quality score");
  assert.equal(rarityForWithScore(1, 20, 0), "poor", "Rank 1/20 (score 5) should be poor regardless of quality score");
  assert.equal(rarityForWithScore(4, 20, 50), "common", "Rank 4/20 (score 20) should be common regardless of quality score");

  for (const [rank, rankOf] of [
    [0, 6],
    [7, 6],
    [1.5, 6],
    [1, 0],
    [1, 1.5],
    ["1", 6],
  ]) {
    const invalid = renderRow(new Map([["Code", [{
      ...model,
      rank,
      rankOf,
      qualityScore: null,
      evidenceState: "stale",
    }]]]));
    assert.ok(invalid.includes(
      `class="fact-chip capability-rank-chip capability-rank-warning tone-medium"`,
    ));
    assert.doesNotMatch(invalid, /rarity-(?:poor|common|uncommon|rare|epic|legendary)/);
    assert.ok(invalid.includes(`aria-hidden="true">—</span>`));
    assert.doesNotMatch(invalid, /Not ranked|capability-cost-chip|capability-score-chip/);
  }

  const scoredEntry = {
    ...model,
    rank: 1,
    rankOf: 2,
    qualityScore: 90,
    confidence: 0.9,
    evidenceState: "fresh",
    evaluatedAt: "2026-12-20",
    ageDays: 1,
    costUsd: null,
    latencyMs: null,
    provenance: { source: "test" },
  };
  const scored = renderRow(new Map([["Code", [scoredEntry]]]));
  assert.ok(scored.includes(
    `class="fact-chip capability-rank-chip rarity-uncommon" title="Uncommon rarity · Score 50/100" aria-label="Uncommon rarity · Score 50/100"`,
  ));
  assert.doesNotMatch(scored, /capability-score-chip|capability-cost-chip|fact-chip-icon-check/);
  assert.ok(scored.includes(`class="fact-chip capability-confidence-chip tone-good is-neutral"`));
  assert.doesNotMatch(scored, /aria-label="User set it last|<span aria-hidden="true">✎|Rank #/);
  assert.doesNotMatch(source, /rarity-mythic|Mythic rarity/i);

  // Exceptions stay visible: ranked score, warning status, low confidence.
  assert.doesNotMatch(ranked, /capability-rank-chip[^"]*is-neutral/);
  assert.doesNotMatch(ranked, /capability-score-chip[^"]*is-neutral/);
  assert.doesNotMatch(scored, /capability-rank-chip[^"]*is-neutral/);
  const lowConfidence = renderRow(new Map([["Code", [{ ...scoredEntry, confidence: 0.5 }]]]));
  assert.ok(lowConfidence.includes(`class="fact-chip capability-confidence-chip tone-low"`));
  assert.doesNotMatch(lowConfidence, /capability-confidence-chip[^"]*is-neutral/);
  // Latency has a fixed neutral tone and stays in the row tooltip detail.
  const latent = renderRow(new Map([["Code", [{ ...scoredEntry, latencyMs: 120 }]]]));
  assert.ok(latent.includes(`class="fact-chip capability-latency-chip tone-medium is-neutral" title="Latency 120 ms"`));
  assert.ok(latent.includes("Latency 120 ms"));
  assert.match(source, /\.fact-chip\.is-neutral \{ display: none; \}/);
});

test("Capability page renders visible domain chips below Search on initial load", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-search"/);
  assert.match(source, /class="capability-search-row"/);
  assert.match(source, /id="capability-filter-provider"/);
  assert.match(source, /id="capability-filter-min-credits"/);
  assert.match(source, /id="capability-filter-max-credits"/);
  assert.match(source, /class="capability-search-row"[\s\S]*?id="capability-filter-provider"[\s\S]*?id="capability-filter-min-credits"[\s\S]*?id="capability-filter-max-credits"[\s\S]*?<\/div>\s*<details class="capability-filter-details"/);
  assert.match(source, /grid-template-columns:\s*minmax\(180px,\s*1fr\).*auto\s+112px\s+112px/);
  assert.match(source, /@media \(max-width: 760px\)[\s\S]*?\.capability-search-row \{ grid-template-columns: repeat\(2/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-search-row/);
  assert.match(source, /id="capability-filter-domain"/);
  assert.match(source, /<fieldset class="capability-chip-filter"><legend>Task domain<\/legend>/);
  assert.match(source, /data-domain-chip=""[^>]*>All</);
  assert.doesNotMatch(source, /capability-filter-difficulty|data-difficulty-chip|<legend>Difficulty<\/legend>/);
  assert.match(source, /aria-pressed=/);
  assert.match(source, /document\.querySelectorAll\("\[data-domain-chip\]"\)/);
  assert.match(source, /<select hidden multiple id="capability-filter-domain"/);
  assert.match(source, /option\.selected = !option\.selected/);
  assert.match(source, /id="reset-capability-filters"/);
  assert.match(source, /id="active-filter-chips"/);
  assert.match(source, /id="capability-result-count"/);
  assert.match(source, /id="active-filter-count"/);
  assert.match(source, /<details class="capability-filter-details"/);
  assert.match(source, /@media \(max-width: 760px\)/);
  assert.match(source, /data-remove-filter="search"/);
  assert.match(source, /removeCapabilityFilter/);
  assert.match(source, /matchesDomain && matchesProvider\s+&& matchesSearch && matchesCredits/);
});

test("Capability search filtering keeps the input mounted and preserves state without rerender", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-search"/);
  assert.match(source, /document\.getElementById\("capability-filter-search"\)\?\.addEventListener\("input"/);
  assert.match(source, /applyCapabilityFilters\(\);[\s\S]*?window\.setTimeout\(persistCapabilityFilters, 250\)/);
  const filterMessageStart = source.indexOf('if (message.type === "setCapabilityFilter"');
  const filterMessageBlock = source.slice(filterMessageStart, source.indexOf('if (message.type === "select")', filterMessageStart));
  assert.ok(filterMessageStart >= 0);
  assert.doesNotMatch(filterMessageBlock, /\brender\(\)/);
});

test("Routing Matrix renders an accessible visible filter bar and incremental controls", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /class="capability-filter-toolbar matrix-filter-toolbar" role="search" aria-label="Filter routing matrix candidates"/);
  assert.match(source, /id="matrix-filter-search"/);
  assert.match(source, /id="matrix-filter-provider"/);
  assert.match(source, /data-matrix-domain-chip=""/);
  assert.doesNotMatch(source, /data-matrix-difficulty-chip/);
  assert.match(source, /id="reset-matrix-filters"/);
  assert.match(source, /id="matrix-active-filter-count"/);
  assert.match(source, /id="matrix-result-count" role="status" aria-live="polite"/);
  assert.match(source, /id="matrix-active-filter-chips"/);
  assert.match(source, /document\.getElementById\("matrix-filter-search"\)\?\.addEventListener\("input"/);
  assert.match(source, /document\.querySelectorAll\('input\[name="matrix-credit-basis"\]'\)/);
  assert.match(source, /restoreMatrixFilters\(\)/);
});

test("Routing Matrix keeps cumulative domain chips without the duplicate domain dropdown", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /aria-label="Routing matrix task domain choices"/);
  assert.match(source, /data-matrix-domain-chip=""/);
  assert.match(source, /id="matrix-filter-domain"/);
  assert.doesNotMatch(source, /<select id="domain">/);
  assert.doesNotMatch(source, /selectedDomainId/);
  assert.doesNotMatch(source, /type: "selectDomain"/);
  assert.match(source, /id="target-type" aria-label="Model policy scope"/);
  assert.match(source, /class="matrix-domain-heading"><span class="matrix-domain-disclosure-icon"[\s\S]*?<h2>\$\{escapeHtml\(domain\)\}<\/h2>/);
  assert.doesNotMatch(source, /domain-add-button|candidate-move|candidate-remove|updateCandidatePool|qualityExclusion/);
});

test("Routing Matrix renders one responsive candidate pool under each domain", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /MODEL_POLICY_DOMAINS\.map\(\(domain\) => \{[\s\S]*?const domainCard = /);
  assert.match(source, /<section class="domain-pool" data-domain="\$\{escapeHtml\(domain\)\}">/);
  assert.match(
    source,
    /<details class="matrix-domain-group" data-domain-group="\$\{escapeHtml\(domain\)\}">/,
  );
  assert.match(source, /<summary class="matrix-domain-heading">/);
  assert.match(source, /\.domain-pool \{ min-width: 0;/);
  assert.doesNotMatch(source, /difficulty-card|difficulty-stack|\["easy", "standard", "complex"\]\.map/);
  assert.doesNotMatch(source, /data-domain-add|domain-add-button|candidate-move|candidate-remove|updateCandidatePool|qualityExclusion/);
});

test("Routing Matrix candidate rows separate status, rank, and pricing without a status icon", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const rowStart = source.indexOf('return `<li class="candidate-status-item');
  const rowEnd = source.indexOf("`;", rowStart);
  const row = source.slice(rowStart, rowEnd);

  assert.ok(rowStart >= 0 && rowEnd > rowStart);
  assert.match(row, /class="candidate-info">[\s\S]*candidate-provider/);
  assert.match(row, /class="candidate-info">[\s\S]*candidateDetails/);
  assert.match(row, /class="candidate-rail">\$\{scoreChip\}\$\{rankEvidence\}\$\{matrixPricing\}/);
  assert.doesNotMatch(row, /<b>Cost<\/b>|candidate-status-icon|candidate-evidence|candidate-reason|Rank reason:/);
  assert.match(row, /\$\{candidateDetails\}/);
  assert.match(row, /data-original-rank="\$\{isRanked \? eligibleRank : ""\}"/);
  assert.match(row, /data-credit-input="\$\{matrixInputCredit\}" data-credit-output="\$\{matrixOutputCredit\}"/);
  assert.match(source, /\.candidate-status-item \{ display: grid; grid-template-columns: 24px minmax\(0, 1fr\) minmax\(148px, max-content\); align-items: start;/);
  assert.doesNotMatch(source, /candidate-status-icon/);
  assert.match(source, /\.candidate-info \{ display: grid; gap: 2px; min-width: 0;/);
  assert.match(source, /\.candidate-rail \{ display: grid; justify-items: end; align-content: start;/);
  assert.match(source, /\.candidate-score-chip \{ display: inline-block; padding: 2px 6px; border-radius: 3px; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; \}/);
  assert.match(source, /\.candidate-score-chip\.rarity-poor \{ background: color-mix\(in srgb, #9d9d9d 18%, var\(--vscode-editor-background\)\); color: #9d9d9d; border: 1px solid #9d9d9d; \}/);
  assert.match(source, /@media \(max-width: 620px\) \{ \.candidate-status-item \{ grid-template-columns: 24px minmax\(0, 1fr\); \} \.candidate-rail \{ grid-column: 2; justify-items: start; width: 100%;/);
  assert.match(source, /\.candidate-pricing \{ display: grid; justify-items: end;/);
  assert.match(source, /\.candidate-details \{ margin-top: 6px; color: var\(--muted\); font-size: 11px; \}/);
  assert.match(source, /\.candidate-details > summary \{ width: fit-content; cursor: pointer; color: var\(--muted\); \}/);
  assert.match(source, /\.candidate-details-content \{ display: grid; gap: 3px; margin-top: 5px; \}/);
  assert.match(source, /\.candidate-details-content b \{ color: var\(--muted\); font-weight: 600; \}/);
});

test("Routing Matrix domain groups start folded and use persisted native disclosures", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /<details class="matrix-domain-group" data-domain-group=/);
  assert.doesNotMatch(source, /<details class="matrix-domain-group"[^\n]*open/);
  assert.match(source, /expandedRoutingMatrixDomains = new Set/);
  assert.match(source, /details\.open = expandedRoutingMatrixDomains\.has\(domain\)/);
  assert.match(source, /details\.addEventListener\("toggle"/);
  assert.match(source, /expandedRoutingMatrixDomains: \[\.\.\.expandedRoutingMatrixDomains\]/);
  assert.doesNotMatch(source, /details\.open = true/);
});

test("Routing Matrix filters domains cumulatively and ignores task difficulty", () => {
  assert.equal(
    matchesCapabilityFacets([{ domain: "Code" }], ["Code", "Debug"]),
    true,
  );
  assert.equal(
    matchesCapabilityFacets([{ domain: "Code", difficulty: "easy" }], ["Code"]),
    true,
  );
  assert.equal(
    matchesCapabilityFacets([{ domain: "Standard / Work" }], ["Code", "Debug"]),
    false,
  );
});

test("Routing Matrix credit filters use only the selected live price dimension", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(2, 100, bounds, "input"), true);
  assert.equal(matchesCapabilityCreditBounds(5.01, 3, bounds, "input"), false);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "input"), false);
  assert.equal(matchesCapabilityCreditBounds(100, 5, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(3, 1.99, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, null, bounds, "output"), false);
});

test("Routing Matrix candidate rows display live Input and Output credits with unavailable values neutral", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /function formatModelCredit\(value\)/);
  assert.match(source, /<span class="candidate-pricing"/);
  assert.match(source, /<b>Input<\/b>/);
  assert.match(source, /<b>Output<\/b>/);
  assert.match(source, /\/ 1M/);
  assert.match(source, /role="img" aria-label="Input credits unavailable"/);
  assert.match(source, /role="img" aria-label="Output credits unavailable"/);
  assert.match(source, /modelInventoryStatus === "loaded"\s+\&\& modelInventorySource === "live"/);
  assert.doesNotMatch(source, /matrixInputLabel === null[\s\S]*?matrixInputCredit\s*\?\s*0/);
  assert.match(source, /costProfile\.comparisonEntries\.input/);
  assert.match(source, /costProfile\.comparisonEntries\.output/);
});

test("Routing Matrix candidate cards receive rarity-colored borders and score badges based on rank", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /function calculateScoreAndRarity\(rank, rankOf\)/);
  assert.match(source, /const \{ score: candidateScore, rarity: candidateRarity \} = isRanked/);
  assert.match(source, /const scoreChip = candidateScore !== null\s+\? `<span class="candidate-score-chip rarity-/);
  assert.match(source, /const cardRarityClass = candidateScore !== null \? `rarity-\$\{candidateRarity\}` : ""/);
  assert.match(source, /class="candidate-status-item \$\{cardRarityClass\}/);
  assert.match(source, /\.candidate-status-item\.rarity-poor \{ border-color: #9d9d9d; background: color-mix\(in srgb, #9d9d9d 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-status-item\.rarity-common \{ border-color: #ffffff; background: color-mix\(in srgb, #ffffff 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-status-item\.rarity-uncommon \{ border-color: #168821; background: color-mix\(in srgb, #168821 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-status-item\.rarity-rare \{ border-color: #0070dd; background: color-mix\(in srgb, #0070dd 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-status-item\.rarity-epic \{ border-color: #a335ee; background: color-mix\(in srgb, #a335ee 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-status-item\.rarity-legendary \{ border-color: #ff8000; background: color-mix\(in srgb, #ff8000 4%, var\(--surface\)\); \}/);
  assert.match(source, /\.candidate-score-chip \{ display: inline-block; padding: 2px 6px; border-radius: 3px; font-size: 11px; font-weight: 600; font-variant-numeric: tabular-nums; white-space: nowrap; \}/);
  assert.match(source, /\.candidate-score-chip\.rarity-poor \{ background: color-mix\(in srgb, #9d9d9d 18%, var\(--vscode-editor-background\)\); color: #9d9d9d; border: 1px solid #9d9d9d; \}/);
  assert.match(source, /\.candidate-score-chip\.rarity-legendary \{ background: color-mix\(in srgb, #ff8000 18%, var\(--vscode-editor-background\)\); color: #ff8000; border: 1px solid #ff8000; \}/);
});

test("Routing Matrix filtering only hides rows and preserves original ranks and state isolation", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const filterStart = source.indexOf("function applyMatrixFilters()");
  const filterEnd = source.indexOf("function persistMatrixFilters()", filterStart);
  const filterBlock = source.slice(filterStart, filterEnd);

  assert.ok(filterStart >= 0 && filterEnd > filterStart);
  assert.match(filterBlock, /row\.hidden = !matches/);
  assert.match(filterBlock, /card\.hidden = activeCount > 0 && !cardVisible/);
  assert.doesNotMatch(
    filterBlock,
    /updateCandidatePool|postMessage|candidate-move|candidate-remove|qualityExclusion|\.sort\(|\brender\(/,
  );
  assert.match(source, /data-original-rank="\$\{isRanked \? eligibleRank : ""\}"/);
  assert.match(source, /matrixFilterDomains:/);
  assert.match(source, /capabilityFilterDomains:/);
  assert.doesNotMatch(source, /matrixFilterDomains: domains,\s+capabilityFilterDomains: domains/);
  assert.match(source, /group\.hidden = activeCount > 0 && !groupVisible/);
  assert.doesNotMatch(source, /querySelectorAll\("\.domain-add-button"\)|candidate-remove|candidate-move|updateCandidatePool|qualityExclusion|data-pool-index/);
});

test("Capability domain chips support cumulative selection and grouped reset", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /Task domain: \$\{escapeHtml\(selectedCapabilityDomainFilter\.join\(", "\)\)\}/);
  assert.match(source, /"Task domain: " \+ selectedDomains\.join\(", "\)/);
  assert.match(source, /setMultiSelectValues\(document\.getElementById\("capability-filter-domain"\), \[\]\)/);
  assert.match(source, /document\.getElementById\("reset-capability-filters"\).*reset-capability-filters/s);
  assert.match(source, /selectedDomains\.length,\s+hasMinCreditFilter,\s+hasMaxCreditFilter/);
  assert.doesNotMatch(source, /selectedCapabilityDifficultyFilter|selectedDifficulties/);
});

test("Capability domain filters combine multiple domains", () => {
  const capabilities = [{ domain: "Code" }, { domain: "Standard / Work" }];

  assert.equal(matchesCapabilityFacets(capabilities, ["Code", "Standard / Work"]), true);
  assert.equal(matchesCapabilityFacets(capabilities, []), true);
  assert.equal(matchesCapabilityFacets(capabilities, ["Debug"]), false);
});

test("Capability credit bounds default to the input dimension only", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(2, 5, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(5, 2, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(3, 5.01, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(3, undefined, bounds), true);
  assert.equal(matchesCapabilityCreditBounds("3", 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(Number.NaN, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(null, undefined, parseCapabilityCreditBounds("", "")), true);
});

test("Capability credit filters apply max-only and min-only bounds independently", () => {
  const maxOnly = parseCapabilityCreditBounds("", "5");
  assert.equal(maxOnly.active, true);
  assert.equal(matchesCapabilityCreditBounds(5, 5, maxOnly), true);
  assert.equal(matchesCapabilityCreditBounds(5.01, 5, maxOnly), false);
  assert.equal(matchesCapabilityCreditBounds(5, 5.01, maxOnly), true);
  assert.equal(matchesCapabilityCreditBounds(null, 5, maxOnly), false);

  const minOnly = parseCapabilityCreditBounds("2", "");
  assert.equal(minOnly.active, true);
  assert.equal(matchesCapabilityCreditBounds(2, 2, minOnly), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 2, minOnly), false);
  assert.equal(matchesCapabilityCreditBounds(2, 1.99, minOnly), true);
  assert.equal(matchesCapabilityCreditBounds(2, null, minOnly), true);
});

test("Capability credit filters combine bounds and require inclusive equality", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");
  assert.equal(matchesCapabilityCreditBounds(2, 5, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(5, 2, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 5, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(2, 5.01, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(2, undefined, bounds), true);
});

test("Capability credit bounds apply exclusively to the selected output dimension", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(100, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(3, 1.99, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, 5.01, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, null, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, undefined, bounds, "output"), false);
});

test("Capability credit input parsing clears whitespace and independent bad input", () => {
  assert.deepEqual(parseCapabilityCreditBounds("  ", ""), {
    active: false,
    min: null,
    max: null,
    error: "",
  });
  assert.equal(parseCapabilityCreditBounds("", " ").active, false);
  assert.equal(parseCapabilityCreditBounds("", "", { maxBadInput: true }).error,
    "Enter a valid non-negative Max credits value, or reset the credit filters.");
});

test("Capability credit filters report invalid ranges without coercing them", () => {
  assert.deepEqual(parseCapabilityCreditBounds("5", "2"), {
    active: true,
    min: 5,
    max: 2,
    error: "Min credits must be less than or equal to Max credits. Correct either value or reset the credit filters.",
  });
  assert.equal(
    parseCapabilityCreditBounds("2x", "").error,
    "Enter a valid non-negative Min credits value, or reset the credit filters.",
  );
  assert.equal(
    parseCapabilityCreditBounds("", "", { minBadInput: true }).error,
    "Enter a valid non-negative Min credits value, or reset the credit filters.",
  );
  assert.equal(parseCapabilityCreditBounds("-1", "").active, true);
  assert.match(
    parseCapabilityCreditBounds("-1", "").error,
    /valid non-negative Min/,
  );
  assert.equal(
    matchesCapabilityCreditBounds(null, null, parseCapabilityCreditBounds("5", "2")),
    false,
  );
  assert.equal(
    matchesCapabilityCreditBounds(3, 3, parseCapabilityCreditBounds("5", "2")),
    false,
  );
});

test("Capability credit controls expose exclusive basis, validation, and default reset", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-min-credits"/);
  assert.match(source, /id="capability-filter-max-credits"/);
  assert.match(source, /id="capability-credit-filter-error" role="alert"/);
  assert.match(source, /Min credits: \$\{escapeHtml\(selectedCapabilityMinCreditsFilter\)\}/);
  assert.match(source, /Max credits: \$\{escapeHtml\(selectedCapabilityMaxCreditsFilter\)\}/);
  assert.match(source, /if \(filter === "minCredits"\).*capability-filter-min-credits/);
  assert.match(source, /if \(filter === "maxCredits"\).*capability-filter-max-credits/);
  assert.match(source, /capability-filter-min-credits"\)\.value = "";\s+document\.getElementById\("capability-filter-max-credits"\)\.value = ""/);
  assert.match(source, /data-credit-input|data-credit-output/);
  assert.match(source, /aria-invalid/,);
  assert.match(source, /name="capability-credit-basis" data-credit-basis="input"/);
  assert.match(source, /name="capability-credit-basis" data-credit-basis="output"/);
  assert.match(source, /capability-credit-basis-options/);
  assert.match(source, /selectedCapabilityCreditBasisFilter === "input" \? "checked" : ""/);
  assert.match(source, /function setCapabilityCreditBasis/);
  assert.match(source, /radio\.checked = radio\.value === basis/);
  assert.match(source, /setCapabilityCreditBasis\("input"\);\s+applyCapabilityFilters\(\)/);
  assert.match(source, /Minimum " \+ creditBasis \+ " credits/);
  assert.match(source, /Maximum " \+ creditBasis \+ " credits/);
  assert.match(source, /matchesCapabilityCreditBounds\(\s+inputCredit,\s+outputCredit,\s+creditBounds,\s+creditBasis,/);
});

test("Latest compact UX removes legacy labels and provenance clutter", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /Read-only routing|Show Aro in Agent Catalog|toggleAroVisibility/);
  assert.doesNotMatch(source, /Sort within each provider|Disabled in routing policy/);
  assert.doesNotMatch(source, /\.candidate-move|\.candidate-list|\.candidate-remove|gap:\s*18px/);
  assert.match(source, /class="action reset-filter-button" id="reset-capability-filters"/);
  assert.match(source, /class="action reset-filter-button" id="reset-matrix-filters"/);
  assert.match(source, /\.capability-chip-group \{ display: flex; flex-flow: row wrap; gap: 5px; max-width: 100%; \}/);
  assert.doesNotMatch(source, /\.capability-chip-group \{[^}]*grid-template-columns:\s*minmax/);
  assert.match(source, /<div class="page-head"><div><h1>Capabilities<\/h1><\/div>[\s\S]*id="refresh-models"/);
  assert.doesNotMatch(source, /data-domain-add|domain-add-button|candidate-move|candidate-remove|updateCandidatePool|qualityExclusion/);
  assert.match(source, /id="refresh-routing-models"/);
  assert.match(source, /class="capability-runtime-status status-\$\{runtimeStatus\.tone\}"/);
  assert.doesNotMatch(source, /modelProvenanceIcons|enabledStatus|candidate-add|matrix-assignment/);

  const judgeStart = source.indexOf("async function openJudgeMetrics()");
  const healthStart = source.indexOf("async function openRoutingHealth()");
  assert.ok(judgeStart >= 0 && healthStart >= 0);
  const judge = source.slice(judgeStart, source.indexOf("async function openRoutingHealth()", judgeStart));
  assert.match(judge, /<header class="metrics-header">[\s\S]*complexity-heading-description[\s\S]*id="refresh-metrics"/);
  const health = source.slice(healthStart, source.indexOf("async function openJudgeMetrics()", healthStart));
  assert.doesNotMatch(health, /renderAroProvenanceIcon|aro-provenance-icon/);
});

test("Models and Routing Matrix collapse title-to-content spacing and adjacent borders", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /h1 \{ margin: 0;/);
  assert.match(source, /\.page-head \{[^}]*margin: 0; \}/);
  assert.match(source, /\.capability-filter-toolbar \{[^}]*margin: 0 0 8px; padding-top: 0;/);
  assert.match(source, /\.page-head \+ \.capability-filter-toolbar \{ margin-top: 0; \}/);
  assert.match(source, /\.matrix-head \{[^}]*margin: 0; \}/);
  assert.match(source, /\.matrix-domain-group\[open\] > \.matrix-domain-heading \{ margin-bottom: 0; border-bottom-color: transparent;/);
  assert.match(source, /\.matrix-domain-group > \.domain-pool \{ margin-top: 0; \}/);
  assert.match(source, /\.matrix-domain-group\[open\] > \.domain-pool \{ border-top: 0;/);
});

test("Capability cards preserve accessible stable sorting and model controls", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /<div class="capability-card-grid" role="list" aria-label="Models from \$\{escapeHtml\(providerDisplayName\)\}">\$\{models\}<\/div>/);
  assert.match(source, /<article class="capability-model-card" role="listitem" data-provider-model/);
  assert.doesNotMatch(source, /<div class="capability-model-list" id="\$\{modelListId\}"><table>/);
  assert.match(source, /<h3 class="model-name">\$\{escapeHtml\(model\.name\)\}<\/h3>/);
  assert.match(source, /data-enabled-model data-model-id="\$\{escapeHtml\(model\.id\)\}"/);
  assert.match(source, /class="capability-card-metrics"/);
  assert.match(source, /data-runtime-status="\$\{runtimeStatus\.code\}"/);
  assert.match(source, /class="capability-runtime-status status-\$\{runtimeStatus\.tone\}"/);
  assert.match(source, /const assignmentChips = assigned\.length[\s\S]*?<div class="capability-card-chips">\$\{assignmentSummary\}/);
  assert.match(source, /\.capability-card-chips \{ display: grid; grid-template-columns: minmax\(0, 1fr\);[^}]*width: 100%; \}/);
  assert.match(source, /\.capability-card-chips \.domain-score \{ display: grid; grid-template-columns: minmax\(86px, 1fr\) 78px 26px;[^}]*align-items: center; gap: 6px; width: 100%;/);
  assert.match(source, /\.fact-chip \{ display: inline-grid;/);
  assert.match(source, /\.fact-chip-icon \{ display: inline-grid;/);
  assert.match(source, /height: 26px/);
  assert.match(source, /capability-rank-chip/);
  assert.match(source, /fact-chip-icon-rank/);
  assert.match(source, /fact-chip-icon-warning/);
  assert.match(source, /fact-chip-icon-check/);
  assert.match(source, /capability-confidence-chip/);
  assert.match(source, /fact-chip-icon-confidence/);
  assert.match(source, /capability-cost-chip/);
  assert.match(source, /fact-chip-icon-dollar/);
  assert.match(source, /capability-latency-chip/);
  assert.match(source, /fact-chip-icon-clock/);
  assert.match(source, /fact-chip-icon-star/);
  assert.match(source, /--chip-green: var\(--vscode-testing-iconPassed, #168821\);/);
  assert.match(source, /\.capability-cost-chip \{ color: var\(--chip-green\); \}/);
  assert.match(source, /\.fact-chip\.tone-good \{ background: color-mix\(in srgb, var\(--chip-green\) 18%, var\(--vscode-editor-background\)\); color: var\(--chip-green\); border-color: var\(--chip-green\); \}/);
  assert.match(source, /\.capability-runtime-status\.status-live \{ color: var\(--chip-green\); \}/);
  assert.match(source, /\.capability-runtime-status\.status-live \.status-dot \{ background: var\(--chip-green\); \}/);
  assert.doesNotMatch(source, /\.candidate-status-icon/);
  assert.match(source, /\.runtime-live \{ background: var\(--chip-green\); box-shadow: 0 0 0 2px color-mix\(in srgb, var\(--chip-green\) 18%, transparent\); \}/);
  assert.doesNotMatch(source, /\.fact-chip\.tone-good[^}]*vscode-charts-green|\.capability-cost-chip[^}]*vscode-charts-green|\.runtime-live[^}]*vscode-charts-green/);
  assert.match(source, /\.approved \{ background: var\(--vscode-charts-green\); \}/);
  assert.match(source, /\.verdict-counts \.approved \{ color: var\(--vscode-charts-green\); \}/);
  assert.match(source, /\.fact-chip\.tone-medium \{[^}]*background: color-mix[^}]*vscode-charts-yellow/);
  assert.match(source, /\.fact-chip\.tone-low \{[^}]*background: color-mix[^}]*vscode-errorForeground/);
  assert.match(source, /\.fact-chip\.tone-none \{[^}]*background: var\(--vscode-editorWidget-background\)/);
  for (const [rarity, color] of [
    ["poor", "#9d9d9d"],
    ["common", "#ffffff"],
    ["uncommon", "#168821"],
    ["rare", "#0070dd"],
    ["epic", "#a335ee"],
    ["legendary", "#ff8000"],
  ]) {
    assert.match(source, new RegExp(
      `\\.fact-chip\\.rarity-${rarity} \\{ background: color-mix\\(in srgb, ${color} 18%, var\\(--vscode-editor-background\\)\\); color: ${color}; border-color: ${color}; \\}`,
    ));
  }
  assert.doesNotMatch(source, /rarity-mythic|Mythic rarity/i);
  assert.doesNotMatch(source, /fact-chip-icon[^}]*border-radius:\s*50%|fact-chip-icon[^}]*background:/);
  assert.doesNotMatch(source, /fact-chip\.tone-(?:good|medium|low|none)[^}]*\.fact-chip-icon/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-card-chips \.domain-score \{ grid-template-columns: minmax\(86px, 1fr\) 78px 26px; row-gap: 5px; \}/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-card-chips \.domain-score > :nth-child\(1\) \{ grid-column: 1; grid-row: 1; \}/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-card-chips \.domain-score > :nth-child\(2\) \{ grid-column: 2; grid-row: 1; \}/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-card-chips \.domain-score > \.capability-confidence-chip:nth-child\(3\) \{ grid-column: 3; grid-row: 1; \}/);
  assert.doesNotMatch(source, /fact-chip-dot/);
  assert.match(source, /refreshedCostLabel/);
  assert.doesNotMatch(source, /Edit declarations|Remove declarations|remove-all-capabilities|"addCapability"|"updateCapability"|"deleteCapability"|No declarations|No capabilities declared/);
  assert.match(source, /Domain assignments|No model domain assignments/);
  assert.doesNotMatch(source, /capability-chip-legend|Research all|provider-research|data-research-provider/);
  assert.match(source, /providerCount = .*enabledCount.*group\.members\.length.*status-dot/);
  assert.match(source, /id="capability-sort" aria-label="Sort models"/);
  assert.match(source, /id="capability-sort-direction" type="button" aria-label="Sort direction"/);
  assert.match(source, /id="capability-sort-status" role="status" aria-live="polite"/);
  assert.match(source, /\.capability-card-grid \{ display: grid; grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 320px\), 1fr\)\)/);
  assert.match(source, /\.capability-model-card\[hidden\] \{ display: none; \}/);
  assert.match(source, /let capabilitySortState = \{ column: "", direction: "ascending" \}/);
  assert.match(source, /capabilitySortSelect\?\.addEventListener\("change"/);
  assert.match(source, /capabilitySortDirection\?\.addEventListener\("click"/);
  assert.match(source, /Number\(left\.dataset\.originalIndex\) - Number\(right\.dataset\.originalIndex\)/);
  assert.match(source, /leftValue\.localeCompare\(rightValue/);
  assert.match(source, /leftNumber - rightNumber/);
  assert.match(source, /leftNumber === null && rightNumber !== null/);
});

test("Capability cards place assignment chips below title metadata and use aligned metric rails", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const headerStart = source.indexOf('<header class="capability-card-header">');
  const headerEnd = source.indexOf("</header>", headerStart);
  const header = source.slice(headerStart, headerEnd);
  const assignmentStart = source.indexOf('<div class="capability-card-assignment">', headerEnd);
  const assignmentEnd = source.indexOf("</div>", assignmentStart);
  const assignment = source.slice(assignmentStart, assignmentEnd);

  assert.ok(headerStart >= 0 && headerEnd > headerStart && assignmentStart > headerEnd);
  assert.ok(assignmentEnd > assignmentStart);
  assert.match(
    header,
    /capability-card-identity[\s\S]*model-name-row[\s\S]*model-name[\s\S]*capability-runtime-status[\s\S]*model-meta[\s\S]*capability-card-state/,
  );
  assert.match(header, /capability-card-state[\s\S]*\$\{domainAddPicker\}[\s\S]*data-enabled-model/);
  assert.doesNotMatch(header, /assignmentChips|capability-rank-chip|capability-score-chip|domain-score/);
  assert.match(assignment, /\$\{assignmentChips\}[\s\S]*renderModelSuitability/);
  assert.match(source, /\.capability-card-assignment \{ display: grid; gap: 7px;[^}]*margin-top: 9px; \}/);
  assert.match(source, /\.capability-card-metrics \{ display: grid; grid-template-columns: repeat\(2, minmax\(0, 1fr\)\)/);
  assert.match(source, /\.capability-card-metric \{ display: grid; grid-template-columns: minmax\(0, 1fr\) auto;/);
  assert.match(source, /\.capability-card-metrics dd \{[^}]*text-align: right;/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-card-metrics \{ grid-template-columns: minmax\(0, 1fr\); \}/);
});

test("Capability transfer preview uses assignment terminology without clear controls", () => {
  const transfer = readFileSync(
    fileURLToPath(new URL("../src/capabilityTransfer.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(transfer, /duplicate (?:capability|domain) declaration|declaration for model/i);
  assert.match(transfer, /domain capability assignment|domain assignment/i);
});

test("Routing Matrix separates task complexity total from model fit and rank evidence", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(source, /Task complexity \/ total/);
  assert.match(source, /task-complexity-\$\{factor\}/);
  assert.match(source, /Model fit \$\{escapeHtml\(scoreLabel\)\}/);
  assert.match(source, /Rank #\$\{stats\.rank\} of \$\{stats\.rankOf\}/);
  assert.match(source, /complexity: matrixTaskComplexity/);
  assert.doesNotMatch(source, /Task score/);
});

test("Routing Matrix restores and persists normalized task complexity state", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(source, /const state = vscode\.getState\(\) \?\? \{\}/);
  assert.match(source, /state\.matrixTaskComplexity/);
  assert.match(source, /restoredMatrixTaskComplexity/);
  assert.match(source, /numeric >= 0 && numeric <= 20/);
  assert.match(source, /: 10/);
  assert.match(source, /matrixTaskComplexity: \{ \.\.\.restoredMatrixTaskComplexity, confidence: 0\.9 \}/);
  assert.match(source, /vscode\.setState\(\{ \.\.\.state, matrixTaskComplexity: complexity \}\)/);
});

test("Routing Matrix defaults absent and invalid factors independently to 10", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(source, /Number\(state\.matrixTaskComplexity\?\.\[factor\]\)/);
  assert.match(source, /Number\.isInteger\(numeric\)[\s\S]*numeric >= 0 && numeric <= 20[\s\S]*: 10/);
  assert.match(source, /restoredMatrixTaskComplexity\[factor\]/);
  assert.match(source, /restoredMatrixTaskTotal \+ "\/100"/);
});

test("Models and Routing Matrix share the MODEL_POLICY_DOMAINS registry order", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(source, /domainTabNames|capabilityDomainNames|sortedPolicyDomains/);
  assert.match(source, /getDomainTasks: \(\) => \[\.\.\.MODEL_POLICY_DOMAINS\]/);
  assert.match(source, /const domainGroups = MODEL_POLICY_DOMAINS\.map\(/);
  assert.match(source, /const capabilityDomainOptions = MODEL_POLICY_DOMAINS\s+\.map\(/);
  assert.match(source, /data-matrix-domain-chip="\$\{escapeHtml\(domain\)\}"/);
  assert.doesNotMatch(source, /MODEL_POLICY_DOMAINS[\s\S]{0,120}\.sort\(\(left, right\) => left\.localeCompare\(right\)\)/);
});

test("Model task-domain add and remove controls persist through saved capabilities", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const headerStart = source.indexOf('<header class="capability-card-header">');
  const headerEnd = source.indexOf("</header>", headerStart);
  const header = source.slice(headerStart, headerEnd);
  const assignmentStart = source.indexOf('<div class="capability-card-assignment">', headerEnd);
  const assignmentEnd = source.indexOf("${renderModelSuitability", assignmentStart);
  const assignment = source.slice(assignmentStart, assignmentEnd);
  assert.match(header, /model-name-row[\s\S]*model-name[\s\S]*capability-runtime-status[\s\S]*data-runtime-status/);
  assert.match(header, /capability-card-state[\s\S]*\$\{domainAddPicker\}[\s\S]*data-enabled-model/);
  assert.match(source, /\.model-name-row \{ display: flex;[^}]*align-items: center;/);
  assert.match(source, /<details class="domain-add-menu"/);
  assert.match(source, /<summary class="domain-add-summary"[^>]*>\+<\/summary>/);
  assert.match(source, /<button type="button" class="domain-add-option" data-add-model-domain="\$\{escapeHtml\(domain\)\}" \$\{modelAttributes\}/);
  assert.doesNotMatch(assignment, /domain-add|domainAddPicker|data-add-domain-select|Add<\/button>/);
  assert.match(source, /class="domain-chip-remove" data-remove-model-domain="\$\{escapeHtml\(capability\.domain\)\}" data-model-vendor="\$\{escapeHtml\(model\.vendor \?\? ""\)\}" data-model-id="\$\{escapeHtml\(model\.id\)\}"[^>]*>×<\/button>/);
  assert.match(source, /\.domain-chip-remove \{[^}]*margin-left: auto;/);
  assert.match(source, /\.capability-card-chips \.pill\.capability \{ width: 100%; box-sizing: border-box; \}/);
  assert.doesNotMatch(source, /<span class="field-label">Add task domain<\/span>|model-domain-editor|data-add-domain-select|class="domain-remove-button domain-chip"/);
  assert.match(source, /domain: button\.dataset\.addModelDomain/);
  assert.match(source, /type: "addModelDomain", vendor: button\.dataset\.modelVendor/);
  assert.match(source, /type: "removeModelDomain", vendor: button\.dataset\.modelVendor/);
  assert.match(source, /document\.addEventListener\("click", \(event\) =>[\s\S]*?if \(!menu\.contains\(event\.target\)\) menu\.removeAttribute\("open"\)/);
  assert.match(source, /event\.key !== "Escape"[\s\S]*?menu\.removeAttribute\("open"\)/);
  const handlerStart = source.indexOf('if (message?.type === "addModelDomain"');
  const handlerEnd = source.indexOf('if (message?.type === "exportCapabilities"', handlerStart);
  const handler = source.slice(handlerStart, handlerEnd);
  assert.match(handler, /changeModelCapabilityDomain\(\{/);
  assert.match(handler, /models: liveInventoryReady \? allModelOptions : \[\]/);
  assert.match(handler, /if \(result\.changed\) \{\s+await context\.globalState\.update\(MODEL_CAPABILITIES_KEY, result\.capabilities\);\s+render\(\);/);
  assert.doesNotMatch(handler, /draft|scopeDrafts|saveModelSettings/);
  assert.match(source, /Saved assignments not in live inventory/);
});
