import * as fs from "node:fs";
import * as path from "node:path";
import * as os from "node:os";
import * as crypto from "node:crypto";
import { rankDomainCandidates } from "./domain-score";
import { getAroMarketplacePluginNames } from "./marketplace-catalog";
import { normalizeComplexity, normalizeSignal, normalizeEvidenceStore, summarizeModelQuality } from "./quality-evidence";
import { POLICY_SCHEMA_VERSION, migrateLegacyWorkspacePolicy } from "./policy-migration";
import type { ComplexityProfile, QualityEvidenceStore } from "./quality-evidence";
import type { DomainEvaluationRecord } from "./domain-score";

interface JsonRecord {
  [key: string]: unknown;
}

interface ModelCandidate {
  id: string;
  vendor: string;
  name?: string;
  modelArgument?: string;
  credits?: number | null;
  learnedQuality?: {
    support: unknown;
    quality: number;
    exclusion: string | null;
  };
  [key: string]: unknown;
}

interface RankedModelCandidate extends ModelCandidate {
  credits: number | null;
  learnedQuality: {
    support: unknown;
    quality: number;
    exclusion: string | null;
  };
}

interface RoutingCandidate {
  id: string;
  vendor: string;
  [key: string]: unknown;
}

interface ModelIdentity {
  id: string;
  vendor: string;
}

interface WorkspaceModelPolicy {
  version: number;
  enabled?: boolean;
  mode: string;
  disabledModels: ModelIdentity[] | null;
  candidateOrder: Record<string, ModelIdentity[]>;
}

interface ModelPolicy {
  enabled?: boolean;
  mode: string | null;
  disabledModels: ModelIdentity[];
  modes: {
    system: string | null;
    domains: Record<string, never>;
  };
  candidateOrder: Record<string, ModelIdentity[]>;
  workspacePolicy: WorkspaceModelPolicy | null;
}

interface AgentClassificationRecord {
  schemaVersion: number;
  status: string;
  setLastBy?: string;
  domain?: string;
  method?: string;
  source?: string;
  confidence?: number;
  margin?: number;
  evidence?: string;
  reason?: string;
  sourceFingerprint?: string;
  classifierFingerprint?: string;
  notificationFingerprint?: string;
  updatedAt?: string;
  [key: string]: unknown;
}

interface DiscoveredAgent {
  id?: string | null | undefined;
  canonicalId?: string | null | undefined;
  canonicalName?: string | null | undefined;
  name?: string | null | undefined;
  runtimeId?: string | null | undefined;
  providerQualifiedId?: string | null | undefined;
  fileId?: string | null | undefined;
  filename?: string | null | undefined;
  filePath?: string | null | undefined;
  aliases?: string[] | undefined;
  domain?: string | null | undefined;
  modelPolicyDomain?: string | null | undefined;
  classification?: AgentClassificationRecord | null | undefined;
  runtimeExposed?: boolean | undefined;
  runtimeIdentityAvailable?: boolean | undefined;
  runtimeExposureState?: string | undefined;
  runtimeExposureEvidence?: JsonRecord | null | undefined;
  runtimeInventoryEvidence?: JsonRecord | undefined;
  canonicalSourceAvailable?: boolean | undefined;
  deploymentSkew?: boolean | undefined;
  sourceVersion?: string | undefined;
  sourceType?: string | undefined;
  provenance?: string | undefined;
  provider?: string | undefined;
  plugin?: string | undefined;
  source?: string | undefined;
  [key: string]: unknown;
}

interface RuntimeAgentInventoryAgent {
  runtimeAgentId: string;
  runtimeAgentName: string;
  exposed: true;
}

interface RuntimeAgentInventory {
  source: string;
  available: boolean;
  checkedAt: string;
  agents: RuntimeAgentInventoryAgent[];
}

interface CopilotPluginPackage {
  directory: string;
  marketplace: string;
  name: string;
  manifest: unknown;
  manifestReadable: boolean;
  synced?: boolean;
  [key: string]: unknown;
}

interface ChatAgentToolApi {
  inputSchema?: unknown;
}

interface VscodeApi {
  lm?: {
    tools?: readonly ChatAgentToolApi[];
  };
  extensions?: {
    getExtension?: (extensionId: string) => ExtensionApi | undefined;
    all?: readonly ExtensionApi[];
  };
  workspace?: {
    workspaceFolders?: readonly { uri: { fsPath: string } }[] | undefined;
  };
  [key: string]: unknown;
}

interface ExtensionApi {
  id: string;
  packageJSON?: JsonRecord;
  extensionPath?: string | undefined;
  isActive?: boolean;
}

interface CreditBounds {
  active: boolean;
  min: number | null;
  max: number | null;
  error: string;
}

interface MissingAgentIssue {
  repo: string;
  number: number;
  url: string;
  title: string;
  creator: string;
  marker: string;
  linkageState: "linked";
  issueState: "open" | "closed";
  linkMethod: "marker_search" | "pasted_link";
  lastCheckedAt: string;
  lastUpdatedAt: string;
  syncResult: string;
  syncError: string;
}

interface MissingAgentRequest {
  id: string;
  event: "NO_RIGHT_FIT";
  domain?: string;
  requestedTask: string;
  attemptedSpecialists: string[];
  searchedSpecialists: string[];
  requiredTools: string[];
  reason: string;
  suggestedRole: string;
  evidence: string;
  scopeExclusions: string;
  acceptanceCriteria: string;
  dedupKey: string;
  targetRepository: string;
  privacy: {
    redactions: string[];
    rawSensitiveValuesIncluded?: boolean;
  };
  status: string;
  createdAt: string;
  updatedAt: string;
  reviewedAt: string | null;
  suppressedAt: string | null;
  deferredAt: string | null;
  routedAt: string | null;
  existingIssue: MissingAgentIssue | null;
  issueDraft: MissingAgentIssueDraft | null;
  [key: string]: unknown;
}

interface MissingAgentIssueDraft {
  schemaVersion: number;
  title: string;
  requestedTask: string;
  suggestedRole: string;
  requiredTools: string[];
  reason: string;
  evidence: string;
}

interface MissingAgentDraftContext {
  requestedTask: string;
  suggestedRole: string;
  requiredTools: string[];
  reason: string;
  evidence: string;
}

interface RoutingRecord {
  timestamp: string;
  complexity?: ComplexityProfile;
  validatedOutcomeScore?: number;
  validatedOutcomeConfidence?: number;
  domain: string;
  agentId: string;
  workerName: string;
  judgeVerdict: string;
  outcome: "approved" | "needs_revision" | "rejected" | "needs_input" | "unknown";
  requestId: string;
  requestedModelId: string;
  requestedModelVendor: string;
  requestedModelArgument: string;
  requestedModelVerified: boolean;
  requestedModelVerifiedId: string;
  resolvedModelVerified: boolean;
  [key: string]: unknown;
}

interface JudgeVerdictRecord {
  timestamp: string;
  requestId?: string | undefined;
  agentId: string;
  workerName: string;
  judgeId?: string | undefined;
  judgeName?: string | undefined;
  resolvedModelId?: string | undefined;
  resolvedModelVendor?: string | undefined;
  resolvedModelVerified: boolean;
  requestedModelId?: string | undefined;
  requestedModelVerifiedId?: string | undefined;
  requestedModelVendor?: string | undefined;
  requestedModelArgument?: string | undefined;
  requestedModelVerified: boolean;
  judgedAgentId?: string | undefined;
  judgedAgentName?: string | undefined;
  domain: string;
  complexity?: ComplexityProfile | undefined;
  quality?: number | undefined;
  qualityConfidence?: number | undefined;
  reviewPhase: string;
  verdict: string;
  confidence?: string | undefined;
  latencyMs?: number | undefined;
  revisionCount?: number | undefined;
  isConverged?: boolean | undefined;
  convergenceIterations?: number | undefined;
  evidenceCompleteness?: number | undefined;
  defectCategories?: string[] | undefined;
  scopeViolations?: string[] | undefined;
  scopeAdherenceScore?: number | undefined;
  consistencyScore?: number | undefined;
  acceptanceCriteriaMet?: boolean | undefined;
  causeClasses?: string[] | undefined;
  modelCapabilityEvidence: Array<{ vendor: string; modelId: string; domain: string; evidence: string }>;
  workerCompletionRequestId?: string | undefined;
  workerResultHash?: string | undefined;
  planId?: string | undefined;
  planFingerprint?: string | undefined;
  preflightApprovalRequestId?: string | undefined;
  workerAgentId?: string | undefined;
  workerAgentName?: string | undefined;
  workerRouteFingerprint?: string | undefined;
  [key: string]: unknown;
}

interface JudgeContextRecord {
  requestId: string;
  timestamp: string;
  resolvedModelId?: string | undefined;
  resolvedModelVendor?: string | undefined;
  resolvedModelVerified: boolean;
  requestedModelId?: string | undefined;
  requestedModelVerifiedId?: string | undefined;
  requestedModelVendor?: string | undefined;
  requestedModelArgument?: string | undefined;
  requestedModelVerified: boolean;
  judgedAgentId?: string | undefined;
  judgedAgentName?: string | undefined;
  judgeId?: string | undefined;
  judgeName?: string | undefined;
  domain?: string | undefined;
  complexity?: ComplexityProfile | undefined;
  [key: string]: unknown;
}

function isJsonRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function isHostRecord(value: unknown): value is JsonRecord {
  return Boolean(value)
    && (typeof value === "object" || typeof value === "function")
    && !Array.isArray(value);
}

const MANAGEMENT_EXTENSION_ID = "UtopikPrompt.aro-mgmt-for-copilot";
const CANONICAL_ARO_BUNDLE_AGENT_IDS = Object.freeze([
  "Aro",
  "Generalist",
  "SpecificationAndCodeReviewer",
  "PreflightJudge",
  "QualityJudge",
]);
const MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v3";
const PREVIOUS_MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v2";
const LEGACY_MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v1";
const MODEL_POLICY_MODE_KEY = "aro-mgmt.modelPolicyMode.v1";
const MODEL_POLICY_MODES = ["auto"];
const MODEL_POLICY_DOMAINS = Object.freeze([
  "Product",
  "Experience",
  "Architecture",
  "Code",
  "Infrastructure",
  "Data",
  "AI",
  "Security",
  "Research",
  "Content",
  "Coordination",
]);
// Attribution values for optional user feedback records only; they never
// participate in dispatch or model policy.
const DIFFICULTIES = ["easy", "standard", "complex"];
const MODEL_CAPABILITIES_KEY = "aro-mgmt.modelCapabilities.v2";
const LEGACY_MODEL_CAPABILITIES_KEY = "aro-mgmt.modelCapabilities.v1";
const AGENT_CATALOG_KEY = "aro-mgmt.agentCatalog.v1";
const AGENT_CATALOG_CLASSIFIER_MODEL_KEY = "aro-mgmt.agentCatalogClassifierModel";
const AGENT_CATALOG_CLASSIFIER_PROMPT_KEY = "aro-mgmt.agentCatalogClassifierPrompt";
const AGENT_CATALOG_SHOW_ARO_KEY = "aro-mgmt.agentCatalog.showAro";
const AGENT_CLASSIFICATION_SCHEMA_VERSION = 2;
const AGENT_CLASSIFICATION_STATUSES = Object.freeze([
  "unknown",
  "ambiguous",
  "declared-verified",
  "human-verified",
  "auto-verified",
]);
const AGENT_CLASSIFICATION_VERIFIED_STATUSES = Object.freeze([
  "declared-verified",
  "human-verified",
  "auto-verified",
]);
const AGENT_CLASSIFICATION_METHODS = Object.freeze([
  "declared",
  "human",
  "auto",
]);
const AGENT_CLASSIFICATION_MIN_CONFIDENCE = 0.85;
const AGENT_CLASSIFICATION_MIN_MARGIN = 0.15;
const ROUTING_HISTORY_KEY = "aro-mgmt.routingHistory.v1";
const USER_FEEDBACK_KEY = "aro-mgmt.userFeedback.v1";
const JUDGE_VERDICTS_KEY = "aro-mgmt.judgeVerdicts.v1";
const JUDGE_VERDICTS_GLOBAL_KEY = "aro-mgmt.judgeVerdicts.global.v1";
const JUDGE_CONTEXT_KEY = "aro-mgmt.judgeContext.v1";
const DEFECT_CATEGORIES = [
  "evidence_gap",
  "quality_issue",
  "scope_violation",
  "contract_violation",
  "process_violation",
  "process_error",
  "security_issue",
  "performance_issue",
  "correctness_issue",
  "completeness_issue",
];
const SCOPE_VIOLATION_TYPES = [
  "read_only_violation",
  "write_without_permission",
  "unauthorized_tool_use",
  "out_of_scope_operation",
  "scope_expansion",
  "data_access_violation",
  "resource_modification",
];
const DEFECT_SEVERITIES = ["low", "medium", "high", "critical"];
const JUDGE_VERDICTS = ["approved", "needs_revision", "rejected", "needs_input"];
const JUDGE_PHASES = ["preflight", "final"];
const JUDGE_CAUSE_CLASSES = [
  "authorization",
  "safety_destructiveness",
  "scope",
  "evidence",
  "feasibility",
  "criteria",
  "plan_consistency",
];
const PLAN_ID_MAX_LENGTH = 200;
const PLAN_FINGERPRINT_HEX_LENGTH = 64;
const PLAN_LIFECYCLE_PURPOSES = ["planning", "preflight", "execution", "final"];
const DISPATCH_PURPOSES = PLAN_LIFECYCLE_PURPOSES;
const PLANNING_MODES = ["single", "competitive"];
const INVOCATION_RETURN_ATTESTATIONS = ["coordinator-attested"];
const JUDGE_CONFIDENCE_LEVELS = ["low", "medium", "high"];
const USER_FEEDBACK_CATEGORIES = [
  "model_answer",
  "agent_prompt",
  "tool",
  "process",
  "not_sure",
];
const FEEDBACK_ATTRIBUTION_STATES = ["confirmed", "corrected", "unknown"];
const MISSING_AGENT_REQUESTS_KEY = "aro-mgmt.missingAgentRequests.v1";
const MISSING_AGENT_REQUESTS_QUARANTINE_KEY =
  "aro-mgmt.missingAgentRequests.quarantine.v1";
const MISSING_AGENT_REQUESTS_SCHEMA_VERSION = 2;
const NO_RIGHT_FIT_TARGET_REPOSITORY = "UtopikPrompt/aro-agents-for-copilot";
const MISSING_AGENT_ISSUE_DRAFT_SCHEMA_VERSION = 1;
const MISSING_AGENT_ISSUE_DRAFT_FIELDS = Object.freeze([
  "schemaVersion",
  "title",
  "requestedTask",
  "suggestedRole",
  "requiredTools",
  "reason",
  "evidence",
]);
const MISSING_AGENT_REQUEST_STATES = [
  "review",
  "edited",
  "deferred",
  "suppressed",
  "reviewed",
  "routed",
  "duplicate",
  "dismissed",
];
const MISSING_AGENT_ISSUE_FIELDS = Object.freeze([
  "repo",
  "number",
  "url",
  "title",
  "creator",
  "marker",
  "linkageState",
  "issueState",
  "linkMethod",
  "lastCheckedAt",
  "lastUpdatedAt",
  "syncResult",
  "syncError",
]);
const MISSING_AGENT_ISSUE_SYNC_RESULTS = [
  "ok",
  "offline",
  "auth_required",
  "rate_limited",
  "not_found",
  "error",
];

function getAgentId(agentPath: string): string {
  return path.basename(agentPath.replace(/\\/g, "/"))
    .replace(/\.agent\.md$/i, "")
    .replace(/\.md$/i, "");
}

function getAgentFilename(agentPath: string): string {
  return path.basename(agentPath.replace(/\\/g, "/"));
}

function readAgentTextFileIfPresent(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch {
    return null;
  }
}

function readAgentDirectoryIfPresent(
  directory: string,
  options: { withFileTypes: true },
): fs.Dirent[] | null;
function readAgentDirectoryIfPresent(
  directory: string,
  options?: { encoding?: BufferEncoding; withFileTypes?: false },
): string[] | null;
function readAgentDirectoryIfPresent(
  directory: string,
  options?: { encoding?: BufferEncoding; withFileTypes?: boolean },
): fs.Dirent[] | string[] | null {
  try {
    if (options?.withFileTypes === true) {
      return fs.readdirSync(directory, { withFileTypes: true });
    }
    return options?.encoding
      ? fs.readdirSync(directory, { encoding: options.encoding })
      : fs.readdirSync(directory);
  } catch {
    return null;
  }
}

function getExtensionChatAgentContributions(packageJson: unknown): JsonRecord[] {
  if (!isHostRecord(packageJson)) return [];
  const contributes = packageJson?.contributes;
  const contributesRecord = isJsonRecord(contributes) ? contributes : null;
  const entries = [
    ...(Array.isArray(contributesRecord?.chatAgents) ? contributesRecord.chatAgents : []),
    ...(Array.isArray(contributesRecord?.chatParticipants) ? contributesRecord.chatParticipants : []),
  ];
  return entries.filter((entry): entry is JsonRecord =>
    isJsonRecord(entry)
    && typeof entry.path === "string"
    && entry.path.trim().length > 0);
}

function normalizeRuntimeInventoryAgent(value: unknown): RuntimeAgentInventoryAgent | null {
  if (!isJsonRecord(value)) return null;
  const runtimeAgentId = typeof value.runtimeAgentId === "string"
    ? value.runtimeAgentId.trim()
    : "";
  const runtimeAgentName = typeof value.runtimeAgentName === "string"
    ? value.runtimeAgentName.trim()
    : "";
  if (!/^vscode-agent-/i.test(runtimeAgentId)
    || !runtimeAgentName
    || value.exposed !== true) {
    return null;
  }
  return {
    runtimeAgentId,
    runtimeAgentName,
    exposed: true,
  };
}

function collectRuntimeAgentChoices(
  schema: unknown,
  result: RuntimeAgentInventoryAgent[] = [],
  seen: Set<object> = new Set(),
): RuntimeAgentInventoryAgent[] {
  if (!isJsonRecord(schema) || seen.has(schema)) return result;
  seen.add(schema);
  if (Array.isArray(schema.oneOf) || Array.isArray(schema.anyOf)) {
    const choices = [
      ...(Array.isArray(schema.oneOf) ? schema.oneOf : []),
      ...(Array.isArray(schema.anyOf) ? schema.anyOf : []),
    ];
    for (const choice of choices) {
      if (isJsonRecord(choice) && typeof choice.const === "string"
        && typeof choice.title === "string") {
        result.push({
          runtimeAgentId: choice.const,
          runtimeAgentName: choice.title,
          exposed: true,
        });
      }
    }
  }
  if (Array.isArray(schema.enum)) {
    for (const [index, value] of schema.enum.entries()) {
      if (typeof value === "string" && /^vscode-agent-/i.test(value)) {
        const enumName = Array.isArray(schema.enumNames)
          && typeof schema.enumNames[index] === "string"
          ? schema.enumNames[index]
          : typeof schema.title === "string"
            ? schema.title
            : value;
        result.push({
          runtimeAgentId: value,
          runtimeAgentName: enumName,
          exposed: true,
        });
      }
    }
  }
  for (const child of Object.values(schema)) {
    if (isJsonRecord(child)) {
      collectRuntimeAgentChoices(child, result, seen);
    }
  }
  return result;
}

function getLiveRuntimeAgentInventory(
  vscode: unknown,
  checkedAt: string = new Date().toISOString(),
): RuntimeAgentInventory {
  const agents: RuntimeAgentInventoryAgent[] = [];
  const lm = isHostRecord(vscode) && isHostRecord(vscode.lm)
    ? vscode.lm
    : null;
  const tools = lm && Array.isArray(lm.tools) ? lm.tools : [];
  for (const tool of tools) {
    for (const choice of collectRuntimeAgentChoices(tool?.inputSchema)) {
      const normalized = normalizeRuntimeInventoryAgent(choice);
      if (normalized) agents.push(normalized);
    }
  }
  const normalizedAgents = [...new Map(agents.map((agent) => [
    `${agent.runtimeAgentId}\0${agent.runtimeAgentName}`,
    agent,
  ])).values()];
  return {
    source: "language-model-agent-tool-schema",
    available: normalizedAgents.length > 0,
    checkedAt,
    agents: normalizedAgents,
  };
}

function createDiscoveredAgentIdentity(
  agent: JsonRecord | DiscoveredAgent,
  {
  runtimeId = null,
  providerQualifiedId = null,
  filePath = null,
  aliases = [],
}: {
  runtimeId?: string | null;
  providerQualifiedId?: string | null;
  filePath?: string | null;
  aliases?: string[];
} = {},
): DiscoveredAgent {
  const resolvedFilePath = typeof filePath === "string"
    ? filePath
    : typeof agent.filePath === "string"
      ? agent.filePath
      : null;
  const fileId = resolvedFilePath
    ? getAgentId(resolvedFilePath)
    : typeof agent.id === "string"
      ? agent.id
      : null;
  const filename = resolvedFilePath
    ? getAgentFilename(resolvedFilePath)
    : null;
  const canonicalId = typeof agent.id === "string" && agent.id
    ? agent.id
    : fileId;
  const canonicalName: string | null = typeof agent.name === "string" && agent.name.trim()
    ? agent.name.trim()
    : canonicalId ?? null;
  const identityAliases = [
    runtimeId,
    providerQualifiedId,
    ...aliases,
  ].filter((alias): alias is string =>
    typeof alias === "string" && alias.trim().length > 0);
  const identity: DiscoveredAgent = {
    ...agent,
    id: canonicalId,
    canonicalName,
  };
  if (canonicalId) identity.canonicalId = canonicalId;
  if (runtimeId) identity.runtimeId = runtimeId;
  if (fileId) identity.fileId = fileId;
  if (filename) identity.filename = filename;
  if (providerQualifiedId) identity.providerQualifiedId = providerQualifiedId;
  if (identityAliases.length) identity.aliases = [...new Set(identityAliases)];
  return identity;
}

function getCanonicalAgentIdentityKey(agent: unknown): string | null {
  if (!isJsonRecord(agent)) return null;
  const canonicalId = typeof agent.canonicalId === "string" && agent.canonicalId.trim()
    ? agent.canonicalId.trim()
    : typeof agent.id === "string" && agent.id.trim()
      ? agent.id.trim()
      : null;
  if (canonicalId) return `canonical:${canonicalId}`;
  const identity = typeof agent.runtimeId === "string" && agent.runtimeId.trim()
    ? agent.runtimeId.trim()
    : typeof agent.providerQualifiedId === "string" && agent.providerQualifiedId.trim()
      ? agent.providerQualifiedId.trim()
      : typeof agent.fileId === "string" && agent.fileId.trim()
        ? agent.fileId.trim()
        : typeof agent.filename === "string" && agent.filename.trim()
          ? agent.filename.trim()
          : null;
  return identity ? `identity:${identity}` : null;
}

function deduplicateAgentIdentityMatches(matches: unknown): DiscoveredAgent[] {
  if (!Array.isArray(matches)) return [];
  const deduplicated: DiscoveredAgent[] = [];
  const seen = new Set();
  for (const agent of matches) {
    if (!isJsonRecord(agent)) continue;
    const key = getCanonicalAgentIdentityKey(agent);
    if (key) {
      if (seen.has(key)) continue;
      seen.add(key);
    }
    deduplicated.push(agent);
  }
  return deduplicated;
}

function deduplicateAgentIdentities(agents: unknown): DiscoveredAgent[] {
  if (!Array.isArray(agents)) return [];
  const deduplicated: DiscoveredAgent[] = [];
  for (const agent of agents) recordDiscoveredAgent(deduplicated, agent);
  return deduplicated;
}

function getExactAgentIdentityMatches(
  agents: unknown,
  selector: unknown,
): DiscoveredAgent[] {
  if (typeof selector !== "string" || !Array.isArray(agents)) return [];
  const matches = agents.filter((agent): agent is DiscoveredAgent => isJsonRecord(agent)).filter((agent) => [
    agent?.id,
    agent?.canonicalId,
    agent?.runtimeId,
    agent?.fileId,
    agent?.filename,
    agent?.providerQualifiedId,
    ...(Array.isArray(agent?.aliases) ? agent.aliases : []),
  ].includes(selector));
  if (matches.length > 0) return deduplicateAgentIdentityMatches(matches);
  return deduplicateAgentIdentityMatches(agents.filter((agent): agent is DiscoveredAgent => isJsonRecord(agent)).filter((agent) =>
    agent?.name === selector || agent?.canonicalName === selector));
}

function resolveExactAgentIdentity(
  agents: unknown,
  selector: unknown,
): { status: "not-found" | "exact" | "ambiguous"; matches: JsonRecord[] } {
  const matches = getExactAgentIdentityMatches(agents, selector);
  return {
    status: matches.length === 0
      ? "not-found"
      : matches.length === 1
        ? "exact"
        : "ambiguous",
    matches,
  };
}

function isApprovedDispatchAliasMatch(
  candidateAgentId: unknown,
  candidate: unknown,
): boolean {
  if (typeof candidateAgentId !== "string" || !isJsonRecord(candidate)) return false;
  const compactCandidate = String(candidateAgentId ?? "")
    .toLowerCase()
    .replace(/[^a-z0-9]/g, "");
  return (
    (candidateAgentId === "code-review"
      && candidate?.canonicalId === "SpecificationAndCodeReviewer")
    || ((candidateAgentId === "SpecificationAndCodeReviewer"
      || candidateAgentId === "Aro · Specification and Code Reviewer"
      || candidateAgentId === "Specification and Code Reviewer"
      || compactCandidate === "arospecificationandcodereviewer"
      || compactCandidate === "specificationandcodereviewer")
      && candidate?.canonicalId === "SpecificationAndCodeReviewer")
    || (candidateAgentId === "general-purpose"
      && candidate?.canonicalId === "GeneralCodingSpecialist")
    || ((candidateAgentId === "Generalist"
      || candidateAgentId === "Aro · Generalist")
      && candidate?.canonicalId === "Generalist")
    || ((compactCandidate === "arogeneralist"
      || compactCandidate === "generalist")
      && candidate?.canonicalId === "Generalist")
    || (compactCandidate === "aropreflightjudge"
      && candidate?.canonicalId === "PreflightJudge")
    || (compactCandidate === "aroqualityjudge"
      && candidate?.canonicalId === "QualityJudge")
  );
}

