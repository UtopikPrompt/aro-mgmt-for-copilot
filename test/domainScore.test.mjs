import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  BENCHMARK_SUITES,
  MAX_EVIDENCE_AGE_DAYS,
  QUALITY_RUBRIC,
  TASKS_PER_SUITE,
  applyEvaluationRecords,
  describeDomainEvidence,
  parseEvaluationRecord,
  rankDomainCandidates,
  readDomainScoreState,
  summarizeModelEvidence,
} = require("../src/domainScore.js");
const {
  MODEL_POLICY_DOMAINS,
  recommendDomainModel,
  resolveConfiguredMatrixAssignment,
  resolveEffectiveModelAssignment,
} = require("../src/agentManager.js");

const now = new Date("2026-06-01T00:00:00Z");
const daysAgo = (days) => new Date(now.getTime() - days * 86400000).toISOString();
const [alpha, beta, gamma] = ["alpha", "beta", "gamma"]
  .map((id) => ({ vendor: "provider", id, name: id }));
const capabilities = [alpha, beta, gamma]
  .map(({ vendor, id }) => ({ vendor, id, domain: "Code" }));

function criteriaFor(quality) {
  let remaining = quality;
  return Object.fromEntries(QUALITY_RUBRIC.criteria.map(({ id, max }) => {
    const value = Math.min(max, remaining);
    remaining -= value;
    return [id, value];
  }));
}

// Synthetic records exercise the contract; they are not model benchmark results.
function record(model, qualities, {
  age = 10, costUsd = 0.01, latencyMs = 100, ...overrides
} = {}) {
  const suite = BENCHMARK_SUITES.Code;
  const values = Array.isArray(qualities) ? qualities : Array(TASKS_PER_SUITE).fill(qualities);
  return {
    vendor: model.vendor,
    id: model.id,
    domain: "Code",
    suiteId: suite.suiteId,
    suiteVersion: suite.suiteVersion,
    protocol: suite.protocol,
    results: values.map((quality, index) => ({
      taskId: suite.tasks[index].taskId,
      result: "Synthetic test result.",
      criteria: criteriaFor(quality),
      quality,
      inputTokens: 10,
      outputTokens: 20,
      costUsd,
      latencyMs,
    })),
    provenance: { source: "unit-test", evaluator: "test", reference: "synthetic" },
    evaluatedAt: daysAgo(age),
    ...overrides,
  };
}

const rank = (records, candidates = [alpha, beta], options = {}) =>
  rankDomainCandidates({ candidates, domain: "Code", records, now, ...options });
const order = (ranking) => ranking.candidates.map(({ id }) => id);

test("every domain has a versioned five-task suite and the rubric totals 100", () => {
  assert.deepEqual(Object.keys(BENCHMARK_SUITES), [...MODEL_POLICY_DOMAINS]);
  for (const suite of Object.values(BENCHMARK_SUITES)) {
    assert.equal(suite.tasks.length, 5);
    assert.equal(new Set(suite.tasks.map((task) => task.taskId)).size, 5);
    assert.ok(suite.suiteVersion && suite.protocol && suite.suiteId);
  }
  assert.equal(QUALITY_RUBRIC.criteria.reduce((sum, { max }) => sum + max, 0), 100);
});

test("evaluation records are validated and never partially trusted", () => {
  assert.ok(parseEvaluationRecord(record(alpha, 80), { now }).record);
  const valid = record(alpha, 80);
  for (const invalid of [
    { ...valid, extra: true },
    { ...valid, suiteId: "aro-data" },
    { ...valid, provenance: { source: "only" } },
    { ...valid, evaluatedAt: "2026-06-02T00:00:00Z" },
    { ...valid, results: [{ ...valid.results[0], quality: 99 }] },
    { ...valid, results: [{ ...valid.results[0], inputTokens: undefined }] },
    { ...valid, results: [valid.results[0], valid.results[0]] },
  ]) {
    assert.ok(parseEvaluationRecord(invalid, { now }).error, JSON.stringify(invalid));
  }
});

