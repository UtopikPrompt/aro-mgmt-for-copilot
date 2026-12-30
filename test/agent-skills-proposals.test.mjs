import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  normalizeProposalStore,
  serializeProposalStore,
  buildDashboardProposals,
  buildUsageProposals,
  buildUpstreamIssuePreview,
} = require("../dist/host/agent-skills-proposals.cjs");

const NOW = "2026-12-28T10:00:00.000Z";

function route(index, outcome = "approved") {
  return {
    timestamp: `2026-12-${String(index + 10).padStart(2, "0")}T10:00:00.000Z`,
    requestId: `request-${index}`,
    agentId: "workspace-reviewer",
    workerName: "Workspace Reviewer",
    domain: "Code",
    outcome,
  };
}

test("routing requests become real New agent proposals in the review dashboard", () => {
  const request = {
    id: "missing-1",
    requestedTask: "Review database migrations.",
    suggestedRole: "Migration Reviewer",
    reason: "No specialist was available.",
    evidence: "Two migration requests could not be routed.",
    acceptanceCriteria: "Rollback safety is reviewed.",
    attemptedSpecialists: ["Code Review"],
    searchedSpecialists: ["Database"],
    requiredTools: ["read"],
    createdAt: NOW,
    updatedAt: NOW,
  };

  const proposals = buildDashboardProposals([], [request], {
    routing: [],
    judges: [],
    observations: [],
  });

  assert.equal(proposals.length, 1);
  assert.deepEqual(
    {
      type: proposals[0].type,
      category: proposals[0].category,
      source: proposals[0].source,
      reason: proposals[0].reason,
      status: proposals[0].status,
      destination: proposals[0].destination,
    },
    {
      type: "New",
      category: "Agent",
      source: "Aro routing request",
      reason: "No specialist was available.",
      status: "review",
      destination: "UtopikPrompt/aro-agents-for-copilot",
    },
  );
  assert.match(proposals[0].evidence, /migration requests/i);
});

test("stored Improve and Optimization proposals normalize to the Update type on read", () => {
  const records = ["Improve", "Optimization"].map((type, index) => ({
    id: `proposal-${index}`,
    category: "Skill",
    type,
    name: `Skill ${type}`,
    purpose: "Update an existing workflow skill.",
    scope: "Existing skill only.",
    existingCoverage: "Current skill exists.",
    evidence: "Recorded failures.",
    impact: "Better completion.",
    currentBehavior: "Current behavior.",
    proposedBehavior: "Updated behavior.",
    tools: ["read"],
    sourceRequestId: null,
    createdAt: NOW,
    updatedAt: NOW,
  }));
  const store = normalizeProposalStore({ schemaVersion: 1, records });
  const proposals = buildDashboardProposals(store.records, [], {
    routing: [],
    judges: [],
    observations: [],
  });

  assert.equal(store.readOnly, false);
  assert.deepEqual(store.records.map(({ type }) => type), ["Update", "Update"]);
  assert.deepEqual(proposals.map(({ type }) => type), ["Update", "Update"]);
  assert.ok(proposals.every((proposal) =>
    proposal.source && proposal.reason && proposal.evidence && proposal.status));
});

test("proposal stores serialize legacy Improve records as Update on write", () => {
  const serialized = serializeProposalStore([{
    id: "proposal-update",
    category: "Agent",
    type: "Improve",
    name: "Existing Agent",
    purpose: "Update an existing agent.",
    scope: "",
    existingCoverage: "",
    evidence: "Repeated failures.",
    impact: "Better outcomes.",
    currentBehavior: "",
    proposedBehavior: "",
    tools: [],
    sourceRequestId: null,
    createdAt: NOW,
    updatedAt: NOW,
  }]);
  assert.equal(serialized.records[0].type, "Update");
  assert.doesNotMatch(JSON.stringify(serialized), /"Improve"/);
});

test("low repeated success generates an Update proposal without fabricated evidence", () => {
  const routing = [
    ...Array.from({ length: 3 }, (_, index) => route(index, "approved")),
    ...Array.from({ length: 3 }, (_, index) => route(index + 3, "needs_revision")),
  ];
  const [proposal] = buildUsageProposals({ routing, judges: [], observations: [] });

  assert.equal(proposal.type, "Update");
  assert.equal(proposal.usage, 6);
  assert.equal(proposal.successRate, 0.5);
  assert.equal(proposal.positiveFeedback, 0);
  assert.match(proposal.evidence, /3 successful outcomes \(50%\)/);
  assert.match(proposal.id, /^update:/);
});

test("review drafts normalize legacy proposal types to Update", () => {
  const preview = buildUpstreamIssuePreview({
    category: "Skill",
    type: "Optimization",
    name: "Workflow Skill",
    purpose: "Update the workflow.",
    evidence: "Repeated failures were recorded.",
  });

  assert.equal(preview.title, "Update: Workflow Skill");
  assert.match(preview.body, /Type: Update/);
  assert.doesNotMatch(preview.body, /Type: Optimization/);
});

test("marketplace publication requires frequent strong results and real positive feedback", () => {
  const routing = Array.from({ length: 6 }, (_, index) => route(index));
  const judges = [{
    judgedAgentId: "workspace-reviewer",
    verdict: "approved",
  }];
  const observations = [{
    requestId: "request-0",
    rating: 5,
  }];

  const [proposal] = buildUsageProposals({ routing, judges, observations });
  assert.equal(proposal.type, "Publication");
  assert.equal(proposal.usage, 6);
  assert.equal(proposal.successRate, 1);
  assert.equal(proposal.positiveFeedback, 2);
  assert.match(proposal.reason, /positive user or judge feedback/);
  assert.match(proposal.evidence, /1 approved judge reviews; 1 positive user ratings/);

  assert.equal(buildUsageProposals({
    routing,
    judges: [],
    observations: [{ requestId: "request-0", rating: 2 }],
  }).filter((entry) => entry.type === "Publication").length, 0);
});

test("publication never auto-publishes and drafts route to the real category repository", () => {
  const [proposal] = buildUsageProposals({
    routing: Array.from({ length: 5 }, (_, index) => route(index)),
    judges: [{ judgedAgentId: "workspace-reviewer", verdict: "approved" }],
    observations: [],
  });
  const preview = buildUpstreamIssuePreview(proposal);

  assert.equal(preview.repository, "UtopikPrompt/aro-agents-for-copilot");
  assert.equal(preview.title, "Publication: Workspace Reviewer");
  assert.match(preview.body, /Marketplace publication/);
  assert.match(preview.body, /Status: review/);
  assert.equal(new URL(preview.url).pathname, "/UtopikPrompt/aro-agents-for-copilot/issues/new");
});

test("unsupported proposal stores are read-only rather than reinterpreted as live data", () => {
  const store = normalizeProposalStore({ schemaVersion: 2, records: [] });
  assert.equal(store.readOnly, true);
  assert.deepEqual(store.records, []);
  assert.match(store.reason, /unsupported or malformed/);
});
