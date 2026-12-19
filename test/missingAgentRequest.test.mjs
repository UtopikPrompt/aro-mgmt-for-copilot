import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import {
  MISSING_AGENT_REQUESTS_KEY,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  NO_RIGHT_FIT_ISSUE_TYPE,
  NO_RIGHT_FIT_LABEL,
  sanitizeMissingAgentText,
  createMissingAgentDedupKey,
  normalizeMissingAgentRequest,
  normalizeMissingAgentRequestHistory,
  deduplicateMissingAgentRequests,
  summarizeMissingAgentRequests,
} from "../src/agentManager.js";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));
const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
const extensionSource = fs.readFileSync(path.join(root, "src", "extension.js"), "utf8");

test("NO_RIGHT_FIT requests are privacy-safe and normalized", () => {
  assert.equal(
    MISSING_AGENT_REQUESTS_KEY,
    "aro-mgmt.missingAgentRequests.v1",
  );
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requested_task: "Implement React UI for alice@example.com at C:\\Users\\private\\repo",
    attempted_specialists: ["Aro · React and Vite Specialist"],
    searched_specialists: ["Aro · React and Vite Specialist"],
    required_tools: ["read", "search", "edit", "execute", "web"],
    reason: "No specialist exposes the VS Code webview tool",
    suggested_role: "React and VS Code UI Specialist",
    evidence: "Bearer secret-token-123 was considered but not stored",
    dedup_key: "",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
  });
  assert.ok(record);
  assert.equal(record.event, "NO_RIGHT_FIT");
  assert.equal(record.status, "review");
  assert.equal(record.targetRepository, "UtopikPrompt/aro-agents-for-copilot");
  assert.equal(record.privacy.rawSensitiveValuesIncluded, false);
  assert.deepEqual(record.requiredTools, ["read", "search", "edit", "execute", "web"]);
  assert.match(record.requestedTask, /\[REDACTED:PERSON\]/);
  assert.match(record.requestedTask, /\[REDACTED:PATH\]/);
  assert.match(record.evidence, /\[REDACTED:SECRET\]/);
  assert.doesNotMatch(JSON.stringify(record), /alice@example\.com|C:\\Users|secret-token-123/i);
  assert.match(record.dedupKey, /^nmr-[a-f0-9]{16}$/);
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
  assert.equal(NO_RIGHT_FIT_ISSUE_TYPE, "Feature");
  assert.equal(NO_RIGHT_FIT_LABEL, "agent-request");
  const base = {
    event: "NO_RIGHT_FIT",
    requested_task: "Add an unlisted capability",
    attempted_specialists: ["Aro · Emergency Generalist"],
    reason: "No dedicated or emergency route safely fits",
    suggested_role: "Missing Agent Specialist",
    evidence: "Roster and policy checks completed",
  };
  assert.equal(
    normalizeMissingAgentRequest({
      ...base,
      target_repository: "someone-else/other-repository",
    }),
    null,
  );
  assert.ok(normalizeMissingAgentRequest({
    ...base,
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
  }));
});

test("missing-agent history deduplicates by privacy-safe key", () => {
  const record = normalizeMissingAgentRequest({
    event: "NO_RIGHT_FIT",
    requested_task: "Implement a VS Code webview",
    attempted_specialists: ["Aro · React and Vite Specialist"],
    reason: "No exposed specialist declared webview coverage",
    suggested_role: "React and VS Code UI Specialist",
    evidence: "Catalog and Routing Matrix checks",
    dedup_key: "nmr-ui-webview",
    target_repository: NO_RIGHT_FIT_TARGET_REPOSITORY,
  });
  assert.ok(record);
  const duplicate = deduplicateMissingAgentRequests(
    [record],
    { ...record, id: "another-id", status: "review" },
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
  assert.equal(
    tool.inputSchema.properties.target_repository.const,
    "UtopikPrompt/aro-agents-for-copilot",
  );
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.ok(tool.inputSchema.required.includes("dedup_key"));
});

test("Aro contract and Requests UI include the post-work review states", () => {
  assert.match(aroAgent, /NO_RIGHT_FIT and Missing-Agent Requests/);
  assert.match(aroAgent, /aroRecordMissingAgentRequest/);
  assert.match(aroAgent, /UtopikPrompt\/aro-agents-for-copilot/);
  assert.match(aroAgent, /Review.*File report.*Edit.*Suppress.*Defer/s);
  assert.match(aroAgent, /Suppressed and deferred records remain local/);
  assert.match(extensionSource, /aro-mgmt\.requests/);
  assert.match(extensionSource, /Draft opened for review/);
  assert.match(extensionSource, />Open draft<\/button>/);
  assert.doesNotMatch(extensionSource, /Open issue draft/);
  assert.match(extensionSource, /class="button-icon" aria-hidden="true"/);
  assert.match(
    extensionSource,
    /class="destructive-actions"[\s\S]*data-action="delete"/,
  );
  assert.match(extensionSource, /No issue was created|No issue is created automatically/);
  assert.match(extensionSource, /reviewMissingAgentRequest/);
  assert.match(extensionSource, /deferMissingAgentRequest/);
  assert.match(extensionSource, /suppressMissingAgentRequest/);
  assert.match(extensionSource, /<details class="request/);
  assert.match(extensionSource, /Required tools/);
  assert.match(extensionSource, /data-edit-tools=/);
  assert.match(extensionSource, /getHarnessToolOptions/);
  assert.match(extensionSource, /vscode\.lm\?\.tools/);
  assert.match(extensionSource, /class="tool-picker"/);
  assert.match(extensionSource, /data-tool-checkbox=/);
  assert.match(extensionSource, /<details class="technical-details">/);
  assert.match(extensionSource, /<summary>Details<\/summary>/);
  assert.match(extensionSource, /buildIssueDraftUrl/);
  assert.match(extensionSource, /type=\$\{encodeURIComponent\(NO_RIGHT_FIT_ISSUE_TYPE\)\}/);
  assert.match(extensionSource, /labels=\$\{encodeURIComponent\(NO_RIGHT_FIT_LABEL\)\}/);
  assert.match(extensionSource, /Missing agent: \$\{record\.suggestedRole\}/);
  assert.match(extensionSource, /\*\*Requested capability\*\*/);
  assert.match(extensionSource, /\*\*Why an agent is needed\*\*/);
  assert.match(extensionSource, /\*\*Suggested agent\*\*/);
  assert.match(extensionSource, /\*\*Acceptance criteria\*\*/);
  const issueBuilderStart = extensionSource.indexOf("function buildIssueTarget");
  const issueBuilderEnd = extensionSource.indexOf("function buildIssueDraftUrl");
  assert.ok(issueBuilderStart >= 0 && issueBuilderEnd > issueBuilderStart);
  const issueBuilder = extensionSource.slice(issueBuilderStart, issueBuilderEnd);
  assert.doesNotMatch(issueBuilder, /<details>|<summary>|^## /m);
  assert.match(extensionSource, /data-action="delete"/);
  assert.match(extensionSource, /deleteMissingAgentRequest/);
  assert.match(extensionSource, /Delete this local missing-agent request/);
  assert.match(extensionSource, /GitHub issues were not changed/);
  assert.doesNotMatch(extensionSource, /"Delete",\s*"Cancel"/);
});
