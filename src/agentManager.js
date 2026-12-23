const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");
const crypto = require("node:crypto");

const MANAGEMENT_EXTENSION_ID = "UtopikPrompt.aro-mgmt-for-copilot";
const MARKETPLACE_REGISTERED_KEY = "aro-mgmt.marketplaceRegistered";
const RENAMED_AGENT_IDS = {
  ArchitectureRecordsExpert: "ArchitectureRecordsSpecialist",
  AzureDevOpsAgent: "AzureDevOpsSpecialist",
  Brainstorm: "BrainstormingPartner",
  CIDiagnostics: "CIDiagnosticsSpecialist",
  CloudDeploymentAgent: "CloudDeploymentSpecialist",
  ContextSchemaAuditor: "ContextAndSchemaAuditor",
  DatabaseORMGenerator: "DatabaseAndORMSpecialist",
  DevContainerSpecialist: "DevelopmentContainerSpecialist",
  DocumentationSuiteGenerator: "DocumentationSpecialist",
  FastApiSpecialist: "FastAPISpecialist",
  FrameworkDiagnostician: "FrameworkDiagnosticsSpecialist",
  GitWorkflowAgent: "GitAndPullRequestSpecialist",
  GithubAgent: "GitHubIssuesAndProjectsSpecialist",
  GraphQLTRPCAgent: "GraphQLAndTRPCSpecialist",
  IaCGenerator: "InfrastructureAsCodeSpecialist",
  KubernetesEngineer: "KubernetesSpecialist",
  LLMInferenceSpecialist: "LocalLLMInferenceSpecialist",
  MockupWireframeSpecialist: "UIMockupAndWireframeSpecialist",
  MultiLanguageBuilder: "PolyglotBuildSpecialist",
  QualityGuardrailReviewer: "SpecificationAndCodeReviewer",
  ReactViteSpecialist: "ReactAndViteSpecialist",
  RebuildEngineer: "SystemRebuildAssessmentLead",
  SecurityAuthAgent: "SecurityAndIdentitySpecialist",
  TestInfrastructureGenerator: "TestInfrastructureSpecialist",
  WebResearchAgent: "WebResearcher",
  CodeArchitectureExpert: "ArchitectureExpert",
  CodeComfyUICustomNodeSpecialist: "ComfyUICustomNodeSpecialist",
  CodeContextSchemaAuditor: "ContextAndSchemaAuditor",
  CodeDatabaseORMGenerator: "DatabaseAndORMSpecialist",
  CodeDesignSystemSpecialist: "DesignSystemSpecialist",
  CodeExpressSpecialist: "ExpressSpecialist",
  CodeFastApiSpecialist: "FastAPISpecialist",
  CodeFrameworkDiagnostician: "FrameworkDiagnosticsSpecialist",
  CodeGeneralist: "GeneralCodingSpecialist",
  CodeGraphQLTRPCAgent: "GraphQLAndTRPCSpecialist",
  CodeMockupWireframeSpecialist: "UIMockupAndWireframeSpecialist",
  CodeNextJsSpecialist: "NextJsSpecialist",
  CodeProductModernizationExpert: "ProductModernizationExpert",
  CodeQualityGuardrailReviewer: "SpecificationAndCodeReviewer",
  CodeReactViteSpecialist: "ReactAndViteSpecialist",
  CodeRebuildEngineer: "SystemRebuildAssessmentLead",
  CodeSpringBootSpecialist: "SpringBootSpecialist",
  GovArchitectureRecordsExpert: "ArchitectureRecordsSpecialist",
  GovDocumentationSuiteGenerator: "DocumentationSpecialist",
  GovGithubAgent: "GitHubIssuesAndProjectsSpecialist",
  GovGitWorkflowAgent: "GitAndPullRequestSpecialist",
  GovOfficeDocumentGenerator: "OfficeDocumentGenerator",
  GovWebResearchAgent: "WebResearcher",
  InfraAzureDevOpsAgent: "AzureDevOpsSpecialist",
  InfraCIDiagnostics: "CIDiagnosticsSpecialist",
  InfraCloudDeploymentAgent: "CloudDeploymentSpecialist",
  InfraDevContainerSpecialist: "DevelopmentContainerSpecialist",
  InfraIaCGenerator: "InfrastructureAsCodeSpecialist",
  InfraKubernetesEngineer: "KubernetesSpecialist",
  InfraLLMInferenceSpecialist: "LocalLLMInferenceSpecialist",
  InfraMCPServerGenerator: "MCPServerGenerator",
  InfraMonorepoManager: "MonorepoManager",
  InfraObservabilitySpecialist: "ObservabilitySpecialist",
  InfraPerformanceProfiler: "PerformanceProfiler",
  InfraReleaseManager: "ReleaseManager",
  InfraSecurityAuthAgent: "SecurityAndIdentitySpecialist",
  InfraTestInfrastructureGenerator: "TestInfrastructureSpecialist",
};
const DISABLED_AGENTS_KEY = "aro-mgmt.disabledAgents";
const DISABLED_AGENT_GROUPS_KEY = "aro-mgmt.disabledAgentGroups";
const DISABLED_CONTEXT_PREFIX = "aroMgmt.agentDisabled.";
const MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v1";
const MODEL_POLICY_MODE_KEY = "aro-mgmt.modelPolicyMode.v1";
const MODEL_POLICY_MODES = ["auto", "manual"];
const MODEL_POLICY_DOMAINS = Object.freeze([
  "General",
  "Code",
  "Infrastructure",
  "Data",
  "Security",
  "Business",
  "Architecture",
  "Research",
  "Content",
  "AI",
  "Orchestrator",
]);
const DIFFICULTIES = ["easy", "standard", "complex"];
const MODEL_PREFERENCES_KEY = "aro-mgmt.modelPreferences.v1";
const MODEL_CAPABILITIES_KEY = "aro-mgmt.modelCapabilities.v1";
const MODEL_CAPABILITY_RANKINGS_KEY = "aro-mgmt.modelCapabilityRankings.v1";
const MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY = "aro-mgmt.modelCapabilityResearchProgress.v1";
const AGENT_CATALOG_KEY = "aro-mgmt.agentCatalog.v1";
const AGENT_CATALOG_CLASSIFIER_MODEL_KEY = "aro-mgmt.agentCatalogClassifierModel";
const AGENT_CATALOG_CLASSIFIER_PROMPT_KEY = "aro-mgmt.agentCatalogClassifierPrompt";
const AGENT_CATALOG_SHOW_ARO_KEY = "aro-mgmt.agentCatalog.showAro";
const AGENT_CLASSIFICATION_SCHEMA_VERSION = 1;
const AGENT_CLASSIFICATION_STATUSES = Object.freeze([
  "unknown",
  "ambiguous",
  "needs-review",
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
const MODEL_AVAILABILITY_KEY = "aro-mgmt.modelAvailability.v1";
const AVAILABILITY_FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;
const AVAILABILITY_QUARANTINE_MS = 60 * 60 * 1000;
const AVAILABILITY_FAILURE_THRESHOLD = 3;
const AVAILABILITY_FAILURE_TYPES = ["model_unavailable", "provider_unavailable"];
const inProcessAvailabilityProbeClaims = new Set();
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
const JUDGE_PHASES = ["preflight", "implementation", "review", "final"];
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

function getAgentId(agentPath) {
  return path.basename(agentPath.replace(/\\/g, "/"))
    .replace(/\.agent\.md$/i, "")
    .replace(/\.md$/i, "");
}

function getAgentFilename(agentPath) {
  return path.basename(agentPath.replace(/\\/g, "/"));
}

function createDiscoveredAgentIdentity(agent, {
  runtimeId = null,
  providerQualifiedId = null,
  filePath = agent?.filePath ?? null,
  aliases = [],
} = {}) {
  const fileId = typeof filePath === "string" && filePath
    ? getAgentId(filePath)
    : agent?.id ?? null;
  const filename = typeof filePath === "string" && filePath
    ? getAgentFilename(filePath)
    : null;
  const canonicalId = agent?.id || fileId;
  const identityAliases = [
    runtimeId,
    providerQualifiedId,
    ...aliases,
  ].filter((alias) => typeof alias === "string" && alias.trim().length > 0);
  return {
    ...agent,
    id: canonicalId,
    ...(canonicalId ? { canonicalId } : {}),
    ...(runtimeId ? { runtimeId } : {}),
    ...(fileId ? { fileId } : {}),
    ...(filename ? { filename } : {}),
    ...(providerQualifiedId ? { providerQualifiedId } : {}),
    ...(identityAliases.length
      ? { aliases: [...new Set(identityAliases)] }
      : {}),
  };
}

function getExactAgentIdentityMatches(agents, selector) {
  if (typeof selector !== "string" || !Array.isArray(agents)) return [];
  const matches = agents.filter((agent) => [
    agent?.id,
    agent?.canonicalId,
    agent?.runtimeId,
    agent?.fileId,
    agent?.filename,
    agent?.providerQualifiedId,
    ...(Array.isArray(agent?.aliases) ? agent.aliases : []),
  ].includes(selector));
  if (matches.length > 0) return matches;
  return agents.filter((agent) => agent?.name === selector);
}

function resolveExactAgentIdentity(agents, selector) {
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

function migrateAgentIds(agentIds) {
  if (!Array.isArray(agentIds)) return [];
  return [...new Set(agentIds.map((id) => RENAMED_AGENT_IDS[id] ?? id))];
}

function migrateAgentCatalog(catalog) {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) return catalog;
  let migrated = migrateAgentCatalogRecords(catalog);
  for (const [oldId, newId] of Object.entries(RENAMED_AGENT_IDS)) {
    if (!Object.hasOwn(migrated, oldId)) continue;
    if (migrated === catalog) migrated = { ...catalog };
    if (!Object.hasOwn(migrated, newId)) migrated[newId] = migrated[oldId];
    delete migrated[oldId];
  }
  return migrated;
}

function normalizeAgentClassificationRecord(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const status = AGENT_CLASSIFICATION_STATUSES.includes(value.status)
    ? value.status
    : "unknown";
  const method = AGENT_CLASSIFICATION_METHODS.includes(value.method)
    ? value.method
    : null;
  const domain = MODEL_POLICY_DOMAINS.includes(value.domain) ? value.domain : null;
  const confidence = typeof value.confidence === "number"
    && Number.isFinite(value.confidence)
    && value.confidence >= 0
    && value.confidence <= 1
    ? value.confidence
    : null;
  const text = (candidate, maxLength = 2000) =>
    typeof candidate === "string" && candidate.trim()
    && candidate.trim().length <= maxLength
      ? candidate.trim()
      : null;
  const evidence = text(value.evidence);
  const reason = text(value.reason);
  const source = text(value.source, 300);
  const sourceFingerprint = text(value.sourceFingerprint, 128);
  const classifierFingerprint = text(value.classifierFingerprint, 128);
  const notificationFingerprint = text(value.notificationFingerprint, 300);
  const updatedAt = Number.isNaN(Date.parse(value.updatedAt))
    ? null
    : new Date(value.updatedAt).toISOString();
  const verified = AGENT_CLASSIFICATION_VERIFIED_STATUSES.includes(status);
  if (verified && (!domain || !method)) return null;
  return {
    schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
    status,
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

function isVerifiedAgentClassification(value) {
  const record = normalizeAgentClassificationRecord(value);
  return Boolean(
    record
    && AGENT_CLASSIFICATION_VERIFIED_STATUSES.includes(record.status)
    && MODEL_POLICY_DOMAINS.includes(record.domain)
    && (record.status !== "auto-verified"
      || (record.confidence >= AGENT_CLASSIFICATION_MIN_CONFIDENCE
        && record.margin >= AGENT_CLASSIFICATION_MIN_MARGIN)),
  );
}

function createLegacyHumanClassification(entry, updatedAt = null) {
  const domain = resolveModelPolicyDomain(entry?.modelPolicyDomain);
  if (!domain) return null;
  return normalizeAgentClassificationRecord({
    schemaVersion: AGENT_CLASSIFICATION_SCHEMA_VERSION,
    status: "human-verified",
    method: "human",
    domain,
    source: "legacy",
    reason: "Migrated from a persisted canonical domain without provenance.",
    ...(updatedAt ? { updatedAt } : {}),
  });
}

function migrateAgentCatalogRecords(catalog) {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) return catalog;
  let migrated = catalog;
  for (const [id, entry] of Object.entries(catalog)) {
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) continue;
    const classification = normalizeAgentClassificationRecord(entry.classification)
      ?? createLegacyHumanClassification(entry);
    if (!classification) continue;
    const next = {
      ...entry,
      classification,
      modelPolicyDomain: classification.domain,
    };
    if (JSON.stringify(next) !== JSON.stringify(entry)) {
      if (migrated === catalog) migrated = { ...catalog };
      migrated[id] = next;
    }
  }
  return migrated;
}

function resolveAgentClassification({
  catalogEntry = null,
  declaredDomain = null,
  sourceFingerprint = null,
  classifierFingerprint = null,
} = {}) {
  const human = normalizeAgentClassificationRecord(catalogEntry?.classification);
  if (human?.status === "human-verified") return human;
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
  const automatic = normalizeAgentClassificationRecord(catalogEntry?.classification);
  if (automatic?.status === "auto-verified"
    && (!sourceFingerprint || automatic.sourceFingerprint === sourceFingerprint)
    && (!classifierFingerprint
      || automatic.classifierFingerprint === classifierFingerprint)) {
    return automatic;
  }
  return normalizeAgentClassificationRecord(
    automatic?.status === "needs-review" || automatic?.status === "ambiguous"
      ? automatic
      : { status: "unknown" },
  );
}

function evaluateAgentRouteTools(input) {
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
  if (!input || typeof input !== "object" || Array.isArray(input)) return { ...invalid };

  const normalizeToolList = (tools, { allowNull = false } = {}) => {
    if (tools === null && allowNull) return null;
    if (!Array.isArray(tools) || tools.length > MAX_TOOLS) return undefined;
    const normalized = [];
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
  if (declaredTools === undefined || requiredTools === undefined) return { ...invalid };

  const declarationCovers = (declaration, requirement) => {
    if (declaration === "*") return true;
    if (declaration === requirement) return true;
    if (!declaration.endsWith("/*")) return false;
    const declarationPrefix = declaration.slice(0, -1);
    if (requirement.startsWith(declarationPrefix)) return true;
    return false;
  };

  const matchedTools = [];
  const missingTools = [];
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

function normalizeDispatchText(value, maxLength = 300) {
  if (typeof value !== "string") return null;
  const normalized = value.trim();
  return normalized && normalized.length <= maxLength ? normalized : null;
}

function normalizeDispatchRequiredTools(value) {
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

function normalizeDispatchExcludedModels(value) {
  if (value === undefined) return [];
  if (!Array.isArray(value) || value.length > 100) return null;
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    const vendor = normalizeDispatchText(entry?.vendor);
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

function normalizeDispatchPrepareInput(input) {
  if (!input || typeof input !== "object" || Array.isArray(input)) return null;
  const allowed = new Set([
    "dispatchKey",
    "candidateAgentId",
    "candidateAgentName",
    "domain",
    "difficulty",
    "requiredTools",
    "excludeModels",
    "reviewPhase",
  ]);
  if (Object.keys(input).some((key) => !allowed.has(key))) return null;
  const dispatchKey = normalizeDispatchText(input.dispatchKey);
  const candidateAgentId = normalizeDispatchText(input.candidateAgentId);
  const candidateAgentName = normalizeDispatchText(input.candidateAgentName);
  const domain = resolveModelPolicyDomain(input.domain);
  const difficulty = DIFFICULTIES.includes(input.difficulty) ? input.difficulty : null;
  const requiredTools = normalizeDispatchRequiredTools(input.requiredTools);
  const excludeModels = normalizeDispatchExcludedModels(input.excludeModels);
  const reviewPhase = input.reviewPhase === undefined
    ? undefined
    : ["preflight", "final"].includes(input.reviewPhase)
      ? input.reviewPhase
      : null;
  if (!dispatchKey || !candidateAgentId || !candidateAgentName || !domain
    || !difficulty || requiredTools === null || excludeModels === null
    || reviewPhase === null) {
    return null;
  }
  return {
    dispatchKey,
    candidateAgentId,
    candidateAgentName,
    domain,
    difficulty,
    requiredTools,
    ...(excludeModels.length ? { excludeModels } : {}),
    ...(reviewPhase ? { reviewPhase } : {}),
  };
}

function stableJsonFingerprint(value) {
  return crypto.createHash("sha256")
    .update(JSON.stringify(value))
    .digest("hex");
}

function createDispatchRequestId(preparedInput) {
  return `aro-dispatch-${stableJsonFingerprint(preparedInput).slice(0, 32)}`;
}

function normalizeDispatchCoordinatorStore(value) {
  const store = value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
  const preparations = store.preparations
    && typeof store.preparations === "object"
    && !Array.isArray(store.preparations)
    ? { ...store.preparations }
    : {};
  const completions = store.completions
    && typeof store.completions === "object"
    && !Array.isArray(store.completions)
    ? { ...store.completions }
    : {};
  return { schemaVersion: 1, preparations, completions };
}

function getDisabledContextKey(agentId) {
  return `${DISABLED_CONTEXT_PREFIX}${agentId}`;
}

function parseAgentName(source, fallbackName) {
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const nameLine = frontmatter?.match(/^name:\s*(.*?)\s*$/m)?.[1];
  return nameLine?.replace(/^["']|["']$/g, "") || fallbackName;
}

function getAgentDisplayName(name, id) {
  return name || id;
}

function normalizeModelCandidate(candidate) {
  if (
    !candidate
    || typeof candidate.id !== "string"
    || !candidate.id
    || typeof candidate.vendor !== "string"
    || !candidate.vendor
  ) {
    return null;
  }
  return {
    id: candidate.id,
    vendor: candidate.vendor,
    name: typeof candidate.name === "string" ? candidate.name : candidate.id,
  };
}

function normalizeDisabledModels(value) {
  if (!Array.isArray(value)) return [];
  const models = new Map();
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

function isModelEnabled(model, disabledModels = []) {
  if (!Array.isArray(disabledModels)) return true;
  return !disabledModels.some((candidate) =>
    candidate.id === model?.id && candidate.vendor === model?.vendor,
  );
}

function groupModelsByProvider(models) {
  const groups = new Map();
  for (const model of Array.isArray(models) ? models : []) {
    const provider = typeof model?.vendor === "string" && model.vendor.trim()
      ? model.vendor.trim()
      : "Other / Unknown provider";
    if (!groups.has(provider)) groups.set(provider, []);
    groups.get(provider).push(model);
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

function normalizeDifficultyMap(value) {
  const map = value && typeof value === "object" ? value : {};
  const normalized = {};
  for (const difficulty of DIFFICULTIES) {
    if (!Object.hasOwn(map, difficulty)) continue;
    const candidates = normalizeModelCandidateList(map[difficulty]);
    if (candidates.length || Array.isArray(map[difficulty])) {
      normalized[difficulty] = candidates;
    }
  }
  return normalized;
}

function normalizeModelCandidateList(value) {
  const entries = Array.isArray(value) ? value : [value];
  const candidates = [];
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

function availabilityModelKey(vendor, id) {
  return `${vendor}\u0000${id}`;
}

function normalizeModelAvailabilityState(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const normalized = {};
  for (const [key, record] of Object.entries(value)) {
    if (!record || typeof record !== "object" || Array.isArray(record)
      || typeof record.vendor !== "string" || !record.vendor.trim()
      || typeof record.id !== "string" || !record.id.trim()) continue;
    const identity = availabilityModelKey(record.vendor, record.id);
    const failures = Array.isArray(record.failures)
      ? record.failures.filter(Number.isFinite).sort((a, b) => a - b)
      : [];
    normalized[identity] = {
      vendor: record.vendor,
      id: record.id,
      failures,
      quarantinedUntil: Number.isFinite(record.quarantinedUntil)
        ? record.quarantinedUntil
        : 0,
    };
  }
  return normalized;
}

function applyAvailabilityObservation(state, observation, now = Date.now()) {
  const validFailure = observation
    && observation.kind === "availability_failure"
    && AVAILABILITY_FAILURE_TYPES.includes(observation.failureType)
    && typeof observation.vendor === "string" && observation.vendor.trim()
    && typeof observation.id === "string" && observation.id.trim()
    && Object.keys(observation).every((key) =>
      ["kind", "failureType", "vendor", "id"].includes(key),
    );
  const validSuccess = observation
    && observation.kind === "verified_success"
    && observation.resolvedModelVerified === true
    && typeof observation.vendor === "string" && observation.vendor.trim()
    && typeof observation.id === "string" && observation.id.trim()
    && Object.keys(observation).every((key) =>
      ["kind", "resolvedModelVerified", "vendor", "id"].includes(key),
    );
  if ((!validFailure && !validSuccess) || !Number.isFinite(now)) {
    return { accepted: false, state: normalizeModelAvailabilityState(state) };
  }
  const next = normalizeModelAvailabilityState(state);
  const key = availabilityModelKey(observation.vendor, observation.id);
  inProcessAvailabilityProbeClaims.delete(key);
  const existing = next[key] ?? {
    vendor: observation.vendor,
    id: observation.id,
    failures: [],
    quarantinedUntil: 0,
  };
  if (validSuccess) {
    delete next[key];
    return { accepted: true, state: next, quarantined: false };
  }
  const failures = existing.failures.filter((timestamp) =>
    timestamp > now - AVAILABILITY_FAILURE_WINDOW_MS && timestamp <= now,
  );
  failures.push(now);
  const quarantinedUntil = failures.length >= AVAILABILITY_FAILURE_THRESHOLD
    ? now + AVAILABILITY_QUARANTINE_MS
    : existing.quarantinedUntil > now
      ? existing.quarantinedUntil
      : 0;
  next[key] = {
    vendor: observation.vendor,
    id: observation.id,
    failures,
    quarantinedUntil,
  };
  return {
    accepted: true,
    state: next,
    quarantined: quarantinedUntil > now,
    quarantinedUntil,
  };
}

function isModelQuarantined(state, model, now = Date.now()) {
  const record = normalizeModelAvailabilityState(state)[
    availabilityModelKey(model?.vendor, model?.id)
  ];
  return Boolean(record && record.quarantinedUntil > now);
}

function claimExpiredQuarantineProbe(
  state,
  model,
  now = Date.now(),
  inProcessClaims = inProcessAvailabilityProbeClaims,
) {
  const record = normalizeModelAvailabilityState(state)[
    availabilityModelKey(model?.vendor, model?.id)
  ];
  if (!record || !record.quarantinedUntil || record.quarantinedUntil > now) return false;
  const key = availabilityModelKey(record.vendor, record.id);
  if (inProcessClaims.has(key)) return false;
  inProcessClaims.add(key);
  return true;
}

function hasExpiredQuarantineProbeClaim(
  state,
  model,
  now = Date.now(),
  inProcessClaims = inProcessAvailabilityProbeClaims,
) {
  const record = normalizeModelAvailabilityState(state)[
    availabilityModelKey(model?.vendor, model?.id)
  ];
  if (!record || !record.quarantinedUntil || record.quarantinedUntil > now) return false;
  return inProcessClaims.has(availabilityModelKey(record.vendor, record.id));
}

function defaultModelCapabilities(models = []) {
  const inventory = (Array.isArray(models) ? models : [])
    .filter((model) => typeof model?.vendor === "string" && model.vendor.trim());
  const capabilities = [];
  for (const [domain, assignments] of Object.entries(DEFAULT_MODEL_RECOMMENDATIONS)) {
    for (const [difficulty, recommendedName] of Object.entries(assignments)) {
      const requestedName = canonicalModelName(recommendedName);
      const model = inventory.find((candidate) =>
        [candidate.id, candidate.name, candidate.family]
          .map(canonicalModelName)
          .some((name) => name && name === requestedName),
      );
      if (model) {
        capabilities.push({
          id: model.id,
          vendor: model.vendor.trim(),
          domain,
          difficulty,
        });
      }
    }
  }
  return normalizeModelCapabilities(capabilities);
}

function normalizeDomainAssignments(value) {
  const domains = value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
  const normalized = {};
  for (const [domain, assignments] of Object.entries(domains)) {
    if (!MODEL_POLICY_DOMAINS.includes(domain)) continue;
    const map = normalizeDifficultyMap(assignments);
    if (Object.keys(map).length) normalized[domain] = map;
  }
  return normalized;
}

function normalizeWorkspaceModelPolicy(value) {
  const policy = value && typeof value === "object" && !Array.isArray(value)
    ? value
    : {};
  return {
    version: 1,
    ...(typeof policy.enabled === "boolean" ? { enabled: policy.enabled } : {}),
    mode: normalizeModelPolicyMode(policy.mode) ?? "auto",
    domains: normalizeDomainAssignments(policy.domains),
    disabledModels: policy.disabledModels === undefined || policy.disabledModels === null
      ? null
      : normalizeDisabledModels(policy.disabledModels),
  };
}

function setModelAssignment(assignments, difficulty, model) {
  if (!DIFFICULTIES.includes(difficulty)) return normalizeDifficultyMap(assignments);
  const updated = normalizeDifficultyMap(assignments);
  const candidates = normalizeModelCandidateList(model);
  if (candidates.length) {
    updated[difficulty] = candidates;
  } else {
    updated[difficulty] = [];
  }
  return updated;
}

function updateModelCandidatePool(assignments, difficulty, action, identity, candidate, toIndex) {
  const updated = normalizeDifficultyMap(assignments);
  if (!DIFFICULTIES.includes(difficulty)
    || !["add", "remove", "move"].includes(action)) return updated;
  const list = [...(updated[difficulty] ?? [])];
  const keyOf = (model) => `${model.vendor}\u0000${model.id}`;
  if (action === "add") {
    const normalized = normalizeModelCandidate(candidate);
    if (normalized && !list.some((item) => keyOf(item) === keyOf(normalized))) {
      list.push(normalized);
    }
  } else if (action === "remove") {
    const index = list.findIndex((item) => keyOf(item) === identity);
    if (index >= 0) list.splice(index, 1);
  } else {
    const normalizedIdentity = typeof identity === "string"
      ? identity
      : typeof candidate?.vendor === "string" && typeof candidate?.id === "string"
        ? `${candidate.vendor}\u0000${candidate.id}`
        : "";
    if (typeof candidate === "object" && candidate
      && `${candidate.vendor}\u0000${candidate.id}` !== normalizedIdentity) {
      return updated;
    }
    const sourceIndex = typeof identity === "number"
      ? identity
      : Number.isInteger(candidate?.fromIndex)
        ? candidate.fromIndex
        : list.findIndex((item) => keyOf(item) === normalizedIdentity);
    const destinationIndex = Number.isInteger(toIndex)
      ? toIndex
      : Number.isInteger(candidate?.toIndex)
        ? candidate.toIndex
        : -1;
    if (!Number.isInteger(sourceIndex) || sourceIndex < 0
      || sourceIndex >= list.length
      || !Number.isInteger(destinationIndex) || destinationIndex < 0
      || destinationIndex >= list.length
      || keyOf(list[sourceIndex]) !== normalizedIdentity) {
      return updated;
    }
    if (sourceIndex !== destinationIndex) {
      const [moved] = list.splice(sourceIndex, 1);
      list.splice(destinationIndex, 0, moved);
    }
  }
  if (list.length || action === "remove") updated[difficulty] = list;
  else delete updated[difficulty];
  return updated;
}

function normalizeModelPolicy(value) {
  const policy = value && typeof value === "object" ? value : {};
  return {
    ...(typeof policy.enabled === "boolean" ? { enabled: policy.enabled } : {}),
    domains: normalizeDomainAssignments(policy.domains),
    mode: normalizeModelPolicyMode(policy.mode),
    disabledModels: normalizeDisabledModels(policy.disabledModels),
    modes: normalizeModelPolicyModes(policy.modes),
    workspacePolicy: policy.workspacePolicy
      ? normalizeWorkspaceModelPolicy(policy.workspacePolicy)
      : null,
  };
}

function isModelPolicyEnabled(policy) {
  const normalized = normalizeModelPolicy(policy);
  return normalized.workspacePolicy?.enabled ?? normalized.enabled ?? true;
}

function resolveModelPolicy(policy, target) {
  const normalized = normalizeModelPolicy(policy);
  const difficulty = ["easy", "standard", "complex"].includes(target?.difficulty)
    ? target.difficulty
    : "standard";
  const workspaceScope = target?.workspacePolicy ?? normalized.workspacePolicy;
  const workspaceDomainMap = target?.domain ? workspaceScope?.domains?.[target.domain] : null;
  if (workspaceDomainMap && Object.hasOwn(workspaceDomainMap, difficulty)) {
    const candidates = normalizeModelCandidateList(workspaceDomainMap[difficulty]);
    return {
      source: "workspace",
      difficulty,
      ...(candidates[0] ?? {}),
      candidates,
      configured: candidates.length > 0,
    };
  }
  const domainMap = target?.domain ? normalized.domains[target.domain] : null;
  if (domainMap && Object.hasOwn(domainMap, difficulty)) {
    const candidates = normalizeModelCandidateList(domainMap[difficulty]);
    return {
      source: "domain",
      difficulty,
      ...(candidates[0] ?? {}),
      candidates,
      configured: candidates.length > 0,
    };
  }
  return { source: "none", difficulty, configured: false };
}

function resolveModelCandidatePool(policy, target, capabilities = []) {
  const configured = resolveModelPolicy(policy, target);
  if (configured.source !== "none") return configured;

  const normalized = normalizeModelPolicy(policy);
  const workspaceScope = target?.workspacePolicy ?? normalized.workspacePolicy;
  const domain = typeof target?.domain === "string" ? target.domain : "";
  const globalModes = normalizeModelPolicyModes(
    target?.modes ?? normalized.modes,
  );
  const domainMode = normalizeModelPolicyMode(globalModes.domains[domain]);
  const mode = domainMode
    ?? normalizeModelPolicyMode(workspaceScope?.mode)
    ?? normalizeModelPolicyMode(globalModes.system)
    ?? normalizeModelPolicyMode(normalized.mode)
    ?? "auto";
  if (mode !== "auto" || !domain) return configured;

  const candidates = normalizeModelCapabilities(capabilities)
    .filter((entry) => entry.domain === domain && entry.difficulty === configured.difficulty)
    .map(({ id, vendor }) => ({ id, vendor }));

  return {
    source: candidates.length ? "capability" : "none",
    difficulty: configured.difficulty,
    candidates,
    configured: false,
  };
}

function effectiveDisabledModels(policy, workspacePolicy) {
  const global = normalizeModelPolicy(policy).disabledModels;
  const workspace = workspacePolicy ?? normalizeModelPolicy(policy).workspacePolicy;
  if (!workspace || !Array.isArray(workspace.disabledModels)) return global;
  return normalizeDisabledModels([...global, ...workspace.disabledModels]);
}

function resolveEffectiveEligibleModels({ policy, workspacePolicy, detectedModels = [] }) {
  const disabled = effectiveDisabledModels(policy, workspacePolicy);
  return detectedModels.filter((model) => isModelEnabled(model, disabled));
}

function modelCapabilityKey(capability) {
  return `${capability.vendor}/${capability.id}|${capability.domain}|${capability.difficulty}`;
}

function normalizeModelCapabilities(value) {
  if (!Array.isArray(value)) return [];
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    if (!entry || typeof entry !== "object"
      || typeof entry.id !== "string" || !entry.id.trim()
      || typeof entry.vendor !== "string" || !entry.vendor.trim()
      || !MODEL_POLICY_DOMAINS.includes(entry.domain)
      || !DIFFICULTIES.includes(entry.difficulty)) continue;
    const capability = {
      id: entry.id.trim(),
      vendor: entry.vendor.trim(),
      domain: entry.domain,
      difficulty: entry.difficulty,
    };
    const key = modelCapabilityKey(capability);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(capability);
  }
  return normalized;
}

function capabilityRankingKey(ranking) {
  return `${ranking.vendor}/${ranking.id}|${ranking.domain}|${ranking.difficulty}`;
}

function normalizeModelCapabilityRankings(value) {
  if (!Array.isArray(value)) return [];
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    if (!entry || typeof entry !== "object"
      || typeof entry.id !== "string" || !entry.id.trim()
      || typeof entry.vendor !== "string" || !entry.vendor.trim()
      || !MODEL_POLICY_DOMAINS.includes(entry.domain)
      || !DIFFICULTIES.includes(entry.difficulty)
      || typeof entry.benchmark !== "string" || !entry.benchmark.trim()
      || typeof entry.version !== "string" || !entry.version.trim()
      || typeof entry.metric !== "string" || !entry.metric.trim()
      || typeof entry.scale !== "string" || !entry.scale.trim()
      || !["higher", "lower"].includes(entry.direction)
      || typeof entry.score !== "number" || !Number.isFinite(entry.score)
      || typeof entry.evidence !== "string" || !entry.evidence.trim()
      || !Array.isArray(entry.sources)) continue;
    const ranking = {
      id: entry.id.trim(),
      vendor: entry.vendor.trim(),
      domain: entry.domain,
      difficulty: entry.difficulty,
      benchmark: entry.benchmark.trim(),
      version: entry.version.trim(),
      metric: entry.metric.trim(),
      scale: entry.scale.trim(),
      direction: entry.direction,
      score: entry.score,
      evidence: entry.evidence.trim(),
      sources: entry.sources
        .filter((source) => source && typeof source.title === "string"
          && typeof source.url === "string"
          && ["official", "independent"].includes(source.type))
        .map((source) => ({
          title: source.title.trim(),
          url: source.url,
          type: source.type,
        })),
    };
    if (ranking.sources.length < 2) continue;
    const key = capabilityRankingKey(ranking);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(ranking);
  }
  return normalized;
}

function modelCapabilityResearchKey(entry) {
  return `${entry.vendor}/${entry.id}|${entry.domain}|${entry.difficulty}`;
}

function normalizeModelCapabilityResearchProgress(value) {
  if (!Array.isArray(value)) return [];
  const normalized = [];
  const seen = new Set();
  for (const entry of value) {
    if (!entry || typeof entry !== "object"
      || typeof entry.id !== "string" || !entry.id.trim()
      || typeof entry.vendor !== "string" || !entry.vendor.trim()
      || !MODEL_POLICY_DOMAINS.includes(entry.domain)
      || !DIFFICULTIES.includes(entry.difficulty)
      || !["supported", "unsupported", "blocked"].includes(entry.status)
      || typeof entry.evidence !== "string" || !entry.evidence.trim()
      || entry.evidence.trim().length > 1000
      || !Array.isArray(entry.sources)) continue;
    const sources = entry.sources
      .filter((source) => source && typeof source.title === "string"
        && typeof source.url === "string"
        && ["official", "independent"].includes(source.type))
      .map((source) => ({
        title: source.title.trim(),
        url: source.url,
        type: source.type,
      }));
    if (entry.status !== "blocked" && sources.length < 2) continue;
    const progress = {
      id: entry.id.trim(),
      vendor: entry.vendor.trim(),
      domain: entry.domain,
      difficulty: entry.difficulty,
      status: entry.status,
      rankingReviewed: entry.rankingReviewed === true,
      evidence: entry.evidence.trim(),
      sources,
    };
    const key = modelCapabilityResearchKey(progress);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(progress);
  }
  return normalized;
}

function rankCandidatesByCapabilityBenchmark(candidates, rankings, domain, difficulty) {
  const normalized = normalizeModelCapabilityRankings(rankings)
    .filter((entry) => entry.domain === domain && entry.difficulty === difficulty);
  const candidatesWithRanking = candidates.map((candidate, index) => {
    const matches = normalized.filter((entry) =>
      entry.vendor === candidate.vendor && entry.id === candidate.id,
    );
    return { candidate, index, ranking: matches.length === 1 ? matches[0] : null };
  });
  if (candidatesWithRanking.length < 2
    || candidatesWithRanking.some((entry) => !entry.ranking)) {
    return candidates;
  }
  const comparisonKey = (ranking) => [
    ranking.benchmark,
    ranking.version,
    ranking.metric,
    ranking.scale,
    ranking.direction,
  ].join("\u0000");
  const comparison = comparisonKey(candidatesWithRanking[0].ranking);
  if (candidatesWithRanking.some((entry) =>
    comparisonKey(entry.ranking) !== comparison,
  )) {
    return candidates;
  }
  const direction = candidatesWithRanking[0].ranking.direction;
  return candidatesWithRanking
    .sort((left, right) => (
      direction === "higher"
        ? right.ranking.score - left.ranking.score
        : left.ranking.score - right.ranking.score
    ) || left.index - right.index)
    .map(({ candidate, ranking }, index) => ({
      ...candidate,
      capabilityBenchmark: ranking.benchmark,
      capabilityBenchmarkVersion: ranking.version,
      capabilityBenchmarkMetric: ranking.metric,
      capabilityBenchmarkScore: ranking.score,
      capabilityBenchmarkScale: ranking.scale,
      capabilityBenchmarkRank: index + 1,
    }));
}

function validateModelCapability(capability, {
  models = [],
  domains = [],
  existing = [],
} = {}) {
  const candidate = capability && typeof capability === "object" ? capability : {};
  if (typeof candidate.id !== "string" || !candidate.id.trim()
    || typeof candidate.vendor !== "string" || !candidate.vendor.trim()) {
    return { valid: false, reason: "Choose a detected model with provider metadata." };
  }
  if (!models.some((model) =>
    model?.id === candidate.id && model?.vendor === candidate.vendor,
  )) {
    return { valid: false, reason: "The selected model ID is not in the current inventory." };
  }
  if (!MODEL_POLICY_DOMAINS.includes(candidate.domain)
    || !domains.includes(candidate.domain)) {
    return { valid: false, reason: "Choose an existing model-policy domain." };
  }
  if (!DIFFICULTIES.includes(candidate.difficulty)) {
    return { valid: false, reason: "Choose Easy, Standard, or Complex difficulty." };
  }
  const normalized = {
    id: candidate.id,
    vendor: candidate.vendor,
    domain: candidate.domain,
    difficulty: candidate.difficulty,
  };
  if (normalizeModelCapabilities(existing).some((entry) =>
    modelCapabilityKey(entry) === modelCapabilityKey(normalized),
  )) {
    return { valid: false, reason: "This model capability already exists." };
  }
  return { valid: true, capability: normalized };
}

function isCapabilityReferencedByMatrix(policy, capability) {
  const normalized = normalizeModelPolicy(policy);
  const sources = [
    normalized.domains,
    normalized.workspacePolicy?.domains,
  ];
  return sources.some((domains) => {
    const models = normalizeModelCandidateList(
      domains?.[capability?.domain]?.[capability?.difficulty],
    );
    return models.some((model) =>
      model.id === capability.id && model.vendor === capability.vendor,
    );
  });
}

function normalizeModelPolicyMode(value) {
  return MODEL_POLICY_MODES.includes(value) ? value : null;
}

function normalizeModelPolicyModes(value) {
  const modes = value && typeof value === "object" ? value : {};
  const normalized = {
    system: normalizeModelPolicyMode(modes.system),
    domains: {},
  };
  for (const [domain, mode] of Object.entries(modes.domains && typeof modes.domains === "object" ? modes.domains : {})) {
    if (!MODEL_POLICY_DOMAINS.includes(domain)) continue;
    const normalizedMode = normalizeModelPolicyMode(mode);
    if (normalizedMode) normalized.domains[domain] = normalizedMode;
  }
  return normalized;
}

function resolveModelPolicyMode(modes, target) {
  const normalized = normalizeModelPolicyModes(modes);
  const domainMode = target?.domain ? normalized.domains[target.domain] : null;
  if (domainMode) return { source: "domain", mode: domainMode };
  if (normalized.system) return { source: "system", mode: normalized.system };
  return { source: "default", mode: "auto" };
}

function modelPreferenceKey({ vendor, id, domain, difficulty }) {
  return JSON.stringify([vendor, id, domain, difficulty]);
}

function normalizeModelPreferences(value) {
  if (!Array.isArray(value)) return [];
  const preferences = new Map();
  for (const entry of value) {
    const model = normalizeModelCandidate(entry);
    if (!model || !MODEL_POLICY_DOMAINS.includes(entry?.domain)
      || !DIFFICULTIES.includes(entry?.difficulty)
      || entry?.preference !== "downrank") continue;
    const preference = {
      id: model.id,
      vendor: model.vendor,
      domain: entry.domain,
      difficulty: entry.difficulty,
      preference: "downrank",
    };
    preferences.set(modelPreferenceKey(preference), preference);
  }
  return [...preferences.values()];
}

function updateModelPreference(preferences, change) {
  const current = normalizeModelPreferences(preferences);
  const model = normalizeModelCandidate(change);
  if (!model || !MODEL_POLICY_DOMAINS.includes(change?.domain)
    || !DIFFICULTIES.includes(change?.difficulty)
    || !["downrank", "restore"].includes(change?.action)) {
    return {
      accepted: false,
      changed: false,
      preferences: current,
      reason: "A model preference needs an exact model, canonical domain, difficulty, and action.",
    };
  }
  const preference = {
    id: model.id,
    vendor: model.vendor,
    domain: change.domain,
    difficulty: change.difficulty,
    preference: "downrank",
  };
  const key = modelPreferenceKey(preference);
  const exists = current.some((entry) => modelPreferenceKey(entry) === key);
  if (change.action === "downrank" && !exists) {
    current.push(preference);
  } else if (change.action === "restore" && exists) {
    current.splice(
      current.findIndex((entry) => modelPreferenceKey(entry) === key),
      1,
    );
  }
  return {
    accepted: true,
    changed: exists !== (change.action === "downrank"),
    preferences: current,
  };
}

function isModelDownranked(preferences, model, domain, difficulty) {
  if (!model || !MODEL_POLICY_DOMAINS.includes(domain) || !DIFFICULTIES.includes(difficulty)) {
    return false;
  }
  const key = modelPreferenceKey({
    vendor: model.vendor,
    id: model.id,
    domain,
    difficulty,
  });
  return normalizeModelPreferences(preferences)
    .some((entry) => modelPreferenceKey(entry) === key);
}

function rankCandidatesByPreference(candidates, preferences, domain, difficulty) {
  const downranked = new Set(normalizeModelPreferences(preferences)
    .filter((entry) => entry.domain === domain && entry.difficulty === difficulty)
    .map((entry) => `${entry.vendor}\u0000${entry.id}`));
  return candidates
    .map((candidate, index) => ({ candidate, index }))
    .sort((left, right) => {
      const leftDownranked = downranked.has(`${left.candidate.vendor}\u0000${left.candidate.id}`);
      const rightDownranked = downranked.has(`${right.candidate.vendor}\u0000${right.candidate.id}`);
      return Number(leftDownranked) - Number(rightDownranked) || left.index - right.index;
    })
    .map(({ candidate }) => candidate);
}

function resolveModelPolicyDomain(requestedDomain) {
  return MODEL_POLICY_DOMAINS.includes(requestedDomain) ? requestedDomain : null;
}

function cleanModelPolicyDomainState({ catalog, policy, modes, capabilities }) {
  const cleanDomains = (value) => {
    if (!value || typeof value !== "object" || Array.isArray(value)) return value;
    return Object.fromEntries(Object.entries(value).filter(([domain]) =>
      MODEL_POLICY_DOMAINS.includes(domain),
    ));
  };
  let cleanCatalog = catalog;
  if (catalog && typeof catalog === "object" && !Array.isArray(catalog)) {
    cleanCatalog = { ...catalog };
    for (const [id, entry] of Object.entries(catalog)) {
      if (!entry || typeof entry !== "object" || Array.isArray(entry)
        || entry.modelPolicyDomain === undefined
        || MODEL_POLICY_DOMAINS.includes(entry.modelPolicyDomain)) continue;
      const cleanEntry = { ...entry };
      delete cleanEntry.modelPolicyDomain;
      cleanCatalog[id] = cleanEntry;
    }
  }
  const cleanPolicy = policy && typeof policy === "object" && !Array.isArray(policy)
    ? {
      ...policy,
      ...(Object.hasOwn(policy, "domains") ? { domains: cleanDomains(policy.domains) } : {}),
      ...(policy.workspacePolicy && typeof policy.workspacePolicy === "object"
        && !Array.isArray(policy.workspacePolicy)
        ? {
          workspacePolicy: {
            ...policy.workspacePolicy,
            ...(Object.hasOwn(policy.workspacePolicy, "domains")
              ? { domains: cleanDomains(policy.workspacePolicy.domains) }
              : {}),
          },
        }
        : {}),
    }
    : policy;
  const cleanModes = modes && typeof modes === "object" && !Array.isArray(modes)
    ? {
      ...modes,
      ...(Object.hasOwn(modes, "domains") ? { domains: cleanDomains(modes.domains) } : {}),
    }
    : modes;
  const cleanCapabilities = Array.isArray(capabilities)
    ? capabilities.filter((entry) => MODEL_POLICY_DOMAINS.includes(entry?.domain))
    : capabilities;
  return {
    catalog: cleanCatalog,
    policy: cleanPolicy,
    modes: cleanModes,
    capabilities: cleanCapabilities,
  };
}

const DEFAULT_MODEL_RECOMMENDATIONS = {
  General: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Code: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  Infrastructure: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Security: { easy: "GPT-6.2 Sol", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  Business: { easy: "Claude Haiku 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Architecture: { easy: "Claude Sonnet 5.5", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  Research: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Carbon", complex: "Claude Fable 5.2" },
  Data: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Gemini 4 Neon" },
  Content: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  AI: { easy: "Gemini 4 Hydrogen", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  Orchestrator: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
};

function canonicalModelName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_./]/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

const MODEL_INPUT_COST_SNAPSHOT = {
  "claude-haiku-5-5": 0.10,
  "claude-sonnet-5-5": 2.00,
  "claude-sonnet-5": 2.00,
  "claude-opus-5-5": 4.00,
  "claude-fable-5-2": 8.00,
  "claude-fable-5-1": 10.00,
  "claude-fable-5": 10.00,
  "gpt-6-luna": 0.10,
  "gpt-6-1-terra": 1.00,
  "gpt-6-2-sol": 2.00,
  "gpt-6-1-sol": 2.00,
  "gpt-6-2-astra": 8.00,
  "gpt-6-astra": 10.00,
  "gemini-4-hydrogen": 1.50,
  "gemini-4-neon": 3.00,
  "gemini-4-carbon": 4.00,
  "mai-code-2-flash": 0.05,
  "mai-code-2": 0.50,
  "grok-4-7": 2.00,
  "kimi-k3": 0,
};

function canonicalModelCostName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_./]/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function getModelInputCost(model) {
  const profile = resolveModelCostProfile(model);
  if (profile.input !== null) return profile.input;
  if (typeof model?.vendor === "string"
    && model.vendor.trim().toLowerCase() === "customendpoint") return null;
  const names = [model?.id, model?.name, model?.family]
    .map(canonicalModelCostName)
    .filter(Boolean);
  for (const name of names) {
    if (Object.prototype.hasOwnProperty.call(MODEL_INPUT_COST_SNAPSHOT, name)) {
      return MODEL_INPUT_COST_SNAPSHOT[name];
    }
  }
  for (const name of names) {
    for (const [prefix, cost] of Object.entries(MODEL_INPUT_COST_SNAPSHOT)) {
      if (name === prefix || name.includes(prefix) || prefix.includes(name)) {
        return cost;
      }
    }
  }
  return null;
}

function finiteCost(value) {
  if (typeof value === "number") {
    return Number.isFinite(value) && value >= 0 ? value : null;
  }
  if (typeof value === "string" && value.trim()) {
    const parsed = Number(value.trim());
    return Number.isFinite(parsed) && parsed >= 0 ? parsed : null;
  }
  return null;
}

function findLiveCostValue(model, dimension) {
  if (!model || typeof model !== "object") return null;
  const patterns = {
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

  function visit(value, depth) {
    if (!value || typeof value !== "object" || depth > 4) return null;
    for (const [key, candidate] of Object.entries(value)) {
      if (typeof candidate === "object" && candidate !== null) {
        const normalizedKey = String(key).replace(/[^a-z0-9]/gi, "").toLowerCase();
        if (containerNames.has(normalizedKey)) {
          const found = visit(candidate, depth + 1);
          if (found !== null) return found;
        }
        if (patterns[dimension].test(String(key))) {
          const nested = finiteCost(candidate.value ?? candidate.credits ?? candidate.amount ?? candidate.cost);
          if (nested !== null) return nested;
        }
        continue;
      }
      if (patterns[dimension].test(String(key))) {
        const found = finiteCost(candidate);
        if (found !== null) return found;
      }
    }
    return null;
  }

  return visit(model, 0);
}

function resolveModelCostProfile(model) {
  const profile = {
    input: findLiveCostValue(model, "input"),
    output: findLiveCostValue(model, "output"),
    cacheRead: findLiveCostValue(model, "cacheRead"),
    cacheWrite: findLiveCostValue(model, "cacheWrite"),
    longContext: findLiveCostValue(model, "longContext"),
  };

  const vendor = typeof model?.vendor === "string" ? model.vendor.trim().toLowerCase() : "";
  if (profile.input === null && vendor !== "customendpoint") {
    const names = [model?.id, model?.name, model?.family]
      .map(canonicalModelCostName)
      .filter(Boolean);
    for (const name of names) {
      if (Object.prototype.hasOwnProperty.call(MODEL_INPUT_COST_SNAPSHOT, name)) {
        profile.input = MODEL_INPUT_COST_SNAPSHOT[name];
        break;
      }
    }
  }

  Object.defineProperties(profile, {
    inputCost: { value: profile.input, enumerable: false },
    outputCost: { value: profile.output, enumerable: false },
    cacheReadCost: { value: profile.cacheRead, enumerable: false },
    cacheWriteCost: { value: profile.cacheWrite, enumerable: false },
    longContextCost: { value: profile.longContext, enumerable: false },
  });
  return profile;
}

function adaptiveModelRecommendation({
  history = [],
  judgeHistory = [],
  eligibleModels = [],
  capabilities = [],
  capabilityRankings = [],
  preferences = [],
  domain = "",
  difficulty = "standard",
}) {
  const declaredModels = normalizeModelCapabilities(capabilities)
    .filter((entry) => entry.domain === domain && entry.difficulty === difficulty);
  eligibleModels = eligibleModels.filter((model) =>
    declaredModels.some((entry) => entry.id === model.id && entry.vendor === model.vendor),
  );
  const verifiedHistory = verifiedRoutingHistory(history);
  const exact = verifiedHistory.filter((record) =>
    record.domain === domain
    && record.difficulty === difficulty
    && (record.requestedModelId || record.requestedModelVerifiedId),
  );
  const pooled = verifiedHistory.filter((record) =>
    (record.requestedModelId || record.requestedModelVerifiedId)
    && (record.domain === domain || record.difficulty === difficulty)
    && !exact.includes(record),
  );
  const verifiedJudgeHistory = normalizeJudgeVerdictHistory(judgeHistory).filter((record) =>
    record.resolvedModelVerified === true
    && record.resolvedModelId
    && record.resolvedModelVendor
  );
  const exactJudge = verifiedJudgeHistory.filter((record) =>
    record.domain === domain
    && record.difficulty === difficulty,
  );
  const pooledJudge = verifiedJudgeHistory.filter((record) =>
    (record.domain === domain || record.difficulty === difficulty)
    && !exactJudge.includes(record),
  );

  const candidateStats = eligibleModels.map((model) => {
    const exactRecords = exact.filter((record) =>
      record.requestedModelId === model.id
      || record.requestedModelVerifiedId === model.id,
    );
    const pooledRecords = pooled.filter((record) =>
      record.requestedModelId === model.id
      || record.requestedModelVerifiedId === model.id,
    );
    const exactJudgeRecords = exactJudge.filter((record) =>
      record.resolvedModelId === model.id
      && record.resolvedModelVendor === model.vendor,
    );
    const pooledJudgeRecords = pooledJudge.filter((record) =>
      record.resolvedModelId === model.id
      && record.resolvedModelVendor === model.vendor,
    );
    const successes = exactRecords.filter((record) => record.outcome === "approved").length
      + pooledRecords.filter((record) => record.outcome === "approved").length * 0.25;
    const failures = exactRecords.filter((record) => record.outcome === "rejected").length
      + pooledRecords.filter((record) => record.outcome === "rejected").length * 0.25;
    const judgeWeights = {
      approved: 1,
      needs_revision: 0.65,
      needs_input: 0.4,
      rejected: 0,
    };
    const judgeSuccesses = exactJudgeRecords.reduce((total, record) =>
      total + judgeWeights[record.verdict], 0)
      + pooledJudgeRecords.reduce((total, record) =>
        total + judgeWeights[record.verdict] * 0.25, 0);
    const judgeEffectiveSamples = exactJudgeRecords.length
      + pooledJudgeRecords.length * 0.25;
    const routingEffectiveSamples = exactRecords.length + pooledRecords.length * 0.25;
    const effectiveSamples = routingEffectiveSamples + judgeEffectiveSamples;
    const routingScore = (successes + 1) / (routingEffectiveSamples + 2);
    const judgeScore = judgeEffectiveSamples
      ? (judgeSuccesses + 0.5) / (judgeEffectiveSamples + 1)
      : null;
    const score = judgeScore === null
      ? routingScore
      : routingEffectiveSamples
        ? (routingScore * routingEffectiveSamples + judgeScore * judgeEffectiveSamples)
        / effectiveSamples
        : judgeScore;
    return {
      ...model,
      inputCost: getModelInputCost(model),
      exactSamples: exactRecords.length,
      pooledSamples: pooledRecords.length,
      effectiveSamples,
      successes,
      failures,
      judgeExactSamples: exactJudgeRecords.length,
      judgePooledSamples: pooledJudgeRecords.length,
      judgeEffectiveSamples,
      judgeScore,
      score,
      evidenceSource: exactRecords.length
        ? "exact"
        : pooledRecords.length
          ? "pooled"
          : "none",
    };
  });

  const defaultCandidates = candidateStats
    .slice()
    .sort((left, right) => String(left.name ?? left.id).localeCompare(String(right.name ?? right.id))
      || left.vendor.localeCompare(right.vendor)
      || left.id.localeCompare(right.id));
  const benchmarkOrder = rankCandidatesByCapabilityBenchmark(
    defaultCandidates,
    capabilityRankings,
    domain,
    difficulty,
  );
  const benchmarkCandidates = new Map(benchmarkOrder.map((candidate) => [
    `${candidate.vendor}\u0000${candidate.id}`,
    candidate,
  ]));
  const learnedOrder = candidateStats
    .map((candidate) => benchmarkCandidates.get(
      `${candidate.vendor}\u0000${candidate.id}`,
    ) ?? candidate)
    .filter((candidate) =>
      candidate.exactSamples >= 2
      || (difficulty !== "complex" && candidate.exactSamples >= 1)
      || candidate.judgeExactSamples >= 2
      || (difficulty !== "complex" && candidate.judgeExactSamples >= 1),
    )
    .sort((left, right) => {
      const scoreGap = right.score - left.score;
      if (Math.abs(scoreGap) <= 0.03) {
        const leftCost = left.inputCost;
        const rightCost = right.inputCost;
        if (Number.isFinite(leftCost) && Number.isFinite(rightCost) && leftCost !== rightCost) {
          return leftCost - rightCost;
        }
      }
      return scoreGap
        || right.exactSamples - left.exactSamples
        || String(left.name ?? left.id).localeCompare(String(right.name ?? right.id));
    });
  const learnedIdentities = new Set(learnedOrder.map((candidate) =>
    `${candidate.vendor}\u0000${candidate.id}`,
  ));
  const evidenceOrder = learnedOrder.length
    ? [...learnedOrder, ...benchmarkOrder.filter((candidate) =>
      !learnedIdentities.has(`${candidate.vendor}\u0000${candidate.id}`),
    )]
    : benchmarkOrder;
  const candidates = rankCandidatesByPreference(
    evidenceOrder,
    preferences,
    domain,
    difficulty,
  );
  const recommended = candidates[0] ?? null;
  const recommendationIdentity = recommended
    ? `${recommended.vendor}\u0000${recommended.id}`
    : "";
  const rankBasis = !recommended
    ? "none"
    : isModelDownranked(preferences, recommended, domain, difficulty)
      ? "preference"
      : learnedIdentities.has(recommendationIdentity)
        ? "learned"
        : recommended?.capabilityBenchmarkRank
          ? "benchmark"
          : "default";
  return {
    recommended,
    mode: learnedOrder.length ? "learned" : recommended ? "capability" : "none",
    rankBasis,
    evidenceSource: rankBasis === "learned" ? recommended.evidenceSource
      : rankBasis === "benchmark" ? "comparable-benchmark"
        : recommended ? "declared-capability" : "none",
    exactSamples: recommended?.exactSamples ?? 0,
    pooledSamples: recommended?.pooledSamples ?? 0,
    score: rankBasis === "learned" ? recommended.score : null,
    judgeExactSamples: recommended?.judgeExactSamples ?? 0,
    judgePooledSamples: recommended?.judgePooledSamples ?? 0,
    judgeScore: rankBasis === "learned" ? recommended.judgeScore ?? null : null,
    candidates,
  };
}

function resolveAutoModelAssignment({
  history = [],
  judgeHistory = [],
  eligibleModels = [],
  capabilities = [],
  capabilityRankings = [],
  preferences = [],
  domain = "",
  difficulty = "standard",
}) {
  const candidates = normalizeModelCapabilities(capabilities)
    .filter((entry) => entry.domain === domain && entry.difficulty === difficulty)
    .map((entry) => eligibleModels.find((model) =>
      model.id === entry.id && model.vendor === entry.vendor,
    ))
    .filter(Boolean);
  const adaptive = adaptiveModelRecommendation({
    history,
    judgeHistory,
    eligibleModels: candidates,
    capabilities,
    capabilityRankings,
    preferences,
    domain,
    difficulty,
  });
  if (adaptive.recommended) {
    return {
      source: adaptive.mode === "learned" ? "learned" : "capability",
      rankBasis: adaptive.rankBasis,
      difficulty,
      id: adaptive.recommended.id,
      vendor: adaptive.recommended.vendor,
      name: adaptive.recommended.name ?? adaptive.recommended.id,
      candidates: adaptive.candidates.map((candidate) => ({
        id: candidate.id,
        vendor: candidate.vendor,
        name: candidate.name ?? candidate.id,
      })),
      ...(adaptive.mode === "learned" ? {
        exactSamples: adaptive.exactSamples,
        pooledSamples: adaptive.pooledSamples,
        score: adaptive.score,
        judgeExactSamples: adaptive.judgeExactSamples,
        judgePooledSamples: adaptive.judgePooledSamples,
        judgeScore: adaptive.judgeScore,
      } : {}),
    };
  }
  return { source: "none", difficulty, configured: false };
}

function resolveExactEffectiveModelAssignment({
  policy,
  target,
  history = [],
  judgeHistory = [],
  capabilities = [],
  capabilityRankings = [],
  preferences = [],
  eligibleModels: detectedModels = [],
  availabilityState = {},
  now = Date.now(),
  rankConfiguredCandidates = false,
}) {
  const normalized = normalizeModelPolicy(policy);
  const assignment = resolveModelCandidatePool(normalized, target, capabilities);
  const workspaceScope = target?.workspacePolicy ?? normalized.workspacePolicy;
  const disabledModels = effectiveDisabledModels(normalized, workspaceScope);
  const eligibleModels = resolveEffectiveEligibleModels({
    policy: normalized,
    workspacePolicy: workspaceScope,
    detectedModels,
  });
  if (assignment.source !== "none") {
    const configuredCandidates = normalizeModelCandidateList(assignment.candidates ?? assignment);
    const candidatePool = configuredCandidates.filter((candidate) =>
      isModelEnabled(candidate, disabledModels)
      && eligibleModels.some((model) =>
        model.id === candidate.id && model.vendor === candidate.vendor,
      )
      && !isModelQuarantined(availabilityState, candidate, now),
    );
    if (assignment.configured === true) {
      const capabilityDeclaredCandidates = candidatePool.filter((candidate) =>
        normalizeModelCapabilities(capabilities).some((entry) =>
          entry.id === candidate.id
          && entry.vendor === candidate.vendor
          && entry.domain === target?.domain
          && entry.difficulty === assignment.difficulty,
        ),
      );
      if (!capabilityDeclaredCandidates.length) {
        return {
          source: "none",
          difficulty: assignment.difficulty,
          configured: true,
          eligible: false,
          candidates: [],
          reason: "No eligible model is available for the current policy.",
        };
      }
      const orderedCandidates = rankConfiguredCandidates
        ? rankCandidatesByPreference(
          capabilityDeclaredCandidates,
          preferences,
          target?.domain,
          assignment.difficulty,
        )
        : capabilityDeclaredCandidates;
      return {
        ...assignment,
        ...orderedCandidates[0],
        source: assignment.source,
        configured: true,
        eligible: true,
        candidates: orderedCandidates,
        rankBasis: "manual",
      };
    }
    const adaptive = resolveAutoModelAssignment({
      history,
      judgeHistory,
      eligibleModels: candidatePool,
      capabilities,
      capabilityRankings,
      preferences,
      domain: typeof target?.domain === "string" ? target.domain : "",
      difficulty: assignment.difficulty,
    });
    const orderedCandidates = adaptive.candidates ?? [];
    if (!orderedCandidates.length) {
      return {
        source: "none",
        difficulty: assignment.difficulty,
        configured: false,
        eligible: false,
        candidates: [],
        reason: "No eligible model is available for the current policy.",
      };
    }
    return {
      ...assignment,
      ...orderedCandidates[0],
      source: assignment.source,
      configured: assignment.configured === true,
      eligible: true,
      candidates: orderedCandidates,
      rankBasis: adaptive.rankBasis,
      learningMode: adaptive.source,
      exactSamples: adaptive.exactSamples ?? 0,
      pooledSamples: adaptive.pooledSamples ?? 0,
      learningScore: adaptive.score ?? null,
      judgeExactSamples: adaptive.judgeExactSamples ?? 0,
      judgePooledSamples: adaptive.judgePooledSamples ?? 0,
      judgeLearningScore: adaptive.judgeScore ?? null,
    };
  }
  return {
    source: "none",
    difficulty: assignment.difficulty,
    configured: false,
    eligible: false,
    candidates: [],
    reason: normalizeModelPolicy(
      target?.workspacePolicy ?? normalized,
    ).mode === "manual"
      ? "No model candidates are configured for this task."
      : "No models declare a capability for this task.",
  };
}

function resolveEffectiveModelAssignment(options) {
  const requestedDifficulty = ["easy", "standard", "complex"].includes(
    options?.target?.difficulty,
  ) ? options.target.difficulty : "standard";
  const fallbackOrder = ["complex", "standard", "easy"];
  const startIndex = fallbackOrder.indexOf(requestedDifficulty);
  let resolved;

  for (const difficulty of fallbackOrder.slice(startIndex)) {
    const target = { ...options.target, difficulty };
    resolved = resolveExactEffectiveModelAssignment({ ...options, target });
    if (resolved?.eligible) {
      return {
        ...resolved,
        requestedDifficulty,
        ...(difficulty !== requestedDifficulty
          ? { fallbackFromDifficulty: requestedDifficulty }
          : {}),
      };
    }
  }

  return {
    ...resolved,
    requestedDifficulty,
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
} = {}) {
  const inventory = inventoryStatus === "loaded" || inventoryStatus === "cached-fresh"
    ? {
      code: "live-verified",
      label: "Live inventory accepted",
    }
    : inventoryStatus === "pending"
      ? { code: "pending", label: "Live inventory pending" }
      : inventoryStatus === "error" || inventoryStatus === "rejected"
        ? { code: "rejected", label: "Live inventory rejected" }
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

function resolveConfiguredMatrixAssignment({
  policy,
  target,
  history = [],
  judgeHistory = [],
  capabilities = [],
  capabilityRankings = [],
  preferences = [],
  availabilityState = {},
  excludeModels = [],
  now = Date.now(),
}) {
  const requestedDifficulty = ["easy", "standard", "complex"].includes(
    target?.difficulty,
  ) ? target.difficulty : "standard";
  const fallbackOrder = ["complex", "standard", "easy"];
  const startIndex = fallbackOrder.indexOf(requestedDifficulty);
  const excluded = new Set((Array.isArray(excludeModels) ? excludeModels : [])
    .map((model) => `${model?.vendor}\u0000${model?.id}`));
  const normalized = normalizeModelPolicy(policy);

  for (const difficulty of fallbackOrder.slice(startIndex)) {
    const exactTarget = { ...target, difficulty };
    const assignment = resolveModelCandidatePool(normalized, exactTarget, capabilities);
    if (assignment.source === "none") continue;
    const candidateModels = normalizeModelCandidateList(assignment.candidates)
      .filter((candidate) =>
        !excluded.has(`${candidate.vendor}\u0000${candidate.id}`));
    if (candidateModels.length === 0) continue;
    const resolved = resolveExactEffectiveModelAssignment({
      policy: normalized,
      target: exactTarget,
      history,
      judgeHistory,
      capabilities,
      capabilityRankings,
      preferences,
      eligibleModels: candidateModels,
      availabilityState,
      now,
      rankConfiguredCandidates: true,
    });
    if (!resolved?.eligible) continue;
    return {
      ...resolved,
      requestedDifficulty,
      ...(difficulty !== requestedDifficulty
        ? { fallbackFromDifficulty: requestedDifficulty }
        : {}),
    };
  }
  return {
    source: "none",
    difficulty: requestedDifficulty,
    requestedDifficulty,
    configured: false,
    eligible: false,
    candidates: [],
    reason: "No fallback matrix candidate is eligible for this task.",
  };
}

function resolveDispatchModelAttribution({ policy, modelArgument } = {}) {
  if (typeof modelArgument !== "string" || !modelArgument
    || typeof policy?.modelId !== "string" || !policy.modelId
    || typeof policy?.vendor !== "string" || !policy.vendor) {
    return {
      requestedModelVerified: false,
      resolvedModelVerified: false,
    };
  }
  const requestedModelVerified = policy.requestedModelVerified !== false
    && !["configured-matrix", "capability-matrix"].includes(policy.selectionMode);
  return {
    requestedModelId: policy.modelId,
    requestedModelVendor: policy.vendor,
    requestedModelArgument: modelArgument,
    requestedModelVerified,
    ...(requestedModelVerified
      ? { requestedModelVerifiedId: policy.modelId }
      : {}),
    resolvedModelVerified: false,
  };
}

function sanitizeMissingAgentTextDetailed(value, maxLength = 1000) {
  let text = typeof value === "string" ? value : "";
  text = text
    .replace(/\0/g, " ")
    .replace(/\r?\n/g, " ")
    .replace(/[\t ]+/g, " ")
    .trim();
  const redactions = new Set();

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

function sanitizeMissingAgentText(value, maxLength = 1000) {
  return sanitizeMissingAgentTextDetailed(value, maxLength).text;
}

function detectMissingAgentRedactions(value) {
  return sanitizeMissingAgentTextDetailed(value, 100000).redactions;
}

function normalizeMissingAgentTaskCategory(value) {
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

function normalizeMissingAgentCapabilityGap(value) {
  const text = sanitizeMissingAgentText(value, 300).toLowerCase();
  if (!text) return "unverified-capability-gap";
  if (/tool|runtime|coverage/.test(text)) return "missing-tool-coverage";
  if (/authorization|permission|approval/.test(text)) return "missing-authorization";
  if (/agent|specialist|worker|role/.test(text)) return "missing-agent-role";
  if (/route|routing|policy/.test(text)) return "routing-gap";
  return "capability-gap";
}

function normalizeMissingAgentRole(value) {
  const role = sanitizeMissingAgentText(value, 300)
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return role || "missing-specialist";
}

function createMissingAgentDedupKey(input, reason, suggestedRole) {
  const payload = typeof input === "object" && input
    ? input
    : {
      requestedTask: input,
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

function normalizePrivacySafeMissingAgentDedupKey(value, fallbackParts) {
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

function normalizeMissingAgentNameList(value) {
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

function normalizeMissingAgentStatus(value) {
  return typeof value === "string" && MISSING_AGENT_REQUEST_STATES.includes(value)
    ? value
    : null;
}

function normalizeMissingAgentTimestamp(value, fallback) {
  if (typeof value === "string" && !Number.isNaN(Date.parse(value))) return value;
  return fallback;
}

function normalizeMissingAgentIssue(value) {
  const issue = value;
  if (!issue || typeof issue !== "object" || Array.isArray(issue)) return null;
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
  if (!Number.isInteger(issue.number) || issue.number <= 0) return null;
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
    || !["open", "closed"].includes(issue.issueState)
    || !["marker_search", "pasted_link"].includes(issue.linkMethod)
    || !MISSING_AGENT_ISSUE_SYNC_RESULTS.includes(issue.syncResult)) return null;
  const lastCheckedAt = normalizeMissingAgentTimestamp(issue.lastCheckedAt, null);
  const lastUpdatedAt = normalizeMissingAgentTimestamp(issue.lastUpdatedAt, null);
  if (!lastCheckedAt || !lastUpdatedAt) return null;
  const syncError = typeof issue.syncError === "string"
    ? sanitizeMissingAgentText(issue.syncError, 300)
    : "";
  return {
    repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
    number,
    url,
    title,
    creator,
    marker,
    linkageState: "linked",
    issueState: issue.issueState,
    linkMethod: issue.linkMethod,
    lastCheckedAt,
    lastUpdatedAt,
    syncResult: issue.syncResult,
    syncError,
  };
}

function normalizeGitHubCreatorLogin(value) {
  const login = typeof value === "string" ? value.trim() : "";
  return /^(?!-)[A-Za-z0-9](?:[A-Za-z0-9-]{0,37}[A-Za-z0-9])?$/.test(login)
    && !login.includes("--")
    ? login
    : "";
}

function normalizeCanonicalGitHubIssueUrl(value) {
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

async function readGitHubJson(url, fetchImpl, accessToken = "") {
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
  record,
  fetchImpl,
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
  const candidates = Array.isArray(response.data?.items)
    ? response.data.items.map((candidate) => matchGitHubIssueCandidate(candidate, record)).filter(Boolean)
    : [];
  return { ok: true, result: "ok", candidates, error: "" };
}

async function getGitHubIssueByNumber(
  number,
  fetchImpl,
  accessToken = "",
) {
  if (!Number.isInteger(number) || number <= 0) {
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

function normalizeMissingAgentRequestId(value) {
  return typeof value === "string"
    && /^nmr-[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/.test(value)
    ? value
    : "";
}

function normalizeMissingAgentRequestMarker(value) {
  if (typeof value !== "string") return "";
  const match = value.match(/^<!-- aro-request: (.+) -->$/);
  if (!match) return "";
  const requestId = match[1];
  return normalizeMissingAgentRequestId(requestId)
    ? `<!-- aro-request: ${requestId} -->`
    : "";
}

function getMissingAgentRequestMarker(record) {
  const requestId = normalizeMissingAgentRequestId(record?.id);
  return requestId ? `<!-- aro-request: ${requestId} -->` : "";
}

function buildMissingAgentIssueDraftContext(record) {
  const value = (field, limit) =>
    sanitizeMissingAgentText(record?.[field] ?? "", limit) || "Unknown";
  return {
    requestedTask: value("requestedTask", 500),
    suggestedRole: value("suggestedRole", 300),
    requiredTools: normalizeMissingAgentNameList(record?.requiredTools).length
      ? normalizeMissingAgentNameList(record.requiredTools)
      : ["Unknown"],
    reason: value("reason", 1000),
    evidence: value("evidence", 1500),
  };
}

function createMissingAgentLocalIssueDraft(record) {
  const fields = buildMissingAgentIssueDraftContext(record);
  return {
    schemaVersion: MISSING_AGENT_ISSUE_DRAFT_SCHEMA_VERSION,
    title: `[NO_RIGHT_FIT] ${fields.suggestedRole}`.slice(0, 300),
    ...fields,
  };
}

function buildCreateAgentPrompt(record) {
  const fields = buildMissingAgentIssueDraftContext(record);
  const scopeExclusions = sanitizeMissingAgentText(
    record?.scopeExclusions ?? "",
    1000,
  ) || "Unknown";
  const acceptanceCriteria = sanitizeMissingAgentText(
    record?.acceptanceCriteria ?? "",
    1000,
  ) || "Unknown";
  return [
    `/create-agent Create a repository-local custom agent from Aro Agent Request ${record?.id || "Unknown"}.`,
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

function buildMissingAgentIssueGenerationPrompt(record) {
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

function validateMissingAgentIssueDraft(value, record) {
  let draft = value;
  if (typeof draft === "string") {
    const trimmed = draft.trim();
    if (!trimmed.startsWith("{") || !trimmed.endsWith("}")) return null;
    try {
      draft = JSON.parse(trimmed);
    } catch {
      return null;
    }
  }
  if (!draft || typeof draft !== "object" || Array.isArray(draft)) return null;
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

function buildMissingAgentIssueDraftBody(draft, record) {
  const valid = draft && typeof draft === "object" && !Array.isArray(draft)
    ? draft
    : null;
  if (!valid) return "";
  const marker = getMissingAgentRequestMarker(record);
  if (!marker) return "";
  return [
    "### Requested task",
    "",
    valid.requestedTask,
    "",
    "### Suggested agent role",
    "",
    valid.suggestedRole,
    "",
    "### Required tools",
    "",
    valid.requiredTools.join(", "),
    "",
    "### Reason",
    "",
    valid.reason,
    "",
    "### Evidence",
    "",
    valid.evidence,
    "",
    "### ARO tracking",
    "",
    marker,
  ].join("\n").slice(0, 8000);
}

function buildMissingAgentGitHubDraftUrl(draft, record) {
  if (!draft || typeof draft.title !== "string") return "";
  const body = buildMissingAgentIssueDraftBody(draft, record);
  if (!draft.title || !body) return "";
  const url = new URL(
    `https://github.com/${NO_RIGHT_FIT_TARGET_REPOSITORY}/issues/new`,
  );
  url.searchParams.set("title", draft.title);
  url.searchParams.set("body", body);
  return url.toString();
}

function hasExactMissingAgentMarker(body, marker) {
  const expected = normalizeMissingAgentRequestMarker(marker);
  if (!expected || typeof body !== "string") return false;
  return body.split(/\r?\n/).some((line) => line.trim() === expected);
}

function createMissingAgentSelectedIssue(
  candidate,
  record,
  linkMethod = "marker_search",
  checkedAt = new Date().toISOString(),
) {
  const marker = getMissingAgentRequestMarker(record);
  const body = typeof candidate?.body === "string" ? candidate.body : "";
  if (!marker || (linkMethod === "marker_search" && !hasExactMissingAgentMarker(body, marker))) {
    return null;
  }
  return normalizeMissingAgentIssue({
    repo: NO_RIGHT_FIT_TARGET_REPOSITORY,
    number: candidate?.number,
    url: candidate?.html_url ?? candidate?.url,
    title: candidate?.title,
    creator: candidate?.creator ?? candidate?.user?.login,
    marker,
    linkageState: "linked",
    issueState: candidate?.state === "closed" ? "closed" : "open",
    linkMethod,
    lastCheckedAt: checkedAt,
    lastUpdatedAt: normalizeMissingAgentTimestamp(candidate?.updated_at, checkedAt),
    syncResult: "ok",
    syncError: "",
  });
}

function matchGitHubIssueCandidate(candidate, record) {
  return createMissingAgentSelectedIssue(candidate, record, "marker_search");
}

function createMissingAgentIssueDraftFingerprint(record) {
  return JSON.stringify([
    getMissingAgentRequestMarker(record),
    buildMissingAgentIssueDraftContext(record),
  ]);
}

function createMissingAgentDuplicateSearchFingerprint(record) {
  return JSON.stringify([getMissingAgentRequestMarker(record), NO_RIGHT_FIT_TARGET_REPOSITORY]);
}

function validateMissingAgentIssueCandidate(candidate, record) {
  const issue = normalizeMissingAgentIssue(candidate);
  return issue?.marker === getMissingAgentRequestMarker(record) ? issue : null;
}

function normalizeMissingAgentDuplicateSearchState(value, record) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const fingerprint = createMissingAgentDuplicateSearchFingerprint(record);
  if (value.fingerprint !== fingerprint) return null;
  const candidates = Array.isArray(value.candidates)
    ? value.candidates
      .map((candidate) => validateMissingAgentIssueCandidate(candidate, record))
      .filter(Boolean)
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

function withMissingAgentIssueSyncFailure(issue, syncResult, message, checkedAt) {
  const normalized = normalizeMissingAgentIssue(issue);
  if (!normalized || !MISSING_AGENT_ISSUE_SYNC_RESULTS.includes(syncResult)
    || syncResult === "ok") return null;
  return normalizeMissingAgentIssue({
    ...normalized,
    lastCheckedAt: normalizeMissingAgentTimestamp(checkedAt, new Date().toISOString()),
    syncResult,
    syncError: sanitizeMissingAgentText(message, 300),
  });
}

function refreshMissingAgentIssue(
  issue,
  candidate,
  record,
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

function normalizeMissingAgentUnknownValue(value, depth = 0) {
  if (depth >= 6) return null;
  if (value === null || typeof value === "boolean") return value;
  if (typeof value === "number") return Number.isFinite(value) ? value : null;
  if (typeof value === "string") return sanitizeMissingAgentText(value, 1000);
  if (Array.isArray(value)) {
    return value.slice(0, 50).map((entry) =>
      normalizeMissingAgentUnknownValue(entry, depth + 1));
  }
  if (typeof value === "object") {
    const output = {};
    for (const [key, entry] of Object.entries(value).slice(0, 100)) {
      const normalized = normalizeMissingAgentUnknownValue(entry, depth + 1);
      if (normalized !== null && normalized !== undefined) output[key] = normalized;
    }
    return output;
  }
  return null;
}

function normalizeMissingAgentRequest(record) {
  if (!record || typeof record !== "object" || Array.isArray(record)) return null;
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
  const reason = sanitizeMissingAgentText(record.reason ?? "", 1000);
  const suggestedRole = sanitizeMissingAgentText(record.suggestedRole ?? "", 300);
  if (!suggestedRole) return null;
  const evidence = sanitizeMissingAgentText(record.evidence ?? "", 1500);
  const scopeExclusions = sanitizeMissingAgentText(record.scopeExclusions ?? "", 1000);
  const acceptanceCriteria = sanitizeMissingAgentText(record.acceptanceCriteria ?? "", 1000);
  const now = new Date().toISOString();
  const createdAt = normalizeMissingAgentTimestamp(record.createdAt, now);
  const updatedAt = normalizeMissingAgentTimestamp(record.updatedAt, createdAt);
  const fallbackParts = { requestedTask, reason, suggestedRole };
  const dedupKey = createMissingAgentDedupKey(fallbackParts);
  const attemptedSpecialists = normalizeMissingAgentNameList(record.attemptedSpecialists);
  const searchedSpecialists = normalizeMissingAgentNameList(record.searchedSpecialists);
  const requiredTools = normalizeMissingAgentNameList(record.requiredTools);

  const redactions = new Set(detectMissingAgentRedactions(
    `${requestedTask}\n${reason}\n${evidence}\n${suggestedRole}\n${scopeExclusions}\n${acceptanceCriteria}`,
  ));
  const privacyInput = record.privacy && typeof record.privacy === "object"
    ? record.privacy
    : null;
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
    "routedAt", "existingIssue", "issueDraft",
  ]);
  const unknownFields = {};
  for (const [key, value] of Object.entries(record)) {
    if (knownFields.has(key)) continue;
    const normalized = normalizeMissingAgentUnknownValue(value);
    if (normalized !== null && normalized !== undefined) unknownFields[key] = normalized;
  }
  return {
    ...unknownFields,
    id: requestId,
    event,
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

function normalizeMissingAgentRequestStore(value) {
  // VS Code Memento implementations may represent an absent key as either
  // undefined or null. Neither value is a stored envelope, so initialize both
  // through the one supported current-v1 shape.
  const isEmptyInitialization = value === undefined || value === null;
  const envelope = value && typeof value === "object" && !Array.isArray(value)
    ? value
    : null;
  const actualSchemaVersion = isEmptyInitialization
    ? MISSING_AGENT_REQUESTS_SCHEMA_VERSION
    : Object.hasOwn(envelope ?? {}, "schemaVersion")
      ? envelope.schemaVersion
      : undefined;
  const hasCurrentVersion = actualSchemaVersion === MISSING_AGENT_REQUESTS_SCHEMA_VERSION;
  const isFuture = Number.isInteger(actualSchemaVersion)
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
    ? envelope.records
    : [];
  const records = [];
  const quarantine = Array.isArray(envelope?.quarantine)
    ? envelope.quarantine.slice(-200)
    : [];
  const seen = new Set();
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
    if (seen.has(normalized.dedupKey)) return;
    seen.add(normalized.dedupKey);
    records.push(normalized);
  });
  const unknownFields = {};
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
      ? "Use Repair requests in the Requests panel to preserve the raw state and replace the live store with an empty current-version envelope. No data was changed, reset, or migrated."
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

function serializeMissingAgentRequestStore(value, records) {
  const store = normalizeMissingAgentRequestStore(value);
  if (store.readOnly) return null;
  return {
    ...store.unknownFields,
    schemaVersion: MISSING_AGENT_REQUESTS_SCHEMA_VERSION,
    records: normalizeMissingAgentRequestHistory(records),
    quarantine: store.quarantine,
  };
}

function normalizeMissingAgentRequestHistory(value) {
  if (!Array.isArray(value)) return [];
  const seen = new Set();
  return value
    .map(normalizeMissingAgentRequest)
    .filter((record) => record?.id && record.dedupKey)
    .filter((record) => {
      if (seen.has(record.dedupKey)) return false;
      seen.add(record.dedupKey);
      return true;
    })
    .slice(-200);
}

function deduplicateMissingAgentRequests(history, record) {
  const current = normalizeMissingAgentRequestHistory(history);
  const normalized = normalizeMissingAgentRequest(record);
  if (!normalized) return { duplicate: false, record: null, existing: null };
  const existing = current.find((entry) => entry.dedupKey === normalized.dedupKey) ?? null;
  if (!existing) return { duplicate: false, record: normalized, existing: null };
  return {
    duplicate: true,
    record: existing,
    existing,
  };
}

function summarizeMissingAgentRequests(value) {
  const history = normalizeMissingAgentRequestHistory(
    Array.isArray(value) ? value : normalizeMissingAgentRequestStore(value).records,
  );
  const counts = {};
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

function getMissingAgentRequestActions(status, existingIssue = null) {
  const normalized = normalizeMissingAgentStatus(status);
  if (!normalized) return null;
  const hasSelectedIssue = Boolean(normalizeMissingAgentIssue(existingIssue));
  const secondary = [];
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

function normalizeRoutingRecord(record) {
  if (!record || typeof record !== "object") return null;
  const difficulty = ["easy", "standard", "complex"].includes(record.difficulty)
    ? record.difficulty
    : "standard";
  const outcome = ["approved", "needs_revision", "rejected", "needs_input"].includes(record.outcome)
    ? record.outcome
    : "unknown";
  return {
    timestamp: typeof record.timestamp === "string" ? record.timestamp : new Date().toISOString(),
    difficulty,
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

function normalizeRoutingHistory(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeRoutingRecord)
    .filter(Boolean)
    .slice(-100);
}

function normalizeUserFeedbackRecord(record) {
  if (!record || typeof record !== "object"
    || !USER_FEEDBACK_CATEGORIES.includes(record.category)) return null;
  const normalizeAttribution = (value, state, allowedValues) => {
    if (!FEEDBACK_ATTRIBUTION_STATES.includes(state)) return null;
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

function normalizeUserFeedbackHistory(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeUserFeedbackRecord)
    .filter((record) => record?.id && record.timestamp)
    .slice(-100);
}

function normalizeJudgeVerdictRecord(record, contextRecord) {
  if (!record || typeof record !== "object") return null;

  // Validate required fields
  const verdict = typeof record.verdict === "string"
    ? record.verdict.trim().toLowerCase().replace(/[\s-]+/g, "_")
    : "";
  if (!JUDGE_VERDICTS.includes(verdict)) return null;

  // Normalize and validate optional fields
  const rawPhase = typeof record.reviewPhase === "string"
    ? record.reviewPhase.trim().toLowerCase()
    : typeof record.phase === "string"
      ? record.phase.trim().toLowerCase()
      : "";
  const phase = JUDGE_PHASES.includes(rawPhase) ? rawPhase :
    contextRecord?.reviewPhase && JUDGE_PHASES.includes(contextRecord.reviewPhase) ? contextRecord.reviewPhase : "unknown";

  const agentId = typeof record.agentId === "string" && record.agentId.trim() ? record.agentId.trim() : "";
  const workerName = typeof record.workerName === "string" && record.workerName.trim() ? record.workerName.trim() : "";
  const domain = contextRecord?.domain || (typeof record.domain === "string" && record.domain.trim() ? record.domain.trim() : "Unknown");
  const difficulty = contextRecord?.difficulty || (["easy", "standard", "complex"].includes(record.difficulty) ? record.difficulty : "standard");
  const confidence = JUDGE_CONFIDENCE_LEVELS.includes(record.confidence) ? record.confidence : undefined;

  // Validate numeric fields
  const timestamp = typeof record.timestamp === "string" ? record.timestamp : new Date().toISOString();
  const requestId = typeof record.requestId === "string" && record.requestId.trim() ? record.requestId.trim() : undefined;
  const judgeIdentityValues = new Set([
    "PreflightJudge",
    "QualityJudge",
    "Aro · Preflight Judge",
    "Aro · Quality Judge",
    record.judgeId,
    record.judgeName,
  ].filter((value) => typeof value === "string" && value.trim()));

  // Validate resolved model fields - Judge is a judge/agent creator, never a resolved model
  // Reject resolvedModelId if it equals any agent ID including Judge
  // Use context if available and record doesn't have explicit values
  let resolvedModelId = typeof record.resolvedModelId === "string" && record.resolvedModelId.trim()
    ? record.resolvedModelId.trim()
    : contextRecord?.resolvedModelId;

  // Reject resolvedModelId if it equals Judge, any other agent ID, or "unknown"
  // Agent IDs and "unknown" should never appear in model fields
  if (judgeIdentityValues.has(resolvedModelId) || resolvedModelId === "unknown" || resolvedModelId === record.agentId) {
    resolvedModelId = undefined;
  }

  const resolvedModelVendor = typeof record.resolvedModelVendor === "string" && record.resolvedModelVendor.trim()
    ? record.resolvedModelVendor.trim()
    : contextRecord?.resolvedModelVendor;
  const resolvedModelVerified = record.resolvedModelVerified === true || contextRecord?.resolvedModelVerified === true;

  // Validate model request fields
  // Never place judge in model fields - reject if any model field equals Judge or judge/agent IDs
  // Use context if available and record doesn't have explicit values
  let requestedModelId = typeof record.requestedModelId === "string" && record.requestedModelId.trim()
    ? record.requestedModelId.trim()
    : contextRecord?.requestedModelId;
  let requestedModelVerifiedId = typeof record.requestedModelVerifiedId === "string" && record.requestedModelVerifiedId.trim()
    ? record.requestedModelVerifiedId.trim()
    : contextRecord?.requestedModelVerifiedId;
  const requestedModelVendor = typeof record.requestedModelVendor === "string"
    && record.requestedModelVendor.trim()
    ? record.requestedModelVendor.trim()
    : contextRecord?.requestedModelVendor;
  const requestedModelArgument = typeof record.requestedModelArgument === "string"
    && record.requestedModelArgument.trim()
    ? record.requestedModelArgument.trim()
    : contextRecord?.requestedModelArgument;
  const requestedModelVerified = record.requestedModelVerified === true
    || contextRecord?.requestedModelVerified === true;

  // Reject model fields if they equal Judge, any judge/agent ID, or "unknown"
  if (judgeIdentityValues.has(requestedModelId) || requestedModelId === "unknown" || requestedModelId === record.agentId) {
    requestedModelId = undefined;
  }
  if (judgeIdentityValues.has(requestedModelVerifiedId) || requestedModelVerifiedId === "unknown" || requestedModelVerifiedId === record.agentId) {
    requestedModelVerifiedId = undefined;
  }

  // Validate judge fields (who performed the judging)
  // Use context or the phase-specific judge identity; never a generic legacy role
  const reviewPhase = typeof record.reviewPhase === "string" && record.reviewPhase.trim()
    ? record.reviewPhase.trim().toLowerCase()
    : typeof contextRecord?.reviewPhase === "string"
      ? contextRecord.reviewPhase.trim().toLowerCase()
      : undefined;
  const attributionPhase = phase !== "unknown" ? phase : reviewPhase;
  const defaultPhaseJudge = attributionPhase === "preflight"
    ? { id: "PreflightJudge", name: "Aro · Preflight Judge" }
    : (attributionPhase === "final" || attributionPhase === "review")
      ? { id: "QualityJudge", name: "Aro · Quality Judge" }
      : { id: "QualityJudge", name: "Aro · Quality Judge" };
  const judgeIdCandidate = typeof record.judgeId === "string" && record.judgeId.trim()
    ? record.judgeId.trim()
    : contextRecord?.judgeId || defaultPhaseJudge.id;
  const judgeNameCandidate = typeof record.judgeName === "string" && record.judgeName.trim()
    ? record.judgeName.trim()
    : contextRecord?.judgeName || defaultPhaseJudge.name;
  const judgeId = !judgeIdCandidate || judgeIdCandidate === "Judge" || judgeIdCandidate === "Unknown"
    ? defaultPhaseJudge.id
    : judgeIdCandidate;
  const judgeName = !judgeNameCandidate || judgeNameCandidate === "Judge" || judgeNameCandidate === "Unknown"
    ? defaultPhaseJudge.name
    : judgeNameCandidate;

  let normalizedAgentId = agentId;
  if (["Judge", "Unknown", "PreflightJudge", "QualityJudge", "Aro · Preflight Judge", "Aro · Quality Judge"].includes(normalizedAgentId)) {
    normalizedAgentId = defaultPhaseJudge.id;
  }

  // Validate judged worker fields (who was being judged)
  // Never use record.agentId/workerName as fallback unless explicitly identified as judgedAgent
  // Only use context enrichment when requestId matches
  // Reject Judge, "unknown", or any judge ID/name in judged fields
  let judgedAgentId = typeof record.judgedAgentId === "string" && record.judgedAgentId.trim()
    ? record.judgedAgentId.trim()
    : (contextRecord?.requestId === record.requestId ? contextRecord?.judgedAgentId : undefined);
  let judgedAgentName = typeof record.judgedAgentName === "string" && record.judgedAgentName.trim()
    ? record.judgedAgentName.trim()
    : (contextRecord?.requestId === record.requestId ? contextRecord?.judgedAgentName : undefined);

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
    ? record.defectCategories.filter(cat => DEFECT_CATEGORIES.includes(cat))
    : undefined;
  if (defectCategories && defectCategories.length === 0) {
    defectCategories = undefined;
  }

  // Validate scopeViolations (must be array of valid violation types)
  let scopeViolations = Array.isArray(record.scopeViolations)
    ? record.scopeViolations.filter(violation => SCOPE_VIOLATION_TYPES.includes(violation))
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

  return {
    timestamp,
    requestId,
    agentId: normalizedAgentId,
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
    difficulty,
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
  };
}

function normalizeJudgeVerdictHistory(value) {
  if (!Array.isArray(value)) return [];
  return value
    .map(normalizeJudgeVerdictRecord)
    .filter(Boolean)
    .slice(-100);
}

function normalizeJudgeContextRecord(record) {
  if (!record || typeof record !== "object") return null;

  const requestId = typeof record.requestId === "string" && record.requestId.trim()
    ? record.requestId.trim()
    : undefined;

  if (!requestId) return null;

  const timestamp = typeof record.timestamp === "string"
    ? record.timestamp
    : new Date().toISOString();

  let resolvedModelId = typeof record.resolvedModelId === "string" && record.resolvedModelId.trim()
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

  const difficulty = ["easy", "standard", "complex"].includes(record.difficulty)
    ? record.difficulty
    : undefined;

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
    difficulty,
  };
}

function getJudgeContextByRequestId(contextRecords, requestId) {
  if (!Array.isArray(contextRecords) || !requestId) return null;

  const record = contextRecords.find(r => r.requestId === requestId);
  return record ? normalizeJudgeContextRecord(record) : null;
}

function summarizeJudgeVerdicts(verdicts) {
  const records = normalizeJudgeVerdictHistory(verdicts);
  const counts = {};
  for (const verdict of JUDGE_VERDICTS) {
    counts[verdict] = records.filter(r => r.verdict === verdict).length;
  }
  return {
    total: records.length,
    ...counts,
    records: records,
  };
}

function summarizeTopJudgeModels(verdicts, limit = 5) {
  const records = normalizeJudgeVerdictHistory(verdicts);
  const models = new Map();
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
          ? record.resolvedModelVendor
          : undefined,
        label: id,
        sampleCount: 0,
        byVerdict: Object.fromEntries(JUDGE_VERDICTS.map((verdict) => [verdict, 0])),
      });
    }
    const model = models.get(key);
    model.sampleCount += 1;
    model.byVerdict[record.verdict] += 1;
  }
  const topLimit = Number.isInteger(limit) && limit > 0 ? limit : 5;
  return [...models.values()]
    .sort((left, right) =>
      right.sampleCount - left.sampleCount
      || left.label.localeCompare(right.label),
    )
    .slice(0, topLimit);
}

function summarizeJudgeMetrics(verdicts) {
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
  const latencies = records.filter(r => r.latencyMs !== undefined).map(r => r.latencyMs);
  const avgLatencyMs = latencies.length > 0
    ? latencies.reduce((a, b) => a + b, 0) / latencies.length
    : undefined;

  const completenessValues = records.filter(r => r.evidenceCompleteness !== undefined).map(r => r.evidenceCompleteness);
  const avgEvidenceCompleteness = completenessValues.length > 0
    ? completenessValues.reduce((a, b) => a + b, 0) / completenessValues.length
    : undefined;

  const consistencyValues = records.filter(r => r.consistencyScore !== undefined).map(r => r.consistencyScore);
  const avgConsistencyScore = consistencyValues.length > 0
    ? consistencyValues.reduce((a, b) => a + b, 0) / consistencyValues.length
    : undefined;

  // Count defect categories - count total occurrences across all records
  const defectCategoryCounts = {};
  for (const category of DEFECT_CATEGORIES) {
    defectCategoryCounts[category] = records.reduce((count, r) =>
      count + (r.defectCategories ? r.defectCategories.filter(c => c === category).length : 0), 0);
  }

  // Calculate total defect instances (not just unique categories per record)
  const totalDefectInstances = records.reduce((sum, r) =>
    sum + (r.defectCategories ? r.defectCategories.length : 0), 0);

  // Count scope violations - count total occurrences across all records
  const scopeViolationCounts = {};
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

function summarizeModelJudgeEvidence(verdicts, { vendor, id, domain, difficulty } = {}) {
  const records = normalizeJudgeVerdictHistory(verdicts).filter((record) =>
    record.resolvedModelVerified === true
    && (!vendor || record.resolvedModelVendor === vendor)
    && (!id || record.resolvedModelId === id)
    && (!domain || record.domain === domain)
    && (!difficulty || record.difficulty === difficulty),
  );
  if (!records.length) {
    return { sampleCount: 0, approvalRate: null, evidenceAverage: null, consistencyAverage: null, scopeViolationCount: 0 };
  }
  const evidenceValues = records
    .filter((record) => Number.isFinite(record.evidenceCompleteness))
    .map((record) => record.evidenceCompleteness);
  const consistencyValues = records
    .filter((record) => Number.isFinite(record.consistencyScore))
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

function verifiedRoutingHistory(value) {
  return normalizeRoutingHistory(value).filter((record) => record.resolvedModelVerified);
}

function routingInsightsEvidence(history, domain) {
  return verifiedRoutingHistory(history).filter((record) =>
    (record.requestedModelVerifiedId || record.requestedModelId)
    && record.domain === domain
    && record.difficulty,
  );
}

function summarizeRoutingHistory(history) {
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
const ORCHESTRATOR_DOMAIN = "Orchestrator";
const MISCELLANEOUS_DOMAIN = "Miscellaneous";

const SPECIAL_DOMAINS = {
  Aro: "Orchestrator",
  PreflightJudge: "Orchestrator",
  QualityJudge: "Orchestrator",
  AgentOptimizer: "Orchestrator",
  ContextSummarizer: "Orchestrator",
  BrainstormingPartner: "General",
  DiagramSpecialist: "Architecture",
};

function isAlwaysEnabled(agentId) {
  return ALWAYS_ENABLED_AGENT_IDS.includes(agentId);
}

function getAgentDomain(agentId, source = "", name = "") {
  if (SPECIAL_DOMAINS[agentId]) return SPECIAL_DOMAINS[agentId];
  if (isAlwaysEnabled(agentId)) return ORCHESTRATOR_DOMAIN;
  return MISCELLANEOUS_DOMAIN;
}

function groupAgentsByDomain(agents) {
  const orchestrator = agents.filter((agent) => isAlwaysEnabled(agent.id));
  const domainNames = [...new Set(
    agents
      .filter((agent) => !isAlwaysEnabled(agent.id))
      .map((agent) => agent.domain || MISCELLANEOUS_DOMAIN),
  )].sort((left, right) => left.localeCompare(right));
  const domains = domainNames.map((domainName) => {
    const members = agents
      .filter((agent) => agent.domain === domainName && !isAlwaysEnabled(agent.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { name: domainName, members };
  });
  return { orchestrator, domains };
}

function groupAgentsByProvider(agents) {
  const pluginGroups = new Map();
  const extensionGroups = new Map();
  const workspaceAgents = [];
  const userAgents = [];

  for (const agent of agents) {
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
      pluginGroups.get(pluginName).push(agent);
    } else {
      // Extension agents
      const extensionName = typeof agent.provider === "string" && agent.provider.trim()
        ? agent.provider.trim()
        : "Other";

      if (!extensionGroups.has(extensionName)) {
        extensionGroups.set(extensionName, []);
      }
      extensionGroups.get(extensionName).push(agent);
    }
  }

  const result = [];

  for (const [pluginName, members] of [...pluginGroups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    result.push({
      name: pluginName,
      sourceType: "Plugin",
      members: members.sort((left, right) => left.name.localeCompare(right.name)),
    });
  }

  for (const [extensionName, members] of [...extensionGroups.entries()].sort(([a], [b]) => a.localeCompare(b))) {
    result.push({
      name: extensionName,
      sourceType: "Extension",
      members: members.sort((left, right) => left.name.localeCompare(right.name)),
    });
  }

  if (workspaceAgents.length > 0) {
    result.push({
      name: "Workspace",
      sourceType: "Workspace",
      members: workspaceAgents.sort((left, right) => left.name.localeCompare(right.name)),
    });
  }

  if (userAgents.length > 0) {
    result.push({
      name: "User",
      sourceType: "User",
      members: userAgents.sort((left, right) => left.name.localeCompare(right.name)),
    });
  }

  return result;
}

// Helper function to calculate percentile
function calculatePercentile(sortedValues, percentile) {
  if (sortedValues.length === 0) return null;
  const pos = (sortedValues.length - 1) * percentile / 100;
  const base = Math.floor(pos);
  const rest = pos - base;
  if (sortedValues[base + 1] !== undefined) {
    return sortedValues[base] + rest * (sortedValues[base + 1] - sortedValues[base]);
  } else {
    return sortedValues[base];
  }
}

// Helper function to calculate revision metrics
function calculateRevisionMetrics(records) {
  const revisionCounts = records.filter(r => r.revisionCount !== undefined).map(r => r.revisionCount);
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
function calculateLatencyPercentiles(records) {
  const latencies = records.filter(r => r.latencyMs !== undefined).map(r => r.latencyMs).sort((a, b) => a - b);
  if (latencies.length === 0) {
    return {
      p50: undefined, p90: undefined, p99: undefined,
      min: undefined, max: undefined, average: undefined, count: 0
    };
  }
  return {
    p50: calculatePercentile(latencies, 50),
    p90: calculatePercentile(latencies, 90),
    p99: calculatePercentile(latencies, 99),
    min: latencies[0],
    max: latencies[latencies.length - 1],
    average: latencies.reduce((a, b) => a + b, 0) / latencies.length,
    count: latencies.length,
  };
}

// Helper function to calculate consistency metrics
function calculateConsistencyMetrics(records) {
  const values = records.filter(r => r.consistencyScore !== undefined).map(r => r.consistencyScore);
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
function calculateEvidenceCompletenessMetrics(records) {
  const values = records.filter(r => r.evidenceCompleteness !== undefined).map(r => r.evidenceCompleteness);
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
function calculateDefectCategoryMetrics(records) {
  const categoryCounts = {};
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
function calculateScopeViolationMetrics(records) {
  const violationCounts = {};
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

  const adherenceScores = records.filter(r => r.scopeAdherenceScore !== undefined).map(r => r.scopeAdherenceScore);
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

function getExtensionProviderName(extension, extensionId) {
  const packageJSON = extension?.packageJSON;
  const displayName = typeof packageJSON?.displayName === "string"
    ? packageJSON.displayName.trim()
    : "";
  if (displayName) return displayName;

  const name = typeof packageJSON?.name === "string"
    ? packageJSON.name.trim()
    : "";
  if (name) return name;

  return extensionId;
}

function discoverInstalledCopilotPlugins(
  copilotHome = path.join(os.homedir(), ".copilot"),
) {
  const installedPluginsDirectory = path.join(copilotHome, "installed-plugins");
  fs.readdirSync(installedPluginsDirectory, { withFileTypes: true });
  return discoverCopilotPluginPackages(installedPluginsDirectory, 2);
}

function discoverCopilotPluginPackages(directory, marketplaceDepth = 2) {
  const plugins = [];
  let unexpectedLayout = false;
  const visit = (currentDirectory, depth) => {
    let entries;
    try {
      entries = fs.readdirSync(currentDirectory, { withFileTypes: true });
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return;
      throw error;
    }
    for (const entry of entries) {
      if (entry.isDirectory()) {
        visit(path.join(currentDirectory, entry.name), depth + 1);
        continue;
      }
      if (entry.name !== "plugin.json" || depth > marketplaceDepth + 1) {
        unexpectedLayout = true;
        continue;
      }
      let manifest;
      let manifestReadable = false;
      try {
        manifest = JSON.parse(
          fs.readFileSync(path.join(currentDirectory, entry.name), "utf8"),
        );
        manifestReadable = typeof manifest?.name === "string"
          && manifest.name.trim().length > 0
          && !Array.isArray(manifest);
      } catch (error) {
        if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) {
          throw error;
        }
      }
      if (!manifestReadable) unexpectedLayout = true;
      const relative = path.relative(directory, currentDirectory);
      const segments = relative ? relative.split(path.sep) : [];
      plugins.push({
        directory: currentDirectory,
        marketplace: segments.length > 1 ? segments[0] : "_direct",
        name: manifestReadable
          ? manifest.name.trim()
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

function discoverSyncedCopilotPluginPackages(directory) {
  const plugins = [];
  const readDirectories = (candidate) => {
    try {
      return fs.readdirSync(candidate, { withFileTypes: true })
        .filter((entry) => entry.isDirectory());
    } catch (error) {
      if (error?.code === "ENOENT" || error?.code === "ENOTDIR") return [];
      throw error;
    }
  };
  for (const sync of readDirectories(directory)) {
    for (const nonce of readDirectories(path.join(directory, sync.name))) {
      const pluginDirectory = path.join(directory, sync.name, nonce.name);
      const manifestPath = path.join(pluginDirectory, ".plugin", "plugin.json");
      let manifest;
      try {
        manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
      } catch (error) {
        if (error?.code === "ENOENT" || error instanceof SyntaxError) continue;
        throw error;
      }
      plugins.push({
        directory: pluginDirectory,
        marketplace: sync.name,
        name: typeof manifest?.name === "string" && manifest.name.trim()
          ? manifest.name.trim()
          : nonce.name,
        manifest,
        manifestReadable: true,
        synced: true,
      });
    }
  }
  return plugins;
}

function getCopilotPluginInstallationStates(
  pluginNames = ["aro-agents", "aro-skills"],
  copilotHome = path.join(os.homedir(), ".copilot"),
) {
  let discovery;
  try {
    discovery = discoverInstalledCopilotPlugins(copilotHome);
  } catch {
    return Object.fromEntries(pluginNames.map((name) => [name, "Unknown"]));
  }

  return Object.fromEntries(pluginNames.map((name) => {
    const installed = discovery.plugins.some((plugin) => (
      plugin.manifestReadable && plugin.name === name
    ));
    return [
      name,
      installed ? "Installed"
        : discovery.unexpectedLayout ? "Unknown" : "Missing",
    ];
  }));
}

function getCopilotPluginStateReason(state) {
  if (state === "Missing") return "Plugin not installed";
  if (state === "Unknown") return "Plugin state could not be verified";
  return null;
}

function recordDiscoveredAgent(collection, agent) {
  const sameIdentity = (existing) => (
    existing.runtimeId === agent.runtimeId
    && existing.filePath === agent.filePath
  );
  if (Array.isArray(collection)) {
    if (!collection.some(sameIdentity)) collection.push(agent);
    return;
  }
  if (typeof collection?.set !== "function") return;
  if ([...collection.values()].some(sameIdentity)) return;
  const key = collection.has(agent.id) ? (agent.runtimeId || agent.filePath) : agent.id;
  collection.set(key, agent);
}

function discoverCopilotPluginAgents(
  agentsById,
  disabledAgentIds,
  pluginRoots,
) {
  const disabled = new Set(disabledAgentIds);
  const roots = typeof pluginRoots === "string"
    ? [{
      directory: path.join(pluginRoots, "installed-plugins"),
      marketplaceDepth: 2,
    }]
    : pluginRoots ?? [];
  for (const pluginRoot of roots) {
    const standardDiscovery = discoverCopilotPluginPackages(
      pluginRoot.directory,
      pluginRoot.marketplaceDepth ?? 2,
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
      try {
        for (const entry of fs.readdirSync(agentsDirectory, {
          withFileTypes: true,
        })) {
          if (!entry.isFile() || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
          const filePath = path.join(agentsDirectory, entry.name);
          const source = fs.readFileSync(filePath, "utf8");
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
            enabled: isAlwaysEnabled(id) || !disabled.has(id),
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
      } catch (error) {
        if (error?.code !== "ENOENT") throw error;
        }
    }
  }
}

function getHostAgentDiscoveryRoots(vscode, copilotHome, options = {}) {
  const pluginRoots = [{
    directory: path.join(copilotHome, "installed-plugins"),
    marketplaceDepth: 2,
    source: "Copilot installed plugins",
  }];
  const syncedAgentDirectories = [];
  const extensionStoragePath = typeof options.extensionGlobalStoragePath === "string"
    ? options.extensionGlobalStoragePath
    : typeof options.globalStorageUri?.fsPath === "string"
      ? options.globalStorageUri.fsPath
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
  for (const root of options.agentPluginRoots ?? []) {
    if (typeof root === "string") {
        pluginRoots.push({ directory: root, marketplaceDepth: 2, source: root });
    } else if (typeof root?.directory === "string") {
        pluginRoots.push({ ...root });
    }
  }
  for (const root of options.syncedAgentRoots ?? []) {
    if (typeof root === "string") {
        syncedAgentDirectories.push({ directory: root, source: "VS Code Synced Data" });
    } else if (typeof root?.directory === "string") {
        syncedAgentDirectories.push({ ...root });
    }
  }
  return {
    pluginRoots: pluginRoots.filter(
        (root, index, roots) => roots.findIndex(
          (candidate) => path.resolve(candidate.directory) === path.resolve(root.directory),
        ) === index,
    ),
    syncedAgentDirectories: syncedAgentDirectories.filter(
        (root, index, roots) => roots.findIndex(
          (candidate) => path.resolve(candidate.directory) === path.resolve(root.directory),
        ) === index,
    ),
  };
}

function getAgents(
  vscode,
  disabledAgentIds = [],
  copilotHome = path.join(os.homedir(), ".copilot"),
  options = {},
) {
  if (copilotHome && typeof copilotHome === "object") {
    options = copilotHome;
    copilotHome = path.join(os.homedir(), ".copilot");
  }
  const knownSources = [
    {
      extensionId: MANAGEMENT_EXTENSION_ID,
      providerName: "Aro Management for Copilot",
      extension: vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID),
    },
  ].filter((source) => source.extension);
  const installedSources = (vscode.extensions.all ?? [])
    .map((extension) => ({
      extensionId: extension.id,
      extension,
    }))
    .filter(({ extension }) => (
      Array.isArray(extension?.packageJSON?.contributes?.chatAgents)
      && extension.packageJSON.contributes.chatAgents.length > 0
    ));
  const sourcesById = new Map();
  for (const source of [...knownSources, ...installedSources]) {
    if (!source.extensionId || sourcesById.has(source.extensionId)) continue;
    sourcesById.set(source.extensionId, source);
  }
  const sources = [...sourcesById.values()];
  const disabled = new Set(disabledAgentIds);
  const discoveredAgents = [];

  for (const { extension, extensionId, providerName } of sources) {
    const provider = providerName || getExtensionProviderName(extension, extensionId);
    const contributions = extension.packageJSON?.contributes?.chatAgents ?? [];
    for (const { path: agentPath } of contributions) {
      const id = getAgentId(agentPath);
      if (!id) continue;
      const filePath = path.join(extension.extensionPath, agentPath);
      const source = fs.readFileSync(filePath, "utf8");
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
        enabled: isAlwaysEnabled(id) || !disabled.has(id),
        filePath,
        source,
        provider,
        manageable: true,
        provenance: `${provider} extension`,
        runtimeStatus: "Configured",
        sourceType: "Extension",
        extensionId,
      }, {
        runtimeId,
        providerQualifiedId: runtimeId,
        filePath,
        aliases: [slashAlias, `${manifestName}/${id}`],
      }));
    }
  }

  const userAgentsDirectory = path.join(copilotHome, "agents");
  const externalDirectories = [];
  for (const folder of vscode.workspace?.workspaceFolders ?? []) {
    externalDirectories.push(path.join(folder.uri.fsPath, ".github", "agents"));
  }
  externalDirectories.push(userAgentsDirectory);

  const hostRoots = getHostAgentDiscoveryRoots(vscode, copilotHome, options);
  discoverCopilotPluginAgents(
    discoveredAgents,
    disabledAgentIds,
    hostRoots.pluginRoots,
  );

  const standaloneAgentDirectories = [
    ...externalDirectories.map((directory, index) => ({
      directory,
      provider: index < externalDirectories.length - 1 ? "Workspace" : "User",
      sourceType: index < externalDirectories.length - 1
        ? "Workspace agent"
        : "User agent",
    })),
    ...hostRoots.syncedAgentDirectories.map((root) => ({
      ...root,
      provider: "VS Code Synced Data",
      sourceType: "VS Code Synced Data",
    })),
  ];
  for (const root of standaloneAgentDirectories) {
    const { directory } = root;
    try {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
        const filePath = path.join(directory, entry.name);
        const source = fs.readFileSync(filePath, "utf8");
        const id = getAgentId(entry.name);
        if (!id) continue;
        const name = getAgentDisplayName(parseAgentName(source, id), id);
        const provider = root.provider;
        const runtimeId = null;
        const slashAlias = `${provider}/${id}`;
        recordDiscoveredAgent(discoveredAgents, createDiscoveredAgentIdentity({
          id,
          name,
          domain: getAgentDomain(id, source, name),
          enabled: isAlwaysEnabled(id) || !disabled.has(id),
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
          ],
        }));
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  const agentsByCanonicalId = new Map();
  for (const agent of discoveredAgents) {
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
      agent.runtimeIdentityAvailable = false;
      agent.runtimeExposed = false;
      agent.runtimeExposureEvidence = null;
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

  return discoveredAgents.sort((left, right) => {
    if (left.domain !== right.domain) return left.domain.localeCompare(right.domain);
    return left.name.localeCompare(right.name);
  });
}

module.exports = {
  MANAGEMENT_EXTENSION_ID,
  MARKETPLACE_REGISTERED_KEY,
  RENAMED_AGENT_IDS,
  DISABLED_AGENTS_KEY,
  DISABLED_AGENT_GROUPS_KEY,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  MODEL_POLICY_MODES,
  MODEL_PREFERENCES_KEY,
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
  MODEL_CAPABILITY_RANKINGS_KEY,
  MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
  MODEL_AVAILABILITY_KEY,
  AVAILABILITY_FAILURE_WINDOW_MS,
  AVAILABILITY_QUARANTINE_MS,
  AVAILABILITY_FAILURE_THRESHOLD,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  JUDGE_VERDICTS_KEY,
  JUDGE_VERDICTS_GLOBAL_KEY,
  JUDGE_CONTEXT_KEY,
  DEFECT_CATEGORIES,
  SCOPE_VIOLATION_TYPES,
  DEFECT_SEVERITIES,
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
  getExactAgentIdentityMatches,
  resolveExactAgentIdentity,
  evaluateAgentRouteTools,
  normalizeDispatchPrepareInput,
  stableJsonFingerprint,
  createDispatchRequestId,
  normalizeDispatchCoordinatorStore,
  migrateAgentIds,
  migrateAgentCatalog,
  migrateAgentCatalogRecords,
  normalizeAgentClassificationRecord,
  isVerifiedAgentClassification,
  resolveAgentClassification,
  getAgents,
  getDisabledContextKey,
  getAgentDisplayName,
  getAgentDomain,
  groupAgentsByDomain,
  groupAgentsByProvider,
  getExtensionProviderName,
  getHostAgentDiscoveryRoots,
  discoverInstalledCopilotPlugins,
  getCopilotPluginInstallationStates,
  getCopilotPluginStateReason,
  isAlwaysEnabled,
  normalizeModelCandidate,
  normalizeModelCandidateList,
  normalizeModelAvailabilityState,
  applyAvailabilityObservation,
  isModelQuarantined,
  claimExpiredQuarantineProbe,
  hasExpiredQuarantineProbeClaim,
  normalizeDisabledModels,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  resolveEffectiveEligibleModels,
  normalizeDifficultyMap,
  normalizeDomainAssignments,
  normalizeModelCapabilities,
  normalizeModelCapabilityRankings,
  normalizeModelCapabilityResearchProgress,
  defaultModelCapabilities,
  DEFAULT_MODEL_RECOMMENDATIONS,
  validateModelCapability,
  isCapabilityReferencedByMatrix,
  normalizeWorkspaceModelPolicy,
  setModelAssignment,
  updateModelCandidatePool,
  normalizeModelPolicy,
  isModelPolicyEnabled,
  resolveModelCandidatePool,
  resolveModelPolicy,
  normalizeModelPolicyMode,
  normalizeModelPolicyModes,
  resolveModelPolicyMode,
  resolveAutoModelAssignment,
  resolveEffectiveModelAssignment,
  modelRoutingPresentationState,
  resolveConfiguredMatrixAssignment,
  resolveDispatchModelAttribution,
  adaptiveModelRecommendation,
  getModelInputCost,
  resolveModelCostProfile,
  MODEL_POLICY_DOMAINS,
  resolveModelPolicyDomain,
  cleanModelPolicyDomainState,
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
  normalizeModelPreferences,
  updateModelPreference,
  isModelDownranked,
  rankCandidatesByPreference,
  verifiedRoutingHistory,
  routingInsightsEvidence,
  summarizeRoutingHistory,
  parseAgentName,
  discoverCopilotPluginAgents,
};