function evaluateCompetitiveCandidateGate(candidates: unknown): {
  eligible: boolean;
  candidates: Array<{ id: string; name: string }>;
  reason: string;
} {
  if (!Array.isArray(candidates)) {
    return { eligible: false, candidates: [], reason: "candidate-list-unavailable" };
  }
  const distinct: Array<{ id: string; name: string }> = [];
  const seenIds = new Set();
  const seenNames = new Set();
  for (const candidate of candidates) {
    if (!isJsonRecord(candidate)) continue;
    if (candidate?.runtimeExposed !== true) continue;
    const id = typeof candidate.canonicalId === "string" && candidate.canonicalId.trim()
      ? candidate.canonicalId.trim()
      : typeof candidate.id === "string" && candidate.id.trim()
        ? candidate.id.trim()
        : null;
    const name = typeof candidate.canonicalName === "string"
      && candidate.canonicalName.trim()
      ? candidate.canonicalName.trim()
      : typeof candidate.name === "string" && candidate.name.trim()
        ? candidate.name.trim()
        : null;
    if (id === "Aro"
      || id === "PreflightJudge"
      || id === "QualityJudge") continue;
    if (!id || !name) continue;
    const normalizedName = name.toLowerCase().replace(/[^a-z0-9]/g, "");
    if (!normalizedName || seenIds.has(id) || seenNames.has(normalizedName)) continue;
    seenIds.add(id);
    seenNames.add(normalizedName);
    distinct.push({ id, name });
  }
  return {
    eligible: distinct.length >= 2,
    candidates: distinct,
    reason: distinct.length >= 2
      ? "two-distinct-exposed-candidates"
      : "fewer-than-two-distinct-exposed-candidates",
  };
}

function normalizeAgentClassificationRecord(value: unknown): AgentClassificationRecord | null {
  if (!isJsonRecord(value)) return null;
  const statusValue = typeof value.status === "string" ? value.status : "";
  const status = AGENT_CLASSIFICATION_STATUSES.includes(statusValue)
    ? statusValue
    : "unknown";
  const methodValue = typeof value.method === "string" ? value.method : "";
  const method = AGENT_CLASSIFICATION_METHODS.includes(methodValue)
    ? methodValue
    : null;
  const domainValue = typeof value.domain === "string" ? value.domain : "";
  const domain = MODEL_POLICY_DOMAINS.includes(domainValue) ? domainValue : null;
  const confidence = typeof value.confidence === "number"
    && Number.isFinite(value.confidence)
    && value.confidence >= 0
    && value.confidence <= 1
    ? value.confidence
    : null;
  const text = (candidate: unknown, maxLength = 2000): string | null =>
    typeof candidate === "string" && candidate.trim()
    && candidate.trim().length <= maxLength
      ? candidate.trim()
      : null;
  const evidence = text(value.evidence);
  const reason = text(value.reason);
  const normalizedSource = text(value.source, 300);
  const source = status === "human-verified"
    ? "user"
    : status === "declared-verified"
      ? "frontmatter"
      : status === "auto-verified"
        ? "automatic"
        : normalizedSource;
  const sourceFingerprint = text(value.sourceFingerprint, 128);
  const classifierFingerprint = text(value.classifierFingerprint, 128);
  const notificationFingerprint = text(value.notificationFingerprint, 300);
  const updatedAtRaw = typeof value.updatedAt === "string" ? value.updatedAt : "";
  const updatedAt = !updatedAtRaw || Number.isNaN(Date.parse(updatedAtRaw))
    ? null
    : new Date(updatedAtRaw).toISOString();
  const verified = AGENT_CLASSIFICATION_VERIFIED_STATUSES.includes(status);
  if (verified && (!domain || !method)) return null;
  const setLastBy = status === "human-verified"
    ? "user"
    : status === "auto-verified"
      ? "aro"
      : null;
  return {
    schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
    status,
    ...(setLastBy ? { setLastBy } : {}),
    ...(domain ? { domain } : {}),
    ...(method ? { method } : {}),
    ...(source ? { source } : {}),
    ...(confidence !== null ? { confidence } : {}),
    ...(typeof value.margin === "number" && Number.isFinite(value.margin)
      && value.margin >= 0 && value.margin <= 1 ? { margin: value.margin } : {}),
    ...(evidence ? { evidence } : {}),
    ...(reason ? { reason } : {}),
    ...(sourceFingerprint ? { sourceFingerprint } : {}),
    ...(classifierFingerprint ? { classifierFingerprint } : {}),
    ...(notificationFingerprint ? { notificationFingerprint } : {}),
    ...(updatedAt ? { updatedAt } : {}),
  };
}

function isVerifiedAgentClassification(value: unknown): boolean {
  const record = normalizeAgentClassificationRecord(value);
  return Boolean(
    record
    && AGENT_CLASSIFICATION_VERIFIED_STATUSES.includes(record.status)
    && typeof record.domain === "string"
    && MODEL_POLICY_DOMAINS.includes(record.domain)
    && (record.status !== "auto-verified"
      || ((record.confidence ?? 0) >= AGENT_CLASSIFICATION_MIN_CONFIDENCE
        && (record.margin ?? 0) >= AGENT_CLASSIFICATION_MIN_MARGIN)),
  );
}

function resolveAgentClassification({
  catalogEntry = null,
  declaredDomain = null,
  sourceFingerprint = null,
  classifierFingerprint = null,
}: {
  catalogEntry?: { classification?: unknown } | null;
  declaredDomain?: unknown;
  sourceFingerprint?: string | null;
  classifierFingerprint?: string | null;
} = {}): AgentClassificationRecord | null {
  const declared = resolveModelPolicyDomain(declaredDomain);
  if (declared) {
    return normalizeAgentClassificationRecord({
      schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
      status: "declared-verified",
      method: "declared",
      domain: declared,
      source: "frontmatter",
      ...(sourceFingerprint ? { sourceFingerprint } : {}),
    });
  }
  const human = normalizeAgentClassificationRecord(catalogEntry?.classification);
  if (human?.status === "human-verified") return human;
  const automatic = normalizeAgentClassificationRecord(catalogEntry?.classification);
  if (automatic?.status === "auto-verified"
    && (!sourceFingerprint || automatic.sourceFingerprint === sourceFingerprint)
    && (!classifierFingerprint
      || automatic.classifierFingerprint === classifierFingerprint)) {
    return automatic;
  }
  return normalizeAgentClassificationRecord(
    automatic?.status === "ambiguous"
      ? automatic
      : { status: "unknown" },
  );
}

function evaluateAgentRouteTools(input: unknown): {
  valid: boolean;
  fullyCovered: boolean;
  declarationKnown: boolean;
  declaredTools: string[] | null;
  requiredTools: string[];
  matchedTools: string[];
  missingTools: string[];
  reason: string;
} {
  const MAX_TOOLS = 100;
  const MAX_TOOL_LENGTH = 300;
  const invalid = {
    valid: false,
    fullyCovered: false,
    declarationKnown: false,
    declaredTools: null,
    requiredTools: [],
    matchedTools: [],
    missingTools: [],
    reason: "invalid-input",
  };
  if (!isJsonRecord(input)) return { ...invalid };

  const normalizeToolList = (
    tools: unknown,
    { allowNull = false }: { allowNull?: boolean } = {},
  ): string[] | null | undefined => {
    if (tools === null && allowNull) return null;
    if (!Array.isArray(tools) || tools.length > MAX_TOOLS) return undefined;
    const normalized: string[] = [];
    const seen = new Set();
    for (const tool of tools) {
      if (typeof tool !== "string" || tool.length > MAX_TOOL_LENGTH) {
        return undefined;
      }
      const normalizedTool = tool.trim();
      if (!normalizedTool) continue;
      if (seen.has(normalizedTool)) continue;
      seen.add(normalizedTool);
      normalized.push(normalizedTool);
    }
    return normalized;
  };

  const declaredTools = normalizeToolList(input.declaredTools, { allowNull: true });
  const requiredInput = input.requiredTools ?? [];
  const requiredTools = normalizeToolList(requiredInput);
  if (declaredTools === undefined
    || requiredTools === undefined
    || requiredTools === null) return { ...invalid };

  const declarationCovers = (declaration: string, requirement: string): boolean => {
    if (declaration === "*") return true;
    if (declaration === requirement) return true;
    if (!declaration.endsWith("/*")) return false;
    const declarationPrefix = declaration.slice(0, -1);
    if (requirement.startsWith(declarationPrefix)) return true;
    return false;
  };

  const matchedTools: string[] = [];
  const missingTools: string[] = [];
  for (const requirement of requiredTools) {
    if (declaredTools?.some((declaration) =>
      declarationCovers(declaration, requirement))) {
      matchedTools.push(requirement);
    } else {
      missingTools.push(requirement);
    }
  }

  return {
    valid: true,
    fullyCovered: declaredTools !== null && missingTools.length === 0,
    declarationKnown: declaredTools !== null,
    declaredTools,
    requiredTools,
    matchedTools,
    missingTools,
    reason: declaredTools === null ? "unknown-declaration" : "evaluated",
  };
}

const DISPATCH_COORDINATOR_KEY = "aro-mgmt.dispatchCoordinator.v1";
const DISPATCH_COMPLETION_TYPES = ["routing", "judge"];

function normalizeDispatchText(value: unknown, maxLength = 300): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maxLength ? normalized : null;
}

function normalizePlanId(value: unknown): string | null {
  return normalizeDispatchText(value, PLAN_ID_MAX_LENGTH);
}

function normalizePlanFingerprint(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const normalized = value.trim().toLowerCase();
  return /^[a-f0-9]{64}$/.test(normalized) ? normalized : null;
}

function normalizeWorkerResultHash(value: unknown): string | null {
  return normalizePlanFingerprint(value);
}

function normalizePlanReference(value: unknown): { planId: string; planFingerprint: string } | null {
  if (!isJsonRecord(value)) return null;
  const planId = normalizePlanId(value.planId);
  const planFingerprint = normalizePlanFingerprint(value.planFingerprint);
  return planId && planFingerprint ? { planId, planFingerprint } : null;
}

function normalizeDispatchPurpose(value: unknown): string | null {
  return typeof value === "string" && DISPATCH_PURPOSES.includes(value) ? value : null;
}

function normalizePlanningMode(value: unknown): string | null {
  return typeof value === "string" && PLANNING_MODES.includes(value) ? value : null;
}

function normalizeInvocationReturnAttestation(value: unknown): string | null {
  return typeof value === "string" && INVOCATION_RETURN_ATTESTATIONS.includes(value) ? value : null;
}

function normalizeCauseClasses(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > JUDGE_CAUSE_CLASSES.length) return null;
  const normalized = [...new Set(value.filter((entry): entry is string => typeof entry === "string"))];
  if (normalized.length !== value.length) return null;
  return normalized.every((entry: string) => JUDGE_CAUSE_CLASSES.includes(entry))
    ? normalized
    : null;
}

function normalizeModelCapabilityEvidence(value: unknown): Array<{ vendor: string; modelId: string; domain: string; evidence: string }> | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 20) return null;
  const normalized: Array<{ vendor: string; modelId: string; domain: string; evidence: string }> = [];
  for (const entry of value) {
    if (!isJsonRecord(entry)
      || Object.keys(entry).some((key) =>
        !["vendor", "modelId", "domain", "evidence"].includes(key))) {
      return null;
    }
    const vendor = normalizeDispatchText(entry.vendor);
    const modelId = normalizeDispatchText(entry.modelId);
    const domain = resolveModelPolicyDomain(entry.domain);
    const evidence = normalizeDispatchText(entry.evidence, 1000);
    if (!vendor || !modelId || !domain || !evidence) return null;
    normalized.push({ vendor, modelId, domain, evidence });
  }
  return normalized;
}

function normalizeDispatchRequiredTools(value: unknown): string[] | null {
  if (!Array.isArray(value) || value.length > 100) return null;
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    const tool = normalizeDispatchText(entry);
    if (!tool) return null;
    if (seen.has(tool)) continue;
    seen.add(tool);
    normalized.push(tool);
  }
  return normalized.sort();
}

function normalizeDispatchExcludedModels(value: unknown): ModelIdentity[] | null {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    const vendor = normalizeDispatchText(entry?.vendor)?.toLowerCase();
    const id = normalizeDispatchText(entry?.id);
    if (!vendor || !id) return null;
    const key = `${vendor}\u0000${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push({ vendor, id });
  }
  return normalized.sort((left, right) =>
    `${left.vendor}/${left.id}`.localeCompare(`${right.vendor}/${right.id}`));
}

function normalizeDispatchRuntimeAttestation(value: unknown): RuntimeAgentInventoryAgent & { source: string } | undefined | null {
  if (value === undefined) return undefined;
  if (!isJsonRecord(value)) return null;
  const allowed = new Set([
    "runtimeAgentId",
    "runtimeAgentName",
    "exposed",
    "source",
  ]);
  if (Object.keys(value).some((key) => !allowed.has(key))) return null;
  const runtimeAgentId = normalizeDispatchText(value.runtimeAgentId);
  const runtimeAgentName = normalizeDispatchText(value.runtimeAgentName);
  const source = normalizeDispatchText(value.source);
  if (value.exposed !== true || !runtimeAgentId || !runtimeAgentName
    || !source) {
    return null;
  }
  return {
    runtimeAgentId,
    runtimeAgentName,
    exposed: true,
    source,
  };
}

function normalizeDispatchPrepareInput(input: unknown): JsonRecord | null {
  if (!isJsonRecord(input)) return null;
  const allowed = new Set([
    "dispatchKey",
    "candidateAgentId",
    "candidateAgentName",
    "runtimeAttestation",
    "domain",
    "complexity",
    "requiredTools",
    "excludeModels",
    "reviewPhase",
    "purpose",
    "planningMode",
    "planId",
    "planFingerprint",
    "preflightApprovalRequestId",
    "workerCompletionRequestId",
    "workerResultHash",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) return null;
  const dispatchKey = normalizeDispatchText(input.dispatchKey);
  const candidateAgentId = normalizeDispatchText(input.candidateAgentId);
  const candidateAgentName = normalizeDispatchText(input.candidateAgentName);
  const runtimeAttestation = normalizeDispatchRuntimeAttestation(
    input.runtimeAttestation,
  );
  const domain = resolveModelPolicyDomain(input.domain);
  const complexity = normalizeComplexity(input.complexity);
  const requiredTools = input.requiredTools === undefined
    ? []
    : normalizeDispatchRequiredTools(input.requiredTools);
  const excludeModels = normalizeDispatchExcludedModels(input.excludeModels);
  const purpose = input.purpose === undefined
    ? "planning"
    : normalizeDispatchPurpose(input.purpose);
  const reviewPhase = input.reviewPhase === undefined
    ? purpose === "preflight" || purpose === "final"
      ? purpose
      : undefined
    : purpose === "planning"
      && typeof input.reviewPhase === "string"
      && ["not-applicable", "not-required"].includes(input.reviewPhase)
      ? undefined
    : typeof input.reviewPhase === "string"
      && ["preflight", "final"].includes(input.reviewPhase)
      ? input.reviewPhase
      : null;
  const reviewPhaseMatchesPurpose = purpose === "planning"
    ? reviewPhase === undefined
    : purpose === "preflight"
      ? reviewPhase === "preflight"
      : purpose === "execution"
        ? reviewPhase === undefined || reviewPhase === "preflight"
        : purpose === "final"
          ? reviewPhase === "final"
          : false;
  const planningMode = input.planningMode === undefined
    ? "single"
    : normalizePlanningMode(input.planningMode);
  const planId = input.planId === undefined ? undefined : normalizePlanId(input.planId);
  const planFingerprint = input.planFingerprint === undefined
    ? undefined
    : normalizePlanFingerprint(input.planFingerprint);
  const preflightApprovalRequestId = input.preflightApprovalRequestId === undefined
    ? undefined
    : normalizeDispatchText(input.preflightApprovalRequestId);
  const workerCompletionRequestId = input.workerCompletionRequestId === undefined
    ? undefined
    : normalizeDispatchText(input.workerCompletionRequestId);
  const workerResultHash = input.workerResultHash === undefined
    ? undefined
    : normalizeWorkerResultHash(input.workerResultHash);
  if (!dispatchKey || !candidateAgentId || !candidateAgentName || !domain
    || !complexity || requiredTools === null || excludeModels === null
    || runtimeAttestation === null
    || reviewPhase === null || !reviewPhaseMatchesPurpose || !purpose || !planningMode
    || planId === null || planFingerprint === null
    || preflightApprovalRequestId === null || workerCompletionRequestId === null
    || workerResultHash === null) {
    return null;
  }
  return {
    dispatchKey,
    candidateAgentId,
    candidateAgentName,
    ...(runtimeAttestation ? { runtimeAttestation } : {}),
    domain,
    complexity,
    requiredTools,
    ...(excludeModels.length ? { excludeModels } : {}),
    ...(reviewPhase ? { reviewPhase } : {}),
    purpose,
    planningMode,
    ...(planId ? { planId } : {}),
    ...(planFingerprint ? { planFingerprint } : {}),
    ...(preflightApprovalRequestId ? { preflightApprovalRequestId } : {}),
    ...(workerCompletionRequestId ? { workerCompletionRequestId } : {}),
    ...(workerResultHash ? { workerResultHash } : {}),
  };
}

function stableJsonFingerprint(value: unknown): string {
  return crypto.createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function createDispatchRequestId(preparedInput: unknown): string {
  return `aro-dispatch-${stableJsonFingerprint(preparedInput).slice(0, 32)}`;
}

function normalizeDispatchCoordinatorStore(value: unknown): {
  schemaVersion: number;
  preparations: JsonRecord;
  completions: JsonRecord;
} {
  const store = isJsonRecord(value)
    ? value
    : null;
  const preparations = store?.preparations
    && typeof store.preparations === "object"
    && !Array.isArray(store.preparations)
    ? { ...store.preparations }
    : {};
  const completions = store?.completions
    && typeof store.completions === "object"
    && !Array.isArray(store.completions)
    ? { ...store.completions }
    : {};
  return { schemaVersion: 2, preparations, completions };
}

function parseAgentName(source: unknown, fallbackName: unknown): string {
  if (typeof source !== "string") return getAgentFallbackName(fallbackName);
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const nameLine = frontmatter?.match(/^name:\s*(.*?)\s*$/m)?.[1];
  if (typeof nameLine !== "string") return getAgentFallbackName(fallbackName);
  const candidate = nameLine.trim().replace(/^["']|["']$/g, "").trim();
  return candidate || getAgentFallbackName(fallbackName);
}

function getAgentDisplayName(name: unknown, id: unknown): string {
  if (typeof name === "string" && name.trim()) return name.trim();
  if (typeof id === "string" && id.trim()) return id.trim();
  return "Unknown agent";
}

function getAgentFallbackName(fallbackName: unknown): string {
  return typeof fallbackName === "string" && fallbackName.trim()
    ? fallbackName.trim()
    : "Unknown agent";
}

function normalizeModelCandidate(candidate: unknown): ModelCandidate | null {
  if (!isJsonRecord(candidate)) {
    return null;
  }
  if (
    !candidate
    || typeof candidate.id !== "string"
    || !candidate.id.trim()
    || typeof candidate.vendor !== "string"
    || !candidate.vendor.trim()
  ) {
    return null;
  }
  return {
    ...candidate,
    id: candidate.id.trim(),
    vendor: candidate.vendor.trim().toLowerCase(),
    name: typeof candidate.name === "string" ? candidate.name : candidate.id.trim(),
  };
}

function normalizeDisabledModels(value: unknown): ModelIdentity[] {
  if (!Array.isArray(value)) return [];
  const models = new Map<string, ModelIdentity>();
  for (const candidate of value) {
    const normalized = normalizeModelCandidate(candidate);
    if (normalized) {
      models.set(`${normalized.vendor}/${normalized.id}`, {
        id: normalized.id,
        vendor: normalized.vendor,
      });
    }
  }
  return [...models.values()];
}

function normalizeCandidateOrders(value: unknown): Record<string, ModelIdentity[]> {
  if (!isJsonRecord(value)) return {};
  const orders: Record<string, ModelIdentity[]> = {};
  for (const domain of MODEL_POLICY_DOMAINS) {
    const candidates: ModelIdentity[] = [];
    const seen = new Set();
    for (const entry of Array.isArray(value[domain]) ? value[domain] : []) {
      if (!isJsonRecord(entry)
        || typeof entry.vendor !== "string" || !entry.vendor.trim()
        || typeof entry.id !== "string" || !entry.id.trim()) continue;
      const candidate = {
        vendor: entry.vendor.trim().toLowerCase(),
        id: entry.id.trim(),
      };
      const key = `${candidate.vendor}\u0000${candidate.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(candidate);
    }
    if (candidates.length) orders[domain] = candidates;
  }
  return orders;
}

function isModelEnabled(
  model: unknown,
  disabledModels: unknown = [],
): boolean {
  if (!Array.isArray(disabledModels)) return true;
  if (!isJsonRecord(model)) return false;
  return !disabledModels.some((candidate) =>
    isJsonRecord(candidate)
    && typeof candidate.id === "string"
    && typeof candidate.vendor === "string"
    && typeof model.id === "string"
    && typeof model.vendor === "string"
    && candidate.id === model.id
    && candidate.vendor.trim().toLowerCase() === model.vendor.trim().toLowerCase(),
  );
}

function groupModelsByProvider(models: unknown): Array<{ name: string; members: ModelCandidate[] }> {
  const groups = new Map<string, ModelCandidate[]>();
  for (const model of Array.isArray(models) ? models : []) {
    if (!isJsonRecord(model)) continue;
    const normalized = normalizeModelCandidate(model);
    if (!normalized) continue;
    const provider = typeof model?.vendor === "string" && model.vendor.trim()
      ? model.vendor.trim()
      : "Other / Unknown provider";
    if (!groups.has(provider)) groups.set(provider, []);
    groups.get(provider)?.push(normalized);
  }
  return [...groups.entries()]
    .sort(([left], [right]) => left.localeCompare(right))
    .map(([name, members]) => ({
      name,
      members: members.slice().sort((left, right) =>
        String(left?.name ?? left?.id ?? "").localeCompare(
          String(right?.name ?? right?.id ?? ""),
        ),
      ),
    }));
}

