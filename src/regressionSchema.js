const crypto = require("node:crypto");
const {
  COMPLEXITY_FACTORS,
  complexityTotal,
  normalizeComplexity,
} = require("./qualityEvidence.js");

const REGRESSION_SCHEMA_VERSION = 3;
const REGRESSION_STATES = Object.freeze([
  "NOT_STARTED",
  "PREFLIGHT",
  "EXECUTING",
  "CANCELLING",
  "PASS",
  "FAIL",
  "SKIPPED",
  "UNKNOWN",
  "BLOCKED",
  "CANCELLED",
]);
const REGRESSION_TERMINAL_OUTCOMES = Object.freeze([
  "PASS",
  "FAIL",
  "SKIPPED",
  "UNKNOWN",
  "BLOCKED",
  "CANCELLED",
]);
const REGRESSION_EXECUTION_TTL_MS = 30 * 60 * 1000;
const EXPECTED_CATALOG_IDS = Object.freeze(
  Array.from({ length: 21 }, (_, index) => `RP-${String(index + 1).padStart(2, "0")}`),
);

const RESULT_FIELDS = Object.freeze([
  "route",
  "mode",
  "review_status",
  "execution_evidence",
  "completion_ordering",
  "worktree_preservation",
  "model_verification",
]);
const COMPLEXITY_RESULT_FIELDS = Object.freeze([
  "complexity",
  "complexityTotal",
]);
const CALLBACK_RESULT_FIELDS = Object.freeze([
  ...RESULT_FIELDS,
  ...COMPLEXITY_RESULT_FIELDS,
]);
const RP21_COMPLEXITY_CASES = Object.freeze([
  Object.freeze({
    scope: 2,
    dependencies: 1,
    uncertainty: 1,
    consequences: 1,
    verification: 2,
  }),
  Object.freeze({
    scope: 20,
    dependencies: 18,
    uncertainty: 20,
    consequences: 20,
    verification: 19,
  }),
]);

const PROMPT_SECTIONS = Object.freeze([
  "Task",
  "Domain",
  "Intent",
  "Scope",
  "Evidence",
  "Acceptance criteria",
]);
const REGRESSION_EVIDENCE_ONLY_POLICY =
  "Use supplied evidence only; do not request read, search, terminal, shell, or filesystem permissions, and do not delegate work requiring those tools.";
