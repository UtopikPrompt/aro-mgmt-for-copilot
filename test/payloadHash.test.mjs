import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { hashUtf8Payload, registerPayloadHashTool } = require("../src/payloadHash.js");
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const extensionSource = readFileSync(new URL("../src/extension.js", import.meta.url), "utf8");
const aroAgent = readFileSync(new URL("../agents/Aro.agent.md", import.meta.url), "utf8");
const executionFlow = readFileSync(
  new URL("../docs/approved-execution-flow.md", import.meta.url),
  "utf8",
);

test("SHA-256 hashes exact UTF-8 payload text", () => {
  assert.equal(
    hashUtf8Payload("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  assert.equal(
    hashUtf8Payload(" hello\n"),
    "77cf7aed39921ddd7fece3a0c8a95b57ba1d2f33d1a127f6f24c9dca12f66375",
  );
  assert.equal(
    hashUtf8Payload("Aro 🔒"),
    "01751a58aa3822227dc1cad78dec1242cf0b40bf3a47ceb7d4f7075b7e2e4005",
  );
  assert.notEqual(hashUtf8Payload("abc"), hashUtf8Payload("abc\n"));
  assert.throws(() => hashUtf8Payload(null), TypeError);
});

test("plan revisions and worker returns get distinct exact-payload hashes", () => {
  const canonicalApprovedEnvelope =
    "{\"planId\":\"aro-coverage-all-20261229\",\"scope\":[\"docs/testing/regression-prompts.md\",\"src/regressionSchema.js\",\"src/regressionRunner.js\",\"test/regressionRunner.test.mjs\",\"test/regressionChatHandoff.test.mjs\",\"test/worktreeSession.test.mjs\",\"test/modelRouting.test.mjs\",\"test/dispatchEvidence.test.mjs\",\"test/qualityEvidence.test.mjs\",\"test/payloadHash.test.mjs\",\"test/missingAgentRequests.test.mjs\",\"test/phase2Cleanup.test.mjs\"],\"worktreeRules\":[\"inspect git status and diff before editing\",\"preserve unrelated and newly appearing changes\",\"inspect target hunks and proceed only without overlap or semantic conflict\",\"no reset restore clean stash force or worktree deletion\"],\"implementation\":[\"complete approved-plan lifecycle coverage\",\"fingerprint and callback timing coverage\",\"Preflight revision coverage\",\"Quality actual-result evidence\",\"reroute and NO_RIGHT_FIT coverage\",\"worktree cleanup lifecycle coverage\",\"model provenance coverage\",\"strengthen catalog only where unsupported runtime claims exist\"],\"constraints\":[\"no test-only production behavior\",\"no mocks\",\"no weakening schema or callback validation\",\"no invented routing or inventory provenance\",\"preserve legitimate enum alternatives\",\"add focused tests only\",\"run targeted suites lint and full suite\",\"clean only task-created temp artifacts\"],\"owner\":\"Aro · Generalist\",\"modelRoute\":\"exact route returned only by the host dispatch preparation; model identity unavailable to coordinator and must not be inferred\"}";
  assert.equal(
    hashUtf8Payload(canonicalApprovedEnvelope),
    "616534599fd0b0b503dd5e131dc58808a82666a08e682177b96c3190834df39e",
  );

  const originalPlan = JSON.stringify({
    planId: "aro-coverage-all-20261229",
    purpose: "execution",
    items: ["catalog alignment", "focused tests"],
  });
  const revisedPlan = JSON.stringify({
    planId: "aro-coverage-all-20261229",
    purpose: "execution",
    items: ["catalog alignment", "focused tests", "finalization evidence"],
  });
  const originalHash = hashUtf8Payload(originalPlan);
  const revisedHash = hashUtf8Payload(revisedPlan);

  assert.match(originalHash, /^[0-9a-f]{64}$/);
  assert.match(revisedHash, /^[0-9a-f]{64}$/);
  assert.notEqual(originalHash, revisedHash);
  assert.notEqual(originalHash, hashUtf8Payload(`${originalPlan}\n`));

  const workerPayload = "complete worker result";
  assert.equal(
    hashUtf8Payload(workerPayload),
    "589f3d31864b0be3c266f29e73c98f71fd28e1f82ab2f74a8de96078da04e0c5",
  );
});

test("registered Language Model tool hashes only its supplied payload", async () => {
  let registeredName;
  let registeredProvider;
  const disposable = { dispose() {} };
  const vscode = {
    lm: {
      registerTool(name, provider) {
        registeredName = name;
        registeredProvider = provider;
        return disposable;
      },
    },
  };
  const createResult = (value) => value;

  assert.equal(registerPayloadHashTool(vscode, createResult), disposable);
  assert.equal(registeredName, "aroHashPayload");
  assert.deepEqual(
    await registeredProvider.invoke({ input: { payload: "abc" } }),
    {
      algorithm: "SHA-256",
      sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    },
  );
  assert.deepEqual(
    await registeredProvider.invoke({ input: { payload: 42 } }),
    { status: "blocked", reason: "invalid-payload" },
  );
});

test("hash tool is activated, contributed, allowlisted, and documented", () => {
  const tool = manifest.contributes.languageModelTools.find(
    ({ name }) => name === "aroHashPayload",
  );
  assert.ok(tool);
  assert.equal(tool.toolReferenceName, "aroHashPayload");
  assert.equal(tool.canBeReferencedInPrompt, true);
  assert.deepEqual(tool.inputSchema.required, ["payload"]);
  assert.equal(tool.inputSchema.properties.payload.type, "string");
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.ok(manifest.activationEvents.includes("onLanguageModelTool:aroHashPayload"));
  assert.match(extensionSource, /require\("\.\/payloadHash"\)/);
  assert.match(
    extensionSource,
    /registerPayloadHashTool\(vscode, createLanguageModelToolResult\)/,
  );
  assert.match(aroAgent, /strict-tools-list:\s*true/);
  assert.match(
    aroAgent,
    /"UtopikPrompt\.aro-mgmt-for-copilot\/aroHashPayload"/,
  );
  assert.match(aroAgent, /For `workerResultHash`/);
  assert.match(executionFlow, /For a\s+`planFingerprint`/);
  assert.match(tool.modelDescription, /does not prove an invocation occurred/);
});

test("Aro agent requires preparation before its first agent invocation", () => {
  const gatePosition = aroAgent.indexOf("## Dispatch gate");
  const titlePosition = aroAgent.indexOf("# Aro");
  const rolePosition = aroAgent.indexOf("Aro is a thin coordinator.");

  assert.ok(gatePosition >= 0);
  assert.ok(titlePosition > gatePosition);
  assert.ok(rolePosition > gatePosition);
  assert.match(
    aroAgent,
    /Never invoke an agent or Generalist before `aroPrepareDispatch` succeeds/,
  );
  assert.match(
    aroAgent,
    /A `blocked` result stops that candidate/,
  );
  assert.match(
    aroAgent,
    /reroute or narrow scope only by its returned reason/,
  );
  assert.match(
    aroAgent,
    /A `ready` result invokes[\s\S]*the exact candidate and model route immediately/,
  );
  assert.match(
    aroAgent,
    /Call `aroCompleteDispatch` only after the invocation has returned/,
  );
  assert.match(
    aroAgent,
    /invoke every ready route through `aroInvokePreparedDispatch`/,
  );
});

test("prepared dispatch bridge is activated, contributed, and allowlisted", () => {
  const tool = manifest.contributes.languageModelTools.find(
    ({ name }) => name === "aroInvokePreparedDispatch",
  );
  assert.ok(tool);
  assert.deepEqual(tool.inputSchema.required, ["requestId", "prompt", "description"]);
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.ok(
    manifest.activationEvents.includes(
      "onLanguageModelTool:aroInvokePreparedDispatch",
    ),
  );
  assert.match(
    aroAgent,
    /"UtopikPrompt\.aro-mgmt-for-copilot\/aroInvokePreparedDispatch"/,
  );
});

test("Aro sends simple read-only document work directly without Preflight", () => {
  assert.match(
    aroAgent,
    /trivially bounded read-only document task[\s\S]*documentation\/read specialist directly/,
  );
  assert.match(aroAgent, /`purpose: planning`.*`planningMode: single`|`planning` with `planningMode: single`/);
  assert.match(aroAgent, /do not\s+invoke a Preflight Judge for that simple work/i);
  assert.match(
    aroAgent,
    /next action[\s\S]*never read or search/i,
  );
  assert.match(aroAgent, /never synthesize an opaque or alternate Judge identity/);

  assert.match(
    executionFlow,
    /simple read-only planning\s+does not go to Preflight/i,
  );
  assert.match(
    executionFlow,
    /immediate next action is[\s\S]*`aroInvokePreparedDispatch`[\s\S]*must not read or search/,
  );
  assert.match(
    executionFlow,
    /large or summarized result is not[\s\S]*Routing Matrix selection failed/,
  );
  assert.match(
    executionFlow,
    /never synthesize an\s+opaque or alternate Judge ID/,
  );
});

test("Aro routes project assessment by evidence ownership and never dispatches itself", () => {
  assert.match(aroAgent, /Never select Aro itself as a worker/);
  assert.match(
    aroAgent,
    /assessment evidence is already[\s\S]*Aro · Project Assessment Expert[\s\S]*`requiredTools: \[\]`/,
  );
  assert.match(
    aroAgent,
    /technical evidence collection[\s\S]*Aro · Context and Schema Auditor[\s\S]*`read` and `search`/,
  );
  assert.match(aroAgent, /do not invent\s+tools/);
  assert.match(aroAgent, /Aro · Generalist` only as the last resort/);
  assert.match(
    aroAgent,
    /Before any unapproved execution,[\s\S]*`planning` invocation[\s\S]*Approved[\s\S]*Preflight/,
  );

  const prepareStart = extensionSource.indexOf(
    'const prepareTool = vscode.lm.registerTool("aroPrepareDispatch"',
  );
  const selfBlock = extensionSource.indexOf(
    "isAroCoordinatorIdentity(",
    prepareStart,
  );
  const opaqueBlock = extensionSource.indexOf(
    "const opaqueCandidate = /^vscode-agent-/i.test(input.candidateAgentId);",
  );
  const catalogWork = extensionSource.indexOf(
    "const candidateResult = normalizePrepareCatalogResult(normalized);",
    prepareStart,
  );
  const policyWork = extensionSource.indexOf(
    "invokeRegisteredModelPolicy",
    prepareStart,
  );

  assert.ok(prepareStart >= 0);
  assert.ok(selfBlock > prepareStart);
  assert.ok(opaqueBlock > 0);
  assert.ok(catalogWork > selfBlock);
  assert.ok(policyWork > selfBlock);
  assert.match(extensionSource, /coordinator-self-dispatch-not-allowed/);
  assert.match(extensionSource, /opaque-runtime-attestation-required/);
  assert.match(extensionSource, /candidate-runtime-id-not-found/);
  assert.match(extensionSource, /candidate-runtime-attestation-invalid/);
  assert.match(extensionSource, /aroInvokePreparedDispatch/);
  assert.match(extensionSource, /prepared-dispatch-not-invoked/);
  assert.match(extensionSource, /vscode\.lm\.invokeTool\(\s*"runSubagent"/);
  assert.match(aroAgent, /invocation-result-unavailable/);
  assert.match(aroAgent, /do not use `"none"`/);
  assert.doesNotMatch(aroAgent, /read `none`/);
});

test("agent worktree policy blocks genuine hunk conflicts, not dirty files", () => {
  const agentFiles = [
    "../agents/Aro.agent.md",
    "../agents/Generalist.agent.md",
    "../agents/PreflightJudge.agent.md",
    "../agents/QualityJudge.agent.md",
  ];
  for (const file of agentFiles) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /dirty worktree/i);
    assert.match(source, /target (?:file )?hunks|same-hunk|actual target hunks/i);
    assert.match(source, /not (?:a |itself a )?blocker|insufficient by itself/i);
  }
});

test("Aro advances bounded Needs revision verdicts without a dead end", () => {
  assert.match(aroAgent, /For `Needs revision`, automatically draft exactly one/);
  assert.match(aroAgent, /rehash the revised envelope/);
  assert.match(aroAgent, /register the revised\s+`purpose: planning` package/);
  assert.match(aroAgent, /Do not stop after a bare blocked label/);
  assert.match(
    readFileSync(new URL("../agents/PreflightJudge.agent.md", import.meta.url), "utf8"),
    /mechanically\s+applicable `Required follow-up`/,
  );
  const preflightAgent = readFileSync(
    new URL("../agents/PreflightJudge.agent.md", import.meta.url),
    "utf8",
  );
  assert.match(preflightAgent, /Require one exact `planId`, SHA-256 `planFingerprint`, and `planningMode`/);
  assert.match(preflightAgent, /Aro[\s\S]*records these with the plan references[\s\S]*approved worker identity/);
  assert.match(aroAgent, /rehash the revised envelope/);
  assert.match(aroAgent, /register the revised\s+`purpose: planning` package/);
});

test("Aro continues the complete approved plan through completion", () => {
  assert.match(aroAgent, /execute the complete approved plan/i);
  assert.match(aroAgent, /Preflight completion is only a gate/i);
  assert.match(aroAgent, /Before reporting completion, verify coverage/i);
  assert.match(executionFlow, /Completion requires coverage of every approved plan item/i);
});

test("Aro alone dispatches and every worker is instruction-bound to direct execution", () => {
  const workerFiles = [
    "../agents/Generalist.agent.md",
    "../agents/PreflightJudge.agent.md",
    "../agents/QualityJudge.agent.md",
  ];

  assert.match(aroAgent, /Aro is the sole dispatcher/i);
  assert.match(aroAgent, /every dispatch prompt must require direct work/i);
  assert.match(aroAgent, /prohibit nested or recursive delegation/i);
  assert.match(aroAgent, /REROUTE: missing capability=.*partial evidence=/i);
  assert.match(aroAgent, /Reject any result that attempts or reports nested dispatch as a policy\s+violation/i);
  assert.match(aroAgent, /do not accept it as completed work/i);
  assert.match(aroAgent, /aroInvokePreparedDispatch/);
  assert.doesNotMatch(aroAgent, /^tools: \[[^\]]*\bagent\b/m);

  const generalist = readFileSync(
    new URL("../agents/Generalist.agent.md", import.meta.url),
    "utf8",
  );
  assert.match(generalist, /^tools: \[ "\*" \]$/m);
  assert.match(generalist, /perform all assigned work directly/i);
  assert.match(generalist, /hooks:[\s\S]*preToolUse:[\s\S]*runsubagent/);

  for (const file of workerFiles) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    assert.match(source, /(?:perform .* directly|directly\. Never invoke)/i);
    assert.match(source, /never invoke|nested dispatch/i);
    assert.match(source, /REROUTE|reroute.*Aro/i);
    assert.match(source, /hooks:[\s\S]*permissionDecision:"deny"/);
  }
});

test("worker preToolUse hooks deny host delegation and coordinator tools", () => {
  for (const file of [
    "../agents/Generalist.agent.md",
    "../agents/PreflightJudge.agent.md",
    "../agents/QualityJudge.agent.md",
  ]) {
    const source = readFileSync(new URL(file, import.meta.url), "utf8");
    const match = source.match(
      /args:\s*\r?\n\s*-\s+-e\s*\r?\n\s*-\s+\|\r?\n([\s\S]*?)\r?\n\s+timeoutSec:/,
    );
    assert.ok(match, `${file} must contain an inline preToolUse hook`);
    const lines = match[1].split("\n");
    const indent = Math.min(
      ...lines.filter((line) => line.trim()).map(
        (line) => line.length - line.trimStart().length,
      ),
    );
    const code = lines.map((line) => line.slice(indent)).join("\n");
    for (const toolName of [
      "runSubagent",
      "task",
      "aroInvokePreparedDispatch",
      "UtopikPrompt.aro-mgmt-for-copilot/aroInvokePreparedDispatch",
    ]) {
      const result = spawnSync(process.execPath, ["-e", code], {
        input: JSON.stringify({ toolName }),
        encoding: "utf8",
      });
      assert.equal(result.status, 0, result.stderr);
      assert.equal(
        JSON.parse(result.stdout).permissionDecision,
        "deny",
        `${file} allowed ${toolName}`,
      );
    }
    const allowed = spawnSync(process.execPath, ["-e", code], {
      input: JSON.stringify({ toolName: "read" }),
      encoding: "utf8",
    });
    assert.equal(allowed.status, 0, allowed.stderr);
    assert.deepEqual(JSON.parse(allowed.stdout), {});
  }
});
