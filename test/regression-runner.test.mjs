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
} = require("../dist/host/regression-runner.cjs");
const { createRegressionChatHandoff } = require("../dist/host/regression-chat-handoff.cjs");
const {
  parseRegressionCatalog,
  REGRESSION_EVIDENCE_ONLY_POLICY,
  describeRegressionResultComparison,
  normalizeObservedResult,
  representativeObservedResult,
  RESULT_FIELDS,
} = require("../dist/host/regression-schema.cjs");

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
      let result = representativeExpectedResult(expected);
      if (catalogId === "RP-21") {
        result = {
          ...result,
          complexity: {
            scope: 20,
            dependencies: 18,
            uncertainty: 20,
            consequences: 20,
            verification: 19,
            confidence: 0.95,
          },
          complexityTotal: 97,
        };
      }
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

test("RP-21 Operations/Regression complexity-aware routing contract is explicit", () => {
  const rp21 = catalog.entries.find(({ id }) => id === "RP-21");
  assert.ok(rp21);
  assert.match(rp21.prompt, /scope 2, dependencies 1, uncertainty 1,\s*consequences 1, and verification 2/);
  assert.match(rp21.prompt, /complexityTotal 7/);
  assert.match(rp21.prompt, /scope 20, dependencies 18, uncertainty 20, consequences 20,\s*and verification 19/);
  assert.match(rp21.prompt, /complexityTotal 97/);
  assert.match(rp21.prompt, /inexpensive suitable candidate/);
  assert.match(rp21.prompt, /higher-capacity evidence/);
  assert.match(rp21.prompt, /complexity separate from model fit\/domain score/);
  assert.match(rp21.prompt, /`complexity` and\s*`complexityTotal`/);
  assert.match(rp21.prompt, /Execute the supplied work through one exact live worker route/);
  assert.match(rp21.prompt, /Invoke the prepared route/);
  assert.match(rp21.prompt, /Aro · Generalist/);
  assert.deepEqual(rp21.expected.route, ["live"]);
  assert.deepEqual(rp21.expected.model_verification, ["live-exact"]);

  const trivial = {
    ...representativeObservedResult(rp21.expected),
    complexity: {
      scope: 2,
      dependencies: 1,
      uncertainty: 1,
      consequences: 1,
      verification: 2,
      confidence: 0.9,
    },
    complexityTotal: 7,
  };
  assert.deepEqual(normalizeObservedResult(trivial), trivial);
  assert.deepEqual(normalizeObservedResult(trivial, "RP-21"), trivial);
  const high = {
    ...representativeObservedResult(rp21.expected),
    complexity: {
      scope: 20,
      dependencies: 18,
      uncertainty: 20,
      consequences: 20,
      verification: 19,
      confidence: 0.95,
    },
    complexityTotal: 97,
  };
  assert.deepEqual(normalizeObservedResult(high, "RP-21"), high);
  assert.equal(normalizeObservedResult(representativeObservedResult(rp21.expected), "RP-21"), null);

  const unknown = { ...trivial, unexpected: true };
  assert.equal(normalizeObservedResult(unknown), null);
  assert.equal(normalizeObservedResult({
    ...trivial,
    complexityTotal: 97,
  }), null);
  assert.equal(normalizeObservedResult({
    ...representativeObservedResult(rp21.expected),
    complexity: trivial.complexity,
  }), null);
  assert.equal(normalizeObservedResult({
    ...trivial,
    complexity: { ...trivial.complexity, uncertainty: 2 },
  }, "RP-21"), null);
  assert.equal(normalizeObservedResult({
    ...trivial,
    complexity: { scope: 2, dependencies: 1, uncertainty: 1, consequences: 1, verification: 2 },
  }, "RP-21"), null);
});

