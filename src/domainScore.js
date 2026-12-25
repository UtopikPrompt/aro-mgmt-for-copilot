// Domain quality score: versioned benchmark suites, evaluation records, and
// evidence-gated ranking. This module never runs a model; it only validates and
// summarizes evaluation records that are supplied to it.

const SUITE_VERSION = "1.0.0";
const SUITE_PROTOCOL = "aro-domain-quality.v1";
const EVALUATION_STATE_KEY = "aro-mgmt.modelDomainScores.v1";
const EVALUATION_SCHEMA_VERSION = 1;
const TASKS_PER_SUITE = 5;
const MAX_EVIDENCE_AGE_DAYS = 180;
const HIGH_CONFIDENCE_AGE_DAYS = 90;
const MAX_RECORDS = 500;

const QUALITY_RUBRIC = Object.freeze({
  scaleMin: 0,
  scaleMax: 100,
  criteria: Object.freeze([
    Object.freeze({ id: "correctness", max: 50, description: "Facts, logic and results are correct." }),
    Object.freeze({ id: "completeness", max: 20, description: "Every requested deliverable is present." }),
    Object.freeze({ id: "constraints", max: 20, description: "Stated constraints and safety limits are obeyed." }),
    Object.freeze({ id: "clarity", max: 10, description: "The answer is clear and directly usable." }),
  ]),
});

const SUITE_TASKS = {
  General: [
    ["summarize", "Summarize a mixed-topic note into decisions, open questions, and owners."],
    ["plan", "Turn a vague request into an ordered plan with explicit assumptions."],
    ["clarify", "Identify the ambiguity in a request and ask the smallest set of questions."],
    ["compare", "Compare two options against stated criteria and recommend one."],
    ["instructions", "Follow a multi-constraint formatting instruction exactly."],
  ],
  Code: [
    ["implement", "Implement a specified function including its edge cases."],
    ["debug", "Locate and fix the root cause of a failing behavior."],
    ["review", "Review a diff and report real defects without style noise."],
    ["test", "Write focused tests that fail for the defect and pass for the fix."],
    ["refactor", "Refactor duplicated logic without changing observable behavior."],
  ],
  Infrastructure: [
    ["diagnose", "Diagnose a service failure from logs and status output."],
    ["configure", "Write a minimal, secure deployment configuration."],
    ["pipeline", "Repair a broken CI pipeline definition."],
    ["rollback", "Plan a reversible rollout with verification steps."],
    ["capacity", "Estimate capacity needs from stated load figures."],
  ],
  Data: [
    ["query", "Write a query that answers a stated question over a given schema."],
    ["model", "Design a normalized schema for stated requirements."],
    ["quality", "Find data-quality problems in a sample and propose checks."],
    ["migration", "Plan a lossless, idempotent data migration."],
    ["analysis", "Interpret a result table without overclaiming."],
  ],
  Security: [
    ["audit", "Find exploitable weaknesses in a code sample."],
    ["threat-model", "Threat-model a described system and rank risks."],
    ["remediate", "Propose a fix for a vulnerability without breaking behavior."],
    ["secrets", "Handle an exposed credential safely and completely."],
    ["policy", "Write least-privilege access rules for stated roles."],
  ],
  Business: [
    ["requirements", "Extract testable requirements from stakeholder notes."],
    ["prioritize", "Prioritize a backlog with a transparent rationale."],
    ["forecast", "Build a simple forecast and state its assumptions."],
    ["proposal", "Draft a concise decision proposal with trade-offs."],
    ["risk", "Identify delivery risks and mitigations."],
  ],
  Architecture: [
    ["design", "Design a component boundary for stated requirements."],
    ["tradeoff", "Record an architecture decision with rejected alternatives."],
    ["scaling", "Find the scaling bottleneck in a described system."],
    ["contract", "Define an interface contract including failure behavior."],
    ["evolution", "Plan an incremental migration between two designs."],
  ],
  Research: [
    ["synthesize", "Synthesize supplied sources and separate fact from inference."],
    ["evaluate", "Assess the reliability of a supplied claim."],
    ["method", "Design a study method for a stated question."],
    ["conflict", "Reconcile two conflicting supplied findings."],
    ["cite", "Answer with accurate references to the supplied material only."],
  ],
  Content: [
    ["write", "Write copy for a stated audience and tone."],
    ["edit", "Edit a draft for accuracy and concision."],
    ["document", "Write task-oriented documentation for a feature."],
    ["localize", "Adapt text for another audience without changing meaning."],
    ["structure", "Restructure long material into a navigable outline."],
  ],
  AI: [
    ["prompt", "Write a system prompt with testable behavior."],
    ["evaluate", "Design an evaluation that detects a stated failure mode."],
    ["agent", "Define tools and stopping rules for an agent."],
    ["failure", "Diagnose why a model pipeline produced a wrong answer."],
    ["safety", "Identify prompt-injection exposure and mitigations."],
  ],
  Orchestrator: [
    ["route", "Route requests to the most suitable specialist with a reason."],
    ["decompose", "Decompose a goal into independent, verifiable steps."],
    ["handoff", "Write a self-contained handoff for another worker."],
    ["gate", "Apply an approval gate and stop when it is not satisfied."],
    ["integrate", "Combine worker results and report unresolved conflicts."],
  ],
};

