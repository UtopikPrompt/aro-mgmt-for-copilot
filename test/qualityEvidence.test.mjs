import test from "node:test";
import assert from "node:assert/strict";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  MAX_OBSERVATIONS,
  NEUTRAL_COMPLEXITY,
  complexityTotal,
  confirmModel,
  detectLowQualityUserSignal,
  normalizeComplexity,
  normalizeEvidenceStore,
  observationQuality,
  recordExecution,
  recordJudge,
  recordLatestLowQualitySignal,
  revokeConfirmation,
  serializeEvidenceStore,
  setRating,
  summarizeModelQuality,
} = require("../src/qualityEvidence.js");
const {
  handleQualityEvidenceMessage,
  renderQualityEvidenceSection,
} = require("../src/qualityEvidenceView.js");
const { orderRoutingCandidates } = require("../src/agentManager.js");

const DAY_MS = 86_400_000;
const now = new Date("2026-06-01T00:00:00Z");
const daysAgo = (days) => new Date(now.getTime() - days * DAY_MS);
const alpha = { vendor: "provider", id: "alpha", inputCost: 1, outputCost: 1 };
const beta = { vendor: "provider", id: "beta", inputCost: 5, outputCost: 5 };
const unpriced = { vendor: "provider", id: "aaa-unpriced" };
const live = [alpha, beta, unpriced];
const complexityOf = (value, confidence = 0.9) => ({
  scope: value,
  dependencies: value,
  uncertainty: value,
  consequences: value,
  verification: value,
  confidence,
});

let sequence = 0;
function bindingFor(index) {
  const hex = index.toString(16).padStart(64, "0");
  return { requestId: `request-${index}`, workerResultHash: hex, routeFingerprint: hex };
}

// Records, judges and (unless disabled) user-confirms one worker result.
function observe(store, {
  model = alpha, quality = 80, confidence = 0.9, age = 10,
  complexity = complexityOf(10), confirm = true,
} = {}) {
  const binding = bindingFor(sequence += 1);
  let next = recordExecution(store, {
    ...binding, domain: "Code", complexity, requested: model,
  }, daysAgo(age));
  next = recordJudge(next, binding, { quality, confidence });
  if (confirm) next = confirmModel(next, binding, model, live, now).store;
  return next;
}

function observeMany(count, options, store = normalizeEvidenceStore()) {
  return Array.from({ length: count })
    .reduce((current) => observe(current, options), store);
}

const summarize = (store, model = alpha, complexity = null) =>
  summarizeModelQuality(store, model, "Code", complexity, now);

test("complexity needs exactly five bounded integer factors and a confidence", () => {
  const valid = complexityOf(20);
  assert.deepEqual(normalizeComplexity(valid), valid);
  assert.deepEqual(NEUTRAL_COMPLEXITY, complexityOf(10, 1));
  assert.equal(complexityTotal(valid), 100);
  assert.equal(complexityTotal(complexityOf(0)), 0);
  for (const invalid of [
    null,
    { ...valid, scope: 21 },
    { ...valid, scope: -1 },
    { ...valid, scope: 1.5 },
    { ...valid, confidence: 1.1 },
    { ...valid, total: 100 },
    (({ verification, ...rest }) => rest)(valid),
  ]) {
    assert.equal(normalizeComplexity(invalid), null, JSON.stringify(invalid));
  }
});

test("quality support needs five confident results no older than 180 days", () => {
  assert.equal(summarize(observeMany(4)).support, null);
  assert.equal(summarize(observeMany(5)).quality, 80);
  assert.equal(summarize(observeMany(5, { confidence: 0.69 })).support, null);
  assert.equal(summarize(observeMany(5, { confidence: 0.7 })).support, "complexity");
  assert.equal(summarize(observeMany(5, { age: 180 })).support, "complexity");
  const stale = summarize(observeMany(5, { age: 181 }));
  assert.equal(stale.support, null);
  assert.equal(stale.staleSamples, 5);
  assert.equal(stale.exclusion, "none");
});

test("similar complexity is ranked first and otherwise falls back to the domain", () => {
  const store = observeMany(5, { quality: 90, complexity: complexityOf(2) },
    observeMany(5, { quality: 60, complexity: complexityOf(18) }));
  const near = summarize(store, alpha, complexityOf(6));
  assert.equal(near.support, "complexity");
  assert.equal(near.quality, 90);
  const far = summarize(store, alpha, complexityOf(10));
  assert.equal(far.support, "domain");
  assert.equal(far.quality, 75);
});

test("routing ranking passes task complexity to learned quality without changing the model score", () => {
  const nearStore = observeMany(5, {
    model: alpha,
    quality: 90,
    complexity: complexityOf(2),
  });
  const farStore = observeMany(5, {
    model: beta,
    quality: 60,
    complexity: complexityOf(18),
  }, nearStore);
  const near = complexityOf(6);
  const ranking = orderRoutingCandidates({
    models: live,
    domain: "Code",
    complexity: near,
    qualityEvidence: farStore,
    now,
  });
  assert.equal(ranking.candidates[0].id, "alpha");
  assert.equal(ranking.candidates[0].learnedQuality.support, "complexity");
  assert.equal(ranking.candidates[0].learnedQuality.quality, 90);
  assert.equal(complexityTotal(near), 30);
});

