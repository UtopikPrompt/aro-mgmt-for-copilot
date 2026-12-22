import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MISSING_AGENT_REQUESTS_KEY,
  MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  sanitizeMissingAgentText,
  createMissingAgentDedupKey,
  normalizeMissingAgentIssue,
  normalizeMissingAgentRequest,
  normalizeMissingAgentRequestHistory,
  normalizeMissingAgentRequestStore,
  serializeMissingAgentRequestStore,
  deduplicateMissingAgentRequests,
  summarizeMissingAgentRequests,
  getMissingAgentRequestActions,
  buildMissingAgentIssueDraftContext,
  createMissingAgentLocalIssueDraft,
  buildCreateAgentPrompt,
  buildMissingAgentIssueGenerationPrompt,
  validateMissingAgentIssueDraft,
  buildMissingAgentIssueDraftBody,
  buildMissingAgentGitHubDraftUrl,
  matchGitHubIssueCandidate,
  normalizeGitHubCreatorLogin,
  createMissingAgentIssueDraftFingerprint,
  createMissingAgentDuplicateSearchFingerprint,
  validateMissingAgentIssueCandidate,
  normalizeMissingAgentDuplicateSearchState,
  createMissingAgentSelectedIssue,
  hasExactMissingAgentMarker,
  getMissingAgentRequestMarker,
  normalizeCanonicalGitHubIssueUrl,
  withMissingAgentIssueSyncFailure,
  refreshMissingAgentIssue,
  readGitHubJson,
  searchGitHubIssueCandidatesByMarker,
  getGitHubIssueByNumber,
} from "../src/agentManager.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
const extensionSource = fs.readFileSync(path.join(root, "src", "extension.js"), "utf8");
const agentManagerSource = fs.readFileSync(path.join(root, "src", "agentManager.js"), "utf8");

test("NO_RIGHT_FIT requests are privacy-safe and normalized", () => {
  assert.equal(
    MISSING_AGENT_REQUESTS_KEY,
    "aro-mgmt.missingAgentRequests.v1",
  );
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Implement React UI for alice@example.com at C:\\Users\\private\\repo",
    attemptedSpecialists: ["Aro · React and Vite Specialist"],
    searchedSpecialists: ["Aro · React and Vite Specialist"],
    requiredTools: ["read", "search", "edit", "execute", "web"],
    scopeExclusions: "Only the Requests webview; exclude GitHub mutations",
    acceptanceCriteria: "The five essential fields persist and are reviewable",
    reason: "No specialist exposes the VS Code webview tool",
    suggestedRole: "React and VS Code UI Specialist",
    evidence: "Bearer secret-token-123 was considered but not stored",
    dedupKey: "",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  assert.ok(record);
  assert.equal(record.event, "NO_RIGHT_FIT");
  assert.equal(record.status, "review");
  assert.equal(record.targetRepository, "UtopikPrompt/aro-agents-for-copilot");
  assert.equal(record.privacy.rawSensitiveValuesIncluded, false);
  assert.deepEqual(record.requiredTools, ["read", "search", "edit", "execute", "web"]);
  assert.equal(record.scopeExclusions, "Only the Requests webview; exclude GitHub mutations");
  assert.equal(
    record.acceptanceCriteria,
    "The five essential fields persist and are reviewable",
  );
  assert.match(record.requestedTask, /\[REDACTED:PERSON\]/);
  assert.match(record.requestedTask, /\[REDACTED:PATH\]/);
  assert.match(record.evidence, /\[REDACTED:SECRET\]/);
  assert.doesNotMatch(JSON.stringify(record), /alice@example\.com|C:\\Users|secret-token-123/i);
  assert.match(record.id, /^nmr-[0-9a-f-]{36}$/);
});

test("missing-agent text and dedup keys redact sensitive values", () => {
  assert.match(
    sanitizeMissingAgentText("authorization=Bearer token ghp_1234567890"),
    /\[REDACTED:SECRET\]/,
  );
  const first = createMissingAgentDedupKey({
    requestedTask: "Add missing VS Code UI support",
    reason: "No UI agent has the required webview coverage",
    suggestedRole: "React and VS Code UI Specialist",
  });
  const second = createMissingAgentDedupKey({
    requestedTask: "Add missing VS Code UI support",
    reason: "No UI agent has the required webview coverage",
    suggestedRole: "React and VS Code UI Specialist",
  });
  assert.equal(first, second);
  assert.doesNotMatch(first, /alice|person|path|repo/i);
});

test("NO_RIGHT_FIT target repository is exact and wrong targets are rejected", () => {
  const base = {
    event: "NO_RIGHT_FIT",
    requestedTask: "Add an unlisted capability",
    reason: "No dedicated or emergency route safely fits",
    suggestedRole: "Missing Agent Specialist",
    evidence: "Roster and policy checks completed",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  };
  assert.equal(
    normalizeMissingAgentRequest({
      ...base,
      targetRepository: "someone-else/other-repository",
    }),
    null,
  );
  assert.ok(normalizeMissingAgentRequest({
    ...base,
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
  }));
});