function normalizeModelCandidateList(value: unknown): ModelCandidate[] {
  const entries = Array.isArray(value) ? value : [value];
  const candidates: ModelCandidate[] = [];
  const seen = new Set();
  for (const entry of entries) {
    const candidate = normalizeModelCandidate(entry);
    if (!candidate) continue;
    const key = `${candidate.vendor}\u0000${candidate.id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    candidates.push(candidate);
  }
  return candidates;
}

function normalizeWorkspaceModelPolicy(value: unknown): WorkspaceModelPolicy {
  const source: JsonRecord = isJsonRecord(value)
    ? value
    : {};
  const migrated = migrateLegacyWorkspacePolicy(source);
  const policy: JsonRecord = isJsonRecord(migrated) ? migrated : {};
  return {
    version: POLICY_SCHEMA_VERSION,
    ...(typeof policy.enabled === "boolean" ? { enabled: policy.enabled } : {}),
    mode: normalizeModelPolicyMode(policy.mode) ?? "auto",
    disabledModels: policy.disabledModels === undefined || policy.disabledModels === null
      ? null
      : normalizeDisabledModels(policy.disabledModels),
    candidateOrder: normalizeCandidateOrders(policy.candidateOrder),
  };
}

function normalizeModelPolicy(value: unknown): ModelPolicy {
  const policy: JsonRecord = isJsonRecord(value) ? value : {};
  return {
    ...(typeof policy.enabled === "boolean" ? { enabled: policy.enabled } : {}),
    mode: normalizeModelPolicyMode(policy.mode),
    disabledModels: normalizeDisabledModels(policy.disabledModels),
    modes: normalizeModelPolicyModes(policy.modes),
    candidateOrder: normalizeCandidateOrders(policy.candidateOrder),
    workspacePolicy: policy.workspacePolicy
      ? normalizeWorkspaceModelPolicy(policy.workspacePolicy)
      : null,
  };
}

function isModelPolicyEnabled(policy: unknown): boolean {
  const normalized = normalizeModelPolicy(policy);
  return normalized.workspacePolicy?.enabled ?? normalized.enabled ?? true;
}

function resolveModelPolicy(policy: unknown, target: unknown): { source: "none"; configured: false } {
  return { source: "none", configured: false };
}

function resolveModelCandidatePool(policy: unknown, target: unknown): { source: "none"; configured: false } {
  return resolveModelPolicy(policy, target);
}

function effectiveDisabledModels(
  policy: unknown,
  workspacePolicy: unknown,
): ModelIdentity[] {
  const global = normalizeModelPolicy(policy).disabledModels;
  const workspace = isJsonRecord(workspacePolicy)
    ? normalizeWorkspaceModelPolicy(workspacePolicy)
    : normalizeModelPolicy(policy).workspacePolicy;
  if (!workspace || !Array.isArray(workspace.disabledModels)) return global;
  return normalizeDisabledModels([...global, ...workspace.disabledModels]);
}

function effectiveCandidateOrder(
  policy: unknown,
  workspacePolicy: unknown,
  domain: unknown,
): ModelIdentity[] {
  const normalized = normalizeModelPolicy(policy);
  if (typeof domain !== "string") return [];
  const workspace = isJsonRecord(workspacePolicy)
    ? normalizeWorkspaceModelPolicy(workspacePolicy)
    : normalized.workspacePolicy;
  if (workspace) {
    const normalizedWorkspace = normalizeWorkspaceModelPolicy(workspace);
    if (Object.hasOwn(normalizedWorkspace.candidateOrder, domain)) {
      return (normalizedWorkspace.candidateOrder[domain] ?? []).map(({ vendor, id }) => ({
        vendor,
        id,
      }));
    }
  }
  return (normalized.candidateOrder[domain] ?? []).map(({ vendor, id }) => ({
    vendor,
    id,
  }));
}

function resolveEffectiveEligibleModels({
  policy,
  workspacePolicy,
  detectedModels = [],
}: {
  policy: unknown;
  workspacePolicy: unknown;
  detectedModels?: unknown[];
}): unknown[] {
  const disabled = effectiveDisabledModels(policy, workspacePolicy);
  return detectedModels.filter((model) => isModelEnabled(model, disabled));
}

function modelCapabilityKey(capability: { vendor: string; id: string; domain?: string }): string {
  return `${capability.vendor}/${capability.id}|${capability.domain}`;
}

function normalizeModelCapabilities(value: unknown): Array<{ id: string; vendor: string; domain: string }> {
  if (!Array.isArray(value)) return [];
  const normalized: Array<{ id: string; vendor: string; domain: string }> = [];
  const seen = new Set();
  for (const entry of value) {
    if (!isJsonRecord(entry)
      || typeof entry.id !== "string" || !entry.id.trim()
      || typeof entry.vendor !== "string" || !entry.vendor.trim()
      || typeof entry.domain !== "string"
      || !MODEL_POLICY_DOMAINS.includes(entry.domain)) continue;
    const capability = {
      id: entry.id.trim(),
      vendor: entry.vendor.trim(),
      domain: entry.domain,
    };
    const key = modelCapabilityKey(capability);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(capability);
  }
  return normalized;
}

function validateModelCapability(
  capability: unknown,
  {
  models = [],
  domains = [],
  existing = [],
}: {
  models?: unknown[];
  domains?: readonly unknown[];
  existing?: unknown[];
} = {},
): JsonRecord {
  const candidate: JsonRecord = isJsonRecord(capability) ? capability : {};
  if (typeof candidate.id !== "string" || !candidate.id.trim()
    || typeof candidate.vendor !== "string" || !candidate.vendor.trim()) {
    return { valid: false, reason: "Choose a detected model with provider metadata." };
  }
  if (!models.some((model) =>
    isJsonRecord(model)
    && model.id === candidate.id
    && model.vendor === candidate.vendor,
  )) {
    return { valid: false, reason: "The selected model ID is not in the current inventory." };
  }
  if (typeof candidate.domain !== "string"
    || !MODEL_POLICY_DOMAINS.includes(candidate.domain)
    || !domains.includes(candidate.domain)) {
    return { valid: false, reason: "Choose an existing model-policy domain." };
  }
  const normalized = {
    id: candidate.id,
    vendor: candidate.vendor,
    domain: candidate.domain,
  };
  if (normalizeModelCapabilities(existing).some((entry) =>
    modelCapabilityKey(entry) === modelCapabilityKey(normalized),
  )) {
    return { valid: false, reason: "This model capability already exists." };
  }
  return { valid: true, capability: normalized };
}

// Adds or removes one exact model/domain assignment. Adding requires a model in
// `models` and treats an existing assignment as a silent no-op. Removing is
// key-only, so stale entries absent from `models` can be removed. Entries that
// fail normalization are dropped, matching normalizeModelCapabilities.
function changeModelCapabilityDomain({
  action,
  model,
  domain,
  existing = [],
  models = [],
  domains = MODEL_POLICY_DOMAINS,
}: {
  action?: unknown;
  model?: unknown;
  domain?: unknown;
  existing?: unknown[];
  models?: unknown[];
  domains?: readonly unknown[];
} = {}): JsonRecord {
  if (action !== "add" && action !== "remove") {
    return { valid: false, reason: "Unknown capability action." };
  }
  if (typeof domain !== "string"
    || !MODEL_POLICY_DOMAINS.includes(domain)
    || !domains.includes(domain)) {
    return { valid: false, reason: "Choose an existing model-policy domain." };
  }
  if (!isJsonRecord(model)
    || typeof model.id !== "string" || !model.id.trim()
    || typeof model.vendor !== "string" || !model.vendor.trim()) {
    return { valid: false, reason: "Choose a detected model with provider metadata." };
  }
  const current = normalizeModelCapabilities(existing);
  const target = { id: model.id, vendor: model.vendor, domain };
  const targetKey = modelCapabilityKey(target);
  const present = current.some((entry) => modelCapabilityKey(entry) === targetKey);
  if (action === "remove") {
    return {
      valid: true,
      changed: present,
      capabilities: current.filter((entry) => modelCapabilityKey(entry) !== targetKey),
    };
  }
  if (present) return { valid: true, changed: false, capabilities: current };
  const result = validateModelCapability(target, { models, domains, existing: current });
  if (!result.valid) return result;
  return { valid: true, changed: true, capabilities: [...current, result.capability] };
}

function normalizeModelPolicyMode(value: unknown): string | null {
  return typeof value === "string" && MODEL_POLICY_MODES.includes(value) ? value : null;
}

function normalizeModelPolicyModes(value: unknown): {
  system: string | null;
  domains: Record<string, never>;
} {
  const modes: JsonRecord = isJsonRecord(value) ? value : {};
  return {
    system: normalizeModelPolicyMode(modes.system),
    domains: {},
  };
}

function resolveModelPolicyMode(
  modes: unknown,
  target: unknown,
): { source: "system" | "default"; mode: string } {
  const normalized = normalizeModelPolicyModes(modes);
  if (normalized.system) return { source: "system", mode: normalized.system };
  return { source: "default", mode: "auto" };
}

function resolveModelPolicyDomain(requestedDomain: unknown): string | null {
  return typeof requestedDomain === "string" && MODEL_POLICY_DOMAINS.includes(requestedDomain)
    ? requestedDomain
    : null;
}

function finiteCost(value: unknown): number | null {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

type CostDimension = "input" | "output" | "cacheRead" | "cacheWrite" | "longContext";

interface CostEntry {
  value: number | null;
  unit: string | null;
}

function findLiveCostEntry(model: unknown, dimension: CostDimension): CostEntry {
  if (!isJsonRecord(model)) return { value: null, unit: null };
  const patterns: Record<CostDimension, RegExp> = {
    input: /^(input(?:cost|credits)?|costinput|prompt(?:cost|credits)?|prompttokens?)$/i,
    output: /^(output(?:cost|credits)?|costoutput|completion(?:cost|credits)?|completiontokens?)$/i,
    cacheRead: /^(cache(?:read|input)(?:cost|credits)?|cachedinput(?:cost|credits)?|inputcache(?:cost|credits)?)$/i,
    cacheWrite: /^(cache(?:write|creation)(?:cost|credits)?|cachecreation(?:cost|credits)?|cachedoutput(?:cost|credits)?|cacheoutput(?:cost|credits)?)$/i,
    longContext: /^(long(?:[-_ ]?)context(?:cost|credits|input)?|longcontext(?:cost|credits)?|context(?:1m|window)(?:cost|credits)?)$/i,
  };
  const containerNames = new Set([
    "cost", "costs", "pricing", "price", "prices", "billing",
    "modelcost", "modelcosts", "modelpricing", "tokenpricing",
    "costprofile", "costsprofile",
  ]);

  function visit(value: unknown, depth: number): CostEntry {
    if (!isJsonRecord(value) || depth > 4) {
      return { value: null, unit: null };
    }
    for (const [key, candidate] of Object.entries(value)) {
      if (isJsonRecord(candidate)) {
        const normalizedKey = String(key).replace(/[^a-z0-9]/gi, "").toLowerCase();
        if (containerNames.has(normalizedKey)) {
          const found = visit(candidate, depth + 1);
          if (found.value !== null) return found;
        }
        if (patterns[dimension].test(String(key))) {
          const nested = finiteCost(candidate.value ?? candidate.credits ?? candidate.amount ?? candidate.cost);
          if (nested !== null) {
            return {
              value: nested,
              unit: typeof candidate.unit === "string" && candidate.unit.trim()
                ? candidate.unit.trim().toLowerCase()
                : typeof candidate.per === "string" && candidate.per.trim()
                  ? `per-${candidate.per.trim().toLowerCase()}`
                  : "credits-per-1m-tokens",
            };
          }
        }
        continue;
      }
      if (patterns[dimension].test(String(key))) {
        const found = finiteCost(candidate);
        if (found !== null) {
          return { value: found, unit: "credits-per-1m-tokens" };
        }
      }
    }
    return { value: null, unit: null };
  }

  return visit(model, 0);
}

interface ModelCostProfile {
  input: number | null;
  output: number | null;
  cacheRead: number | null;
  cacheWrite: number | null;
  longContext: number | null;
  comparisonEntries: Record<CostDimension, CostEntry>;
}

function resolveModelCostProfile(model: unknown): ModelCostProfile {
  const entries: Record<CostDimension, CostEntry> = {
    input: findLiveCostEntry(model, "input"),
    output: findLiveCostEntry(model, "output"),
    cacheRead: findLiveCostEntry(model, "cacheRead"),
    cacheWrite: findLiveCostEntry(model, "cacheWrite"),
    longContext: findLiveCostEntry(model, "longContext"),
  };
  const profile: ModelCostProfile = {
    input: entries.input.value,
    output: entries.output.value,
    cacheRead: entries.cacheRead.value,
    cacheWrite: entries.cacheWrite.value,
    longContext: entries.longContext.value,
    comparisonEntries: entries,
  };

  Object.defineProperties(profile, {
    inputCost: { value: profile.input, enumerable: false },
    outputCost: { value: profile.output, enumerable: false },
    cacheReadCost: { value: profile.cacheRead, enumerable: false },
    cacheWriteCost: { value: profile.cacheWrite, enumerable: false },
    longContextCost: { value: profile.longContext, enumerable: false },
    comparisonEntries: { value: entries, enumerable: false },
  });
  return profile;
}

function parseCapabilityCreditBounds(
  minRaw: unknown,
  maxRaw: unknown,
  options: { minBadInput?: boolean; maxBadInput?: boolean } = {},
): CreditBounds {
  const minText = typeof minRaw === "string" ? minRaw.trim()
    : minRaw === undefined || minRaw === null ? "" : String(minRaw);
  const maxText = typeof maxRaw === "string" ? maxRaw.trim()
    : maxRaw === undefined || maxRaw === null ? "" : String(maxRaw);
  const parse = (
    text: string,
    badInput: boolean,
    label: string,
  ): { active: boolean; value: number | null; error: string } => {
    if (badInput || text && (!text.match(/^(?:\d+(?:\.\d*)?|\.\d+)(?:e[+-]?\d+)?$/i)
      || !Number.isFinite(Number(text)) || Number(text) < 0)) {
      return {
        active: Boolean(text) || Boolean(badInput),
        value: null,
        error: `Enter a valid non-negative ${label} credits value, or reset the credit filters.`,
      };
    }
    return {
      active: Boolean(text),
      value: text ? Number(text) : null,
      error: "",
    };
  };
  const min = parse(minText, Boolean(options.minBadInput), "Min");
  const max = parse(maxText, Boolean(options.maxBadInput), "Max");
  const error = min.active && max.active
    && min.value !== null && max.value !== null
    && min.value > max.value
    ? "Min credits must be less than or equal to Max credits. Correct either value or reset the credit filters."
    : "";
  if (min.error || max.error) {
    return {
      active: min.active || max.active,
      min: min.value,
      max: max.value,
      error: min.error || max.error,
    };
  }
  return { active: min.active || max.active, min: min.value, max: max.value, error };
}

function matchesCapabilityCreditBounds(
  input: unknown,
  output: unknown,
  bounds: CreditBounds | null | undefined,
  basis: "input" | "output" = "input",
): boolean {
  if (!bounds?.active) return true;
  if (bounds.error) return false;
  if (basis !== "input" && basis !== "output") return false;
  const selected = basis === "input" ? input : output;
  if (typeof selected !== "number" || !Number.isFinite(selected) || selected < 0) return false;
  return (bounds.min === null || selected >= bounds.min)
    && (bounds.max === null || selected <= bounds.max);
}

function normalizeCapabilityFilterSelections(value: unknown): string[] {
  const values = Array.isArray(value) ? value : typeof value === "string" && value ? [value] : [];
  return [...new Set(values
    .filter((entry) => typeof entry === "string")
    .map((entry) => entry.trim())
    .filter(Boolean))];
}

function matchesCapabilityFacets(capabilities: unknown, domains: unknown): boolean {
  const selectedDomains = normalizeCapabilityFilterSelections(domains);
  if (!selectedDomains.length) return true;
  if (!Array.isArray(capabilities)) return false;
  return capabilities.some((capability) =>
    isJsonRecord(capability)
    && typeof capability.domain === "string"
    && selectedDomains.includes(capability.domain));
}

// Input plus output credits per 1M tokens, or null when either is unknown.
function modelCredits(model: unknown): number | null {
  const { input, output } = resolveModelCostProfile(model).comparisonEntries;
  if (input.value === null
    || output.value === null
    || input.unit !== "credits-per-1m-tokens"
    || output.unit !== "credits-per-1m-tokens") {
    return null;
  }
  return input.value + output.value;
}

function compareByCredits(left: ModelCandidate, right: ModelCandidate): number {
  return (left.credits ?? Infinity) === (right.credits ?? Infinity)
    ? String(left.name ?? left.id).localeCompare(String(right.name ?? right.id))
      || left.vendor.localeCompare(right.vendor)
      || left.id.localeCompare(right.id)
    : (left.credits ?? Infinity) - (right.credits ?? Infinity);
}

// Aro-managed order: supported learned quality, comparable benchmark evidence,
// and finally credits. Every supplied model remains a candidate unless fresh
// low-quality evidence automatically excludes it.
function orderRoutingCandidates({
  models = [],
  domain = "",
  complexity = null,
  evaluationRecords = [],
  qualityEvidence,
  candidateOrder = [],
  now = new Date(),
}: {
  models?: unknown[];
  domain?: string;
  complexity?: ComplexityProfile | null;
  evaluationRecords?: DomainEvaluationRecord[];
  qualityEvidence?: unknown;
  candidateOrder?: unknown[];
  now?: Date;
}): {
  basis: string;
  comparableCount: number;
  candidates: RoutingCandidate[];
  excluded: RoutingCandidate[];
} {
  const store = normalizeEvidenceStore(qualityEvidence);
  const normalizedModels = models
    .map((model) => normalizeModelCandidate(model))
    .filter((model): model is ModelCandidate => model !== null);
  const keyOf = (model: ModelCandidate): string => `${model.vendor}\u0000${model.id}`;
  const configuredPositions = new Map(
    normalizeModelCandidateList(candidateOrder).map((candidate, index) => [
      keyOf(candidate),
      index,
    ]),
  );
  const configuredOrder = (left: ModelCandidate, right: ModelCandidate): number => {
    const leftPosition = configuredPositions.get(keyOf(left));
    const rightPosition = configuredPositions.get(keyOf(right));
    if (leftPosition !== undefined && rightPosition !== undefined) {
      return leftPosition - rightPosition;
    }
    if (leftPosition !== undefined) return -1;
    if (rightPosition !== undefined) return 1;
    return 0;
  };
  const configuredThenCredits = (left: ModelCandidate, right: ModelCandidate): number =>
    configuredOrder(left, right) || compareByCredits(left, right);
  const configuredModels = normalizedModels
    .map((model, index) => ({ model, index }))
    .sort((left, right) => configuredOrder(left.model, right.model)
      || left.index - right.index)
    .map(({ model }) => model);
  const benchmark = rankDomainCandidates({
    candidates: configuredModels, domain, records: evaluationRecords, now,
  });
  const excluded: RoutingCandidate[] = [];
  const available = new Map<string, RoutingCandidate>();
  for (const entry of benchmark.candidates) {
    const key = keyOf(entry);
    const learnedQuality = summarizeModelQuality(store, entry, domain, complexity, now);
    const candidate = { ...entry, credits: modelCredits(entry), learnedQuality };
    if (learnedQuality.exclusion === "auto") {
      excluded.push({
        ...candidate,
        reason: "excluded-low-quality",
      });
      continue;
    }
    available.set(key, candidate);
  }
  const ordered: Array<RoutingCandidate & { rankReason: string }> = [];
  const take = (key: string, rankReason: string): void => {
    const candidate = available.get(key);
    if (!candidate) return;
    available.delete(key);
    ordered.push({ ...candidate, rankReason });
  };
  [...available.values()]
    .filter((candidate) => {
      const learned = isJsonRecord(candidate.learnedQuality) ? candidate.learnedQuality : null;
      return Boolean(learned?.support);
    })
    .sort((left, right) => {
      const leftLearned = isJsonRecord(left.learnedQuality) ? left.learnedQuality : null;
      const rightLearned = isJsonRecord(right.learnedQuality) ? right.learnedQuality : null;
      const leftQuality = typeof leftLearned?.quality === "number" ? leftLearned.quality : 0;
      const rightQuality = typeof rightLearned?.quality === "number" ? rightLearned.quality : 0;
      return rightQuality - leftQuality || configuredThenCredits(left, right);
    })
    .forEach((candidate) => {
      const learned = isJsonRecord(candidate.learnedQuality)
        ? candidate.learnedQuality
        : null;
      take(keyOf(candidate), `learned-${String(learned?.support ?? "")}`);
    });
  const supplemental = rankDomainCandidates({
    candidates: [...available.values()].sort(configuredThenCredits),
    domain,
    records: evaluationRecords,
    now,
  });
  if (supplemental.basis === "evidence") {
    for (const candidate of supplemental.candidates) {
      if (candidate.evidenceState === "current") take(keyOf(candidate), "evidence");
    }
  }
  [...available.values()].sort(configuredThenCredits)
    .forEach((candidate) => take(
      keyOf(candidate),
      configuredPositions.has(keyOf(candidate)) ? "configured" : "credits",
    ));
  const candidates = ordered.map((candidate, index) => ({
    ...candidate,
    rank: index + 1,
    rankOf: ordered.length,
  }));
  return {
    basis: candidates[0]?.rankReason ?? "none",
    comparableCount: benchmark.comparableCount,
    candidates,
    excluded,
  };
}

// Auto-managed recommendation for a domain.
function recommendDomainModel({
  eligibleModels = [],
  evaluationRecords = [],
  domain = "",
  complexity = null,
  qualityEvidence,
  candidateOrder = [],
  now = new Date(),
}: {
  eligibleModels?: unknown[];
  evaluationRecords?: DomainEvaluationRecord[];
  domain?: string;
  complexity?: ComplexityProfile | null;
  qualityEvidence?: unknown;
  candidateOrder?: unknown[];
  now?: Date;
}): JsonRecord {
  const ranking = orderRoutingCandidates({
    models: eligibleModels,
    domain,
    complexity,
    evaluationRecords,
    qualityEvidence,
    candidateOrder,
    now,
  });
  const recommended = ranking.candidates[0] ?? null;
  return {
    recommended,
    mode: recommended ? "auto" : "none",
    rankBasis: ranking.basis,
    comparableCount: ranking.comparableCount,
    candidates: ranking.candidates,
    excluded: ranking.excluded,
  };
}

function resolveEffectiveModelAssignment({
  policy,
  target,
  evaluationRecords = [],
  qualityEvidence,
  eligibleModels: detectedModels = [],
  now = new Date(),
}: {
  policy: unknown;
  target: unknown;
  evaluationRecords?: DomainEvaluationRecord[];
  qualityEvidence?: unknown;
  eligibleModels?: unknown[];
  now?: Date;
}): JsonRecord {
  const normalized = normalizeModelPolicy(policy);
  const targetRecord: JsonRecord = isJsonRecord(target) ? target : {};
  const workspaceScope = targetRecord.workspacePolicy ?? normalized.workspacePolicy;
  const disabledModels = effectiveDisabledModels(normalized, workspaceScope);
  const eligibleModels = resolveEffectiveEligibleModels({
    policy: normalized,
    workspacePolicy: workspaceScope,
    detectedModels,
  });
  const domain = typeof targetRecord.domain === "string" ? targetRecord.domain : "";
  const candidateOrder = effectiveCandidateOrder(
    normalized,
    workspaceScope,
    domain,
  );
  const ranking = orderRoutingCandidates({
    models: eligibleModels.filter((model) => isModelEnabled(model, disabledModels)),
    domain,
    complexity: targetRecord.complexity && typeof targetRecord.complexity === "object"
      ? normalizeComplexity(targetRecord.complexity)
      : null,
    evaluationRecords,
    qualityEvidence,
    candidateOrder,
    now,
  });
  if (!ranking.candidates.length) {
    return {
      source: "none",
      configured: false,
      eligible: false,
      candidates: [],
      excluded: ranking.excluded,
      reason: "No eligible model is available for the current policy.",
    };
  }
  const source = "auto";
  return {
    ...ranking.candidates[0],
    source,
    configured: false,
    eligible: true,
    candidates: ranking.candidates,
    excluded: ranking.excluded,
    rankBasis: ranking.basis,
  };
}

function modelRoutingPresentationState({
  inventoryStatus = "unknown",
  matrixEnabled = true,
  candidateCount = 0,
  eligibleCandidateCount = 0,
  disabled = false,
  liveDetected = false,
  modelRoutable = false,
  executionProven = false,
}: {
  inventoryStatus?: string;
  matrixEnabled?: boolean;
  candidateCount?: number;
  eligibleCandidateCount?: number;
  disabled?: boolean;
  liveDetected?: boolean;
  modelRoutable?: boolean;
  executionProven?: boolean;
} = {}): JsonRecord {
  const inventory = inventoryStatus === "loaded" || inventoryStatus === "cached-fresh"
    ? {
      code: "live-verified",
      label: "Live inventory accepted",
    }
    : inventoryStatus === "pending"
      ? { code: "pending", label: "Live inventory pending" }
      : inventoryStatus === "error" || inventoryStatus === "rejected"
        ? { code: "rejected", label: "Live inventory rejected" }
        : inventoryStatus === "loading"
          ? { code: "loading", label: "Loading live inventory" }
        : { code: "unavailable", label: "Live inventory unavailable" };
  let route;
  if (!matrixEnabled) {
    route = { code: "matrix-disabled", label: "Routing Matrix disabled" };
  } else if (disabled) {
    route = { code: "disabled", label: "Disabled by policy" };
  } else if (candidateCount === 0) {
    route = { code: "no-candidate", label: "No modeled candidate" };
  } else if (eligibleCandidateCount === 0) {
    route = { code: "no-eligible-candidate", label: "No eligible candidate" };
  } else if (liveDetected) {
    route = { code: "live-routable", label: "Live-inventory routable" };
  } else if (modelRoutable) {
    route = { code: "fallback-routable", label: "Configured fallback routable" };
  } else {
    route = { code: "unresolved", label: "Routing eligibility unresolved" };
  }
  return {
    inventory,
    route,
    identity: {
      liveVerified: liveDetected && inventory.code === "live-verified",
      executionProven,
      label: executionProven
        ? liveDetected && inventory.code === "live-verified"
          ? "Execution-proven and live-detected"
          : "Execution-proven; current live identity not established"
        : liveDetected && inventory.code === "live-verified"
          ? "Live-detected; execution not proven"
          : "Current live identity not established",
    },
  };
}

function createChatFacingModelPolicyResult(value: unknown = {}): JsonRecord {
  const input: JsonRecord = isJsonRecord(value) ? value : {};
  const candidates: unknown[] = Array.isArray(input.candidates) ? input.candidates : [];
  const selected = candidates[0];
  const selectedRecord = isJsonRecord(selected) ? selected : null;
  const compactCandidate = selectedRecord ? {
    vendor: selectedRecord.vendor,
    id: selectedRecord.id,
    name: selectedRecord.name,
    modelArgument: selectedRecord.modelArgument,
    eligible: selectedRecord.eligible !== false,
  } : null;
  const result: JsonRecord = {};
  for (const key of [
    "domain",
    "configured",
    "eligible",
    "disabled",
    "inventoryStatus",
    "inventoryCheckedAt",
    "inventoryAgeMs",
    "inventoryState",
    "pending",
    "lateAllowed",
    "rejected",
    "reason",
    "source",
    "modelId",
    "vendor",
    "modelName",
    "modelArgument",
    "rankBasis",
    "selectionLabel",
    "selectionReason",
    "selectionMatrixApplied",
    "selectionMode",
    "selectionDegraded",
    "requestedModelVerified",
    "resolvedModelVerified",
  ]) {
    if (input[key] !== undefined) result[key] = input[key];
  }
  result.candidateCount = candidates.length;
  result.moreCandidatesAvailable = input.moreCandidatesAvailable === true
    || candidates.length > 1;
  if (compactCandidate) result.candidates = [compactCandidate];
  else result.candidates = [];
  if (Array.isArray(input.candidateDiagnostics) && input.candidateDiagnostics.length) {
    result.diagnostics = {
      candidateDiagnosticCount: input.candidateDiagnostics.length,
    };
  }
  if (Array.isArray(input.excludedModels) && input.excludedModels.length) {
    result.diagnostics = {
      ...(isJsonRecord(result.diagnostics) ? result.diagnostics : {}),
      excludedModelCount: input.excludedModels.length,
    };
  }
  return result;
}

function runtimeStatusPresentation(presentation: unknown = {}): JsonRecord {
  const input: JsonRecord = isJsonRecord(presentation) ? presentation : {};
  const inventory: JsonRecord = isJsonRecord(input.inventory) ? input.inventory : {};
  const route: JsonRecord = isJsonRecord(input.route) ? input.route : {};
  const identity: JsonRecord = isJsonRecord(input.identity) ? input.identity : {};

  if (route.code === "matrix-disabled" || route.code === "disabled") {
    return { code: "disabled", tone: "disabled", label: route.code === "matrix-disabled" ? "Disabled · Routing Matrix disabled" : "Disabled · Disabled by policy" };
  }
  if (inventory.code === "loading" || inventory.code === "pending") {
    return { code: "pending", tone: "pending", label: inventory.label };
  }
  if (inventory.code === "rejected") {
    return { code: "error", tone: "error", label: "Error · Live inventory rejected" };
  }
  if (route.code === "live-routable" || identity.liveVerified) {
    return { code: "live", tone: "live", label: "Live · Live-inventory routable" };
  }
  if (route.code === "fallback-routable") {
    return { code: "degraded", tone: "degraded", label: "Degraded · Configured fallback routable" };
  }
  if (identity.executionProven) {
    return { code: "live", tone: "live", label: "Live · Execution proven" };
  }
  if (route.code === "no-candidate" || route.code === "no-eligible-candidate" || route.code === "unresolved") {
    return { code: "unknown", tone: "unknown", label: "Unknown · " + String(route.label ?? "") };
  }
  return { code: "unknown", tone: "unknown", label: "Unknown · Live inventory unavailable" };
}

function resolveConfiguredMatrixAssignment({
  policy,
  target,
  capabilities = [],
  evaluationRecords = [],
  qualityEvidence,
  excludeModels = [],
  now = new Date(),
}: {
  policy: unknown;
  target: unknown;
  capabilities?: unknown[];
  evaluationRecords?: DomainEvaluationRecord[];
  qualityEvidence?: unknown;
  excludeModels?: unknown[];
  now?: Date;
}): JsonRecord {
  const excluded = new Set((Array.isArray(excludeModels) ? excludeModels : [])
    .map((model) => {
      const record = isJsonRecord(model) ? model : null;
      return `${typeof record?.vendor === "string"
        ? record.vendor.trim().toLowerCase()
        : ""}\u0000${typeof record?.id === "string" ? record.id.trim() : ""}`;
    }));
  const normalized = normalizeModelPolicy(policy);
  // Without live inventory, only identities already known locally can be named.
  const knownModels = normalizeModelCandidateList([
    ...normalizeModelCapabilities(capabilities).map(({ id, vendor }) => ({ id, vendor })),
  ]).filter((candidate) => !excluded.has(`${candidate.vendor}\u0000${candidate.id}`));
  if (knownModels.length) {
    const resolved = resolveEffectiveModelAssignment({
      policy: normalized,
      target,
      evaluationRecords,
      qualityEvidence,
      eligibleModels: knownModels,
      now,
    });
    if (resolved.eligible) return resolved;
  }
  return {
    source: "none",
    configured: false,
    eligible: false,
    candidates: [],
    reason: "No fallback matrix candidate is eligible for this task.",
  };
}

function resolveDispatchModelAttribution({
  policy,
  modelArgument,
}: {
  policy?: unknown;
  modelArgument?: unknown;
} = {}): JsonRecord {
  const policyRecord = isJsonRecord(policy) ? policy : null;
  if (typeof modelArgument !== "string" || !modelArgument
    || typeof policyRecord?.modelId !== "string" || !policyRecord.modelId
    || typeof policyRecord?.vendor !== "string" || !policyRecord.vendor) {
    return {
      requestedModelVerified: false,
      resolvedModelVerified: false,
    };
  }
  const requestedModelVerified = policyRecord.requestedModelVerified !== false
    && (typeof policyRecord.selectionMode !== "string"
      || !["configured-matrix", "capability-matrix"].includes(policyRecord.selectionMode));
  return {
    requestedModelId: policyRecord.modelId,
    requestedModelVendor: policyRecord.vendor,
    requestedModelArgument: modelArgument,
    requestedModelVerified,
    ...(requestedModelVerified
      ? { requestedModelVerifiedId: policyRecord.modelId }
      : {}),
    resolvedModelVerified: false,
  };
}

function sanitizeMissingAgentTextDetailed(
  value: unknown,
  maxLength = 1000,
): { text: string; redactions: string[] } {
  let text = typeof value === "string" ? value : "";
  text = text
    .replace(/\0/g, " ")
    .replace(/\r?\n/g, " ")
    .replace(/[\t ]+/g, " ")
    .trim();
  const redactions = new Set<string>();

  if (/-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/i.test(text)) {
    redactions.add("[REDACTED:SECRET]");
  }
  text = text.replace(
    /-----BEGIN (?:RSA |EC |OPENSSH )?PRIVATE KEY-----[\s\S]*?-----END (?:RSA |EC |OPENSSH )?PRIVATE KEY-----/gi,
    "[REDACTED:SECRET]",
  );

  if (/```[\s\S]*```|^diff --git\b|\b(?:source diff|full prompt|raw prompt)\b/i.test(text)) {
    redactions.add("[REDACTED:CONTENT]");
  }
  text = text
    .replace(/```[\s\S]*```/g, "[REDACTED:CONTENT]")
    .replace(/^diff --git\b[\s\S]*$/gi, "[REDACTED:CONTENT]")
    .replace(/\b(?:full prompt|raw prompt)\s*[:=].*$/gi, "[REDACTED:CONTENT]");

  if (/\b(?:gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{10,})\b/i.test(text)
    || /\bbearer\s+[A-Za-z0-9._~+/=-]+\b/i.test(text)
    || /\b(?:authorization|cookie|password|passwd|pwd|secret|token|api[-_ ]?key)\s*[:=]\s*[^\s,;]+/i.test(text)) {
    redactions.add("[REDACTED:SECRET]");
  }
  text = text
    .replace(/\b(?:gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{10,})\b/gi,
      "[REDACTED:SECRET]")
    .replace(/\bbearer\s+[A-Za-z0-9._~+/=-]+\b/gi, "Bearer [REDACTED:SECRET]")
    .replace(/\b(?:authorization|cookie|password|passwd|pwd|secret|token|api[-_ ]?key)\s*[:=]\s*[^\s,;]+/gi,
      (match) => {
        const separator = match.match(/\b(?:authorization|cookie|password|passwd|pwd|secret|token|api[-_ ]?key)\b/i)?.[0]
          ?? "secret";
        return `${separator}=[REDACTED:SECRET]`;
      });

  if (/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/i.test(text)) {
    redactions.add("[REDACTED:PERSON]");
  }
  text = text.replace(/[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}/gi,
    "[REDACTED:PERSON]");

  if (/\b(?:[A-Z]:[\\/]|\/(?:Users|home|workspace|workspaces|tmp|var|mnt)\/)[^\s,;)\]}]+/i.test(text)
    || /(?:^|[\s])(?:[.]{0,2}\/)?(?:src|test|tests|scripts|docs|\.github|resources|agents)\/[^\s,;)\]}]+/i.test(text)) {
    redactions.add("[REDACTED:PATH]");
  }
  text = text
    .replace(/\b[A-Z]:[\\/][^\s,;)\]}]+/gi, "[REDACTED:PATH]")
    .replace(/\b\/(?:Users|home|workspace|workspaces|tmp|var|mnt)\/[^\s,;)\]}]+/gi,
      "[REDACTED:PATH]")
    .replace(/\b(?:[.]{0,2}\/)?(?:src|test|tests|scripts|docs|\.github|resources|agents)\/[^\s,;)\]}]+/gi,
      "[REDACTED:PATH]");

  if (/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/.test(text)) {
    redactions.add("[REDACTED:PERSON]");
  }
  text = text.replace(/\b(?:\+?1[-.\s]?)?\(?\d{3}\)?[-.\s]\d{3}[-.\s]\d{4}\b/g,
    "[REDACTED:PERSON]");

  text = text.replace(/https?:\/\/[^@\s]+:[^@\s]+@[^\s]+/gi,
    "https://[REDACTED:SECRET]");
  text = text.replace(/\s+/g, " ").trim();
  if (Number.isInteger(maxLength) && maxLength > 0 && text.length > maxLength) {
    text = `${text.slice(0, Math.max(0, maxLength - 1)).trim()}…`;
  }
  return { text, redactions: [...redactions] };
}

function sanitizeMissingAgentText(value: unknown, maxLength = 1000): string {
  return sanitizeMissingAgentTextDetailed(value, maxLength).text;
}

function detectMissingAgentRedactions(value: unknown): string[] {
  return sanitizeMissingAgentTextDetailed(value, 100000).redactions;
}

function normalizeMissingAgentTaskCategory(value: unknown): string {
  const text = sanitizeMissingAgentText(value, 500).toLowerCase();
  if (!text) return "general";
  if (/react|vite|vs code|webview|ui|front[- ]?end|popup|widget/.test(text)) return "ui";
  if (/routing|model policy|candidate pool|routing matrix/.test(text)) return "routing";
  if (/github|issue|pull request|project/.test(text)) return "github";
  if (/test|lint|coverage|validation/.test(text)) return "testing";
  if (/security|identity|auth/.test(text)) return "security";
  if (/database|sql|orm|migration/.test(text)) return "database";
  if (/api|backend|graphql|trpc|express|fastapi|spring/.test(text)) return "backend";
  if (/agent|specialist|worker|delegat|capability/.test(text)) return "agent-routing";
  return "general";
}

function normalizeMissingAgentCapabilityGap(value: unknown): string {
  const text = sanitizeMissingAgentText(value, 300).toLowerCase();
  if (!text) return "unverified-capability-gap";
  if (/tool|runtime|coverage/.test(text)) return "missing-tool-coverage";
  if (/authorization|permission|approval/.test(text)) return "missing-authorization";
  if (/agent|specialist|worker|role/.test(text)) return "missing-agent-role";
  if (/route|routing|policy/.test(text)) return "routing-gap";
  return "capability-gap";
}

function normalizeMissingAgentRole(value: unknown): string {
  const role = sanitizeMissingAgentText(value, 300)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return role || "missing-specialist";
}

function createMissingAgentDedupKey(
  input: unknown,
  reason?: unknown,
  suggestedRole?: unknown,
): string {
  const payload: JsonRecord = isJsonRecord(input)
    ? input
    : {
      requestedTask: typeof input === "string" ? input : "",
      reason,
      suggestedRole,
    };
  const category = normalizeMissingAgentTaskCategory(
    payload.requestedTask ?? payload.requested_task ?? "",
  );
  const gap = normalizeMissingAgentCapabilityGap(
    payload.reason ?? payload.capabilityGap ?? "",
  );
  const role = normalizeMissingAgentRole(
    payload.suggestedRole ?? payload.suggested_role ?? "",
  );
  const digest = crypto.createHash("sha256")
    .update(JSON.stringify([category, gap, role]))
    .digest("hex")
    .slice(0, 16);
  return `nmr-${digest}`;
}

function normalizePrivacySafeMissingAgentDedupKey(
  value: unknown,
  fallbackParts: unknown,
): string {
  if (typeof value === "string") {
    const trimmed = value.trim();
    if (trimmed
      && trimmed.length <= 300
      && !/[\/\\@]/.test(trimmed)
      && !/\b(?:gh[pousr]_[A-Za-z0-9]+|github_pat_[A-Za-z0-9_]+|sk-[A-Za-z0-9_-]{10,})\b/i.test(trimmed)
      && !detectMissingAgentRedactions(trimmed).length) {
      return trimmed;
    }
  }
  return createMissingAgentDedupKey(fallbackParts);
}

function normalizeMissingAgentNameList(value: unknown): string[] {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value
    .filter((entry) => typeof entry === "string")
    .map((entry) => sanitizeMissingAgentText(entry, 100))
    .filter((entry) => {
      if (!entry || seen.has(entry)) return false;
      seen.add(entry);
      return true;
    })
    .slice(0, 30);
}

function normalizeMissingAgentStatus(value: unknown): string | null {
  return typeof value === "string" && MISSING_AGENT_REQUEST_STATES.includes(value)
    ? value
    : null;
}

function normalizeMissingAgentTimestamp(value: unknown, fallback: unknown): string | null {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return value;
  return typeof fallback === "string" ? fallback : null;
}

function normalizeMissingAgentIssue(value: unknown): MissingAgentIssue | null {
  const issue: JsonRecord | null = isJsonRecord(value) ? value : null;
  if (!issue) return null;
  const keys = Object.keys(issue);
  if (keys.length !== MISSING_AGENT_ISSUE_FIELDS.length
    || !MISSING_AGENT_ISSUE_FIELDS.every((field) => Object.hasOwn(issue, field))) {
    return null;
  }
  if (issue.repo !== NO_RIGHT_FIT_TARGET_REPOSITORY) return null;
  const rawUrl = typeof issue.url === "string" ? issue.url : "";
  let url = "";
  try {
    const parsed = new URL(rawUrl);
    if (parsed.protocol === "https:"
      && parsed.hostname === "github.com"
      && parsed.username === ""
      && parsed.password === ""
      && parsed.search === ""
      && parsed.hash === ""
      && /^\/UtopikPrompt\/aro-agents-for-copilot\/issues\/[1-9]\d*$/.test(parsed.pathname)) {
      url = `https://github.com${parsed.pathname}`;
    }
  } catch {
    url = "";
  }
  if (!url) return null;
  if (typeof issue.number !== "number" || !Number.isInteger(issue.number) || issue.number <= 0) return null;
  const number = issue.number;
  const urlNumber = Number.parseInt(url.match(/\/issues\/(\d+)$/)?.[1] ?? "", 10);
  if (number !== urlNumber) return null;
  const title = typeof issue.title === "string"
    ? issue.title.replace(/[\u0000-\u001f\u007f]/g, "").trim().slice(0, 300)
    : "";
  const creator = normalizeGitHubCreatorLogin(issue.creator);
  const marker = normalizeMissingAgentRequestMarker(issue.marker);
  if (!title || !creator || !marker) return null;
  if (issue.linkageState !== "linked"
    || typeof issue.issueState !== "string"
    || typeof issue.linkMethod !== "string"
    || typeof issue.syncResult !== "string"
    || !["open", "closed"].includes(issue.issueState)
    || !["marker_search", "pasted_link"].includes(issue.linkMethod)
    || !MISSING_AGENT_ISSUE_SYNC_RESULTS.includes(issue.syncResult)) return null;
  const lastCheckedAt = normalizeMissingAgentTimestamp(issue.lastCheckedAt, null);
  const lastUpdatedAt = normalizeMissingAgentTimestamp(issue.lastUpdatedAt, null);
  if (!lastCheckedAt || !lastUpdatedAt) return null;
  const syncError = typeof issue.syncError === "string"
    ? sanitizeMissingAgentText(issue.syncError, 300)
    : "";
  const issueState: "open" | "closed" = issue.issueState === "closed" ? "closed" : "open";
  const linkMethod: "marker_search" | "pasted_link" =
    issue.linkMethod === "pasted_link" ? "pasted_link" : "marker_search";
  return {
    repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
    number,
    url,
    title,
    creator,
    marker,
    linkageState: "linked",
    issueState,
    linkMethod,
    lastCheckedAt,
    lastUpdatedAt,
    syncResult: issue.syncResult,
    syncError,
  };
}

