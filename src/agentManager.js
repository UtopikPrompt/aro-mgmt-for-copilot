const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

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
  Generalist: "GeneralCodingSpecialist",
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
const DIFFICULTIES = ["easy", "standard", "complex"];
const MODEL_PREFERENCES_KEY = "aro-mgmt.modelPreferences.v1";
const MODEL_CAPABILITIES_KEY = "aro-mgmt.modelCapabilities.v1";
const MODEL_CAPABILITY_RANKINGS_KEY = "aro-mgmt.modelCapabilityRankings.v1";
const MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY = "aro-mgmt.modelCapabilityResearchProgress.v1";
const AGENT_CATALOG_KEY = "aro-mgmt.agentCatalog.v1";
const AGENT_CATALOG_CLASSIFIER_MODEL_KEY = "aro-mgmt.agentCatalogClassifierModel";
const AGENT_CATALOG_CLASSIFIER_PROMPT_KEY = "aro-mgmt.agentCatalogClassifierPrompt";
const AGENT_CATALOG_SHOW_ARO_KEY = "aro-mgmt.agentCatalog.showAro";
const ROUTING_HISTORY_KEY = "aro-mgmt.routingHistory.v1";
const USER_FEEDBACK_KEY = "aro-mgmt.userFeedback.v1";
const MODEL_AVAILABILITY_KEY = "aro-mgmt.modelAvailability.v1";
const AVAILABILITY_FAILURE_WINDOW_MS = 24 * 60 * 60 * 1000;
const AVAILABILITY_QUARANTINE_MS = 60 * 60 * 1000;
const AVAILABILITY_FAILURE_THRESHOLD = 3;
const AVAILABILITY_FAILURE_TYPES = ["model_unavailable", "provider_unavailable"];
const inProcessAvailabilityProbeClaims = new Set();
const USER_FEEDBACK_CATEGORIES = [
  "model_answer",
  "agent_prompt",
  "tool",
  "process",
  "not_sure",
];
const FEEDBACK_ATTRIBUTION_STATES = ["confirmed", "corrected", "unknown"];

function getAgentId(agentPath) {
  return path.basename(agentPath.replace(/\\/g, "/"))
    .replace(/\.agent\.md$/i, "")
    .replace(/\.md$/i, "");
}

function migrateAgentIds(agentIds) {
  if (!Array.isArray(agentIds)) return [];
  return [...new Set(agentIds.map((id) => RENAMED_AGENT_IDS[id] ?? id))];
}

