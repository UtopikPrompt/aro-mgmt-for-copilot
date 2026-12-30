import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  normalizeDomainScore,
  readDomainSuitability,
  domainSuitabilityState,
  applyDomainEvaluations,
  summarizeDomainSuitability,
  renderDomainSuitability,
} = require("../dist/host/domain-suitability.cjs");

const models = [
  { vendor: "provider", id: "alpha", name: "Alpha" },
  { vendor: "provider", id: "beta", name: "Beta" },
];
const capabilities = models.map(({ vendor, id }) =>
  ({ vendor, id, domain: "Code", difficulty: "standard" }));
const sources = [
  { title: "Official", url: "https://official.example.com/a", type: "official" },
  { title: "Independent", url: "https://independent.example.org/b", type: "independent" },
];
const now = new Date("2026-06-01T00:00:00Z");

function submission(id, score, overrides = {}) {
  return {
    vendor: "provider",
    id,
    domain: "Code",
    evaluation: {
      benchmark: "Exact benchmark",
      version: "1",
      metric: "pass rate",
      scale: "percent",
      direction: "higher",
      score,
      scaleMin: 0,
      scaleMax: 100,
      publishedAt: "2026-05-01",
      evidence: "A fetched public evaluation of this exact model and version.",
      sources,
      ...overrides,
    },
  };
}

function apply(submissions, evaluations = []) {
  return applyDomainEvaluations({
    evaluations,
    submissions,
    models,
    domains: ["Code", "Data"],
    capabilities,
    validateSources: (value) => ({ valid: value?.length >= 2, sources: value }),
    now,
  });
}

test("scores normalize only from a published range and scoring direction", () => {
  const base = { score: 15, scaleMin: 10, scaleMax: 30, direction: "higher" };
  assert.equal(normalizeDomainScore(base), 25);
  assert.equal(normalizeDomainScore({ ...base, direction: "lower" }), 75);
  assert.equal(normalizeDomainScore({ score: 15, direction: "higher" }), null);
  assert.equal(normalizeDomainScore({ ...base, score: 31 }), null);
  assert.equal(normalizeDomainScore({ ...base, scaleMax: 10 }), null);
});

test("invalid evaluations are reported and never recorded", () => {
  for (const invalid of [
    submission("alpha", 120),
    submission("alpha", 50, { scaleMax: undefined }),
    submission("alpha", Number.NaN),
    submission("alpha", 50, { direction: "sideways" }),
    submission("alpha", 50, { publishedAt: "2026-02-30" }),
    submission("alpha", 50, { publishedAt: "2027-01-01" }),
    submission("alpha", 50, { sources: [] }),
    submission("missing", 50),
    { ...submission("alpha", 50), domain: "Data" },
  ]) {
    const result = apply([invalid]);
    assert.equal(result.invalid.length, 1, JSON.stringify(invalid));
    assert.equal(result.recorded.length, 0);
  }
  assert.equal(apply([submission("alpha", 50), submission("alpha", 60)]).invalid.length, 1);
});

test("learning accumulates benchmarks and replaces a resubmitted result", () => {
  const first = apply([submission("alpha", 80)]);
  const second = apply([submission("alpha", 90, { benchmark: "Second" })], first.evaluations);
  assert.equal(second.evaluations.length, 2);
  const third = apply([submission("alpha", 85)], second.evaluations);
  assert.equal(third.evaluations.length, 2);
  assert.deepEqual(third.evaluations.map((entry) => entry.score).sort(), [85, 90]);
  assert.equal(third.evaluations[0].recordedAt, now.toISOString());

  const [result] = summarizeDomainSuitability(third.evaluations, "Code", { now });
  assert.equal(result.confidence, "moderate");
  assert.equal(result.basis.benchmark, "Second");
});

test("domain evidence display preserves exact normalized score details", () => {
  const comparable = apply([submission("alpha", 60), submission("beta", 70)]);
  const displayed = summarizeDomainSuitability(comparable.evaluations, "Code", { now });
  assert.deepEqual(displayed.map(({ id, score, basis }) =>
    [id, score, basis.evidenceStatus]), [
    ["alpha", 60, "attested"],
    ["beta", 70, "attested"],
  ]);
});

test("stale, future, or undated evidence is labeled and unscored evidence says so", () => {
  for (const [publishedAt, freshness] of [["2025-01-01", "stale"], [undefined, "unknown"]]) {
    const { evaluations } = apply([submission("alpha", 60, { publishedAt })]);
    const [result] = summarizeDomainSuitability(evaluations, "Code", { now });
    assert.equal(result.basis.freshness, freshness);
    assert.equal(result.confidence, "low");
  }
  const [future] = summarizeDomainSuitability(
    apply([submission("alpha", 60)]).evaluations.map((entry) =>
      ({ ...entry, publishedAt: "2026-06-02" })),
    "Code",
    { now },
  );
  assert.equal(future.basis.freshness, "future");
  const { evaluations } = apply([
    submission("alpha", 1400, { scaleMin: undefined, scaleMax: undefined }),
  ]);
  const results = summarizeDomainSuitability(evaluations, "Code", { now });
  assert.equal(results[0].score, null);
  assert.equal(results[0].confidence, "none");
  const html = renderDomainSuitability(results, {
    domain: "Code",
    getModelName: () => "<Alpha>",
    escapeHtml: (value) => String(value).replaceAll("<", "&lt;"),
  });
  assert.match(html, /Not scored/);
  assert.match(html, /&lt;Alpha>/);
});

test("state reads are versioned and unknown schemas are not writable", () => {
  assert.deepEqual(readDomainSuitability(undefined), { writable: true, evaluations: [] });
  assert.deepEqual(readDomainSuitability({ schemaVersion: 2, evaluations: [] }),
    { writable: false, evaluations: [] });
  const { evaluations } = apply([submission("alpha", 60)]);
  const stored = domainSuitabilityState([...evaluations, { id: "broken" }]);
  assert.deepEqual(readDomainSuitability(stored).evaluations, evaluations);
});