function normalizeGitHubCreatorLogin(value: unknown): string {
  const login = typeof value === "string" ? value.trim() : "";
  return /^(?!-)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(login)
    && !login.includes("--")
    ? login
    : "";
}

function normalizeCanonicalGitHubIssueUrl(value: unknown): { url: string; number: number; repo: string } | null {
  if (typeof value !== "string" || value.trim() !== value) return null;
  const number = Number.parseInt(
    value.match(
      /^https:\/\/github\.com\/UtopikPrompt\/aro-agents-for-copilot\/issues\/([1-9]\d*)$/,
    )?.[1] ?? "",
    10,
  );
  return Number.isInteger(number) && number > 0
    ? { url: value, number, repo: NO_RIGHT_FIT_TARGET_REPOSITORY }
    : null;
}

async function readGitHubJson(
  url: string,
  fetchImpl: typeof fetch | undefined,
  accessToken = "",
): Promise<
  | { ok: true; result: "ok"; data: unknown }
  | { ok: false; result: "offline" | "auth_required" | "rate_limited" | "not_found" | "error"; error: string }
> {
  if (typeof fetchImpl !== "function") {
    return { ok: false, result: "offline", error: "GitHub is unavailable." };
  }
  let response;
  try {
    response = await fetchImpl(url, {
      method: "GET",
      headers: {
        Accept: "application/vnd.github+json",
        ...(accessToken ? { Authorization: `Bearer ${accessToken}` } : {}),
        "User-Agent": "aro-mgmt-for-copilot",
        "X-GitHub-Api-Version": "2022-11-28",
      },
    });
  } catch {
    return { ok: false, result: "offline", error: "GitHub could not be reached. The prior link is unchanged." };
  }
  if (response?.ok) {
    try {
      return { ok: true, result: "ok", data: await response.json() };
    } catch {
      return { ok: false, result: "error", error: "GitHub returned an unreadable response." };
    }
  }
  const status = Number(response?.status);
  if (status === 401) {
    return { ok: false, result: "auth_required", error: "GitHub sign-in is required. The prior link is unchanged." };
  }
  if (status === 404) {
    return { ok: false, result: "not_found", error: "The GitHub issue was not found. The prior link is unchanged." };
  }
  if (status === 403 || status === 429) {
    return { ok: false, result: "rate_limited", error: "GitHub rate-limited this check. Try later." };
  }
  return { ok: false, result: "error", error: "GitHub could not complete this check. The prior link is unchanged." };
}

async function searchGitHubIssueCandidatesByMarker(
  record: unknown,
  fetchImpl: typeof fetch | undefined,
  accessToken = "",
) {
  const marker = getMissingAgentRequestMarker(record);
  if (!marker) return { ok: false, candidates: [], result: "error", error: "The request marker is invalid." };
  const query = `repo:${NO_RIGHT_FIT_TARGET_REPOSITORY} is:issue in:body "${marker}"`;
  const response = await readGitHubJson(
    `https://api.github.com/search/issues?q=${encodeURIComponent(query)}&per_page=50`,
    fetchImpl,
    accessToken,
  );
  if (!response.ok) return { ...response, candidates: [] };
  const data = isJsonRecord(response.data) ? response.data : null;
  const candidates = Array.isArray(data?.items)
    ? data.items
      .map((candidate) => matchGitHubIssueCandidate(candidate, record))
      .filter((candidate): candidate is MissingAgentIssue => candidate !== null)
    : [];
  return { ok: true, result: "ok", candidates, error: "" };
}

async function getGitHubIssueByNumber(
  number: unknown,
  fetchImpl: typeof fetch | undefined,
  accessToken = "",
) {
  if (typeof number !== "number" || !Number.isInteger(number) || number <= 0) {
    return { ok: false, result: "error", error: "The issue number is invalid." };
  }
  return readGitHubJson(
    `https://api.github.com/repos/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/${number}`,
    fetchImpl,
    accessToken,
  );
}

function createMissingAgentRequestId() {
  return `nmr-${crypto.randomUUID()}`;
}

function normalizeMissingAgentRequestId(value: unknown): string {
  return typeof value === "string"
    && /^nmr-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
    ? value
    : "";
}

function normalizeMissingAgentRequestMarker(value: unknown): string {
  if (typeof value !== "string") return "";
  const match = value.match(/^<!-- aro-request: (.+) -->$/);
  if (!match) return "";
  const requestId = match[1];
  return normalizeMissingAgentRequestId(requestId)
    ? `<!-- aro-request: ${requestId} -->`
    : "";
}

function getMissingAgentRequestMarker(record: unknown): string {
  const recordObject = isJsonRecord(record) ? record : null;
  const requestId = normalizeMissingAgentRequestId(recordObject?.id);
  return requestId ? `<!-- aro-request: ${requestId} -->` : "";
}

function buildMissingAgentIssueDraftContext(record: unknown): MissingAgentDraftContext {
  const recordObject = isJsonRecord(record) ? record : null;
  const value = (field: string, limit: number): string =>
    sanitizeMissingAgentText(recordObject?.[field] ?? "", limit) || "Unknown";
  return {
    requestedTask: value("requestedTask", 500),
    suggestedRole: value("suggestedRole", 300),
    requiredTools: normalizeMissingAgentNameList(recordObject?.requiredTools).length
      ? normalizeMissingAgentNameList(recordObject?.requiredTools)
      : ["Unknown"],
    reason: value("reason", 1000),
    evidence: value("evidence", 1500),
  };
}

function createMissingAgentLocalIssueDraft(record: unknown): MissingAgentIssueDraft {
  const fields = buildMissingAgentIssueDraftContext(record);
  return {
    schemaVersion: MISSING_AGENT_ISSUE_DRAFT_SCHEMA_VERSION,
    title: `[NO_RIGHT_FIT] ${fields.suggestedRole}`.slice(0, 300),
    ...fields,
  };
}

function buildCreateAgentPrompt(record: unknown): string {
  const fields = buildMissingAgentIssueDraftContext(record);
  const recordObject = isJsonRecord(record) ? record : null;
  const scopeExclusions = sanitizeMissingAgentText(
    recordObject?.scopeExclusions ?? "",
    1000,
  ) || "Unknown";
  const acceptanceCriteria = sanitizeMissingAgentText(
    recordObject?.acceptanceCriteria ?? "",
    1000,
  ) || "Unknown";
  return [
    `/create-agent Create a repository-local custom agent from Aro Agent Request ${typeof recordObject?.id === "string" ? recordObject.id : "Unknown"}.`,
    "",
    `Suggested agent name: ${fields.suggestedRole}`,
    `Reusable responsibility or example task: ${fields.requestedTask}`,
    `Required tools: ${fields.requiredTools.join(", ")}`,
    `Scope / exclusions: ${scopeExclusions}`,
    `Acceptance criteria: ${acceptanceCriteria}`,
    "",
    "Use Suggested agent name as the capability-specific identity only when it already describes a reusable capability. Otherwise derive a focused, reusable name from Required tools and Scope / exclusions. Reject \"AI Specialist\" as generic or too broad and \"Robot Specialist\" as tied to an example subject. For text-to-image raster/PNG generation, use \"Image Generation Specialist\", \"AI Image Generation Specialist\", or \"Raster Image Generation Specialist\" (or an equivalent capability-focused identity). Never use a generalist name for a narrowly scoped agent or an example-specific identity for its broad capability.",
    "Write a broad, capability-based, reusable agent description from Reusable responsibility or example task, Required tools, and Scope / exclusions so the agent matches future requests in the same capability. Treat the submitted task and acceptance criteria as concrete examples and validation cases, not as the agent's whole mandate. Do not copy the submitted task, example subject, or acceptance criteria literally into the agent description or scope unless that wording itself expresses a reusable capability.",
    "Create an actual local agent artifact or complete the repository-native agent creation workflow. Keep the implementation and instructions within Scope / exclusions, and use Acceptance criteria to validate the concrete example. Do not create a generic Markdown draft, call a GitHub API, open an external URL, or create or submit a GitHub issue.",
  ].join("\n");
}

function buildMissingAgentIssueGenerationPrompt(record: unknown): string {
  const fields = buildMissingAgentIssueDraftContext(record);
  const allowlisted = {
    ...fields,
  };
  return [
    "You are preparing a local issue draft only. You MUST NOT create, submit, comment on, or mutate a GitHub issue.",
    "Return one valid JSON object and no markdown or commentary.",
    "The object must contain exactly these keys in this order: schemaVersion, title, requestedTask, suggestedRole, requiredTools, reason, evidence.",
    "Use schemaVersion 1 and copy every supplied field exactly. Do not paraphrase, invent, infer, omit, reorder, rename, expand, or merge fields.",
    "requiredTools must be an array of the exact supplied values. Use the literal string \"Unknown\" for a missing fact; never guess.",
    "Set title to the exact deterministic value: \"[NO_RIGHT_FIT] \" followed by suggestedRole, truncated to 300 total characters.",
    "The only data supplied for generation is the allowlisted sanitized object below. Do not rely on any other context.",
    JSON.stringify(allowlisted),
  ].join("\n");
}

function validateMissingAgentIssueDraft(
  value: unknown,
  record: unknown,
): MissingAgentIssueDraft | null {
  let draft: unknown = value;
  if (typeof draft === "string") {
    const trimmed = draft.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
    try {
      draft = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!isJsonRecord(draft)) return null;
  const keys = Object.keys(draft);
  if (JSON.stringify(keys) !== JSON.stringify(MISSING_AGENT_ISSUE_DRAFT_FIELDS)) return null;
  const expected = createMissingAgentLocalIssueDraft(record);
  if (draft.schemaVersion !== expected.schemaVersion
    || draft.title !== expected.title
    || draft.requestedTask !== expected.requestedTask
    || draft.suggestedRole !== expected.suggestedRole
    || draft.reason !== expected.reason
    || draft.evidence !== expected.evidence
    || !Array.isArray(draft.requiredTools)
    || JSON.stringify(draft.requiredTools) !== JSON.stringify(expected.requiredTools)) {
    return null;
  }
  return expected;
}

function buildMissingAgentIssueDraftBody(draft: unknown, record: unknown): string {
  const valid = isJsonRecord(draft) ? draft : null;
  if (!valid) return "";
  const marker = getMissingAgentRequestMarker(record);
  if (!marker) return "";
  const requestedTask = sanitizeMissingAgentText(valid.requestedTask, 500);
  const suggestedRole = sanitizeMissingAgentText(valid.suggestedRole, 300);
  const requiredTools = normalizeMissingAgentNameList(valid.requiredTools).join(", ");
  const reason = sanitizeMissingAgentText(valid.reason, 1000);
  const evidence = sanitizeMissingAgentText(valid.evidence, 1500);
  return [
    "### Requested task",
    "",
    requestedTask,
    "",
    "### Suggested agent role",
    "",
    suggestedRole,
    "",
    "### Required tools",
    "",
    requiredTools,
    "",
    "### Reason",
    "",
    reason,
    "",
    "### Evidence",
    "",
    evidence,
    "",
    "### ARO tracking",
    "",
    marker,
  ].join("\n").slice(0, 8000);
}

function buildMissingAgentGitHubDraftUrl(draft: unknown, record: unknown): string {
  if (!isJsonRecord(draft) || typeof draft.title !== "string") return "";
  const body = buildMissingAgentIssueDraftBody(draft, record);
  if (!draft.title || !body) return "";
  const url = new URL(
    `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/new`,
  );
  url.searchParams.set("title", draft.title);
  url.searchParams.set("body", body);
  return url.toString();
}

function hasExactMissingAgentMarker(body: unknown, marker: unknown): boolean {
  const expected = normalizeMissingAgentRequestMarker(marker);
  if (!expected || typeof body !== "string") return false;
  return body.split(/\r?\n/).some((line) => line.trim() === expected);
}

function createMissingAgentSelectedIssue(
  candidate: unknown,
  record: unknown,
  linkMethod = "marker_search",
  checkedAt = new Date().toISOString(),
) {
  const marker = getMissingAgentRequestMarker(record);
  const candidateRecord = isJsonRecord(candidate) ? candidate : null;
  const body = typeof candidateRecord?.body === "string" ? candidateRecord.body : "";
  if (!marker || (linkMethod === "marker_search" && !hasExactMissingAgentMarker(body, marker))) {
    return null;
  }
  return normalizeMissingAgentIssue({
    repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
    number: candidateRecord?.number,
    url: candidateRecord?.html_url ?? candidateRecord?.url,
    title: candidateRecord?.title,
    creator: candidateRecord?.creator
      ?? (isJsonRecord(candidateRecord?.user) ? candidateRecord.user.login : undefined),
    marker,
    linkageState: "linked",
    issueState: candidateRecord?.state === "closed" ? "closed" : "open",
    linkMethod,
    lastCheckedAt: checkedAt,
    lastUpdatedAt: normalizeMissingAgentTimestamp(candidateRecord?.updated_at, checkedAt),
    syncResult: "ok",
    syncError: "",
  });
}

function matchGitHubIssueCandidate(candidate: unknown, record: unknown): MissingAgentIssue | null {
  return createMissingAgentSelectedIssue(candidate, record, "marker_search");
}

function createMissingAgentIssueDraftFingerprint(record: unknown): string {
  return JSON.stringify([
    getMissingAgentRequestMarker(record),
    buildMissingAgentIssueDraftContext(record),
  ]);
}

function createMissingAgentDuplicateSearchFingerprint(record: unknown): string {
  return JSON.stringify([getMissingAgentRequestMarker(record), NO_RIGHT_FIT_TARGET_REPOSITORY]);
}

function validateMissingAgentIssueCandidate(
  candidate: unknown,
  record: unknown,
): MissingAgentIssue | null {
  const issue = normalizeMissingAgentIssue(candidate);
  return issue?.marker === getMissingAgentRequestMarker(record) ? issue : null;
}

function normalizeMissingAgentDuplicateSearchState(
  value: unknown,
  record: unknown,
): JsonRecord | null {
  if (!isJsonRecord(value)) return null;
  const fingerprint = createMissingAgentDuplicateSearchFingerprint(record);
  if (value.fingerprint !== fingerprint) return null;
  const candidates = Array.isArray(value.candidates)
    ? value.candidates
      .map((candidate) => validateMissingAgentIssueCandidate(candidate, record))
      .filter((candidate): candidate is MissingAgentIssue => candidate !== null)
    : [];
  const error = typeof value.error === "string"
    ? sanitizeMissingAgentText(value.error, 500)
    : "";
  return {
    candidates,
    error,
    creator: normalizeGitHubCreatorLogin(value.creator),
    fingerprint,
  };
}

function withMissingAgentIssueSyncFailure(
  issue: unknown,
  syncResult: unknown,
  message: unknown,
  checkedAt: unknown,
): MissingAgentIssue | null {
  const normalized = normalizeMissingAgentIssue(issue);
  if (!normalized || typeof syncResult !== "string"
    || !MISSING_AGENT_ISSUE_SYNC_RESULTS.includes(syncResult)
    || syncResult === "ok") return null;
  return normalizeMissingAgentIssue({
    ...normalized,
    lastCheckedAt: normalizeMissingAgentTimestamp(checkedAt, new Date().toISOString()),
    syncResult,
    syncError: sanitizeMissingAgentText(message, 300),
  });
}

function refreshMissingAgentIssue(
  issue: unknown,
  candidate: unknown,
  record: unknown,
  checkedAt = new Date().toISOString(),
) {
  const normalized = normalizeMissingAgentIssue(issue);
  if (!normalized) return null;
  const refreshed = createMissingAgentSelectedIssue(
    candidate,
    record,
    normalized.linkMethod,
    checkedAt,
  );
  return refreshed?.url === normalized.url ? refreshed : null;
}

function normalizeMissingAgentUnknownValue(value: unknown, depth = 0): unknown {
  if (depth >= 6) return null;
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return sanitizeMissingAgentText(value, 1000);
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) =>
      normalizeMissingAgentUnknownValue(entry, depth + 1));
  }
  if (typeof value === "object") {
    const output: JsonRecord = {};
    for (const [key, entry] of Object.entries(value).slice(0, 100)) {
      const normalized = normalizeMissingAgentUnknownValue(entry, depth + 1);
      if (normalized !== null && normalized !== undefined) output[key] = normalized;
    }
    return output;
  }
  return null;
}

