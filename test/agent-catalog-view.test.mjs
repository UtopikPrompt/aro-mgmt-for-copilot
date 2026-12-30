import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  getAgents,
  groupAgentsByProvider,
} = require("../dist/host/agent-manager.cjs");

test("agent discovery accepts host-provided extension and manifest records", () => {
  const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const hostManifest = new Proxy(() => {}, {
    get: (target, property) =>
      property in manifest ? manifest[property] : Reflect.get(target, property),
  });
  const extension = Object.assign(() => {}, {
    id: `${manifest.publisher}.${manifest.name}`,
    extensionPath: process.cwd(),
    packageJSON: hostManifest,
    isActive: true,
  });
  const vscode = {
    extensions: {
      getExtension: (id) => id === extension.id ? extension : undefined,
      all: [extension],
    },
    workspace: { workspaceFolders: [] },
    lm: { tools: [] },
  };

  const agents = getAgents(vscode, `${process.cwd()}/.agentCatalog-test-home`, {
    runtimeAgentInventory: {
      source: "test",
      available: false,
      checkedAt: "2026-01-01T00:00:00.000Z",
      agents: [],
    },
  });
  const groups = groupAgentsByProvider(agents);

  assert.ok(agents.length > 0);
  assert.deepEqual(
    groups.flatMap((group) => group.members.map((agent) => agent.id)),
    agents.map((agent) => agent.id),
  );
});

test("agent discovery uses the active context extension as an explicit source", () => {
  const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
  const agents = getAgents({
    extensions: { all: [], getExtension: () => undefined },
    workspace: { workspaceFolders: [] },
    lm: { tools: [] },
  }, `${process.cwd()}/.agentCatalog-test-home`, {
    extensionSources: [{
      id: `${manifest.publisher}.${manifest.name}`,
      packageJSON: manifest,
      extensionPath: process.cwd(),
      isActive: true,
    }],
    runtimeAgentInventory: {
      source: "test",
      available: false,
      checkedAt: "2026-01-01T00:00:00.000Z",
      agents: [],
    },
  });

  assert.deepEqual(
    agents.map((agent) => agent.id).sort(),
    (manifest.contributes.chatAgents ?? []).map(({ path }) =>
      path.split("/").at(-1).replace(/\.agent\.md$/i, "")).sort(),
  );
});

test("Agents host and Lit page share both grouped and flat payloads", () => {
  const hostSource = fs.readFileSync("src/extension.ts", "utf8");
  const pageSource = fs.readFileSync("src/webviews/pages/agent-catalog.ts", "utf8");
  const sharedSource = fs.readFileSync("src/webviews/pages/shared.ts", "utf8");

  assert.match(
    hostSource,
    /payload:\s*\{\s*groups:\s*stateGroups,\s*agents:\s*stateAgents,/s,
  );
  assert.match(pageSource, /Array\.isArray\(payload\.groups\)/);
  assert.match(pageSource, /Array\.isArray\(payload\.agents\)/);
  assert.match(sharedSource, /loading:\s*true/);
  assert.match(hostSource, /extensionSources:\s*\[extensionSource\]/);
  assert.doesNotMatch(hostSource, /const manifestAgents =/);
  assert.match(pageSource, /aro-set-last/);
  assert.match(hostSource, /classification: normalizeAgentClassificationRecord\(agent\.classification\)/);
  assert.match(pageSource, /classification\.domain/);
  assert.match(pageSource, /agent\.modelPolicyDomain/);
});

test("Agents page selects the declared domain persisted by Evolution definitions", () => {
  const managerSource = fs.readFileSync("src/agent-manager.ts", "utf8");
  const installationSource = fs.readFileSync(
    "src/evolution-installation.ts",
    "utf8",
  );

  assert.match(
    installationSource,
    /modelPolicyDomain: \$\{domain\}/,
  );
  assert.match(managerSource, /declaredDomain\?: unknown/);
  assert.match(
    fs.readFileSync("src/extension.ts", "utf8"),
    /readAgentSourceModelPolicyDomain\(agent\.source\)/,
  );
});

test("Agents bundle renders useful content before host state arrives", () => {
  const sharedSource = fs.readFileSync("src/webviews/pages/shared.ts", "utf8");
  const bundle = fs.readFileSync("media/agent-catalog.js", "utf8");
  const tsconfig = JSON.parse(fs.readFileSync("tsconfig.json", "utf8"));
  const emptyStateSource = fs.readFileSync(
    "src/webviews/components/aro-empty-state.ts",
    "utf8",
  );

  assert.match(
    sharedSource,
    /state:\s*AroPageState\s*=\s*\{\s*title:\s*"Aro",\s*payload:\s*null,\s*loading:\s*false,/s,
  );
  assert.match(bundle, /loading: false/);
  assert.match(bundle, /Assign task domains to discovered agents and inspect their definitions\./);
  assert.match(bundle, /No agents discovered/);
  assert.doesNotMatch(
    bundle,
    /state = \{ title: "Aro", payload: null, loading: true,/,
  );
  assert.match(emptyStateSource, /this\.heading/);
  assert.equal(tsconfig.compilerOptions.useDefineForClassFields, false);
  assert.doesNotMatch(
    bundle,
    /var AroLitPage = class extends i4 \{\s+state =/,
  );
});

test("Agents page preserves provider grouping and assignment controls in the Lit card structure", () => {
  const pageSource = fs.readFileSync("src/webviews/pages/agent-catalog.ts", "utf8");
  const shellSource = fs.readFileSync("src/webviews/components/aro-page.ts", "utf8");

  assert.match(pageSource, /class="catalog-overview"/);
  assert.match(pageSource, /Agent inventory and domain assignments/);
  assert.match(pageSource, /class="provider-group"/);
  assert.match(pageSource, /class="agent-list"/);
  assert.match(pageSource, /class="agent-row"/);
  assert.match(pageSource, /class="domain-control"/);
  assert.match(pageSource, /definitionAvailable/);
  assert.match(pageSource, /class="provenance"/);
  assert.match(pageSource, /Save domain assignment for/);
  assert.match(pageSource, /Clear domain assignment for/);
  assert.match(pageSource, /@media \(max-width: 760px\)/);
  assert.match(
    shellSource,
    /main\s*\{[\s\S]*?box-sizing:\s*border-box;[\s\S]*?padding:/,
  );
  assert.doesNotMatch(pageSource, /Model enablement/);
  assert.doesNotMatch(pageSource, /<table/);
});

test("webview CSP permits styles through the webview source without a file URI", () => {
  const source = fs.readFileSync("src/host/panels.ts", "utf8");
  assert.match(source, /style-src \$\{panel\.webview\.cspSource\} 'unsafe-inline';/);
  assert.doesNotMatch(source, /style-src[^"]*\$\{styleUri\}/);
});
