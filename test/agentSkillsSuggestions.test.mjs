import assert from "node:assert/strict";
import test from "node:test";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { runInNewContext } from "node:vm";

const require = createRequire(import.meta.url);
const {
  createAgentSkillsSuggestionState,
  buildAgentSkillsSuggestionsHtml,
} = require("../src/agentSkillsSuggestions.js");
const extensionManifest = require("../package.json");
const extensionSource = readFileSync(
  new URL("../src/extension.js", import.meta.url),
  "utf8",
);

const agentProposal = {
  id: "proposal-agent",
  category: "Agent",
  type: "New",
  name: "Security Reviewer",
  purpose: "Review security-sensitive changes.",
  scope: "Auth and secrets",
  existingCoverage: "General review",
  evidence: "Two reviews missed a leak",
  impact: "No routing changes",
  tools: ["read", "search"],
  currentBehavior: "",
  proposedBehavior: "",
  sourceRequestId: null,
  createdAt: "2026-12-28T10:00:00.000Z",
  updatedAt: "2026-12-28T10:00:00.000Z",
};
const skillProposal = {
  ...agentProposal,
  id: "proposal-skill",
  category: "Skill",
  name: "Release Notes",
};
const request = {
  id: "missing-1",
  status: "review",
  requestedTask: "Review database migrations.",
  suggestedRole: "Migration Reviewer",
  reason: "No specialist covers migrations.",
  evidence: "Two migrations lacked rollback notes.",
  acceptanceCriteria: "Flags destructive statements.",
  scopeExclusions: "Application code.",
  attemptedSpecialists: ["Code Review"],
  searchedSpecialists: [],
  requiredTools: ["read"],
  createdAt: "2026-12-28T09:00:00.000Z",
};

function renderScript(html) {
  const match = html.match(/<script>([\s\S]*?)<\/script>/);
  assert.ok(match, "webview script is present");
  return match[1];
}

// Minimal DOM double: enough to drive the delegated handlers in the real script.
class FakeElement {
  constructor(dataset = {}, disabled = false) {
    this.dataset = dataset;
    this.disabled = disabled;
  }

  closest() {
    return this;
  }
}

class FakeForm {
  constructor(id, values) {
    this.id = id;
    this.values = values;
  }

  preventDefault() {
    this.prevented = true;
  }
}

function runWebview(html) {
  const handlers = {};
  const formHandlers = {};
  const posted = [];
  const editorForm = html.includes('id="proposal-form"')
    ? { dataset: {}, addEventListener(type, handler) { formHandlers[type] = handler; } }
    : null;
  const escapeMsg = html.match(/data-escape-msg="([A-Za-z]+)"/)?.[1];
  const document = {
    addEventListener(type, handler) {
      handlers[type] = handler;
    },
    getElementById: (id) => (id === "proposal-form" ? editorForm : null),
    querySelector: (selector) => (selector === "[data-escape-msg]" && escapeMsg
      ? { dataset: { escapeMsg } }
      : null),
  };
  runInNewContext(renderScript(html), {
    // postMessage structured-clones into the host realm; mirror that so
    // assertions compare plain host-side objects.
    acquireVsCodeApi: () => ({
      postMessage: (message) => posted.push(JSON.parse(JSON.stringify(message))),
    }),
    document,
    Element: FakeElement,
    HTMLFormElement: FakeForm,
    FormData: class {
      constructor(form) {
        this.entries = () => Object.entries(form.values);
      }
    },
  });
  return {
    posted,
    click(dataset) {
      handlers.click({ target: new FakeElement(dataset) });
    },
    submit(values) {
      const event = { target: new FakeForm("proposal-form", values), preventDefault() {} };
      handlers.submit(event);
    },
    typeInEditor() {
      formHandlers.input();
    },
    escape() {
      handlers.keydown({ key: "Escape" });
    },
  };
}


test("initial state opens the Agents tab with nothing selected", () => {
  assert.deepEqual(createAgentSkillsSuggestionState(), {
    activeTab: "Agents",
    selectedId: null,
    detailOpen: false,
  });
});

test("page offers New Agent and New Skill proposal controls with per-category counts", () => {
  const html = buildAgentSkillsSuggestionsHtml({ proposals: [agentProposal, skillProposal] });

  assert.match(html, /<h1>Aro Evolution<\/h1>/);
  assert.match(html, /data-msg="newProposal" data-category="Agent"[^>]*>New Agent proposal</);
  assert.match(html, /data-msg="newProposal" data-category="Skill"[^>]*>New Skill proposal</);
  assert.match(html, />Agents \(1\)</);
  assert.match(html, />Skills \(1\)</);
});