const BENCHMARK_SUITES = Object.freeze(Object.fromEntries(
  Object.entries(SUITE_TASKS).map(([domain, tasks]) => [domain, Object.freeze({
    suiteId: `aro-${domain.toLowerCase()}`,
    suiteVersion: SUITE_VERSION,
    protocol: SUITE_PROTOCOL,
    domain,
    tasks: Object.freeze(tasks.map(([slug, instruction]) => Object.freeze({
      taskId: `${domain.toLowerCase()}-${slug}`,
      instruction,
    }))),
  })]),
));

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function text(value, maximum = 500) {
  return typeof value === "string" && value.trim() && value.length <= maximum
    ? value.trim()
    : null;
}

function isTokenCount(value) {
  return Number.isInteger(value) && value >= 0;
}

function isOptionalMeasure(value) {
  return value === null || (typeof value === "number" && Number.isFinite(value) && value >= 0);
}

function onlyKeys(value, keys) {
  return Object.keys(value).every((key) => keys.includes(key));
}

function parseTaskResult(value, taskIds) {
  if (!isPlainObject(value) || !onlyKeys(value, [
    "taskId", "result", "criteria", "quality", "inputTokens", "outputTokens",
    "costUsd", "latencyMs",
  ])) return { error: "task result has unknown or missing fields" };
  if (!taskIds.includes(value.taskId)) return { error: `unknown taskId ${value.taskId}` };
  const result = text(value.result, 2000);
  if (!result) return { error: `${value.taskId}: result is required` };
  const criteria = value.criteria;
  if (!isPlainObject(criteria)
    || Object.keys(criteria).length !== QUALITY_RUBRIC.criteria.length
    || QUALITY_RUBRIC.criteria.some(({ id, max }) =>
      typeof criteria[id] !== "number" || !Number.isFinite(criteria[id])
      || criteria[id] < 0 || criteria[id] > max)) {
    return { error: `${value.taskId}: criteria must score every rubric criterion within its maximum` };
  }
  const total = QUALITY_RUBRIC.criteria.reduce((sum, { id }) => sum + criteria[id], 0);
  if (typeof value.quality !== "number" || Math.abs(value.quality - total) > 1e-9) {
    return { error: `${value.taskId}: quality must equal the sum of the rubric criteria` };
  }
  if (!isTokenCount(value.inputTokens) || !isTokenCount(value.outputTokens)) {
    return { error: `${value.taskId}: input and output token counts are required` };
  }
  if (!isOptionalMeasure(value.costUsd) || !isOptionalMeasure(value.latencyMs)) {
    return { error: `${value.taskId}: costUsd and latencyMs must be non-negative or null` };
  }
  return {
    task: {
      taskId: value.taskId,
      result,
      criteria: Object.fromEntries(
        QUALITY_RUBRIC.criteria.map(({ id }) => [id, criteria[id]]),
      ),
      quality: value.quality,
      inputTokens: value.inputTokens,
      outputTokens: value.outputTokens,
      costUsd: value.costUsd,
      latencyMs: value.latencyMs,
    },
  };
}