test("missing-agent history deduplicates by privacy-safe key", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Implement a VS Code webview",
    attemptedSpecialists: ["Aro · React and Vite Specialist"],
    reason: "No exposed specialist declared webview coverage",
    suggestedRole: "React and VS Code UI Specialist",
    evidence: "Catalog and Routing Matrix checks",
    dedupKey: "nmr-ui-webview",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  assert.ok(record);
  const duplicate = deduplicateMissingAgentRequests(
    [record],
    { ...record, id: undefined, status: "review" },
  );
  assert.equal(duplicate.duplicate, true);
  assert.equal(duplicate.existing.id, record.id);
  const history = normalizeMissingAgentRequestHistory([record, record]);
  assert.equal(history.length, 1);
  assert.equal(summarizeMissingAgentRequests(history).total, 1);
  assert.equal(summarizeMissingAgentRequests(history).review, 1);
});

test("management manifest declares missing-agent recording and Requests routing", () => {
  assert.ok(
    manifest.activationEvents.includes(
      "onLanguageModelTool:aroRecordMissingAgentRequest",
    ),
  );
  assert.ok(
    manifest.activationEvents.includes("onCommand:aro-mgmt.openRequests"),
  );
  assert.ok(manifest.contributes.commands.some((command) =>
    command.command === "aro-mgmt.openRequests"));
  const tool = manifest.contributes.languageModelTools.find((entry) =>
    entry.name === "aroRecordMissingAgentRequest");
  assert.ok(tool);
  assert.match(tool.modelDescription, /Never infer the target repository/);
  assert.match(tool.modelDescription, /do not create or comment on a GitHub issue/i);
  assert.match(tool.modelDescription, /explicitly report duplicates or actionable validation errors/i);
  assert.match(tool.modelDescription, /focusRequested/);
  assert.match(tool.modelDescription, /never that focus was acknowledged/i);
  assert.equal(
    tool.inputSchema.properties.target_repository.const,
    "UtopikPrompt/aro-agents-for-copilot",
  );
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.ok(tool.inputSchema.required.includes("dedup_key"));
  for (const alias of [
    "requestedTask", "attemptedSpecialists", "searchedSpecialists",
    "requiredTools", "scopeExclusions", "acceptanceCriteria", "suggestedRole",
    "dedupKey", "targetRepository",
    "existing_issue", "existingIssue",
  ]) {
    assert.equal(tool.inputSchema.properties[alias], undefined);
  }
  assert.equal(tool.inputSchema.properties.scope_exclusions.type, "string");
  assert.equal(tool.inputSchema.properties.acceptance_criteria.type, "string");
  assert.doesNotMatch(
    JSON.stringify(tool.inputSchema.required),
    /scope_exclusions|acceptance_criteria/,
  );
});

test("selected issues require one canonical complete object", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "duplicate",
  });
  const issue = createMissingAgentSelectedIssue({
    html_url: "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/43",
    number: 43,
    title: "[NO_RIGHT_FIT] UI Specialist",
    user: { login: "OctoCat" },
    body: getMissingAgentRequestMarker(record),
    state: "open",
    updated_at: "2026-01-01T00:00:00.000Z",
  }, record, "marker_search", "2026-01-02T00:00:00.000Z");
  assert.ok(issue);
  assert.deepEqual(normalizeMissingAgentIssue(issue), issue);
  const normalized = normalizeMissingAgentRequest({ ...record, existingIssue: issue });
  assert.deepEqual(normalized.existingIssue, issue);
  assert.doesNotMatch(extensionSource, /Legacy linked issue|legacy link|title metadata unavailable/i);
  for (const invalid of [
    "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/42",
    { ...issue, syncResult: "unknown" },
    { ...issue, state: "open" },
    { ...issue, marker: "ARO-REQUEST: content-derived" },
    { ...issue, url: "https://github.com/UtopikPrompt/aro-mgmt-for-copilot/issues/43" },
  ]) {
    assert.equal(normalizeMissingAgentIssue(invalid), null);
  }
});

test("existingIssue rejects missing, aliased, and extra fields", () => {
  const base = {
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "duplicate",
  };
  const canonicalUrl =
    "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/42";
  for (const existingIssue of [
    {
      url: canonicalUrl,
      title: "[NO_RIGHT_FIT] UI Specialist",
      creator: "OctoCat",
    },
    {
      url: canonicalUrl,
      number: 42,
      title: "[NO_RIGHT_FIT] UI Specialist",
      user: { login: "OctoCat" },
    },
    {
      url: canonicalUrl,
      number: 42,
      title: "[NO_RIGHT_FIT] UI Specialist",
      creator: "OctoCat",
      state: "open",
    },
  ]) {
    assert.equal(normalizeMissingAgentRequest({
      ...base,
      existingIssue,
    }), null);
  }
});