test("list shows only proposals from the active category", () => {
  const agents = buildAgentSkillsSuggestionsHtml({
    activeTab: "Agents",
    proposals: [agentProposal, skillProposal],
  });
  assert.match(agents, /Security Reviewer/);
  assert.doesNotMatch(agents, /Release Notes/);

  const skills = buildAgentSkillsSuggestionsHtml({
    activeTab: "Skills",
    proposals: [agentProposal, skillProposal],
  });
  assert.match(skills, /Release Notes/);
  assert.doesNotMatch(skills, /Security Reviewer/);
});

test("proposal detail offers edit, confirmed delete, and an explicit GitHub draft preview", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    proposals: [agentProposal],
    selectedId: agentProposal.id,
    detailOpen: true,
  });

  assert.match(html, /class="detail-panel"/);
  assert.match(html, /Upstream issue preview/);
  assert.match(html, /No issue is created automatically/);
  assert.match(html, /<dd>UtopikPrompt\/aro-agents-for-copilot<\/dd>/);
  assert.match(html, /data-msg="previewUpstream" data-id="proposal-agent"/);
  assert.match(html, /data-msg="deleteProposal" data-id="proposal-agent"/);
  assert.match(html, /data-msg="editProposal" data-id="proposal-agent"/);
});

test("Update detail shows current versus proposed behaviour", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    proposals: [{
      ...agentProposal,
      type: "Update",
      currentBehavior: "Basic source review",
      proposedBehavior: "Security and performance review",
    }],
    selectedId: agentProposal.id,
    detailOpen: true,
  });

  assert.match(html, /Current vs\. proposed/);
  assert.match(html, /Basic source review/);
  assert.match(html, /Security and performance review/);
});

test("Evolution uses the shared operations theme and dialog keyboard behavior", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    editor: {
      mode: "create",
      category: "Agent",
      values: { name: "", purpose: "", proposedBehavior: "" },
    },
  });

  assert.match(html, /:where\(button, input, select, textarea, summary, \[tabindex\]\):focus-visible/);
  assert.match(html, /<meta name="viewport"/);
  assert.match(html, /event\.key === "Tab" && dialog/);
  assert.match(html, /event\.preventDefault\(\)[\s\S]*first\.focus\(\)/);
  assert.match(html, /ArrowLeft[\s\S]*ArrowRight[\s\S]*Home[\s\S]*End/);
});

test("editor renders editable fields, escapes values, and shows validation errors", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    editor: {
      mode: "edit",
      category: "Agent",
      proposalId: agentProposal.id,
      sourceRequestId: null,
      values: { name: "<script>alert(1)</script>", purpose: "Review", type: "Update" },
      error: "Purpose is required.",
    },
  });

  assert.match(html, /<form id="proposal-form"/);
  assert.match(html, /role="dialog" aria-modal="true"/);
  assert.match(html, /class="scrim"/);
  assert.match(html, /data-escape-msg="cancelEditor"/);
  assert.match(html, /name="name" required value="&lt;script&gt;alert\(1\)&lt;\/script&gt;"/);
  assert.doesNotMatch(html, /<script>alert/);
  assert.match(html, /<option value="Update" selected>Update<\/option>/);
  assert.match(html, /role="alert">Purpose is required\./);
  assert.match(html, /name="proposedBehavior"/);
  assert.match(html, /data-msg="cancelEditor"/);
});

test("seeded editor says the Aro request is unchanged", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    editor: {
      mode: "create",
      category: "Agent",
      proposalId: null,
      sourceRequestId: request.id,
      values: { name: request.suggestedRole },
      error: null,
    },
  });

  assert.match(html, /Seeded from an Aro request\. The request is unchanged/);
  assert.match(html, /New Agent proposal/);
});

test("Aro requests stay readable on the Agents tab and seed proposals", () => {
  const html = buildAgentSkillsSuggestionsHtml({ requests: [request] });

  assert.match(html, /Aro requests/);
  assert.match(html, /<h3>Migration Reviewer<\/h3>/);
  assert.match(html, /data-msg="seedProposal" data-id="missing-1"[^>]*>Create proposal</);
  assert.doesNotMatch(html, /data-msg="seedProposal"[^>]*disabled/);
});

test("a request that already seeded a proposal links to that proposal instead", () => {
  const linked = { ...agentProposal, sourceRequestId: request.id };
  const html = buildAgentSkillsSuggestionsHtml({ requests: [request], proposals: [linked] });

  assert.doesNotMatch(html, /data-msg="seedProposal"/);
  assert.match(html, /data-msg="selectItem" data-id="proposal-agent"[^>]*>Open proposal</);
});

