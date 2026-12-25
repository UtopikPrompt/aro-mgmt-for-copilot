import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  MODEL_DOMAIN_SUITABILITY_KEY,
  normalizeDomainScore,
  readDomainSuitability,
  domainSuitabilityState,
  applyDomainEvaluations,
  summarizeDomainSuitability,
  renderDomainSuitability,
} = require("../src/domainSuitability.js");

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
  assert.equal(result.comparable, false);
  assert.equal(result.provisional, true);
});

test("only models sharing one exact benchmark are ranked", () => {
  const comparable = apply([submission("alpha", 60), submission("beta", 70)]);
  const ranked = summarizeDomainSuitability(comparable.evaluations, "Code", { now });
  assert.deepEqual(ranked.map(({ id, rank, score }) => [id, rank, score]),
    [["beta", 1, 70], ["alpha", 2, 60]]);
  assert.equal(ranked[0].confidence, "low");

  for (const overrides of [
    { version: "2" }, { scaleMax: 200 }, { direction: "lower" }, { scaleMin: undefined, scaleMax: undefined },
  ]) {
    const mixed = apply([submission("alpha", 60), submission("beta", 70, overrides)]);
    assert.ok(summarizeDomainSuitability(mixed.evaluations, "Code", { now })
      .every((entry) => entry.rank === null && entry.provisional));
  }
});

test("stale or undated evidence stays low confidence and unscored evidence says so", () => {
  for (const [publishedAt, freshness] of [["2025-01-01", "stale"], [undefined, "unknown"]]) {
    const { evaluations } = apply([submission("alpha", 60, { publishedAt })]);
    const [result] = summarizeDomainSuitability(evaluations, "Code", { now });
    assert.equal(result.basis.freshness, freshness);
    assert.equal(result.confidence, "low");
  }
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

// Any vscode member the extension touches but the test does not care about.
function inert() {
  const target = function () {};
  return new Proxy(target, {
    get: (_, key) => {
      if (key === "then") return undefined;
      if (key === Symbol.toPrimitive) return () => "";
      if (key === Symbol.iterator) return Array.prototype[Symbol.iterator].bind([]);
      target[key] ??= inert();
      return target[key];
    },
    apply: () => inert(),
    construct: () => inert(),
  });
}

test("the apply tool records domain evidence without touching manual routing", async () => {
  const tools = new Map();
  const vscode = inert();
  vscode.lm = {
    selectChatModels: async () => models,
    registerTool: (name, tool) => {
      tools.set(name, tool);
      return { dispose() {} };
    },
    onDidChangeChatModels: () => ({ dispose() {} }),
  };
  const commands = new Map();
  vscode.commands.registerCommand = (name, handler) => {
    commands.set(name, handler);
    return { dispose() {} };
  };
  const panels = [];
  vscode.window.createWebviewPanel = () => {
    const panel = inert();
    panel.webview.html = "";
    panel.webview.onDidReceiveMessage = () => ({ dispose() {} });
    panel.onDidDispose = () => ({ dispose() {} });
    panels.push(panel);
    return panel;
  };
  vscode.workspace.getConfiguration = () => ({
    get: (_, fallback) => fallback,
    inspect: (key) => ({ key }),
    update: async () => {},
  });
  vscode.LanguageModelTextPart = class { constructor(value) { this.value = value; } };
  vscode.LanguageModelToolResult = class { constructor(content) { this.content = content; } };

  const manualPolicy = { domains: { Code: { standard: [{ vendor: "provider", id: "alpha" }] } } };
  const state = new Map([
    ["aro-mgmt.modelCapabilities.v1", capabilities],
    ["aro-mgmt.modelPolicy.v1", structuredClone(manualPolicy)],
  ]);
  const writes = [];
  const memento = {
    get: (key, fallback) => state.get(key) ?? fallback,
    update: async (key, value) => {
      writes.push(key);
      state.set(key, value);
    },
    keys: () => [...state.keys()],
    setKeysForSync() {},
  };

  const originalLoad = Module._load;
  Module._load = function (request, ...rest) {
    return request === "vscode" ? vscode : originalLoad.call(this, request, ...rest);
  };
  try {
    const { activate } = require("../src/extension.js");
    await activate({
      subscriptions: [],
      globalState: memento,
      workspaceState: { get: (_, fallback) => fallback, update: async () => {} },
      extensionPath: "/nonexistent",
      extensionUri: { fsPath: "/nonexistent" },
    });
    writes.length = 0;
    const tool = tools.get("aroApplyModelCapabilityResearch");
    await assert.rejects(tool.invoke({
      input: { proposals: [], domainEvaluations: [submission("alpha", 101)] },
    }), /No capability, benchmark, or coverage data were changed/);
    assert.deepEqual(writes, []);
    await tool.invoke({
      input: { proposals: [], domainEvaluations: [submission("alpha", 60), submission("beta", 70)] },
    });
    assert.deepEqual(writes, [MODEL_DOMAIN_SUITABILITY_KEY]);
    await commands.get("aro-mgmt.openModelSettings")();
    await new Promise((resolve) => setTimeout(resolve, 50));
    const html = panels.at(-1).webview.html;
    assert.match(html, /Benchmark suitability \(shadow\)/);
    assert.match(html, /70 \/ 100[\s\S]*?Shadow rank 1/);
    await commands.get("aro-mgmt.openModelCapabilities")();
    await new Promise((resolve) => setTimeout(resolve, 50));
    assert.match(panels.at(-1).webview.html, /Benchmark suitability \(shadow, advisory\)/);
  } finally {
    Module._load = originalLoad;
  }

  assert.equal(state.get(MODEL_DOMAIN_SUITABILITY_KEY).evaluations.length, 2);
  assert.deepEqual(state.get("aro-mgmt.modelPolicy.v1"), manualPolicy);
});

test("routing code does not read domain suitability", () => {
  const source = readFileSync(new URL("../src/agentManager.js", import.meta.url), "utf8");
  assert.doesNotMatch(source, /domainSuitability|DomainSuitability/);
});
