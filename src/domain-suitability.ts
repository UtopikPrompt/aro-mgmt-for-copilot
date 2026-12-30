// External benchmark evidence: recorded and displayed for reference. Routing
// order and the domain quality score come from domainScore.js only.

const MODEL_DOMAIN_SUITABILITY_KEY = "aro-mgmt.modelDomainSuitability.v1";
const DOMAIN_SUITABILITY_SCHEMA_VERSION = 1;
const DOMAIN_EVIDENCE_STALE_AFTER_DAYS = 180;
const MAX_EVALUATIONS_PER_MODEL_DOMAIN = 20;
const DAY_MS = 24 * 60 * 60 * 1000;

export interface DomainSuitabilitySource {
  readonly title: string;
  readonly url: string;
  readonly type: "official" | "independent";
}

export interface DomainEvaluation {
  readonly id: string;
  readonly vendor: string;
  readonly domain: string;
  readonly benchmark: string;
  readonly version: string;
  readonly metric: string;
  readonly scale: string;
  readonly direction: "higher" | "lower";
  readonly score: number;
  readonly scaleMin?: number;
  readonly scaleMax?: number;
  readonly publishedAt?: string;
  readonly evidence: string;
  readonly sources: readonly DomainSuitabilitySource[];
  readonly recordedAt: string;
}

export interface DomainModelIdentity {
  readonly id: string;
  readonly vendor: string;
}

export interface DomainCapability extends DomainModelIdentity {
  readonly domain: string;
}