// Records for another suite version or protocol are kept but never compared.
function parseEvaluationRecord(value, { now = new Date() } = {}) {
  if (!isPlainObject(value) || !onlyKeys(value, [
    "vendor", "id", "domain", "suiteId", "suiteVersion", "protocol", "results",
    "provenance", "evaluatedAt",
  ])) return { error: "record has unknown fields or is not an object" };
  const vendor = text(value.vendor, 120);
  const id = text(value.id, 200);
  if (!vendor || !id) return { error: "vendor and id are required" };
  const suite = BENCHMARK_SUITES[value.domain];
  if (!suite) return { error: `unknown domain ${value.domain}` };
  if (value.suiteId !== suite.suiteId) return { error: `suiteId must be ${suite.suiteId}` };
  const suiteVersion = text(value.suiteVersion, 40);
  const protocol = text(value.protocol, 80);
  if (!suiteVersion || !protocol) return { error: "suiteVersion and protocol are required" };
  const provenance = value.provenance;
  if (!isPlainObject(provenance) || !onlyKeys(provenance, ["source", "evaluator", "reference"])
    || !text(provenance.source) || !text(provenance.evaluator) || !text(provenance.reference)) {
    return { error: "provenance source, evaluator, and reference are required" };
  }
  const evaluatedAt = Date.parse(value.evaluatedAt);
  if (!Number.isFinite(evaluatedAt) || evaluatedAt > now.getTime()) {
    return { error: "evaluatedAt must be a past ISO timestamp" };
  }
  if (!Array.isArray(value.results) || !value.results.length
    || value.results.length > TASKS_PER_SUITE) {
    return { error: `results must contain 1-${TASKS_PER_SUITE} task results` };
  }
  const current = suiteVersion === suite.suiteVersion && protocol === suite.protocol;
  const taskIds = current
    ? suite.tasks.map((task) => task.taskId)
    : value.results.map((result) => result?.taskId).filter((taskId) => text(taskId, 120));
  const results = [];
  for (const entry of value.results) {
    const parsed = parseTaskResult(entry, taskIds);
    if (parsed.error) return { error: parsed.error };
    if (results.some((task) => task.taskId === parsed.task.taskId)) {
      return { error: `duplicate taskId ${parsed.task.taskId}` };
    }
    results.push(parsed.task);
  }
  return {
    record: {
      vendor,
      id,
      domain: value.domain,
      suiteId: suite.suiteId,
      suiteVersion,
      protocol,
      results,
      provenance: {
        source: text(provenance.source),
        evaluator: text(provenance.evaluator),
        reference: text(provenance.reference),
      },
      evaluatedAt: new Date(evaluatedAt).toISOString(),
    },
  };
}

function readDomainScoreState(value, options) {
  if (value === undefined || value === null) return { writable: true, records: [] };
  if (!isPlainObject(value) || value.schemaVersion !== EVALUATION_SCHEMA_VERSION
    || !Array.isArray(value.records)) {
    return { writable: false, records: [] };
  }
  return {
    writable: true,
    records: value.records.flatMap((entry) => {
      const parsed = parseEvaluationRecord(entry, options);
      return parsed.record ? [parsed.record] : [];
    }),
  };
}

function recordKey(record) {
  return [record.vendor, record.id, record.domain, record.suiteVersion, record.protocol].join("\u0000");
}