function migrateAgentCatalog(catalog) {
  if (!catalog || typeof catalog !== "object" || Array.isArray(catalog)) return catalog;
  let migrated = catalog;
  for (const [oldId, newId] of Object.entries(RENAMED_AGENT_IDS)) {
    if (!Object.hasOwn(migrated, oldId)) continue;
    if (migrated === catalog) migrated = { ...catalog };
    if (!Object.hasOwn(migrated, newId)) migrated[newId] = migrated[oldId];
    delete migrated[oldId];
  }
  return migrated;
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
  if (workspaceDomainMap?.[difficulty]) {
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
  if (domainMap?.[difficulty]) {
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
  const mode = normalizeModelPolicyMode(workspaceScope?.mode ?? normalized.mode);
  const domain = typeof target?.domain === "string" ? target.domain : "";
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

const MODEL_POLICY_DOMAINS = [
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
];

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

  const candidateStats = eligibleModels.map((model) => {
    const exactRecords = exact.filter((record) =>
      record.requestedModelId === model.id
      || record.requestedModelVerifiedId === model.id,
    );
    const pooledRecords = pooled.filter((record) =>
      record.requestedModelId === model.id
      || record.requestedModelVerifiedId === model.id,
    );
    const successes = exactRecords.filter((record) => record.outcome === "approved").length
      + pooledRecords.filter((record) => record.outcome === "approved").length * 0.25;
    const failures = exactRecords.filter((record) => record.outcome === "rejected").length
      + pooledRecords.filter((record) => record.outcome === "rejected").length * 0.25;
    const effectiveSamples = exactRecords.length + pooledRecords.length * 0.25;
    const score = (successes + 1) / (effectiveSamples + 2);
    return {
      ...model,
      inputCost: getModelInputCost(model),
      exactSamples: exactRecords.length,
      pooledSamples: pooledRecords.length,
      effectiveSamples,
      successes,
      failures,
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
      || (difficulty !== "complex" && candidate.exactSamples >= 1),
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
    candidates,
  };
}

function resolveAutoModelAssignment({
  history = [],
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
      } : {}),
    };
  }
  return { source: "none", difficulty, configured: false };
}

function resolveEffectiveModelAssignment({
  policy,
  target,
  history = [],
  capabilities = [],
  capabilityRankings = [],
  preferences = [],
  eligibleModels: detectedModels = [],
  availabilityState = {},
  now = Date.now(),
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
      return {
        ...assignment,
        ...capabilityDeclaredCandidates[0],
        source: assignment.source,
        configured: true,
        eligible: true,
        candidates: capabilityDeclaredCandidates,
        rankBasis: "manual",
      };
    }
    const adaptive = resolveAutoModelAssignment({
      history,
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
    requestedModelId: typeof record.requestedModelId === "string" ? record.requestedModelId : "",
    requestedModelVerifiedId: typeof record.requestedModelVerifiedId === "string"
      ? record.requestedModelVerifiedId
      : typeof record.resolvedModelId === "string"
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
  AroJudge: "Orchestrator",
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

function discoverCopilotPluginAgents(agentsById, disabledAgentIds, copilotHome) {
  const disabled = new Set(disabledAgentIds);
  const installedPluginsDirectory = path.join(copilotHome, "installed-plugins");
  try {
    for (const marketplaceEntry of fs.readdirSync(installedPluginsDirectory, {
      withFileTypes: true,
    })) {
      if (!marketplaceEntry.isDirectory()) continue;
      const marketplaceDirectory = path.join(
        installedPluginsDirectory,
        marketplaceEntry.name,
      );
      for (const pluginEntry of fs.readdirSync(marketplaceDirectory, {
        withFileTypes: true,
      })) {
        if (!pluginEntry.isDirectory()) continue;
        const pluginDirectory = path.join(marketplaceDirectory, pluginEntry.name);
        const agentsDirectory = path.join(
          pluginDirectory,
          "com.github.copilot",
          "agents",
        );
        let provider = pluginEntry.name;
        let sourceType = "Copilot plugin";
        try {
          const manifest = JSON.parse(
            fs.readFileSync(path.join(pluginDirectory, "plugin.json"), "utf8"),
          );
          if (typeof manifest?.name === "string" && manifest.name.trim()) {
            provider = manifest.name.trim();
          }
        } catch (error) {
          if (error?.code !== "ENOENT" && !(error instanceof SyntaxError)) {
            throw error;
          }
        }
        try {
          for (const entry of fs.readdirSync(agentsDirectory, {
            withFileTypes: true,
          })) {
            if (!entry.isFile() || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
            const filePath = path.join(agentsDirectory, entry.name);
            const source = fs.readFileSync(filePath, "utf8");
            const id = getAgentId(entry.name);
            if (!id || agentsById.has(id)) continue;
            const name = getAgentDisplayName(parseAgentName(source, id), id);

            // Set provider string based on marketplace
            let providerString = marketplaceEntry.name;
            if (marketplaceEntry.name === "_direct") {
              providerString = "_direct";
            }
            // Store plugin name as description for display purposes
            const pluginDescription = provider;

            agentsById.set(id, {
              id,
              name,
              domain: getAgentDomain(id, source, name),
              enabled: isAlwaysEnabled(id) || !disabled.has(id),
              filePath,
              source,
              provider,
              manageable: false,
              provenance: `${sourceType} (${marketplaceEntry.name})`,
              marketplace: marketplaceEntry.name,
              plugin: provider,
              sourceType,
              runtimeStatus: "Installed",
              providerDisplay: providerString,
              description: pluginDescription,
            });
          }
        } catch (error) {
          if (error?.code !== "ENOENT") throw error;
        }
      }
    }
  } catch (error) {
    if (error?.code !== "ENOENT") throw error;
  }
}

function getAgents(
  vscode,
  disabledAgentIds = [],
  copilotHome = path.join(os.homedir(), ".copilot"),
) {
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
  const agentsById = new Map();

  for (const { extension, extensionId, providerName } of sources) {
    const provider = providerName || getExtensionProviderName(extension, extensionId);
    const contributions = extension.packageJSON?.contributes?.chatAgents ?? [];
    for (const { path: agentPath } of contributions) {
      const id = getAgentId(agentPath);
      if (agentsById.has(id)) continue;
      const filePath = path.join(extension.extensionPath, agentPath);
      const source = fs.readFileSync(filePath, "utf8");
      const name = getAgentDisplayName(parseAgentName(source, id), id);
      agentsById.set(id, {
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
      });
    }
  }

  const userAgentsDirectory = path.join(copilotHome, "agents");
  const externalDirectories = [];
  for (const folder of vscode.workspace?.workspaceFolders ?? []) {
    externalDirectories.push(path.join(folder.uri.fsPath, ".github", "agents"));
  }
  externalDirectories.push(userAgentsDirectory);

  discoverCopilotPluginAgents(agentsById, disabledAgentIds, copilotHome);

  for (const directory of externalDirectories) {
    try {
      for (const entry of fs.readdirSync(directory, { withFileTypes: true })) {
        if (!entry.isFile() || !/\.(?:agent\.)?md$/i.test(entry.name)) continue;
        const filePath = path.join(directory, entry.name);
        const source = fs.readFileSync(filePath, "utf8");
        const id = getAgentId(entry.name);
        if (!id) continue;
        if (agentsById.has(id)) continue;
        const workspaceAgent = externalDirectories.indexOf(directory)
          < externalDirectories.length - 1;
        const name = getAgentDisplayName(parseAgentName(source, id), id);
        agentsById.set(id, {
          id,
          name,
          domain: getAgentDomain(id, source, name),
          enabled: isAlwaysEnabled(id) || !disabled.has(id),
          filePath,
          source,
          manageable: false,
          provenance: workspaceAgent ? "Workspace agent" : "User agent",
          runtimeStatus: "Discovered on disk",
        });
      }
    } catch (error) {
      if (error?.code !== "ENOENT") throw error;
    }
  }

  return [...agentsById.values()].sort((left, right) => {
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
  MODEL_CAPABILITIES_KEY,
  MODEL_CAPABILITY_RANKINGS_KEY,
  MODEL_CAPABILITY_RESEARCH_PROGRESS_KEY,
  MODEL_AVAILABILITY_KEY,
  AVAILABILITY_FAILURE_WINDOW_MS,
  AVAILABILITY_QUARANTINE_MS,
  AVAILABILITY_FAILURE_THRESHOLD,
  ROUTING_HISTORY_KEY,
  USER_FEEDBACK_KEY,
  USER_FEEDBACK_CATEGORIES,
  FEEDBACK_ATTRIBUTION_STATES,
  DIFFICULTIES,
  getAgentId,
  migrateAgentIds,
  migrateAgentCatalog,
  getAgents,
  getDisabledContextKey,
  getAgentDisplayName,
  getAgentDomain,
  groupAgentsByDomain,
  groupAgentsByProvider,
  getExtensionProviderName,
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
