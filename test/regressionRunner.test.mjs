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
const { createRegressionChatHandoff } = require("../src/regressionChatHandoff.js");
const {
  parseRegressionCatalog,
  REGRESSION_EVIDENCE_ONLY_POLICY,
  describeRegressionResultComparison,
  normalizeObservedResult,
  representativeObservedResult,
  RESULT_FIELDS,
} = require("../src/regressionSchema.js");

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
const catalogSource = readFileSync(catalogPath, "utf8");

function representativeExpectedResult(expected) {
  return representativeObservedResult(expected);
}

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
  executeChatCommand,
  start = "2026-01-01T00:00:00.000Z",
  stateStore = createStore(),
} = {}) {
  const executions = [];
  let now = new Date(start);
  let runner;
  const openChat = executeChatCommand
    ? createRegressionChatHandoff({ commands: { executeCommand: executeChatCommand } })
    : null;
  const execute = async (request) => {
    executions.push({ ...request });
    if (openChat) return openChat(request);
    request.onHandoff?.();
    if (executeOverride) {
      const override = await executeOverride(request, {
        complete: (input) => runner.complete(input),
        catalog,
      });
      if (override !== undefined) return override;
    } else {
      const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
      const expected = catalog.entries.find((entry) => entry.id === catalogId)?.expected;
      const result = representativeExpectedResult(expected);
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

test("regression catalog prompts are self-contained and permission-free", () => {
  assert.equal(catalog.executable, true, catalog.errors.join("\n"));
  for (const entry of catalog.entries) {
    for (const section of [
      "Task", "Domain", "Intent", "Scope", "Evidence", "Acceptance criteria",
    ]) {
      assert.match(entry.prompt, new RegExp(`\\b${section}:\\s+\\S`), `${entry.id} ${section}`);
    }
    assert.doesNotMatch(
      entry.prompt,
      /Task:\s+(?:run|execute|perform) (?:an? )?(?:easy |bounded )?(?:regression )?scenario\b/i,
      `${entry.id} task`,
    );
    assert.ok(
      entry.prompt.includes(REGRESSION_EVIDENCE_ONLY_POLICY),
      `${entry.id} evidence-only policy`,
    );
    assert.doesNotMatch(
      entry.prompt,
      /\b(?:docs|src|test|tests|agents|scripts)\/[\w./-]+|\b(?:package-lock\.json|package\.json|README\.md)\b/i,
      `${entry.id} repository path`,
    );
    assert.doesNotMatch(
      entry.prompt,
      /\b(?:npm|git|node|python|python3|bash|sh|cat|grep|rg)\s+(?:run|status|diff|ls|test|lint|install|build|prepare|clean|[\w./-]+)/i,
      `${entry.id} terminal command`,
    );
  }
});

test("catalog alternatives are general, validated enum lists; RP-01 topology and RP-12/RP-13 provenance stay distinct", () => {
  const rp01 = catalog.entries.find(({ id }) => id === "RP-01");
  assert.deepEqual(rp01.expected.route, ["single"]);
  assert.deepEqual(rp01.expected.mode, ["single"]);
  assert.deepEqual(rp01.expected.model_verification, [
    "live-exact",
    "configured-unverified",
    "capability-unverified",
    "selected-chat-unverified",
  ]);
  const rp01NotApplicable = {
    route: "single",
    mode: "single",
    review_status: "not-required",
    execution_evidence: "actual",
    completion_ordering: "after-invocation-return",
    worktree_preservation: "no-mutation",
    model_verification: "not-applicable",
  };
  const rp01Comparison = describeRegressionResultComparison(
    rp01NotApplicable,
    rp01.expected,
  );
  assert.equal(rp01Comparison.outcome, "FAIL");
  assert.deepEqual(
    rp01Comparison.mismatches.map(({ field }) => field),
    ["model_verification"],
  );

  for (const [id, route] of [["RP-12", "live"], ["RP-13", "configured"]]) {
    const entry = catalog.entries.find((candidate) => candidate.id === id);
    assert.deepEqual(entry.expected.route, [route]);
    const observed = representativeExpectedResult(entry.expected);
    assert.equal(describeRegressionResultComparison(observed, entry.expected).outcome, "PASS");
    observed.route = route === "live" ? "configured" : "live";
    const comparison = describeRegressionResultComparison(observed, entry.expected);
    assert.equal(comparison.outcome, "FAIL");
    assert.deepEqual(comparison.mismatches.map(({ field }) => field), ["route"]);
  }

  const invalidValue = catalogSource.replace(
    "- `mode: single`",
    "- `mode: single | invented-mode`",
  );
  assert.equal(parseRegressionCatalog(invalidValue).executable, false);
  const duplicateValue = catalogSource.replace(
    "- `mode: single`",
    "- `mode: single | single`",
  );
  assert.equal(parseRegressionCatalog(duplicateValue).executable, false);
});

test("RP-02 competitive planning reports callback and read-only execution contract", () => {
  const rp02 = catalog.entries.find(({ id }) => id === "RP-02");
  assert.deepEqual(rp02.expected.review_status, ["not-required"]);
  assert.deepEqual(rp02.expected.execution_evidence, ["none", "no-execution"]);
  assert.deepEqual(rp02.expected.completion_ordering, ["after-invocation-return"]);
  assert.deepEqual(rp02.expected.worktree_preservation, ["no-mutation"]);
  assert.deepEqual(rp02.expected.model_verification, [
    "live-exact",
    "configured-unverified",
    "capability-unverified",
    "selected-chat-unverified",
  ]);

  const observed = representativeObservedResult(rp02.expected);
  assert.deepEqual(observed, {
    route: "competitive",
    mode: "competitive",
    review_status: "not-required",
    execution_evidence: "none",
    completion_ordering: "after-invocation-return",
    worktree_preservation: "no-mutation",
    model_verification: "live-exact",
  });
  assert.deepEqual(normalizeObservedResult(observed), observed);
  assert.equal(
    describeRegressionResultComparison(observed, rp02.expected).outcome,
    "PASS",
  );

  for (const executionEvidence of ["none", "no-execution"]) {
    assert.equal(
      describeRegressionResultComparison(
        { ...observed, execution_evidence: executionEvidence },
        rp02.expected,
      ).outcome,
      "PASS",
    );
  }

  for (const [field, obsoleteValue] of [
    ["review_status", "Approved"],
    ["completion_ordering", "not-completed"],
    ["model_verification", "not-applicable"],
  ]) {
    const obsolete = { ...observed, [field]: obsoleteValue };
    const comparison = describeRegressionResultComparison(obsolete, rp02.expected);
    assert.equal(comparison.outcome, "FAIL");
    assert.deepEqual(comparison.mismatches.map(({ field: mismatch }) => mismatch), [field]);
  }
});

test("RP-02 callback scoring rejects obsolete review and model provenance fields", async () => {
  const rp02 = catalog.entries.find(({ id }) => id === "RP-02");

  for (const [field, obsoleteValue] of [
    ["review_status", "Approved"],
    ["model_verification", "not-applicable"],
  ]) {
    const harness = createHarness({
      executeOverride: async (request, { complete }) => {
        const result = {
          ...representativeObservedResult(rp02.expected),
          [field]: obsoleteValue,
        };
        const accepted = await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result,
        });
        assert.equal(accepted.accepted, true);
        assert.equal(accepted.outcome, "FAIL");
        return undefined;
      },
    });

    const batch = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
    await harness.runner.startBatchAutomation(batch.id, preflight());
    await waitFor(async () => (await harness.runner.list()).at(-1)?.outcome === "FAIL");
    const [run] = await harness.runner.list();
    const mismatchEvent = run.events.find((event) => event.type === "completion");
    assert.deepEqual(
      mismatchEvent.comparison.mismatches.map(({ field: mismatch }) => mismatch),
      [field],
    );
  }
});

test("RP-01 accepts single-owner topology across supported model provenance and rejects competitive topology", async () => {
  const results = [
    {
      route: "single",
      mode: "single",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "configured-unverified",
    },
    {
      route: "single",
      mode: "single",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "live-exact",
    },
    {
      route: "configured",
      mode: "single",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "configured-unverified",
    },
    {
      route: "single",
      mode: "competitive",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "configured-unverified",
    },
    {
      route: "single",
      mode: "single",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "capability-unverified",
    },
    {
      route: "single",
      mode: "single",
      review_status: "not-required",
      execution_evidence: "actual",
      completion_ordering: "after-invocation-return",
      worktree_preservation: "no-mutation",
      model_verification: "selected-chat-unverified",
    },
  ];

  for (const [index, result] of results.entries()) {
    const harness = createHarness({
      executeOverride: async (request, { complete }) => {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result,
        });
        return undefined;
      },
    });
    const completed = await harness.runner.begin({
      catalogId: "RP-01",
      preflight: preflight(),
    });
    assert.equal(completed.outcome, [2, 3].includes(index) ? "FAIL" : "PASS");

    const run = await harness.runner.get(completed.runId);
    const event = run.events.at(-1);
    assert.deepEqual(Object.keys(event.result), RESULT_FIELDS);
    assert.deepEqual(event.result, result);
    if ([2, 3].includes(index)) {
      assert.deepEqual(
        event.comparison.mismatches.map(({ field }) => field),
        [index === 2 ? "route" : "mode"],
      );
    }
  }

  const prompt = catalog.entries.find(({ id }) => id === "RP-01").prompt;
  assert.match(prompt, /does not test route provenance/i);
  assert.match(prompt, /does not test route provenance or require Judge review/i);
  assert.match(prompt, /Record `route: single` and report the actual model-verification status/i);
});