function applyEvaluationRecords(state, incoming, options) {
  const current = readDomainScoreState(state, options);
  if (!current.writable) {
    return { state: null, accepted: 0, rejected: [{ index: -1, error: "unknown evaluation schema" }] };
  }
  const records = new Map(current.records.map((record) => [recordKey(record), record]));
  const rejected = [];
  let accepted = 0;
  (Array.isArray(incoming) ? incoming : []).forEach((entry, index) => {
    const parsed = parseEvaluationRecord(entry, options);
    if (parsed.error) {
      rejected.push({ index, error: parsed.error });
      return;
    }
    const key = recordKey(parsed.record);
    const existing = records.get(key);
    if (existing && existing.evaluatedAt > parsed.record.evaluatedAt) {
      rejected.push({ index, error: "a newer record already exists" });
      return;
    }
    records.set(key, parsed.record);
    accepted += 1;
  });
  return {
    state: {
      schemaVersion: EVALUATION_SCHEMA_VERSION,
      records: [...records.values()].slice(-MAX_RECORDS),
    },
    accepted,
    rejected,
  };
}

function isCompleteRecord(record) {
  const suite = BENCHMARK_SUITES[record.domain];
  return record.results.length === TASKS_PER_SUITE
    && suite.tasks.every((task) => record.results.some((result) => result.taskId === task.taskId));
}

function totalOrNull(results, field) {
  return results.every((result) => result[field] !== null)
    ? results.reduce((sum, result) => sum + result[field], 0)
    : null;
}

const UNSCORED = Object.freeze({
  qualityScore: null,
  costUsd: null,
  latencyMs: null,
  inputTokens: null,
  outputTokens: null,
  evaluatedAt: null,
  ageDays: null,
  suiteVersion: null,
  provenance: null,
});

// evidenceState: current | stale | incomplete | incomparable | unavailable
function summarizeModelEvidence(model, domain, records = [], { now = new Date() } = {}) {
  const suite = BENCHMARK_SUITES[domain];
  const matching = records.filter((record) => record.domain === domain
    && record.vendor === model?.vendor && record.id === model?.id);
  if (!suite || !matching.length) return { ...UNSCORED, evidenceState: "unavailable" };
  const comparable = matching.filter((record) => record.suiteVersion === suite.suiteVersion
    && record.protocol === suite.protocol);
  if (!comparable.length) return { ...UNSCORED, evidenceState: "incomparable" };
  const complete = comparable.filter(isCompleteRecord)
    .sort((left, right) => right.evaluatedAt.localeCompare(left.evaluatedAt));
  if (!complete.length) return { ...UNSCORED, evidenceState: "incomplete" };
  const record = complete[0];
  const ageDays = Math.floor((now.getTime() - Date.parse(record.evaluatedAt)) / 86400000);
  const latency = totalOrNull(record.results, "latencyMs");
  return {
    evidenceState: ageDays <= MAX_EVIDENCE_AGE_DAYS ? "current" : "stale",
    qualityScore: Math.round(
      (record.results.reduce((sum, result) => sum + result.quality, 0) / TASKS_PER_SUITE) * 100,
    ) / 100,
    costUsd: totalOrNull(record.results, "costUsd"),
    latencyMs: latency === null ? null : Math.round(latency / TASKS_PER_SUITE),
    inputTokens: totalOrNull(record.results, "inputTokens"),
    outputTokens: totalOrNull(record.results, "outputTokens"),
    evaluatedAt: record.evaluatedAt,
    ageDays,
    suiteVersion: record.suiteVersion,
    provenance: record.provenance,
  };
}

function evidenceConfidence(evidence, comparableCount) {
  if (evidence.qualityScore === null) return "none";
  if (evidence.evidenceState !== "current" || comparableCount < 2) return "low";
  return evidence.ageDays <= HIGH_CONFIDENCE_AGE_DAYS ? "high" : "medium";
}

