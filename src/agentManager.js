const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const AGENT_EXTENSION_ID = "UtopikPrompt.aro-agents-for-copilot";
const MANAGEMENT_EXTENSION_ID = "UtopikPrompt.aro-mgmt-for-copilot";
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
const DISABLED_CONTEXT_PREFIX = "aroMgmt.agentDisabled.";
const MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v1";
const MODEL_POLICY_MODE_KEY = "aro-mgmt.modelPolicyMode.v1";
const MODEL_POLICY_MODES = ["auto", "manual"];
const DIFFICULTIES = ["easy", "standard", "complex"];
const MODEL_CAPABILITIES_KEY = "aro-mgmt.modelCapabilities.v1";
const AGENT_CATALOG_KEY = "aro-mgmt.agentCatalog.v1";
const AGENT_CATALOG_CLASSIFIER_MODEL_KEY = "aro-mgmt.agentCatalogClassifierModel";
const AGENT_CATALOG_CLASSIFIER_PROMPT_KEY = "aro-mgmt.agentCatalogClassifierPrompt";
const AGENT_CATALOG_SHOW_ARO_KEY = "aro-mgmt.agentCatalog.showAro";
const ROUTING_HISTORY_KEY = "aro-mgmt.routingHistory.v1";
const USER_FEEDBACK_KEY = "aro-mgmt.userFeedback.v1";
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
    const candidate = normalizeModelCandidate(map[difficulty]);
    if (candidate) normalized[difficulty] = candidate;
  }
  return normalized;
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
  const candidate = normalizeModelCandidate(model);
  if (candidate) {
    updated[difficulty] = candidate;
  } else {
    delete updated[difficulty];
  }
  return updated;
}

function normalizeModelPolicy(value) {
  const policy = value && typeof value === "object" ? value : {};
  return {
    domains: normalizeDomainAssignments(policy.domains),
    mode: normalizeModelPolicyMode(policy.mode),
    disabledModels: normalizeDisabledModels(policy.disabledModels),
    workspacePolicy: policy.workspacePolicy
      ? normalizeWorkspaceModelPolicy(policy.workspacePolicy)
      : null,
  };
}

function resolveModelPolicy(policy, target) {
  const normalized = normalizeModelPolicy(policy);
  const difficulty = ["easy", "standard", "complex"].includes(target?.difficulty)
    ? target.difficulty
    : "standard";
  const workspaceScope = target?.workspacePolicy ?? normalized.workspacePolicy;
  const workspaceDomainMap = target?.domain ? workspaceScope?.domains?.[target.domain] : null;
  if (workspaceDomainMap?.[difficulty]) {
    return { source: "workspace", difficulty, ...workspaceDomainMap[difficulty] };
  }
  const domainMap = target?.domain ? normalized.domains[target.domain] : null;
  if (domainMap?.[difficulty]) {
    return { source: "domain", difficulty, ...domainMap[difficulty] };
  }
  return { source: "none", difficulty, configured: false };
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
      || typeof entry.domain !== "string" || !entry.domain.trim()
      || !DIFFICULTIES.includes(entry.difficulty)) continue;
    const capability = {
      id: entry.id.trim(),
      vendor: entry.vendor.trim(),
      domain: entry.domain.trim(),
      difficulty: entry.difficulty,
    };
    const key = modelCapabilityKey(capability);
    if (seen.has(key)) continue;
    seen.add(key);
    normalized.push(capability);
  }
  return normalized;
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
  if (typeof candidate.domain !== "string" || !domains.includes(candidate.domain)) {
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
    const model = domains?.[capability?.domain]?.[capability?.difficulty];
    return Boolean(model
      && model.id === capability.id
      && model.vendor === capability.vendor);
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
  "Engineering",
  "Infra",
  "Infrastructure",
  "Cyber",
  "Security",
  "Business",
  "Strategy",
  "Finance",
  "Legal",
  "Government",
  "Healthcare",
  "Economics",
  "Agentic",
  "Search",
  "Multilingual",
  "Decision Support",
  "Frontend",
  "Backend",
  "Architecture",
  "Database",
  "Testing",
  "Release",
  "Observability",
  "Cloud",
  "Robotics",
  "Research",
  "Scientific R&D",
  "Data",
  "Analytics",
  "Academic",
  "Project Management",
  "Product Management",
  "Operations",
  "Sales",
  "Marketing",
  "Human Resources",
  "Privacy",
  "Compliance",
  "Customer Support",
  "Education",
  "Translation",
  "Content",
  "Accessibility",
  "Voice",
  "Multimedia",
  "Orchestrator",
  "Miscellaneous"
];

