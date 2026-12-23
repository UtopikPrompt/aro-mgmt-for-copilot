import fs from "node:fs";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { MODEL_POLICY_DOMAINS } = require("../src/agentManager.js");

const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const dependencies = manifest.extensionDependencies ?? [];
const commands = manifest.contributes?.commands ?? [];
const requiredCommands = [
  "aro-mgmt.openDiagnostics",
  "aro-mgmt.runHealthCheck",
  "aro-mgmt.copyDiagnostics",
  "aro-mgmt.installAroAgents",
  "aro-mgmt.installAroSkills",
  "aro-mgmt.showAgentContent",
  "aro-mgmt.openModelSettings",
  "aro-mgmt.openModelCapabilities",
  "aro-mgmt.researchModelCapabilities",
  "aro-mgmt.openModelCapabilityResearcherSettings",
  "aro-mgmt.openAgentCatalog",
  "aro-mgmt.openRoutingHealth",
  "aro-mgmt.openRoutingInsights",
  "aro-mgmt.openRequests",
  "aro-mgmt.openMissingAgentRequests",
  "aro-mgmt.openModelLearning",
];
const requiredTools = [
  "aroGetModelPolicy",
  "aroGetAgentCatalog",
  "aroUpdateAgentCatalog",
  "aroRecordRoutingOutcome",
  "aroRecordUserFeedback",
  "aroRecordMissingAgentRequest",
  "aroGetModelCapabilityResearchContext",
  "aroApplyModelCapabilityResearch",
  "aroPrepareDispatch",
  "aroCompleteDispatch",
];
const requiredAgents = [
  { path: "./agents/Aro.agent.md", when: undefined },
  { path: "./agents/Generalist.agent.md", when: undefined },
  { path: "./agents/PreflightJudge.agent.md", when: "!aroMgmt.agentDisabled.PreflightJudge" },
  { path: "./agents/QualityJudge.agent.md", when: "!aroMgmt.agentDisabled.QualityJudge" },
  {
    path: "./agents/ModelCapabilityResearcher.agent.md",
    when: "!aroMgmt.agentDisabled.ModelCapabilityResearcher",
  },
];
const requiredAgentDomains = {
  "./agents/Aro.agent.md": "Orchestrator",
  "./agents/Generalist.agent.md": "General",
  "./agents/PreflightJudge.agent.md": "Orchestrator",
  "./agents/QualityJudge.agent.md": "Orchestrator",
  "./agents/ModelCapabilityResearcher.agent.md": "Research",
};
const tools = manifest.contributes?.languageModelTools ?? [];
const agents = manifest.contributes?.chatAgents ?? [];
const agentCatalogTool = tools.find((entry) => entry.name === "aroGetAgentCatalog");
const modelPolicyTool = tools.find((entry) => entry.name === "aroGetModelPolicy");
const aroAgent = fs.readFileSync("./agents/Aro.agent.md", "utf8");
const preflightJudgeAgent = fs.readFileSync("./agents/PreflightJudge.agent.md", "utf8");
const qualityJudgeAgent = fs.readFileSync("./agents/QualityJudge.agent.md", "utf8");
if (
  !/^name:\s*"Aro · Preflight Judge"/m.test(preflightJudgeAgent)
  || !/^name:\s*"Aro · Quality Judge"/m.test(qualityJudgeAgent)
  || !preflightJudgeAgent.includes("ONLY PREFLIGHT")
  || !qualityJudgeAgent.includes("ONLY FINAL")
  || /aroBeginJudgeContext/.test(preflightJudgeAgent)
  || /aroRecordJudgeVerdict/.test(preflightJudgeAgent)
  || /aroBeginJudgeContext/.test(qualityJudgeAgent)
  || /aroRecordJudgeVerdict/.test(qualityJudgeAgent)
  || /tools:\s*\[[^\]]*(?:edit|execute|delegate)/i.test(preflightJudgeAgent)
  || /tools:\s*\[[^\]]*(?:edit|execute|delegate)/i.test(qualityJudgeAgent)
) {
  console.error("Judge agents must split PREFLIGHT/FINAL phases.");
  process.exit(1);
}
const catalogDomainEnum = tools.find((entry) => entry.name === "aroUpdateAgentCatalog")
  ?.inputSchema?.properties?.entries?.items?.properties?.modelPolicyDomain?.enum;
