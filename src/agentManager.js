const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const AGENT_EXTENSION_ID = "UtopikPrompt.aro-agents-for-copilot";
const MANAGEMENT_EXTENSION_ID = "UtopikPrompt.aro-mgmt-for-copilot";
const RENAMED_AGENT_IDS = {
  CodeArchitectureExpert: "ArchitectureExpert",
  CodeComfyUICustomNodeSpecialist: "ComfyUICustomNodeSpecialist",
  CodeContextSchemaAuditor: "ContextSchemaAuditor",
  CodeDatabaseORMGenerator: "DatabaseORMGenerator",
  CodeDesignSystemSpecialist: "DesignSystemSpecialist",
  CodeExpressSpecialist: "ExpressSpecialist",
  CodeFastApiSpecialist: "FastApiSpecialist",
  CodeFrameworkDiagnostician: "FrameworkDiagnostician",
  CodeGeneralist: "Generalist",
  CodeGraphQLTRPCAgent: "GraphQLTRPCAgent",
  CodeMockupWireframeSpecialist: "MockupWireframeSpecialist",
  CodeNextJsSpecialist: "NextJsSpecialist",
  CodeProductModernizationExpert: "ProductModernizationExpert",
  CodeQualityGuardrailReviewer: "QualityGuardrailReviewer",
  CodeReactViteSpecialist: "ReactViteSpecialist",
  CodeRebuildEngineer: "RebuildEngineer",
  CodeSpringBootSpecialist: "SpringBootSpecialist",
  GovArchitectureRecordsExpert: "ArchitectureRecordsExpert",
  GovDocumentationSuiteGenerator: "DocumentationSuiteGenerator",
  GovGithubAgent: "GithubAgent",
  GovGitWorkflowAgent: "GitWorkflowAgent",
  GovOfficeDocumentGenerator: "OfficeDocumentGenerator",
  GovWebResearchAgent: "WebResearchAgent",
  InfraAzureDevOpsAgent: "AzureDevOpsAgent",
  InfraCIDiagnostics: "CIDiagnostics",
  InfraCloudDeploymentAgent: "CloudDeploymentAgent",
  InfraDevContainerSpecialist: "DevContainerSpecialist",
  InfraIaCGenerator: "IaCGenerator",
  InfraKubernetesEngineer: "KubernetesEngineer",
  InfraLLMInferenceSpecialist: "LLMInferenceSpecialist",
  InfraMCPServerGenerator: "MCPServerGenerator",
  InfraMonorepoManager: "MonorepoManager",
  InfraObservabilitySpecialist: "ObservabilitySpecialist",
  InfraPerformanceProfiler: "PerformanceProfiler",
  InfraReleaseManager: "ReleaseManager",
  InfraSecurityAuthAgent: "SecurityAuthAgent",
  InfraTestInfrastructureGenerator: "TestInfrastructureGenerator",
};
const DISABLED_AGENTS_KEY = "aro-mgmt.disabledAgents";
const DISABLED_CONTEXT_PREFIX = "aroMgmt.agentDisabled.";
const MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v1";
const WORKSPACE_MODEL_POLICY_KEY = "aro-mgmt.workspaceModelPolicies.v1";
const DIFFICULTIES = ["easy", "standard", "complex"];
const AGENT_CATALOG_KEY = "aro-mgmt.agentCatalog.v1";
const AGENT_CATALOG_CLASSIFIER_MODEL_KEY = "aro-mgmt.agentCatalogClassifierModel";
const AGENT_CATALOG_CLASSIFIER_PROMPT_KEY = "aro-mgmt.agentCatalogClassifierPrompt";
const BENCHMARK_CACHE_KEY = "aro-mgmt.benchmarkCache.v1";
const OPENROUTER_API_KEY_SECRET = "aro-mgmt.openRouterApiKey";
const HUGGINGFACE_API_KEY_SECRET = "aro-mgmt.huggingFaceApiKey";
const ARTIFICIAL_ANALYSIS_API_KEY_SECRET = "aro-mgmt.artificialAnalysisApiKey";
const BENCHMARK_SOURCE_CONFIG_KEY = "aro-mgmt.benchmarkSources.v1";
const ROUTING_HISTORY_KEY = "aro-mgmt.routingHistory.v1";
const PRIVATE_EVAL_KEY = "aro-mgmt.privateEval.v1";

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

