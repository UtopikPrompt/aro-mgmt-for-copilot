const fs = require("node:fs");
const path = require("node:path");
const os = require("node:os");

const AGENT_EXTENSION_ID = "UtopikPrompt.aro-agents-for-copilot";
const DISABLED_AGENTS_KEY = "aro-mgmt.disabledAgents";
const DISABLED_CONTEXT_PREFIX = "aroMgmt.agentDisabled.";
const MODEL_POLICY_KEY = "aro-mgmt.modelPolicy.v1";
const DIFFICULTIES = ["easy", "standard", "complex"];

function getAgentId(agentPath) {
  return path.basename(agentPath)
    .replace(/\.agent\.md$/i, "")
    .replace(/\.md$/i, "");
}

function getDisabledContextKey(agentId) {
  return `${DISABLED_CONTEXT_PREFIX}${agentId}`;
}

function parseAgentName(source, fallbackName) {
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const nameLine = frontmatter?.match(/^name:\s*(.*?)\s*$/m)?.[1];
  return nameLine?.replace(/^["']|["']$/g, "") || fallbackName;
}

function parseAgentGroup(source) {
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const groupLine = frontmatter?.match(/^aro\.group:\s*(.*?)\s*$/m)?.[1];
  return groupLine?.replace(/^["']|["']$/g, "").trim() || null;
}

const AGENT_DISPLAY_PREFIXES = ["Code", "Infra", "Gov", "Business", "Project"];

function getAgentDisplayName(name, id) {
  const sourceName = name || id;
  const prefix = AGENT_DISPLAY_PREFIXES.find((candidate) =>
    sourceName.startsWith(candidate),
  );
  if (!prefix) {
    return sourceName;
  }
  return sourceName.slice(prefix.length).replace(/^[_\s-]+/, "") || sourceName;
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
  };
  for (const [domain, map] of Object.entries(policy.domains && typeof policy.domains === "object" ? policy.domains : {})) {
    const normalizedMap = normalizeDifficultyMap(map);
    if (Object.keys(normalizedMap).length > 0) normalized.domains[domain] = normalizedMap;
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
  if (normalized.system[difficulty]) {
    return { source: "system", difficulty, ...normalized.system[difficulty] };
  }
  return { source: "none", difficulty, configured: false };
}

const ALWAYS_ENABLED_AGENT_IDS = ["Aro"];
const ORCHESTRATOR_DOMAIN = "Orchestrator";
const MISCELLANEOUS_DOMAIN = "Miscellaneous";

const LEGACY_AGENT_DOMAINS = [
  { name: "Code", pattern: /^Code/ },
  { name: "Infra", pattern: /^Infra/ },
  { name: "Gov / Docs", pattern: /^(Gov|DocsGovernance)/ },
  { name: "Business", pattern: /^Business/ },
  { name: "Project assessment", pattern: /^Project/ },
  { name: MISCELLANEOUS_DOMAIN, pattern: /.*/ },
];
const DOMAIN_ORDER = [
  "Code",
  "Infra",
  "Gov / Docs",
  "Business",
  "Project assessment",
  MISCELLANEOUS_DOMAIN,
];

function isAlwaysEnabled(agentId) {
  return ALWAYS_ENABLED_AGENT_IDS.includes(agentId);
}

function getAgentDomain(agentId, source) {
  if (isAlwaysEnabled(agentId)) {
    return ORCHESTRATOR_DOMAIN;
  }
  const configured = parseAgentGroup(source);
  if (configured) {
    return configured;
  }
  return LEGACY_AGENT_DOMAINS.find((domain) => domain.pattern.test(agentId)).name;
}

function groupAgentsByDomain(agents) {
  const orchestrator = agents.filter((agent) => isAlwaysEnabled(agent.id));
  const domainNames = [];
  for (const name of DOMAIN_ORDER) {
    if (agents.some((agent) => agent.domain === name)) domainNames.push(name);
  }
  for (const agent of agents) {
    if (!isAlwaysEnabled(agent.id)
      && !domainNames.includes(agent.domain)
      && agent.domain !== MISCELLANEOUS_DOMAIN) {
      domainNames.push(agent.domain);
    }
  }
  if (agents.some((agent) => agent.domain === MISCELLANEOUS_DOMAIN)) {
    domainNames.push(MISCELLANEOUS_DOMAIN);
  }
  const domains = domainNames.map((domainName) => {
    const members = agents
      .filter((agent) => agent.domain === domainName && !isAlwaysEnabled(agent.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { name: domainName, members };
  });
  return { orchestrator, domains };
}

function getAgents(vscode, disabledAgentIds = []) {
  const extension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  if (!extension) {
    throw new Error(`Required extension is not installed: ${AGENT_EXTENSION_ID}`);
  }

  const disabled = new Set(disabledAgentIds);
  const contributions = extension.packageJSON?.contributes?.chatAgents ?? [];
  const agentsById = new Map();

  for (const { path: agentPath } of contributions) {
    const id = getAgentId(agentPath);
    const filePath = path.join(extension.extensionPath, agentPath);
    const source = fs.readFileSync(filePath, "utf8");
    agentsById.set(id, {
      id,
      name: getAgentDisplayName(parseAgentName(source, id), id),
      domain: getAgentDomain(id, source),
      enabled: isAlwaysEnabled(id) || !disabled.has(id),
      filePath,
      source,
      manageable: true,
    });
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
        agentsById.set(id, {
          id,
          name: getAgentDisplayName(parseAgentName(source, id), id),
          domain: getAgentDomain(id, source),
          enabled: isAlwaysEnabled(id) || !disabled.has(id),
          filePath,
          source,
          manageable: false,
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
  DISABLED_AGENTS_KEY,
  MODEL_POLICY_KEY,
  DIFFICULTIES,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  getAgentDisplayName,
  getAgentDomain,
  groupAgentsByDomain,
  isAlwaysEnabled,
  normalizeModelCandidate,
  normalizeDifficultyMap,
  normalizeModelPolicy,
  resolveModelPolicy,
  parseAgentName,
  parseAgentGroup,
};