const policyDomainEnum = modelPolicyTool?.inputSchema?.properties?.domain?.enum;
const researchDomainEnum = tools.find((entry) => entry.name === "aroApplyModelCapabilityResearch")
  ?.inputSchema?.properties?.proposals?.items?.properties?.domain?.enum;
if (
  JSON.stringify(catalogDomainEnum) !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(policyDomainEnum) !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(researchDomainEnum) !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(modelPolicyTool?.inputSchema?.required) !== JSON.stringify(["domain", "difficulty"])
  || !modelPolicyTool?.modelDescription?.includes(
    "use the provider name shown in Capabilities as the middle segment of the modelArgument",
  )
) {
  console.error("Aro must resolve canonical task-domain policy and use the Capabilities provider name for customendpoint routing.");
  process.exit(1);
}
const aroTools = aroAgent.match(/^tools:\s*\[(.*)\]$/m)?.[1] ?? "";
const aroToolNames = [...aroTools.matchAll(/"([^"]+)"|\b(agent)\b/g)]
  .map((match) => match[1] ?? match[2]);
if (JSON.stringify(aroToolNames) !== JSON.stringify([
  "agent",
  "UtopikPrompt.aro-mgmt-for-copilot/aroPrepareDispatch",
  "UtopikPrompt.aro-mgmt-for-copilot/aroCompleteDispatch",
  "UtopikPrompt.aro-mgmt-for-copilot/aroRecordMissingAgentRequest",
])) {
  console.error("Aro must use only agent, dispatch coordinator, and missing-request tools.");
  process.exit(1);
}
const prepareTool = tools.find((entry) => entry.name === "aroPrepareDispatch");
const completeTool = tools.find((entry) => entry.name === "aroCompleteDispatch");
if (
  !prepareTool
  || prepareTool.inputSchema?.additionalProperties !== false
  || JSON.stringify(prepareTool.inputSchema?.required) !== JSON.stringify([
    "dispatchKey",
    "candidateAgentId",
    "candidateAgentName",
    "domain",
    "difficulty",
    "requiredTools",
  ])
  || JSON.stringify(prepareTool.inputSchema?.properties?.domain?.enum)
  !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || completeTool?.inputSchema?.type !== "object"
  || completeTool.inputSchema.additionalProperties !== false
  || JSON.stringify(completeTool.inputSchema.required) !== JSON.stringify([
    "requestId",
    "type",
  ])
  || JSON.stringify(completeTool.inputSchema.properties?.type?.enum)
  !== JSON.stringify(["routing", "judge"])
  || !completeTool.modelDescription?.includes("caller-supplied model identity")
) {
  console.error("Invalid deterministic dispatch coordinator contribution.");
  process.exit(1);
}
const catalogIdsSchema = agentCatalogTool?.inputSchema?.properties?.ids;
const catalogNameSchema = agentCatalogTool?.inputSchema?.properties?.name;
const catalogFlexibleSelectorSchema = agentCatalogTool?.inputSchema?.properties?.selector;
const catalogSelectorExclusion = agentCatalogTool?.inputSchema?.not?.anyOf;
if (
  agentCatalogTool?.inputSchema?.additionalProperties !== false
  || Object.keys(agentCatalogTool?.inputSchema?.properties ?? {}).length !== 3
  || !catalogIdsSchema
  || catalogIdsSchema.type !== "array"
  || catalogIdsSchema.maxItems !== 100
  || catalogIdsSchema.items?.type !== "string"
  || catalogIdsSchema.items?.minLength !== 1
  || catalogIdsSchema.items?.maxLength !== 300
  || (agentCatalogTool.inputSchema.required ?? []).includes("ids")
  || !catalogNameSchema
  || catalogNameSchema.type !== "string"
  || catalogNameSchema.minLength !== 1
  || catalogNameSchema.maxLength !== 300
  || (agentCatalogTool.inputSchema.required ?? []).includes("name")
  || !catalogFlexibleSelectorSchema
  || catalogFlexibleSelectorSchema.type !== "string"
  || catalogFlexibleSelectorSchema.minLength !== 1
  || catalogFlexibleSelectorSchema.maxLength !== 300
  || (agentCatalogTool.inputSchema.required ?? []).includes("selector")
  || catalogSelectorExclusion?.length !== 3
  || !agentCatalogTool.modelDescription?.includes("Omit all selectors for the legacy full result")
  || !agentCatalogTool.modelDescription?.includes(
    "ids selector returns matching {id, modelPolicyDomain, tools} entries in discovered-agent order",
  )
  || !agentCatalogTool.modelDescription?.includes("exact, case-sensitive display-name match")
  || !agentCatalogTool.modelDescription?.includes(
    "flexible exact lookup by disk/file ID first, then exact frontmatter display name",
  )
  || !agentCatalogTool.modelDescription?.includes("Duplicate exact names are explicitly marked ambiguous")
  || !agentCatalogTool.modelDescription?.includes("Provide at most one selector")
  || !agentCatalogTool.modelDescription?.includes(
    "Declared tools and catalog membership do not prove current Copilot runtime exposure",
  )
  || !agentCatalogTool.modelDescription?.includes("diskAliases")
  || !agentCatalogTool.modelDescription?.includes("runtimeExposed")
  || !agentCatalogTool.modelDescription?.includes("Unknown selectors never trigger a full result")
  || !agentCatalogTool.modelDescription?.includes(
    "an empty array means explicitly tool-free, while null means its declaration is unavailable",
  )
) {
  console.error("aroGetAgentCatalog must preserve legacy selectors and bound flexible exact lookup.");
  process.exit(1);
}
if (manifest.extensionKind !== undefined) {
  console.error("Agent discovery must follow the active host instead of forcing extensionKind.");
  process.exit(1);
}
const feedbackTool = tools.find((entry) => entry.name === "aroRecordUserFeedback");
const feedbackProperties = feedbackTool?.inputSchema?.properties ?? {};
const feedbackFields = [
  "category",
  "modelId",
  "modelAttribution",
  "domain",
  "domainAttribution",
  "difficulty",
  "difficultyAttribution",
];
if (
  feedbackTool?.inputSchema?.additionalProperties !== false
  || feedbackFields.some((field) => !Object.hasOwn(feedbackProperties, field))
  || feedbackFields.length !== Object.keys(feedbackProperties).length
  || feedbackFields.some((field) => !feedbackTool.inputSchema.required?.includes(field))
  || feedbackTool.inputSchema.required?.length !== feedbackFields.length
  || JSON.stringify(feedbackProperties.category.enum)
  !== JSON.stringify(["model_answer", "agent_prompt", "tool", "process", "not_sure"])
  || JSON.stringify(feedbackProperties.difficulty.enum)
  !== JSON.stringify(["easy", "standard", "complex", "unknown"])
  || ["modelAttribution", "domainAttribution", "difficultyAttribution"].some(
    (field) => JSON.stringify(feedbackProperties[field].enum)
      !== JSON.stringify(["confirmed", "corrected", "unknown"]),
  )
) {
  console.error("Invalid structured user-feedback tool schema.");
  process.exit(1);
}
for (const expected of requiredAgents) {
  const actual = agents.find((agent) => agent.path === expected.path);
  if (!actual) {
    console.error(`Missing chat agent contribution: ${expected.path}`);
    process.exit(1);
  }
  if (actual.when !== expected.when) {
    console.error(`Unexpected enablement condition for ${expected.path}`);
    process.exit(1);
  }
  const source = fs.readFileSync(expected.path.slice(2), "utf8");
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const domain = frontmatter.match(/^modelPolicyDomain:\s*(\S+)\s*$/m)?.[1];
  if (domain !== requiredAgentDomains[expected.path]
    || !MODEL_POLICY_DOMAINS.includes(domain)) {
    console.error(`Invalid modelPolicyDomain for ${expected.path}: ${domain ?? "missing"}`);
    process.exit(1);
  }
}
for (const tool of requiredTools) {
  if (!tools.some((entry) => entry.name === tool)) {
    console.error(`Missing language model tool: ${tool}`);
    process.exit(1);
  }
}