test("state is versioned, idempotent, and preserves unknown schemas", () => {
  const first = applyEvaluationRecords(undefined, [record(alpha, 80)], { now });
  assert.equal(first.accepted, 1);
  const repeat = applyEvaluationRecords(first.state, [record(alpha, 80)], { now });
  assert.equal(repeat.state.records.length, 1);
  const unknown = applyEvaluationRecords({ schemaVersion: 9 }, [record(alpha, 80)], { now });
  assert.equal(unknown.state, null);
  assert.equal(unknown.accepted, 0);
  assert.equal(readDomainScoreState({ schemaVersion: 9 }).writable, false);
});

test("the score is the equal-weight mean of the five actual task qualities", () => {
  const evidence = summarizeModelEvidence(alpha, "Code",
    [record(alpha, [100, 90, 80, 70, 65])], { now });
  assert.equal(evidence.qualityScore, 81);
  assert.equal(evidence.evidenceState, "current");
  assert.equal(evidence.inputTokens, 50);
  assert.equal(evidence.outputTokens, 100);
  assert.equal(evidence.latencyMs, 100);
});

test("missing, incomplete, and incomparable evidence is unavailable, not estimated", () => {
  for (const [records, state] of [
    [[], "unavailable"],
    [[record(alpha, [90, 90])], "incomplete"],
    [[record(alpha, 90, { suiteVersion: "0.9.0" })], "incomparable"],
    [[record(alpha, 90, { protocol: "other" })], "incomparable"],
  ]) {
    const evidence = summarizeModelEvidence(alpha, "Code", records, { now });
    assert.equal(evidence.qualityScore, null);
    assert.equal(evidence.evidenceState, state);
    assert.match(describeDomainEvidence(evidence), /Score unavailable/);
  }
});

test("score stays fixed while rank follows the currently eligible models", () => {
  const records = [record(alpha, 70), record(beta, 80), record(gamma, 90)];
  const three = rank(records, [alpha, beta, gamma]);
  assert.deepEqual(order(three), ["gamma", "beta", "alpha"]);
  const alphaAmongThree = three.candidates.find(({ id }) => id === "alpha");
  assert.equal(alphaAmongThree.rank, 3);
  assert.equal(alphaAmongThree.rankOf, 3);
  const two = rank(records, [alpha, beta]);
  const alphaAmongTwo = two.candidates.find(({ id }) => id === "alpha");
  assert.equal(alphaAmongTwo.rank, 2);
  assert.equal(alphaAmongTwo.rankOf, 2);
  assert.equal(alphaAmongTwo.qualityScore, alphaAmongThree.qualityScore);
});

test("evidence orders only with two current comparable models within 180 days", () => {
  assert.equal(MAX_EVIDENCE_AGE_DAYS, 180);
  const atLimit = rank([record(alpha, 70, { age: 180 }), record(beta, 90, { age: 180 })]);
  assert.equal(atLimit.basis, "evidence");
  assert.deepEqual(order(atLimit), ["beta", "alpha"]);
  assert.equal(atLimit.candidates[0].confidence, "medium");
  const recent = rank([record(alpha, 70, { age: 90 }), record(beta, 90, { age: 90 })]);
  assert.equal(recent.candidates[0].confidence, "high");
  for (const records of [
    [record(alpha, 70), record(beta, 90, { age: 181 })],
    [record(beta, 90)],
    [record(alpha, 70), record(beta, 90, { suiteVersion: "2.0.0" })],
  ]) {
    const result = rank(records);
    assert.equal(result.basis, "configured");
    assert.deepEqual(order(result), ["alpha", "beta"]);
  }
  const stale = rank([record(alpha, 70, { age: 181 })]).candidates[0];
  assert.equal(stale.evidenceState, "stale");
  assert.equal(stale.qualityScore, 70);
  assert.equal(stale.confidence, "low");
});