function normalizeDifficultyMap(value) {
  const map = value && typeof value === "object" ? value : {};
  const normalized = {};
  for (const difficulty of DIFFICULTIES) {
    const candidate = normalizeModelCandidate(map[difficulty]);
    if (candidate) normalized[difficulty] = candidate;
  }
  return normalized;
}

function normalizeModelPolicy(value) {
  const policy = value && typeof value === "object" ? value : {};
  const normalized = {
    system: normalizeDifficultyMap(policy.system),
    domains: {},
    workspaces: {},
  };
  for (const [domain, map] of Object.entries(policy.domains && typeof policy.domains === "object" ? policy.domains : {})) {
    const normalizedMap = normalizeDifficultyMap(map);
    if (Object.keys(normalizedMap).length > 0) normalized.domains[domain] = normalizedMap;
  }
  for (const [workspaceId, map] of Object.entries(policy.workspaces && typeof policy.workspaces === "object" ? policy.workspaces : {})) {
    const normalizedMap = normalizeDifficultyMap(map);
    if (Object.keys(normalizedMap).length > 0) normalized.workspaces[workspaceId] = normalizedMap;
  }
  return normalized;
}

function resolveModelPolicy(policy, target) {
  const normalized = normalizeModelPolicy(policy);
  const difficulty = ["easy", "standard", "complex"].includes(target?.difficulty)
    ? target.difficulty
    : "standard";
  const domainMap = target?.domain ? normalized.domains[target.domain] : null;
  if (domainMap?.[difficulty]) {
    return { source: "domain", difficulty, ...domainMap[difficulty] };
  }
  const workspaceMap = target?.workspaceId
    ? normalized.workspaces[target.workspaceId]
    : null;
  if (workspaceMap?.[difficulty]) {
    return { source: "workspace", difficulty, ...workspaceMap[difficulty] };
  }
  if (normalized.system[difficulty]) {
    return { source: "system", difficulty, ...normalized.system[difficulty] };
  }
  return { source: "none", difficulty, configured: false };
}

function normalizeBenchmarkSnapshot(value) {
  const snapshot = value && typeof value === "object" ? value : {};
  const rawItems = Array.isArray(snapshot.items)
    ? snapshot.items
    : Array.isArray(snapshot.data)
      ? snapshot.data
      : [];
  const items = rawItems.map((item) => {
    const modelId = item.model_id
      ?? item.modelId
      ?? item.slug
      ?? item.id
      ?? item.model
      ?? "";
    const name = item.name
      ?? item.model_name
      ?? item.model
      ?? modelId;
    const score = Number(item.score
      ?? item.value
      ?? item.intelligence_index
      ?? item.engineering_index
      ?? item.coding_index);
    const source = typeof item.source === "string" ? item.source : "OpenRouter";
    const explicitTaskType = typeof item.task_type === "string"
      ? item.task_type.trim()
      : "";
    const taskType = explicitTaskType
      || (source === "Hugging Face" ? "mixed: SWE-bench / GSM8K" : "");
    const domain = typeof item.domain === "string"
      ? item.domain.trim()
      : "";
    const benchmarkId = typeof item.benchmark_id === "string"
      ? item.benchmark_id
      : typeof item.benchmarkId === "string"
        ? item.benchmarkId
        : "";
    return {
      modelId: typeof modelId === "string" ? modelId : "",
      name: typeof name === "string" ? name : "",
      score: Number.isFinite(score) ? score : null,
      rank: Number.isFinite(Number(item.rank)) ? Number(item.rank) : null,
      taskType,
      domain,
      benchmarkId,
      source,
    };
  }).filter((item) => item.modelId || item.name);
  return {
    fetchedAt: typeof snapshot.fetchedAt === "string" ? snapshot.fetchedAt : null,
    items,
  };
}