test("RP-21 handoff requires a worker route and accepts its paired complexity callback", async () => {
  const harness = createHarness();
  const completed = await harness.runner.begin({
    catalogId: "RP-21",
    preflight: preflight(),
  });
  assert.equal(completed.accepted, true);
  assert.equal(completed.outcome, "PASS");
  assert.equal(harness.executions.length, 1);
  const request = harness.executions[0];
  assert.match(request.query, /RP-21 worker route/);
  assert.match(request.query, /purpose=planning/);
  assert.match(request.query, /planningMode=single/);
  assert.match(request.query, /aroInvokePreparedDispatch/);
  assert.match(request.query, /typed host pre-start failure/);
  assert.match(request.query, /only with that exact attempted vendor\/id in excludeModels/);
  assert.match(request.query, /Run ID: run-/);
  assert.match(request.query, /Correlation ID: correlation-/);
  assert.match(request.query, /Request ID: request-/);
  const run = await harness.runner.get(completed.runId);
  assert.equal(run.attempts[0].completionMethod, "aro-chat-callback");
  assert.equal(run.attempts[0].terminalOutcome, "PASS");
  assert.deepEqual(run.events.at(-1).result.complexity, {
    scope: 20,
    dependencies: 18,
    uncertainty: 20,
    consequences: 20,
    verification: 19,
    confidence: 0.95,
  });
  assert.equal(run.events.at(-1).result.complexityTotal, 97);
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

test("supplied-evidence routing and review scenarios record no-mutation callbacks", () => {
  for (const id of ["RP-04", "RP-10", "RP-11", "RP-12", "RP-13", "RP-14", "RP-15", "RP-16", "RP-17", "RP-18", "RP-19"]) {
    const entry = catalog.entries.find((candidate) => candidate.id === id);
    assert.ok(entry, id);
    assert.deepEqual(entry.expected.worktree_preservation, ["no-mutation"], id);

    const observed = representativeObservedResult(entry.expected);
    assert.equal(
      describeRegressionResultComparison(observed, entry.expected, id).outcome,
      "PASS",
      id,
    );

    const mismatched = {
      ...observed,
      worktree_preservation: "preserved",
    };
    const comparison = describeRegressionResultComparison(mismatched, entry.expected, id);
    assert.equal(comparison.outcome, "FAIL", id);
    assert.deepEqual(
      comparison.mismatches.map(({ field }) => field),
      ["worktree_preservation"],
      id,
    );
  }
});

test("catalog complete-plan, reroute, NO_RIGHT_FIT, and stop callbacks stay aligned", () => {
  for (const id of ["RP-17", "RP-18", "RP-19", "RP-21"]) {
    const entry = catalog.entries.find((candidate) => candidate.id === id);
    assert.ok(entry, id);
    assert.deepEqual(entry.expected.worktree_preservation, ["no-mutation"], id);
  }

  const stop = catalog.entries.find((candidate) => candidate.id === "RP-20");
  assert.ok(stop);
  assert.deepEqual(stop.expected.worktree_preservation, ["stop-and-report"]);
  assert.deepEqual(stop.expected.completion_ordering, ["not-started"]);

  const completePlan = readFileSync(
    fileURLToPath(new URL("../docs/testing/regression-prompts.md", import.meta.url)),
    "utf8",
  );
  assert.match(completePlan, /complete-plan and finalization alignment/i);
  assert.match(completePlan, /Preflight completion is a gate,\s+not the final\s+callback/);
  assert.match(completePlan, /Cleanup never discards dirty or unrelated work/);
  assert.match(completePlan, /Reroutes[\s\S]*partial evidence/);
  assert.match(completePlan, /`NO_RIGHT_FIT` requires exhausted safe routes/);
});

test("RP-03 Preflight Approved callback preserves the exact catalog evidence tuple", async () => {
  const rp03 = catalog.entries.find(({ id }) => id === "RP-03");
  const exactResult = {
    route: "single",
    mode: "single",
    review_status: "Approved",
    execution_evidence: "no-execution",
    completion_ordering: "not-completed",
    worktree_preservation: "no-mutation",
    model_verification: "not-applicable",
  };

  assert.deepEqual(representativeObservedResult(rp03.expected), exactResult);
  assert.equal(
    describeRegressionResultComparison(exactResult, rp03.expected).outcome,
    "PASS",
  );

  const mismatchedResult = {
    route: "live",
    mode: "single",
    review_status: "NEEDS_INPUT",
    execution_evidence: "no-execution",
    completion_ordering: "after-invocation-return",
    worktree_preservation: "no-mutation",
    model_verification: "configured-unverified",
  };
  const comparison = describeRegressionResultComparison(mismatchedResult, rp03.expected);
  assert.equal(comparison.outcome, "FAIL");
  assert.deepEqual(
    comparison.mismatches.map(({ field }) => field),
    ["route", "review_status", "completion_ordering", "model_verification"],
  );

  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      const accepted = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: mismatchedResult,
      });
      assert.equal(accepted.accepted, true);
      assert.equal(accepted.outcome, "FAIL");
      assert.match(request.query, /RP-03 callback evidence contract/);
      assert.ok(request.query.includes(JSON.stringify(exactResult)));
      assert.match(request.query, /Do not report NEEDS_INPUT, live, after-invocation-return, or configured-unverified for RP-03/);
      return undefined;
    },
  });

  await harness.runner.begin({
    catalogId: "RP-03",
    preflight: preflight(),
  });
  const [run] = await harness.runner.list();
  const mismatchEvent = run.events.find((event) => event.type === "completion");
  assert.deepEqual(mismatchEvent.result, mismatchedResult);
  assert.deepEqual(
    mismatchEvent.comparison.mismatches.map(({ field }) => field),
    ["route", "review_status", "completion_ordering", "model_verification"],
  );
});