export interface DomainEvaluationSubmission {
  readonly id: string;
  readonly vendor: string;
  readonly domain: string;
  readonly evaluation: {
    readonly sources: unknown;
  } & Record<string, unknown>;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

const modelDomainKey = (entry: Pick<DomainEvaluation, "vendor" | "id" | "domain">): string =>
  `${entry.vendor}/${entry.id}|${entry.domain}`;
const evaluationKey = (entry: DomainEvaluation): string => [
  modelDomainKey(entry), entry.benchmark, entry.version, entry.metric,
].join("\u0000");

function isText(value: unknown, maxLength: number): value is string {
  return typeof value === "string" && value.trim().length > 0
    && value.trim().length <= maxLength;
}

function isCalendarDate(value: unknown): value is string {
  if (typeof value !== "string" || !/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const time = Date.parse(`${value}T00:00:00Z`);
  return Number.isFinite(time) && new Date(time).toISOString().startsWith(value);
}

// Returns the validated evaluation fields, or null. A published range is
// optional, but a partial, empty, or violated range is invalid.
function parseEvaluation(value: unknown): Omit<DomainEvaluation, "id" | "vendor" | "domain" | "sources" | "recordedAt"> | null {
  if (!isPlainObject(value)
    || !isText(value.benchmark, 200) || !isText(value.version, 100)
    || !isText(value.metric, 200) || !isText(value.scale, 100)
    || typeof value.direction !== "string"
    || !["higher", "lower"].includes(value.direction)
    || typeof value.score !== "number"
    || !Number.isFinite(value.score)
    || !isText(value.evidence, 1000) || value.evidence.trim().length < 40) return null;
  const hasMin = value.scaleMin !== undefined;
  const hasMax = value.scaleMax !== undefined;
  if (hasMin !== hasMax) return null;
  let scaleMin: number | undefined;
  let scaleMax: number | undefined;
  if (hasMin) {
    if (typeof value.scaleMin !== "number" || typeof value.scaleMax !== "number"
      || !Number.isFinite(value.scaleMin) || !Number.isFinite(value.scaleMax)
      || value.scaleMin >= value.scaleMax
      || value.score < value.scaleMin || value.score > value.scaleMax) return null;
    scaleMin = value.scaleMin;
    scaleMax = value.scaleMax;
  }
  if (value.publishedAt !== undefined && !isCalendarDate(value.publishedAt)) return null;
  const publishedAt = isCalendarDate(value.publishedAt) ? value.publishedAt : undefined;
  return {
    benchmark: value.benchmark.trim(),
    version: value.version.trim(),
    metric: value.metric.trim(),
    scale: value.scale.trim(),
    direction: value.direction === "higher" ? "higher" : "lower",
    score: value.score,
    ...(scaleMin !== undefined && scaleMax !== undefined ? { scaleMin, scaleMax } : {}),
    ...(publishedAt !== undefined ? { publishedAt } : {}),
    evidence: value.evidence.trim(),
  };
}

function normalizeDomainScore(evaluation: unknown): number | null {
  if (!isPlainObject(evaluation)) return null;
  const { score, scaleMin, scaleMax, direction } = evaluation;
  if (typeof score !== "number" || typeof scaleMin !== "number" || typeof scaleMax !== "number"
    || ![score, scaleMin, scaleMax].every(Number.isFinite) || scaleMin >= scaleMax
    || score < scaleMin || score > scaleMax
    || (direction !== "higher" && direction !== "lower")) return null;
  const position = (score - scaleMin) / (scaleMax - scaleMin);
  return Math.round((direction === "higher" ? position : 1 - position) * 1000) / 10;
}

// Unknown or newer schemas read as empty and are never overwritten.
function readDomainSuitability(value: unknown): { readonly writable: boolean; readonly evaluations: readonly DomainEvaluation[] } {
  if (value === undefined || value === null) return { writable: true, evaluations: [] };
  if (!isPlainObject(value)) return { writable: false, evaluations: [] };
  if (value.schemaVersion !== DOMAIN_SUITABILITY_SCHEMA_VERSION
    || !Array.isArray(value.evaluations)) return { writable: false, evaluations: [] };
  const byKey = new Map<string, DomainEvaluation>();
  for (const entry of value.evaluations) {
    if (!isPlainObject(entry)) continue;
    const evaluation = parseEvaluation(entry);
    if (!evaluation || !isText(entry.id, 300) || !isText(entry.vendor, 300)
      || !isText(entry.domain, 100) || !Array.isArray(entry.sources)
      || typeof entry.recordedAt !== "string"
      || !Number.isFinite(Date.parse(entry.recordedAt))) continue;
    const sources: DomainSuitabilitySource[] = [];
    for (const source of entry.sources) {
      if (!isPlainObject(source)
        || typeof source.title !== "string"
        || typeof source.url !== "string"
        || !source.url.startsWith("https://")
        || (source.type !== "official" && source.type !== "independent")) continue;
      sources.push({
        title: String(source.title),
        url: String(source.url),
        type: source.type === "official" ? "official" : "independent",
      });
    }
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

function domainSuitabilityState(evaluations: readonly DomainEvaluation[]): { readonly schemaVersion: number; readonly evaluations: readonly DomainEvaluation[] } {
  return { schemaVersion: DOMAIN_SUITABILITY_SCHEMA_VERSION, evaluations };
}

// Validates a whole batch. Evidence accumulates per benchmark/version/metric;
// resubmitting the same one replaces it.
interface ApplyDomainEvaluationsOptions {
  readonly evaluations: readonly DomainEvaluation[];
  readonly submissions: readonly DomainEvaluationSubmission[];
  readonly models: readonly DomainModelIdentity[];
  readonly domains: readonly string[];
  readonly capabilities: readonly DomainCapability[];
  readonly validateSources: (sources: unknown) =>
    | { readonly valid: true; readonly sources: readonly DomainSuitabilitySource[] }
    | { readonly valid: false; readonly sources?: readonly DomainSuitabilitySource[] };
  readonly now?: Date;
}

function applyDomainEvaluations({
  evaluations,
  submissions,
  models,
  domains,
  capabilities,
  validateSources,
  now = new Date(),
}: ApplyDomainEvaluationsOptions) {
  const byKey = new Map(evaluations.map((entry) => [evaluationKey(entry), entry]));
  const seen = new Set<string>();
  const recorded: DomainEvaluation[] = [];
  const invalid: string[] = [];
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
      invalid.push("Each domain evaluation needs attested official and independent HTTPS sources from distinct public hosts; the extension checks source shape and hosts, not source content.");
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
  const counts = new Map<string, number>();
  const retained = [...byKey.values()].reverse().filter((entry) => {
    const count = (counts.get(modelDomainKey(entry)) ?? 0) + 1;
    counts.set(modelDomainKey(entry), count);
    return count <= MAX_EVALUATIONS_PER_MODEL_DOMAIN;
  }).reverse();
  return { evaluations: retained, recorded, invalid };
}

function evidenceFreshness(evaluation: DomainEvaluation, now: Date): "unknown" | "future" | "stale" | "current" {
  if (!isCalendarDate(evaluation.publishedAt)) return "unknown";
  const today = Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate());
  const ageDays = (today - Date.parse(`${evaluation.publishedAt}T00:00:00Z`)) / DAY_MS;
  if (ageDays < 0) return "future";
  return ageDays > DOMAIN_EVIDENCE_STALE_AFTER_DAYS ? "stale" : "current";
}

function suitabilityConfidence(evaluations: readonly DomainEvaluation[], modelKey: string, now: Date): "moderate" | "low" {
  const currentBenchmarks = new Set(evaluations
    .filter((entry) => modelDomainKey(entry) === modelKey
      && normalizeDomainScore(entry) !== null
      && evidenceFreshness(entry, now) === "current")
    .map((entry) => entry.benchmark));
  return currentBenchmarks.size > 1 ? "moderate" : "low";
}

// Evidence display is model-specific and never changes routing order.
interface SummarizeDomainSuitabilityOptions {
  readonly models?: readonly DomainModelIdentity[];
  readonly now?: Date;
}

function summarizeDomainSuitability(
  evaluations: readonly DomainEvaluation[],
  domain: string,
  { models, now = new Date() }: SummarizeDomainSuitabilityOptions = {},
) {
  const listed = models?.length
    ? new Set(models.map((model) => `${model.vendor}\u0000${model.id}`))
    : null;
  const inDomain = evaluations.filter((entry) => entry.domain === domain
    && (!listed || listed.has(`${entry.vendor}\u0000${entry.id}`)));
  const grouped = new Map<string, DomainEvaluation[]>();
  for (const entry of inDomain) {
    const key = modelDomainKey(entry);
    const entries = grouped.get(key) ?? [];
    entries.push(entry);
    grouped.set(key, entries);
  }
  const results: DomainSuitabilitySummary[] = [...grouped.values()].flatMap((entries): DomainSuitabilitySummary[] => {
    const detailed = entries.map((entry) => ({
      ...entry,
      normalizedScore: normalizeDomainScore(entry),
      freshness: evidenceFreshness(entry, now),
      evidenceStatus: "attested" as const,
    }));
    const scored = detailed.filter((entry) => entry.normalizedScore !== null)
      .sort((left, right) =>
        (right.publishedAt ?? "").localeCompare(left.publishedAt ?? ""));
    const basis = scored[0] ?? null;
    const confidence = !basis
      ? "none"
      : entries[0]
        ? suitabilityConfidence(entries, modelDomainKey(entries[0]), now)
        : "none";
    const first = entries[0];
    if (!first) {
      return [];
    }
    const summary: DomainSuitabilitySummary = {
      vendor: first.vendor,
      id: first.id,
      score: basis?.normalizedScore ?? null,
      basis,
      confidence: confidence === "none" || confidence === "moderate" || confidence === "low"
        ? confidence
        : "none",
      evaluations: detailed,
    };
    return [summary];
  }).sort((left, right) => `${left.vendor}/${left.id}`.localeCompare(`${right.vendor}/${right.id}`));
  return results;
}

export interface DomainSuitabilitySummary {
  readonly vendor: string;
  readonly id: string;
  readonly score: number | null;
  readonly basis: (DomainEvaluation & { readonly normalizedScore: number | null; readonly freshness: "unknown" | "future" | "stale" | "current"; readonly evidenceStatus: "attested" }) | null;
  readonly confidence: "moderate" | "low" | "none";
  readonly evaluations: readonly (DomainEvaluation & { readonly normalizedScore: number | null; readonly freshness: "unknown" | "future" | "stale" | "current"; readonly evidenceStatus: "attested" })[];
}

function renderResult(result: DomainSuitabilitySummary | null | undefined, label: string, escapeHtml: (value: string) => string): string {
  if (!result) return "";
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
  const basis = result.basis
    ? `${result.basis.benchmark} ${result.basis.version} · ${result.basis.freshness} · sources attested`
    : "No normalized score";
  return `<li class="suitability-result"><details><summary><strong>${escapeHtml(label)}</strong> <span>${score}</span> <span>Confidence: ${result.confidence}</span> <span>${escapeHtml(basis)}</span></summary><ul>${evidence}</ul></details></li>`;
}

function renderDomainSuitability(
  results: readonly DomainSuitabilitySummary[],
  { domain, getModelName, escapeHtml }: {
    readonly domain: string;
    readonly getModelName: (result: DomainSuitabilitySummary) => string;
    readonly escapeHtml: (value: string) => string;
  },
): string {
  const body = results.length
    ? `<ul class="suitability-list">${results.map((result) =>
      renderResult(result, `${getModelName(result)} · ${result.vendor}`, escapeHtml)).join("")}</ul>`
    : `<p class="muted small">Not scored: no domain benchmark evidence has been recorded.</p>`;
  return `<section class="domain-suitability" aria-label="${escapeHtml(`${domain} benchmark suitability`)}"><h3>Domain benchmark evidence</h3><p class="muted small">External benchmark results are shown for reference only, normalized only from a published range. They do not change routing order or the domain quality score. Sources are attested, not independently verified.</p>${body}</section>`;
}

function renderModelSuitability(
  evaluations: readonly DomainEvaluation[],
  model: DomainModelIdentity,
  { escapeHtml, now = new Date() }: {
    readonly escapeHtml: (value: string) => string;
    readonly now?: Date;
  },
): string {
  const own = evaluations.filter((entry) =>
    entry.id === model.id && entry.vendor === model.vendor);
  const results = [...new Set(own.map((entry) => entry.domain))].sort().map((domain) => {
    const result = summarizeDomainSuitability(evaluations, domain, { now })
      .find((entry) => entry.id === model.id && entry.vendor === model.vendor);
    return renderResult(result, domain, escapeHtml);
  }).join("");
  return results
    ? `<div class="domain-suitability"><small>Domain benchmark evidence · source status: attested</small><ul class="suitability-list">${results}</ul></div>`
    : "";
}

export { MODEL_DOMAIN_SUITABILITY_KEY,
  DOMAIN_SUITABILITY_SCHEMA_VERSION,
  DOMAIN_EVIDENCE_STALE_AFTER_DAYS,
  normalizeDomainScore,
  readDomainSuitability,
  domainSuitabilityState,
  applyDomainEvaluations,
  summarizeDomainSuitability,
  renderDomainSuitability,
  renderModelSuitability, };