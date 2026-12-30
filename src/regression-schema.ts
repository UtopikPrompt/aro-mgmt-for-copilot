import * as crypto from "node:crypto";
import { COMPLEXITY_FACTORS, complexityTotal, normalizeComplexity } from "./quality-evidence";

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
 ] as const);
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
const PROHIBITED_PROMPT_PATTERNS: readonly (readonly [RegExp, string])[] = Object.freeze([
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

function canonicalFingerprint(value: unknown): string {
  return crypto.createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function validatePromptSections(id: string, prompt: string): string[] {
  const errors: string[] = [];
  for (const section of PROMPT_SECTIONS) {
    const matches = [...prompt.matchAll(new RegExp(`\\b${section}:`, "g"))];
    if (matches.length !== 1) {
      errors.push(`${id} prompt must declare ${section}: exactly once.`);
      continue;
    }
    const match = matches[0];
    if (!match) continue;
    const start = (match.index ?? 0) + match[0].length;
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

export interface RegressionCatalogEntry {
  readonly id: string;
  readonly title: string;
  readonly prompt: string;
  readonly expected: Record<string, readonly string[]>;
}

function parseRegressionCatalog(markdown: unknown) {
  if (typeof markdown !== "string") {
    return malformedCatalog(["Catalog content is not text."]);
  }

  const headingMatches = [...markdown.matchAll(/^## (RP-\d{2}): (.+)$/gm)];
  const errors: string[] = [];
  if (headingMatches.length !== EXPECTED_CATALOG_IDS.length) {
    errors.push(`Expected exactly ${EXPECTED_CATALOG_IDS.length} RP headings, found ${headingMatches.length}.`);
  }
  const ids = headingMatches.map((match) => match[1] ?? "");
  if (ids.join(",") !== EXPECTED_CATALOG_IDS.join(",")) {
    errors.push(`Catalog IDs must be exactly ${EXPECTED_CATALOG_IDS.join(", ")} in order.`);
  }

  const entries: RegressionCatalogEntry[] = headingMatches.map((match, index) => {
    const matchIndex = match.index ?? 0;
    const matchId = match[1] ?? "";
    const start = matchIndex + match[0].length;
    const end = index + 1 < headingMatches.length
      ? (headingMatches[index + 1]?.index ?? markdown.length)
      : markdown.length;
    const body = markdown.slice(start, end);
    const fieldMatches = [...body.matchAll(/^- `([^`]+): ([^`]+)`\s*$/gm)];
    const fields: Record<string, readonly string[]> = {};
    for (const fieldMatch of fieldMatches) {
      const [, name, value] = fieldMatch;
      if (!name || !value) continue;
      if (Object.hasOwn(fields, name)) errors.push(`${matchId} has duplicate field ${name}.`);
      const alternatives = value.split("|").map((candidate) => candidate.trim());
      if (alternatives.some((candidate) => !candidate)
        || new Set(alternatives).size !== alternatives.length) {
        errors.push(`${matchId} field ${name} has empty or duplicate expected values.`);
      }
      fields[name] = alternatives;
    }
    const fieldNames = fieldMatches.map((fieldMatch) => fieldMatch[1]);
    if (fieldNames.length !== RESULT_FIELDS.length
      || fieldNames.join(",") !== RESULT_FIELDS.join(",")) {
      errors.push(
        `${matchId} must declare exactly seven fields in catalog order: ${RESULT_FIELDS.join(", ")}.`,
      );
    }
    for (const field of RESULT_FIELDS) {
      const alternatives = fields[field];
      if (!Array.isArray(alternatives)
        || alternatives.some((value) => !RESULT_VALUES[field].includes(value))) {
        errors.push(`${matchId} field ${field} has an invalid literal value.`);
      }
    }
    const title = (match[2] ?? "").trim();
    if (!title) errors.push(`${matchId} title is empty.`);
    const promptLines = body
      .split(/\r?\n/)
      .map((line) => line.trimEnd())
      .filter((line) => line.startsWith(">"))
      .map((line) => line.slice(1).trimStart());
    const prompt = promptLines.join(" ").replace(/\s+/g, " ").trim();
    if (!prompt) errors.push(`${match[1]} prompt is empty.`);
    else errors.push(...validatePromptSections(matchId, prompt));
    return { id: matchId, title, prompt, expected: fields };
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

function malformedCatalog(errors: readonly string[]) {
  return {
    executable: false,
    schemaVersion: REGRESSION_SCHEMA_VERSION,
    fingerprint: null,
    entries: Object.freeze([]),
    errors: Object.freeze(errors),
  };
}

interface ObservedRegressionResult {
  readonly route: string;
  readonly mode: string;
  readonly review_status: string;
  readonly execution_evidence: string;
  readonly completion_ordering: string;
  readonly worktree_preservation: string;
  readonly model_verification: string;
  readonly complexity?: ReturnType<typeof normalizeComplexity>;
  readonly complexityTotal?: number;
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function normalizeObservedResult(value: unknown, catalogId?: string): ObservedRegressionResult | null {
  if (!isPlainObject(value)) {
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
  const route = value.route;
  const mode = value.mode;
  const reviewStatus = value.review_status;
  const executionEvidence = value.execution_evidence;
  const completionOrdering = value.completion_ordering;
  const worktreePreservation = value.worktree_preservation;
  const modelVerification = value.model_verification;
  if (typeof route !== "string" || !RESULT_VALUES.route.includes(route)
    || typeof mode !== "string" || !RESULT_VALUES.mode.includes(mode)
    || typeof reviewStatus !== "string" || !RESULT_VALUES.review_status.includes(reviewStatus)
    || typeof executionEvidence !== "string" || !RESULT_VALUES.execution_evidence.includes(executionEvidence)
    || typeof completionOrdering !== "string" || !RESULT_VALUES.completion_ordering.includes(completionOrdering)
    || typeof worktreePreservation !== "string" || !RESULT_VALUES.worktree_preservation.includes(worktreePreservation)
    || typeof modelVerification !== "string" || !RESULT_VALUES.model_verification.includes(modelVerification)) {
    return null;
  }
  const result: ObservedRegressionResult = {
    route,
    mode,
    review_status: reviewStatus,
    execution_evidence: executionEvidence,
    completion_ordering: completionOrdering,
    worktree_preservation: worktreePreservation,
    model_verification: modelVerification,
  };
  if (Object.hasOwn(value, "complexity")) {
    const complexity = normalizeComplexity(value.complexity);
    if (!complexity
      || typeof value.complexityTotal !== "number"
      || !Number.isInteger(value.complexityTotal)
      || value.complexityTotal < 0
      || value.complexityTotal > 100
      || value.complexityTotal !== complexityTotal(complexity)) {
      return null;
    }
    if (catalogId === "RP-21") {
      const factorSet = RP21_COMPLEXITY_CASES.find((candidate) =>
        candidate.scope === complexity.scope
        && candidate.dependencies === complexity.dependencies
        && candidate.uncertainty === complexity.uncertainty
        && candidate.consequences === complexity.consequences
        && candidate.verification === complexity.verification);
      if (!factorSet) return null;
    }
    return {
      ...result,
      complexity,
      complexityTotal: value.complexityTotal,
    };
  }
  return result;
}

function representativeObservedResult(expected: unknown): ObservedRegressionResult | null {
  if (!expected || typeof expected !== "object" || Array.isArray(expected)
    || Object.keys(expected).length !== RESULT_FIELDS.length) {
    return null;
  }
  if (!isPlainObject(expected)) return null;
  const result: Record<string, unknown> = {};
  for (const field of RESULT_FIELDS) {
    const alternatives = Array.isArray(expected[field])
      ? expected[field]
      : [expected[field]];
    if (!alternatives.length
      || alternatives.some((value) => typeof value !== "string"
        || !RESULT_VALUES[field]?.includes(value))) {
      return null;
    }
    result[field] = alternatives[0];
  }
  return normalizeObservedResult(result);
}

function describeRegressionResultComparison(observed: unknown, expected: unknown, catalogId: string) {
  const normalized = normalizeObservedResult(observed, catalogId);
  if (!normalized) return null;
  if (!isPlainObject(expected)) return null;
  const normalizedRecord: Record<string, unknown> = {
    route: normalized.route,
    mode: normalized.mode,
    review_status: normalized.review_status,
    execution_evidence: normalized.execution_evidence,
    completion_ordering: normalized.completion_ordering,
    worktree_preservation: normalized.worktree_preservation,
    model_verification: normalized.model_verification,
  };
  const mismatches = RESULT_FIELDS.flatMap((field) => {
    const expectedValues = Array.isArray(expected[field])
      ? expected[field]
      : [expected[field]];
    return expectedValues.includes(normalizedRecord[field])
      ? []
      : [{
        field,
        expected: expectedValues,
        observed: normalizedRecord[field],
      }];
  });
  return {
    outcome: mismatches.length ? "FAIL" : "PASS",
    schemaValid: true,
    mismatches,
  };
}

export { REGRESSION_SCHEMA_VERSION,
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
  describeRegressionResultComparison, };