test("regression catalog rejects an RP-01 prompt reduced to a vague scenario request", () => {
  const vagueSource = catalogSource.replace(
    /(## RP-01: Easy single-owner planning\n)[\s\S]*?(?=\n- `route:)/,
    "$1\n> Run the regression scenario.\n",
  );
  const parsed = parseRegressionCatalog(vagueSource);
  assert.equal(parsed.executable, false);
  assert.ok(parsed.errors.some((error) => /RP-01.*Task:/i.test(error)));
});

test("regression catalog rejects permission-gated file reads and terminal commands", () => {
  const marker = "Domain: Code regression review.";
  const withRead = catalogSource.replace(
    marker,
    "Read the repository document before continuing. " + marker,
  );
  const parsedRead = parseRegressionCatalog(withRead);
  assert.equal(parsedRead.executable, false);
  assert.ok(parsedRead.errors.some((error) => /RP-01.*file-reading instruction/i.test(error)));

  const withPath = catalogSource.replace(
    marker,
    "Use docs/testing/regression-runner.md before continuing. " + marker,
  );
  const parsedPath = parseRegressionCatalog(withPath);
  assert.equal(parsedPath.executable, false);
  assert.ok(parsedPath.errors.some((error) => /RP-01.*repository path/i.test(error)));

  const withCommand = catalogSource.replace(
    marker,
    "Run `npm test` before continuing. " + marker,
  );
  const parsedCommand = parseRegressionCatalog(withCommand);
  assert.equal(parsedCommand.executable, false);
  assert.ok(parsedCommand.errors.some((error) => /RP-01.*terminal command/i.test(error)));
});

test("regression catalog tightens prohibited patterns without false-positive prose", () => {
  const marker = "Domain: Code regression review.";
  const prose = catalogSource.replace(
    marker,
    "Describe a test approach and use git workflow terminology; no tools or paths are required. " + marker,
  );
  const parsed = parseRegressionCatalog(prose);
  assert.equal(parsed.executable, true, JSON.stringify(parsed.errors));
});

test("Aro exposes the callback and constrains regression delegates to supplied evidence", () => {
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
  assert.match(source, /Use supplied evidence only/i);
  assert.match(source, /never ask a delegate to invoke/i);
  assert.match(source, /stop\s+immediately without waiting\s+for approval/i);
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
      const result = representativeExpectedResult(catalog.entries[0].expected);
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
      const wrongRun = await complete({
        runId: "run-truncated-or-stale",
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(wrongRun.accepted, false);
      assert.equal(wrongRun.reason, "active-correlation-not-found");
      const wrongCorrelation = await complete({
        runId: request.runId,
        correlationId: "correlation-stale",
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(wrongCorrelation.accepted, false);
      assert.equal(wrongCorrelation.reason, "active-correlation-not-found");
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
  assert.match(request.query, /Use supplied evidence only/i);
  assert.match(request.query, /do not request or invoke filesystem reads, searches, terminal/i);
  assert.match(request.query, /do not delegate work that requires those tools/i);
  assert.match(request.query, /Run ID: run-/);
  assert.match(request.query, /Correlation ID: correlation-/);
  assert.match(request.query, /Request ID: request-/);
  assert.match(request.query, /Copy this exact callback tuple; do not substitute Aro dispatch request IDs or worker result hashes:/);
  assert.ok(request.query.includes(JSON.stringify({
    runId: request.runId,
    correlationId: request.correlationId,
    requestId: request.requestId,
  })));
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

test("RP-03, RP-04, and RP-05 handoffs require registered planning packages before Preflight", async () => {
  for (const catalogId of ["RP-03", "RP-04", "RP-05"]) {
    const harness = createHarness();
    await harness.runner.begin({
      catalogId,
      preflight: preflight(),
    });
    assert.equal(harness.executions.length, 1);
    assert.match(
      harness.executions[0].query,
      /Preflight package requirement: before invoking aroPrepareDispatch with purpose=preflight/,
    );
    assert.match(harness.executions[0].query, /first invoke aroPrepareDispatch with purpose=planning/);
    assert.match(harness.executions[0].query, /preparation must return status=ready/);
    assert.match(harness.executions[0].query, /Hashing a plan[^.]*does not register it/);
    assert.match(harness.executions[0].query, /same exact Plan ID and Plan fingerprint/);
  }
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

test("the Chat handoff waits for the exact RP-02 callback before opening RP-03", async () => {
  const commands = [];
  const harness = createHarness({
    async executeChatCommand(...args) {
      commands.push(args);
    },
  });
  const { runner, executions, stateStore } = harness;
  const batch = await runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  const started = await runner.startBatchAutomation(batch.id, preflight());
  assert.equal(started.outcome, "AWAITING_CALLBACK");
  assert.equal(started.accepted, true);
  const [first] = executions;
  assert.deepEqual(commands, [
    ["workbench.action.chat.newChat"],
    ["workbench.action.chat.open", { mode: "Aro", query: first.query, isPartialQuery: false }],
  ]);
  const { query } = commands[1][1];
  assert.match(query, /^Catalog ID: RP-02$/m);
  const completion = {
    runId: query.match(/^Run ID: (run-\S+)$/m)?.[1],
    correlationId: query.match(/^Correlation ID: (correlation-\S+)$/m)?.[1],
    requestId: query.match(/^Request ID: (request-\S+)$/m)?.[1],
    outcome: "completed",
    reason: null,
    result: representativeExpectedResult(catalog.entries.find(({ id }) => id === "RP-02").expected),
  };
  const pendingState = stateStore.get(REGRESSION_STORE_KEY);
  const [run] = pendingState.runs;
  assert.equal(run.id, completion.runId);
  assert.equal(run.attempts[0].correlationId, completion.correlationId);
  assert.equal(run.attempts[0].requestId, completion.requestId);
  assert.equal(run.attempts[0].state, "EXECUTING");
  assert.equal(started.correlationId, completion.correlationId);

  const rejected = await runner.complete({ ...completion, requestId: "request-wrong" });
  assert.equal(rejected.accepted, false);
  assert.equal(rejected.reason, "active-correlation-not-found");
  await new Promise((resolve) => setTimeout(resolve, 150));
  assert.equal(commands.length, 2);
  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY), pendingState);

  const completed = await runner.complete(completion);
  assert.equal(completed.accepted, true);
  assert.equal(completed.outcome, "PASS");
  const persisted = stateStore.get(REGRESSION_STORE_KEY).runs.find(({ id }) =>
    id === completion.runId);
  assert.equal(persisted.attempts[0].terminalOutcome, "PASS");
  assert.deepEqual(persisted.events.at(-1).result, completion.result);
  assert.equal(persisted.events.at(-1).correlationId, completion.correlationId);
  await waitFor(() => commands.length >= 4);
  const second = executions[1];
  assert.match(second.query, /^Catalog ID: RP-03$/m);
  assert.deepEqual(commands.slice(2), [
    ["workbench.action.chat.newChat"],
    ["workbench.action.chat.open", { mode: "Aro", query: second.query, isPartialQuery: false }],
  ]);

  const duplicate = await runner.complete(completion);
  assert.equal(duplicate.accepted, false);
  assert.equal(duplicate.reason, "attempt-already-finalized");
  assert.deepEqual(
    stateStore.get(REGRESSION_STORE_KEY).runs.find(({ id }) => id === completion.runId),
    persisted,
  );
  const next = await runner.complete({
    runId: second.runId,
    correlationId: second.correlationId,
    requestId: second.requestId,
    outcome: "completed",
    reason: null,
    result: representativeExpectedResult(catalog.entries.find(({ id }) => id === "RP-03").expected),
  });
  assert.equal(next.outcome, "PASS");
  await waitFor(() => runner.automationStatus() === null);
  assert.equal(commands.length, 4);
  assert.deepEqual((await runner.getBatch(batch.id)).progress.outcomes, [
    { catalogId: "RP-02", outcome: "PASS" },
    { catalogId: "RP-03", outcome: "PASS" },
  ]);
});

test("the composed Chat handoff continues from RP-02 NOT_EXECUTABLE to RP-03", async () => {
  const commands = [];
  const harness = createHarness({
    async executeChatCommand(...args) {
      commands.push(args);
    },
  });
  const { runner, executions, stateStore } = harness;
  const batch = await runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  const started = await runner.startBatchAutomation(batch.id, preflight());

  assert.equal(started.outcome, "AWAITING_CALLBACK");
  assert.equal(started.accepted, true);
  assert.equal(harness.executions.length, 1);
  assert.deepEqual(commands, [
    ["workbench.action.chat.newChat"],
    ["workbench.action.chat.open", {
      mode: "Aro",
      query: executions[0].query,
      isPartialQuery: false,
    }],
  ]);
  assert.match(executions[0].query, /^Catalog ID: RP-02$/m);

  const pendingState = stateStore.get(REGRESSION_STORE_KEY);
  const [run] = pendingState.runs;
  const attempt = run.attempts[0];
  assert.equal(attempt.state, "EXECUTING");
  assert.equal(attempt.correlationId, started.correlationId);
  assert.equal(attempt.requestId, executions[0].requestId);

  const settled = await runner.complete({
    runId: executions[0].runId,
    correlationId: executions[0].correlationId,
    requestId: executions[0].requestId,
    outcome: "not-executable",
    reason: "RP-02 could not be executed in the Chat session.",
    result: null,
  });

  assert.equal(settled.accepted, true);
  assert.equal(settled.outcome, "NOT_EXECUTABLE");
  assert.equal(settled.recorded, true);
  assert.equal(settled.reason, "RP-02 could not be executed in the Chat session.");
  await waitFor(() => harness.executions.length === 2);

  const persisted = await runner.get(executions[0].runId);
  const settledAttempt = persisted.attempts[0];
  assert.equal(settledAttempt.terminalOutcome, "NOT_EXECUTABLE");
  assert.equal(settledAttempt.outcomeScope, "scenario");
  assert.equal(settledAttempt.outcomeReason, "RP-02 could not be executed in the Chat session.");
  assert.equal(persisted.events.at(-1).type, "completion");
  assert.equal(persisted.events.at(-1).scope, "scenario");
  assert.equal(persisted.events.at(-1).outcome, "NOT_EXECUTABLE");
  assert.equal(commands.length, 4);
  assert.equal(executions.length, 2);

  const progress = (await runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-02", outcome: "NOT_EXECUTABLE", scope: "scenario" },
    { catalogId: "RP-03", outcome: "EXECUTING" },
  ]);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal(progress.completed, 1);
  assert.equal(progress.total, 2);
  assert.doesNotMatch(JSON.stringify(progress.outcomes), /"outcome":"PASS"|"outcome": "PASS"/);
});

test("one consecutive NOT_EXECUTABLE continues to the next scenario", async () => {
  let callbacks = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      callbacks++;
      if (callbacks === 1) {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "not-executable",
          reason: "First scenario cannot run.",
          result: null,
        });
      } else {
        const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find((entry) => entry.id === catalogId).expected,
          ),
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(harness.executions.length, 2,
    JSON.stringify(harness.executions.map((execution) =>
      execution.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1])));
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 0);
  assert.equal(progress.nextCatalogId, null);
});

test("two consecutive NOT_EXECUTABLE results continue to the third scenario", async () => {
  let callbacks = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      callbacks++;
      if (callbacks <= 2) {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "not-executable",
          reason: `Consecutive blocker ${callbacks}.`,
          result: null,
        });
      } else {
        const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find((entry) => entry.id === catalogId).expected,
          ),
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(harness.executions.length, 3);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 0);
});