test("cost then latency break ties and remaining ties keep saved order", () => {
  assert.deepEqual(order(rank([
    record(alpha, 80, { costUsd: 0.02 }), record(beta, 80, { costUsd: 0.01 }),
  ])), ["beta", "alpha"]);
  assert.deepEqual(order(rank([
    record(alpha, 80, { latencyMs: 200 }), record(beta, 80, { latencyMs: 100 }),
  ])), ["beta", "alpha"]);
  assert.deepEqual(order(rank([record(alpha, 80), record(beta, 80)])), ["alpha", "beta"]);
  assert.deepEqual(
    order(rank([record(alpha, 80), record(beta, 80)], [beta, alpha])),
    ["beta", "alpha"],
  );
  assert.deepEqual(order(rank([
    record(alpha, 81, { costUsd: 9 }), record(beta, 80, { costUsd: 0 }),
  ])), ["alpha", "beta"], "cost never substitutes for quality");
  assert.deepEqual(order(rank([
    record(alpha, 80, { costUsd: null }), record(beta, 80, { costUsd: 0 }),
  ])), ["alpha", "beta"]);
});

test("a user pin changes rank only and never the evidence score", () => {
  const records = [record(alpha, 70), record(beta, 90)];
  const pinned = rank(records, [alpha, beta], { pin: alpha });
  assert.equal(pinned.basis, "user-pin");
  assert.deepEqual(order(pinned), ["alpha", "beta"]);
  assert.equal(pinned.candidates[0].qualityScore, 70);
  assert.equal(pinned.candidates[0].pinnedByUser, true);
  assert.equal(pinned.candidates[1].qualityScore, 90);
});

test("live and fallback resolvers apply evidence to auto-managed models but not explicit order", () => {
  const evaluationRecords = [record(alpha, 70), record(beta, 90)];
  for (const [policy, rankBasis, id] of [
    [{ mode: "auto" }, "evidence", "beta"],
    [{ mode: "auto", domains: { Code: [alpha, beta] } }, "user-order", "alpha"],
  ]) {
    for (const resolved of [
      resolveEffectiveModelAssignment({
        policy, target: { domain: "Code" },
        evaluationRecords, eligibleModels: [alpha, beta], now,
      }),
      resolveConfiguredMatrixAssignment({
        policy, target: { domain: "Code" }, capabilities: capabilities.slice(0, 2),
        evaluationRecords, now,
      }),
    ]) {
      assert.equal(resolved.rankBasis, rankBasis);
      assert.equal(resolved.id, id);
    }
  }
});

test("without evidence explicit order wins and auto-managed models order by credits", () => {
  const priced = [{ ...alpha, inputCost: 9, outputCost: 9 }, { ...beta, inputCost: 1, outputCost: 1 }];
  const configured = resolveEffectiveModelAssignment({
    policy: { mode: "auto", domains: { Code: [beta, alpha] } },
    target: { domain: "Code" }, eligibleModels: priced, now,
  });
  assert.equal(configured.rankBasis, "user-order");
  assert.deepEqual(configured.candidates.map(({ id }) => id), ["beta", "alpha"]);
  const derived = recommendDomainModel({
    eligibleModels: priced, domain: "Code", now,
  });
  assert.equal(derived.rankBasis, "credits");
  assert.deepEqual(derived.candidates.map(({ id }) => id), ["beta", "alpha"]);
});

test("tool contracts require dispatch complexity and carry no difficulty routing", () => {
  const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
  const tools = new Map(manifest.contributes.languageModelTools
    .map((tool) => [tool.name, tool]));
  const policy = tools.get("aroGetModelPolicy").inputSchema;
  assert.deepEqual(policy.required, ["domain"]);
  assert.equal(policy.properties.difficulty, undefined);
  const research = tools.get("aroApplyModelCapabilityResearch").inputSchema.properties;
  assert.equal(research.rankingAssessments, undefined);
  assert.doesNotMatch(JSON.stringify(research), /difficulty|rankingReviewed/);
  assert.equal(research.evaluationRecords.items.properties.results.maxItems, TASKS_PER_SUITE);
  assert.doesNotMatch(
    JSON.stringify(tools.get("aroCompleteDispatch").inputSchema), /difficulty/);
  const prepare = tools.get("aroPrepareDispatch").inputSchema;
  assert.ok(prepare.required.includes("complexity"));
  assert.equal(prepare.properties.difficulty, undefined);
  for (const complexity of [prepare.properties.complexity, policy.properties.complexity]) {
    assert.deepEqual(complexity.required, [
      "scope", "dependencies", "uncertainty", "consequences", "verification", "confidence",
    ]);
    assert.equal(complexity.additionalProperties, false);
    assert.equal(complexity.properties.scope.maximum, 20);
  }
});
