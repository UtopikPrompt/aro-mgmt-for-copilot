import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  normalizeSuggestion,
  createAgentSkillsSuggestionState,
  buildUpstreamIssueDraftUrl,
  buildAgentSkillsSuggestionsHtml,
} = require("../src/agentSkillsSuggestions.js");
const extensionManifest = require("../package.json");

test("initial suggestion state uses Agents tab", () => {
  assert.deepEqual(createAgentSkillsSuggestionState(), {
    activeTab: "Agents",
    selectedId: null,
    detailOpen: false,
  });
});

test("normalizeSuggestion requires a name", () => {
  assert.equal(normalizeSuggestion({ purpose: "Missing name" }), null);
});

test("normalizeSuggestion defaults category and proposal type", () => {
  assert.deepEqual(
    normalizeSuggestion({ name: "Test Agent" }),
    {
      id: "new-test-agent",
      type: "New",
      category: "Agent",
      name: "Test Agent",
      purpose: "",
      existingCoverage: "",
      scope: "",
      tools: [],
      evidence: "",
      impact: "",
      status: "Suggested",
      currentBehavior: "",
      proposedBehavior: "",
      upstreamRepository: "UtopikPrompt/aro-agents-for-copilot",
    },
  );
});

test("normalizeSuggestion preserves Update and skill repository", () => {
  const suggestion = normalizeSuggestion({
    id: "skill-update",
    type: "Update",
    category: "Skill",
    name: "Aro Skills",
  });
  assert.equal(suggestion.type, "Update");
  assert.equal(suggestion.category, "Skill");
  assert.equal(suggestion.upstreamRepository, "UtopikPrompt/aro-skills-for-copilot");
});

test("upstream issue draft URL routes agents to the agent repository", () => {
  const url = buildUpstreamIssueDraftUrl({
    id: "agent-1",
    type: "New",
    category: "Agent",
    name: "Security Reviewer",
    purpose: "Review security-sensitive changes.",
  });
  assert.match(url, /^https:\/\/github\.com\/UtopikPrompt\/aro-agents-for-copilot\/issues\/new\?/);
  const issueUrl = new URL(url);
  assert.equal(issueUrl.searchParams.get("title"), "New: Security Reviewer");
  assert.match(issueUrl.searchParams.get("body"), /Type: New/);
});

test("upstream issue draft URL routes skills to the skill repository", () => {
  const url = buildUpstreamIssueDraftUrl({
    id: "skill-1",
    type: "Update",
    category: "Skill",
    name: "Python Profiling",
  });
  assert.match(url, /^https:\/\/github\.com\/UtopikPrompt\/aro-skills-for-copilot\/issues\/new\?/);
});

test("suggestions HTML includes Agents and Skills tabs", () => {
  const html = buildAgentSkillsSuggestionsHtml();
  assert.match(html, /role="tablist"/);
  assert.match(html, />Agents \(0\)</);
  assert.match(html, />Skills \(0\)</);
});

test("empty agents state has readable guidance", () => {
  const html = buildAgentSkillsSuggestionsHtml({ activeTab: "Agents" });
  assert.match(html, /No agents to suggest yet/);
  assert.match(html, /new or updated agent/);
});

test("agent card preserves purpose, scope, coverage, and evidence", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    activeTab: "Agents",
    agents: [{
      id: "agent-review",
      type: "Update",
      category: "Agent",
      name: "Code Review",
      purpose: "Review pull requests.",
      existingCoverage: "PR diffs",
      scope: "Security and performance",
      evidence: "Repeated review gaps",
    }],
  });
  assert.match(html, /Code Review/);
  assert.match(html, /Review pull requests/);
  assert.match(html, /Existing coverage/);
  assert.match(html, /Security and performance/);
  assert.match(html, /Repeated review gaps/);
  assert.match(html, /Learn more/);
});

test("detail panel shows update comparison", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    activeTab: "Agents",
    selectedId: "agent-update",
    detailOpen: true,
    agents: [{
      id: "agent-update",
      type: "Update",
      category: "Agent",
      name: "Code Review",
      purpose: "Review pull requests.",
      currentBehavior: "Basic source review",
      proposedBehavior: "Security and performance review",
      tools: ["read", "search"],
      impact: "No routing changes.",
    }],
  });
  assert.match(html, /class="detail-panel"/);
  assert.match(html, /Current vs\. proposed/);
  assert.match(html, /Basic source review/);
  assert.match(html, /Security and performance review/);
  assert.match(html, /Propose upstream/);
  assert.match(html, /Update locally/);
});

test("HTML escapes suggestion names and evidence", () => {
  const html = buildAgentSkillsSuggestionsHtml({
    activeTab: "Agents",
    agents: [{
      id: "unsafe",
      type: "New",
      category: "Agent",
      name: "<script>alert(1)</script>",
      purpose: "<img src=x onerror=alert(1)>",
    }],
  });
  assert.doesNotMatch(html, /<script>alert/);
  assert.doesNotMatch(html, /<img src=x/);
  assert.match(html, /&lt;script&gt;/);
});

test("manifest declares suggestions command and activation", () => {
  assert.ok(extensionManifest.activationEvents.includes(
    "onCommand:aro-mgmt.openAgentSkillsSuggestions",
  ));
  assert.ok(extensionManifest.contributes.commands.some((command) =>
    command.command === "aro-mgmt.openAgentSkillsSuggestions"
    && command.title === "Aro Management: Open Agent & Skill Suggestions",
  ));
});