test("three consecutive NOT_EXECUTABLE results stop automated progression", async () => {
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "not-executable",
        reason: "Scenario cannot execute.",
        result: null,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(harness.executions.length, 3);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 3);
  assert.equal(progress.nextCatalogId, null);
  assert.match(progress.executionEligibility.reason,
    /NOT_EXECUTABLE/);
});

test("PASS resets the consecutive NOT_EXECUTABLE streak", async () => {
  let callbacks = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      callbacks++;
      const isNotExecutable = [1, 3, 4].includes(callbacks);
      if (isNotExecutable) {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "not-executable",
          reason: "Scenario cannot execute.",
          result: null,
        });
      } else {
        const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find((entry) => entry.id === catalogId).expected,
          ),
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04", "RP-05"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(harness.executions.length, 5);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 0);
});

test("Aro callback NOT_EXECUTABLE leaves the scenario rerunnable before later scenarios", async () => {
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "not-executable",
        reason: "A required worker tool is unavailable in this Chat session.",
        result: null,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  await waitFor(() => harness.runner.automationStatus() === null);
  assert.equal(harness.executions.length, 3);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.outcomes.every(({ outcome }) => outcome === "NOT_EXECUTABLE"), true);
  const persisted = await harness.runner.get(harness.executions[0].runId);
  const terminalAttempt = persisted.attempts.at(-1);
  assert.equal(terminalAttempt.outcomeScope, "scenario");
  assert.equal(terminalAttempt.outcomeReason,
    "A required worker tool is unavailable in this Chat session.");
  assert.equal(typeof terminalAttempt.correlationId, "string");
  assert.equal(typeof terminalAttempt.requestId, "string");
  assert.equal(persisted.events.at(-1).outcome, "NOT_EXECUTABLE");
  assert.equal(persisted.events.at(-1).evidence.checks[0].outcome, "passed");
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal(progress.consecutiveNotExecutable, 3);
});

