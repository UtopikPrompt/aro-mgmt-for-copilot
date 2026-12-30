const PROPOSAL_STORE_KEY = "aro-mgmt.agentSkillsProposals.v1";
const PROPOSAL_SCHEMA_VERSION = 1;
const PROPOSAL_CATEGORIES = Object.freeze(["Agent", "Skill"]);
const PROPOSAL_TYPES = Object.freeze(["New", "Update"]);
const UPSTREAM_REPOSITORIES = Object.freeze({
  Agent: "UtopikPrompt/aro-agents-for-copilot",
  Skill: "UtopikPrompt/aro-skills-for-copilot",
});
const PROPOSAL_TEXT_LIMITS = Object.freeze({
  name: 120,
  purpose: 1000,
  scope: 1000,
  existingCoverage: 1000,
  evidence: 2000,
  impact: 1000,
  currentBehavior: 1000,
  proposedBehavior: 1000,
});
const PROPOSAL_TEXT_LABELS = Object.freeze({
  name: "Name",
  purpose: "Purpose",
  scope: "Scope",
  existingCoverage: "Existing coverage",
  evidence: "Evidence",
  impact: "Impact",
  currentBehavior: "Current behavior",
  proposedBehavior: "Proposed behavior",
});
const PROPOSAL_TOOL_LIMIT = 20;
const PROPOSAL_TOOL_NAME_LIMIT = 60;
const PROPOSAL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._-]{0,119}$/;
const REQUEST_ID_LIMIT = 200;
// Proposal text can leave the machine through an upstream issue draft, so
// credential-looking values are rejected instead of being saved.
const SECRET_LIKE_PATTERN = new RegExp([
  String.raw`\b(?:gh[pousr]_[A-Za-z0-9]{10,}|github_pat_[A-Za-z0-9_]{10,}|sk-[A-Za-z0-9_-]{16,})\b`,
  String.raw`-----BEGIN [A-Z ]*PRIVATE KEY-----`,
  String.raw`\b(?:password|passwd|secret|api[-_ ]?key|token|authorization)\s*[:=]\s*\S`,
].join("|"), "i");
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

class ProposalValidationError extends Error {}

export type ProposalCategory = "Agent" | "Skill";
export type ProposalType = "New" | "Update";

export interface ProposalFields {
  readonly type: ProposalType;
  readonly tools: readonly string[];
  readonly name: string;
  readonly purpose: string;
  readonly scope: string;
  readonly existingCoverage: string;
  readonly evidence: string;
  readonly impact: string;
  readonly currentBehavior: string;
  readonly proposedBehavior: string;
}