test("routing ranking uses an explicit neutral default when task complexity is absent", () => {
  const neutralStore = observeMany(5, {
    model: alpha,
    quality: 90,
    complexity: NEUTRAL_COMPLEXITY,
  });
  const ranking = orderRoutingCandidates({
    models: live,
    domain: "Code",
    complexity: null,
    qualityEvidence: neutralStore,
    now,
  });
  assert.equal(ranking.candidates[0].id, "alpha");
  assert.equal(ranking.candidates[0].learnedQuality.support, "complexity");
  assert.equal(ranking.candidates[0].learnedQuality.quality, 90);
});

test("trivial routing favors credits while high complexity reranks toward capacity evidence", () => {
  const trivial = {
    scope: 2,
    dependencies: 1,
    uncertainty: 1,
    consequences: 1,
    verification: 2,
    confidence: 0.9,
  };
  const high = {
    scope: 20,
    dependencies: 18,
    uncertainty: 20,
    consequences: 20,
    verification: 19,
    confidence: 0.95,
  };
  assert.equal(complexityTotal(trivial), 7);
  assert.equal(complexityTotal(high), 97);

  const alphaStore = observeMany(5, {
    model: alpha,
    quality: 55,
    complexity: high,
  });
  const store = observeMany(5, {
    model: beta,
    quality: 95,
    complexity: high,
  }, alphaStore);

  const trivialRanking = orderRoutingCandidates({
    models: live,
    domain: "Code",
    complexity: trivial,
    now,
  });
  assert.equal(trivialRanking.candidates[0].id, "alpha");
  assert.equal(trivialRanking.candidates[0].learnedQuality.support, null);

  const highRanking = orderRoutingCandidates({
    models: live,
    domain: "Code",
    complexity: high,
    qualityEvidence: store,
    now,
  });
  assert.equal(highRanking.candidates[0].id, "beta");
  assert.equal(highRanking.candidates[0].learnedQuality.support, "complexity");
  assert.equal(highRanking.candidates[0].qualityScore, null);
  assert.equal(complexityTotal(high), 97);
});

test("signals are weighted and a missing rating is neutral", () => {
  const observation = {
    judge: { quality: 80, confidence: 1 },
    specialist: { quality: 60, confidence: 1 },
    rating: null,
  };
  assert.equal(observationQuality(observation).quality, 72.5);
  assert.equal(observationQuality({ ...observation, rating: 5 }).quality, 78);
  assert.equal(observationQuality({ ...observation, rating: 1 }).quality, 58);
  assert.equal(observationQuality({ judge: null, specialist: null, rating: null }), null);
});

test("Aro Learning detects frustration categories without retaining text", () => {
  assert.equal(detectLowQualityUserSignal("This is FUCKING ridiculous"), "profanity");
  assert.equal(detectLowQualityUserSignal("Stop wasting time"), "aggressive");
  assert.equal(detectLowQualityUserSignal("FOR THE LAST TIME, DO IT NOW"), "all_caps");
  assert.equal(detectLowQualityUserSignal("please keep the same file"), null);

  const binding = bindingFor(8999);
  let store = recordExecution(normalizeEvidenceStore(),
    { ...binding, domain: "Code", requested: alpha }, now);
  store = recordLatestLowQualitySignal(store, "impatience").store;
  assert.equal(store.observations[0].rating, 1);
  assert.equal(store.observations[0].ratingSource, "impatience");
  assert.doesNotMatch(JSON.stringify(store), /please keep|FUCKING/i);
  assert.equal(recordLatestLowQualitySignal(store, "unknown").error,
    "invalid-low-quality-signal");
});

test("only a live, exactly bound user confirmation attributes evidence", () => {
  const binding = bindingFor(9000);
  let store = recordExecution(normalizeEvidenceStore(),
    { ...binding, domain: "Code", requested: alpha }, now);
  store = setRating(store, binding, 5).store;
  assert.equal(summarize(store).samples, 0, "rating alone is unverified");
  assert.equal(store.observations[0].runtimeResolved, null);
  assert.equal(confirmModel(store, binding, null, live).error, "model-required");
  assert.equal(confirmModel(store, binding, alpha, []).error, "model-not-in-live-inventory");
  for (const wrong of [
    { ...binding, requestId: "other" },
    { ...binding, workerResultHash: "f".repeat(64) },
    { ...binding, routeFingerprint: "f".repeat(64) },
  ]) {
    assert.equal(confirmModel(store, wrong, alpha, live).error, "result-not-found");
  }
  store = confirmModel(store, binding, alpha, live, now).store;
  assert.equal(store.observations[0].confirmed.attestation, "user-confirmed");
  assert.equal(summarize(store).samples, 1);
  const changed = confirmModel(store, binding, beta, live, now).store;
  assert.equal(summarize(changed).samples, 0);
  assert.equal(summarize(changed, beta).samples, 1);
  assert.equal(summarize(revokeConfirmation(changed, binding).store, beta).samples, 0);
  assert.equal(setRating(store, binding, 6).error, "invalid-rating");
});