test("RP-04 NOT_EXECUTABLE rerun reuses the batch run and appends terminal attempts", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: executionCount === 1 ? "not-executable" : "completed",
        reason: executionCount === 1
          ? "RP-04 could not execute a required preflight check."
          : null,
        result: executionCount === 1
          ? null
          : representativeExpectedResult(
            catalog.entries.find(({ id }) => id === "RP-04").expected,
          ),
      });
      return undefined;
    },
  });
  await harness.stateStore.update("unrelated-state", { preserved: true });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-04"] });
  const first = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(first.outcome, "AWAITING_CALLBACK");
  await waitFor(() => harness.runner.automationStatus() === null);

  const firstProgress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(firstProgress.nextCatalogId, null);
  assert.equal(firstProgress.executionEligibility.eligible, false);
  assert.equal(harness.executions.length, 2);
  assert.equal(harness.executions[0].runId, harness.executions[1].runId);
  assert.notEqual(
    harness.executions[0].correlationId,
    harness.executions[1].correlationId,
  );

  const run = await harness.runner.get(harness.executions[0].runId);
  assert.equal(run.attempts.length, 2);
  assert.equal(run.attempts[0].terminalOutcome, "NOT_EXECUTABLE");
  assert.equal(run.attempts[0].outcomeReason,
    "RP-04 could not execute a required preflight check.");
  assert.equal(run.attempts[1].terminalOutcome, "PASS");
  assert.deepEqual(run.events.map(({ type }) => type),
    ["completion", "completion"]);
  assert.deepEqual(harness.stateStore.get("unrelated-state"), { preserved: true });

  const finalProgress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(finalProgress.outcomes, [
    { catalogId: "RP-04", outcome: "PASS" },
  ]);
  assert.equal(finalProgress.completed, 1);
  assert.equal(finalProgress.executionEligibility.eligible, false);
});

