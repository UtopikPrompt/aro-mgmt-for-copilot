import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  normalizeProposalStore,
  serializeProposalStore,
  createProposal,
  updateProposal,
  deleteProposal,
  findProposalForRequest,
  buildProposalFormValues,
  buildProposalSeedFromRequest,
  buildUpstreamIssuePreview,
} = require("../dist/host/agentSkillsProposals.cjs");

const NOW = "2026-12-28T10:00:00.000Z";
const LATER = "2026-12-28T11:00:00.000Z";

function agentInput(overrides = {}) {
  return {
    type: "New",
    name: "Security Reviewer",
    purpose: "Review security-sensitive changes.",
    scope: "Auth and secrets handling",
    existingCoverage: "General code review only",
    evidence: "Two reviews missed a token leak",
    impact: "No routing changes",
    tools: "read, search, read",
    currentBehavior: "",
    proposedBehavior: "",
    ...overrides,
  };
}

function createOrThrow(records, input, options = {}) {
  const outcome = createProposal(records, input, {
    id: options.id ?? `proposal-${records.length + 1}`,
    category: options.category ?? "Agent",
    sourceRequestId: options.sourceRequestId ?? null,
    now: NOW,
  });
  assert.equal(outcome.ok, true, outcome.error);
  return outcome;
}

test("create stores a validated proposal with its upstream category and timestamps", () => {
  const { proposal, records } = createOrThrow([], agentInput());

  assert.equal(proposal.id, "proposal-1");
  assert.equal(proposal.category, "Agent");
  assert.equal(proposal.name, "Security Reviewer");
  assert.deepEqual(proposal.tools, ["read", "search"]);
  assert.equal(proposal.sourceRequestId, null);
  assert.equal(proposal.createdAt, NOW);
  assert.equal(proposal.updatedAt, NOW);
  assert.equal(records.length, 1);
});

test("duplicate protection ignores case and spacing within a category only", () => {
  const { records } = createOrThrow([], agentInput());

  const sameCategory = createProposal(records, agentInput({ name: "  security   REVIEWER " }), {
    id: "proposal-2",
    category: "Agent",
    now: LATER,
  });
  assert.equal(sameCategory.ok, false);
  assert.match(sameCategory.error, /already named "Security Reviewer"/);

  const otherCategory = createProposal(records, agentInput(), {
    id: "proposal-3",
    category: "Skill",
    now: LATER,
  });
  assert.equal(otherCategory.ok, true);
});

test("one Aro request seeds at most one proposal", () => {
  const first = createOrThrow([], agentInput(), { sourceRequestId: "request-7" });
  const second = createProposal(first.records, agentInput({ name: "Other Name" }), {
    id: "proposal-2",
    category: "Agent",
    sourceRequestId: "request-7",
    now: LATER,
  });

  assert.equal(second.ok, false);
  assert.match(second.error, /already has a proposal/);
  assert.equal(findProposalForRequest(first.records, "request-7").id, "proposal-1");
});

test("update edits fields while preserving identity, category, and origin", () => {
  const { records } = createOrThrow([], agentInput(), { sourceRequestId: "request-7" });
  const outcome = updateProposal(records, "proposal-1", agentInput({
    purpose: "Review auth and secret handling changes.",
    tools: ["read", "search", "execute"],
  }), { now: LATER });

  assert.equal(outcome.ok, true);
  assert.equal(outcome.proposal.id, "proposal-1");
  assert.equal(outcome.proposal.category, "Agent");
  assert.equal(outcome.proposal.sourceRequestId, "request-7");
  assert.equal(outcome.proposal.createdAt, NOW);
  assert.equal(outcome.proposal.updatedAt, LATER);
  assert.equal(outcome.proposal.purpose, "Review auth and secret handling changes.");
  assert.deepEqual(outcome.proposal.tools, ["read", "search", "execute"]);
});

test("update rejects renaming onto another proposal and reports missing proposals", () => {
  const first = createOrThrow([], agentInput());
  const second = createOrThrow(first.records, agentInput({ name: "Release Writer" }), { id: "proposal-2" });

  const rename = updateProposal(second.records, "proposal-2", agentInput({ name: "security reviewer" }), {
    now: LATER,
  });
  assert.equal(rename.ok, false);
  assert.match(rename.error, /already named/);

  const missing = updateProposal(second.records, "proposal-404", agentInput(), { now: LATER });
  assert.equal(missing.ok, false);
  assert.match(missing.error, /no longer exists/);
});

test("delete removes only the selected proposal and rejects unknown IDs", () => {
  const first = createOrThrow([], agentInput());
  const second = createOrThrow(first.records, agentInput({ name: "Release Writer" }), { id: "proposal-2" });

  const outcome = deleteProposal(second.records, "proposal-1");
  assert.equal(outcome.ok, true);
  assert.deepEqual(outcome.records.map((record) => record.id), ["proposal-2"]);

  const missing = deleteProposal(outcome.records, "proposal-1");
  assert.equal(missing.ok, false);
});