if (dependencies.some((id) =>
  /aro-(?:agents|skills)-for-copilot$/i.test(id))) {
  console.error("Native Agent Plugins must not be declared as extension dependencies.");
  process.exit(1);
}


for (const command of requiredCommands) {
  if (!commands.some((entry) => entry.command === command)) {
    console.error(`Missing command contribution: ${command}`);
    process.exit(1);
  }
}

for (const activationEvent of [
  "onCommand:aro-mgmt.openRoutingHealth",
  "onCommand:aro-mgmt.openRoutingInsights",
  "onCommand:aro-mgmt.openRequests",
  "onLanguageModelTool:aroRecordMissingAgentRequest",
  "onLanguageModelTool:aroPrepareDispatch",
  "onLanguageModelTool:aroCompleteDispatch",
  "onCommand:aro-mgmt.researchModelCapabilities",
  "onCommand:aro-mgmt.openModelCapabilityResearcherSettings",
  "onLanguageModelTool:aroRecordUserFeedback",
  "onLanguageModelTool:aroGetModelCapabilityResearchContext",
  "onLanguageModelTool:aroApplyModelCapabilityResearch",
]) {
  if (!manifest.activationEvents?.includes(activationEvent)) {
    console.error(`Missing activation event: ${activationEvent}`);
    process.exit(1);
  }
}

