import fs from "node:fs";

const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const dependencies = manifest.extensionDependencies ?? [];
const commands = manifest.contributes?.commands ?? [];
const requiredCommands = [
  "aro-mgmt.openDiagnostics",
  "aro-mgmt.runHealthCheck",
  "aro-mgmt.copyDiagnostics",
  "aro-mgmt.showAgentContent",
  "aro-mgmt.openModelSettings",
  "aro-mgmt.openModelCapabilities",
  "aro-mgmt.openAgentCatalog",
  "aro-mgmt.openRoutingHealth",
  "aro-mgmt.openModelLearning",
];
const requiredTools = [
  "aroGetModelPolicy",
  "aroGetAgentCatalog",
  "aroUpdateAgentCatalog",
  "aroRecordRoutingOutcome",
];
const requiredAgents = [
  { path: "./agents/Aro.agent.md", when: undefined },
  { path: "./agents/AroJudge.agent.md", when: "!aroMgmt.agentDisabled.AroJudge" },
];
const tools = manifest.contributes?.languageModelTools ?? [];
const agents = manifest.contributes?.chatAgents ?? [];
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

if (!dependencies.includes("UtopikPrompt.aro-agents-for-copilot")) {
  console.error("Missing aro-agents-for-copilot extension dependency.");
  process.exit(1);
}

for (const command of requiredCommands) {
  if (!commands.some((entry) => entry.command === command)) {
    console.error(`Missing command contribution: ${command}`);
    process.exit(1);
  }
}

if (!manifest.activationEvents?.includes("onCommand:aro-mgmt.openRoutingHealth")) {
  console.error("Missing Routing Health command activation event.");
  process.exit(1);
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
  "src/diagnostics.js",
  "src/agentManager.js",
  "agents/Aro.agent.md",
  "agents/AroJudge.agent.md",
  "resources/aro-management.svg",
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