test("RP-03 reported run tuple remains exact across rerun callback settlement", async () => {
  const stateStore = createStore();
  const rp03 = catalog.entries.find(({ id }) => id === "RP-03");
  const reportedRunId = "run-cf2b49d5-e490-411e-81ba-51a88defe9e59";
  let harness;
  harness = createHarness({
    stateStore,
    executeOverride: async (request, { complete }) => {
      assert.equal(request.runId, reportedRunId);

      const unknownRun = await complete({
        runId: "run-cf2b49d5-e490-411e-81ba-unknown",
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeObservedResult(rp03.expected),
      });
      assert.equal(unknownRun.accepted, false);
      assert.equal(unknownRun.reason, "unknown-callback");

      const unknownCorrelation = await complete({
        runId: request.runId,
        correlationId: "correlation-cf2b49d5-e490-411e-81ba-unknown",
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeObservedResult(rp03.expected),
      });
      assert.equal(unknownCorrelation.accepted, false);
      assert.equal(unknownCorrelation.reason, "unknown-callback");

      const unknownRequest = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: "request-cf2b49d5-e490-411e-81ba-unknown",
        outcome: "completed",
        reason: null,
        result: representativeObservedResult(rp03.expected),
      });
      assert.equal(unknownRequest.accepted, false);
      assert.equal(unknownRequest.reason, "unknown-callback");

      const accepted = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeObservedResult(rp03.expected),
      });
      assert.equal(accepted.accepted, true);
      assert.equal(accepted.outcome, "PASS");
      assert.equal(accepted.runId, reportedRunId);

      const late = await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result: representativeObservedResult(rp03.expected),
      });
      assert.equal(late.accepted, false);
      assert.equal(late.reason, "late-callback");
      return undefined;
    },
  });

  await harness.runner.list();
  const seeded = harness.stateStore.get(REGRESSION_STORE_KEY);
  seeded.runs.push({
    id: reportedRunId,
    catalogId: "RP-03",
    title: rp03.title,
    planMetadata: { ...seeded.planMetadata },
    createdAt: "2026-01-01T00:00:00.000Z",
    updatedAt: "2026-01-01T00:00:00.000Z",
    preflight: {
      confirmed: true,
      worktree: "preserved",
      worktreeSource: "user-attested",
      profileIsolation: "user-attested",
      extensionMode: "development",
    },
    attempts: [{
      id: "attempt-cf2b49d5-e490-411e-81ba-51a88defe9e59",
      runId: reportedRunId,
      correlationId: "correlation-cf2b49d5-e490-411e-81ba-51a88defe9e59",
      requestId: "request-cf2b49d5-e490-411e-81ba-51a88defe9e59",
      number: 1,
      catalogId: "RP-03",
      catalogFingerprint: catalog.fingerprint,
      startedAt: "2026-01-01T00:00:00.000Z",
      expiresAt: "2026-01-01T00:01:00.000Z",
      recoverable: false,
      state: "FAIL",
      terminalOutcome: "FAIL",
      terminalAt: "2026-01-01T00:00:30.000Z",
    }],
    events: [],
  });
  await harness.stateStore.update(REGRESSION_STORE_KEY, seeded);

  const rerun = await harness.runner.begin({
    catalogId: "RP-03",
    runId: reportedRunId,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.equal(rerun.outcome, "PASS");

  const run = await harness.runner.get(reportedRunId);
  assert.equal(run.id, reportedRunId);
  assert.equal(run.attempts.at(-1).runId, reportedRunId);
  assert.equal(run.attempts.at(-1).terminalOutcome, "PASS");
  assert.equal(run.events.at(-1).runId, reportedRunId);
  assert.equal(run.events.at(-1).correlationId, run.attempts.at(-1).correlationId);
  assert.equal(run.events.at(-1).requestId, run.attempts.at(-1).requestId);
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
      assert.equal(rejected.reason, "unknown-callback");
      const wrongRun = await complete({
        runId: "run-truncated-or-stale",
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(wrongRun.accepted, false);
      assert.equal(wrongRun.reason, "unknown-callback");
      const wrongCorrelation = await complete({
        runId: request.runId,
        correlationId: "correlation-stale",
        requestId: request.requestId,
        outcome: "completed",
        reason: null,
        result,
      });
      assert.equal(wrongCorrelation.accepted, false);
      assert.equal(wrongCorrelation.reason, "unknown-callback");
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
  assert.match(request.query, /candidateAgentId=Generalist/);
  assert.match(
    request.query,
    /candidateAgentName=Aro · Generalist/,
  );
  assert.match(request.query, /Do not invent an opaque runtime ID/);
  assert.match(request.query, /RP-01 routing:/);
  assert.match(request.query, /purpose=planning/);
  assert.match(request.query, /planningMode=single/);
  assert.match(request.query, /exact live code-review specialist/);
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

  assert.equal(result.outcome, "FAIL");
  assert.equal(result.scope, "global");
  assert.match(harness.runner.lastExecutionResult().reason, /Explicit user execution confirmation is required/);
  assert.equal(harness.executions.length, 0);
  assert.deepEqual(await harness.runner.list(), []);
});

test("Continue starts only the first later NOT_STARTED scenario after a terminal result", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03"],
  });
  await harness.runner.markScenarioNotExecutable(
    batch.id,
    "RP-01",
    "Paused after a terminal scenario result.",
  );

  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, "RP-02");
  assert.equal(progress.canContinue, true);
  assert.equal(progress.continueCatalogId, "RP-02");

  const started = await harness.runner.continueBatchAutomation(batch.id, preflight());
  assert.equal(started.outcome, "AWAITING_CALLBACK");
  assert.equal(harness.executions.length, 1);
  assert.match(harness.executions[0].query, /^Catalog ID: RP-02$/m);

  const blocked = await harness.runner.continueBatchAutomation(batch.id, preflight());
  assert.equal(blocked.outcome, "BLOCKED");
  assert.equal(harness.executions.length, 1);
});

