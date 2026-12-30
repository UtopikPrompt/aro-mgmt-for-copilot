import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  normalizeMissingAgentRequest,
  normalizeMissingAgentRequestHistory,
  normalizeMissingAgentRequestStore,
  deduplicateMissingAgentRequests,
  createMissingAgentSelectedIssue,
} = require("../dist/host/agent-manager.cjs");

const ID_ONE = "nmr-00000000-0000-4000-8000-000000000001";
const ID_TWO = "nmr-00000000-0000-4000-8000-000000000002";

function makeRequest(overrides = {}) {
  return {
    id: ID_ONE,
    event: "NO_RIGHT_FIT",
    domain: "Code",
    requestedTask: "Add a React webview reviewer",
    attemptedSpecialists: ["Aro"],
    searchedSpecialists: ["Aro"],
    requiredTools: ["read"],
    reason: "No dedicated UI review specialist is available",
    suggestedRole: "UI review specialist",
    evidence: "The catalog has no UI review specialist",
    scopeExclusions: ["No GitHub mutation"],
    acceptanceCriteria: ["A UI review is produced"],
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: { redactions: [] },
    status: "review",
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    ...overrides,
  };
}

test("identical missing-agent retries reuse and update one request", () => {
  const existing = normalizeMissingAgentRequest(makeRequest({
    status: "deferred",
    deferredAt: "2026-01-02T00:00:00.000Z",
  }));
  const retry = normalizeMissingAgentRequest(makeRequest({
    id: ID_TWO,
    evidence: "Retry evidence: no UI review specialist was available",
    attemptedSpecialists: ["Aro", "Generalist"],
    updatedAt: "2026-01-03T00:00:00.000Z",
  }));

  const deduplication = deduplicateMissingAgentRequests([existing], retry);

  assert.equal(deduplication.duplicate, true);
  assert.equal(deduplication.record.id, ID_ONE);
  assert.equal(deduplication.record.status, "deferred");
  assert.equal(deduplication.record.deferredAt, "2026-01-02T00:00:00.000Z");
  assert.equal(
    deduplication.record.evidence,
    "Retry evidence: no UI review specialist was available",
  );
  assert.deepEqual(deduplication.record.attemptedSpecialists, ["Aro", "Generalist"]);
  assert.equal(deduplication.record.updatedAt, "2026-01-03T00:00:00.000Z");

  const history = normalizeMissingAgentRequestHistory([existing, retry]);
  assert.equal(history.length, 1);
  assert.equal(history[0].id, ID_ONE);
  assert.equal(history[0].status, "deferred");
});

test("store normalization collapses existing duplicate rows and preserves issue correlation", () => {
  const existing = makeRequest({
    status: "routed",
    routedAt: "2026-01-02T00:00:00.000Z",
  });
  const normalizedExisting = normalizeMissingAgentRequest(existing);
  const issue = createMissingAgentSelectedIssue(
    {
      number: 42,
      html_url: "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/42",
      title: "[NO_RIGHT_FIT] UI review specialist",
      creator: "octocat",
      state: "open",
      body: `Issue body\n\n<!-- aro-request: ${ID_ONE} -->`,
      updated_at: "2026-01-02T00:00:00.000Z",
    },
    normalizedExisting,
    "marker_search",
    "2026-01-02T00:00:00.000Z",
  );
  assert.ok(issue);

  const correlated = normalizeMissingAgentRequest({
    ...existing,
    existingIssue: issue,
  });
  const retry = makeRequest({
    id: ID_TWO,
    evidence: "Updated retry evidence",
    updatedAt: "2026-01-03T00:00:00.000Z",
  });
  const store = normalizeMissingAgentRequestStore({
    schemaVersion: 2,
    records: [correlated, retry],
  });

  assert.equal(store.validation, "current");
  assert.equal(store.records.length, 1);
  assert.equal(store.records[0].id, ID_ONE);
  assert.equal(store.records[0].status, "routed");
  assert.equal(store.records[0].existingIssue?.number, 42);
  assert.equal(store.records[0].existingIssue?.marker, `<!-- aro-request: ${ID_ONE} -->`);
  assert.equal(store.records[0].evidence, "Updated retry evidence");
});

test("same coarse category does not merge unrelated missing-agent tasks", () => {
  const one = normalizeMissingAgentRequest(makeRequest());
  const other = normalizeMissingAgentRequest(makeRequest({
    id: ID_TWO,
    requestedTask: "Add a React webview accessibility checker",
  }));

  const deduplication = deduplicateMissingAgentRequests([one], other);
  assert.equal(deduplication.duplicate, false);
  assert.equal(normalizeMissingAgentRequestHistory([one, other]).length, 2);
});

test("NO_RIGHT_FIT records reject aliases and preserve exact target routing", () => {
  const aliased = {
    ...makeRequest({
      searchedSpecialists: ["Aro", "Generalist"],
      privacy: {
        redactions: ["[REDACTED:PERSON]", "[REDACTED:PATH]"],
      },
    }),
    requested_task: "Inventor feature-tree inspection",
  };
  assert.equal(normalizeMissingAgentRequest(aliased), null);

  const normalized = normalizeMissingAgentRequest(makeRequest({
    searchedSpecialists: ["Aro", "Generalist"],
    privacy: { redactions: ["[REDACTED:PERSON]", "[REDACTED:PATH]"] },
  }));
  assert.ok(normalized);
  assert.equal(normalized.event, "NO_RIGHT_FIT");
  assert.equal(normalized.domain, "Code");
  assert.equal(normalized.targetRepository, NO_RIGHT_FIT_TARGET_REPOSITORY);
  assert.deepEqual(normalized.searchedSpecialists, ["Aro", "Generalist"]);
  assert.match(normalized.dedupKey, /^[a-z0-9]+(?:-[a-z0-9]+)*$/);
});

test("Evolution reads missing-agent records as Aro-generated proposals", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
    "utf8",
  );

  assert.match(source, /async function openEvolution/);
  assert.match(source, /normalizeMissingAgentRequestStore\(/);
  assert.match(source, /buildDashboardProposals\(/);
  assert.match(source, /requestStore\.records/);
  assert.doesNotMatch(source, /aro-mgmt\.openRequests|aro-mgmt\.openAgentSkillsSuggestions/);
});

test("Evolution does not expose a separate Requests panel", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /createWebviewPanel\(\s*"aro-mgmt\.requests"/);
  assert.doesNotMatch(source, /commandNode\("Requests"/);
  assert.match(source, /commandNode\("Evolution"/);
});