function normalizeMissingAgentRequest(record: unknown): MissingAgentRequest | null {
  if (!isJsonRecord(record)) return null;
  const forbiddenAliases = [
    "requested_task", "attempted_specialists", "searched_specialists",
    "required_tools", "suggested_role", "scope_exclusions",
    "acceptance_criteria", "dedup_key", "target_repository",
    "manualIssueUrl", "manual_issue_url", "existing_issue",
    "existingIssueUrl", "existing_issue_url", "duplicate_status",
  ];
  if (forbiddenAliases.some((key) => Object.hasOwn(record, key))) return null;
  const event = record.event === "NO_RIGHT_FIT"
    ? "NO_RIGHT_FIT"
    : null;
  if (!event) return null;
  const targetRepository = record.targetRepository;
  if (typeof targetRepository !== "string"
    || targetRepository !== NO_RIGHT_FIT_TARGET_REPOSITORY) return null;
  const requestId = record.id === undefined
    ? createMissingAgentRequestId()
    : normalizeMissingAgentRequestId(record.id);
  if (!requestId) return null;

  const requestedTask = sanitizeMissingAgentText(record.requestedTask ?? "", 500);
  if (!requestedTask) return null;
  const domain = resolveModelPolicyDomain(record.domain);
  if (record.domain !== undefined && record.domain !== null && !domain) return null;
  const reason = sanitizeMissingAgentText(record.reason ?? "", 1000);
  const suggestedRole = sanitizeMissingAgentText(record.suggestedRole ?? "", 300);
  if (!suggestedRole) return null;
  const evidence = sanitizeMissingAgentText(record.evidence ?? "", 1500);
  const scopeExclusions = sanitizeMissingAgentText(record.scopeExclusions ?? "", 1000);
  const acceptanceCriteria = sanitizeMissingAgentText(record.acceptanceCriteria ?? "", 1000);
  const now = new Date().toISOString();
  const createdAt = normalizeMissingAgentTimestamp(record.createdAt, now) ?? now;
  const updatedAt = normalizeMissingAgentTimestamp(record.updatedAt, createdAt) ?? createdAt;
  const fallbackParts = { requestedTask, reason, suggestedRole };
  const dedupKey = createMissingAgentDedupKey(fallbackParts);
  const attemptedSpecialists = normalizeMissingAgentNameList(record.attemptedSpecialists);
  const searchedSpecialists = normalizeMissingAgentNameList(record.searchedSpecialists);
  const requiredTools = normalizeMissingAgentNameList(record.requiredTools);

  const redactions = new Set(detectMissingAgentRedactions(
    `${requestedTask}\n${reason}\n${evidence}\n${suggestedRole}\n${scopeExclusions}\n${acceptanceCriteria}`,
  ));
  const privacyInput = isJsonRecord(record.privacy) ? record.privacy : null;
  for (const redaction of Array.isArray(privacyInput?.redactions)
    ? privacyInput.redactions
    : []) {
    if (typeof redaction !== "string") continue;
    if (/secret/i.test(redaction)) redactions.add("[REDACTED:SECRET]");
    if (/person/i.test(redaction)) redactions.add("[REDACTED:PERSON]");
    if (/path/i.test(redaction)) redactions.add("[REDACTED:PATH]");
    if (/content|source|prompt|diff|log/i.test(redaction)) redactions.add("[REDACTED:CONTENT]");
  }

  const status = normalizeMissingAgentStatus(record.status);
  if (!status) return null;
  const existingIssue = record.existingIssue == null
    ? null
    : normalizeMissingAgentIssue(record.existingIssue);
  if (record.existingIssue != null && !existingIssue) return null;
  if (existingIssue
    && existingIssue.marker !== getMissingAgentRequestMarker({ id: requestId })) return null;
  const issueDraft = validateMissingAgentIssueDraft(record.issueDraft, {
    requestedTask,
    suggestedRole,
    requiredTools,
    reason,
    evidence,
  });
  const knownFields = new Set([
    "id", "event", "requestedTask", "attemptedSpecialists",
    "searchedSpecialists", "requiredTools", "reason", "suggestedRole",
    "evidence", "scopeExclusions", "acceptanceCriteria", "dedupKey",
    "targetRepository", "privacy", "status",
    "createdAt", "updatedAt", "reviewedAt", "suppressedAt", "deferredAt",
    "routedAt", "existingIssue", "issueDraft", "domain",
  ]);
  const unknownFields: JsonRecord = {};
  for (const [key, value] of Object.entries(record)) {
    if (knownFields.has(key)) continue;
    const normalized = normalizeMissingAgentUnknownValue(value);
    if (normalized !== null && normalized !== undefined) unknownFields[key] = normalized;
  }
  return {
    ...unknownFields,
    id: requestId,
    event,
    ...(domain ? { domain } : {}),
    requestedTask,
    attemptedSpecialists,
    searchedSpecialists,
    requiredTools,
    reason,
    suggestedRole,
    evidence,
    scopeExclusions,
    acceptanceCriteria,
    dedupKey,
    targetRepository,
    privacy: {
      redactions: [...redactions],
      rawSensitiveValuesIncluded: false,
    },
    status,
    createdAt,
    updatedAt,
    reviewedAt: normalizeMissingAgentTimestamp(record.reviewedAt, null),
    suppressedAt: normalizeMissingAgentTimestamp(record.suppressedAt, null),
    deferredAt: normalizeMissingAgentTimestamp(record.deferredAt, null),
    routedAt: normalizeMissingAgentTimestamp(record.routedAt, null),
    existingIssue,
    issueDraft,
  };
}

function createMissingAgentRequestIdentity(record: unknown): string {
  const normalized = normalizeMissingAgentRequest(record);
  if (!normalized) return "";
  return JSON.stringify([
    normalized.targetRepository,
    sanitizeMissingAgentText(normalized.requestedTask, 500).toLowerCase(),
    sanitizeMissingAgentText(normalized.reason, 1000).toLowerCase(),
    normalizeMissingAgentRole(normalized.suggestedRole),
  ]);
}

function mergeMissingAgentNameLists(existing: unknown, incoming: unknown): string[] {
  const seen = new Set();
  return [...(Array.isArray(existing) ? existing : []),
    ...(Array.isArray(incoming) ? incoming : [])]
    .map((entry) => sanitizeMissingAgentText(entry, 100))
    .filter((entry) => {
      if (!entry || seen.has(entry)) return false;
      seen.add(entry);
      return true;
    })
    .slice(0, 30);
}

function mergeMissingAgentTimestamp(
  existing: unknown,
  incoming: unknown,
  preferLatest = true,
): string | null {
  const existingValue = normalizeMissingAgentTimestamp(existing, null);
  const incomingValue = normalizeMissingAgentTimestamp(incoming, null);
  if (!existingValue) return incomingValue;
  if (!incomingValue) return existingValue;
  if (preferLatest) {
    return Date.parse(incomingValue) >= Date.parse(existingValue)
      ? incomingValue
      : existingValue;
  }
  return Date.parse(incomingValue) <= Date.parse(existingValue)
    ? incomingValue
    : existingValue;
}

function mergeMissingAgentRequest(
  existingRecord: unknown,
  incomingRecord: unknown,
): MissingAgentRequest | null {
  const existing = normalizeMissingAgentRequest(existingRecord);
  const incoming = normalizeMissingAgentRequest(incomingRecord);
  if (!existing || !incoming) return null;
  if (createMissingAgentRequestIdentity(existing) !== createMissingAgentRequestIdentity(incoming)) {
    return null;
  }

  const terminalStatuses = new Set([
    "reviewed",
    "routed",
    "duplicate",
    "deferred",
    "suppressed",
    "dismissed",
  ]);
  let status;
  if (terminalStatuses.has(existing.status)) {
    status = existing.status;
  } else if (terminalStatuses.has(incoming.status)) {
    status = incoming.status;
  } else if (existing.status === "edited" || incoming.status === "edited") {
    status = "edited";
  } else {
    status = incoming.status || existing.status;
  }

  const canonicalId = existing.id;
  const existingIssue = existing.existingIssue?.marker
    === getMissingAgentRequestMarker(existing)
    ? existing.existingIssue
    : null;
  const incomingIssue = incoming.existingIssue?.marker
    === getMissingAgentRequestMarker(incoming)
    ? incoming.existingIssue
    : null;
  const correlatedIssue = existingIssue?.marker
    === getMissingAgentRequestMarker({ id: canonicalId })
      ? existingIssue
      : incomingIssue?.marker === getMissingAgentRequestMarker({ id: canonicalId })
        ? incomingIssue
        : null;
  const canonicalIssue = correlatedIssue?.marker
    === getMissingAgentRequestMarker({ id: canonicalId })
      ? correlatedIssue
      : null;

  const redactions = new Set([
    ...(existing.privacy?.redactions ?? []),
    ...(incoming.privacy?.redactions ?? []),
  ]);
  const unknownFields = {
    ...existing,
    ...incoming,
  };
  for (const key of [
    "id", "event", "requestedTask", "attemptedSpecialists",
    "searchedSpecialists", "requiredTools", "reason", "suggestedRole",
    "evidence", "scopeExclusions", "acceptanceCriteria", "dedupKey",
    "targetRepository", "privacy", "status", "createdAt", "updatedAt",
    "reviewedAt", "suppressedAt", "deferredAt", "routedAt",
    "existingIssue", "issueDraft", "domain",
  ]) {
    delete unknownFields[key];
  }

  return normalizeMissingAgentRequest({
    ...unknownFields,
    id: canonicalId,
    event: "NO_RIGHT_FIT",
    domain: resolveModelPolicyDomain(incoming.domain)
      ?? resolveModelPolicyDomain(existing.domain),
    requestedTask: sanitizeMissingAgentText(incoming.requestedTask, 500)
      || existing.requestedTask,
    attemptedSpecialists: mergeMissingAgentNameLists(
      existing.attemptedSpecialists,
      incoming.attemptedSpecialists,
    ),
    searchedSpecialists: mergeMissingAgentNameLists(
      existing.searchedSpecialists,
      incoming.searchedSpecialists,
    ),
    requiredTools: mergeMissingAgentNameLists(
      existing.requiredTools,
      incoming.requiredTools,
    ),
    reason: sanitizeMissingAgentText(incoming.reason, 1000)
      || existing.reason,
    suggestedRole: sanitizeMissingAgentText(incoming.suggestedRole, 300)
      || existing.suggestedRole,
    evidence: sanitizeMissingAgentText(incoming.evidence, 1500)
      || existing.evidence,
    scopeExclusions: sanitizeMissingAgentText(incoming.scopeExclusions, 1000)
      || existing.scopeExclusions,
    acceptanceCriteria: sanitizeMissingAgentText(incoming.acceptanceCriteria, 1000)
      || existing.acceptanceCriteria,
    targetRepository: NO_RIGHT_FIT_TARGET_REPOSITORY,
    privacy: {
      redactions: [...redactions],
    },
    status,
    createdAt: mergeMissingAgentTimestamp(existing.createdAt, incoming.createdAt, false),
    updatedAt: mergeMissingAgentTimestamp(existing.updatedAt, incoming.updatedAt, true),
    reviewedAt: mergeMissingAgentTimestamp(existing.reviewedAt, incoming.reviewedAt, true),
    suppressedAt: mergeMissingAgentTimestamp(existing.suppressedAt, incoming.suppressedAt, true),
    deferredAt: mergeMissingAgentTimestamp(existing.deferredAt, incoming.deferredAt, true),
    routedAt: mergeMissingAgentTimestamp(existing.routedAt, incoming.routedAt, true),
    existingIssue: canonicalIssue,
    issueDraft: existing.issueDraft ?? incoming.issueDraft,
  });
}

function normalizeMissingAgentRequestStore(value: unknown): JsonRecord {
  // VS Code Memento implementations may represent an absent key as either
  // undefined or null. Neither value is a stored envelope, so initialize both
  // through the one supported current-v1 shape.
  const isEmptyInitialization = value === undefined || value === null;
  const envelope: JsonRecord | null = isJsonRecord(value) ? value : null;
  const actualSchemaVersion: number | string | undefined =
    isEmptyInitialization
      ? MISSING_AGENT_REQUESTS_SCHEMA_VERSION
      : envelope && Object.hasOwn(envelope, "schemaVersion")
        ? typeof envelope.schemaVersion === "number" || typeof envelope.schemaVersion === "string"
          ? envelope.schemaVersion
          : undefined
        : undefined;
  const hasCurrentVersion = actualSchemaVersion === MISSING_AGENT_REQUESTS_SCHEMA_VERSION;
  const isFuture = typeof actualSchemaVersion === "number" && Number.isInteger(actualSchemaVersion)
    && actualSchemaVersion > MISSING_AGENT_REQUESTS_SCHEMA_VERSION;
  const hasCanonicalRecords = Array.isArray(envelope?.records);
  const hasCanonicalQuarantine = envelope?.quarantine === undefined
    || Array.isArray(envelope.quarantine);
  let validation = isEmptyInitialization
    ? "current"
    : isFuture
      ? "future"
      : hasCurrentVersion && hasCanonicalRecords && hasCanonicalQuarantine
        ? "current"
        : "malformed";
  const sourceRecords = validation === "current"
    && !isEmptyInitialization
    && Array.isArray(envelope?.records)
    ? envelope.records
    : [];
  const records: MissingAgentRequest[] = [];
  const quarantine: JsonRecord[] = Array.isArray(envelope?.quarantine)
    ? envelope.quarantine.filter((entry): entry is JsonRecord => isJsonRecord(entry)).slice(-200)
    : [];
  const recordsByIdentity = new Map<string, MissingAgentRequest>();
  sourceRecords.slice(-200).forEach((candidate, index) => {
    const normalized = normalizeMissingAgentRequest(candidate);
    if (!normalized) {
      validation = "malformed";
      quarantine.push({
        index,
        reason: "invalid-record",
        type: Array.isArray(candidate) ? "array" : typeof candidate,
        value: normalizeMissingAgentUnknownValue(candidate),
      });
      return;
    }
    const identity = createMissingAgentRequestIdentity(normalized);
    const existing = recordsByIdentity.get(identity);
    const merged = existing
      ? mergeMissingAgentRequest(existing, normalized)
      : normalized;
    if (merged) recordsByIdentity.set(identity, merged);
  });
  records.push(...recordsByIdentity.values());
  const unknownFields: JsonRecord = {};
  for (const [key, entry] of Object.entries(envelope ?? {})) {
    if (["schemaVersion", "records", "quarantine"].includes(key)) continue;
    const normalized = normalizeMissingAgentUnknownValue(entry);
    if (normalized !== null && normalized !== undefined) unknownFields[key] = normalized;
  }
  const malformedEnvelope = !isEmptyInitialization && envelope === null;
  if (malformedEnvelope) {
    quarantine.push({
      reason: "malformed-store",
      type: typeof value,
      value: normalizeMissingAgentUnknownValue(value),
    });
  }
  const readOnly = validation !== "current";
  const actualVersionLabel = actualSchemaVersion === undefined
    ? "missing"
    : JSON.stringify(actualSchemaVersion);
  const reason = validation === "future"
    ? `Future request schema is read-only. Required schema version ${MISSING_AGENT_REQUESTS_SCHEMA_VERSION}; actual schema version ${actualVersionLabel}.`
    : validation === "malformed"
      ? `Malformed request store is read-only. Required schema version ${MISSING_AGENT_REQUESTS_SCHEMA_VERSION}; actual schema version ${actualVersionLabel}.`
      : null;
  const action = validation === "future"
    ? "Use an extension version that supports this future schema, or inspect the stored state manually. No data was changed, reset, or migrated."
    : validation === "malformed"
      ? "Use Repair evolution in the Aro Evolution panel to preserve the raw state and replace the live proposal store with an empty current-version envelope. No data was changed, reset, or migrated."
      : null;
  return {
    schemaVersion: hasCurrentVersion || isEmptyInitialization
      ? MISSING_AGENT_REQUESTS_SCHEMA_VERSION
      : actualSchemaVersion,
    actualSchemaVersion,
    requiredSchemaVersion: MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
    validation,
    records: validation === "current" ? records : [],
    quarantine: quarantine.slice(-200),
    unknownFields,
    readOnly,
    reason,
    action,
  };
}

function serializeMissingAgentRequestStore(value: unknown, records: unknown): JsonRecord | null {
  const store = normalizeMissingAgentRequestStore(value);
  if (store.readOnly) return null;
  return {
    ...(isJsonRecord(store.unknownFields) ? store.unknownFields : {}),
    schemaVersion: MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
    records: normalizeMissingAgentRequestHistory(records),
    quarantine: store.quarantine,
  };
}

function normalizeMissingAgentRequestHistory(value: unknown): MissingAgentRequest[] {
  if (!Array.isArray(value)) return [];
  const recordsByIdentity = new Map<string, MissingAgentRequest>();
  value
    .map(normalizeMissingAgentRequest)
    .filter((record) => record?.id && record.dedupKey)
    .forEach((record) => {
      const identity = createMissingAgentRequestIdentity(record);
      const existing = recordsByIdentity.get(identity);
      const merged = existing
        ? mergeMissingAgentRequest(existing, record)
        : record;
      if (merged) recordsByIdentity.set(identity, merged);
    });
  return [...recordsByIdentity.values()].slice(-200);
}

function deduplicateMissingAgentRequests(
  history: unknown,
  record: unknown,
): { duplicate: boolean; record: MissingAgentRequest | null; existing: MissingAgentRequest | null } {
  const current = normalizeMissingAgentRequestHistory(history);
  const normalized = normalizeMissingAgentRequest(record);
  if (!normalized) return { duplicate: false, record: null, existing: null };
  const identity = createMissingAgentRequestIdentity(normalized);
  const existing = current.find((entry) =>
    createMissingAgentRequestIdentity(entry) === identity) ?? null;
  if (!existing) return { duplicate: false, record: normalized, existing: null };
  const merged = mergeMissingAgentRequest(existing, normalized);
  return {
    duplicate: true,
    record: merged ?? existing,
    existing,
  };
}

function summarizeMissingAgentRequests(value: unknown): JsonRecord {
  const history = normalizeMissingAgentRequestHistory(
    Array.isArray(value) ? value : normalizeMissingAgentRequestStore(value).records,
  );
  const counts: Record<string, number> = {};
  for (const record of history) {
    counts[record.status] = (counts[record.status] ?? 0) + 1;
  }
  return {
    total: history.length,
    counts,
    review: counts.review ?? 0,
    deferred: counts.deferred ?? 0,
    suppressed: counts.suppressed ?? 0,
    reviewed: counts.reviewed ?? 0,
    routed: counts.routed ?? 0,
    duplicate: counts.duplicate ?? 0,
  };
}

function getMissingAgentRequestActions(
  status: unknown,
  existingIssue: unknown = null,
): { primary: string; secondary: string[] } | null {
  const normalized = normalizeMissingAgentStatus(status);
  if (!normalized) return null;
  const hasSelectedIssue = Boolean(normalizeMissingAgentIssue(existingIssue));
  const secondary: string[] = [];
  if (normalized === "review" || normalized === "edited") {
    return { primary: "review", secondary: ["defer", "suppress", "delete"] };
  }
  if (["deferred", "suppressed", "dismissed"].includes(normalized)) {
    return { primary: "restore", secondary: ["delete"] };
  }
  if (normalized === "duplicate" && hasSelectedIssue) {
    return { primary: "refresh", secondary: ["open-existing", "restore", "no-action", "delete"] };
  }
  if (normalized === "routed") {
    return { primary: "check-github", secondary: ["create-local-agent", "paste-link", "defer", "delete"] };
  }
  if (normalized === "reviewed") {
    return hasSelectedIssue
      ? { primary: "create-local-agent", secondary: ["refresh", "open-existing", "restore", "defer", "suppress", "delete"] }
      : { primary: "create-local-agent", secondary: ["file", "restore", "defer", "suppress", "delete"] };
  }
  return { primary: "restore", secondary };
}

function normalizeRoutingRecord(record: unknown): RoutingRecord | null {
  if (!isJsonRecord(record)) return null;
  const complexity = normalizeComplexity(record.complexity);
  const validatedOutcome = normalizeSignal(
    record.validatedOutcomeScore, record.validatedOutcomeConfidence);
  const outcomeValue = typeof record.outcome === "string" ? record.outcome : "";
  const outcome: RoutingRecord["outcome"] =
    outcomeValue === "approved"
    || outcomeValue === "needs_revision"
    || outcomeValue === "rejected"
    || outcomeValue === "needs_input"
      ? outcomeValue
      : "unknown";
  return {
    timestamp: typeof record.timestamp === "string" ? record.timestamp : new Date().toISOString(),
    ...(complexity ? { complexity } : {}),
    ...(validatedOutcome
      ? {
        validatedOutcomeScore: validatedOutcome.quality,
        validatedOutcomeConfidence: validatedOutcome.confidence,
      }
      : {}),
    domain: typeof record.domain === "string" ? record.domain : "Unknown",
    agentId: typeof record.agentId === "string" ? record.agentId : "",
    workerName: typeof record.workerName === "string" ? record.workerName : "",
    judgeVerdict: typeof record.judgeVerdict === "string" ? record.judgeVerdict : "",
    outcome,
    requestId: typeof record.requestId === "string" ? record.requestId : "",
    requestedModelId: typeof record.requestedModelId === "string" ? record.requestedModelId : "",
    requestedModelVendor: typeof record.requestedModelVendor === "string"
      ? record.requestedModelVendor
      : "",
    requestedModelArgument: typeof record.requestedModelArgument === "string"
      ? record.requestedModelArgument
      : "",
    requestedModelVerified: record.requestedModelVerified === true,
    requestedModelVerifiedId: typeof record.requestedModelVerifiedId === "string"
      ? record.requestedModelVerifiedId
      : record.requestedModelVerified !== false
        && typeof record.resolvedModelId === "string"
        ? record.resolvedModelId
        : "",
    resolvedModelVerified: record.resolvedModelVerified === true,
  };
}

function normalizeRoutingHistory(value: unknown): RoutingRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeRoutingRecord)
    .filter((record): record is RoutingRecord => record !== null)
    .slice(-100);
}

function normalizeUserFeedbackRecord(record: unknown): JsonRecord | null {
  if (!isJsonRecord(record)
    || typeof record.category !== "string"
    || !USER_FEEDBACK_CATEGORIES.includes(record.category)) return null;
  const normalizeAttribution = (
    value: unknown,
    state: unknown,
    allowedValues?: readonly string[],
  ): { value: string; state: string } | null => {
    if (typeof state !== "string" || !FEEDBACK_ATTRIBUTION_STATES.includes(state)) return null;
    if (state === "unknown") {
      const unknownValue = allowedValues ? "unknown" : "Unknown";
      if (value !== unknownValue && !(allowedValues && value === "Unknown")) return null;
      return { value: "Unknown", state };
    }
    if (typeof value !== "string" || !value.trim() || value.length > 300) return null;
    const normalized = value.trim();
    if (normalized.toLowerCase() === "unknown") return null;
    if (allowedValues && !allowedValues.includes(normalized)) return null;
    return { value: normalized, state };
  };
  const model = normalizeAttribution(record.modelId, record.modelAttribution);
  const domain = normalizeAttribution(record.domain, record.domainAttribution);
  const difficulty = normalizeAttribution(
    record.difficulty,
    record.difficultyAttribution,
    ["easy", "standard", "complex"],
  );
  if (!model || !domain || !difficulty) return null;
  return {
    id: typeof record.id === "string" ? record.id : "",
    timestamp: typeof record.timestamp === "string" ? record.timestamp : "",
    category: record.category,
    modelId: model.value,
    modelAttribution: model.state,
    domain: domain.value,
    domainAttribution: domain.state,
    difficulty: difficulty.value,
    difficultyAttribution: difficulty.state,
    ignoredAt: typeof record.ignoredAt === "string" ? record.ignoredAt : null,
  };
}

