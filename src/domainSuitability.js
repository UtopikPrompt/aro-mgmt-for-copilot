// Shadow-mode domain benchmark evidence. Nothing here is an input to routing:
// Routing Matrix assignments and automatic ranking never read this state.

const MODEL_DOMAIN_SUITABILITY_KEY = "aro-mgmt.modelDomainSuitability.v1";
const DOMAIN_SUITABILITY_SCHEMA_VERSION = 1;
const DOMAIN_EVIDENCE_STALE_AFTER_DAYS = 180;
const MAX_EVALUATIONS_PER_MODEL_DOMAIN = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

const modelDomainKey = (entry) => `${entry.vendor}/${entry.id}|${entry.domain}`;
const evaluationKey = (entry) => [
  modelDomainKey(entry), entry.benchmark, entry.version, entry.metric,
].join("\u0000");
const comparisonKey = (entry) => [
  entry.benchmark, entry.version, entry.metric, entry.scale, entry.direction,
  entry.scaleMin, entry.scaleMax,
].join("\u0000");

function isText(value, maxLength) {
  return typeof value === "string" && value.trim().length > 0
    && value.trim().length <= maxLength;
}

function isCalendarDate(value) {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

// Returns the validated evaluation fields, or null. A published range is
// optional, but a partial, empty, or violated range is invalid.
function parseEvaluation(value) {
  if (!value || typeof value !== "object"
    || !isText(value.benchmark, 200) || !isText(value.version, 100)
    || !isText(value.metric, 200) || !isText(value.scale, 100)
    || !["higher", "lower"].includes(value.direction)
    || !Number.isFinite(value.score)
    || !isText(value.evidence, 1000) || value.evidence.trim().length < 40) return null;
  const hasMin = value.scaleMin !== undefined;
  const hasMax = value.scaleMax !== undefined;
  if (hasMin !== hasMax) return null;
  if (hasMin && (!Number.isFinite(value.scaleMin) || !Number.isFinite(value.scaleMax)
    || value.scaleMin >= value.scaleMax
    || value.score < value.scaleMin || value.score > value.scaleMax)) return null;
  if (value.publishedAt !== undefined && !isCalendarDate(value.publishedAt)) return null;
  return {
    benchmark: value.benchmark.trim(),
    version: value.version.trim(),
    metric: value.metric.trim(),
    scale: value.scale.trim(),
    direction: value.direction,
    score: value.score,
    ...(hasMin ? { scaleMin: value.scaleMin, scaleMax: value.scaleMax } : {}),
    ...(value.publishedAt !== undefined ? { publishedAt: value.publishedAt } : {}),
    evidence: value.evidence.trim(),
  };
}

function normalizeDomainScore(evaluation) {
  const { score, scaleMin, scaleMax, direction } = evaluation ?? {};
  if (![score, scaleMin, scaleMax].every(Number.isFinite) || scaleMin >= scaleMax
    || score < scaleMin || score > scaleMax
    || !["higher", "lower"].includes(direction)) return null;
  const position = (score - scaleMin) / (scaleMax - scaleMin);
  return Math.round((direction === "higher" ? position : 1 - position) * 1000) / 10;
}

// Unknown or newer schemas read as empty and are never overwritten.
function readDomainSuitability(value) {
  if (value === undefined || value === null) return { writable: true, evaluations: [] };
  if (value.schemaVersion !== DOMAIN_SUITABILITY_SCHEMA_VERSION
    || !Array.isArray(value.evaluations)) return { writable: false, evaluations: [] };
  const byKey = new Map();
  for (const entry of value.evaluations) {
    const evaluation = parseEvaluation(entry);
    if (!evaluation || !isText(entry.id, 300) || !isText(entry.vendor, 300)
      || !isText(entry.domain, 100) || !Array.isArray(entry.sources)
      || typeof entry.recordedAt !== "string"
      || !Number.isFinite(Date.parse(entry.recordedAt))) continue;
    const sources = entry.sources.filter((source) =>
      typeof source?.title === "string" && typeof source.url === "string"
      && source.url.startsWith("https://")
      && ["official", "independent"].includes(source.type));
    if (sources.length < 2) continue;
    const record = {
      id: entry.id,
      vendor: entry.vendor,
      domain: entry.domain,
      ...evaluation,
      sources,
      recordedAt: entry.recordedAt,
    };
    byKey.set(evaluationKey(record), record);
  }
  return { writable: true, evaluations: [...byKey.values()] };
}

function domainSuitabilityState(evaluations) {
  return { schemaVersion: DOMAIN_SUITABILITY_SCHEMA_VERSION, evaluations };
}

// Validates a whole batch. Evidence accumulates per benchmark/version/metric;
// resubmitting the same one replaces it.
function applyDomainEvaluations({
  evaluations,
  submissions,
  models,
  domains,
  capabilities,
  validateSources,
  now = new Date(),
}) {
  const byKey = new Map(evaluations.map((entry) => [evaluationKey(entry), entry]));
  const seen = new Set();
  const recorded = [];
  const invalid = [];
  for (const submission of submissions) {
    const { id, vendor, domain } = submission ?? {};
    if (!models.some((model) => model?.id === id && model?.vendor === vendor)
      || !domains.includes(domain)) {
      invalid.push("Each domain evaluation must identify an exact detected model and canonical domain.");
      continue;
    }
    if (!capabilities.some((entry) =>
      entry.id === id && entry.vendor === vendor && entry.domain === domain)) {
      invalid.push("Domain evaluations require a declared model capability in the same domain.");
      continue;
    }
    const evaluation = parseEvaluation(submission.evaluation);
    if (!evaluation) {
      invalid.push("Each domain evaluation needs benchmark, version, metric, scale, direction, a finite score within any published scaleMin/scaleMax pair, and an evidence summary.");
      continue;
    }
    if (evaluation.publishedAt && Date.parse(evaluation.publishedAt) > now.getTime()) {
      invalid.push("A domain evaluation publication date cannot be in the future.");
      continue;
    }
    const validatedSources = validateSources(submission.evaluation.sources);
    if (!validatedSources.valid) {
      invalid.push("Each domain evaluation needs verified official and independent HTTPS sources from distinct public hosts.");
      continue;
    }
    const record = {
      id,
      vendor,
      domain,
      ...evaluation,
      sources: validatedSources.sources,
      recordedAt: now.toISOString(),
    };
    const key = evaluationKey(record);
    if (seen.has(key)) {
      invalid.push("A domain evaluation batch cannot repeat a model/domain/benchmark result.");
      continue;
    }
    seen.add(key);
    byKey.delete(key);
    byKey.set(key, record);
    recorded.push(record);
  }
  const counts = new Map();
  const retained = [...byKey.values()].reverse().filter((entry) => {
    const count = (counts.get(modelDomainKey(entry)) ?? 0) + 1;
    counts.set(modelDomainKey(entry), count);
    return count <= MAX_EVALUATIONS_PER_MODEL_DOMAIN;
  }).reverse();
  return { evaluations: retained, recorded, invalid };
}

function evidenceFreshness(evaluation, now) {
  if (!evaluation.publishedAt) return "unknown";
  return now.getTime() - Date.parse(evaluation.publishedAt)
    > DOMAIN_EVIDENCE_STALE_AFTER_DAYS * DAY_MS ? "stale" : "current";
}

// One result per model with evidence in the domain. Scores are never blended:
// the reference benchmark is the one covering the most models, and only models
// sharing it exactly are ranked.
function summarizeDomainSuitability(evaluations, domain, { models, now = new Date() } = {}) {
  const listed = models?.length
    ? new Set(models.map((model) => `${model.vendor}\u0000${model.id}`))
    : null;
  const inDomain = evaluations.filter((entry) => entry.domain === domain
    && (!listed || listed.has(`${entry.vendor}\u0000${entry.id}`)));
  const coverage = new Map();
  for (const entry of inDomain) {
    if (normalizeDomainScore(entry) === null) continue;
    const key = comparisonKey(entry);
    const current = coverage.get(key) ?? { key, count: 0, latest: "" };
    current.count += 1;
    if ((entry.publishedAt ?? "") > current.latest) current.latest = entry.publishedAt;
    coverage.set(key, current);
  }
  const reference = [...coverage.values()].sort((left, right) =>
    right.count - left.count
    || right.latest.localeCompare(left.latest)
    || left.key.localeCompare(right.key))[0];
  const results = [...Map.groupBy(inDomain, modelDomainKey).values()].map((entries) => {
    const detailed = entries.map((entry) => ({
      ...entry,
      normalizedScore: normalizeDomainScore(entry),
      freshness: evidenceFreshness(entry, now),
    }));
    const scored = detailed.filter((entry) => entry.normalizedScore !== null)
      .sort((left, right) =>
        (right.publishedAt ?? "").localeCompare(left.publishedAt ?? ""));
    const shared = reference && reference.count > 1
      ? scored.find((entry) => comparisonKey(entry) === reference.key)
      : undefined;
    const basis = shared
      ?? scored.find((entry) => comparisonKey(entry) === reference?.key)
      ?? scored[0]
      ?? null;
    const currentBenchmarks = new Set(scored
      .filter((entry) => entry.freshness === "current")
      .map((entry) => entry.benchmark));
    const confidence = !basis
      ? "none"
      : basis.freshness === "current" && currentBenchmarks.size > 1 ? "moderate" : "low";
    return {
      vendor: entries[0].vendor,
      id: entries[0].id,
      score: basis?.normalizedScore ?? null,
      basis,
      confidence,
      comparable: Boolean(shared),
      provisional: !shared || confidence !== "moderate",
      rank: null,
      evaluations: detailed,
    };
  }).sort((left, right) =>
    Number(right.comparable) - Number(left.comparable)
    || (left.comparable ? right.score - left.score : 0)
    || `${left.vendor}/${left.id}`.localeCompare(`${right.vendor}/${right.id}`));
  results.forEach((result, index) => {
    if (!result.comparable) return;
    result.rank = index > 0 && results[index - 1].score === result.score
      ? results[index - 1].rank
      : index + 1;
  });
  return results;
}

function renderResult(result, label, escapeHtml) {
  const evidence = result.evaluations.map((entry) => {
    const links = entry.sources.map((source) =>
      `<a href="${escapeHtml(source.url)}">${escapeHtml(source.title)}</a> (${escapeHtml(source.type)})`).join(", ");
    const range = entry.normalizedScore === null
      ? "no published range, not normalized"
      : `range ${entry.scaleMin}–${entry.scaleMax}, ${entry.direction} is better, normalized ${entry.normalizedScore}`;
    const published = entry.publishedAt
      ? `published ${entry.publishedAt} (${entry.freshness})`
      : "publication date unknown";
    return `<li>${escapeHtml(`${entry.benchmark} ${entry.version} · ${entry.metric}: ${entry.score} ${entry.scale} · ${range} · ${published} · recorded ${entry.recordedAt.slice(0, 10)}`)}<br>${links}<br>${escapeHtml(entry.evidence)}</li>`;
  }).join("");
  const score = result.score === null ? "Not scored" : `${result.score} / 100`;
  const comparison = result.comparable
    ? `Shadow rank ${result.rank} on ${result.basis.benchmark} ${result.basis.version}`
    : "Not ranked: no comparable peer";
  return `<li class="suitability-result"><details><summary><strong>${escapeHtml(label)}</strong> <span>${score}</span> <span>Confidence: ${result.confidence}</span> <span>${result.provisional ? "Provisional" : "Corroborated"}</span> <span>${escapeHtml(comparison)}</span></summary><ul>${evidence}</ul></details></li>`;
}

function renderDomainSuitability(results, { domain, getModelName, escapeHtml }) {
  const body = results.length
    ? `<ul class="suitability-list">${results.map((result) =>
      renderResult(result, `${getModelName(result)} · ${result.vendor}`, escapeHtml)).join("")}</ul>`
    : `<p class="muted small">Not scored: no domain benchmark evidence has been recorded.</p>`;
  return `<section class="domain-suitability" aria-label="${escapeHtml(`${domain} benchmark suitability`)}"><h3>Benchmark suitability (shadow)</h3><p class="muted small">Advisory only; it does not change candidate order or routing. Scores come from one benchmark's published range and are comparable only within a shadow rank. Cost is not included.</p>${body}</section>`;
}

function renderModelSuitability(evaluations, model, { escapeHtml, now = new Date() }) {
  const own = evaluations.filter((entry) =>
    entry.id === model.id && entry.vendor === model.vendor);
  const results = [...new Set(own.map((entry) => entry.domain))].sort().map((domain) => {
    const result = summarizeDomainSuitability(evaluations, domain, { now })
      .find((entry) => entry.id === model.id && entry.vendor === model.vendor);
    return renderResult(result, domain, escapeHtml);
  }).join("");
  return results
    ? `<div class="domain-suitability"><small>Benchmark suitability (shadow, advisory)</small><ul class="suitability-list">${results}</ul></div>`
    : "";
}

module.exports = {
  MODEL_DOMAIN_SUITABILITY_KEY,
  DOMAIN_SUITABILITY_SCHEMA_VERSION,
  DOMAIN_EVIDENCE_STALE_AFTER_DAYS,
  normalizeDomainScore,
  readDomainSuitability,
  domainSuitabilityState,
  applyDomainEvaluations,
  summarizeDomainSuitability,
  renderDomainSuitability,
  renderModelSuitability,
};