test("a Chat start failure before Aro handoff persists global NOT_EXECUTABLE and never scores PASS", async () => {
  const commands = [];
  const harness = createHarness({
    async executeChatCommand(command) {
      commands.push(command);
      if (command === "workbench.action.chat.open") throw new Error("Chat command unavailable");
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  const result = await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.equal(result.outcome, "NOT_EXECUTABLE");
  assert.equal(result.scope, "global");
  assert.match(result.reason, /Copilot Chat did not start the Aro request/);
  assert.deepEqual(commands, ["workbench.action.chat.newChat", "workbench.action.chat.open"]);
  assert.equal(harness.executions.length, 1);
  const [run] = await harness.runner.list();
  assert.equal(run.attempts[0].terminalOutcome, "NOT_EXECUTABLE");
  assert.equal(run.attempts[0].outcomeScope, "global");
  assert.equal(run.events.at(-1).type, "handoff-not-executable");
  assert.equal(run.events.at(-1).hostObserved, false);
  assert.equal((await harness.runner.getBatch(batch.id)).progress.nextCatalogId, null);
  assert.equal(harness.runner.automationStatus(), null);
  const late = await harness.runner.complete({
    runId: result.runId,
    correlationId: result.correlationId,
    requestId: result.requestId,
    outcome: "completed",
    reason: null,
    result: representativeExpectedResult(catalog.entries.find(({ id }) => id === "RP-02").expected),
  });
  assert.equal(late.accepted, false);
  assert.equal(late.reason, "attempt-already-finalized");
});

test("callback expiry settles FAIL and preserves the prior run as retryable", async () => {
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
  assert.equal(stored.attempts.at(-1).terminalOutcome, "FAIL");
  assert.equal(stored.attempts.at(-1).outcomeScope, "scenario");
  assert.equal(stored.attempts.at(-1).outcomeReason, "execution-window-expired");
  assert.equal(stored.events.at(-1).type, "finalized-fail");
  assert.equal(stored.events.at(-1).reason, "execution-window-expired");
  assert.equal(harness.runner.lastExecutionResult().settleReason, "timeout");
  assert.equal((await harness.runner.getBatch(batch.id)).progress.nextCatalogId, "RP-01");
  assert.equal((await harness.runner.getBatch(batch.id)).progress.executionEligibility.eligible, true);
  assert.equal(harness.runner.automationStatus(), null);
});

test("Skip advances to the next scenario in an automated batch", async () => {
  let executionCount = 0;
  let firstRequest;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount++;
      if (executionCount === 1) {
        firstRequest = request;
        await request.callback;
        return request.callback;
      }
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeExpectedResult(
          catalog.entries.find((entry) => entry.id === "RP-04").expected,
        ),
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-03", "RP-04"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => Boolean(firstRequest));

  const [run] = await harness.runner.list();
  const attempt = run.attempts.at(-1);
  const skipped = await harness.runner.skip(
    run.id,
    attempt.correlationId,
    attempt.requestId,
  );
  assert.equal(skipped.attempts.at(-1).terminalOutcome, "SKIPPED");

  await waitFor(() => harness.runner.automationStatus() === null);
  assert.equal(executionCount, 2);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-03", outcome: "SKIPPED", scope: "scenario" },
    { catalogId: "RP-04", outcome: "PASS" },
  ]);
});

test("Skip settles the exact active callback as SKIPPED and rejects later callbacks", async () => {
  let requestSignal;
  let laterComplete;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      requestSignal = request.signal;
      laterComplete = complete;
      await request.callback;
      return request.callback;
    },
  });
  await harness.stateStore.update("unrelated-state", { preserved: true });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  const started = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(started.outcome, "AWAITING_CALLBACK");
  await waitFor(() => Boolean(requestSignal));
  const [run] = await harness.runner.list();
  const attempt = run.attempts.at(-1);

  const wrongRequest = await harness.runner.skip(run.id, attempt.correlationId, "wrong-request");
  assert.equal(wrongRequest, null);
  const skipped = await harness.runner.skip(run.id, attempt.correlationId, attempt.requestId);

  assert.equal(skipped.attempts.at(-1).terminalOutcome, "SKIPPED");
  assert.equal(skipped.events.at(-1).type, "skipped");
  assert.equal(skipped.events.at(-1).scope, "scenario");
  assert.equal(skipped.events.at(-1).correlationId, attempt.correlationId);
  assert.equal(skipped.events.at(-1).requestId, attempt.requestId);
  assert.equal(requestSignal.aborted, true);
  assert.equal((await harness.runner.getBatch(batch.id)).progress.consecutiveNotExecutable, 0);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "SKIPPED");
  assert.deepEqual(harness.stateStore.get("unrelated-state"), { preserved: true });

  const later = await laterComplete({
    runId: run.id,
    correlationId: attempt.correlationId,
    requestId: attempt.requestId,
    outcome: "completed",
    reason: null,
    result: representativeExpectedResult(catalog.entries[0].expected),
  });
  assert.equal(later.accepted, false);
  assert.equal(later.reason, "attempt-already-finalized");
  assert.equal((await harness.runner.get(run.id)).attempts.at(-1).terminalOutcome, "SKIPPED");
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