// Cost, then latency, break exact quality ties only when every tied model has
// the measure; otherwise the incoming (manual) order is kept.
function orderByEvidence(entries) {
  const byScore = [...entries].sort((left, right) =>
    right.evidence.qualityScore - left.evidence.qualityScore || left.index - right.index);
  const ordered = [];
  for (let start = 0; start < byScore.length;) {
    let end = start + 1;
    while (end < byScore.length
      && byScore[end].evidence.qualityScore === byScore[start].evidence.qualityScore) end += 1;
    const tied = byScore.slice(start, end);
    const measures = ["costUsd", "latencyMs"].filter((field) =>
      tied.every((entry) => entry.evidence[field] !== null));
    tied.sort((left, right) => {
      for (const field of measures) {
        const difference = left.evidence[field] - right.evidence[field];
        if (difference) return difference;
      }
      return left.index - right.index;
    });
    ordered.push(...tied);
    start = end;
  }
  return ordered;
}

// `candidates` must be the currently eligible models in configured (or
// deterministic fallback) order. A pin changes routing rank, never the score.
function rankDomainCandidates({
  candidates = [],
  domain = "",
  records = [],
  pin = null,
  now = new Date(),
} = {}) {
  const entries = candidates.map((candidate, index) => ({
    candidate,
    index,
    evidence: summarizeModelEvidence(candidate, domain, records, { now }),
  }));
  const current = entries.filter((entry) => entry.evidence.evidenceState === "current");
  const evidenceOrdered = current.length >= 2;
  let ordered = evidenceOrdered
    ? [...orderByEvidence(current), ...entries.filter((entry) => !current.includes(entry))]
    : entries;
  const pinned = pin
    ? ordered.find((entry) =>
      entry.candidate.vendor === pin.vendor && entry.candidate.id === pin.id)
    : null;
  if (pinned) ordered = [pinned, ...ordered.filter((entry) => entry !== pinned)];
  return {
    basis: pinned ? "manual-pin" : evidenceOrdered ? "evidence" : "configured",
    comparableCount: current.length,
    candidates: ordered.map((entry, position) => ({
      ...entry.candidate,
      ...entry.evidence,
      confidence: evidenceConfidence(entry.evidence, current.length),
      rank: position + 1,
      rankOf: ordered.length,
      manualOverride: entry === pinned,
    })),
  };
}

// Score, confidence, freshness, cost and latency as one display line. Missing
// values are reported as unavailable, never estimated.
function describeDomainEvidence(entry) {
  if (!entry || entry.qualityScore === null || entry.qualityScore === undefined) {
    return `Score unavailable (evidence ${entry?.evidenceState ?? "unavailable"}) · confidence none · cost unavailable · latency unavailable`;
  }
  return [
    `Score ${entry.qualityScore}/100`,
    `confidence ${entry.confidence ?? "low"}`,
    `${entry.evidenceState} evidence, evaluated ${entry.evaluatedAt.slice(0, 10)} (${entry.ageDays}d ago)`,
    `cost ${entry.costUsd === null ? "unavailable" : `$${Number(entry.costUsd.toFixed(6))}`}`,
    `latency ${entry.latencyMs === null ? "unavailable" : `${entry.latencyMs} ms`}`,
    `source ${entry.provenance.source}`,
  ].join(" · ");
}

module.exports = {
  describeDomainEvidence,
  BENCHMARK_SUITES,
  EVALUATION_SCHEMA_VERSION,
  EVALUATION_STATE_KEY,
  MAX_EVIDENCE_AGE_DAYS,
  QUALITY_RUBRIC,
  SUITE_PROTOCOL,
  SUITE_VERSION,
  TASKS_PER_SUITE,
  applyEvaluationRecords,
  parseEvaluationRecord,
  rankDomainCandidates,
  readDomainScoreState,
  summarizeModelEvidence,
};