const BENCHMARK_SOURCES = [
  {
    id: "openrouter",
    name: "OpenRouter",
    auth: "secret",
    refreshable: true,
    keyUrl: "https://openrouter.ai/settings/keys",
    docsUrl: "https://openrouter.ai/benchmarks",
  },
  {
    id: "artificial-analysis",
    name: "Artificial Analysis",
    auth: "secret",
    refreshable: true,
    keyUrl: "https://artificialanalysis.ai/data-api/docs",
    docsUrl: "https://artificialanalysis.ai/data-api/docs",
  },
  {
    id: "huggingface",
    name: "Hugging Face",
    auth: "optional-secret",
    refreshable: true,
    keyUrl: "https://huggingface.co/settings/tokens",
    docsUrl: "https://huggingface.co/docs/hub/security-tokens",
  },
  {
    id: "swe-bench",
    name: "SWE-bench",
    auth: "none",
    refreshable: true,
    keyUrl: "",
    docsUrl: "https://www.swebench.com/",
  },
  {
    id: "vals-ai",
    name: "Vals AI",
    auth: "none",
    refreshable: true,
    keyUrl: "",
    docsUrl: "https://www.vals.ai/benchmarks",
  },
  {
    id: "lmarena",
    name: "LMArena",
    auth: "none",
    refreshable: false,
    keyUrl: "",
    docsUrl: "https://lmarena.ai/?leaderboard",
  },
  {
    id: "benchlm",
    name: "BenchLM",
    auth: "none",
    refreshable: false,
    keyUrl: "",
    docsUrl: "https://benchlm.ai/",
  },
];

function normalizeBenchmarkSourceConfig(value) {
  const config = value && typeof value === "object" ? value : {};
  const normalized = {};
  let selectedSourceId = null;
  const refreshableSources = BENCHMARK_SOURCES.filter((source) => source.refreshable);
  const hasConfiguredSelection = refreshableSources.some(
    (source) => config[source.id]?.enabled === true,
  );
  for (const source of BENCHMARK_SOURCES) {
    const entry = config[source.id];
    let enabled = false;
    if (source.refreshable && !selectedSourceId) {
      if (entry?.enabled === true) {
        enabled = true;
      } else if (!hasConfiguredSelection && source.id === "huggingface") {
        enabled = true;
      }
    }
    if (enabled) selectedSourceId = source.id;
    normalized[source.id] = {
      enabled,
      authRequired: source.auth !== "optional-secret",
      endpoint: typeof entry?.endpoint === "string" ? entry.endpoint : "",
      lastRefresh: typeof entry?.lastRefresh === "string" ? entry.lastRefresh : null,
      lastError: typeof entry?.lastError === "string" ? entry.lastError : null,
    };
  }
  for (const [id, entry] of Object.entries(config)) {
    if (BENCHMARK_SOURCES.some((source) => source.id === id)) continue;
    if (!entry || typeof entry !== "object") continue;
    normalized[id] = {
      name: typeof entry.name === "string" ? entry.name : id,
      enabled: entry.enabled === true,
      authRequired: entry.authRequired === true,
      endpoint: typeof entry.endpoint === "string" ? entry.endpoint : "",
      lastRefresh: typeof entry.lastRefresh === "string" ? entry.lastRefresh : null,
      lastError: typeof entry.lastError === "string" ? entry.lastError : null,
      custom: true,
    };
  }
  return normalized;
}

