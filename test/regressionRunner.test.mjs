import assert from "node:assert/strict";
import {
  existsSync,
  mkdtempSync,
  readFileSync,
  renameSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { createRequire } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import test, { after } from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  REGRESSION_EXECUTION_TTL_MS,
  REGRESSION_STORE_KEY,
  createRegressionRunner,
} = require("../src/regressionRunner.js");
const { parseRegressionCatalog } = require("../src/regressionSchema.js");

const temporaryDirectories = [];
after(() => {
  for (const directory of temporaryDirectories) {
    rmSync(directory, { recursive: true, force: true });
  }
});

const catalogPath = fileURLToPath(
  new URL("../docs/testing/regression-prompts.md", import.meta.url),
);
const catalog = parseRegressionCatalog(readFileSync(catalogPath, "utf8"));

function createStore() {
  const directory = mkdtempSync(path.join(tmpdir(), "aro-regression-state-"));
  temporaryDirectories.push(directory);
  const statePath = path.join(directory, "workspace-state.json");
  const read = () => existsSync(statePath)
    ? JSON.parse(readFileSync(statePath, "utf8"))
    : {};
  return {
    get(key) {
      return structuredClone(read()[key]);
    },
    async update(key, value) {
      const state = read();
      if (value === undefined) delete state[key];
      else state[key] = structuredClone(value);
      const staged = `${statePath}.staged`;
      writeFileSync(staged, `${JSON.stringify(state, null, 2)}\n`);
      renameSync(staged, statePath);
    },
  };
}

function createHarness({
  executeOverride,
  signalHandoff = true,
  start = "2026-01-01T00:00:00.000Z",
  stateStore = createStore(),
} = {}) {
  const executions = [];
  let now = new Date(start);
  let runner;
  const execute = async (request) => {
    executions.push({ ...request });
    if (signalHandoff) request.onHandoff?.();
    if (executeOverride) {
      const override = await executeOverride(request, {
        complete: (input) => runner.complete(input),
        catalog,
      });
      if (override !== undefined) return override;
    } else {
      const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
      const result = catalog.entries.find((entry) => entry.id === catalogId)?.expected;
      await runner.complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: structuredClone(result),
      });
    }
    return Promise.race([
      request.callback,
      new Promise((_, reject) => {
        request.signal.addEventListener("abort", () => {
          reject(new Error("local regression handoff aborted"));
        }, { once: true });
      }),
    ]);
  };
  runner = createRegressionRunner({
    stateStore,
    catalogPath,
    clock: () => new Date(now),
    execute,
  });
  return {
    runner,
    stateStore,
    executions,
    setNow(value) {
      now = new Date(value);
    },
  };
}

function preflight() {
  return {
    confirmed: true,
    worktree: "preserved",
    profileIsolation: "user-attested",
  };
}

async function waitFor(predicate) {
  for (let index = 0; index < 200; index += 1) {
    if (await predicate()) return;
    await new Promise((resolve) => setTimeout(resolve, 10));
  }
  assert.fail("condition was not reached");
}

test("Aro exposes the callback and its prompt requires exactly one post-completion invocation", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../agents/Aro.agent.md", import.meta.url)),
    "utf8",
  );
  const fragment = JSON.parse(readFileSync(
    fileURLToPath(
      new URL("../scripts/dev-host/regression-contributions.json", import.meta.url),
    ),
    "utf8",
  ));
  const callback = fragment.contributes.languageModelTools.find(
    ({ name }) => name === "aroCompleteRegressionAttempt",
  );
  assert.match(source, /aroCompleteRegressionAttempt.*exactly once/i);
  assert.match(source, /After every\s+required worker invocation has actually returned/i);
  assert.deepEqual(callback.inputSchema.required, [
    "runId", "correlationId", "requestId", "outcome", "result", "reason",
  ]);
  assert.deepEqual(callback.inputSchema.properties.reason.type, ["string", "null"]);
  assert.equal(callback.inputSchema.properties.reason.maxLength, 500);
  assert.equal(callback.inputSchema.additionalProperties, false);
  assert.equal(callback.inputSchema.properties.result.additionalProperties, false);
  assert.ok(fragment.activationEvents.includes(
    "onLanguageModelTool:aroCompleteRegressionAttempt",
  ));
});