if (
  !manifest.contributes?.views?.["aro-mgmt"]?.some(
    (view) => view.id === "aro-mgmt.agentManagement",
  )
) {
  console.error("Missing Aro Agent Management view.");
  process.exit(1);
}

if (
  !manifest.contributes?.viewsContainers?.activitybar?.some(
    (container) => container.id === "aro-mgmt",
  )
) {
  console.error("Missing Aro Management Activity Bar container.");
  process.exit(1);
}

for (const path of [
  "main",
  "src/extension.js",
  "src/capabilityTransfer.js",
  "src/providerDisplayNames.js",
  "src/diagnostics.js",
  "src/agentManager.js",
  "agents/Aro.agent.md",
  "agents/Generalist.agent.md",
  "agents/PreflightJudge.agent.md",
  "agents/QualityJudge.agent.md",
  "agents/ModelCapabilityResearcher.agent.md",
  "resources/aro-wireframe.svg",
]) {
  if (path === "main") {
    if (!fs.existsSync(manifest.main)) {
      console.error(`Missing extension entry point: ${manifest.main}`);
      process.exit(1);
    }
  } else if (!fs.existsSync(path)) {
    console.error(`Missing runtime file: ${path}`);
    process.exit(1);
  }
}

const launch = JSON.parse(fs.readFileSync(".vscode/launch.json", "utf8"));
const legacyExtension = "UtopikPrompt.agent-roster-for-copilot-chat";
for (const configuration of launch.configurations ?? []) {
  if (
    configuration.type !== "extensionHost"
    || !configuration.args?.includes(`--disable-extension=${legacyExtension}`)
  ) {
    console.error(`Extension Host launch configuration must disable ${legacyExtension}.`);
    process.exit(1);
  }
}

console.log(`Validated management extension dependencies and ${commands.length} commands.`);