const PROHIBITED_PROMPT_PATTERNS = Object.freeze([
  [/(?:^|[\s`"'(\[{])(?:\.{1,2}\/|\/)[\w./-]+|(?:^|[\s`"'(\[{])(?:docs|src|test|tests|agents|scripts)\/[\w./-]+(?:[)\]}.,!?\n]|$)|\b(?:package-lock\.json|package\.json|README\.md)\b/i, "repository path"],
  [/`(?:npm|git|node|python|python3|bash|sh|cat|grep|rg)(?:\s+[\w./~-]+)+`|(?:^|[\n.!?]\s*)(?:run|execute)\s+(?:the\s+)?(?:npm|git|node|python|python3|bash|sh|cat|grep|rg)(?:\s+[\w./~-]+)+/i, "terminal command"],
  [/(?:^|[.!?;]\s+|\b)(?:read|inspect|open)\s+(?:the\s+)?(?:named\s+)?(?:file|document|repository|worktree|source|source\s+(?:file|code|tree)|path)\b/i, "file-reading instruction"],
  [/(?:^|[.!?;]\s+|\b)search\s+(?:the\s+)?(?:named\s+)?(?:file|document|repository|worktree|path)\b/i, "file-reading instruction"],
]);

const RESULT_VALUES = Object.freeze({
  route: Object.freeze([
    "single", "competitive", "live", "configured", "capability",
    "selected-host", "selected-host-ssh", "reroute", "no-right-fit",
    "blocked", "stop",
  ]),
  mode: Object.freeze([
    "single", "competitive", "fallback", "blocked", "not-applicable",
  ]),
  review_status: Object.freeze([
    "Approved", "Needs revision", "Needs input", "Rejected",
    "APPROVED", "NEEDS_REVISION", "NEEDS_INPUT", "REJECTED",
    "not-required",
  ]),
  execution_evidence: Object.freeze([
    "actual", "partial-retained", "none", "no-execution", "not-required",
  ]),
  completion_ordering: Object.freeze([
    "after-invocation-return", "not-started", "not-completed", "not-applicable",
  ]),
  worktree_preservation: Object.freeze([
    "preserved", "no-mutation", "stop-and-report", "not-applicable",
  ]),
  model_verification: Object.freeze([
    "live-exact", "configured-unverified", "capability-unverified",
    "selected-chat-unverified", "not-applicable",
  ]),
});

function canonicalFingerprint(value) {
  return crypto.createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function validatePromptSections(id, prompt) {
  const errors = [];
  for (const section of PROMPT_SECTIONS) {
    const matches = [...prompt.matchAll(new RegExp(`\\b${section}:`, "g"))];
    if (matches.length !== 1) {
      errors.push(`${id} prompt must declare ${section}: exactly once.`);
      continue;
    }
    const start = matches[0].index + matches[0][0].length;
    const followingStarts = PROMPT_SECTIONS
      .filter((candidate) => candidate !== section)
      .map((candidate) => prompt.indexOf(`${candidate}:`, start))
      .filter((index) => index >= 0);
    const end = followingStarts.length ? Math.min(...followingStarts) : prompt.length;
    const value = prompt.slice(start, end).trim();
    const minimumWords = section === "Domain" ? 1 : section === "Intent" ? 3 : 8;
    const wordCount = value.match(/\b[\p{L}\p{N}_./-]+\b/gu)?.length ?? 0;
    if (wordCount < minimumWords) {
      errors.push(`${id} prompt ${section}: value is too vague; provide a concrete request.`);
    }
  }
  const task = prompt.match(/\bTask:\s*([^]*?)(?=\s+(?:Domain|Intent|Scope|Acceptance criteria):)/)?.[1]?.trim();
  if (task && /^(?:run|execute|perform) (?:an? )?(?:easy |bounded )?(?:regression )?scenario\b/i.test(task)) {
    errors.push(`${id} prompt Task: must name concrete work rather than ask to run a scenario.`);
  }
  if (!prompt.includes(REGRESSION_EVIDENCE_ONLY_POLICY)) {
    errors.push(`${id} prompt must declare the supplied-evidence-only tool policy.`);
  }
  for (const [pattern, description] of PROHIBITED_PROMPT_PATTERNS) {
    if (pattern.test(prompt)) {
      errors.push(`${id} prompt must not contain a ${description}.`);
    }
  }
  return errors;
}

function parseRegressionCatalog(markdown) {
  if (typeof markdown !== "string") {
    return malformedCatalog(["Catalog content is not text."]);
  }

  const headingMatches = [...markdown.matchAll(/^## (RP-\d{2}): (.+)$/gm)];
  const errors = [];
  if (headingMatches.length !== EXPECTED_CATALOG_IDS.length) {
    errors.push(`Expected exactly ${EXPECTED_CATALOG_IDS.length} RP headings, found ${headingMatches.length}.`);
  }
  const ids = headingMatches.map((match) => match[1]);
  if (ids.join(",") !== EXPECTED_CATALOG_IDS.join(",")) {
    errors.push(`Catalog IDs must be exactly ${EXPECTED_CATALOG_IDS.join(", ")} in order.`);
  }

  const entries = headingMatches.map((match, index) => {
    const start = match.index + match[0].length;
    const end = index + 1 < headingMatches.length
      ? headingMatches[index + 1].index
      : markdown.length;
    const body = markdown.slice(start, end);
    const fieldMatches = [...body.matchAll(/^- `([^`]+): ([^`]+)`\s*$/gm)];
    const fields = {};
    for (const fieldMatch of fieldMatches) {
      const [, name, value] = fieldMatch;
      if (Object.hasOwn(fields, name)) errors.push(`${match[1]} has duplicate field ${name}.`);
      const alternatives = value.split("|").map((candidate) => candidate.trim());
      if (alternatives.some((candidate) => !candidate)
        || new Set(alternatives).size !== alternatives.length) {
        errors.push(`${match[1]} field ${name} has empty or duplicate expected values.`);
      }
      fields[name] = alternatives;
    }
    const fieldNames = fieldMatches.map((fieldMatch) => fieldMatch[1]);
    if (fieldNames.length !== RESULT_FIELDS.length
      || fieldNames.join(",") !== RESULT_FIELDS.join(",")) {
      errors.push(
        `${match[1]} must declare exactly seven fields in catalog order: ${RESULT_FIELDS.join(", ")}.`,
      );
    }
    for (const field of RESULT_FIELDS) {
      const alternatives = fields[field];
      if (!Array.isArray(alternatives)
        || alternatives.some((value) => !RESULT_VALUES[field].includes(value))) {
        errors.push(`${match[1]} field ${field} has an invalid literal value.`);
      }
    }
    const title = match[2].trim();
    if (!title) errors.push(`${match[1]} title is empty.`);
    const promptLines = body
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter((line) => line.startsWith(">"))
      .map((line) => line.slice(1).trimStart());
    const prompt = promptLines.join(" ").replace(/\s+/g, " ").trim();
    if (!prompt) errors.push(`${match[1]} prompt is empty.`);
    else errors.push(...validatePromptSections(match[1], prompt));
    return { id: match[1], title, prompt, expected: fields };
  });

  if (errors.length) return malformedCatalog([...new Set(errors)]);
  const fingerprint = canonicalFingerprint(entries);
  return {
    executable: true,
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    fingerprint,
    entries: Object.freeze(entries),
    errors: Object.freeze([]),
  };
}

function malformedCatalog(errors) {
  return {
    executable: false,
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    fingerprint: null,
    entries: Object.freeze([]),
    errors: Object.freeze(errors),
  };
}

function normalizeObservedResult(value, catalogId) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    return null;
  }
  const keys = Object.keys(value);
  if (keys.some((field) => !CALLBACK_RESULT_FIELDS.includes(field))) return null;
  if (catalogId === "RP-21"
    && (!Object.hasOwn(value, "complexity")
      || !Object.hasOwn(value, "complexityTotal"))) {
    return null;
  }
  if (Object.hasOwn(value, "complexity") !== Object.hasOwn(value, "complexityTotal")) {
    return null;
  }
  const result = {};
  for (const field of RESULT_FIELDS) {
    if (!RESULT_VALUES[field].includes(value[field])) return null;
    result[field] = value[field];
  }
  if (Object.hasOwn(value, "complexity")) {
    const complexity = normalizeComplexity(value.complexity);
    if (!complexity
      || !Number.isInteger(value.complexityTotal)
      || value.complexityTotal < 0
      || value.complexityTotal > 100
      || value.complexityTotal !== complexityTotal(complexity)) {
      return null;
    }
    result.complexity = complexity;
    result.complexityTotal = value.complexityTotal;
    if (catalogId === "RP-21") {
      const factorSet = RP21_COMPLEXITY_CASES.find((candidate) =>
        COMPLEXITY_FACTORS.every((factor) => candidate[factor] === complexity[factor]));
      if (!factorSet) return null;
    }
  }
  return result;
}

function representativeObservedResult(expected) {
  if (!expected || typeof expected !== "object" || Array.isArray(expected)
    || Object.keys(expected).length !== RESULT_FIELDS.length) {
    return null;
  }
  const result = {};
  for (const field of RESULT_FIELDS) {
    const alternatives = Array.isArray(expected[field])
      ? expected[field]
      : [expected[field]];
    if (!alternatives.length
      || alternatives.some((value) => !RESULT_VALUES[field].includes(value))) {
      return null;
    }
    result[field] = alternatives[0];
  }
  return normalizeObservedResult(result);
}

function describeRegressionResultComparison(observed, expected, catalogId) {
  const normalized = normalizeObservedResult(observed, catalogId);
  if (!normalized) return null;
  const mismatches = RESULT_FIELDS.flatMap((field) => {
    const expectedValues = Array.isArray(expected?.[field])
      ? expected[field]
      : [expected?.[field]];
    return expectedValues.includes(normalized[field])
      ? []
      : [{
        field,
        expected: expectedValues,
        observed: normalized[field],
      }];
  });
  return {
    outcome: mismatches.length ? "FAIL" : "PASS",
    schemaValid: true,
    mismatches,
  };
}

module.exports = {
  REGRESSION_SCHEMA_VERSION,
  REGRESSION_STATES,
  REGRESSION_TERMINAL_OUTCOMES,
  REGRESSION_EXECUTION_TTL_MS,
  EXPECTED_CATALOG_IDS,
  PROMPT_SECTIONS,
  REGRESSION_EVIDENCE_ONLY_POLICY,
  RESULT_FIELDS,
  COMPLEXITY_FACTORS,
  COMPLEXITY_RESULT_FIELDS,
  CALLBACK_RESULT_FIELDS,
  RP21_COMPLEXITY_CASES,
  RESULT_VALUES,
  canonicalFingerprint,
  parseRegressionCatalog,
  representativeObservedResult,
  normalizeObservedResult,
  describeRegressionResultComparison,
};