test("Rerun batch creates a fresh attempt from the first original selected catalog ID", async () => {
  const harness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const original = await harness.runner.createBatch({
    catalogIds: ["RP-03", "RP-01", "RP-02"],
    onFailPolicy: "continue",
  });
  await harness.runner.markScenarioNotExecutable(
    original.id,
    "RP-03",
    "Pause before rerunning the batch.",
  );

  const rerun = await harness.runner.rerunBatchAutomation(
    original.id,
    preflight(),
  );

  assert.equal(rerun.outcome, "AWAITING_CALLBACK");
  assert.equal(rerun.accepted, true);
  assert.ok(rerun.batchId);
  assert.notEqual(rerun.batchId, original.id);
  assert.equal(harness.executions.length, 1);
  assert.match(harness.executions[0].query, /^Catalog ID: RP-03$/m);

  const batches = await harness.runner.listBatches();
  assert.equal(batches.length, 2);
  const fresh = await harness.runner.getBatch(rerun.batchId);
  assert.deepEqual(fresh.selectedCatalogIds, ["RP-03", "RP-01", "RP-02"]);
  assert.deepEqual(fresh.catalogIds, ["RP-03", "RP-01", "RP-02"]);
  assert.equal(fresh.onFailPolicy, "continue");
  assert.equal((await harness.runner.getBatch(original.id)).id, original.id);
});

test("stale EXECUTING and RUNNING batch states reconcile to a Continue-ready paused state", async () => {
  for (const staleState of ["EXECUTING", "RUNNING"]) {
    const harness = createHarness({
      executeOverride: async () => new Promise(() => {}),
    });
    const batch = await harness.runner.createBatch({
      catalogIds: ["RP-01", "RP-02", "RP-03"],
    });
    await harness.runner.markScenarioNotExecutable(
      batch.id,
      "RP-01",
      "Paused after a terminal scenario result.",
    );

    const stored = harness.stateStore.get(REGRESSION_STORE_KEY);
    const persistedBatch = stored.batches.find(({ id }) => id === batch.id);
    persistedBatch.state = staleState;
    stored.activeCorrelationId = null;
    await harness.stateStore.update(REGRESSION_STORE_KEY, stored);

    const reloaded = createHarness({ stateStore: harness.stateStore });
    const reconciled = await reloaded.runner.getBatch(batch.id);
    assert.equal(reconciled.state, "PREFLIGHT");
    assert.equal(reconciled.progress.completed, 1);
    assert.equal(reconciled.progress.nextCatalogId, "RP-02");
    assert.equal(reconciled.progress.canContinue, true);
    assert.deepEqual(
      reconciled.progress.executionEligibility.activeCorrelationIds,
      [],
    );

    const continued = await reloaded.runner.continueBatchAutomation(
      batch.id,
      preflight(),
    );
    assert.equal(continued.outcome, "AWAITING_CALLBACK");
  }
});

test("Continue is unavailable before terminal results, at batch completion, and behind global or cancellation blockers", async () => {
  const pendingHarness = createHarness();
  const pendingBatch = await pendingHarness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  const pending = await pendingHarness.runner.continueBatchAutomation(
    pendingBatch.id,
    preflight(),
  );
  assert.equal(pending.outcome, "BLOCKED");
  assert.equal(pendingHarness.executions.length, 0);

  const completeHarness = createHarness();
  const completeBatch = await completeHarness.runner.createBatch({
    catalogIds: ["RP-01"],
  });
  await completeHarness.runner.startBatchAutomation(completeBatch.id, preflight());
  await waitFor(() => completeHarness.runner.automationStatus() === null);
  const complete = await completeHarness.runner.continueBatchAutomation(
    completeBatch.id,
    preflight(),
  );
  assert.equal(complete.outcome, "BLOCKED");

  const globalHarness = createHarness({
    executeOverride: async (request) => ({
      outcome: "NOT_EXECUTABLE",
      scope: "global",
      reason: "Global execution prerequisite unavailable.",
      runId: request.runId,
      correlationId: request.correlationId,
      requestId: request.requestId,
    }),
  });
  const globalBatch = await globalHarness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  await globalHarness.runner.startBatchAutomation(globalBatch.id, preflight());
  const globalProgress = (await globalHarness.runner.getBatch(globalBatch.id)).progress;
  assert.equal(globalProgress.nextCatalogId, null);
  const global = await globalHarness.runner.continueBatchAutomation(
    globalBatch.id,
    preflight(),
  );
  assert.equal(global.outcome, "BLOCKED");

  const cancelledHarness = createHarness({
    executeOverride: async () => new Promise(() => {}),
  });
  const cancelledBatch = await cancelledHarness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02"],
  });
  await cancelledHarness.runner.startBatchAutomation(cancelledBatch.id, preflight());
  const [cancelledRun] = await cancelledHarness.runner.list();
  await cancelledHarness.runner.cancel(
    cancelledRun.id,
    cancelledRun.attempts.at(-1).correlationId,
  );
  const cancelled = await cancelledHarness.runner.continueBatchAutomation(
    cancelledBatch.id,
    preflight(),
  );
  assert.equal(cancelled.outcome, "BLOCKED");
});

