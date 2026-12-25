import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  CHAT_MODE,
  createRegressionChatHandoff,
} = require("../src/regressionChatHandoff.js");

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
  assert.equal(CHAT_MODE, "Aro");
  assert.equal(handoffStarted, true);
});