test("request store initializes only absent state and accepts canonical schema v2 envelopes", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add an unlisted capability",
    reason: "No dedicated route",
    suggestedRole: "Missing Agent Specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
    futureRecordField: "kept",
  });
  for (const absent of [undefined, null]) {
    const initialized = normalizeMissingAgentRequestStore(absent);
    assert.equal(initialized.schemaVersion, MISSING_AGENT_REQUESTS_SCHEMA_VERSION);
    assert.equal(initialized.readOnly, false);
    assert.deepEqual(initialized.records, []);
    assert.deepEqual(serializeMissingAgentRequestStore(absent, [record]), {
      schemaVersion: MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
      records: [record],
      quarantine: [],
    });
  }
  for (const current of [
    { schemaVersion: 2, records: [] },
    { schemaVersion: 2, records: [], quarantine: [] },
  ]) {
    const read = normalizeMissingAgentRequestStore(current);
    assert.equal(read.validation, "current");
    assert.equal(read.readOnly, false);
    assert.deepEqual(read.records, []);
  }
  const current = {
    schemaVersion: 2,
    customRoot: "kept",
    records: [record],
  };
  const read = normalizeMissingAgentRequestStore(current);
  assert.equal(read.schemaVersion, 2);
  assert.equal(read.readOnly, false);
  const written = serializeMissingAgentRequestStore(current, read.records);
  assert.equal(written.schemaVersion, 2);
  assert.equal(written.customRoot, "kept");
  assert.equal(written.records[0].futureRecordField, "kept");
  const noncanonical = normalizeMissingAgentRequestStore([record]);
  assert.equal(noncanonical.readOnly, true);
  assert.equal(noncanonical.records.length, 0);
  assert.equal(serializeMissingAgentRequestStore([record], [record]), null);

  const missingSchemaRawStore = { records: [record] };
  const originalMissingSchemaRawStore = structuredClone(missingSchemaRawStore);
  const missingSchema = normalizeMissingAgentRequestStore(missingSchemaRawStore);
  assert.equal(missingSchema.records.length, 0);
  assert.equal(missingSchema.validation, "malformed");
  assert.equal(missingSchema.readOnly, true);
  assert.equal(missingSchema.actualSchemaVersion, undefined);
  assert.deepEqual(missingSchemaRawStore, originalMissingSchemaRawStore);
  assert.equal(
    serializeMissingAgentRequestStore(missingSchemaRawStore, missingSchema.records),
    null,
  );
});