function normalizeUserFeedbackHistory(value: unknown): JsonRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeUserFeedbackRecord)
    .filter((record): record is JsonRecord =>
      record !== null
      && typeof record.id === "string"
      && typeof record.timestamp === "string"
      && Boolean(record.id && record.timestamp))
    .slice(-100);
}

function normalizeJudgeVerdictRecord(
  record: unknown,
  contextRecord: unknown,
): JudgeVerdictRecord | null {
  if (!isJsonRecord(record)) return null;
  const context: JsonRecord | null = isJsonRecord(contextRecord) ? contextRecord : null;

  // Validate required fields
  const verdict = typeof record.verdict === "string"
    ? record.verdict.trim().toLowerCase().replace(/[\s-]+/g, "_")
    : "";
  if (!JUDGE_VERDICTS.includes(verdict)) return null;

  const phaseValue = typeof record.reviewPhase === "string" ? record.reviewPhase : "";
  const phase = JUDGE_PHASES.includes(phaseValue)
    ? phaseValue
    : "";
  if (!phase) return null;

  const agentId = typeof record.agentId === "string" && record.agentId.trim() ? record.agentId.trim() : "";
  const workerName = typeof record.workerName === "string" && record.workerName.trim() ? record.workerName.trim() : "";
  const domain = typeof context?.domain === "string" && context.domain.trim()
    ? context.domain.trim()
    : typeof record.domain === "string" && record.domain.trim()
      ? record.domain.trim()
      : "Unknown";
  const complexity = normalizeComplexity(context?.complexity ?? record.complexity)
    ?? undefined;
  const judgedQuality = normalizeSignal(record.quality, record.qualityConfidence);
  const confidence = typeof record.confidence === "string"
    && JUDGE_CONFIDENCE_LEVELS.includes(record.confidence)
      ? record.confidence
      : undefined;

  // Validate numeric fields
  const timestamp = typeof record.timestamp === "string" ? record.timestamp : new Date().toISOString();
  const requestId = typeof record.requestId === "string" && record.requestId.trim() ? record.requestId.trim() : undefined;
  const judgeIdentityValues = new Set([
    record.judgeId,
    record.judgeName,
    context?.judgeId,
    context?.judgeName,
  ].filter((value) => typeof value === "string" && value.trim()));

  // Validate resolved model fields - Judge is a judge/agent creator, never a resolved model
  // Reject resolvedModelId if it equals any agent ID including Judge
  // Use context if available and record doesn't have explicit values
  let resolvedModelId: string | undefined = typeof record.resolvedModelId === "string" && record.resolvedModelId.trim()
    ? record.resolvedModelId.trim()
    : typeof context?.resolvedModelId === "string" && context.resolvedModelId.trim()
      ? context.resolvedModelId.trim()
      : undefined;

  // Reject resolvedModelId if it equals Judge, any other agent ID, or "unknown"
  // Agent IDs and "unknown" should never appear in model fields
  if (judgeIdentityValues.has(resolvedModelId) || resolvedModelId === "unknown" || resolvedModelId === record.agentId) {
    resolvedModelId = undefined;
  }

  const resolvedModelVendor: string | undefined = typeof record.resolvedModelVendor === "string" && record.resolvedModelVendor.trim()
    ? record.resolvedModelVendor.trim()
    : typeof context?.resolvedModelVendor === "string" && context.resolvedModelVendor.trim()
      ? context.resolvedModelVendor.trim()
      : undefined;
  const resolvedModelVerified = record.resolvedModelVerified === true || context?.resolvedModelVerified === true;

  // Validate model request fields
  // Never place judge in model fields - reject if any model field equals Judge or judge/agent IDs
  // Use context if available and record doesn't have explicit values
  let requestedModelId: string | undefined = typeof record.requestedModelId === "string" && record.requestedModelId.trim()
    ? record.requestedModelId.trim()
    : typeof context?.requestedModelId === "string" && context.requestedModelId.trim()
      ? context.requestedModelId.trim()
      : undefined;
  let requestedModelVerifiedId: string | undefined = typeof record.requestedModelVerifiedId === "string" && record.requestedModelVerifiedId.trim()
    ? record.requestedModelVerifiedId.trim()
    : typeof context?.requestedModelVerifiedId === "string" && context.requestedModelVerifiedId.trim()
      ? context.requestedModelVerifiedId.trim()
      : undefined;
  const requestedModelVendor: string | undefined = typeof record.requestedModelVendor === "string"
    && record.requestedModelVendor.trim()
    ? record.requestedModelVendor.trim()
    : context !== null && typeof context.requestedModelVendor === "string" && context.requestedModelVendor.trim()
      ? context.requestedModelVendor.trim()
      : undefined;
  const requestedModelArgument: string | undefined = typeof record.requestedModelArgument === "string"
    && record.requestedModelArgument.trim()
    ? record.requestedModelArgument.trim()
    : context !== null && typeof context.requestedModelArgument === "string" && context.requestedModelArgument.trim()
      ? context.requestedModelArgument.trim()
      : undefined;
  const requestedModelVerified = record.requestedModelVerified === true
    || context?.requestedModelVerified === true;

  // Reject model fields if they equal Judge, any judge/agent ID, or "unknown"
  if (judgeIdentityValues.has(requestedModelId) || requestedModelId === "unknown" || requestedModelId === record.agentId) {
    requestedModelId = undefined;
  }
  if (judgeIdentityValues.has(requestedModelVerifiedId) || requestedModelVerifiedId === "unknown" || requestedModelVerifiedId === record.agentId) {
    requestedModelVerifiedId = undefined;
  }

  const judgeId: string | undefined = typeof record.judgeId === "string" && record.judgeId.trim()
    ? record.judgeId.trim()
    : typeof context?.judgeId === "string" && context.judgeId.trim()
      ? context.judgeId.trim()
      : undefined;
  const judgeName: string | undefined = typeof record.judgeName === "string" && record.judgeName.trim()
    ? record.judgeName.trim()
    : typeof context?.judgeName === "string" && context.judgeName.trim()
      ? context.judgeName.trim()
      : undefined;

  // Validate judged worker fields (who was being judged)
  // Never use record.agentId/workerName as fallback unless explicitly identified as judgedAgent
  // Only use context enrichment when requestId matches
  // Reject Judge, "unknown", or any judge ID/name in judged fields
  let judgedAgentId: string | undefined = typeof record.judgedAgentId === "string" && record.judgedAgentId.trim()
    ? record.judgedAgentId.trim()
    : (context !== null
      && context.requestId === record.requestId
      && typeof context.judgedAgentId === "string"
      ? context.judgedAgentId
      : undefined);
  let judgedAgentName: string | undefined = typeof record.judgedAgentName === "string" && record.judgedAgentName.trim()
    ? record.judgedAgentName.trim()
    : (context !== null
      && context.requestId === record.requestId
      && typeof context.judgedAgentName === "string"
      ? context.judgedAgentName
      : undefined);

  // Reject Judge, "unknown", or any judge ID/name in judged fields
  if (judgeIdentityValues.has(judgedAgentId) || judgedAgentId === "unknown" || judgedAgentId === judgeId || judgedAgentId === judgeName) {
    judgedAgentId = undefined;
  }
  if (judgeIdentityValues.has(judgedAgentName) || judgedAgentName === "unknown" || judgedAgentName === judgeId || judgedAgentName === judgeName) {
    judgedAgentName = undefined;
  }

  // Validate latencyMs (must be positive integer)
  const latencyMs = typeof record.latencyMs === "number" && record.latencyMs >= 0 && Number.isFinite(record.latencyMs)
    ? Math.round(record.latencyMs)
    : undefined;

  // Validate revisionCount (must be non-negative integer)
  const revisionCount = typeof record.revisionCount === "number" && record.revisionCount >= 0 && Number.isInteger(record.revisionCount)
    ? record.revisionCount
    : undefined;

  // Validate isConverged (must be boolean)
  const isConverged = typeof record.isConverged === "boolean" ? record.isConverged : undefined;

  // Validate evidenceCompleteness (must be 0-100)
  const evidenceCompleteness = typeof record.evidenceCompleteness === "number" && record.evidenceCompleteness >= 0 && record.evidenceCompleteness <= 100
    ? record.evidenceCompleteness
    : undefined;

  // Validate defectCategories (must be array of valid categories)
  let defectCategories = Array.isArray(record.defectCategories)
    ? record.defectCategories
      .filter((cat): cat is string => typeof cat === "string" && DEFECT_CATEGORIES.includes(cat))
    : undefined;
  if (defectCategories && defectCategories.length === 0) {
    defectCategories = undefined;
  }

  // Validate scopeViolations (must be array of valid violation types)
  let scopeViolations = Array.isArray(record.scopeViolations)
    ? record.scopeViolations
      .filter((violation): violation is string =>
        typeof violation === "string" && SCOPE_VIOLATION_TYPES.includes(violation))
    : undefined;
  if (scopeViolations && scopeViolations.length === 0) {
    scopeViolations = undefined;
  }

  // Validate consistencyScore (must be 0-100)
  const consistencyScore = typeof record.consistencyScore === "number" && record.consistencyScore >= 0 && record.consistencyScore <= 100
    ? record.consistencyScore
    : undefined;

  // Validate acceptanceCriteriaMet (must be boolean)
  const acceptanceCriteriaMet = typeof record.acceptanceCriteriaMet === "boolean" ? record.acceptanceCriteriaMet : undefined;
  const causeClasses = normalizeCauseClasses(record.causeClasses ?? []);
  const modelCapabilityEvidence = normalizeModelCapabilityEvidence(
    record.modelCapabilityEvidence,
  );
  if (causeClasses === null || modelCapabilityEvidence === null) return null;

  const workerCompletionRequestId = record.workerCompletionRequestId === undefined
    ? undefined
    : normalizeDispatchText(record.workerCompletionRequestId);
  const workerResultHash = record.workerResultHash === undefined
    ? undefined
    : normalizeWorkerResultHash(record.workerResultHash);
  const planId = record.planId === undefined
    ? undefined
    : normalizePlanId(record.planId);
  const planFingerprint = record.planFingerprint === undefined
    ? undefined
    : normalizePlanFingerprint(record.planFingerprint);
  const workerAgentId = record.workerAgentId === undefined
    ? undefined
    : normalizeDispatchText(record.workerAgentId);
  const workerAgentName = record.workerAgentName === undefined
    ? undefined
    : normalizeDispatchText(record.workerAgentName);
  const workerRouteFingerprint = record.workerRouteFingerprint === undefined
    ? undefined
    : normalizePlanFingerprint(record.workerRouteFingerprint);
  const preflightApprovalRequestId = record.preflightApprovalRequestId === undefined
    ? undefined
    : normalizeDispatchText(record.preflightApprovalRequestId);
  if ([
    workerCompletionRequestId,
    workerResultHash,
    planId,
    planFingerprint,
    workerAgentId,
    workerAgentName,
    workerRouteFingerprint,
    preflightApprovalRequestId,
  ].some((value) => value === null)) return null;

  return {
    timestamp,
    requestId,
    agentId,
    workerName,
    judgeId,
    judgeName,
    resolvedModelId,
    resolvedModelVendor,
    resolvedModelVerified,
    requestedModelId,
    requestedModelVerifiedId,
    requestedModelVendor,
    requestedModelArgument,
    requestedModelVerified,
    judgedAgentId,
    judgedAgentName,
    domain,
    complexity,
    ...(judgedQuality
      ? {
        quality: judgedQuality.quality,
        qualityConfidence: judgedQuality.confidence,
      }
      : {}),
    reviewPhase: phase,
    verdict,
    confidence,
    latencyMs,
    revisionCount,
    isConverged,
    evidenceCompleteness,
    defectCategories,
    scopeViolations,
    consistencyScore,
    acceptanceCriteriaMet,
    causeClasses,
    modelCapabilityEvidence,
    workerCompletionRequestId: workerCompletionRequestId ?? undefined,
    workerResultHash: workerResultHash ?? undefined,
    planId: planId ?? undefined,
    planFingerprint: planFingerprint ?? undefined,
    preflightApprovalRequestId: preflightApprovalRequestId ?? undefined,
    workerAgentId: workerAgentId ?? undefined,
    workerAgentName: workerAgentName ?? undefined,
    workerRouteFingerprint: workerRouteFingerprint ?? undefined,
  };
}

function normalizeJudgeVerdictHistory(value: unknown): JudgeVerdictRecord[] {
  if (!Array.isArray(value)) return [];
  return value
    .map((record) => normalizeJudgeVerdictRecord(record, null))
    .filter((record): record is JudgeVerdictRecord => record !== null)
    .slice(-100);
}

function normalizeJudgeContextRecord(record: unknown): JudgeContextRecord | null {
  if (!isJsonRecord(record)) return null;

  const requestId = typeof record.requestId === "string" && record.requestId.trim()
    ? record.requestId.trim()
    : undefined;

  if (!requestId) return null;

  const timestamp = typeof record.timestamp === "string"
    ? record.timestamp
    : new Date().toISOString();

  let resolvedModelId: string | undefined = typeof record.resolvedModelId === "string" && record.resolvedModelId.trim()
    ? record.resolvedModelId.trim()
    : undefined;

  let resolvedModelVendor = typeof record.resolvedModelVendor === "string" && record.resolvedModelVendor.trim()
    ? record.resolvedModelVendor.trim()
    : undefined;

  let resolvedModelVerified = record.resolvedModelVerified === true;

  let requestedModelId = typeof record.requestedModelId === "string" && record.requestedModelId.trim()
    ? record.requestedModelId.trim()
    : undefined;

  let requestedModelVerifiedId = typeof record.requestedModelVerifiedId === "string" && record.requestedModelVerifiedId.trim()
    ? record.requestedModelVerifiedId.trim()
    : undefined;
  const requestedModelVendor = typeof record.requestedModelVendor === "string"
    && record.requestedModelVendor.trim()
    ? record.requestedModelVendor.trim()
    : undefined;
  const requestedModelArgument = typeof record.requestedModelArgument === "string"
    && record.requestedModelArgument.trim()
    ? record.requestedModelArgument.trim()
    : undefined;
  const requestedModelVerified = record.requestedModelVerified === true;

  const judgedAgentId = typeof record.judgedAgentId === "string" && record.judgedAgentId.trim()
    ? record.judgedAgentId.trim()
    : undefined;

  const judgedAgentName = typeof record.judgedAgentName === "string" && record.judgedAgentName.trim()
    ? record.judgedAgentName.trim()
    : undefined;

  const judgeId = typeof record.judgeId === "string" && record.judgeId.trim()
    ? record.judgeId.trim()
    : undefined;

  const judgeName = typeof record.judgeName === "string" && record.judgeName.trim()
    ? record.judgeName.trim()
    : undefined;

  const domain = typeof record.domain === "string" && record.domain.trim()
    ? record.domain.trim()
    : undefined;

  const complexity = normalizeComplexity(record.complexity) ?? undefined;

  return {
    requestId,
    timestamp,
    resolvedModelId,
    resolvedModelVendor,
    resolvedModelVerified,
    requestedModelId,
    requestedModelVerifiedId,
    requestedModelVendor,
    requestedModelArgument,
    requestedModelVerified,
    judgedAgentId,
    judgedAgentName,
    judgeId,
    judgeName,
    domain,
    complexity,
  };
}

function getJudgeContextByRequestId(
  contextRecords: unknown,
  requestId: unknown,
): JudgeContextRecord | null {
  if (!Array.isArray(contextRecords) || typeof requestId !== "string" || !requestId) return null;

  const record = contextRecords.find((entry) =>
    isJsonRecord(entry) && entry.requestId === requestId);
  return record ? normalizeJudgeContextRecord(record) : null;
}

function summarizeJudgeVerdicts(verdicts: unknown): JsonRecord {
  const records = normalizeJudgeVerdictHistory(verdicts);
  const counts: Record<string, number> = {};
  for (const verdict of JUDGE_VERDICTS) {
    counts[verdict] = records.filter(r => r.verdict === verdict).length;
  }
  return {
    total: records.length,
    ...counts,
    records: records,
  };
}

interface TopJudgeModel {
  id: string;
  vendor: string | undefined;
  label: string;
  sampleCount: number;
  byVerdict: Record<string, number>;
}

function summarizeTopJudgeModels(verdicts: unknown, limit: unknown = 5): TopJudgeModel[] {
  const records = normalizeJudgeVerdictHistory(verdicts);
  const models = new Map<string, TopJudgeModel>();
  for (const record of records) {
    const id = record.requestedModelVerifiedId
      || record.resolvedModelId
      || record.requestedModelId;
    if (!id) continue;
    const key = id;
    if (!models.has(key)) {
      models.set(key, {
        id,
        vendor: id === record.resolvedModelId
          && typeof record.resolvedModelVendor === "string"
          ? record.resolvedModelVendor
          : undefined,
        label: id,
        sampleCount: 0,
        byVerdict: Object.fromEntries(JUDGE_VERDICTS.map((verdict) => [verdict, 0])),
      });
    }
    const model = models.get(key);
    if (model) {
      model.sampleCount += 1;
      model.byVerdict[record.verdict] = (model.byVerdict[record.verdict] ?? 0) + 1;
    }
  }
  const topLimit = typeof limit === "number" && Number.isInteger(limit) && limit > 0 ? limit : 5;
  return [...models.values()]
    .filter((model): model is TopJudgeModel => Boolean(model))
    .sort((left, right) =>
      right.sampleCount - left.sampleCount
      || left.label.localeCompare(right.label),
    )
    .slice(0, topLimit);
}