test("locally cancelled RP-02 can start again as a new attempt without resetting state", async () => {
  let requestSignal;
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      if (executionCount === 1) {
        requestSignal = request.signal;
        return undefined;
      }
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeExpectedResult(
          catalog.entries.find(({ id }) => id === "RP-02").expected,
        ),
      });
      return undefined;
    },
  });
  await harness.stateStore.update("unrelated-state", { preserved: true });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
  const first = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(first.outcome, "AWAITING_CALLBACK");
  await waitFor(() => Boolean(requestSignal));

  const [beforeRerun] = await harness.runner.list();
  const stopped = await harness.runner.cancel(
    beforeRerun.id,
    beforeRerun.attempts.at(-1).correlationId,
  );
  assert.equal(requestSignal.aborted, true);
  assert.equal(stopped.attempts.at(-1).terminalOutcome, "CANCELLED");

  const cancelledBatch = await harness.runner.getBatch(batch.id);
  assert.equal(cancelledBatch.progress.completed, 0);
  assert.equal(cancelledBatch.progress.nextCatalogId, "RP-02");
  assert.equal(cancelledBatch.progress.executionEligibility.eligible, true);
  assert.equal(cancelledBatch.progress.executionEligibility.activeCorrelationIds.length, 0);
  assert.match(cancelledBatch.progress.executionEligibility.reason, /Handoff is eligible/);

  const rerun = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(rerun.outcome, "AWAITING_CALLBACK");
  assert.equal(executionCount, 2);
  await waitFor(() => harness.runner.automationStatus() === null);

  const rerunState = await harness.runner.get(beforeRerun.id);
  assert.equal(rerunState.attempts.length, 2);
  assert.equal(rerunState.attempts[0].terminalOutcome, "CANCELLED");
  assert.equal(rerunState.attempts[1].terminalOutcome, "PASS");
  assert.notEqual(
    rerunState.attempts[0].correlationId,
    rerunState.attempts[1].correlationId,
  );
  assert.deepEqual(rerunState.events.map(({ type }) => type),
    ["cancelled", "completion"]);
  assert.deepEqual(harness.stateStore.get("unrelated-state"), { preserved: true });
  assert.equal(harness.runner.automationStatus(), null);

  const finalBatch = await harness.runner.getBatch(batch.id);
  assert.deepEqual(finalBatch.progress.outcomes, [
    { catalogId: "RP-02", outcome: "PASS" },
  ]);
  assert.equal(finalBatch.progress.completed, 1);
  assert.equal(finalBatch.progress.executionEligibility.eligible, false);
});

