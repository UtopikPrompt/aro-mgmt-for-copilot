const fs = require("node:fs");
const path = require("node:path");

const AGENT_EXTENSION_ID = "UtopikPrompt.aro-agents-for-copilot";
const DISABLED_AGENTS_KEY = "aro-mgmt.disabledAgents";
const DISABLED_CONTEXT_PREFIX = "aroMgmt.agentDisabled.";

function getAgentId(agentPath) {
  return path.basename(agentPath).replace(/\.agent\.md$/i, "");
}

function getDisabledContextKey(agentId) {
  return `${DISABLED_CONTEXT_PREFIX}${agentId}`;
}

function parseAgentName(source, fallbackName) {
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const nameLine = frontmatter?.match(/^name:\s*(.*?)\s*$/m)?.[1];
  return nameLine?.replace(/^["']|["']$/g, "") || fallbackName;
}

const ALWAYS_ENABLED_AGENT_IDS = ["Aro"];
const ORCHESTRATOR_DOMAIN = "Orchestrator";
const MISCELLANEOUS_DOMAIN = "Miscellaneous";

// Each domain is represented in the panel by its advisor agent. The last rule is the catch-all.
const AGENT_DOMAINS = [
  { name: "Code", advisorId: "CodeDomainAdvisor", pattern: /^Code/ },
  { name: "Infra", advisorId: "InfraDevOpsAdvisor", pattern: /^Infra/ },
  { name: "Gov / Docs", advisorId: "DocsGovernanceAdvisor", pattern: /^(Gov|DocsGovernance)/ },
  { name: "Business", advisorId: "BusinessKnowledgeAdvisor", pattern: /^Business/ },
  { name: "Project assessment", advisorId: "ProjectAssessmentAdvisor", pattern: /^Project/ },
  { name: MISCELLANEOUS_DOMAIN, advisorId: "UtilityAdvisor", pattern: /.*/ },
];

function isAlwaysEnabled(agentId) {
  return ALWAYS_ENABLED_AGENT_IDS.includes(agentId);
}

function getAgentDomain(agentId) {
  if (isAlwaysEnabled(agentId)) {
    return ORCHESTRATOR_DOMAIN;
  }
  return AGENT_DOMAINS.find((domain) => domain.pattern.test(agentId)).name;
}

function groupAgentsByDomain(agents) {
  const orchestrator = agents.filter((agent) => isAlwaysEnabled(agent.id));
  const domains = AGENT_DOMAINS.map((domain) => {
    const advisor = agents.find((agent) => agent.id === domain.advisorId);
    const members = agents
      .filter((agent) => agent.domain === domain.name
        && agent.id !== domain.advisorId
        && !isAlwaysEnabled(agent.id))
      .sort((a, b) => a.name.localeCompare(b.name));
    return { name: domain.name, advisor, members };
  }).filter((group) => group.advisor || group.members.length > 0);
  return { orchestrator, domains };
}

function getAgents(vscode, disabledAgentIds = []) {
  const extension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  if (!extension) {
    throw new Error(`Required extension is not installed: ${AGENT_EXTENSION_ID}`);
  }

  const disabled = new Set(disabledAgentIds);
  const contributions = extension.packageJSON?.contributes?.chatAgents ?? [];
  return contributions.map(({ path: agentPath }) => {
    const id = getAgentId(agentPath);
    const filePath = path.join(extension.extensionPath, agentPath);
    const source = fs.readFileSync(filePath, "utf8");
    return {
      id,
      name: parseAgentName(source, id),
      domain: getAgentDomain(id),
      enabled: isAlwaysEnabled(id) || !disabled.has(id),
      filePath,
    };
  });
}

module.exports = {
  AGENT_EXTENSION_ID,
  DISABLED_AGENTS_KEY,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  isAlwaysEnabled,
  parseAgentName,
};
