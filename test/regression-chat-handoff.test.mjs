import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  ARO_CHAT_MODE,
  CHAT_MODE,
  createRegressionChatHandoff,
} = require("../dist/host/regression-chat-handoff.cjs");

test("production contributes Aro as the contributed Chat agent", () => {
  const packageJson = JSON.parse(readFileSync(
    fileURLToPath(new URL("../package.json", import.meta.url)),
    "utf8",
  ));
  assert.ok(packageJson.contributes.chatAgents.some(({ path: agentPath }) =>
    agentPath === "./agents/Aro.agent.md"));
});

test("handoff does not inject @Aro or use a generic language-model fallback", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../dist/host/regression-chat-handoff.cjs", import.meta.url)),
    "utf8",
  );
  assert.doesNotMatch(source, /@Aro|vscode\.lm|sendRequest/);
});

test("opens a new Copilot Chat in the contributed Aro mode with the exact regression query", async () => {
  const commands = [];
  const callback = Promise.resolve({ accepted: true, outcome: "PASS" });
  const vscode = {
    commands: {
      async executeCommand(command, argument) {
        commands.push({ command, argument });
      },
    },
  };
  const openChat = createRegressionChatHandoff(vscode);
  const request = {
    query: "Run ID: run-1\nCorrelation ID: correlation-1\nRequest ID: request-1\nExecute RP-01.",
    runId: "run-1",
    correlationId: "correlation-1",
    requestId: "request-1",
    scenarioPrompt: "Execute RP-01.",
    callback,
  };
  let handoffStarted = false;

  assert.deepEqual(await openChat({
    ...request,
    onHandoff: () => { handoffStarted = true; },
  }), { accepted: true, outcome: "PASS" });

  assert.deepEqual(commands, [
    { command: "workbench.action.chat.newChat", argument: undefined },
    {
      command: "workbench.action.chat.open",
      argument: {
        mode: CHAT_MODE,
        query: request.query,
        isPartialQuery: false,
      },
    },
  ]);
  assert.equal(ARO_CHAT_MODE, "Aro");
  assert.equal(CHAT_MODE, "Aro");
  assert.equal(handoffStarted, true);
});

test("builds an exact Aro handoff from identifiers and the supplied scenario prompt", async () => {
  const commands = [];
  const callback = Promise.resolve({ accepted: true, outcome: "PASS" });
  const vscode = {
    commands: {
      async executeCommand(command, argument) {
        commands.push({ command, argument });
      },
    },
  };
  const openChat = createRegressionChatHandoff(vscode);

  await openChat({
    runId: "run-exact",
    correlationId: "correlation-exact",
    requestId: "request-exact",
    scenarioPrompt: "Execute supplied scenario exactly.",
    callback,
  });

  assert.deepEqual(commands, [
    { command: "workbench.action.chat.newChat", argument: undefined },
    {
      command: "workbench.action.chat.open",
      argument: {
        mode: "Aro",
        query:
          "Run ID: run-exact\n"
          + "Correlation ID: correlation-exact\n"
          + "Request ID: request-exact\n"
          + "Execute supplied scenario exactly.",
        isPartialQuery: false,
      },
    },
  ]);
});

test("rejects mismatched IDs or scenario prompts instead of opening generic Chat", async () => {
  const commands = [];
  const openChat = createRegressionChatHandoff({
    commands: {
      async executeCommand(command, argument) {
        commands.push({ command, argument });
      },
    },
  });

  await assert.rejects(openChat({
    query: "Run ID: wrong-run\nCorrelation ID: correlation-1\nRequest ID: request-1\nExecute RP-01.",
    runId: "run-1",
    correlationId: "correlation-1",
    requestId: "request-1",
    scenarioPrompt: "Execute RP-01.",
    callback: Promise.resolve(),
  }), /exact run identifiers/);

  await assert.rejects(openChat({
    query: "Run ID: run-1\nCorrelation ID: correlation-1\nRequest ID: request-1\nExecute RP-02.",
    runId: "run-1",
    correlationId: "correlation-1",
    requestId: "request-1",
    scenarioPrompt: "Execute RP-01.",
    callback: Promise.resolve(),
  }), /supplied scenario prompt/);

  await assert.rejects(openChat({
    runId: "run-1",
    correlationId: "correlation-1",
    requestId: "request-1",
    callback: Promise.resolve(),
  }), /required/);

  assert.deepEqual(commands, []);
});