function summarizeJudgeMetrics(verdicts: unknown): JsonRecord {
  const records = normalizeJudgeVerdictHistory(verdicts);
  const verifiedRecords = records.filter(r => r.resolvedModelVerified === true);

  if (records.length === 0) {
    return {
      total: 0,
      byVerdict: { approved: 0, needs_revision: 0, rejected: 0, needs_input: 0 },
      revisionMetrics: { totalTasks: 0, tasksWithRevisions: 0, averageRevisions: 0, convergedTasks: 0 },
      latencyMetrics: { p50: undefined, p90: undefined, p99: undefined, min: undefined, max: undefined, average: undefined, count: 0 },
      evidenceMetrics: { average: undefined, min: undefined, max: undefined, completeCount: 0, count: 0 },
      defectMetrics: { categories: [], totalDefects: 0, topCategory: undefined },
      scopeMetrics: { violationTypes: [], totalViolations: 0, topViolation: undefined },
      consistencyMetrics: { average: undefined, min: undefined, max: undefined, count: 0 },
      verifiedModelMetrics: { total: 0, byVerdict: { approved: 0, needs_revision: 0, rejected: 0, needs_input: 0 } },
      topModels: [],
    };
  }

  // Calculate basic metrics
  const latencies = records
    .filter((r): r is JudgeVerdictRecord & { latencyMs: number } =>
      typeof r.latencyMs === "number")
    .map(r => r.latencyMs);
  const avgLatencyMs = latencies.length > 0
    ? latencies.reduce((a, b) => a + b, 0) / latencies.length
    : undefined;

  const completenessValues = records
    .filter((r): r is JudgeVerdictRecord & { evidenceCompleteness: number } =>
      typeof r.evidenceCompleteness === "number")
    .map(r => r.evidenceCompleteness);
  const avgEvidenceCompleteness = completenessValues.length > 0
    ? completenessValues.reduce((a, b) => a + b, 0) / completenessValues.length
    : undefined;

  const consistencyValues = records
    .filter((r): r is JudgeVerdictRecord & { consistencyScore: number } =>
      typeof r.consistencyScore === "number")
    .map(r => r.consistencyScore);
  const avgConsistencyScore = consistencyValues.length > 0
    ? consistencyValues.reduce((a, b) => a + b, 0) / consistencyValues.length
    : undefined;

  // Count defect categories - count total occurrences across all records
  const defectCategoryCounts: Record<string, number> = {};
  for (const category of DEFECT_CATEGORIES) {
    defectCategoryCounts[category] = records.reduce((count, r) =>
      count + (r.defectCategories ? r.defectCategories.filter(c => c === category).length : 0), 0);
  }

  // Calculate total defect instances (not just unique categories per record)
  const totalDefectInstances = records.reduce((sum, r) =>
    sum + (r.defectCategories ? r.defectCategories.length : 0), 0);

  // Count scope violations - count total occurrences across all records
  const scopeViolationCounts: Record<string, number> = {};
  for (const violation of SCOPE_VIOLATION_TYPES) {
    scopeViolationCounts[violation] = records.reduce((count, r) =>
      count + (r.scopeViolations ? r.scopeViolations.filter(v => v === violation).length : 0), 0);
  }

  // Calculate total violation instances
  const totalViolationInstances = records.reduce((sum, r) =>
    sum + (r.scopeViolations ? r.scopeViolations.length : 0), 0);

  return {
    total: records.length,
    byVerdict: summarizeJudgeVerdicts(verdicts),
    avgLatencyMs,
    avgEvidenceCompleteness,
    avgConsistencyScore,
    byDefectCategory: defectCategoryCounts,
    byScopeViolation: scopeViolationCounts,
    // Slice 2 metrics (stub implementations for compatibility)
    revisionMetrics: {
      totalTasks: records.length,
      tasksWithRevisions: records.filter(r => r.revisionCount && r.revisionCount > 0).length,
      averageRevisions: records.filter(r => r.revisionCount !== undefined).length > 0
        ? records.reduce((sum, r) => sum + (r.revisionCount || 0), 0) / records.filter(r => r.revisionCount !== undefined).length
        : 0,
      convergedTasks: records.filter(r => r.isConverged === true).length,
      convergenceRate: records.filter(r => r.isConverged !== undefined).length > 0
        ? records.filter(r => r.isConverged === true).length / records.filter(r => r.isConverged !== undefined).length
        : undefined,
      averageConvergenceIterations: records.filter(r => r.isConverged === true && r.revisionCount !== undefined).length > 0
        ? records.filter(r => r.isConverged === true).reduce((sum, r) => sum + (r.revisionCount || 0), 0) / records.filter(r => r.isConverged === true && r.revisionCount !== undefined).length
        : undefined,
    },
    latencyMetrics: {
      ...calculateLatencyPercentiles(records),
    },
    evidenceMetrics: {
      average: avgEvidenceCompleteness,
      min: completenessValues.length > 0 ? Math.min(...completenessValues) : undefined,
      max: completenessValues.length > 0 ? Math.max(...completenessValues) : undefined,
      completeCount: completenessValues.filter(v => v === 100).length,
      count: completenessValues.length,
    },
    defectMetrics: {
      categories: Object.entries(defectCategoryCounts).filter(([_, count]) => count > 0),
      totalDefects: totalDefectInstances,
      topCategory: Object.entries(defectCategoryCounts)
        .filter(([_, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])[0] || undefined,
    },
    scopeMetrics: {
      violationTypes: Object.entries(scopeViolationCounts).filter(([_, count]) => count > 0),
      totalViolations: totalViolationInstances,
      tasksWithViolations: records.filter(r => r.scopeViolations && r.scopeViolations.length > 0).length,
      averageAdherenceScore: records.filter(r => r.scopeAdherenceScore !== undefined).length > 0
        ? records.reduce((sum, r) => sum + (r.scopeAdherenceScore || 0), 0) / records.filter(r => r.scopeAdherenceScore !== undefined).length
        : undefined,
      adherenceScoreCount: records.filter(r => r.scopeAdherenceScore !== undefined).length,
      topViolation: Object.entries(scopeViolationCounts)
        .filter(([_, count]) => count > 0)
        .sort((a, b) => b[1] - a[1])[0] || undefined,
    },
    consistencyMetrics: {
      average: avgConsistencyScore,
      min: consistencyValues.length > 0 ? Math.min(...consistencyValues) : undefined,
      max: consistencyValues.length > 0 ? Math.max(...consistencyValues) : undefined,
      count: consistencyValues.length,
    },
    verifiedModelMetrics: {
      total: verifiedRecords.length,
      byVerdict: summarizeJudgeVerdicts(verifiedRecords),
    },
    topModels: summarizeTopJudgeModels(records),
  };
}

function summarizeModelJudgeEvidence(
  verdicts: unknown,
  { vendor, id, domain }: { vendor?: string; id?: string; domain?: string } = {},
): JsonRecord {
  const records = normalizeJudgeVerdictHistory(verdicts).filter((record) =>
    record.resolvedModelVerified === true
    && (!vendor || record.resolvedModelVendor === vendor)
    && (!id || record.resolvedModelId === id)
    && (!domain || record.domain === domain),
  );
  if (!records.length) {
    return { sampleCount: 0, approvalRate: null, evidenceAverage: null, consistencyAverage: null, scopeViolationCount: 0 };
  }
  const evidenceValues = records
    .filter((record): record is JudgeVerdictRecord & { evidenceCompleteness: number } =>
      typeof record.evidenceCompleteness === "number"
      && Number.isFinite(record.evidenceCompleteness))
    .map((record) => record.evidenceCompleteness);
  const consistencyValues = records
    .filter((record): record is JudgeVerdictRecord & { consistencyScore: number } =>
      typeof record.consistencyScore === "number"
      && Number.isFinite(record.consistencyScore))
    .map((record) => record.consistencyScore);
  return {
    sampleCount: records.length,
    approvalRate: records.filter((record) => record.verdict === "approved").length / records.length,
    evidenceAverage: evidenceValues.length
      ? evidenceValues.reduce((total, value) => total + value, 0) / evidenceValues.length
      : null,
    consistencyAverage: consistencyValues.length
      ? consistencyValues.reduce((total, value) => total + value, 0) / consistencyValues.length
      : null,
    scopeViolationCount: records.reduce((total, record) =>
      total + (Array.isArray(record.scopeViolations) ? record.scopeViolations.length : 0), 0),
  };
}

function verifiedRoutingHistory(value: unknown): RoutingRecord[] {
  return normalizeRoutingHistory(value).filter((record) => record.resolvedModelVerified);
}

function routingInsightsEvidence(history: unknown, domain: unknown): RoutingRecord[] {
  return verifiedRoutingHistory(history).filter((record) =>
    (record.requestedModelVerifiedId || record.requestedModelId)
    && record.domain === domain,
  );
}

function summarizeRoutingHistory(history: unknown): Record<string, number> {
  const records = normalizeRoutingHistory(history);
  const counts = {
    total: records.length,
    approved: 0,
    needs_revision: 0,
    rejected: 0,
    needs_input: 0,
    unknown: 0,
    resolvedModelVerified: 0,
  };
  for (const record of records) {
    counts[record.outcome] = (counts[record.outcome] ?? 0) + 1;
    if (record.resolvedModelVerified) counts.resolvedModelVerified++;
  }
  return counts;
}

const ALWAYS_ENABLED_AGENT_IDS = ["Aro"];
const ORCHESTRATOR_DOMAIN = "Coordination";
const MISCELLANEOUS_DOMAIN = "Miscellaneous";

const SPECIAL_DOMAINS = {
  Aro: "Coordination",
  SpecificationAndCodeReviewer: "Code",
  PreflightJudge: "Coordination",
  QualityJudge: "Coordination",
  AgentOptimizer: "Coordination",
  ContextSummarizer: "Coordination",
  BrainstormingPartner: "Research",
  DiagramSpecialist: "Architecture",
};

function isAlwaysEnabled(agentId: unknown): boolean {
  return typeof agentId === "string" && ALWAYS_ENABLED_AGENT_IDS.includes(agentId);
}

function getAgentDomain(agentId: unknown, source: unknown = "", name: unknown = ""): string | null {
  if (typeof source !== "string") return null;
  const frontmatter = source.match(
    /^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/,
  )?.[1] ?? "";
  const declared = frontmatter
    .match(/^modelPolicyDomain:\s*(\S+)\s*$/m)?.[1];
  return resolveModelPolicyDomain(declared);
}

function groupAgentsByDomain(agents: unknown): {
  orchestrator: DiscoveredAgent[];
  domains: Array<{ name: string; members: DiscoveredAgent[] }>;
} {
  const agentList: DiscoveredAgent[] = Array.isArray(agents)
    ? agents.filter((agent): agent is DiscoveredAgent => isJsonRecord(agent))
    : [];
  const orchestrator = agentList.filter((agent) => isAlwaysEnabled(agent.id));
  const domainNames = [...new Set(
    agentList
      .filter((agent) => !isAlwaysEnabled(agent.id))
      .map((agent) => resolveModelPolicyDomain(
        agent.modelPolicyDomain
        ?? agent.classification?.domain,
      ))
      .filter((domain): domain is string => typeof domain === "string"),
  )].sort((left, right) => left.localeCompare(right));
  const domains = domainNames.map((domainName) => {
    const members = agentList
      .filter((agent) => agent.domain === domainName && !isAlwaysEnabled(agent.id))
      .sort((a, b) => String(a.name ?? "").localeCompare(String(b.name ?? "")));
    return { name: domainName, members };
  });
  return { orchestrator, domains };
}

function groupAgentsByProvider(agents: unknown): Array<{
  name: string;
  sourceType: "Plugin" | "Extension" | "Workspace" | "User";
  members: DiscoveredAgent[];
}> {
  const agentList: DiscoveredAgent[] = Array.isArray(agents)
    ? agents.filter((agent): agent is DiscoveredAgent => isJsonRecord(agent))
    : [];
  const pluginGroups = new Map<string, DiscoveredAgent[]>();
  const extensionGroups = new Map<string, DiscoveredAgent[]>();
  const workspaceAgents: DiscoveredAgent[] = [];
  const userAgents: DiscoveredAgent[] = [];

  for (const agent of agentList) {
    if (agent.provenance === "Workspace agent") {
      workspaceAgents.push(agent);
    } else if (agent.provenance === "User agent") {
      userAgents.push(agent);
    } else if (agent.sourceType === "Copilot plugin") {
      const pluginName = typeof agent.plugin === "string" && agent.plugin.trim()
        ? agent.plugin.trim()
        : typeof agent.provider === "string" && agent.provider.trim()
          ? agent.provider.trim()
          : "Other";

      if (!pluginGroups.has(pluginName)) {
        pluginGroups.set(pluginName, []);
      }
      pluginGroups.get(pluginName)?.push(agent);
    } else {
      // Extension agents
      const extensionName = typeof agent.provider === "string" && agent.provider.trim()
        ? agent.provider.trim()
        : "Other";

      if (!extensionGroups.has(extensionName)) {
        extensionGroups.set(extensionName, []);
      }
      extensionGroups.get(extensionName)?.push(agent);
    }
  }

  const result: Array<{
    name: string;
    sourceType: "Plugin" | "Extension" | "Workspace" | "User";
    members: DiscoveredAgent[];
  }> = [];

  for (const [pluginName, members] of [...pluginGroups.entries()].sort(([a], [b]) =>
    (a ?? "").localeCompare(b ?? ""))) {
    result.push({
      name: pluginName,
      sourceType: "Plugin",
      members: members.sort((left, right) =>
        String(left.name ?? "").localeCompare(String(right.name ?? ""))),
    });
  }

  for (const [extensionName, members] of [...extensionGroups.entries()].sort(([a], [b]) =>
    (a ?? "").localeCompare(b ?? ""))) {
    result.push({
      name: extensionName,
      sourceType: "Extension",
      members: members.sort((left, right) =>
        String(left.name ?? "").localeCompare(String(right.name ?? ""))),
    });
  }

  if (workspaceAgents.length > 0) {
    result.push({
      name: "Workspace",
      sourceType: "Workspace",
      members: workspaceAgents.sort((left, right) =>
        String(left.name ?? "").localeCompare(String(right.name ?? ""))),
    });
  }

  if (userAgents.length > 0) {
    result.push({
      name: "User",
      sourceType: "User",
      members: userAgents.sort((left, right) =>
        String(left.name ?? "").localeCompare(String(right.name ?? ""))),
    });
  }

  return result;
}

// Helper function to calculate percentile
function calculatePercentile(sortedValues: number[], percentile: number): number | null {
  if (sortedValues.length === 0) return null;
  const pos = (sortedValues.length - 1) * percentile / 100;
  const base = Math.floor(pos);
  const rest = pos - base;
  const baseValue = sortedValues[base];
  if (baseValue === undefined) return null;
  const nextValue = sortedValues[base + 1];
  if (nextValue !== undefined) {
    return baseValue + rest * (nextValue - baseValue);
  } else {
    return baseValue;
  }
}

// Helper function to calculate revision metrics
function calculateRevisionMetrics(records: JudgeVerdictRecord[]): JsonRecord {
  const revisionCounts = records
    .filter((r): r is JudgeVerdictRecord & { revisionCount: number } =>
      typeof r.revisionCount === "number")
    .map(r => r.revisionCount);
  const convergedRecords = records.filter(r => r.isConverged === true);
  const convergedWithRevisions = convergedRecords.filter(r => r.revisionCount !== undefined);

  if (revisionCounts.length === 0) {
    return {
      totalTasks: records.length,
      tasksWithRevisions: 0,
      averageRevisions: 0,
      convergedTasks: 0,
      convergenceRate: undefined,
      averageConvergenceIterations: undefined,
    };
  }

  return {
    totalTasks: records.length,
    tasksWithRevisions: revisionCounts.filter(c => c > 0).length,
    averageRevisions: revisionCounts.reduce((a, b) => a + b, 0) / records.length,
    convergedTasks: convergedRecords.length,
    convergenceRate: records.filter(r => r.isConverged !== undefined).length > 0
      ? (convergedRecords.length / records.filter(r => r.isConverged !== undefined).length) * 100
      : undefined,
    averageConvergenceIterations: convergedWithRevisions.length > 0
      ? convergedWithRevisions.reduce((sum, r) => sum + (r.convergenceIterations || 0), 0) / convergedWithRevisions.length
      : undefined,
  };
}

// Helper function to calculate latency percentiles
function calculateLatencyPercentiles(records: JudgeVerdictRecord[]): JsonRecord {
  const latencies = records
    .filter((r): r is JudgeVerdictRecord & { latencyMs: number } =>
      typeof r.latencyMs === "number")
    .map(r => r.latencyMs)
    .sort((a, b) => a - b);
  if (latencies.length === 0) {
    return {
      p50: undefined, p90: undefined, p99: undefined,
      min: undefined, max: undefined, average: undefined, count: 0
    };
  }
  const first = latencies[0];
  const last = latencies[latencies.length - 1];
  if (first === undefined || last === undefined) return {
    p50: null, p90: null, p99: null,
    min: undefined, max: undefined, average: undefined, count: 0,
  };
  return {
    p50: calculatePercentile(latencies, 50),
    p90: calculatePercentile(latencies, 90),
    p99: calculatePercentile(latencies, 99),
    min: first,
    max: last,
    average: latencies.reduce((a, b) => a + b, 0) / latencies.length,
    count: latencies.length,
  };
}

// Helper function to calculate consistency metrics
function calculateConsistencyMetrics(records: JudgeVerdictRecord[]): JsonRecord {
  const values = records
    .filter((r): r is JudgeVerdictRecord & { consistencyScore: number } =>
      typeof r.consistencyScore === "number")
    .map(r => r.consistencyScore);
  if (values.length === 0) {
    return { average: undefined, min: undefined, max: undefined, highConsistencyCount: 0, count: 0 };
  }
  return {
    average: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    highConsistencyCount: values.filter(v => v >= 80).length,
    count: values.length,
  };
}

// Helper function to calculate evidence completeness metrics
function calculateEvidenceCompletenessMetrics(records: JudgeVerdictRecord[]): JsonRecord {
  const values = records
    .filter((r): r is JudgeVerdictRecord & { evidenceCompleteness: number } =>
      typeof r.evidenceCompleteness === "number")
    .map(r => r.evidenceCompleteness);
  if (values.length === 0) {
    return { average: undefined, min: undefined, max: undefined, completeCount: 0, count: 0 };
  }
  return {
    average: values.reduce((a, b) => a + b, 0) / values.length,
    min: Math.min(...values),
    max: Math.max(...values),
    completeCount: values.filter(v => v === 100).length,
    count: values.length,
  };
}

// Helper function to calculate defect category metrics
function calculateDefectCategoryMetrics(records: JudgeVerdictRecord[]): JsonRecord {
  const categoryCounts: Record<string, number> = {};
  const totalDefects = records.reduce((sum, r) =>
    sum + (r.defectCategories ? r.defectCategories.length : 0), 0);

  for (const category of DEFECT_CATEGORIES) {
    categoryCounts[category] = records.reduce((count, r) =>
      count + (r.defectCategories ? r.defectCategories.filter(c => c === category).length : 0), 0);
  }

  const categories = Object.entries(categoryCounts).filter(([_, count]) => count > 0);
  const topCategory = categories.length > 0
    ? categories.sort((a, b) => b[1] - a[1])[0]
    : undefined;

  return { categories, totalDefects, topCategory };
}

// Helper function to calculate scope violation metrics
function calculateScopeViolationMetrics(records: JudgeVerdictRecord[]): JsonRecord {
  const violationCounts: Record<string, number> = {};
  const totalViolations = records.reduce((sum, r) =>
    sum + (r.scopeViolations ? r.scopeViolations.length : 0), 0);

  for (const violation of SCOPE_VIOLATION_TYPES) {
    violationCounts[violation] = records.reduce((count, r) =>
      count + (r.scopeViolations ? r.scopeViolations.filter(v => v === violation).length : 0), 0);
  }

  const violationTypes = Object.entries(violationCounts).filter(([_, count]) => count > 0);
  const topViolation = violationTypes.length > 0
    ? violationTypes.sort((a, b) => b[1] - a[1])[0]
    : undefined;

  const adherenceScores = records
    .filter((r): r is JudgeVerdictRecord & { scopeAdherenceScore: number } =>
      typeof r.scopeAdherenceScore === "number")
    .map(r => r.scopeAdherenceScore);
  const tasksWithViolations = records.filter(r => r.scopeViolations && r.scopeViolations.length > 0).length;
  const averageAdherenceScore = adherenceScores.length > 0
    ? adherenceScores.reduce((a, b) => a + b, 0) / adherenceScores.length
    : undefined;

  return {
    violationTypes,
    totalViolations,
    topViolation,
    tasksWithViolations,
    averageAdherenceScore,
    adherenceScoreCount: adherenceScores.length
  };
}

function getExtensionProviderName(
  extension: unknown,
  extensionId: unknown,
): string {
  const extensionRecord = isHostRecord(extension) ? extension : null;
  const packageJSON = isHostRecord(extensionRecord?.packageJSON)
    ? extensionRecord.packageJSON
    : null;
  const displayName = typeof packageJSON?.displayName === "string"
    ? packageJSON.displayName.trim()
    : "";
  if (displayName) return displayName;

  const name = typeof packageJSON?.name === "string"
    ? packageJSON.name.trim()
    : "";
  if (name) return name;

  return typeof extensionId === "string" ? extensionId : "";
}

function discoverInstalledCopilotPlugins(
  copilotHome: unknown = path.join(os.homedir(), ".copilot"),
): { directory: string; plugins: CopilotPluginPackage[]; unexpectedLayout: boolean } {
  const home = typeof copilotHome === "string"
    ? copilotHome
    : path.join(os.homedir(), ".copilot");
  const installedPluginsDirectory = path.join(home, "installed-plugins");
  return discoverCopilotPluginPackages(installedPluginsDirectory, 2);
}

function discoverCopilotPluginPackages(
  directory: string,
  marketplaceDepth = 2,
): { directory: string; plugins: CopilotPluginPackage[]; unexpectedLayout: boolean } {
  const plugins: CopilotPluginPackage[] = [];
  let unexpectedLayout = false;
  const visit = (currentDirectory: string, depth: number): void => {
    const entries = readAgentDirectoryIfPresent(currentDirectory, {
      withFileTypes: true,
    });
    if (!entries) return;
    for (const entry of entries) {
      if (entry.isDirectory()) {
        visit(path.join(currentDirectory, entry.name), depth + 1);
        continue;
      }
      if (entry.name !== "plugin.json" || depth > marketplaceDepth + 1) {
        unexpectedLayout = true;
        continue;
      }
      let manifest: unknown;
      let manifestReadable = false;
      const manifestSource = readAgentTextFileIfPresent(
        path.join(currentDirectory, entry.name),
      );
      if (manifestSource === null) continue;
      try {
        manifest = JSON.parse(manifestSource);
      } catch (error) {
        if (!(error instanceof SyntaxError)) unexpectedLayout = true;
      }
      const manifestRecord = isJsonRecord(manifest) ? manifest : null;
      if (manifestRecord) {
        manifestReadable = typeof manifestRecord.name === "string"
          && manifestRecord.name.trim().length > 0;
      }
      if (!manifestReadable) unexpectedLayout = true;
      const relative = path.relative(directory, currentDirectory);
      const segments = relative ? relative.split(path.sep) : [];
      plugins.push({
        directory: currentDirectory,
        marketplace: segments.length > 1 && typeof segments[0] === "string"
          ? segments[0]
          : "_direct",
        name: manifestReadable
          ? String(manifestRecord?.name).trim()
          : path.basename(currentDirectory),
        manifest,
        manifestReadable,
      });
    }
  };
  visit(directory, 0);

  return {
    directory,
    plugins,
    unexpectedLayout,
  };
}

function discoverSyncedCopilotPluginPackages(directory: string): CopilotPluginPackage[] {
  const plugins: CopilotPluginPackage[] = [];
  const readDirectories = (candidate: string): fs.Dirent[] => {
    return (readAgentDirectoryIfPresent(candidate, { withFileTypes: true }) ?? [])
      .filter((entry) => entry.isDirectory());
  };
  for (const sync of readDirectories(directory)) {
    for (const nonce of readDirectories(path.join(directory, sync.name))) {
      const pluginDirectory = path.join(directory, sync.name, nonce.name);
      const manifestPath = path.join(pluginDirectory, ".plugin", "plugin.json");
      let manifest: unknown;
      const manifestSource = readAgentTextFileIfPresent(manifestPath);
      if (manifestSource === null) continue;
      try {
        manifest = JSON.parse(manifestSource);
      } catch {
        continue;
      }
      const manifestRecord = isJsonRecord(manifest) ? manifest : null;
      plugins.push({
        directory: pluginDirectory,
        marketplace: sync.name,
        name: typeof manifestRecord?.name === "string" && manifestRecord.name.trim()
          ? manifestRecord.name.trim()
          : nonce.name,
        manifest,
        manifestReadable: true,
        synced: true,
      });
    }
  }
  return plugins;
}

function copilotPluginMatchesName(plugin: unknown, name: unknown): boolean {
  if (!isJsonRecord(plugin) || typeof name !== "string") return false;
  const normalizedName = name.trim().toLowerCase();
  if (plugin.manifestReadable && typeof plugin.name === "string"
    && plugin.name.trim().toLowerCase() === normalizedName) return true;
  const manifest = isJsonRecord(plugin.manifest) ? plugin.manifest : null;
  if (!manifest) return false;
  return ["name", "id", "slug"].some((field) =>
    typeof manifest[field] === "string"
    && manifest[field].trim().toLowerCase() === normalizedName);
}

function getCopilotPluginInstallationDetails(
  pluginNames: unknown = getAroMarketplacePluginNames(),
  copilotHome: unknown = path.join(os.homedir(), ".copilot"),
  options: unknown = {},
): Record<string, JsonRecord> {
  const names = Array.isArray(pluginNames)
    ? pluginNames.filter((name): name is string => typeof name === "string")
    : [];
  const home = typeof copilotHome === "string" ? copilotHome : path.join(os.homedir(), ".copilot");
  const optionsRecord = isJsonRecord(options) ? options : {};
  let discovery;
  try {
    discovery = discoverInstalledCopilotPlugins(home);
  } catch {
    return Object.fromEntries(names.map((name) => [name, {
      state: "Unknown",
      version: null,
      versions: [],
      reason: "discovery-failed",
    }]));
  }

  let syncedPlugins = [];
  const syncedRoots = Array.isArray(optionsRecord.syncedPluginRoots)
    ? optionsRecord.syncedPluginRoots
    : [];
  try {
    for (const root of syncedRoots) {
      const directory = typeof root === "string" ? root : root?.directory;
      if (typeof directory === "string") {
        syncedPlugins.push(...discoverSyncedCopilotPluginPackages(directory));
      }
    }
  } catch {
    return Object.fromEntries(names.map((name) => [name, {
      state: "Unknown",
      version: null,
      versions: [],
      reason: "discovery-failed",
    }]));
  }

  return Object.fromEntries(names.map((name) => {
    const matches = [...discovery.plugins, ...syncedPlugins]
      .filter((plugin) => copilotPluginMatchesName(plugin, name));
    if (matches.length === 0) {
      return [name, {
        state: discovery.unexpectedLayout ? "Unknown" : "Missing",
        version: null,
        versions: [],
        reason: discovery.unexpectedLayout
          ? "unverified-layout"
          : "not-installed",
      }];
    }

    const detectedVersions = matches.map((plugin) => {
      const manifest = isJsonRecord(plugin.manifest) ? plugin.manifest : null;
      const version = manifest?.version;
      return typeof version === "string" && version.trim()
        ? version.trim()
        : null;
    });
    const versions = [...new Set(detectedVersions.filter((version): version is string =>
      typeof version === "string"))].sort();
    if (versions.length === 1 && detectedVersions.every(Boolean)) {
      return [name, {
        state: "Installed",
        version: versions[0],
        versions,
        reason: null,
      }];
    }

    return [name, {
      state: "Unknown",
      version: null,
      versions,
      reason: versions.length > 1
        ? "conflicting-versions"
        : "unreadable-version",
    }];
  }));
}

function getCopilotPluginInstallationStates(
  pluginNames: unknown = getAroMarketplacePluginNames(),
  copilotHome: unknown = path.join(os.homedir(), ".copilot"),
  options: unknown = {},
): Record<string, string> {
  const names = Array.isArray(pluginNames)
    ? pluginNames.filter((name): name is string => typeof name === "string")
    : [];
  const home = typeof copilotHome === "string" ? copilotHome : path.join(os.homedir(), ".copilot");
  const optionsRecord = isJsonRecord(options) ? options : {};
  let discovery;
  try {
    discovery = discoverInstalledCopilotPlugins(home);
  } catch {
    return Object.fromEntries(names.map((name) => [name, "Unknown"]));
  }

  let syncedPlugins = [];
  const syncedRoots = Array.isArray(optionsRecord.syncedPluginRoots)
    ? optionsRecord.syncedPluginRoots
    : [];
  for (const root of syncedRoots) {
    const directory = typeof root === "string" ? root : root?.directory;
    if (typeof directory === "string") {
      syncedPlugins.push(...discoverSyncedCopilotPluginPackages(directory));
    }
  }

  return Object.fromEntries(names.map((name) => {
    const installed = [...discovery.plugins, ...syncedPlugins]
      .some((plugin) => copilotPluginMatchesName(plugin, name));
    return [
      name,
      installed ? "Installed"
        : discovery.unexpectedLayout ? "Unknown" : "Missing",
    ];
  }));
}

function getCopilotPluginStateReason(state: unknown): string | null {
  if (state === "Missing") return "Plugin not installed";
  if (state === "Unknown") return "Plugin state could not be verified";
  return null;
}

function recordDiscoveredAgent(
  collection: unknown,
  agent: unknown,
): void {
  const agentRecord = isJsonRecord(agent) ? agent : null;
  if (!agentRecord) return;
  const canonicalKey = getCanonicalAgentIdentityKey(agentRecord);
  const sameIdentity = (existing: unknown): boolean => {
    if (!isJsonRecord(existing)) return false;
    const existingCanonicalKey = getCanonicalAgentIdentityKey(existing);
    if (canonicalKey && existingCanonicalKey === canonicalKey) return true;
    return Boolean(
      agentRecord.runtimeId
      && existing.runtimeId === agentRecord.runtimeId
    ) || Boolean(
      agentRecord.filePath
      && existing.filePath === agentRecord.filePath
    );
  };
  const mergeIdentity = (existing: unknown): DiscoveredAgent => {
    const existingRecord = isJsonRecord(existing) ? existing : {};
    const aliases: string[] = [...new Set([
      ...(Array.isArray(existingRecord.aliases) ? existingRecord.aliases : []),
      ...(Array.isArray(agentRecord.aliases) ? agentRecord.aliases : []),
    ].filter((alias) =>
      typeof alias === "string" && alias.trim().length > 0))];
    const canonicalName: string | null = typeof existingRecord.canonicalName === "string"
      && existingRecord.canonicalName.trim()
      ? existingRecord.canonicalName
      : typeof existingRecord.name === "string" && existingRecord.name.trim()
        ? existingRecord.name
        : typeof agentRecord.canonicalName === "string"
          ? agentRecord.canonicalName
          : typeof agentRecord.name === "string"
            ? agentRecord.name
            : null;
    return {
      ...agentRecord,
      ...existingRecord,
      id: typeof existingRecord.id === "string"
        ? existingRecord.id
        : typeof agentRecord.id === "string"
          ? agentRecord.id
          : null,
      canonicalId: typeof existingRecord.canonicalId === "string"
        ? existingRecord.canonicalId
        : typeof agentRecord.canonicalId === "string"
          ? agentRecord.canonicalId
          : null,
      canonicalName,
      name: canonicalName,
      runtimeId: typeof existingRecord.runtimeId === "string"
        ? existingRecord.runtimeId
        : typeof agentRecord.runtimeId === "string"
          ? agentRecord.runtimeId
          : null,
      providerQualifiedId: typeof existingRecord.providerQualifiedId === "string"
        ? existingRecord.providerQualifiedId
        : typeof agentRecord.providerQualifiedId === "string"
          ? agentRecord.providerQualifiedId
          : null,
      aliases,
    };
  };
  if (Array.isArray(collection)) {
    const existingIndex = collection.findIndex(sameIdentity);
    if (existingIndex >= 0) {
      collection[existingIndex] = mergeIdentity(collection[existingIndex]);
    } else {
      collection.push(agentRecord);
    }
    return;
  }
  if (!(collection instanceof Map)) return;
  const existingEntry = [...collection.entries()].find(([, existing]) =>
    sameIdentity(existing));
  if (existingEntry) {
    collection.set(existingEntry[0], mergeIdentity(existingEntry[1]));
    return;
  }
  const key = canonicalKey || agentRecord.id || agentRecord.runtimeId || agentRecord.filePath;
  collection.set(key, agentRecord);
}

function discoverCopilotPluginAgents(
  agentsById: unknown,
  pluginRoots: unknown,
): void {
  const roots: JsonRecord[] = typeof pluginRoots === "string"
    ? [{
      directory: path.join(pluginRoots, "installed-plugins"),
      marketplaceDepth: 2,
    }]
    : Array.isArray(pluginRoots)
      ? pluginRoots.filter((root): root is JsonRecord => isJsonRecord(root))
      : [];
  for (const pluginRoot of roots) {
    if (typeof pluginRoot.directory !== "string") continue;
    const standardDiscovery = discoverCopilotPluginPackages(
      pluginRoot.directory,
      typeof pluginRoot.marketplaceDepth === "number"
        ? pluginRoot.marketplaceDepth
        : 2,
    );
    const plugins = [
      ...standardDiscovery.plugins,
      ...(pluginRoot.layout === "synced"
        ? discoverSyncedCopilotPluginPackages(pluginRoot.directory)
        : []),
    ];
    for (const plugin of plugins) {
      const agentsDirectory = plugin.synced
        ? path.join(plugin.directory, "agents")
        : path.join(plugin.directory, "com.github.copilot", "agents");
      const provider = plugin.synced ? "VS Code Synced Data" : plugin.name;
      const sourceType = plugin.synced
        ? "VS Code Synced Data"
        : "Copilot plugin";
      const entries = readAgentDirectoryIfPresent(agentsDirectory, {
        withFileTypes: true,
      });
      if (!entries) continue;
      for (const entry of entries) {
        if (!(entry.isFile() || entry.isSymbolicLink())
          || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
        const filePath = path.join(agentsDirectory, entry.name);
        const source = readAgentTextFileIfPresent(filePath);
        if (source === null) continue;
        const id = getAgentId(entry.name);
        if (!id) continue;
        const name = getAgentDisplayName(parseAgentName(source, id), id);

        const providerString = plugin.marketplace === "_direct"
          ? "_direct"
          : plugin.marketplace;
        const pluginDescription = provider;

        const runtimeId = plugin.synced ? null : `${provider}:${id}`;
        const providerQualifiedId = plugin.synced ? null : runtimeId;
        const slashAlias = plugin.synced
          ? `VS Code Synced Data/${id}`
          : `${provider}/${id}`;
        recordDiscoveredAgent(agentsById, createDiscoveredAgentIdentity({
          id,
          name,
          domain: getAgentDomain(id, source, name),
          enabled: true,
          filePath,
          source,
          provider,
          manageable: false,
          provenance: plugin.synced
            ? "VS Code Synced Data"
            : `${sourceType} (${plugin.marketplace})`,
          marketplace: plugin.marketplace,
          plugin: provider,
          sourceType,
          runtimeStatus: plugin.synced
            ? "Discovered on disk"
            : "Installed",
          providerDisplay: providerString,
          description: pluginDescription,
        }, {
          runtimeId,
          providerQualifiedId,
          filePath,
          aliases: [
            slashAlias,
            ...(plugin.synced ? [`VS Code Synced Data:${id}`] : []),
          ],
        }));
      }
    }
  }
}

function getHostAgentDiscoveryRoots(
  vscode: unknown,
  copilotHome: string,
  options: unknown = {},
): {
  pluginRoots: JsonRecord[];
  syncedAgentDirectories: JsonRecord[];
} {
  const optionsRecord = isJsonRecord(options) ? options : {};
  const pluginRoots: JsonRecord[] = [{
    directory: path.join(copilotHome, "installed-plugins"),
    marketplaceDepth: 2,
    source: "Copilot installed plugins",
  }];
  const syncedAgentDirectories: JsonRecord[] = [];
  const globalStorageUri = isJsonRecord(optionsRecord.globalStorageUri)
    ? optionsRecord.globalStorageUri
    : null;
  const extensionStoragePath = typeof optionsRecord.extensionGlobalStoragePath === "string"
    ? optionsRecord.extensionGlobalStoragePath
    : typeof globalStorageUri?.fsPath === "string"
      ? globalStorageUri.fsPath
      : null;
  if (extensionStoragePath) {
    const globalStorageDirectory = path.dirname(extensionStoragePath);
    const copilotStorageDirectory = path.join(
        globalStorageDirectory,
        "github.copilot-chat",
    );
    const userDataDirectory = path.dirname(globalStorageDirectory);
    pluginRoots.push({
        directory: path.join(copilotStorageDirectory, "agentPlugins"),
        marketplaceDepth: 2,
        layout: "synced",
        source: "VS Code agent plugin sync cache",
    });
    syncedAgentDirectories.push(
        {
          directory: path.join(copilotStorageDirectory, "agents"),
          source: "VS Code Synced Data",
        },
        {
          directory: path.join(userDataDirectory, "sync", "agents"),
          source: "VS Code Synced Data",
        },
        {
          directory: path.join(userDataDirectory, "prompts"),
          source: "VS Code Synced Data",
        },
    );
  }
  for (const root of Array.isArray(optionsRecord.agentPluginRoots)
    ? optionsRecord.agentPluginRoots
    : []) {
    if (typeof root === "string") {
        pluginRoots.push({ directory: root, marketplaceDepth: 2, source: root });
    } else if (isJsonRecord(root) && typeof root.directory === "string") {
        pluginRoots.push({ ...root });
    }
  }
  for (const root of Array.isArray(optionsRecord.syncedAgentRoots)
    ? optionsRecord.syncedAgentRoots
    : []) {
    if (typeof root === "string") {
        syncedAgentDirectories.push({ directory: root, source: "VS Code Synced Data" });
    } else if (isJsonRecord(root) && typeof root.directory === "string") {
        syncedAgentDirectories.push({ ...root });
    }
  }
  return {
    pluginRoots: pluginRoots.filter((root): root is JsonRecord & { directory: string } =>
      typeof root.directory === "string",
    ).filter(
      (root, index, roots) => roots.findIndex((candidate) =>
        path.resolve(candidate.directory) === path.resolve(root.directory),
      ) === index,
    ),
    syncedAgentDirectories: syncedAgentDirectories.filter(
      (root): root is JsonRecord & { directory: string } =>
        typeof root.directory === "string",
    ).filter(
      (root, index, roots) => roots.findIndex((candidate) =>
        path.resolve(candidate.directory) === path.resolve(root.directory),
      ) === index,
    ),
  };
}

function getAgents(
  vscode: VscodeApi,
  copilotHome: unknown = path.join(os.homedir(), ".copilot"),
  options: unknown = {},
): DiscoveredAgent[] {
  let resolvedOptions = isJsonRecord(options) ? options : {};
  if (isJsonRecord(copilotHome)) {
    resolvedOptions = copilotHome;
    copilotHome = path.join(os.homedir(), ".copilot");
  }
  if (typeof copilotHome !== "string") {
    copilotHome = path.join(os.homedir(), ".copilot");
  }
  const resolvedCopilotHome: string = typeof copilotHome === "string"
    ? copilotHome
    : path.join(os.homedir(), ".copilot");
  const extensionsApi = isHostRecord(vscode)
    && isHostRecord(vscode.extensions)
    ? vscode.extensions
    : null;
  const normalizeHostExtension = (value: unknown): ExtensionApi | null => {
    if (!isHostRecord(value) || typeof value.id !== "string") return null;
    return {
      id: value.id,
      ...(isHostRecord(value.packageJSON)
        ? { packageJSON: value.packageJSON }
        : {}),
      ...(typeof value.extensionPath === "string"
        ? { extensionPath: value.extensionPath }
        : {}),
      ...(typeof value.isActive === "boolean"
        ? { isActive: value.isActive }
        : {}),
    };
  };
  const managementExtension = typeof extensionsApi?.getExtension === "function"
    ? normalizeHostExtension(extensionsApi.getExtension(MANAGEMENT_EXTENSION_ID))
    : null;
  const knownSources = [
    {
      extensionId: MANAGEMENT_EXTENSION_ID,
      providerName: "Aro Management for Copilot",
      extension: managementExtension,
    },
  ].filter((source): source is {
    extensionId: string;
    providerName: string;
    extension: ExtensionApi;
  } => Boolean(source.extension));
  const installedSources = (Array.isArray(extensionsApi?.all)
    ? extensionsApi.all
      .map(normalizeHostExtension)
      .filter((extension): extension is ExtensionApi => Boolean(extension))
    : [])
    .map((extension) => ({
      extensionId: extension.id,
      extension,
    }))
    .filter(({ extension }) => (
      getExtensionChatAgentContributions(extension?.packageJSON).length > 0
    ));
  const explicitSources = (Array.isArray(resolvedOptions.extensionSources)
    ? resolvedOptions.extensionSources
      .map(normalizeHostExtension)
      .filter((extension): extension is ExtensionApi => Boolean(extension))
      .map((extension) => ({
        extensionId: extension.id,
        extension,
      }))
    : []);
  const sourcesById = new Map<string, {
    extensionId: string;
    providerName?: string;
    extension: ExtensionApi;
  }>();
  for (const source of [...explicitSources, ...knownSources, ...installedSources]) {
    if (!source.extensionId || sourcesById.has(source.extensionId)) continue;
    sourcesById.set(source.extensionId, source);
  }
  const sources = [...sourcesById.values()];
  const discoveredAgents: DiscoveredAgent[] = [];

  for (const { extension, extensionId, providerName } of sources) {
    const provider = providerName || getExtensionProviderName(extension, extensionId);
    const contributions = getExtensionChatAgentContributions(extension.packageJSON);
    for (const contribution of contributions) {
      if (typeof contribution.path !== "string") continue;
      const agentPath = contribution.path;
      const id = getAgentId(agentPath);
      if (!id) continue;
      if (typeof extension.extensionPath !== "string") continue;
      const filePath = path.join(extension.extensionPath, agentPath);
      const source = readAgentTextFileIfPresent(filePath);
      if (source === null) continue;
      const name = getAgentDisplayName(parseAgentName(source, id), id);
      const manifestName = typeof extension.packageJSON?.name === "string"
        && extension.packageJSON.name.trim()
        ? extension.packageJSON.name.trim()
        : extensionId.split(".").slice(1).join(".") || extensionId;
      const runtimeId = `${manifestName}:${id}`;
      const slashAlias = `${extensionId}/${id}`;
      recordDiscoveredAgent(discoveredAgents, createDiscoveredAgentIdentity({
        id,
        name,
        domain: getAgentDomain(id, source, name),
        enabled: true,
        filePath,
        source,
        provider,
        manageable: true,
        provenance: `${provider} extension`,
        runtimeStatus: "Configured",
        sourceType: "Extension",
        extensionId,
        runtimeIdentityAvailable: extension.isActive === true,
        runtimeExposed: extension.isActive === true,
        runtimeExposureState: extension.isActive === true
          ? "exposed"
          : "unverified",
        runtimeExposureEvidence: extension.isActive === true
          ? {
            source: "active-extension-chat-agent-contribution",
            runtimeAgentId: runtimeId,
            runtimeAgentName: name,
          }
          : null,
      }, {
        runtimeId,
        providerQualifiedId: runtimeId,
        filePath,
        aliases: [slashAlias, `${manifestName}/${id}`],
      }));
    }
  }

  const userAgentsDirectory = path.join(resolvedCopilotHome, "agents");
  const externalDirectories = [];
  const workspaceApi = isHostRecord(vscode)
    && isHostRecord(vscode.workspace)
    ? vscode.workspace
    : null;
  const workspaceFolders = Array.isArray(workspaceApi?.workspaceFolders)
    ? workspaceApi.workspaceFolders
    : [];
  for (const folder of workspaceFolders) {
    const uri = isJsonRecord(folder) && isJsonRecord(folder.uri)
      ? folder.uri
      : null;
    const fsPath = uri?.fsPath;
    if (typeof fsPath === "string" && fsPath.length > 0) {
      externalDirectories.push(path.join(fsPath, ".github", "agents"));
    }
  }
  externalDirectories.push(userAgentsDirectory);

  const hostRoots = getHostAgentDiscoveryRoots(vscode, resolvedCopilotHome, resolvedOptions);
  discoverCopilotPluginAgents(
    discoveredAgents,
    hostRoots.pluginRoots,
  );

  const standaloneAgentDirectories: Array<{
    directory: string;
    provider: string;
    sourceType: string;
  }> = [
    ...externalDirectories.map((directory, index) => ({
      directory,
      provider: index < externalDirectories.length - 1 ? "Workspace" : "User",
      sourceType: index < externalDirectories.length - 1
        ? "Workspace agent"
        : "User agent",
    })),
    ...hostRoots.syncedAgentDirectories
      .filter((root) => typeof root.directory === "string")
      .map((root) => ({
      ...root,
      provider: "VS Code Synced Data",
      sourceType: "VS Code Synced Data",
      directory: String(root.directory),
    })),
  ];
  for (const root of standaloneAgentDirectories) {
    if (typeof root.directory !== "string") continue;
    const { directory } = root;
    const entries = readAgentDirectoryIfPresent(directory, {
      withFileTypes: true,
    });
    if (!entries) continue;
    for (const entry of entries) {
      if (!(entry.isFile() || entry.isSymbolicLink())
        || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
      const filePath = path.join(directory, entry.name);
      const source = readAgentTextFileIfPresent(filePath);
      if (source === null) continue;
      const id = getAgentId(entry.name);
      if (!id) continue;
      const name = getAgentDisplayName(parseAgentName(source, id), id);
      const aliasAdditions = id === "SpecificationAndCodeReviewer"
        ? ["code-review"]
        : id === "GeneralCodingSpecialist"
          ? ["general-purpose"]
          : [];
      const provider = root.provider;
      const runtimeId = null;
      const slashAlias = `${provider}/${id}`;
      recordDiscoveredAgent(discoveredAgents, createDiscoveredAgentIdentity({
        id,
        name,
        domain: getAgentDomain(id, source, name),
        enabled: true,
        filePath,
        source,
        manageable: false,
        provenance: root.sourceType,
        provider,
        sourceType: root.sourceType,
        runtimeStatus: "Discovered on disk",
        discoveryRoot: directory,
      }, {
        runtimeId,
        providerQualifiedId: null,
        filePath,
        aliases: [
          slashAlias,
          `VS Code Synced Data/${id}`,
          `VS Code Synced Data:${id}`,
          `${provider}:${id}`,
          ...aliasAdditions,
        ],
      }));
    }
  }

  const agentsByCanonicalId = new Map<string, DiscoveredAgent[]>();
  for (const agent of discoveredAgents) {
    if (typeof agent.canonicalId !== "string") continue;
    const group = agentsByCanonicalId.get(agent.canonicalId) ?? [];
    group.push(agent);
    agentsByCanonicalId.set(agent.canonicalId, group);
  }
  for (const group of agentsByCanonicalId.values()) {
    const versions = [...new Set(group.map((agent) => (
      crypto.createHash("sha256").update(agent.source ?? "").digest("hex")
    )))];
    const skewed = group.length > 1 && versions.length > 1;
    for (const agent of group) {
      if (agent.runtimeExposed !== true) {
        agent.runtimeIdentityAvailable = false;
        agent.runtimeExposed = false;
        agent.runtimeExposureState = agent.runtimeExposureState === "not-exposed"
          ? "not-exposed"
          : "unverified";
        agent.runtimeExposureEvidence = null;
      }
      agent.canonicalSourceAvailable = group.some(
        (candidate) => candidate.sourceType === "Extension"
          && candidate.canonicalId === agent.canonicalId,
      );
      agent.deploymentSkew = skewed;
      agent.sourceVersion = crypto.createHash("sha256")
        .update(agent.source ?? "")
        .digest("hex")
        .slice(0, 12);
    }
  }

  const runtimeInventoryValue = resolvedOptions.runtimeAgentInventory
    ?? getLiveRuntimeAgentInventory(vscode);
  const runtimeInventory: JsonRecord = isJsonRecord(runtimeInventoryValue)
    ? runtimeInventoryValue
    : {};
  const liveMatchedCanonicalIds = new Set();
  for (const live of Array.isArray(runtimeInventory.agents) ? runtimeInventory.agents : []) {
    const runtimeAgent = normalizeRuntimeInventoryAgent(live);
    if (!runtimeAgent) continue;
    const exactMatches = discoveredAgents.filter((agent) =>
      agent?.runtimeId === runtimeAgent.runtimeAgentId
      || agent?.providerQualifiedId === runtimeAgent.runtimeAgentId
      || (Array.isArray(agent?.aliases)
        && agent.aliases.includes(runtimeAgent.runtimeAgentId))
      || agent?.name === runtimeAgent.runtimeAgentName
      || agent?.canonicalName === runtimeAgent.runtimeAgentName);
    const compactName = runtimeAgent.runtimeAgentName
      .toLowerCase()
      .replace(/[^a-z0-9]/g, "");
    const aliasCompactNames = new Set([
      compactName,
      compactName.startsWith("aro") ? compactName.slice(3) : `aro${compactName}`,
    ]);
    const compactMatches = exactMatches.length
      ? []
      : discoveredAgents.filter((agent) => {
        const candidateName = agent?.canonicalName ?? agent?.name;
        if (typeof candidateName !== "string") return false;
        const compactCandidateName = candidateName
          .toLowerCase()
          .replace(/[^a-z0-9]/g, "");
        return aliasCompactNames.has(compactCandidateName)
          || compactCandidateName.startsWith("aro")
          && aliasCompactNames.has(compactCandidateName.slice(3));
      });
    const matches = deduplicateAgentIdentityMatches(
      exactMatches.length ? exactMatches : compactMatches,
    );
    if (matches.length !== 1) continue;
    const agent = matches[0];
    if (!agent) continue;
    agent.runtimeIdentityAvailable = true;
    agent.runtimeId = runtimeAgent.runtimeAgentId;
    agent.providerQualifiedId = runtimeAgent.runtimeAgentId;
    agent.aliases = [...new Set([
      ...(Array.isArray(agent.aliases) ? agent.aliases : []),
      runtimeAgent.runtimeAgentId,
    ])];
    agent.runtimeExposed = true;
    agent.runtimeExposureState = "exposed";
    agent.runtimeExposureEvidence = {
      source: runtimeInventory.source ?? "live-agent-inventory",
      runtimeAgentId: runtimeAgent.runtimeAgentId,
      runtimeAgentName: runtimeAgent.runtimeAgentName,
      checkedAt: runtimeInventory.checkedAt ?? null,
    };
    if (agent.canonicalId) liveMatchedCanonicalIds.add(agent.canonicalId);
  }
  if (runtimeInventory?.available === true) {
    for (const agent of discoveredAgents) {
      if (agent.sourceType !== "Extension"
        || !agent.canonicalId
        || liveMatchedCanonicalIds.has(agent.canonicalId)) continue;
      if (agent.canonicalId === "Generalist"
        && agent.runtimeExposureEvidence?.source
          === "active-extension-chat-agent-contribution") {
        continue;
      }
      agent.runtimeIdentityAvailable = false;
      agent.runtimeId = null;
      agent.providerQualifiedId = null;
      agent.aliases = (Array.isArray(agent.aliases) ? agent.aliases : [])
        .filter((alias) => !/^vscode-agent-/i.test(alias));
      agent.runtimeExposed = false;
      agent.runtimeExposureState = "not-exposed";
      agent.runtimeExposureEvidence = {
        source: runtimeInventory.source ?? "live-agent-inventory",
        runtimeAgentId: null,
        runtimeAgentName: agent.canonicalName ?? agent.name,
        checkedAt: runtimeInventory.checkedAt ?? null,
        reason: "canonical-agent-not-present-in-live-agent-inventory",
      };
    }
  }
  for (const agent of discoveredAgents) {
    agent.runtimeInventoryEvidence = {
      source: runtimeInventory?.source ?? "live-agent-inventory",
      available: runtimeInventory?.available === true,
      checkedAt: runtimeInventory?.checkedAt ?? null,
      observedExposureCount: Array.isArray(runtimeInventory?.agents)
        ? runtimeInventory.agents.length
        : 0,
    };
  }

  const deduplicatedAgents = deduplicateAgentIdentities(discoveredAgents);
  return deduplicatedAgents.sort((left, right) => {
    if (left.domain !== right.domain) return String(left?.domain ?? "").localeCompare(
      String(right?.domain ?? ""),
    );
    return String(left?.name ?? "").localeCompare(String(right?.name ?? ""));
  });
}

export { MANAGEMENT_EXTENSION_ID,
  CANONICAL_ARO_BUNDLE_AGENT_IDS,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  MODEL_POLICY_MODES,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  AGENT_CATALOG_SHOW_ARO_KEY,
  AGENT_CLASSIFICATION_SCHEMA_VERSION,
  AGENT_CLASSIFICATION_STATUSES,
  AGENT_CLASSIFICATION_VERIFIED_STATUSES,
  AGENT_CLASSIFICATION_METHODS,
  AGENT_CLASSIFICATION_MIN_CONFIDENCE,
  AGENT_CLASSIFICATION_MIN_MARGIN,
  MODEL_CAPABILITIES_KEY,
  LEGACY_MODEL_CAPABILITIES_KEY,
  LEGACY_MODEL_POLICY_KEY,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  JUDGE_VERDICTS_KEY,
  JUDGE_VERDICTS_GLOBAL_KEY,
  JUDGE_CONTEXT_KEY,
  DEFECT_CATEGORIES,
  SCOPE_VIOLATION_TYPES,
  DEFECT_SEVERITIES,
  JUDGE_VERDICTS,
  JUDGE_PHASES,
  JUDGE_CAUSE_CLASSES,
  PLAN_ID_MAX_LENGTH,
  PLAN_FINGERPRINT_HEX_LENGTH,
  PLAN_LIFECYCLE_PURPOSES,
  DISPATCH_PURPOSES,
  PLANNING_MODES,
  INVOCATION_RETURN_ATTESTATIONS,
  USER_FEEDBACK_CATEGORIES,
  FEEDBACK_ATTRIBUTION_STATES,
  MISSING_AGENT_REQUESTS_KEY,
  MISSING_AGENT_REQUESTS_QUARANTINE_KEY,
  MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
  NO_RIGHT_FIT_TARGET_REPOSITORY,
  MISSING_AGENT_REQUEST_STATES,
  DIFFICULTIES,
  DISPATCH_COORDINATOR_KEY,
  DISPATCH_COMPLETION_TYPES,
  getAgentId,
  getExtensionChatAgentContributions,
  getLiveRuntimeAgentInventory,
  getCanonicalAgentIdentityKey,
  getExactAgentIdentityMatches,
  resolveExactAgentIdentity,
  deduplicateAgentIdentities,
  isApprovedDispatchAliasMatch,
  evaluateCompetitiveCandidateGate,
  evaluateAgentRouteTools,
  normalizeDispatchPrepareInput,
  normalizeDispatchRuntimeAttestation,
  normalizePlanId,
  normalizePlanFingerprint,
  normalizeWorkerResultHash,
  normalizePlanReference,
  normalizeDispatchPurpose,
  normalizePlanningMode,
  normalizeInvocationReturnAttestation,
  normalizeCauseClasses,
  normalizeModelCapabilityEvidence,
  stableJsonFingerprint,
  createDispatchRequestId,
  normalizeDispatchCoordinatorStore,
  normalizeAgentClassificationRecord,
  isVerifiedAgentClassification,
  resolveAgentClassification,
  getAgents,
  getAgentDisplayName,
  getAgentDomain,
  groupAgentsByDomain,
  groupAgentsByProvider,
  getExtensionProviderName,
  getHostAgentDiscoveryRoots,
  discoverInstalledCopilotPlugins,
  getCopilotPluginInstallationDetails,
  getCopilotPluginInstallationStates,
  getCopilotPluginStateReason,
  isAlwaysEnabled,
  normalizeModelCandidate,
  normalizeModelCandidateList,
  normalizeDisabledModels,
  normalizeCandidateOrders,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  effectiveCandidateOrder,
  resolveEffectiveEligibleModels,
  normalizeModelCapabilities,
  validateModelCapability,
  changeModelCapabilityDomain,
  normalizeWorkspaceModelPolicy,
  normalizeModelPolicy,
  isModelPolicyEnabled,
  resolveModelCandidatePool,
  resolveModelPolicy,
  normalizeModelPolicyMode,
  normalizeModelPolicyModes,
  resolveModelPolicyMode,
  resolveEffectiveModelAssignment,
  modelRoutingPresentationState,
  createChatFacingModelPolicyResult,
  runtimeStatusPresentation,
  resolveConfiguredMatrixAssignment,
  resolveDispatchModelAttribution,
  recommendDomainModel,
  orderRoutingCandidates,
  modelCredits,
  PREVIOUS_MODEL_POLICY_KEY,
  parseCapabilityCreditBounds,
  matchesCapabilityCreditBounds,
  normalizeCapabilityFilterSelections,
  matchesCapabilityFacets,
  resolveModelCostProfile,
  MODEL_POLICY_DOMAINS,
  resolveModelPolicyDomain,
  normalizeRoutingRecord,
  normalizeRoutingHistory,
  normalizeUserFeedbackRecord,
  normalizeUserFeedbackHistory,
  sanitizeMissingAgentText,
  sanitizeMissingAgentTextDetailed,
  detectMissingAgentRedactions,
  normalizeMissingAgentTaskCategory,
  normalizeMissingAgentCapabilityGap,
  normalizeMissingAgentRole,
  createMissingAgentDedupKey,
  normalizePrivacySafeMissingAgentDedupKey,
  normalizeMissingAgentNameList,
  normalizeMissingAgentStatus,
  normalizeMissingAgentIssue,
  normalizeMissingAgentRequest,
  createMissingAgentRequestIdentity,
  mergeMissingAgentRequest,
  normalizeMissingAgentRequestHistory,
  normalizeMissingAgentRequestStore,
  serializeMissingAgentRequestStore,
  deduplicateMissingAgentRequests,
  summarizeMissingAgentRequests,
  getMissingAgentRequestActions,
  MISSING_AGENT_ISSUE_DRAFT_SCHEMA_VERSION,
  MISSING_AGENT_ISSUE_DRAFT_FIELDS,
  MISSING_AGENT_ISSUE_FIELDS,
  createMissingAgentRequestId,
  normalizeMissingAgentRequestId,
  normalizeMissingAgentRequestMarker,
  getMissingAgentRequestMarker,
  normalizeCanonicalGitHubIssueUrl,
  normalizeGitHubCreatorLogin,
  buildMissingAgentIssueDraftContext,
  createMissingAgentLocalIssueDraft,
  buildCreateAgentPrompt,
  buildMissingAgentIssueGenerationPrompt,
  validateMissingAgentIssueDraft,
  buildMissingAgentIssueDraftBody,
  buildMissingAgentGitHubDraftUrl,
  hasExactMissingAgentMarker,
  createMissingAgentSelectedIssue,
  matchGitHubIssueCandidate,
  createMissingAgentIssueDraftFingerprint,
  createMissingAgentDuplicateSearchFingerprint,
  validateMissingAgentIssueCandidate,
  normalizeMissingAgentDuplicateSearchState,
  withMissingAgentIssueSyncFailure,
  refreshMissingAgentIssue,
  readGitHubJson,
  searchGitHubIssueCandidatesByMarker,
  getGitHubIssueByNumber,
  normalizeJudgeVerdictRecord,
  normalizeJudgeVerdictHistory,
  normalizeJudgeContextRecord,
  getJudgeContextByRequestId,
  summarizeJudgeVerdicts,
  summarizeTopJudgeModels,
  summarizeJudgeMetrics,
  summarizeModelJudgeEvidence,
  calculatePercentile,
  calculateRevisionMetrics,
  calculateLatencyPercentiles,
  calculateEvidenceCompletenessMetrics,
  calculateDefectCategoryMetrics,
  calculateScopeViolationMetrics,
  calculateConsistencyMetrics,
  verifiedRoutingHistory,
  routingInsightsEvidence,
  summarizeRoutingHistory,
  parseAgentName,
  discoverCopilotPluginAgents, };