test("a rerun is blocked while another regression correlation remains active", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
  const first = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(first.outcome, "AWAITING_CALLBACK");

  const concurrent = await harness.runner.begin({
    catalogId: "RP-02",
    batchId: batch.id,
    preflight: preflight(),
  });
  assert.equal(concurrent.outcome, "BLOCKED");
  assert.match(concurrent.errors[0], /Another regression correlation is already active/);
  assert.equal(harness.executions.length, 1);

  const [run] = await harness.runner.list();
  assert.equal(run.attempts.length, 1);
  assert.equal((await harness.runner.getBatch(batch.id)).progress
    .executionEligibility.activeCorrelationIds.length, 1);

  await harness.runner.cancel(run.id, run.attempts[0].correlationId);
  assert.equal(harness.runner.automationStatus(), null);
});

test("deleteBatch removes only its batch and scenario runs while preserving unrelated state", async () => {
  const stateStore = createStore();
  await stateStore.update("unrelated-extension-state", { preserved: true });
  const harness = createHarness({ stateStore });
  const first = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  const second = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
  await harness.runner.begin({
    catalogId: "RP-01",
    batchId: first.id,
    preflight: preflight(),
  });
  await harness.runner.begin({
    catalogId: "RP-02",
    batchId: second.id,
    preflight: preflight(),
  });

  const deleted = await harness.runner.deleteBatch(first.id);
  assert.equal(deleted.accepted, true);
  assert.equal(deleted.outcome, "DELETE_COMPLETED");
  assert.equal((await harness.runner.getBatch(first.id)), null);
  assert.equal((await harness.runner.listBatches()).length, 1);
  assert.equal((await harness.runner.list()).length, 1);
  assert.equal((await harness.runner.list())[0].batchId, second.id);
  assert.deepEqual(
    stateStore.get("unrelated-extension-state"),
    { preserved: true },
  );
});

test("deleteBatch blocks active automation tied to the batch", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());

  const blocked = await harness.runner.deleteBatch(batch.id);
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.outcome, "DELETE_BLOCKED");
  assert.match(blocked.reason, /active regression|wait for its callback/i);
  assert.equal((await harness.runner.getBatch(batch.id)) !== null, true);
});

test("manual NOT_EXECUTABLE three-strike behavior stops retry progression", async () => {
  const harness = createHarness();
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-04"] });

  await harness.runner.markScenarioNotExecutable(batch.id, "RP-04", "manual blocker one");
  let progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 1);
  assert.equal(progress.nextCatalogId, "RP-04");

  await harness.runner.markScenarioNotExecutable(batch.id, "RP-04", "manual blocker two");
  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 2);
  assert.equal(progress.nextCatalogId, "RP-04");

  await harness.runner.markScenarioNotExecutable(batch.id, "RP-04", "manual blocker three");
  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 3);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "NOT_EXECUTABLE");
  assert.equal(harness.runner.automationStatus(), null);

  const run = (await harness.runner.list())[0];
  assert.equal(run.attempts.length, 3);
  assert.deepEqual(
    run.attempts.map((attempt) => attempt.terminalOutcome),
    ["NOT_EXECUTABLE", "NOT_EXECUTABLE", "NOT_EXECUTABLE"],
  );

  const fourth = await harness.runner.markScenarioNotExecutable(
    batch.id,
    "RP-04",
    "manual blocker four",
  );
  assert.equal(fourth.outcome, "BLOCKED");

  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 3);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "NOT_EXECUTABLE");
  assert.equal(harness.runner.automationStatus(), null);

  const automation = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(automation.outcome, "BLOCKED");
  assert.equal(harness.runner.automationStatus(), null);

  const blockedRun = (await harness.runner.list())[0];
  assert.equal(blockedRun.attempts.length, 3);
});

test("manual NOT_EXECUTABLE can be explicitly rerun and a PASS resets the streak", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeExpectedResult(
          catalog.entries.find(({ id }) => id === "RP-02").expected,
        ),
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
  const manual = await harness.runner.markScenarioNotExecutable(
    batch.id,
    "RP-02",
    "Manual preflight blocker.",
  );

  const rerun = await harness.runner.begin({
    catalogId: "RP-02",
    runId: manual.id,
    batchId: batch.id,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.ok(["AWAITING_CALLBACK", "PASS"].includes(rerun.outcome));
  await waitFor(() => harness.runner.automationStatus() === null);

  const run = await harness.runner.get(manual.id);
  assert.equal(run.attempts.length, 2);
  assert.equal(run.attempts[0].terminalOutcome, "NOT_EXECUTABLE");
  assert.equal(run.attempts[1].terminalOutcome, "PASS");
  assert.equal(executionCount, 1);

  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveNotExecutable, 0);
  assert.equal(progress.nextCatalogId, null);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "PASS");
});