test("low quality excludes reversibly and three good later results reinstate", () => {
  assert.equal(summarize(observeMany(4, { quality: 30, age: 50 })).exclusion, "none");
  assert.equal(
    summarize(observeMany(5, { quality: 30, confidence: 0.79, age: 50 })).exclusion, "none");
  const excluded = observeMany(5, { quality: 30, age: 50 });
  assert.equal(summarize(excluded).exclusion, "auto");
  assert.equal(summarize(observeMany(2, { quality: 80 }, excluded)).exclusion, "auto");
  assert.equal(summarize(observeMany(3, { quality: 70 }, excluded)).exclusion, "none");
});

test("ordering keeps every model and applies automatic low-quality exclusion", () => {
  const ids = (result) => result.candidates.map(({ id }) => id);
  const order = (options) => orderRoutingCandidates({
    models: live, domain: "Code", now, ...options,
  });
  assert.deepEqual(ids(order()), ["alpha", "beta", "aaa-unpriced"]);
  assert.equal(order().candidates[2].credits, null);

  const learned = observeMany(5, { model: beta, quality: 95 });
  assert.equal(ids(order({ qualityEvidence: learned }))[0], "beta");
  assert.equal(order({ qualityEvidence: learned }).candidates[0].rankReason, "learned-complexity");

  const low = observeMany(5, { quality: 20 });
  assert.deepEqual(order({ qualityEvidence: low }).excluded.map(({ id }) => id), ["alpha"]);
});

test("the store is bounded, holds no free text and leaves newer schemas read-only", () => {
  const binding = bindingFor(9100);
  const store = recordExecution(normalizeEvidenceStore(), {
    ...binding, domain: "Code", requested: alpha, prompt: "secret", response: "secret",
  }, now);
  assert.doesNotMatch(JSON.stringify(serializeEvidenceStore(store)), /secret/);
  const full = normalizeEvidenceStore({
    schemaVersion: 2,
    observations: Array.from({ length: MAX_OBSERVATIONS + 5 },
      () => store.observations[0]),
    overrides: [],
  });
  assert.equal(full.observations.length, MAX_OBSERVATIONS);
  assert.equal(full.schemaVersion, 2);
  assert.deepEqual(full.exclusions, []);

  const newer = normalizeEvidenceStore({ schemaVersion: 9 });
  assert.equal(newer.writable, false);
  assert.equal(recordExecution(newer, { ...binding, domain: "Code" }, now), null);
  assert.equal(confirmModel(newer, binding, alpha, live).error, "evidence-read-only");
});

test("UI messages confirm, toggle learning and reset only after confirmation", async () => {
  const binding = bindingFor(9200);
  let store = recordExecution(normalizeEvidenceStore(),
    { ...binding, domain: "Code", requested: alpha }, now);
  let resetAccepted = false;
  const send = (message) => handleQualityEvidenceMessage(message, {
    update: async (mutation) => {
      const result = mutation(store);
      if (result.store) store = result.store;
      return result;
    },
    readLiveModels: async () => live,
    confirmReset: async () => resetAccepted,
  });

  assert.match((await send({ type: "qualityConfirm", ...binding, model: null })).error,
    /Select the model/);
  await send({ type: "qualityConfirm", ...binding, model: beta });
  assert.equal(store.observations[0].confirmed.id, "beta");
  await send({ type: "qualityRevoke", ...binding });
  assert.equal(store.observations[0].confirmed, null);

  await send({ type: "qualityLearning", enabled: false });
  assert.equal(store.learningEnabled, false);
  assert.equal(recordExecution(store, { ...bindingFor(9201), domain: "Code" }, now), null);

  await send({ type: "qualityReset" });
  assert.equal(store.observations.length, 1);
  resetAccepted = true;
  await send({ type: "qualityReset" });
  assert.equal(store.observations.length, 0);
});

test("the evidence section escapes values, preselects no model and labels controls", () => {
  const binding = bindingFor(9300);
  const store = recordExecution(normalizeEvidenceStore(), {
    ...binding, domain: "Code", requested: { vendor: "<img>", id: "alpha" },
  }, now);
  const html = renderQualityEvidenceSection({
    store,
    liveModels: live,
    escapeHtml: (value) => String(value).replace(/[&<>"']/g,
      (character) => `&#${character.charCodeAt(0)};`),
  });
  assert.doesNotMatch(html, /<img>/);
  assert.match(html, /<option value="" selected disabled>Select observed model<\/option>/);
  assert.equal(html.match(/ selected/g).length, 2, "placeholder and No rating only");
  assert.match(html, /Confirm a model only if you observed it/);
  assert.match(html, /aria-label="Change model for Code result/);
  assert.match(html, /Unverified/);
  assert.match(html, /Runtime-resolved: unavailable/);
});