test("all missing-agent request writes use the shared transaction helper", () => {
  const directWrites = extensionSource.match(
    /workspaceState\.update\(\s*MISSING_AGENT_REQUESTS_KEY/g,
  ) ?? [];
  assert.equal(directWrites.length, 2);
  assert.match(extensionSource, /mutateMissingAgentRecords/);
  assert.match(
    extensionSource,
    /repairSnapshot !== undefined[\s\S]*workspaceState\.update\(\s*backupKey,\s*rawStore[\s\S]*workspaceState\.update\(\s*MISSING_AGENT_REQUESTS_KEY/,
  );
  assert.match(extensionSource, /backupAction = "created"/);
  assert.match(extensionSource, /backupAction = "reused"/);
  assert.match(extensionSource, /backupAction = "additional"/);
  assert.match(extensionSource, /repairStatus: "repaired"/);
  assert.match(extensionSource, /dataDiscarded: false/);
  assert.doesNotMatch(extensionSource, /saveRecords/);
  assert.match(
    extensionSource,
    /missingAgentRequestQueue = result\.then\([\s\S]*?\(\) => undefined,\s*\(\) => undefined/,
  );
});

test("future and malformed request stores fail safe", () => {
  const future = normalizeMissingAgentRequestStore({
    schemaVersion: 99,
    records: [],
    custom: "preserve",
  });
  assert.equal(future.readOnly, true);
  assert.equal(future.validation, "future");
  assert.equal(future.records.length, 0);
  assert.equal(future.requiredSchemaVersion, 2);
  assert.equal(future.actualSchemaVersion, 99);
  assert.equal(serializeMissingAgentRequestStore(
    { schemaVersion: 99, records: [], custom: "preserve" },
    [],
  ), null);
  const malformed = normalizeMissingAgentRequestStore({
    schemaVersion: 2,
    records: [{ event: "invalid" }],
  });
  assert.equal(malformed.readOnly, true);
  assert.equal(malformed.validation, "malformed");
  assert.equal(malformed.records.length, 0);
  assert.equal(malformed.quarantine[0].reason, "invalid-record");
  assert.equal(serializeMissingAgentRequestStore(
    { schemaVersion: 2, records: [{ event: "invalid" }] },
    [],
  ), null);
  for (const invalid of [
    { schemaVersion: "1", records: [] },
    { schemaVersion: 1, records: [] },
    { schemaVersion: 2 },
    { schemaVersion: 2, records: [], quarantine: "invalid" },
    { records: [] },
  ]) {
    const normalized = normalizeMissingAgentRequestStore(invalid);
    assert.equal(normalized.validation, "malformed");
    assert.equal(normalized.readOnly, true);
    assert.equal(normalized.records.length, 0);
    assert.equal(serializeMissingAgentRequestStore(invalid, []), null);
  }
});

test("request actions expose one contextual primary action", () => {
  assert.deepEqual(getMissingAgentRequestActions("review"), {
    primary: "review",
    secondary: ["defer", "suppress", "delete"],
  });
  assert.equal(getMissingAgentRequestActions("edited").primary, "review");
  assert.deepEqual(getMissingAgentRequestActions("reviewed"), {
    primary: "create-local-agent",
    secondary: ["file", "restore", "defer", "suppress", "delete"],
  });
  assert.deepEqual(getMissingAgentRequestActions("routed"), {
    primary: "check-github",
    secondary: ["create-local-agent", "paste-link", "defer", "delete"],
  });
  assert.equal(getMissingAgentRequestActions("suppressed").primary, "restore");
  assert.equal(
    getMissingAgentRequestActions(
      "reviewed",
      {
        repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
        number: 9,
        url: "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/9",
        title: "[NO_RIGHT_FIT] UI Specialist",
        creator: "OctoCat",
        marker: "<!-- aro-request: nmr-12345678-1234-4123-8123-123456789abc -->",
        linkageState: "linked",
        issueState: "open",
        linkMethod: "pasted_link",
        lastCheckedAt: "2026-01-01T00:00:00.000Z",
        lastUpdatedAt: "2026-01-01T00:00:00.000Z",
        syncResult: "ok",
        syncError: "",
      },
    ).primary,
    "create-local-agent",
  );
  assert.equal(getMissingAgentRequestActions("pending"), null);
});

test("noncanonical request aliases and statuses are rejected", () => {
  const canonical = {
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  };
  for (const alias of [
    ["requested_task", canonical.requestedTask],
    ["attempted_specialists", []],
    ["scope_exclusions", "UI only"],
    ["acceptance_criteria", "Focused tests pass"],
    ["existingIssueUrl", "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/9"],
    ["manual_issue_url", "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/9"],
    ["duplicate_status", "matched-title-and-creator"],
  ]) {
    assert.equal(normalizeMissingAgentRequest({
      ...canonical,
      [alias[0]]: alias[1],
    }), null);
  }
  for (const status of [
    undefined, "Review", " review ", "pending", "ignored", "approved", "ready_to_file",
    "filing", "existing", "existing_issue", "no_action",
  ]) {
    assert.equal(normalizeMissingAgentRequest({ ...canonical, status }), null);
  }
});

test("issue generation context is allowlisted, bounded, redacted, and failure-safe", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI for alice@example.com",
    suggestedRole: "UI Specialist",
    requiredTools: ["read", "edit"],
    reason: "",
    evidence: `token=${"x".repeat(2000)}`,
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
    futurePrivateField: "must never reach the model",
  });
  const context = buildMissingAgentIssueDraftContext(record);
  assert.deepEqual(Object.keys(context), [
    "requestedTask",
    "suggestedRole",
    "requiredTools",
    "reason",
    "evidence",
  ]);
  assert.equal(context.reason, "Unknown");
  assert.match(context.requestedTask, /\[REDACTED:PERSON\]/);
  assert.ok(context.evidence.length <= 1500);
  const draft = createMissingAgentLocalIssueDraft(record);
  assert.equal(draft.title, "[NO_RIGHT_FIT] UI Specialist");
  assert.deepEqual(validateMissingAgentIssueDraft(JSON.stringify(draft), record), draft);
  assert.equal(validateMissingAgentIssueDraft({ ...draft, invented: true }, record), null);
  assert.equal(validateMissingAgentIssueDraft({ ...draft, evidence: "invented" }, record), null);
  const reordered = Object.fromEntries([
    ["title", draft.title],
    ["schemaVersion", draft.schemaVersion],
    ...Object.entries(draft).filter(([key]) => !["schemaVersion", "title"].includes(key)),
  ]);
  assert.equal(validateMissingAgentIssueDraft(reordered, record), null);
  const prompt = buildMissingAgentIssueGenerationPrompt(record);
  assert.match(prompt, /MUST NOT create, submit, comment on, or mutate/);
  assert.match(prompt, /copy every supplied field exactly/);
  assert.doesNotMatch(prompt, /futurePrivateField|must never reach the model|attemptedSpecialists/);
  const body = buildMissingAgentIssueDraftBody(draft, record);
  assert.match(body, /^### Requested task\n/);
  assert.match(body, new RegExp(`${getMissingAgentRequestMarker(record)}$`));
  assert.match(body, /### Reason\n\nUnknown/);
  assert.doesNotMatch(
    body,
    /Scope \/ exclusions|Acceptance criteria|Expected outcome|futurePrivateField/,
  );
});

test("create-agent prompt preserves narrow capability identity and generalizes the description", () => {
  const prompt = buildCreateAgentPrompt(normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Add request approval UI to the local Requests webview",
    requiredTools: ["read", "edit", "webview"],
    suggestedRole: "AI Specialist",
    scopeExclusions: "Limit work to repository-local webviews; exclude GitHub actions.",
    acceptanceCriteria: "The approval flow saves locally and has focused tests.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  }));

  assert.match(prompt, /^\/create-agent /);
  assert.match(prompt, /Suggested agent name: AI Specialist/);
  assert.match(prompt, /Required tools: read, edit, webview/);
  assert.match(prompt, /Scope \/ exclusions: Limit work to repository-local webviews/);
  assert.match(prompt, /generic or too broad/);
  assert.match(prompt, /derive a focused, reusable name from Required tools and Scope \/ exclusions/);
  assert.match(prompt, /Never use a generalist name for a narrowly scoped agent/);
  assert.match(prompt, /broad, capability-based, reusable agent description/);
  assert.match(prompt, /concrete examples and validation cases/);
  assert.match(prompt, /repository-native agent creation workflow/);
  assert.doesNotMatch(prompt, /github\.com|Reason:|Evidence:/);
});

test("create-agent prompt generalizes robot PNG generation beyond the example", () => {
  const prompt = buildCreateAgentPrompt(normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Generate a robot PNG asset",
    requiredTools: ["text-to-image", "raster", "PNG"],
    suggestedRole: "AI Specialist",
    scopeExclusions: "Focus on text-to-image raster/PNG generation; do not limit the agent to robots.",
    acceptanceCriteria: "Create the requested robot PNG and retain the broader image-generation capability.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  }));

  assert.match(prompt, /Suggested agent name: AI Specialist/);
  assert.match(prompt, /Required tools: text-to-image, raster, PNG/);
  assert.match(prompt, /Reject "AI Specialist" as generic or too broad/);
  assert.match(prompt, /Reject .*"Robot Specialist" as tied to an example subject/);
  assert.match(
    prompt,
    /For text-to-image raster\/PNG generation, use "Image Generation Specialist", "AI Image Generation Specialist", or "Raster Image Generation Specialist" \(or an equivalent capability-focused identity\)/,
  );
  assert.match(
    prompt,
    /Never use a generalist name for a narrowly scoped agent or an example-specific identity for its broad capability/,
  );
  assert.match(
    prompt,
    /Scope \/ exclusions: Focus on text-to-image raster\/PNG generation; do not limit the agent to robots/,
  );
  assert.match(prompt, /broad, capability-based, reusable agent description from Reusable responsibility or example task, Required tools, and Scope \/ exclusions/);
  assert.match(
    prompt,
    /Treat the submitted task and acceptance criteria as concrete examples and validation cases, not as the agent's whole mandate/,
  );
  assert.match(
    prompt,
    /Do not copy the submitted task, example subject, or acceptance criteria literally into the agent description or scope unless that wording itself expresses a reusable capability/,
  );
  assert.match(
    prompt,
    /Acceptance criteria: Create the requested robot PNG and retain the broader image-generation capability/,
  );
  assert.match(
    prompt,
    /Do not create a generic Markdown draft, call a GitHub API, open an external URL, or create or submit a GitHub issue/,
  );
  assert.doesNotMatch(prompt, /github\.com|Reason:|Evidence:/);
});

test("GitHub marker matching is exact and identity is only convenience", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    suggestedRole: "UI Specialist",
    requestedTask: "Build a webview",
    requiredTools: [],
    reason: "No specialist",
    evidence: "",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  const candidate = {
    html_url: "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/42",
    number: 42,
    title: "Completely different title",
    user: { login: "OctoCat" },
    body: `before\n${getMissingAgentRequestMarker(record)}\nafter`,
    state: "open",
    updated_at: "2026-01-01T00:00:00.000Z",
  };
  assert.equal(normalizeGitHubCreatorLogin("-invalid"), "");
  assert.equal(normalizeGitHubCreatorLogin("OctoCat"), "OctoCat");
  const matched = matchGitHubIssueCandidate(candidate, record);
  assert.equal(matched.marker, getMissingAgentRequestMarker(record));
  assert.equal(matched.title, candidate.title);
  assert.equal(matchGitHubIssueCandidate({
    ...candidate,
    body: `${getMissingAgentRequestMarker(record)}-suffix`,
  }, record), null);
  assert.equal(matchGitHubIssueCandidate(undefined, record), null);
  const searchFingerprint = createMissingAgentDuplicateSearchFingerprint(record);
  assert.equal(
    createMissingAgentDuplicateSearchFingerprint(record),
    searchFingerprint,
  );
  assert.deepEqual(validateMissingAgentIssueCandidate(matched, record), matched);
  assert.equal(validateMissingAgentIssueCandidate(
    matched,
    normalizeMissingAgentRequest({ ...record, id: undefined }),
  ), null);
});

test("marker search state rejects absent, malformed, incomplete, and stale shapes", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    suggestedRole: "UI Specialist",
    requestedTask: "Build a webview",
    requiredTools: [],
    reason: "No specialist",
    evidence: "",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  const canonicalCandidate = createMissingAgentSelectedIssue({
    html_url: "https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/42",
    number: 42,
    title: "Marker found",
    user: { login: "OctoCat" },
    body: getMissingAgentRequestMarker(record),
    state: "open",
  }, record);
  const fingerprint = createMissingAgentDuplicateSearchFingerprint(record);
  assert.equal(normalizeMissingAgentDuplicateSearchState(undefined, record), null);
  assert.equal(normalizeMissingAgentDuplicateSearchState({
    creator: "octocat", candidates: [{ number: 42 }],
  }, record), null);
  assert.deepEqual(normalizeMissingAgentDuplicateSearchState({
    creator: "octocat",
    fingerprint,
    candidates: [canonicalCandidate, undefined, { number: "bad" }, null],
    error: "",
  }, record), {
    creator: "octocat",
    fingerprint,
    error: "",
    candidates: [canonicalCandidate],
  });
  assert.equal(normalizeMissingAgentDuplicateSearchState({
    creator: "octocat",
    fingerprint: "stale",
    candidates: [canonicalCandidate],
  }, record), null);
  assert.doesNotMatch(
    extensionSource.slice(
      extensionSource.indexOf("function render()"),
      extensionSource.indexOf("panel.webview.onDidReceiveMessage"),
    ),
    /duplicateSearchState\.creator/,
  );
});

test("saved request edit fingerprints invalidate AI previews and duplicate searches", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    requiredTools: ["read"],
    reason: "No specialist",
    evidence: "Roster checked",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "review",
  });
  const draftFingerprint = createMissingAgentIssueDraftFingerprint(record);
  const searchFingerprint = createMissingAgentDuplicateSearchFingerprint(record);
  const edited = normalizeMissingAgentRequest({
    ...record,
    suggestedRole: "VS Code UI Specialist",
  });
  assert.notEqual(createMissingAgentIssueDraftFingerprint(edited), draftFingerprint);
  assert.equal(
    createMissingAgentDuplicateSearchFingerprint(edited),
    searchFingerprint,
  );
  assert.match(
    extensionSource,
    /generatedDrafts\.delete\(message\.id\);\s*duplicateSearches\.delete\(message\.id\);\s*await mutateMissingAgentRecords/,
  );
  assert.match(extensionSource, /selected candidate is stale or no longer matches the saved request marker/);
  assert.match(extensionSource, /Refresh the marker search for the saved request/);
});