const DEFAULT_MODEL_RECOMMENDATIONS = {
  General: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Code: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  Engineering: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  Infra: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Infrastructure: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Cyber: { easy: "GPT-6.2 Sol", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  Security: { easy: "GPT-6.2 Sol", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  Business: { easy: "Claude Haiku 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Strategy: { easy: "Claude Haiku 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Finance: { easy: "MAI Code 2 Flash", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Legal: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Government: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "GPT-6.1 Terra" },
  Healthcare: { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Fable 5.2" },
  Economics: { easy: "Claude Sonnet 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Agentic: { easy: "Gemini 4 Hydrogen", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  Search: { easy: "Gemini 4 Hydrogen", standard: "Grok 4.7", complex: "GPT-6.2 Astra" },
  Multilingual: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  "Decision Support": { easy: "Claude Sonnet 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  Frontend: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  Backend: { easy: "MAI Code 2 Flash", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Architecture: { easy: "Claude Sonnet 5.5", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  Database: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Testing: { easy: "Claude Haiku 5.5", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Release: { easy: "GPT-6 Luna", standard: "MAI Code 2 Flash", complex: "GPT-6.2 Sol" },
  Observability: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Cloud: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  Robotics: { easy: "MAI Code 2", standard: "GPT-6.2 Sol", complex: "Claude Fable 5.2" },
  Research: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Carbon", complex: "Claude Fable 5.2" },
  "Scientific R&D": { easy: "Claude Sonnet 5.5", standard: "GPT-6.2 Astra", complex: "Claude Fable 5.2" },
  Data: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Gemini 4 Neon" },
  Analytics: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Gemini 4 Neon" },
  Academic: { easy: "Claude Sonnet 5.5", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  "Project Management": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Product Management": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Operations: { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Gemini 4 Neon" },
  Sales: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Grok 4.7" },
  Marketing: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Grok 4.7" },
  "Human Resources": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  Privacy: { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Opus 5.5" },
  Compliance: { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Opus 5.5" },
  "Customer Support": { easy: "GPT-6 Luna", standard: "Claude Haiku 5.5", complex: "Claude Sonnet 5.5" },
  Education: { easy: "MAI Code 2 Flash", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  Translation: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  Content: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  Accessibility: { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  Voice: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  Multimedia: { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  Orchestrator: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  Miscellaneous: { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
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
  if (Number.isFinite(Number(model?.inputCost))) {
    return Number(model.inputCost);
  }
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

function adaptiveModelRecommendation({
  history = [],
  eligibleModels = [],
  capabilities = [],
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

  const learned = candidateStats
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
        || left.name.localeCompare(right.name);
    })[0];

  const recommended = learned ?? candidateStats
    .slice()
    .sort((left, right) => left.name.localeCompare(right.name)
      || left.vendor.localeCompare(right.vendor)
      || left.id.localeCompare(right.id))[0] ?? null;
  return {
    recommended,
    mode: learned ? "learned" : recommended ? "capability" : "none",
    evidenceSource: learned ? learned.evidenceSource : recommended ? "declared-capability" : "none",
    exactSamples: learned?.exactSamples ?? 0,
    pooledSamples: learned?.pooledSamples ?? 0,
    score: learned?.score ?? null,
    candidates: candidateStats.sort((left, right) => {
      const scoreGap = right.score - left.score;
      if (Math.abs(scoreGap) <= 0.03
        && Number.isFinite(left.inputCost)
        && Number.isFinite(right.inputCost)
        && left.inputCost !== right.inputCost) {
        return left.inputCost - right.inputCost;
      }
      return scoreGap
        || right.exactSamples - left.exactSamples
        || left.name.localeCompare(right.name);
    }
    ),
  };
}

function resolveAutoModelAssignment({
  history = [],
  eligibleModels = [],
  capabilities = [],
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
    domain,
    difficulty,
  });
  if (adaptive.recommended) {
    return {
      source: adaptive.mode === "learned" ? "learned" : "capability",
      difficulty,
      id: adaptive.recommended.id,
      vendor: adaptive.recommended.vendor,
      name: adaptive.recommended.name ?? adaptive.recommended.id,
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
  eligibleModels: detectedModels = [],
}) {
  const normalized = normalizeModelPolicy(policy);
  const explicit = resolveModelPolicy(normalized, target);
  const workspaceScope = target?.workspacePolicy ?? normalized.workspacePolicy;
  const disabledModels = effectiveDisabledModels(normalized, workspaceScope);
  const eligibleModels = resolveEffectiveEligibleModels({
    policy: normalized,
    workspacePolicy: workspaceScope,
    detectedModels,
  });
  if (explicit.source !== "none") {
    if (!isModelEnabled(explicit, disabledModels)
      || !eligibleModels.some((model) =>
        model.id === explicit.id && model.vendor === explicit.vendor,
      )) {
      return {
        source: "none",
        difficulty: explicit.difficulty,
        configured: false,
        eligible: false,
        reason: "No eligible model is available for the current policy.",
      };
    }
    return explicit;
  }
  const mode = workspaceScope?.mode ?? normalized.mode ?? "auto";
  if (mode === "manual") {
    return {
      source: "none",
      difficulty: explicit.difficulty,
      configured: false,
      eligible: false,
      mode,
      reason: "Manual mode has no model configured.",
    };
  }
  const automatic = resolveAutoModelAssignment({
    history,
    eligibleModels,
    capabilities,
    domain: typeof target?.domain === "string" ? target.domain : "",
    difficulty: explicit.difficulty,
  });
  return automatic.source === "none"
    ? {
      ...automatic,
      eligible: false,
      reason: "No eligible model is available for the current policy.",
    }
    : automatic;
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

function modelLearningEvidence(history, domain) {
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
  const getProviderName = (agent) => {
    if (agent.provenance === "Workspace agent") return "Workspace";
    if (agent.provenance === "User agent") return "User";
    if (typeof agent.provider === "string" && agent.provider.trim()) {
      return agent.provider.trim();
    }
    return "Other";
  };
  const providerNames = [...new Set(agents.map(getProviderName))]
    .sort((left, right) => left.localeCompare(right));
  return providerNames.map((providerName) => ({
    name: providerName,
    members: agents
      .filter((agent) => getProviderName(agent) === providerName)
      .sort((left, right) => left.name.localeCompare(right.name)),
  }));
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

function getAgents(vscode, disabledAgentIds = []) {
  const knownSources = [
    {
      extensionId: MANAGEMENT_EXTENSION_ID,
      providerName: "Aro Management for Copilot",
      extension: vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID),
    },
    {
      extensionId: AGENT_EXTENSION_ID,
      providerName: "Aro Agents for Copilot",
      extension: vscode.extensions.getExtension(AGENT_EXTENSION_ID),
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
  if (!sources.some((source) => source.extensionId === AGENT_EXTENSION_ID)) {
    throw new Error(`Required extension is not installed: ${AGENT_EXTENSION_ID}`);
  }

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

  const userAgentsDirectory = path.join(os.homedir(), ".copilot", "agents");
  const externalDirectories = [];
  for (const folder of vscode.workspace?.workspaceFolders ?? []) {
    externalDirectories.push(path.join(folder.uri.fsPath, ".github", "agents"));
  }
  externalDirectories.push(userAgentsDirectory);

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
  AGENT_EXTENSION_ID,
  MANAGEMENT_EXTENSION_ID,
  RENAMED_AGENT_IDS,
  DISABLED_AGENTS_KEY,
  MODEL_POLICY_KEY,
  MODEL_POLICY_MODE_KEY,
  MODEL_POLICY_MODES,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  AGENT_CATALOG_SHOW_ARO_KEY,
  MODEL_CAPABILITIES_KEY,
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
  normalizeDisabledModels,
  isModelEnabled,
  groupModelsByProvider,
  effectiveDisabledModels,
  resolveEffectiveEligibleModels,
  normalizeDifficultyMap,
  normalizeDomainAssignments,
  normalizeModelCapabilities,
  defaultModelCapabilities,
  DEFAULT_MODEL_RECOMMENDATIONS,
  validateModelCapability,
  isCapabilityReferencedByMatrix,
  normalizeWorkspaceModelPolicy,
  setModelAssignment,
  normalizeModelPolicy,
  resolveModelPolicy,
  normalizeModelPolicyMode,
  normalizeModelPolicyModes,
  resolveModelPolicyMode,
  resolveAutoModelAssignment,
  resolveEffectiveModelAssignment,
  adaptiveModelRecommendation,
  getModelInputCost,
  MODEL_POLICY_DOMAINS,
  normalizeRoutingRecord,
  normalizeRoutingHistory,
  normalizeUserFeedbackRecord,
  normalizeUserFeedbackHistory,
  verifiedRoutingHistory,
  modelLearningEvidence,
  summarizeRoutingHistory,
  parseAgentName,
};