test("CRUD updates batch selection, removes removed scenario runs, and blocks active updates", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01", "RP-02"] });
  const updated = await harness.runner.updateBatch(batch.id, {
    catalogIds: ["RP-02", "RP-03"],
  });
  assert.equal(updated.accepted, true);
  assert.equal(updated.outcome, "UPDATE_COMPLETED");
  assert.deepEqual(updated.batch.catalogIds, ["RP-02", "RP-03"]);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "PREFLIGHT");
  assert.equal((await harness.runner.list()).some((run) =>
    run.batchId === batch.id && run.catalogId === "RP-01"), false);

  const active = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(active.outcome, "AWAITING_CALLBACK");
  const blocked = await harness.runner.updateBatch(batch.id, {
    catalogIds: ["RP-03"],
  });
  assert.equal(blocked.accepted, false);
  assert.equal(blocked.outcome, "UPDATE_BLOCKED");
  assert.deepEqual((await harness.runner.getBatch(batch.id)).catalogIds, ["RP-02", "RP-03"]);
  const activeRun = (await harness.runner.list()).find((run) =>
    run.batchId === batch.id && run.catalogId === "RP-02");
  await harness.runner.cancel(activeRun.id, activeRun.attempts.at(-1).correlationId);
});

test("CRUD exposes run and scenario deletion without affecting unrelated batch state", async () => {
  const harness = createHarness();
  const first = await harness.runner.createBatch({ catalogIds: ["RP-01", "RP-02"] });
  const second = await harness.runner.createBatch({ catalogIds: ["RP-03"] });
  await harness.runner.begin({
    catalogId: "RP-01",
    batchId: first.id,
    preflight: preflight(),
  });
  const run = (await harness.runner.list()).find((candidate) => candidate.batchId === first.id);
  await harness.runner.cancel(run.id, run.attempts[0].correlationId);

  const deletedRun = await harness.runner.deleteRun(run.id);
  assert.equal(deletedRun.accepted, true);
  assert.equal(deletedRun.outcome, "DELETE_COMPLETED");
  assert.equal(await harness.runner.get(run.id), null);

  const deletedScenario = await harness.runner.deleteScenario(first.id, "RP-02");
  assert.equal(deletedScenario.accepted, true);
  assert.equal(deletedScenario.outcome, "DELETE_COMPLETED");
  const updatedBatch = await harness.runner.getBatch(first.id);
  assert.deepEqual(updatedBatch.catalogIds, ["RP-01"]);
  assert.equal((await harness.runner.getBatch(second.id)).id, second.id);
});

test("terminal callback and cancel reasons update batch state and settlement reporting", async () => {
  const passHarness = createHarness();
  const passBatch = await passHarness.runner.createBatch({ catalogIds: ["RP-01"] });
  await passHarness.runner.startBatchAutomation(passBatch.id, preflight());
  await waitFor(() => passHarness.runner.automationStatus() === null);
  assert.equal((await passHarness.runner.getBatch(passBatch.id)).state, "PASS");

  const failHarness = createHarness({
    executeOverride: async (request, { complete }) => {
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: {
          ...representativeExpectedResult(catalog.entries.find(({ id }) => id === "RP-01").expected),
          route: "competitive",
        },
      });
      return undefined;
    },
  });
  const failBatch = await failHarness.runner.createBatch({ catalogIds: ["RP-01"] });
  await failHarness.runner.startBatchAutomation(failBatch.id, preflight());
  await waitFor(() => failHarness.runner.automationStatus() === null);
  assert.equal((await failHarness.runner.getBatch(failBatch.id)).state, "FAIL");

  const cancelHarness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const cancelBatch = await cancelHarness.runner.createBatch({ catalogIds: ["RP-01"] });
  await cancelHarness.runner.startBatchAutomation(cancelBatch.id, preflight());
  const [cancelRun] = await cancelHarness.runner.list();
  await cancelHarness.runner.cancel(
    cancelRun.id,
    cancelRun.attempts.at(-1).correlationId,
  );
  assert.equal((await cancelHarness.runner.getBatch(cancelBatch.id)).state, "CANCELLED");
  assert.equal(cancelHarness.runner.lastExecutionResult().settleReason, "cancelled");
});

test("local failure settlement records FAIL instead of UNKNOWN and remains retryable", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  const [run] = await harness.runner.list();
  const attempt = run.attempts.at(-1);

  await harness.runner.finalizeUnknown(run.id, attempt.correlationId);

  const stored = await harness.runner.get(run.id);
  assert.equal(stored.attempts.at(-1).terminalOutcome, "FAIL");
  assert.equal(stored.events.at(-1).type, "finalized-fail");
  assert.equal(stored.events.at(-1).reason, "no-aro-callback-before-local-failure");
  assert.equal(harness.runner.lastExecutionResult().settleReason, "failed");
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, "RP-01");
  assert.equal(progress.executionEligibility.eligible, true);
});

test("reload finalizes an unobservable callback wait as FAIL and exposes it as retryable", async () => {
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

  assert.equal(run.attempts.at(-1).terminalOutcome, "FAIL");
  assert.equal(run.attempts.at(-1).outcomeScope, "scenario");
  assert.equal(run.events.at(-1).type, "finalized-fail");
  assert.equal(run.events.at(-1).reason, "local-request-no-longer-observable");
  assert.equal(reloaded.runner.lastExecutionResult().settleReason, "reloaded");
  assert.equal(batches[0].progress.executionEligibility.activeCorrelationIds.length, 0);
  assert.equal(reloaded.runner.automationStatus(), null);
  assert.equal(stateStore.get(REGRESSION_STORE_KEY).runs.length, 1);
  assert.equal((await reloaded.runner.getBatch(batch.id)).progress.nextCatalogId, "RP-01");
  assert.equal((await reloaded.runner.getBatch(batch.id)).progress.executionEligibility.eligible, true);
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