function benchmarkCandidates(snapshot, eligibleModels, taskType = "") {
  const normalized = normalizeBenchmarkSnapshot(snapshot);
  const wantedTask = taskType.toLowerCase();
  const ranked = eligibleModels.map((model) => {
    const modelId = String(model.id ?? "");
    const modelName = String(model.name ?? model.id ?? "");
    const canonical = (value) => value
      .toLowerCase()
      .replace(/[_./]/g, "-")
      .replace(/[^a-z0-9]+/g, "-")
      .replace(/^-|-$/g, "");
    const aliases = (value) => {
      const key = canonical(value);
      const names = [key];
      if (key.includes("claude")) names.push("claude");
      if (/gpt|codex/.test(key)) names.push("gpt", "codex");
      if (/mai|code-2/.test(key)) names.push("mai", "mai-code");
      if (key === "auto") names.push("auto");
      return names;
    };
    const match = normalized.items
      .filter((item) => !wantedTask
        || !item.taskType
        || item.taskType.toLowerCase() === wantedTask)
      .filter((item) => {
        const benchmarkNames = [item.modelId, item.name].flatMap(aliases);
        const modelNames = [modelId, modelName].flatMap(aliases);
        return benchmarkNames.some((benchmarkName) =>
          benchmarkName && modelNames.some((modelNameAlias) =>
            benchmarkName === modelNameAlias
            || benchmarkName.includes(modelNameAlias)
            || modelNameAlias.includes(benchmarkName),
          ),
        );
      })
      .sort((left, right) => {
        const priority = (item) => item.source === "Private Eval" ? 2 : item.source === "Artificial Analysis" ? 1 : 0;
        return priority(right) - priority(left) || (right.score ?? -1) - (left.score ?? -1);
      })[0];
    return {
      id: modelId,
      name: modelName,
      vendor: model.vendor ?? "",
      score: match?.score ?? null,
      rank: match?.rank ?? null,
      benchmarkSource: match?.source ?? null,
      benchmarkTaskType: match?.taskType || wantedTask || null,
    };
  }).sort((left, right) =>
    (right.score ?? -1) - (left.score ?? -1)
    || left.name.localeCompare(right.name),
  );
  return ranked;
}

function normalizeValsLeaderboardHtml(html, benchmark) {
  const textFromHtml = (value) => String(value ?? "")
    .replace(/<br\s*\/?>/gi, " ")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&#39;/gi, "'")
    .replace(/&quot;/gi, '"')
    .replace(/\s+/g, " ")
    .trim();
  const items = [];
  for (const rowMatch of String(html).matchAll(/<tr\b[^>]*>([\s\S]*?)<\/tr>/gi)) {
    const cells = [];
    for (const cellMatch of rowMatch[1].matchAll(/<(?:td|th)\b[^>]*>([\s\S]*?)<\/(?:td|th)>/gi)) {
      cells.push(textFromHtml(cellMatch[1]));
    }
    if (cells.length < 2) continue;
    const rank = /^(\d+)$/.exec(cells[0]) ? Number(cells[0]) : null;
    const modelIndex = rank !== null ? 1 : cells.findIndex((cell) =>
      /accuracy details|model:|claude|gpt|gemini|qwen|mistral|deepseek|kimi|grok|llama/i.test(cell),
    );
    if (modelIndex < 0) continue;
    const name = cells[modelIndex];
    if (!name || /^(model|accuracy|rank)$/i.test(name)) continue;
    let score = null;
    for (const cell of cells) {
      const percentage = /([-+]?\d+(?:\.\d+)?)\s*%/.exec(cell);
      if (percentage) {
        score = Number(percentage[1]);
        break;
      }
    }
    if (score === null) continue;
    items.push({
      model_id: name,
      name,
      score,
      rank,
      task_type: benchmark.taskType,
      domain: benchmark.domain,
      benchmark_id: benchmark.id,
      source: "Vals AI",
    });
  }
  return items;
}

function benchmarkTaskTypeForDomain(domain) {
  const normalized = String(domain || "").toLowerCase();
  if (["code", "infra", "engineering"].includes(normalized)) return "engineering";
  if (["business", "strategy", "finance", "strategy-and-ops", "finance-and-accounting"].includes(normalized)) {
    return "strategy-and-ops";
  }
  if (["gov", "legal", "government", "documentation"].includes(normalized)) return "legal";
  if (["healthcare", "medical"].includes(normalized)) return "healthcare-and-medical";
  if (["economics", "economy"].includes(normalized)) return "economics";
  if (["cyber", "security"].includes(normalized)) return "cyber";
  if (["general", "orchestrator", "intelligence"].includes(normalized)) return "intelligence";
  return "";
}