export interface ProposalRecord extends Omit<ProposalFields, "tools"> {
  readonly id: string;
  readonly category: ProposalCategory;
  readonly tools: readonly string[];
  readonly sourceRequestId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface ProposalStore {
  readonly records: readonly ProposalRecord[];
  readonly readOnly: boolean;
  readonly reason: string | null;
  readonly action: string | null;
}

export type ProposalMutationResult =
  | { readonly ok: false; readonly error: string }
  | { readonly ok: true; readonly fields: ProposalFields }
  | { readonly ok: true; readonly records: readonly ProposalRecord[]; readonly proposal: ProposalRecord }
  | { readonly ok: true; readonly records: readonly ProposalRecord[] };

function failure(error: string): { readonly ok: false; readonly error: string } {
  return { ok: false, error };
}

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function assertNoSecretLikeText(value: string, label: string): void {
  if (SECRET_LIKE_PATTERN.test(value)) {
    throw new ProposalValidationError(
      `${label} looks like it contains a secret. Remove tokens, keys, or passwords before saving.`,
    );
  }
}

function readText(
  raw: unknown,
  label: string,
  { max, required = false, singleLine = false }: {
    readonly max: number;
    readonly required?: boolean;
    readonly singleLine?: boolean;
  },
): string {
  if (raw === undefined || raw === null) raw = "";
  if (typeof raw !== "string") throw new ProposalValidationError(`${label} must be text.`);
  const cleaned = raw.replace(/\r\n?/g, "\n").replace(CONTROL_CHARACTERS, "").trim();
  const value = singleLine ? cleaned.replace(/\s+/g, " ") : cleaned;
  if (!value) {
    if (required) throw new ProposalValidationError(`${label} is required.`);
    return "";
  }
  if (value.length > max) {
    throw new ProposalValidationError(`${label} must be ${max} characters or fewer.`);
  }
  assertNoSecretLikeText(value, label);
  return value;
}

function readTools(raw: unknown): string[] {
  let entries: readonly unknown[];
  if (raw === undefined || raw === null || raw === "") entries = [];
  else if (typeof raw === "string") entries = raw.split(/[,\n]/);
  else if (Array.isArray(raw)) entries = raw;
  else throw new ProposalValidationError("Tools must be a comma-separated list.");
  const tools: string[] = [];
  const seen = new Set<string>();
  for (const entry of entries) {
    if (typeof entry !== "string") {
      throw new ProposalValidationError("Tools must be a comma-separated list.");
    }
    const tool = entry.replace(CONTROL_CHARACTERS, " ").replace(/\s+/g, " ").trim();
    if (!tool) continue;
    if (tool.length > PROPOSAL_TOOL_NAME_LIMIT) {
      throw new ProposalValidationError(
        `Tool names must be ${PROPOSAL_TOOL_NAME_LIMIT} characters or fewer.`,
      );
    }
    assertNoSecretLikeText(tool, "Tools");
    const key = tool.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    tools.push(tool);
  }
  if (tools.length > PROPOSAL_TOOL_LIMIT) {
    throw new ProposalValidationError(`Use ${PROPOSAL_TOOL_LIMIT} tools or fewer.`);
  }
  return tools;
}

type ProposalTextKey = "name" | "purpose" | "scope" | "existingCoverage" | "evidence" | "impact" | "currentBehavior" | "proposedBehavior";

function normalizeProposalFields(input: unknown): { readonly ok: true; readonly fields: ProposalFields } | { readonly ok: false; readonly error: string } {
  try {
    if (!isPlainObject(input)) throw new ProposalValidationError("Proposal details are missing.");
    if (input.type !== "New" && input.type !== "Update") {
      throw new ProposalValidationError("Choose New or Update as the proposal type.");
    }
    const isUpdate = input.type === "Update";
    const fields: Record<string, unknown> = { type: input.type, tools: readTools(input.tools) };
    const textKeys: readonly ProposalTextKey[] = [
      "name", "purpose", "scope", "existingCoverage", "evidence",
      "impact", "currentBehavior", "proposedBehavior",
    ];
    for (const key of textKeys) {
      fields[key] = readText(input[key], PROPOSAL_TEXT_LABELS[key], {
        max: PROPOSAL_TEXT_LIMITS[key],
        required: key === "name"
          || key === "purpose"
          || (isUpdate && (key === "currentBehavior" || key === "proposedBehavior")),
        singleLine: key === "name",
      });
    }
    const proposalFields: ProposalFields = {
      type: input.type,
      tools: readTools(input.tools),
      name: typeof fields.name === "string" ? fields.name : "",
      purpose: typeof fields.purpose === "string" ? fields.purpose : "",
      scope: typeof fields.scope === "string" ? fields.scope : "",
      existingCoverage: typeof fields.existingCoverage === "string" ? fields.existingCoverage : "",
      evidence: typeof fields.evidence === "string" ? fields.evidence : "",
      impact: typeof fields.impact === "string" ? fields.impact : "",
      currentBehavior: typeof fields.currentBehavior === "string" ? fields.currentBehavior : "",
      proposedBehavior: typeof fields.proposedBehavior === "string" ? fields.proposedBehavior : "",
    };
    return { ok: true, fields: proposalFields };
  } catch (error) {
    if (error instanceof ProposalValidationError) return failure(error.message);
    throw error;
  }
}

function normalizeTimestamp(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}

function normalizeProposalRecord(record: unknown): ProposalRecord | null {
  if (!isPlainObject(record)) return null;
  if (typeof record.id !== "string" || !PROPOSAL_ID_PATTERN.test(record.id)) return null;
  if (record.category !== "Agent" && record.category !== "Skill") return null;
  const sourceRequestId = record.sourceRequestId ?? null;
  if (sourceRequestId !== null
    && (typeof sourceRequestId !== "string"
      || sourceRequestId.length === 0
      || sourceRequestId.length > REQUEST_ID_LIMIT)) return null;
  const createdAt = normalizeTimestamp(record.createdAt);
  const updatedAt = normalizeTimestamp(record.updatedAt);
  if (!createdAt || !updatedAt) return null;
  const result = normalizeProposalFields(record);
  if (!result.ok) return null;
  return {
    id: record.id,
    category: record.category,
    ...result.fields,
    sourceRequestId,
    createdAt,
    updatedAt,
  };
}

function proposalNameKey(name: string): string {
  return name.replace(/\s+/g, " ").trim().toLowerCase();
}

function findRecordConflict(records: readonly ProposalRecord[]): string | null {
  const ids = new Set<string>();
  const names = new Set<string>();
  const requestIds = new Set<string>();
  for (const record of records) {
    if (ids.has(record.id)) return "Proposal store contains duplicate proposal IDs.";
    ids.add(record.id);
    const nameKey = `${record.category}:${proposalNameKey(record.name)}`;
    if (names.has(nameKey)) return "Proposal store contains duplicate proposal names.";
    names.add(nameKey);
    if (record.sourceRequestId !== null) {
      if (requestIds.has(record.sourceRequestId)) {
        return "Proposal store links one Aro request to more than one proposal.";
      }
      requestIds.add(record.sourceRequestId);
    }
  }
  return null;
}

function unreadableStore(reason: string): ProposalStore {
  return {
    records: [],
    readOnly: true,
    reason,
    action: "No changes were made. Remove or repair the stored proposal state to resume editing.",
  };
}

// A missing store is a valid empty store. Any other unexpected shape is
// read-only so that proposals are never overwritten silently.
function normalizeProposalStore(value: unknown): ProposalStore {
  if (value === undefined || value === null) {
    return { records: [], readOnly: false, reason: null, action: null };
  }
  if (!isPlainObject(value)) return unreadableStore("Proposal store is malformed.");
  if (value.schemaVersion !== PROPOSAL_SCHEMA_VERSION) {
    const schemaVersion = typeof value.schemaVersion === "number"
      ? value.schemaVersion
      : null;
    return unreadableStore(
      schemaVersion !== null && Number.isInteger(schemaVersion) && schemaVersion > PROPOSAL_SCHEMA_VERSION
        ? `Proposal store uses newer schema version ${value.schemaVersion}; this extension supports version ${PROPOSAL_SCHEMA_VERSION}.`
        : "Proposal store has an unsupported schema version.",
    );
  }
  if (!Array.isArray(value.records)) return unreadableStore("Proposal store is malformed.");
  const records: ProposalRecord[] = [];
  for (const entry of value.records) {
    const record = normalizeProposalRecord(entry);
    if (!record) return unreadableStore("Proposal store contains an invalid proposal record.");
    records.push(record);
  }
  const conflict = findRecordConflict(records);
  if (conflict) return unreadableStore(conflict);
  return { records, readOnly: false, reason: null, action: null };
}

function serializeProposalStore(records: readonly unknown[]) {
  return { schemaVersion: PROPOSAL_SCHEMA_VERSION, records: [...records] };
}

function findDuplicateProposal(
  records: readonly ProposalRecord[],
  { category, name, excludeId = null }: {
    readonly category: ProposalCategory;
    readonly name: string;
    readonly excludeId?: string | null;
  },
): ProposalRecord | null {
  const key = proposalNameKey(name);
  return records.find((record) =>
    record.id !== excludeId
    && record.category === category
    && proposalNameKey(record.name) === key) ?? null;
}

function duplicateNameFailure(category: ProposalCategory, duplicate: ProposalRecord): { readonly ok: false; readonly error: string } {
  return failure(
    `Another ${category.toLowerCase()} proposal is already named "${duplicate.name}". Edit that proposal instead.`,
  );
}

function createProposal(
  records: readonly ProposalRecord[],
  input: unknown,
  { id, category, sourceRequestId = null, now }: {
    readonly id: string;
    readonly category: ProposalCategory;
    readonly sourceRequestId?: string | null;
    readonly now: string;
  },
) {
  if (category !== "Agent" && category !== "Skill") {
    return failure("Choose Agent or Skill as the proposal category.");
  }
  if (!PROPOSAL_ID_PATTERN.test(id)) return failure("Proposal ID is invalid.");
  const normalized = normalizeProposalFields(input);
  if (!normalized.ok) return normalized;
  if (sourceRequestId !== null && records.some((record) => record.sourceRequestId === sourceRequestId)) {
    return failure("This Aro request already has a proposal. Open that proposal instead.");
  }
  const duplicate = findDuplicateProposal(records, { category, name: normalized.fields.name });
  if (duplicate) return duplicateNameFailure(category, duplicate);
  const proposal = {
    id,
    category,
    ...normalized.fields,
    sourceRequestId,
    createdAt: now,
    updatedAt: now,
  };
  return { ok: true, records: [...records, proposal], proposal };
}

function updateProposal(
  records: readonly ProposalRecord[],
  id: string,
  input: unknown,
  { now }: { readonly now: string },
) {
  const existing = records.find((record) => record.id === id);
  if (!existing) {
    return failure("This proposal no longer exists. Reopen Aro Evolution to see the current proposals.");
  }
  const normalized = normalizeProposalFields(input);
  if (!normalized.ok) return normalized;
  const duplicate = findDuplicateProposal(records, {
    category: existing.category,
    name: normalized.fields.name,
    excludeId: id,
  });
  if (duplicate) return duplicateNameFailure(existing.category, duplicate);
  const proposal = { ...existing, ...normalized.fields, updatedAt: now };
  return {
    ok: true,
    records: records.map((record) => (record.id === id ? proposal : record)),
    proposal,
  };
}

function deleteProposal(records: readonly ProposalRecord[], id: string): { readonly ok: false; readonly error: string } | { readonly ok: true; readonly records: readonly ProposalRecord[] } {
  if (!records.some((record) => record.id === id)) {
    return failure("This proposal no longer exists. Reopen Aro Evolution to see the current proposals.");
  }
  return { ok: true, records: records.filter((record) => record.id !== id) };
}

function findProposalForRequest(records: readonly ProposalRecord[], requestId: string): ProposalRecord | null {
  return records.find((record) => record.sourceRequestId === requestId) ?? null;
}

export interface ProposalFormValues {
  readonly type: ProposalType;
  readonly name: string;
  readonly purpose: string;
  readonly scope: string;
  readonly existingCoverage: string;
  readonly evidence: string;
  readonly impact: string;
  readonly tools: string;
  readonly currentBehavior: string;
  readonly proposedBehavior: string;
}

function blankProposalFormValues(): ProposalFormValues {
  return {
    type: "New",
    name: "",
    purpose: "",
    scope: "",
    existingCoverage: "",
    evidence: "",
    impact: "",
    tools: "",
    currentBehavior: "",
    proposedBehavior: "",
  };
}

function buildProposalFormValues(proposal: ProposalRecord): Record<string, unknown> {
  return {
    type: proposal.type,
    name: proposal.name,
    purpose: proposal.purpose,
    scope: proposal.scope,
    existingCoverage: proposal.existingCoverage,
    evidence: proposal.evidence,
    impact: proposal.impact,
    tools: proposal.tools.join(", "),
    currentBehavior: proposal.currentBehavior,
    proposedBehavior: proposal.proposedBehavior,
  };
}

function fitText(value: unknown, max: number): string {
  return String(value ?? "").trim().slice(0, max);
}

// Seeds are a starting point only: the source request is never modified and
// the user reviews every field before the proposal is saved.
interface ProposalRequestSeed {
  readonly attemptedSpecialists?: readonly string[];
  readonly searchedSpecialists?: readonly string[];
  readonly acceptanceCriteria?: unknown;
  readonly scopeExclusions?: unknown;
  readonly suggestedRole?: unknown;
  readonly requestedTask?: unknown;
  readonly reason?: unknown;
  readonly evidence?: unknown;
  readonly requiredTools?: readonly string[];
}

function buildProposalSeedFromRequest(request: ProposalRequestSeed) {
  const coverage = [
    request.attemptedSpecialists?.length ? `Attempted: ${request.attemptedSpecialists.join(", ")}` : "",
    request.searchedSpecialists?.length ? `Searched: ${request.searchedSpecialists.join(", ")}` : "",
  ].filter(Boolean).join("\n");
  const scope = [
    request.acceptanceCriteria,
    request.scopeExclusions ? `Excludes: ${request.scopeExclusions}` : "",
  ].filter(Boolean).join("\n");
  return {
    ...blankProposalFormValues(),
    name: fitText(request.suggestedRole || request.requestedTask, PROPOSAL_TEXT_LIMITS.name)
      .replace(/\s+/g, " "),
    purpose: fitText(request.requestedTask, PROPOSAL_TEXT_LIMITS.purpose),
    scope: fitText(scope, PROPOSAL_TEXT_LIMITS.scope),
    existingCoverage: fitText(coverage, PROPOSAL_TEXT_LIMITS.existingCoverage),
    evidence: fitText(
      [request.reason, request.evidence].filter(Boolean).join("\n\n"),
      PROPOSAL_TEXT_LIMITS.evidence,
    ),
    tools: (request.requiredTools ?? []).join(", "),
  };
}

// The preview is built for display and for a user-opened GitHub draft. It never
// calls the GitHub API.
function buildUpstreamIssuePreview(proposal: unknown) {
  if (!isPlainObject(proposal)
    || typeof proposal.category !== "string"
    || typeof proposal.type !== "string"
    || typeof proposal.name !== "string"
    || !Array.isArray(proposal.tools)
    || typeof proposal.purpose !== "string"
    || typeof proposal.scope !== "string"
    || typeof proposal.existingCoverage !== "string"
    || typeof proposal.evidence !== "string"
    || typeof proposal.impact !== "string"
    || (proposal.type === "Update"
      && (typeof proposal.currentBehavior !== "string"
        || typeof proposal.proposedBehavior !== "string"))) return null;
  const category = proposal.category === "Agent" ? "Agent" : proposal.category === "Skill" ? "Skill" : null;
  if (!category) return null;
  const repository = UPSTREAM_REPOSITORIES[category];
  if (!repository) return null;
  const title = `${proposal.type}: ${proposal.name}`;
  const section = (heading: string, value: string) => `### ${heading}\n\n${value || "Not provided."}`;
  const blocks = [
    [
      "## Proposal",
      `- Type: ${proposal.type}`,
      `- Category: ${proposal.category}`,
      `- Tools: ${proposal.tools.join(", ") || "Not provided."}`,
    ].join("\n"),
    section("Purpose", proposal.purpose),
    section("Scope", proposal.scope),
    section("Existing coverage", proposal.existingCoverage),
    section("Evidence", proposal.evidence),
    section("Impact", proposal.impact),
  ];
  if (proposal.type === "Update") {
    if (typeof proposal.currentBehavior !== "string"
      || typeof proposal.proposedBehavior !== "string") return null;
    blocks.push(
      section("Current behavior", proposal.currentBehavior),
      section("Proposed behavior", proposal.proposedBehavior),
    );
  }
  const body = blocks.join("\n\n");
  const url = new URL(`https://github.com/${repository}/issues/new`);
  url.searchParams.set("title", title);
  url.searchParams.set("body", body);
  return { repository, title, body, url: url.toString() };
}

export { PROPOSAL_STORE_KEY,
  PROPOSAL_CATEGORIES,
  PROPOSAL_TYPES,
  normalizeProposalStore,
  serializeProposalStore,
  createProposal,
  updateProposal,
  deleteProposal,
  findProposalForRequest,
  blankProposalFormValues,
  buildProposalFormValues,
  buildProposalSeedFromRequest,
  buildUpstreamIssuePreview, };