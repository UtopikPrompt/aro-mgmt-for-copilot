const crypto = require("node:crypto");

const REGRESSION_SCHEMA_VERSION = 3;
const REGRESSION_STATES = Object.freeze([
  "NOT_STARTED",
  "PREFLIGHT",
  "EXECUTING",
  "CANCELLING",
  "PASS",
  "FAIL",
  "UNKNOWN",
  "BLOCKED",
  "CANCELLED",
  "NOT_EXECUTABLE",
]);
const REGRESSION_TERMINAL_OUTCOMES = Object.freeze([
  "PASS",
  "FAIL",
  "UNKNOWN",
  "BLOCKED",
  "CANCELLED",
  "NOT_EXECUTABLE",
]);
const REGRESSION_EXECUTION_TTL_MS = 30 * 60 * 1000;
const EXPECTED_CATALOG_IDS = Object.freeze(
  Array.from({ length: 20 }, (_, index) => `RP-${String(index + 1).padStart(2, "0")}`),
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
      fields[name] = value;
    }
    const fieldNames = fieldMatches.map((fieldMatch) => fieldMatch[1]);
    if (fieldNames.length !== RESULT_FIELDS.length
      || fieldNames.join(",") !== RESULT_FIELDS.join(",")) {
      errors.push(
        `${match[1]} must declare exactly seven fields in catalog order: ${RESULT_FIELDS.join(", ")}.`,
      );
    }
    for (const field of RESULT_FIELDS) {
      const value = fields[field];
      if (!RESULT_VALUES[field].includes(value)) {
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

function normalizeObservedResult(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || Object.keys(value).length !== RESULT_FIELDS.length) {
    return null;
  }
  const result = {};
  for (const field of RESULT_FIELDS) {
    if (!RESULT_VALUES[field].includes(value[field])) return null;
    result[field] = value[field];
  }
  return result;
}

function describeRegressionResultComparison(observed, expected) {
  const normalized = normalizeObservedResult(observed);
  if (!normalized) return null;
  const mismatches = RESULT_FIELDS
    .filter((field) => normalized[field] !== expected?.[field])
    .map((field) => ({
      field,
      expected: expected?.[field],
      observed: normalized[field],
    }));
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
  RESULT_FIELDS,
  RESULT_VALUES,
  canonicalFingerprint,
  parseRegressionCatalog,
  normalizeObservedResult,
  describeRegressionResultComparison,
};