function benchmarkRecommendation(snapshot, eligibleModels, domain, difficulty) {
  const taskType = benchmarkTaskTypeForDomain(domain);
  const rankings = benchmarkCandidates(snapshot, eligibleModels, taskType);
  const matched = rankings.filter((candidate) =>
    candidate.score !== null
    || candidate.rank !== null
    || candidate.benchmarkSource,
  );
  const pool = matched.length > 0 ? matched : rankings;
  if (pool.length === 0) return null;
  if (difficulty === "complex") return pool[0];
  if (difficulty === "easy") {
    return pool[pool.length - 1];
  }
  return pool[Math.floor(pool.length / 2)] ?? pool[0];
}

const DOMAIN_MODEL_ROUTING_MATRIX = {
  "General": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Code": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  "Engineering": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  "Infra": { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Infrastructure": { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Cyber": { easy: "GPT-6.2 Sol", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  "Security": { easy: "GPT-6.2 Sol", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  "Business": { easy: "Claude Haiku 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  "Strategy": { easy: "Claude Haiku 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  "Finance": { easy: "MAI Code 2 Flash", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  "Legal": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Government": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "GPT-6.1 Terra" },
  "Healthcare": { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Fable 5.2" },
  "Economics": { easy: "Claude Sonnet 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  "Agentic": { easy: "Gemini 4 Hydrogen", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  "Search": { easy: "Gemini 4 Hydrogen", standard: "Grok 4.7", complex: "GPT-6.2 Astra" },
  "Multilingual": { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  "Decision Support": { easy: "Claude Sonnet 5.5", standard: "Gemini 4 Neon", complex: "Claude Fable 5.2" },
  "Frontend": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  "Backend": { easy: "MAI Code 2 Flash", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Architecture": { easy: "Claude Sonnet 5.5", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  "Database": { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Testing": { easy: "Claude Haiku 5.5", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Release": { easy: "GPT-6 Luna", standard: "MAI Code 2 Flash", complex: "GPT-6.2 Sol" },
  "Observability": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Cloud": { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Claude Opus 5.5" },
  "Robotics": { easy: "MAI Code 2", standard: "GPT-6.2 Sol", complex: "Claude Fable 5.2" },
  "Research": { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Carbon", complex: "Claude Fable 5.2" },
  "Scientific R&D": { easy: "Claude Sonnet 5.5", standard: "GPT-6.2 Astra", complex: "Claude Fable 5.2" },
  "Data": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Gemini 4 Neon" },
  "Analytics": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Gemini 4 Neon" },
  "Academic": { easy: "Claude Sonnet 5.5", standard: "Claude Opus 5.5", complex: "Claude Fable 5.2" },
  "Project Management": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Product Management": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Operations": { easy: "GPT-6 Luna", standard: "GPT-6.2 Sol", complex: "Gemini 4 Neon" },
  "Sales": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Grok 4.7" },
  "Marketing": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Grok 4.7" },
  "Human Resources": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  "Privacy": { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Opus 5.5" },
  "Compliance": { easy: "Claude Sonnet 5.5", standard: "GPT-6.1 Terra", complex: "Claude Opus 5.5" },
  "Customer Support": { easy: "GPT-6 Luna", standard: "Claude Haiku 5.5", complex: "Claude Sonnet 5.5" },
  "Education": { easy: "MAI Code 2 Flash", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  "Translation": { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  "Content": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
  "Accessibility": { easy: "MAI Code 2 Flash", standard: "MAI Code 2", complex: "Claude Opus 5.5" },
  "Voice": { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  "Multimedia": { easy: "Gemini 4 Hydrogen", standard: "Gemini 4 Neon", complex: "Gemini 4 Carbon" },
  "Orchestrator": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Gemini 4 Neon" },
  "Miscellaneous": { easy: "Claude Haiku 5.5", standard: "Claude Sonnet 5.5", complex: "Claude Opus 5.5" },
};

function canonicalModelName(value) {
  return String(value ?? "")
    .toLowerCase()
    .replace(/[_./]/g, "-")
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
}

function resolveInitialModelAssignment(domain, difficulty, eligibleModels) {
  const normalizedDomain = String(domain || "General");
  const assignment = DOMAIN_MODEL_ROUTING_MATRIX[normalizedDomain]
    ?? DOMAIN_MODEL_ROUTING_MATRIX["Miscellaneous"];
  const requestedName = assignment[difficulty] ?? assignment.standard;
  const requestedKey = canonicalModelName(requestedName);
  const exactMatched = eligibleModels.find((model) =>
    [model.id, model.name, model.family]
      .map(canonicalModelName)
      .filter(Boolean)
      .some((candidate) => candidate === requestedKey),
  );
  if (exactMatched) return exactMatched;
  const matched = eligibleModels.find((model) => {
    const candidates = [model.id, model.name, model.family]
      .map(canonicalModelName)
      .filter(Boolean);
    return candidates.some((candidate) =>
      candidate === requestedKey
      || candidate.includes(requestedKey)
      || requestedKey.includes(candidate),
    );
  });
  if (matched) return matched;
  const priced = eligibleModels
    .map((model) => ({ ...model, inputCost: getModelInputCost(model) }))
    .sort((left, right) =>
      (Number.isFinite(left.inputCost) ? left.inputCost : Number.MAX_SAFE_INTEGER)
      - (Number.isFinite(right.inputCost) ? right.inputCost : Number.MAX_SAFE_INTEGER)
      || left.name.localeCompare(right.name),
    );
  if (difficulty === "easy") return priced[0] ?? null;
  if (difficulty === "complex") return priced[priced.length - 1] ?? null;
  return priced[Math.floor(priced.length / 2)] ?? null;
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
  snapshot,
  eligibleModels = [],
  domain = "",
  difficulty = "standard",
  benchmarkFallback,
}) {
  const normalizedHistory = normalizeRoutingHistory(history);
  const exact = normalizedHistory.filter((record) =>
    record.domain === domain
    && record.difficulty === difficulty
    && (record.requestedModelId || record.requestedModelVerifiedId),
  );
  const pooled = normalizedHistory.filter((record) =>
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

  const benchmark = benchmarkFallback === undefined
    ? benchmarkRecommendation(snapshot, eligibleModels, domain, difficulty)
    : benchmarkFallback;
  const recommended = learned ?? benchmark;
  return {
    recommended,
    mode: learned ? "learned" : benchmark ? "benchmark" : "none",
    evidenceSource: learned ? learned.evidenceSource : benchmark?.benchmarkSource ?? "none",
    exactSamples: learned?.exactSamples ?? 0,
    pooledSamples: learned?.pooledSamples ?? 0,
    score: learned?.score ?? benchmark?.score ?? null,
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
  Brainstorm: "General",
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
  WORKSPACE_MODEL_POLICY_KEY,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  BENCHMARK_CACHE_KEY,
  OPENROUTER_API_KEY_SECRET,
  BENCHMARK_SOURCE_CONFIG_KEY,
  HUGGINGFACE_API_KEY_SECRET,
  ARTIFICIAL_ANALYSIS_API_KEY_SECRET,
  BENCHMARK_SOURCES,
  ROUTING_HISTORY_KEY,
  PRIVATE_EVAL_KEY,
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
  normalizeDifficultyMap,
  normalizeModelPolicy,
  resolveModelPolicy,
  normalizeBenchmarkSnapshot,
  benchmarkCandidates,
  benchmarkTaskTypeForDomain,
  benchmarkRecommendation,
  adaptiveModelRecommendation,
  getModelInputCost,
  DOMAIN_MODEL_ROUTING_MATRIX,
  resolveInitialModelAssignment,
  normalizeValsLeaderboardHtml,
  normalizeBenchmarkSourceConfig,
  normalizeRoutingRecord,
  normalizeRoutingHistory,
  summarizeRoutingHistory,
  parseAgentName,
};