test("read-only proposal store explains the block and disables every write control", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    proposals: [agentProposal],
    proposalStore: {
      readOnly: true,
      reason: "Proposal store uses newer schema version 9.",
      action: "No changes were made.",
    },
    requests: [request],
    selectedId: agentProposal.id,
    detailOpen: true,
  });

  assert.match(html, /Proposals are read-only\./);
  assert.match(html, /newer schema version 9/);
  assert.match(html, /data-msg="newProposal" data-category="Agent" disabled/);
  assert.match(html, /data-msg="editProposal" data-id="proposal-agent" disabled/);
  assert.match(html, /data-msg="deleteProposal" data-id="proposal-agent" disabled/);
  assert.match(html, /data-msg="seedProposal" data-id="missing-1" disabled/);
  assert.match(html, /data-msg="previewUpstream" data-id="proposal-agent"(?! disabled)/);
});

test("Skills tab keeps the marketplace Aro Skills entry with install or update action", () => {
  const available = buildAgentSkillsSuggestionsHtml({
    activeTab: "Skills",
    catalog: { name: "Aro Skills", description: "Workflow skills", installed: false },
  });
  assert.match(available, /Aro Skills/);
  assert.match(available, /data-msg="installAroSkills">Install</);

  const installed = buildAgentSkillsSuggestionsHtml({
    activeTab: "Skills",
    catalog: { name: "Aro Skills", description: "Workflow skills", installed: true },
  });
  assert.match(installed, /data-msg="installAroSkills">Update</);
});

test("webview controls post the declared message payloads", () => {
  const view = runWebview(buildAgentSkillsSuggestionsHtml({
    proposals: [agentProposal],
    selectedId: agentProposal.id,
    detailOpen: true,
  }));

  view.click({ msg: "deleteProposal", id: "proposal-agent" });
  view.escape();
  assert.deepEqual(view.posted, [
    { type: "deleteProposal", id: "proposal-agent" },
    { type: "closeDetail" },
  ]);
});

test("editor submit posts every editable field as a plain message", () => {
  const view = runWebview(buildAgentSkillsSuggestionsHtml({
    editor: { mode: "create", category: "Agent", values: {}, error: null },
  }));

  view.submit({ name: "Release Writer", type: "New", purpose: "Draft notes", tools: "read" });

  assert.deepEqual(view.posted, [{
    type: "saveProposal",
    values: { name: "Release Writer", type: "New", purpose: "Draft notes", tools: "read" },
  }]);
});

test("cancelling an editor reports unsaved input so the host can confirm before discarding", () => {
  const view = runWebview(buildAgentSkillsSuggestionsHtml({
    editor: { mode: "create", category: "Agent", values: {}, error: null },
  }));

  view.click({ msg: "cancelEditor" });
  view.typeInEditor();
  view.escape();

  assert.deepEqual(view.posted, [
    { type: "cancelEditor", dirty: false },
    { type: "cancelEditor", dirty: true },
  ]);
});

test("every webview message type is handled by the extension host", () => {
  const html = [
    buildAgentSkillsSuggestionsHtml({
      proposals: [agentProposal, skillProposal],
      requests: [request],
      selectedId: agentProposal.id,
      detailOpen: true,
    }),
    buildAgentSkillsSuggestionsHtml({
      activeTab: "Skills",
      catalog: { name: "Aro Skills", description: "", installed: false },
    }),
    buildAgentSkillsSuggestionsHtml({
      editor: { mode: "create", category: "Agent", values: {}, error: null },
    }),
  ].join("\n");
  const messageTypes = new Set([
    ...[...html.matchAll(/data-msg="([A-Za-z]+)"/g)].map((match) => match[1]),
    ...[...renderScript(html).matchAll(/type: "([A-Za-z]+)"/g)].map((match) => match[1]),
  ]);

  assert.deepEqual([...messageTypes].sort(), [
    "cancelEditor",
    "closeDetail",
    "deleteProposal",
    "editProposal",
    "installAroSkills",
    "newProposal",
    "previewUpstream",
    "saveProposal",
    "seedProposal",
    "selectItem",
    "setTab",
  ]);
  for (const type of messageTypes) {
    assert.ok(
      extensionSource.includes(`case "${type}":`),
      `extension host must handle webview message ${type}`,
    );
  }
});

test("HTML escapes proposal names and evidence in cards and detail", () => {
  const unsafe = {
    ...agentProposal,
    name: "<img src=x onerror=alert(1)>",
    evidence: "<script>alert(2)</script>",
  };
  const html = buildAgentSkillsSuggestionsHtml({
    proposals: [unsafe],
    selectedId: unsafe.id,
    detailOpen: true,
  });

  assert.doesNotMatch(html, /<img src=x/);
  assert.doesNotMatch(html, /<script>alert\(2\)/);
  assert.match(html, /&lt;img src=x onerror=alert\(1\)&gt;/);
});

test("manifest declares Evolution command and activation", () => {
  assert.ok(extensionManifest.activationEvents.includes(
    "onCommand:aro-mgmt.openEvolution",
  ));
  assert.ok(extensionManifest.contributes.commands.some((command) =>
    command.command === "aro-mgmt.openEvolution"
    && command.title === "Aro Management: Open Evolution",
  ));
});
