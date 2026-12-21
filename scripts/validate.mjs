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
  "aro-mgmt.openEvolution",
  "aro-mgmt.openModelLearning",
];
const requiredTools = [
  "aroGetModelPolicy",
  "aroGetAgentCatalog",
  "aroGetCatalogResources",
  "aroUpdateAgentCatalog",
  "aroRecordRoutingOutcome",
  "aroRecordUserFeedback",
  "aroRecordMissingAgentRequest",
  "aroGetModelCapabilityResearchContext",
  "aroApplyModelCapabilityResearch",
];
const requiredAgents = [
  { path: "./agents/Aro.agent.md", when: undefined },
  { path: "./agents/PreflightJudge.agent.md", when: "!aroMgmt.agentDisabled.PreflightJudge" },
  { path: "./agents/QualityJudge.agent.md", when: "!aroMgmt.agentDisabled.QualityJudge" },
  {
    path: "./agents/ModelCapabilityResearcher.agent.md",
    when: "!aroMgmt.agentDisabled.ModelCapabilityResearcher",
  },
];
const tools = manifest.contributes?.languageModelTools ?? [];
const agents = manifest.contributes?.chatAgents ?? [];
const agentCatalogTool = tools.find((entry) => entry.name === "aroGetAgentCatalog");
const modelPolicyTool = tools.find((entry) => entry.name === "aroGetModelPolicy");
const routingOutcomeTool = tools.find((entry) => entry.name === "aroRecordRoutingOutcome");
const judgeContextTool = tools.find((entry) => entry.name === "aroBeginJudgeContext");
const judgeVerdictTool = tools.find((entry) => entry.name === "aroRecordJudgeVerdict");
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
  || !aroAgent.includes("aroBeginJudgeContext")
  || !aroAgent.includes("aroRecordJudgeVerdict")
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
  || JSON.stringify(modelPolicyTool?.inputSchema?.required) !== JSON.stringify([
    "domain",
    "tenantId",
    "workspaceId",
    "environmentId",
    "requestId",
    "actorId",
    "actorRole",
    "difficulty",
  ])
  || !modelPolicyTool?.modelDescription?.includes(
    "use the provider name shown in Capabilities as the middle segment of the modelArgument",
  )
  || !/missing or ambiguous catalog results must not skip\s+the Routing Matrix lookup\./.test(aroAgent)
) {
  console.error("Aro must resolve canonical task-domain policy and use the Capabilities provider name for customendpoint routing.");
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
    "flexible exact lookup by runtime/file ID first, then exact frontmatter display name",
  )
  || !agentCatalogTool.modelDescription?.includes("Duplicate exact names are explicitly marked ambiguous")
  || !agentCatalogTool.modelDescription?.includes("Provide at most one selector")
  || !agentCatalogTool.modelDescription?.includes(
    "Declared tools and catalog membership do not prove current Copilot runtime exposure",
  )
  || !agentCatalogTool.modelDescription?.includes("Unknown selectors never trigger a full result")
  || !agentCatalogTool.modelDescription?.includes(
    "an empty array means explicitly tool-free, while null means its declaration is unavailable",
  )
) {
  console.error("aroGetAgentCatalog must preserve legacy selectors and bound flexible exact lookup.");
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
}
for (const tool of requiredTools) {
  if (!tools.some((entry) => entry.name === tool)) {
    console.error(`Missing language model tool: ${tool}`);
    process.exit(1);
  }
}

const catalogResourcesTool = tools.find((entry) => entry.name === "aroGetCatalogResources");
if (
  catalogResourcesTool?.inputSchema?.additionalProperties !== false
  || catalogResourcesTool.inputSchema.required?.length !== 1
  || !catalogResourcesTool.inputSchema.required?.includes("resourceType")
  || JSON.stringify(catalogResourcesTool.inputSchema.properties?.resourceType?.enum)
    !== JSON.stringify(["specialist", "skill"])
  || catalogResourcesTool.inputSchema.properties?.topK?.maximum !== 10
  || catalogResourcesTool.inputSchema.properties?.topK?.default !== 5
) {
  console.error("Phase 3 catalog discovery must use a bounded, metadata-only specialist/skill contract.");
  process.exit(1);
}

if (
  routingOutcomeTool?.inputSchema?.additionalProperties !== false
  || !routingOutcomeTool.inputSchema.required?.includes("requestId")
  || routingOutcomeTool.inputSchema.required?.length !== 3
  || !routingOutcomeTool.inputSchema.properties?.requestId
  || judgeContextTool?.inputSchema?.required?.length !== 1
  || !judgeContextTool.inputSchema.required?.includes("requestId")
  || judgeVerdictTool?.inputSchema?.additionalProperties !== false
  || judgeVerdictTool.inputSchema.required?.length !== 3
  || !["requestId", "reviewPhase", "verdict"].every((field) =>
    judgeVerdictTool.inputSchema.required?.includes(field))
  || !aroAgent.includes("mai-code-2-flash")
  || !aroAgent.includes("A routing or Judge outcome recorded")
) {
  console.error("Phase 2 routing/Judge contracts must require requestId and review gates with the approved Code/easy fallback.");
  process.exit(1);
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
  "onCommand:aro-mgmt.researchModelCapabilities",
  "onCommand:aro-mgmt.openModelCapabilityResearcherSettings",
  "onLanguageModelTool:aroRecordUserFeedback",
  "onLanguageModelTool:aroGetCatalogResources",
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
  "src/evolutionCommandBoundary.js",
  "src/evolutionIntegration.js",
  "src/evolutionPage.js",
  "agents/Aro.agent.md",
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

const evolutionBoundary = fs.readFileSync("src/evolutionCommandBoundary.js", "utf8");
if (
  !evolutionBoundary.includes("defaultEnabled: false")
  || !evolutionBoundary.includes("autoCall: false")
  || !evolutionBoundary.includes("INDEPENDENT_IDENTITY_REQUIRED")
  || /require\(["'][^"']*Evolution|fetch\s*\(|child_process|memento\b|https?:\/\//.test(
    evolutionBoundary,
  )
) {
  console.error("Evolution command boundary must remain isolated, metadata-only, and default-disabled.");
  process.exit(1);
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