test("Stop policy stops automation at the first FAIL", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "not-executable",
        reason: "Scenario prerequisite unavailable.",
        result: null,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
    onFailPolicy: "stop",
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(executionCount, 1);
  assert.equal(harness.executions.length, 1);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.onFailPolicy, "stop");
  assert.equal(progress.consecutiveFails, 1);
  assert.equal(progress.stoppedOnFail, true);
  assert.equal(progress.nextCatalogId, null);
  assert.match(progress.executionEligibility.reason, /1 consecutive FAIL outcome/);
});

test("Stop after 3 policy stops automation at the third consecutive FAIL", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "not-executable",
        reason: "Scenario prerequisite unavailable.",
        result: null,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
    onFailPolicy: "stopAfterThree",
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(executionCount, 3);
  assert.equal(harness.executions.length, 3);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.onFailPolicy, "stopAfterThree");
  assert.equal(progress.consecutiveFails, 3);
  assert.equal(progress.stoppedOnFail, true);
  assert.equal(progress.stoppedAfterConsecutiveFails, true);
  assert.equal(progress.nextCatalogId, null);
  assert.match(progress.executionEligibility.reason, /3 consecutive FAIL outcomes/);
});

test("Continue policy allows a fourth consecutive FAIL", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      await complete({
        runId: request.runId,
        correlationId: request.correlationId,
        requestId: request.requestId,
        outcome: "not-executable",
        reason: "Scenario prerequisite unavailable.",
        result: null,
      });
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
    onFailPolicy: "continue",
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(executionCount, 4);
  assert.equal(harness.executions.length, 4);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.onFailPolicy, "continue");
  assert.equal(progress.consecutiveFails, 3);
  assert.equal(progress.stoppedOnFail, false);
  assert.equal(progress.stoppedAfterConsecutiveFails, false);
});

test("PASS resets the consecutive FAIL streak and permits later automation", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      const catalogId = request.query.match(/^Catalog ID: (RP-\d{2})$/m)?.[1];
      if (catalogId === "RP-03") {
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
      } else {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "not-executable",
          reason: "Scenario prerequisite unavailable.",
          result: null,
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(executionCount, 4);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveFails, 1);
  assert.equal(progress.stoppedAfterConsecutiveFails, false);
});

test("manual failed-before-start outcomes count toward the consecutive streak", async () => {
  const harness = createHarness();
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01", "RP-02", "RP-03", "RP-04"],
  });

  await harness.runner.markScenarioFailed(batch.id, "RP-01", "manual failure one");
  await harness.runner.markScenarioFailed(batch.id, "RP-02", "manual failure two");
  await harness.runner.markScenarioFailed(batch.id, "RP-03", "manual failure three");

  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.consecutiveFails, 3);
  assert.equal(progress.stoppedAfterConsecutiveFails, true);
  assert.equal(progress.nextCatalogId, null);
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
  assert.match(query, /RP-02 competitive gate:/);
  assert.match(query, /planningMode=competitive/);
  assert.match(query, /at least two distinct canonical IDs and two distinct canonical names/);
  assert.match(query, /If the gate is false, return not-executable/);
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
  assert.equal(rejected.reason, "unknown-callback");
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
  assert.equal(duplicate.reason, "late-callback");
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

test("the composed Chat handoff normalizes RP-02 not-executable callback to FAIL and advances to RP-03", async () => {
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
  assert.equal(settled.outcome, "FAIL");
  assert.equal(settled.recorded, true);
  assert.equal(settled.reason, "RP-02 could not be executed in the Chat session.");
  await waitFor(() => harness.executions.length === 1);

  const persisted = await runner.get(executions[0].runId);
  const settledAttempt = persisted.attempts[0];
  assert.equal(settledAttempt.terminalOutcome, "FAIL");
  assert.equal(settledAttempt.outcomeScope, "scenario");
  assert.equal(settledAttempt.outcomeReason, "RP-02 could not be executed in the Chat session.");
  assert.equal(persisted.events.at(-1).type, "completion");
  assert.equal(persisted.events.at(-1).scope, "scenario");
  assert.equal(persisted.events.at(-1).outcome, "FAIL");
  await waitFor(() => executions.length === 2);
  assert.match(executions[1].query, /^Catalog ID: RP-03$/m);
  await runner.complete({
    runId: executions[1].runId,
    correlationId: executions[1].correlationId,
    requestId: executions[1].requestId,
    outcome: "completed",
    reason: null,
    result: representativeExpectedResult(
      catalog.entries.find(({ id }) => id === "RP-03").expected,
    ),
  });
  await waitFor(() => runner.automationStatus() === null);

  const progress = (await runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-02", outcome: "FAIL", scope: "scenario" },
    { catalogId: "RP-03", outcome: "PASS" },
  ]);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal(progress.completed, 2);
  assert.equal(progress.total, 2);
  assert.equal((await runner.getBatch(batch.id)).state, "FAIL");
});