test("Aro contract and Requests UI expose the saved-draft review flow", () => {
  assert.match(aroAgent, /NO_RIGHT_FIT and Missing-Agent Requests/);
  assert.match(aroAgent, /aroRecordMissingAgentRequest/);
  assert.match(aroAgent, /UtopikPrompt\/aro-agents-for-copilot/);
  assert.match(aroAgent, /panel\s+was opened and refreshed/i);
  assert.match(aroAgent, /focus was requested, not obtained/i);
  assert.match(aroAgent, /Review.*File report.*Edit.*Suppress.*Defer/s);
  assert.match(aroAgent, /Suppressed and deferred records remain local/);
  assert.match(aroAgent, /inspect the tool's structured result/i);
  assert.match(aroAgent, /documented canonical[\s\S]*snake_case schema/i);
  assert.match(extensionSource, /aro-mgmt\.requests/);
  assert.match(extensionSource, /Local draft ready/);
  assert.match(extensionSource, /"check-github": "Check GitHub"/);
  const requestsStart = extensionSource.indexOf("async function openMissingAgentRequests");
  const requestsEnd = extensionSource.indexOf("async function openRoutingInsights", requestsStart);
  const requestsUi = extensionSource.slice(requestsStart, requestsEnd);
  assert.doesNotMatch(requestsUi, /class="button-icon"|✓|↶|↗|◷|⊘|&#128193;/);
  assert.match(extensionSource, /class="action-overflow"[\s\S]*secondaryActions/);
  assert.doesNotMatch(extensionSource, /Legacy linked issue|legacy link|needsMigration/i);
  assert.match(extensionSource, /reviewMissingAgentRequest/);
  assert.match(extensionSource, /deferMissingAgentRequest/);
  assert.match(extensionSource, /suppressMissingAgentRequest/);
  assert.match(extensionSource, /<section class="request/);
  assert.match(extensionSource, /Suggested agent name/);
  assert.match(extensionSource, /Reusable agent responsibility/);
  assert.match(
    extensionSource,
    /Describe a repeatable capability, not a one-off deliverable or example/,
  );
  assert.match(extensionSource, /class="essential-field tools-field">Required tools/);
  assert.match(extensionSource, /Scope \/ exclusions/);
  assert.match(extensionSource, /Acceptance criteria/);
  assert.match(
    extensionSource,
    /showActionError\(button, "Complete all five essential fields before saving changes\."/,
  );
  assert.match(extensionSource, /Why it is needed \(optional\)/);
  assert.match(extensionSource, /Supporting notes \(optional\)/);
  assert.match(extensionSource, /data-edit-tools=/);
  assert.match(extensionSource, /data-tool-search=/);
  assert.match(extensionSource, /data-add-custom-tool=/);
  assert.match(extensionSource, /chip\.className = "tool-chip"/);
  assert.match(extensionSource, /getHarnessToolOptions/);
  assert.match(extensionSource, /vscode\.lm\?\.tools/);
  assert.match(extensionSource, /class="tool-picker"/);
  assert.match(extensionSource, /data-tool-checkbox=/);
  assert.match(extensionSource, /<details class="technical-details request-details">\s*<summary data-request-details-summary aria-expanded="false">More details<\/summary>/);
  assert.doesNotMatch(extensionSource, /<details class="technical-details request-details" open/);
  assert.match(extensionSource, /detail-card/);
  assert.doesNotMatch(extensionSource, /data-manual-link|saveMissingAgentManualLink|Manual issue link/);
  assert.doesNotMatch(extensionSource, /data-custom-tool|class="custom-tool"/);
  assert.match(extensionSource, />Generate draft<\/button>/);
  assert.match(extensionSource, /data-search-duplicates=/);
  assert.match(
    extensionSource,
    /data-search-duplicates="\$\{escapeHtml\(record\.id\)\}"\$\{requestStore\.readOnly \? " disabled" : ""\}/,
  );
  assert.doesNotMatch(extensionSource, /data-duplicate-creator=/);
  assert.doesNotMatch(extensionSource, /buildIssueDraftUrl/);
  assert.match(agentManagerSource, /\[NO_RIGHT_FIT\] \$\{fields\.suggestedRole\}/);
  assert.match(agentManagerSource, /### Requested task/);
  assert.match(agentManagerSource, /### Suggested agent role/);
  assert.match(agentManagerSource, /### Required tools/);
  assert.match(agentManagerSource, /### Reason/);
  assert.match(agentManagerSource, /### Evidence/);
  assert.doesNotMatch(extensionSource, /### Expected outcome/);
  const issueBuilderStart = extensionSource.indexOf("function buildIssueTarget");
  const issueBuilderEnd = extensionSource.indexOf("async function generateIssueDraftWithModel");
  assert.ok(issueBuilderStart >= 0 && issueBuilderEnd > issueBuilderStart);
  const issueBuilder = extensionSource.slice(issueBuilderStart, issueBuilderEnd);
  assert.doesNotMatch(issueBuilder, /<details>|<summary>|^## /m);
  assert.match(extensionSource, /actionConfig\.primary/);
  assert.match(extensionSource, /Discard the unsaved request edits and continue with this action/);
  assert.match(extensionSource, /data-action="\$\{escapeHtml\(action\)\}"/);
  assert.match(extensionSource, /deleteMissingAgentRequest/);
  assert.match(extensionSource, /Delete this local missing-agent request/);
  assert.match(extensionSource, /GitHub issues were not changed/);
  assert.doesNotMatch(extensionSource, /"Delete",\s*"Cancel"/);
  assert.match(extensionSource, /showWarningMessage\(\s*"Send only the saved Requested task/);
  assert.match(extensionSource, /showWarningMessage\(\s*"Check GitHub for this request's exact marker/);
  assert.match(extensionSource, /dirtyForms\.has\(id\).*Only saved request fields/s);
  const renderStart = extensionSource.indexOf("function render()", requestsStart);
  const renderEnd = extensionSource.indexOf("panel.webview.onDidReceiveMessage", renderStart);
  const renderSource = extensionSource.slice(renderStart, renderEnd);
  assert.doesNotMatch(renderSource, /window\.confirm/);
  assert.match(renderSource, /showActionError\(button/);
  const requestMarkup = renderSource.slice(
    renderSource.indexOf('<section class="request'),
    renderSource.indexOf("</section>`;"),
  );
  const coreMarkup = requestMarkup.slice(
    0,
    requestMarkup.indexOf('<details class="technical-details request-details">'),
  );
  assert.equal((coreMarkup.match(/\$\{primaryAction\}/g) ?? []).length, 1);
  assert.match(coreMarkup, /Suggested agent name/);
  assert.match(coreMarkup, /Reusable agent responsibility/);
  assert.match(coreMarkup, /tools-field">Required tools/);
  assert.match(coreMarkup, /Scope \/ exclusions/);
  assert.match(coreMarkup, /Acceptance criteria/);
  assert.match(coreMarkup, /data-edit-task=|data-edit-scope-exclusions=|data-edit-acceptance-criteria=/);
  assert.doesNotMatch(coreMarkup, /data-edit-reason=|data-edit-evidence=|data-generate-draft=|data-search-duplicates=/);
  assert.match(coreMarkup, /class="action-overflow"/);
  assert.match(coreMarkup, /More actions/);
  assert.match(requestMarkup, /data-tool-search=/);
  assert.match(requestMarkup, /data-add-custom-tool=/);
  assert.match(requestMarkup, /data-search-duplicates=/);
  assert.match(requestMarkup, /data-generate-draft=/);
  assert.ok(requestMarkup.indexOf('<details class="technical-details request-details">')
    < requestMarkup.indexOf('data-search-duplicates='));
  assert.doesNotMatch(renderSource, /generateIssueDraftWithModel\(|searchGitHubIssueCandidates\(|authentication\.getSession|fetch\(/);
});

test("opaque request IDs are stable and hidden in browser drafts", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  const repeated = normalizeMissingAgentRequest(record);
  assert.equal(repeated.id, record.id);
  assert.match(record.id, /^nmr-[0-9a-f-]{36}$/);
  assert.equal(
    getMissingAgentRequestMarker(record),
    `<!-- aro-request: ${record.id} -->`,
  );
  const draft = createMissingAgentLocalIssueDraft(record);
  assert.match(
    buildMissingAgentIssueDraftBody(draft, record),
    new RegExp(`^<!-- aro-request: ${record.id} -->$`, "m"),
  );
});

test("GitHub draft URL encodes clean raw Markdown exactly once", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    requiredTools: ["read", "edit"],
    reason: "No specialist",
    evidence: "Roster check completed.",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "reviewed",
  });
  const draft = createMissingAgentLocalIssueDraft(record);
  const draftUrl = buildMissingAgentGitHubDraftUrl(draft, record);
  const parsed = new URL(draftUrl);
  const body = parsed.searchParams.get("body");
  const headings = [
    "### Requested task",
    "### Suggested agent role",
    "### Required tools",
    "### Reason",
    "### Evidence",
    "### ARO tracking",
  ];

  assert.equal(parsed.searchParams.get("title"), draft.title);
  assert.doesNotMatch(draftUrl, /%2523%2523%2523/i);
  assert.doesNotMatch(body, /%23%23%23/i);
  for (const heading of headings) {
    assert.equal(body.split(heading).length - 1, 1, `${heading} appears once`);
  }
  assert.equal(
    body.match(/<!-- aro-request: nmr-[0-9a-f-]{36} -->/g)?.length,
    1,
  );
  assert.doesNotMatch(body, /ARO-REQUEST:/);
  assert.equal(hasExactMissingAgentMarker(body, getMissingAgentRequestMarker(record)), true);
});

test("marker search is exact, GET-only, and never auto-links candidates", async () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "routed",
  });
  const calls = [];
  const result = await searchGitHubIssueCandidatesByMarker(
    record,
    async (url, options) => {
      calls.push({ url, options });
      return {
        ok: true,
        async json() {
          return {
            items: [{
              html_url: `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/77`,
              number: 77,
              title: "Found",
              user: { login: "OctoCat" },
              body: getMissingAgentRequestMarker(record),
              state: "open",
            }],
          };
        },
      };
    },
    "",
  );
  assert.equal(calls.length, 1);
  assert.equal(calls[0].options.method, "GET");
  assert.doesNotMatch(calls[0].url, /author:/);
  assert.match(
    decodeURIComponent(calls[0].url),
    /in:body "<!-- aro-request: nmr-/,
  );
  assert.equal(result.candidates.length, 1);
  assert.equal(record.existingIssue, null);
});

test("paste links require an exact canonical URL and use a direct mocked GET", async () => {
  assert.deepEqual(normalizeCanonicalGitHubIssueUrl(
    `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/12`,
  ), {
    url: `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/12`,
    number: 12,
    repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
  });
  for (const invalid of [
    `http://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/12`,
    `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/12/`,
    `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/12?x=1`,
    `https://github.com/other/repo/issues/12`,
  ]) {
    assert.equal(normalizeCanonicalGitHubIssueUrl(invalid), null);
  }
  let request;
  const response = await getGitHubIssueByNumber(12, async (url, options) => {
    request = { url, options };
    return { ok: true, async json() { return { number: 12 }; } };
  });
  assert.equal(response.ok, true);
  assert.equal(request.options.method, "GET");
  assert.match(request.url, /\/issues\/12$/);
});

test("refresh updates issue state and failures preserve prior link and cache", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requestedTask: "Build a UI",
    suggestedRole: "UI Specialist",
    reason: "No specialist",
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    status: "duplicate",
  });
  const linked = createMissingAgentSelectedIssue({
    html_url: `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/5`,
    number: 5,
    title: "Original",
    user: { login: "OctoCat" },
    body: getMissingAgentRequestMarker(record),
    state: "open",
    updated_at: "2026-01-01T00:00:00.000Z",
  }, record);
  const refreshed = refreshMissingAgentIssue(linked, {
    ...linked,
    html_url: linked.url,
    body: linked.marker,
    title: "Updated",
    state: "closed",
    user: { login: "OctoCat" },
    updated_at: "2026-02-01T00:00:00.000Z",
  }, record, "2026-02-02T00:00:00.000Z");
  assert.equal(refreshed.title, "Updated");
  assert.equal(refreshed.issueState, "closed");
  assert.equal(withMissingAgentIssueSyncFailure(
    refreshed,
    "offline",
    "GitHub could not be reached.",
    "2026-02-03T00:00:00.000Z",
  ).url, refreshed.url);
  const failed = withMissingAgentIssueSyncFailure(refreshed, "offline", "offline");
  assert.equal(failed.title, "Updated");
  assert.equal(failed.issueState, "closed");
  assert.equal(failed.syncResult, "offline");
});

test("GitHub read failures are concise classified states without raw bodies", async () => {
  for (const [status, result] of [
    [401, "auth_required"],
    [403, "rate_limited"],
    [404, "not_found"],
  ]) {
    const response = await readGitHubJson("https://api.github.test", async () => ({
      ok: false,
      status,
      async text() { return "raw secret response"; },
    }));
    assert.equal(response.result, result);
    assert.doesNotMatch(JSON.stringify(response), /raw secret response/);
  }
  const offline = await readGitHubJson("https://api.github.test", async () => {
    throw new Error("socket secret");
  });
  assert.equal(offline.result, "offline");
  assert.doesNotMatch(JSON.stringify(offline), /socket secret/);
});

test("Requests use minimal active-session auth and browser-only draft creation", () => {
  assert.match(extensionSource, /getSession\(\s*"github",\s*\[\],\s*\{ createIfNone: false \}/);
  assert.match(extensionSource, /vscode\.env\.openExternal\(vscode\.Uri\.parse\(draftUrl\)\)/);
  assert.doesNotMatch(extensionSource, /method: "POST"|method: "PATCH"|issues\/comments/);
  assert.match(extensionSource, /Check GitHub[\s\S]*Paste issue link[\s\S]*Later/);
});