test("callback validates exact IDs and result schema, then persists a scored result", async () => {
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      const result = catalog.entries[0].expected;
      const rejected = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: "wrong-request",
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(rejected.accepted, false);
      assert.equal(rejected.reason, "active-correlation-not-found");
      const invalid = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: { route: "single" },
      });
      assert.equal(invalid.accepted, false);
      assert.equal(invalid.reason, "invalid-input");
      const accepted = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(accepted.outcome, "PASS");
      return undefined;
    },
  });

  const completed = await harness.runner.begin({
    catalogId: "RP-01",
    preflight: preflight(),
  });

  assert.equal(completed.accepted, true);
  assert.equal(completed.outcome, "PASS");
  assert.equal(harness.executions.length, 1);
  const request = harness.executions[0];
  assert.match(request.query, /contributed Copilot Chat agent mode/i);
  assert.match(request.query, /Run ID: run-/);
  assert.match(request.query, /Correlation ID: correlation-/);
  assert.match(request.query, /Request ID: request-/);
  assert.match(request.query, /exactly once as the final regression action/i);
  const run = await harness.runner.get(completed.runId);
  assert.equal(run.attempts[0].completionMethod, "aro-chat-callback");
  assert.equal(run.events.at(-1).outcome, "PASS");
  assert.equal(run.events.at(-1).evidence.attestation.source, "aro-regression-completion-tool");
  assert.equal(
    run.attempts[0].expiresAt,
    new Date(Date.parse("2026-01-01T00:00:00.000Z") + REGRESSION_EXECUTION_TTL_MS)
      .toISOString(),
  );
  assert.doesNotMatch(JSON.stringify(run), /raw transcript|raw prompt|absolute user path/i);
});

test("missing execution confirmation is a visible global blocker and does not create a scenario result", async () => {
  const harness = createHarness();
  const result = await harness.runner.begin({ catalogId: "RP-01" });

  assert.equal(result.outcome, "NOT_EXECUTABLE");
  assert.equal(result.scope, "global");
  assert.match(harness.runner.lastExecutionResult().reason, /Explicit user execution confirmation is required/);
  assert.equal(harness.executions.length, 0);
  assert.deepEqual(await harness.runner.list(), []);
});

test("one confirmation advances the batch only after each callback reaches a terminal result", async () => {
  const harness = createHarness();
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03"],
  });
  const started = await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.equal(started.outcome, "AWAITING_CALLBACK");
  await waitFor(async () =>
    (await harness.runner.getBatch(batch.id)).progress.completed === 3
      && harness.runner.automationStatus() === null);
  assert.equal(harness.executions.length, 3);
  assert.equal((await harness.runner.getBatch(batch.id)).progress.completed, 3);
  const runs = await harness.runner.list();
  assert.deepEqual(
    runs.map((run) => run.attempts.at(-1).outcome).sort(),
    ["PASS", "PASS", "PASS"],
  );
});

test("a later Chat handoff is not opened while the prior callback is outstanding", async () => {
  const requests = [];
  const harness = createHarness({
    executeOverride: async (request) => {
      requests.push(request);
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01", "RP-02"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(harness.executions.length, 1);

  const first = requests[0];
  const completed = await harness.runner.complete({
    runId: first.runId,
    correlationId: first.correlationId,
    requestId: first.requestId,
    outcome: "completed",
    reason: null,
    result: catalog.entries[0].expected,
  });
  assert.equal(completed.outcome, "PASS");
  await waitFor(() => harness.executions.length === 2);
  assert.equal(requests[1].query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1], "RP-02");

  const second = requests[1];
  await harness.runner.complete({
    runId: second.runId,
    correlationId: second.correlationId,
    requestId: second.requestId,
    outcome: "completed",
    reason: null,
    result: catalog.entries[1].expected,
  });
  await waitFor(() => harness.runner.automationStatus() === null);
});

test("Aro callback outcome not-executable is persisted and then advances to the next scenario", async () => {
  let count = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      count += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: count === 1 ? "not-executable" : "completed",
        reason: count === 1
          ? "A required worker tool is unavailable in this Chat session."
          : null,
        result: count === 1 ? null : catalog.entries[1].expected,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());

  await waitFor(async () =>
    (await harness.runner.getBatch(batch.id)).progress.completed === 2
      && harness.runner.automationStatus() === null);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-01", outcome: "NOT_EXECUTABLE", scope: "scenario" },
    { catalogId: "RP-02", outcome: "PASS" },
  ]);
  const [firstRun] = await harness.runner.list();
  assert.equal(
    firstRun.events.at(-1).reason,
    "A required worker tool is unavailable in this Chat session.",
  );
  assert.equal(count, 2);
});