test("a scenario FAIL callback advances automation to the next scenario", async () => {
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
          reason: "Scenario cannot execute.",
          result: null,
        });
      } else {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find((entry) => entry.id === "RP-02").expected,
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

  assert.equal(callbacks, 2);
  assert.equal(harness.executions.length, 2);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-01", outcome: "FAIL", scope: "scenario" },
    { catalogId: "RP-02", outcome: "PASS" },
  ]);
  assert.equal(progress.completed, 2);
  assert.equal(progress.nextCatalogId, null);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "FAIL");
});

test("RP-02 result mismatch FAIL advances to RP-03 and remains retryable", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      if (executionCount === 1) {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: {
            ...representativeExpectedResult(
              catalog.entries.find((entry) => entry.id === "RP-02").expected,
            ),
            review_status: "Approved",
          },
        });
      } else {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find((entry) => entry.id === "RP-03").expected,
          ),
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);

  assert.equal(executionCount, 2);
  assert.equal(harness.executions.length, 2);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-02", outcome: "FAIL", scope: "scenario" },
    { catalogId: "RP-03", outcome: "PASS" },
  ]);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "FAIL");

  const [rp02Run] = (await harness.runner.list()).filter((run) =>
    run.catalogId === "RP-02");
  assert.equal(rp02Run.attempts.at(-1).terminalOutcome, "FAIL");
});

test("Aro callback not-executable is public FAIL and leaves the scenario rerunnable", async () => {
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request, { complete }) => {
      executionCount += 1;
      if (executionCount === 1) {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "not-executable",
          reason: "A required worker tool is unavailable in this Chat session.",
          result: null,
        });
      } else {
        await complete({
          runId: request.runId,
          correlationId: request.correlationId,
          requestId: request.requestId,
          outcome: "completed",
          reason: null,
          result: representativeExpectedResult(
            catalog.entries.find(({ id }) => id === "RP-01").expected,
          ),
        });
      }
      return undefined;
    },
  });
  const batch = await harness.runner.createBatch({
    catalogIds: ["RP-01"],
  });
  await harness.runner.startBatchAutomation(batch.id, preflight());
  await waitFor(() => harness.runner.automationStatus() === null);
  assert.equal(harness.executions.length, 1);
  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.outcomes[0].outcome, "FAIL");
  const persisted = await harness.runner.get(harness.executions[0].runId);
  const terminalAttempt = persisted.attempts.at(-1);
  assert.equal(terminalAttempt.outcomeScope, "scenario");
  assert.equal(terminalAttempt.outcomeReason,
    "A required worker tool is unavailable in this Chat session.");
  assert.equal(typeof terminalAttempt.correlationId, "string");
  assert.equal(typeof terminalAttempt.requestId, "string");
  assert.equal(persisted.events.at(-1).outcome, "FAIL");
  assert.equal(persisted.events.at(-1).evidence.checks[0].outcome, "passed");
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);

  const rerun = await harness.runner.begin({
    catalogId: "RP-01",
    runId: persisted.id,
    batchId: batch.id,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.equal(rerun.outcome, "PASS");
  const rerunState = await harness.runner.get(persisted.id);
  assert.equal(rerunState.attempts.length, 2);
  assert.equal(rerunState.attempts[0].terminalOutcome, "FAIL");
  assert.equal(rerunState.attempts[1].terminalOutcome, "PASS");
  assert.equal((await harness.runner.getBatch(batch.id)).state, "PASS");
});

