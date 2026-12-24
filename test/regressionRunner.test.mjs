import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  REGRESSION_CALLBACK_TTL_MS,
  createRegressionRunner,
} = require("../src/regressionRunner.js");

function createStore() {
  const values = new Map();
  return {
    get(key) {
      const value = values.get(key);
      return value === undefined ? undefined : structuredClone(value);
    },
    async update(key, value) {
      values.set(key, structuredClone(value));
    },
  };
}

function createHarness(start = "2026-01-01T00:00:00.000Z") {
  const stateStore = createStore();
  let now = new Date(start);
  let prompt = "";
  const runner = createRegressionRunner({
    stateStore,
    catalogPath: fileURLToPath(
      new URL("../docs/testing/regression-prompts.md", import.meta.url),
    ),
    clock: () => new Date(now),
    handoff: async (value) => {
      prompt = value;
    },
  });
  return {
    runner,
    stateStore,
    getPrompt: () => prompt,
    setNow: (value) => {
      now = new Date(value);
    },
  };
}

function completionInput(result, ids) {
  return {
    ...ids,
    result,
    evidence: {
      attestation: {
        source: "management-completion-tool",
        method: "coordinator-attested",
        hostObserved: false,
      },
      worktree: {
        status: result.worktree_preservation,
        source: "coordinator-attested",
      },
      profile: {
        extensionMode: "development",
        isolation: "user-attested",
      },
      checks: [{ name: "smoke", outcome: "passed" }],
    },
  };
}

async function begin(runner) {
  return runner.begin({
    catalogId: "RP-01",
    preflight: {
      confirmed: true,
      worktree: "preserved",
      profileIsolation: "user-attested",
    },
  });
}

test("handoff exposes only non-secret linkage and completion is one-shot", async () => {
  const harness = createHarness();
  const started = await begin(harness.runner);
  const prompt = harness.getPrompt();
  assert.equal(started.outcome, "HANDOFF_ACCEPTED");
  assert.match(prompt, /Run ID: run-/);
  assert.match(prompt, /Correlation ID: correlation-/);
  assert.match(prompt, /Request ID: request-/);
  assert.doesNotMatch(prompt, /callbackToken|callbackChallenge|bearer token/i);
  assert.match(prompt, /non-secret workflow linkage/);

  const run = harness.runner.get(started.runId);
  assert.equal(run.attempts[0].expiresAt, new Date(
    Date.parse("2026-01-01T00:00:00.000Z") + REGRESSION_CALLBACK_TTL_MS,
  ).toISOString());
  assert.equal("callbackToken" in run.attempts[0], false);

  const entry = harness.runner.readCatalog().entries.find(({ id }) => id === "RP-01");
  const ids = {
    runId: started.runId,
    correlationId: started.correlationId,
    requestId: started.requestId,
  };
  const completed = await harness.runner.complete(completionInput(entry.expected, ids));
  assert.equal(completed.accepted, true);
  assert.equal(harness.runner.get(ids.runId).attempts[0].terminalState, "COMPLETED");
  assert.deepEqual(
    await harness.runner.complete(completionInput(entry.expected, ids)),
    { accepted: false, reason: "attempt-already-finalized" },
  );
});

test("expiry atomically finalizes a late exact correlation as UNKNOWN", async () => {
  const harness = createHarness();
  const started = await begin(harness.runner);
  const entry = harness.runner.readCatalog().entries.find(({ id }) => id === "RP-01");
  const ids = {
    runId: started.runId,
    correlationId: started.correlationId,
    requestId: started.requestId,
  };
  harness.setNow("2026-01-01T00:30:00.000Z");

  const result = await harness.runner.complete(completionInput(entry.expected, ids));
  assert.deepEqual(result, { accepted: false, reason: "callback-window-expired" });
  const run = harness.runner.get(ids.runId);
  assert.equal(run.attempts[0].terminalState, "UNKNOWN");
  assert.equal(run.events.at(-1).type, "finalized-unknown");
  assert.equal(run.events.at(-1).reason, "callback-window-expired");
});

test("completion requires the exact active correlation and request linkage", async () => {
  const harness = createHarness();
  const started = await begin(harness.runner);
  const entry = harness.runner.readCatalog().entries.find(({ id }) => id === "RP-01");
  const result = await harness.runner.complete(completionInput(entry.expected, {
    runId: started.runId,
    correlationId: started.correlationId,
    requestId: "request-not-the-active-one",
  }));
  assert.deepEqual(result, { accepted: false, reason: "active-correlation-not-found" });
  assert.equal(harness.runner.get(started.runId).attempts[0].terminalState, "ACTIVE");
});