test("a Chat start failure before Aro handoff persists global NOT_EXECUTABLE and never scores PASS", async () => {
  const harness = createHarness({
    signalHandoff: false,
    executeOverride: async () => {
      throw new Error("Chat command unavailable");
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01", "RP-02"] });
  const result = await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.equal(result.outcome, "NOT_EXECUTABLE");
  assert.equal(result.scope, "global");
  assert.match(result.reason, /Copilot Chat did not start the Aro request/);
  assert.equal(harness.executions.length, 1);
  const [run] = await harness.runner.list();
  assert.equal(run.attempts[0].terminalOutcome, "NOT_EXECUTABLE");
  assert.equal(run.attempts[0].outcomeScope, "global");
  assert.equal(run.events.at(-1).type, "handoff-not-executable");
  assert.equal(run.events.at(-1).hostObserved, false);
  assert.equal((await harness.runner.getBatch(batch.id)).progress.nextCatalogId, null);
  assert.equal(harness.runner.automationStatus(), null);
});

test("callback expiry settles UNKNOWN and preserves the prior run without auto-advancing", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01", "RP-02"] });
  const started = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(started.outcome, "AWAITING_CALLBACK");
  const [run] = await harness.runner.list();
  const attempt = run.attempts.at(-1);

  harness.setNow(new Date(Date.parse(attempt.expiresAt) + 1));
  await harness.runner.settleExpiredExecutions();

  const stored = await harness.runner.get(run.id);
  assert.equal(stored.attempts.at(-1).terminalOutcome, "UNKNOWN");
  assert.equal(stored.events.at(-1).reason, "execution-window-expired");
  assert.equal((await harness.runner.getBatch(batch.id)).progress.nextCatalogId, null);
  assert.equal(harness.runner.automationStatus(), null);
});

test("local cancel records CANCELLED, aborts only local tracking, and preserves unrelated state", async () => {
  let requestSignal;
  const harness = createHarness({
    executeOverride: async (request) => {
      requestSignal = request.signal;
      return undefined;
    },
  });
  await harness.stateStore.update("unrelated-state", { preserved: true });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  const started = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(started.outcome, "AWAITING_CALLBACK");
  await waitFor(() => Boolean(requestSignal));
  const [run] = await harness.runner.list();
  const stopped = await harness.runner.cancel(run.id, run.attempts.at(-1).correlationId);

  assert.equal(requestSignal.aborted, true);
  assert.equal(stopped.attempts.at(-1).terminalOutcome, "CANCELLED");
  assert.match(stopped.events.at(-1).reason, /local-handoff-tracking/);
  assert.deepEqual(harness.stateStore.get("unrelated-state"), { preserved: true });
});

test("reload finalizes an unobservable callback wait as UNKNOWN and does not resume it", async () => {
  const stateStore = createStore();
  const original = createHarness({
    stateStore,
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await original.runner.createBatch({ catalogIds: ["RP-01"] });
  await original.runner.startBatchAutomation(batch.id, preflight());

  const reloaded = createHarness({ stateStore });
  const [run] = await reloaded.runner.list();
  const batches = await reloaded.runner.listBatches();

  assert.equal(run.attempts.at(-1).terminalOutcome, "UNKNOWN");
  assert.equal(run.events.at(-1).reason, "local-request-no-longer-observable");
  assert.equal(batches[0].progress.executionEligibility.activeCorrelationIds.length, 0);
  assert.equal(reloaded.runner.automationStatus(), null);
  assert.equal(stateStore.get(REGRESSION_STORE_KEY).runs.length, 1);
  assert.equal((await reloaded.runner.getBatch(batch.id)).progress.nextCatalogId, null);
});

test("malformed v3 state is preserved until explicit reset", async () => {
  const stateStore = createStore();
  await stateStore.update("other.extension.workspace", { preserved: true });
  await stateStore.update(REGRESSION_STORE_KEY, { schemaVersion: 3, runs: "malformed" });
  const runner = createRegressionRunner({
    stateStore,
    catalogPath,
    execute: async () => assert.fail("execution must remain blocked"),
  });
  await runner.initialized;

  assert.equal(runner.health().writable, false);
  const reset = await runner.resetRegressionState();
  assert.equal(reset.accepted, true);
  assert.deepEqual(stateStore.get("other.extension.workspace"), { preserved: true });
  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY).runs, []);
});