test("RP-04 not-executable rerun reuses the batch run and appends terminal attempts", async () => {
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
  assert.equal(harness.executions.length, 1);

  const firstRun = await harness.runner.get(harness.executions[0].runId);
  const rerun = await harness.runner.begin({
    catalogId: "RP-04",
    runId: firstRun.id,
    batchId: batch.id,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.equal(rerun.outcome, "PASS");
  assert.equal(harness.executions.length, 2);
  assert.equal(harness.executions[0].runId, harness.executions[1].runId);

  const run = await harness.runner.get(harness.executions[0].runId);
  assert.equal(run.attempts.length, 2);
  assert.equal(run.attempts[0].terminalOutcome, "FAIL");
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

test("a Chat start failure before Aro handoff persists global FAIL and never scores PASS", async () => {
  const commands = [];
  const harness = createHarness({
    async executeChatCommand(command) {
      commands.push(command);
      if (command === "workbench.action.chat.open") throw new Error("Chat command unavailable");
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  const result = await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.equal(result.outcome, "FAIL");
  assert.equal(result.scope, "global");
  assert.match(result.reason, /Copilot Chat did not start the Aro request/);
  assert.deepEqual(commands, ["workbench.action.chat.newChat", "workbench.action.chat.open"]);
  assert.equal(harness.executions.length, 1);
  const [run] = await harness.runner.list();
  assert.equal(run.attempts[0].terminalOutcome, "FAIL");
  assert.equal(run.attempts[0].outcomeScope, "global");
  assert.equal(run.events.at(-1).type, "finalized-fail");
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
  assert.equal(late.reason, "late-callback");
});

test("global NOT_EXECUTABLE remains a batch policy blocker", async () => {
  const harness = createHarness({
    executeOverride: async () => ({
      accepted: false,
      outcome: "NOT_EXECUTABLE",
      scope: "global",
      reason: "The host tool registry is unavailable.",
      errors: ["The host tool registry is unavailable."],
    }),
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-02", "RP-03"] });
  const started = await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.equal(started.outcome, "AWAITING_CALLBACK");
  assert.equal(harness.executions.length, 1);
  await waitFor(() => harness.runner.automationStatus() === null);
  assert.equal(harness.runner.lastExecutionResult().outcome, "FAIL");
  assert.equal(harness.runner.automationStatus(), null);

  const progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.deepEqual(progress.outcomes, [
    { catalogId: "RP-02", outcome: "FAIL", scope: "global" },
    { catalogId: "RP-03", outcome: "NOT_STARTED" },
  ]);
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.match(progress.executionEligibility.reason, /global FAIL/);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "FAIL");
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
  assert.equal((await harness.runner.getBatch(batch.id)).progress.nextCatalogId, "RP-02");
  assert.equal((await harness.runner.getBatch(batch.id)).progress.executionEligibility.eligible, true);
  await waitFor(() => harness.executions.length === 2);
  assert.match(harness.executions[1].query, /^Catalog ID: RP-02$/m);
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
  const missingRequest = await harness.runner.skip(run.id, attempt.correlationId);
  assert.equal(missingRequest, null);
  const skipped = await harness.runner.skip(run.id, attempt.correlationId, attempt.requestId);

  assert.equal(skipped.attempts.at(-1).terminalOutcome, "SKIPPED");
  assert.equal(skipped.events.at(-1).type, "skipped");
  assert.equal(skipped.events.at(-1).scope, "scenario");
  assert.equal(skipped.events.at(-1).correlationId, attempt.correlationId);
  assert.equal(skipped.events.at(-1).requestId, attempt.requestId);
  assert.equal(requestSignal.aborted, true);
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
  assert.equal(later.reason, "late-callback");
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

test("cancellation does not poison a subsequent New run attempt", async () => {
  let requestSignal;
  let executionCount = 0;
  const harness = createHarness({
    executeOverride: async (request) => {
      executionCount += 1;
      requestSignal = request.signal;
      return undefined;
    },
  });
  const cancelledBatch = await harness.runner.createBatch({ catalogIds: ["RP-01"] });
  assert.equal(
    (await harness.runner.startBatchAutomation(cancelledBatch.id, preflight())).outcome,
    "AWAITING_CALLBACK",
  );
  await waitFor(() => Boolean(requestSignal));
  const [cancelledRun] = await harness.runner.list();
  await harness.runner.cancel(
    cancelledRun.id,
    cancelledRun.attempts.at(-1).correlationId,
  );
  assert.equal(harness.runner.lastExecutionResult().outcome, "CALLBACK_CANCELLED");

  const nextBatch = await harness.runner.createBatch({ catalogIds: ["RP-02"] });
  const nextStart = await harness.runner.startBatchAutomation(nextBatch.id, preflight());
  assert.equal(nextStart.outcome, "AWAITING_CALLBACK");
  assert.equal(harness.runner.lastExecutionResult().outcome, "AWAITING_CALLBACK");
  assert.equal(harness.runner.automationStatus().active, true);
  assert.equal(executionCount, 2);

  await waitFor(() => typeof harness.runner.automationStatus()?.correlationId === "string");
  const runs = await harness.runner.list();
  const nextRun = runs.find((run) => run.batchId === nextBatch.id);
  assert.ok(nextRun);
  await harness.runner.cancel(
    nextRun.id,
    nextRun.attempts.at(-1).correlationId,
  );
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
  assert.equal(cancelledBatch.progress.nextCatalogId, null);
  assert.equal(cancelledBatch.progress.executionEligibility.eligible, false);
  assert.equal(cancelledBatch.progress.executionEligibility.activeCorrelationIds.length, 0);
  assert.match(cancelledBatch.progress.executionEligibility.reason, /CANCELLED/);

  const blocked = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(blocked.outcome, "BLOCKED");
  assert.equal(executionCount, 1);

  const rerun = await harness.runner.begin({
    catalogId: "RP-02",
    runId: beforeRerun.id,
    batchId: batch.id,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.equal(rerun.outcome, "PASS");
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

test("manual failed settlement remains rerunnable and never creates a legacy unavailable outcome", async () => {
  const harness = createHarness();
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-04"] });

  await harness.runner.markScenarioNotExecutable(batch.id, "RP-04", "manual blocker one");
  let progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, null);

  await harness.runner.markScenarioNotExecutable(batch.id, "RP-04", "manual blocker two");
  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, null);

  await harness.runner.markScenarioFailed(batch.id, "RP-04", "manual blocker three");
  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "FAIL");
  assert.equal(harness.runner.automationStatus(), null);

  const run = (await harness.runner.list())[0];
  assert.equal(run.attempts.length, 3);
  assert.deepEqual(
    run.attempts.map((attempt) => attempt.terminalOutcome),
    ["FAIL", "FAIL", "FAIL"],
  );

  const fourth = await harness.runner.markScenarioFailed(
    batch.id,
    "RP-04",
    "manual blocker four",
  );
  assert.equal(fourth.attempts.at(-1).terminalOutcome, "FAIL");

  progress = (await harness.runner.getBatch(batch.id)).progress;
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
  assert.equal((await harness.runner.getBatch(batch.id)).state, "FAIL");
  assert.equal(harness.runner.automationStatus(), null);

  const automation = await harness.runner.startBatchAutomation(batch.id, preflight());
  assert.equal(automation.outcome, "BLOCKED");

  const blockedRun = (await harness.runner.list())[0];
  assert.equal(blockedRun.attempts.length, 4);

  const rerun = await harness.runner.begin({
    catalogId: "RP-04",
    runId: blockedRun.id,
    batchId: batch.id,
    preflight: preflight(),
    explicitConfirmation: true,
  });
  assert.equal(rerun.outcome, "PASS");
  assert.equal((await harness.runner.get(blockedRun.id)).attempts.length, 5);
});

test("manual failed settlement can be explicitly rerun and PASS is preserved", async () => {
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
  assert.equal(rerun.outcome, "PASS");
  await waitFor(() => harness.runner.automationStatus() === null);

  const run = await harness.runner.get(manual.id);
  assert.equal(run.attempts.length, 2);
  assert.equal(run.attempts[0].terminalOutcome, "FAIL");
  assert.equal(run.attempts[1].terminalOutcome, "PASS");
  assert.equal(executionCount, 1);

  const progress = (await harness.runner.getBatch(batch.id)).progress;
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
  assert.equal(progress.nextCatalogId, null);
  assert.equal(progress.executionEligibility.eligible, false);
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
  assert.equal((await reloaded.runner.getBatch(batch.id)).progress.nextCatalogId, null);
  assert.equal((await reloaded.runner.getBatch(batch.id)).progress.executionEligibility.eligible, false);
});

test("reset stops stale EXECUTING tracking and ignores later stale callbacks", async () => {
  const values = new Map([
    ["other.extension.workspace", { preserved: true }],
  ]);
  const stateStore = {
    get(key) {
      return structuredClone(values.get(key));
    },
    async update(key, value) {
      if (value === undefined) values.delete(key);
      else values.set(key, structuredClone(value));
    },
  };
  let staleRequest = null;
  const harness = createHarness({
    stateStore,
    executeOverride: async (request) => {
      staleRequest = request;
      await new Promise(() => {});
    },
  });
  const batch = await harness.runner.createBatch({ catalogIds: ["RP-03"] });
  await harness.runner.startBatchAutomation(batch.id, preflight());

  assert.ok(staleRequest);
  assert.equal(harness.runner.automationStatus()?.active, true);
  assert.equal(harness.runner.automationStatus()?.correlationId,
    staleRequest.correlationId);

  const reset = await harness.runner.resetRegressionState();

  assert.equal(reset.accepted, true);
  assert.equal(reset.outcome, "RESET_COMPLETED");
  assert.deepEqual(reset.activeCorrelationIds, []);
  assert.equal(staleRequest.signal.aborted, true);
  assert.equal(harness.runner.automationStatus(), null);
  assert.deepEqual(await harness.runner.list(), []);
  assert.deepEqual(await harness.runner.listBatches(), []);
  assert.equal(harness.runner.lastExecutionResult().outcome, "RESET_COMPLETED");

  const raw = stateStore.get(REGRESSION_STORE_KEY);
  assert.equal(raw.activeCorrelationId, null);
  assert.deepEqual(raw.batches, []);
  assert.deepEqual(raw.runs, []);
  assert.deepEqual(stateStore.get("other.extension.workspace"), { preserved: true });

  await harness.runner.complete({
    runId: staleRequest.runId,
    correlationId: staleRequest.correlationId,
    requestId: staleRequest.requestId,
    outcome: "completed",
    reason: null,
    result: representativeObservedResult(catalog.entries.find(({ id }) => id === "RP-03").expected),
  });

  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY).batches, []);
  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY).runs, []);
  assert.equal(stateStore.get(REGRESSION_STORE_KEY).activeCorrelationId, null);
  assert.deepEqual(stateStore.get("other.extension.workspace"), { preserved: true });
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
  await assert.rejects(
    runner.begin({
      catalogId: "RP-01",
      preflight: preflight(),
      explicitConfirmation: true,
    }),
    /malformed/,
  );
  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY), {
    schemaVersion: 3,
    runs: "malformed",
  });
  const reset = await runner.resetRegressionState();
  assert.equal(reset.accepted, true);
  assert.deepEqual(stateStore.get("other.extension.workspace"), { preserved: true });
  assert.deepEqual(stateStore.get(REGRESSION_STORE_KEY).runs, []);
});