test("validation requires behaviour for Update proposals and rejects unsafe input", () => {
  const update = createProposal([], agentInput({ type: "Update" }), {
    id: "proposal-1",
    category: "Agent",
    now: NOW,
  });
  assert.equal(update.ok, false);
  assert.match(update.error, /Current behavior is required/);

  const tooLong = createProposal([], agentInput({ name: "x".repeat(121) }), {
    id: "proposal-1",
    category: "Agent",
    now: NOW,
  });
  assert.equal(tooLong.ok, false);
  assert.match(tooLong.error, /120 characters or fewer/);

  const secret = createProposal([], agentInput({ evidence: "api_key = sk-abcdefghijklmnop123456" }), {
    id: "proposal-1",
    category: "Agent",
    now: NOW,
  });
  assert.equal(secret.ok, false);
  assert.match(secret.error, /looks like it contains a secret/);
});

test("a missing store is empty and writable while unknown shapes are read-only", () => {
  assert.deepEqual(normalizeProposalStore(undefined), {
    records: [],
    readOnly: false,
    reason: null,
    action: null,
  });

  const future = normalizeProposalStore({ schemaVersion: 9, records: [] });
  assert.equal(future.readOnly, true);
  assert.match(future.reason, /newer schema version 9/);

  const malformed = normalizeProposalStore({ schemaVersion: 1, records: "nope" });
  assert.equal(malformed.readOnly, true);
  assert.match(malformed.reason, /malformed/);

  const { records } = createOrThrow([], agentInput());
  const duplicated = normalizeProposalStore({
    schemaVersion: 1,
    records: [...records, { ...records[0], id: "proposal-2" }],
  });
  assert.equal(duplicated.readOnly, true);
  assert.match(duplicated.reason, /duplicate proposal names/);
});

test("serialized proposals reload as the same records", () => {
  const first = createOrThrow([], agentInput(), { sourceRequestId: "request-7" });
  const second = createOrThrow(first.records, agentInput({ name: "Release Writer", type: "Update",
    currentBehavior: "Drafts notes by hand", proposedBehavior: "Drafts notes from merged PRs" }), {
    id: "proposal-2",
    category: "Skill",
  });
  const stored = JSON.parse(JSON.stringify(serializeProposalStore(second.records)));

  const reloaded = normalizeProposalStore(stored);
  assert.equal(reloaded.readOnly, false);
  assert.deepEqual(reloaded.records, second.records);
});

test("seeding from an Aro request maps its details without changing the request", () => {
  const request = {
    id: "missing-1",
    status: "review",
    requestedTask: "Review database migrations for rollback safety.",
    suggestedRole: "Migration Reviewer",
    reason: "No specialist covers migrations.",
    evidence: "Two migrations shipped without rollback notes.",
    acceptanceCriteria: "Flags destructive statements.",
    scopeExclusions: "Application code review.",
    attemptedSpecialists: ["Code Review"],
    searchedSpecialists: ["Database"],
    requiredTools: ["read", "search"],
  };
  const before = structuredClone(request);

  const seed = buildProposalSeedFromRequest(request);

  assert.deepEqual(request, before);
  assert.equal(seed.name, "Migration Reviewer");
  assert.equal(seed.purpose, "Review database migrations for rollback safety.");
  assert.equal(seed.tools, "read, search");
  assert.match(seed.scope, /Excludes: Application code review/);
  assert.match(seed.existingCoverage, /Attempted: Code Review/);
  assert.equal(seed.type, "New");
});

test("buildProposalFormValues round-trips a stored proposal into editable fields", () => {
  const { proposal } = createOrThrow([], agentInput({ type: "Update",
    currentBehavior: "Basic review", proposedBehavior: "Security review" }));

  const values = buildProposalFormValues(proposal);

  assert.equal(values.tools, "read, search");
  assert.equal(values.currentBehavior, "Basic review");
  assert.equal(values.proposedBehavior, "Security review");
});

test("upstream preview routes by category and carries only proposal content", () => {
  const { proposal } = createOrThrow([], agentInput({ type: "Update",
    currentBehavior: "Basic review", proposedBehavior: "Security review" }), { sourceRequestId: "request-7" });
  const agentPreview = buildUpstreamIssuePreview(proposal);

  assert.equal(agentPreview.repository, "UtopikPrompt/aro-agents-for-copilot");
  assert.equal(agentPreview.title, "Update: Security Reviewer");
  assert.match(agentPreview.body, /### Current behavior\n\nBasic review/);
  assert.match(agentPreview.body, /### Proposed behavior\n\nSecurity review/);
  assert.doesNotMatch(agentPreview.body, /proposal-1|request-7/);
  const url = new URL(agentPreview.url);
  assert.equal(url.origin + url.pathname, "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/new");
  assert.equal(url.searchParams.get("title"), agentPreview.title);
  assert.equal(url.searchParams.get("body"), agentPreview.body);

  const skill = { ...proposal, category: "Skill", type: "New" };
  assert.equal(buildUpstreamIssuePreview(skill).repository, "UtopikPrompt/aro-skills-for-copilot");
});
