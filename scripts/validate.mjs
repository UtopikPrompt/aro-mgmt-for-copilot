import fs from "node:fs";
import { createRequire } from "node:module";
import { mergeManifests } from "./dev-host/prepare.mjs";

const require = createRequire(import.meta.url);
const {
  MODEL_POLICY_DOMAINS,
  DISPATCH_PURPOSES,
  PLANNING_MODES,
  JUDGE_CAUSE_CLASSES,
} = require("../dist/host/agent-manager.cjs");
const {
  PHASE2_CLEANUP_PROTOCOL,
  PHASE2_CLEANUP_RETAIN_MS,
  PHASE2_CLEANUP_MATRIX,
} = require("../dist/host/phase-2-cleanup.cjs");
const { RESULT_FIELDS, RESULT_VALUES } = require("../dist/host/regression-schema.cjs");

const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const regressionContributions = JSON.parse(
  fs.readFileSync("scripts/dev-host/regression-contributions.json", "utf8"),
);
const developmentManifest = mergeManifests(manifest, regressionContributions);
if (
  Object.hasOwn(manifest, "enabledApiProposals")
  || Object.hasOwn(regressionContributions, "enabledApiProposals")
  || Object.hasOwn(developmentManifest, "enabledApiProposals")
) {
  console.error("Regression Chat handoff must not require a proposed Language Model API.");
  process.exit(1);
}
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
  "aro-mgmt.openAgentCatalog",
  "aro-mgmt.openRoutingHealth",
  "aro-mgmt.openRoutingInsights",
  "aro-mgmt.openEvolution",
  "aro-mgmt.openRegressionStatus",
];
const requiredTools = [
  "aroGetModelPolicy",
  "aroUpdateAgentCatalog",
  "aroRecordUserFeedback",
  "aroRecordMissingAgentRequest",
  "aroPrepareDispatch",
  "aroCompleteDispatch",
  "aroHashPayload",
];
const requiredAgents = [
  { path: "./agents/Aro.agent.md", when: undefined },
  { path: "./agents/Generalist.agent.md", when: undefined },
  { path: "./agents/PreflightJudge.agent.md", when: undefined },
  { path: "./agents/QualityJudge.agent.md", when: undefined },
];
const requiredAgentDomains = {
  "./agents/Aro.agent.md": "Coordination",
  "./agents/Generalist.agent.md": "Coordination",
  "./agents/PreflightJudge.agent.md": "Coordination",
  "./agents/QualityJudge.agent.md": "Coordination",
};
const tools = manifest.contributes?.languageModelTools ?? [];
const agents = manifest.contributes?.chatAgents ?? [];
const modelPolicyTool = tools.find((entry) => entry.name === "aroGetModelPolicy");
const aroAgent = fs.readFileSync("./agents/Aro.agent.md", "utf8");
const preflightJudgeAgent = fs.readFileSync("./agents/PreflightJudge.agent.md", "utf8");
const qualityJudgeAgent = fs.readFileSync("./agents/QualityJudge.agent.md", "utf8");
const generalistAgent = fs.readFileSync("./agents/Generalist.agent.md", "utf8");
const aroFrontmatter = aroAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
const aroToolsDeclaration =
  aroFrontmatter.match(/^tools:\s*\[(.*)\]\s*$/m)?.[1] ?? "";
if (
  /\bagent\b/i.test(aroToolsDeclaration)
  || !aroToolsDeclaration.includes("aroInvokePreparedDispatch")
  || !tools.some((entry) => entry.name === "aroInvokePreparedDispatch")
) {
  console.error("Aro must dispatch only through aroInvokePreparedDispatch.");
  process.exit(1);
}
if (
  !/^name:\s*"Aro · Preflight Judge"/m.test(preflightJudgeAgent)
  || !/^name:\s*"Aro · Quality Judge"/m.test(qualityJudgeAgent)
  || !preflightJudgeAgent.includes("ONLY PREFLIGHT")
  || !qualityJudgeAgent.includes("ONLY FINAL")
  || /tools:\s*\[[^\]]*(?:edit|execute|delegate)/i.test(preflightJudgeAgent)
  || /tools:\s*\[[^\]]*(?:edit|execute|delegate)/i.test(qualityJudgeAgent)
) {
  console.error("Judge agents must split PREFLIGHT/FINAL phases.");
  process.exit(1);
}

for (const [path, source] of [
  ["./agents/Generalist.agent.md", generalistAgent],
  ["./agents/PreflightJudge.agent.md", preflightJudgeAgent],
  ["./agents/QualityJudge.agent.md", qualityJudgeAgent],
]) {
  const frontmatter = source.match(/^---\r?\n([\s\S]*?)\r?\n---/)?.[1] ?? "";
  const toolsDeclaration = frontmatter.match(/^tools:\s*\[(.*)\]\s*$/m)?.[1] ?? "";
  if (
    !/^strict-tools-list:\s*true\s*$/m.test(frontmatter)
    || !/^deferred-tool-loading:\s*false\s*$/m.test(frontmatter)
    || /\bagent\b/i.test(toolsDeclaration)
  ) {
    console.error(`Worker and Judge tool policy is invalid: ${path}`);
    process.exit(1);
  }
}
if (!/^tools:\s*\[\s*"\*"\s*\]\s*$/m.test(generalistAgent)
  || !/preToolUse:[\s\S]*permissionDecision:"deny"/.test(generalistAgent)) {
  console.error("Generalist must retain wildcard coverage with delegation denied by hook.");
  process.exit(1);
}
for (const judge of [preflightJudgeAgent, qualityJudgeAgent]) {
  if (!/^tools:\s*\[\s*read,\s*search\s*\]\s*$/m.test(judge)) {
    console.error("Judge agents must expose only read and search tools.");
    process.exit(1);
  }
}
if (!fs.existsSync("./docs/testing/vscode-harness-verification.md")) {
  console.error("Missing VS Code harness verification evidence requirements.");
  process.exit(1);
}

for (const [path, phrases] of [
  ["./agents/Aro.agent.md", [
    "coordinator-attested",
    "workerResultHash",
    "preflightApprovalRequestId",
    "workerCompletionRequestId",
    "## Dispatch gate",
    "Never invoke an agent or Generalist before `aroPrepareDispatch` succeeds",
    "A `blocked` result stops that candidate",
    "reroute or narrow scope only by its returned reason",
    "A `ready` result invokes",
    "the exact candidate and model route immediately",
    "never read or search",
    "Call `aroCompleteDispatch` only after the invocation has returned",
    "trivially bounded read-only document task",
    "documentation/read specialist directly",
    "`planningMode: single`",
    "do not invoke a Preflight Judge for that simple work",
    "never synthesize an opaque",
    "Never select Aro itself as a worker.",
    "Aro · Project Assessment Expert",
    "`requiredTools: []`",
    "Aro · Context and Schema Auditor",
    "`read` and `search`",
    "do not invent",
    "Aro · Generalist` only as the last resort",
    "Before any unapproved execution",
    "Aro dynamically ranks candidates",
    "Model routing uses domain plus task complexity",
    "no older than 180 days",
    "## Parallel session worktrees",
    "`npm run worktree:create",
    "`npm run worktree:cleanup",
  ]],
  ["./agents/PreflightJudge.agent.md", [
    "planFingerprint",
    "planningMode",
    "causeClasses",
    "modelCapabilityEvidence",
  ]],
  ["./agents/QualityJudge.agent.md", [
    "workerCompletionRequestId",
    "workerResultHash",
    "causeClasses",
    "host-observed invocation proof",
  ]],
]) {
  const source = fs.readFileSync(path, "utf8");
  for (const phrase of phrases) {
    if (!source.includes(phrase)) {
      console.error(`Runtime lifecycle wording is missing from ${path}: ${phrase}`);
      process.exit(1);
    }
  }
}
const dispatchGatePosition = aroAgent.indexOf("## Dispatch gate");
const aroTitlePosition = aroAgent.indexOf("# Aro");
const aroRolePosition = aroAgent.indexOf("Aro is a thin coordinator.");
if (
  dispatchGatePosition < 0
  || aroTitlePosition < 0
  || aroRolePosition < 0
  || dispatchGatePosition > aroTitlePosition
  || dispatchGatePosition > aroRolePosition
) {
  console.error("Aro dispatch gate must precede the Aro title and role introduction.");
  process.exit(1);
}
const dispatchExtensionSource = fs.readFileSync("./src/extension.ts", "utf8");
const prepareRegistration = dispatchExtensionSource.indexOf(
  'const prepareTool = vscode.lm.registerTool("aroPrepareDispatch"',
);
const canonicalSelfBlock = dispatchExtensionSource.indexOf(
  "isAroCoordinatorIdentity(",
  prepareRegistration,
);
const opaqueSelfBlock = dispatchExtensionSource.indexOf(
  "const opaqueCandidate =",
);
const prepareCatalogWork = dispatchExtensionSource.indexOf(
  "const candidateResult = normalizePrepareCatalogResult(normalized);",
  prepareRegistration,
);
const preparePolicyWork = dispatchExtensionSource.indexOf(
  "invokeRegisteredModelPolicy",
  prepareRegistration,
);
if (
  prepareRegistration < 0
  || canonicalSelfBlock < prepareRegistration
  || opaqueSelfBlock < 0
  || prepareCatalogWork < canonicalSelfBlock
  || preparePolicyWork < canonicalSelfBlock
  || !dispatchExtensionSource.includes("coordinator-self-dispatch-not-allowed")
  || !dispatchExtensionSource.includes("opaque-runtime-attestation-required")
  || !dispatchExtensionSource.includes("candidate-runtime-id-not-found")
  || !dispatchExtensionSource.includes("candidate-runtime-attestation-invalid")
) {
  console.error("aroPrepareDispatch must reject canonical and opaque Aro self-dispatch before catalog or policy work.");
  process.exit(1);
}
const catalogDomainEnum = tools.find((entry) => entry.name === "aroUpdateAgentCatalog")
  ?.inputSchema?.properties?.entries?.items?.properties?.modelPolicyDomain?.enum;
const policyDomainEnum = modelPolicyTool?.inputSchema?.properties?.domain?.enum;
if (
  JSON.stringify(catalogDomainEnum) !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(policyDomainEnum) !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(modelPolicyTool?.inputSchema?.required) !== JSON.stringify(["domain"])
  || Object.hasOwn(modelPolicyTool?.inputSchema?.properties ?? {}, "difficulty")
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
if (!/^strict-tools-list:\s*true\s*$/m.test(aroAgent)
  || !/^deferred-tool-loading:\s*false\s*$/m.test(aroAgent)
  || JSON.stringify(aroToolNames) !== JSON.stringify([
  "UtopikPrompt.aro-mgmt-for-copilot/aroPrepareDispatch",
  "UtopikPrompt.aro-mgmt-for-copilot/aroInvokePreparedDispatch",
  "UtopikPrompt.aro-mgmt-for-copilot/aroCompleteDispatch",
  "UtopikPrompt.aro-mgmt-for-copilot/aroHashPayload",
  "UtopikPrompt.aro-mgmt-for-copilot/aroRecordLowQualitySignal",
  "UtopikPrompt.aro-mgmt-for-copilot/aroRecordMissingAgentRequest",
  "UtopikPrompt.aro-mgmt-for-copilot/aroCompleteRegressionAttempt",
]) || /memory|preference|vote/i.test(aroTools)) {
  console.error("Aro must enforce its declared tool list and expose only coordinator tools, the agent bridge, and regression callback.");
  process.exit(1);
}
const prepareTool = tools.find((entry) => entry.name === "aroPrepareDispatch");
const completeTool = tools.find((entry) => entry.name === "aroCompleteDispatch");
const taskDomainFallbackPhrases = [
  "The canonical task `domain` supplied by Aro takes precedence over candidate `modelPolicyDomain`.",
  "Use `Coordination` as the deterministic task-domain fallback when no narrower canonical task domain applies.",
  "A missing candidate `modelPolicyDomain` is non-blocking, and candidate-domain mismatch is diagnostic; neither changes the canonical task domain or model policy.",
];
const compactContractText = (text) => text.replace(/\s+/g, " ").trim();
const compactAroAgent = compactContractText(aroAgent);
const regressionStatusCommand = commands.find(
  (entry) => entry.command === "aro-mgmt.openRegressionStatus",
);
const regressionCallbackTool = regressionContributions.contributes?.languageModelTools
  ?.find((entry) => entry.name === "aroCompleteRegressionAttempt");
const regressionIds = [
  "aroMgmt.regression.enabled",
  "aro-mgmt.openRegressionRunner",
  "aro-mgmt.runRegression",
  "aro-mgmt.evolution.developmentSamples",
];
if (regressionIds.some((id) => JSON.stringify(manifest).includes(id))) {
  console.error("Production manifest must not contain development regression contribution IDs.");
  process.exit(1);
}
if (tools.some((entry) => entry.name === "aroCompleteRegressionAttempt")) {
  console.error("The regression completion callback must remain development-only.");
  process.exit(1);
}
if (
  !regressionStatusCommand
  || commands.filter((entry) => entry.command === "aro-mgmt.openRegressionStatus").length !== 1
  || !manifest.activationEvents?.includes("onCommand:aro-mgmt.openRegressionStatus")
) {
  console.error("Production regression status contribution must be static and unique.");
  process.exit(1);
}
if (
  !regressionContributions.activationEvents?.includes("onCommand:aro-mgmt.runRegression")
  || !regressionContributions.activationEvents?.includes(
    "onCommand:aro-mgmt.openRegressionRunner",
  )
  || !regressionContributions.activationEvents?.includes(
    "onLanguageModelTool:aroCompleteRegressionAttempt",
  )
  || !regressionContributions.contributes?.commands?.some(
    (entry) => entry.command === "aro-mgmt.runRegression",
  )
  || !regressionContributions.contributes?.commands?.some(
    (entry) => entry.command === "aro-mgmt.openRegressionRunner",
  )
  || Object.keys(regressionContributions.contributes ?? {}).some(
    (name) => !["commands", "configuration", "languageModelTools"].includes(name),
  )
  || regressionContributions.contributes?.configuration
    ?.properties?.["aro-mgmt.evolution.developmentSamples"]?.default !== true
  || !regressionCallbackTool
  || regressionCallbackTool.inputSchema?.additionalProperties !== false
  || JSON.stringify(regressionCallbackTool.inputSchema?.required)
    !== JSON.stringify([
      "runId", "correlationId", "requestId", "outcome", "result", "reason",
    ])
  || JSON.stringify(regressionCallbackTool.inputSchema?.properties?.reason?.type)
    !== JSON.stringify(["string", "null"])
  || regressionCallbackTool.inputSchema?.properties?.reason?.maxLength !== 500
  || regressionCallbackTool.inputSchema?.properties?.result?.additionalProperties !== false
  || JSON.stringify(regressionCallbackTool.inputSchema?.properties?.result?.required)
    !== JSON.stringify(RESULT_FIELDS)
  || RESULT_FIELDS.some((field) =>
    JSON.stringify(regressionCallbackTool.inputSchema?.properties?.result
      ?.properties?.[field]?.enum) !== JSON.stringify(RESULT_VALUES[field]))
  || JSON.stringify(regressionCallbackTool.inputSchema?.properties?.outcome?.enum)
    !== JSON.stringify(["completed", "not-executable"])
) {
  console.error("Development regression contribution fragment is incomplete.");
  process.exit(1);
}
try {
  mergeManifests(developmentManifest, regressionContributions);
  console.error("Development overlay merge did not reject duplicate contribution IDs.");
  process.exit(1);
} catch (error) {
  if (!error?.message?.includes("Duplicate")) {
    throw error;
  }
}
if (
  !prepareTool
  || prepareTool.inputSchema?.additionalProperties !== false
  || JSON.stringify(prepareTool.inputSchema?.required) !== JSON.stringify([
    "dispatchKey",
    "candidateAgentId",
    "candidateAgentName",
    "domain",
    "complexity",
  ])
  || prepareTool.inputSchema?.properties?.requiredTools?.default !== undefined
  && JSON.stringify(prepareTool.inputSchema?.properties?.requiredTools?.default)
    !== JSON.stringify([])
  || prepareTool.inputSchema?.properties?.purpose?.default !== "planning"
  || prepareTool.inputSchema?.properties?.planningMode?.default !== "single"
  || JSON.stringify(prepareTool.inputSchema?.properties?.domain?.enum)
  !== JSON.stringify(MODEL_POLICY_DOMAINS)
  || JSON.stringify(prepareTool.inputSchema?.properties?.purpose?.enum)
  !== JSON.stringify(DISPATCH_PURPOSES)
  || JSON.stringify(prepareTool.inputSchema?.properties?.planningMode?.enum)
  !== JSON.stringify(PLANNING_MODES)
  || !prepareTool.inputSchema?.properties?.planFingerprint?.pattern
  || !prepareTool.inputSchema?.properties?.preflightApprovalRequestId
  || !prepareTool.modelDescription?.includes("Aro dynamically ranks candidates")
  || taskDomainFallbackPhrases.some((phrase) =>
    !prepareTool.modelDescription.includes(phrase)
    || !compactAroAgent.includes(phrase))
  || completeTool?.inputSchema?.type !== "object"
  || completeTool.inputSchema.additionalProperties !== false
  || JSON.stringify(completeTool.inputSchema.required) !== JSON.stringify([
    "requestId",
    "type",
    "invocationReturnAttestation",
    "workerResultHash",
  ])
  || JSON.stringify(completeTool.inputSchema.properties?.type?.enum)
  !== JSON.stringify(["routing", "judge"])
  || JSON.stringify(
    completeTool.inputSchema.properties?.causeClasses?.items?.enum,
  ) !== JSON.stringify(JUDGE_CAUSE_CLASSES)
  || completeTool.inputSchema.properties?.invocationReturnAttestation?.const
  !== "coordinator-attested"
  || Object.hasOwn(completeTool.inputSchema.properties ?? {}, "judgeVerdict")
  || JSON.stringify(completeTool.inputSchema.properties?.reviewPhase?.enum)
  !== JSON.stringify(["preflight", "final"])
  || !completeTool.modelDescription?.includes(
    "not host-observed proof",
  )
) {
  console.error("Invalid deterministic dispatch coordinator contribution.");
  process.exit(1);
}

const regressionChatHandoffSource = fs.readFileSync("./src/regression-chat-handoff.ts", "utf8");
if (
  !regressionChatHandoffSource.includes('"workbench.action.chat.newChat"')
  || !regressionChatHandoffSource.includes('"workbench.action.chat.open"')
  || !regressionChatHandoffSource.includes('mode: CHAT_MODE')
  || regressionChatHandoffSource.includes("vscode.lm")
  || regressionChatHandoffSource.includes("sendRequest")
  || !regressionChatHandoffSource.includes('const CHAT_MODE = "Aro"')
  || regressionChatHandoffSource.includes("@Aro")
  || !fs.readFileSync("./src/host/regression.ts", "utf8")
    .includes('registerTool("aroCompleteRegressionAttempt"')
) {
  console.error("Regression execution must hand the exact prompt to the contributed Aro Chat mode.");
  process.exit(1);
}

for (const phrase of [
  "planId",
  "planFingerprint",
  "preflightApprovalRequestId",
  "approvedModelRouteFingerprint",
  "workerResultHash",
  "invocationReturnAttestation",
]) {
  const prepareText = JSON.stringify(prepareTool);
  const completeText = JSON.stringify(completeTool);
  if (!prepareText.includes(phrase) && !completeText.includes(phrase)) {
    console.error(`Runtime lifecycle schema is missing ${phrase}.`);
    process.exit(1);
  }
}
const removedExternalTools = [
  "aroRecordRoutingOutcome",
  "aroBeginJudgeContext",
  "aroRecordJudgeVerdict",
  "aroSetModelPreference",
  "aroRecordModelAvailabilityObservation",
  "aroGetAgentCatalog",
];
if (removedExternalTools.some((name) =>
  tools.some((entry) => entry.name === name)
  || manifest.activationEvents?.includes(`onLanguageModelTool:${name}`),
)) {
  console.error("Removed Phase 2 capabilities must not remain external LM tools.");
  process.exit(1);
}
for (const command of [
  "aro-mgmt.openMissingAgentRequests",
  "aro-mgmt.openModelLearning",
]) {
  if (
    commands.some((entry) => entry.command === command)
    || manifest.activationEvents?.includes(`onCommand:${command}`)
  ) {
    console.error(`Removed Phase 2 Stage 2 command alias remains: ${command}`);
    process.exit(1);
  }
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
  "onCommand:aro-mgmt.openEvolution",
  "onLanguageModelTool:aroRecordMissingAgentRequest",
  "onLanguageModelTool:aroHashPayload",
  "onLanguageModelTool:aroPrepareDispatch",
  "onLanguageModelTool:aroCompleteDispatch",
  "onLanguageModelTool:aroRecordUserFeedback",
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
  "src/extension.ts",
  "src/phase-2-cleanup.ts",
  "src/capability-transfer.ts",
  "src/provider-display-names.ts",
  "src/diagnostics.ts",
  "src/agent-manager.ts",
  "agents/Aro.agent.md",
  "agents/Generalist.agent.md",
  "agents/PreflightJudge.agent.md",
  "agents/QualityJudge.agent.md",
  "resources/aro-wireframe.svg",
]) {
  if (path === "main") {
    if (!fs.existsSync(manifest.main)) {
      console.error(`Missing extension entry point: ${manifest.main}`);
      process.exit(1);
    }

    const expectedPurgeMatrix = [
      "global:modelPreferences",
      "workspace:modelPreferences",
      "workspace:modelAvailability",
      "global:marketplaceRegistered",
      "global:marketplaceConfiguration",
      "workspace:marketplaceConfiguration",
      "workspaceFolder:marketplaceConfiguration",
    ];
    if (
      PHASE2_CLEANUP_PROTOCOL !== "aro-phase2-stage3-read-only-purge"
      || PHASE2_CLEANUP_RETAIN_MS !== 90 * 24 * 60 * 60 * 1000
      || JSON.stringify(PHASE2_CLEANUP_MATRIX.map((entry) => entry.id))
      !== JSON.stringify(expectedPurgeMatrix)
    ) {
      console.error("Invalid Phase 2 Stage 3 purge protocol.");
      process.exit(1);
    }

    const phase2Extension = fs.readFileSync("src/extension.ts", "utf8");
    const phase2AgentManager = fs.readFileSync("src/agent-manager.ts", "utf8");
    if (
      !phase2Extension.includes("runPhase2Stage3Cleanup(vscode, context")
      || /migrateAgentIds|migrateAgentCatalog|cleanModelPolicyDomainState/
        .test(`${phase2Extension}\n${phase2AgentManager}`)
    ) {
      console.error("Legacy runtime migration or missing Phase 2 Stage 3 activation.");
      process.exit(1);
    }
  } else if (!fs.existsSync(path)) {
    console.error(`Missing runtime file: ${path}`);
    process.exit(1);
  }
}

const launch = JSON.parse(fs.readFileSync(".vscode/launch.json", "utf8"));
const tasks = JSON.parse(fs.readFileSync(".vscode/tasks.json", "utf8"));
const legacyExtension = "UtopikPrompt.agent-roster-for-copilot-chat";
const overlayDevelopmentPath =
  "--extensionDevelopmentPath=${userHome}/.cache/aro-mgmt-for-copilot/dev-host";
const workspaceArgument =
  "--folder-uri=file://${userHome}/.cache/aro-mgmt-for-copilot/dev-workspace";
if (
  launch.configurations?.length !== 2
  || launch.configurations.some((configuration) =>
    configuration.type === "node-terminal")
) {
  console.error("Launch configurations must contain the install configuration and one Extension Host configuration.");
  process.exit(1);
}
const installConfiguration = launch.configurations.find(
  (configuration) => configuration.name === "Install Aro Management Extension",
);
if (
  installConfiguration?.type !== "node"
  || installConfiguration.request !== "launch"
  || installConfiguration.program !== "${workspaceFolder}/scripts/dev-host/install.mjs"
  || installConfiguration.cwd !== "${workspaceFolder}"
) {
  console.error("The install launch configuration must run the dev-host installer once and stop.");
  process.exit(1);
}
const extensionHostConfigurations = launch.configurations.filter(
  (entry) => entry.type === "extensionHost",
);
if (extensionHostConfigurations.length !== 1) {
  console.error("Launch configurations must contain exactly one Extension Host configuration.");
  process.exit(1);
}
for (const configuration of extensionHostConfigurations) {
  const developmentPaths = configuration.args?.filter(
    (argument) => argument.startsWith("--extensionDevelopmentPath="),
  ) ?? [];
  const workspaceArguments = configuration.args?.filter(
    (argument) => argument === workspaceArgument,
  ) ?? [];
  const serialized = JSON.stringify(configuration);
  const preparationTask = "Aro Management: Prepare Development Host";
  if (
    configuration.type !== "extensionHost"
    || !configuration.args?.includes(`--disable-extension=${legacyExtension}`)
    || configuration.preLaunchTask !== preparationTask
    || developmentPaths.length !== 1
    || developmentPaths[0] !== overlayDevelopmentPath
    || workspaceArguments.length !== 1
    || configuration.args.at(-1) !== workspaceArgument
    || /--file-uri/.test(serialized)
    || JSON.stringify(configuration.outFiles) !== JSON.stringify(["${workspaceFolder}/src/**/*.ts"])
  ) {
    console.error(
      "Extension Host launch configurations must open the prepared development workspace by folder URI.",
    );
    process.exit(1);
  }
}
if (!tasks.tasks?.some(
  (task) => task.label === "Aro Management: Prepare Development Host"
    && task.command === "npm run dev:prepare",
)) {
  console.error("Missing development overlay preparation task.");
  process.exit(1);
}
if (!tasks.tasks?.some(
  (task) => task.label === "Aro Management: Prepare Live Regression Host"
    && task.command === "npm run dev:prepare:live",
)) {
  console.error("Missing live regression overlay preparation task.");
  process.exit(1);
}
if (!tasks.tasks?.some(
  (task) => task.label === "Aro Management: Install"
    && task.command === "npm run dev:install",
)) {
  console.error("Missing development host install task.");
  process.exit(1);
}
const extensionSource = fs.readFileSync("src/extension.ts", "utf8");
const regressionHostSource = fs.readFileSync("src/host/regression.ts", "utf8");
const modulePreamble = extensionSource.slice(0, extensionSource.indexOf("async function activate"));
if (
  modulePreamble.includes("./regression-runner")
  || modulePreamble.includes("./regression-view")
  || extensionSource.includes("getConfiguration().get(\"aroMgmt.regression.enabled\"")
  || !regressionHostSource.includes('createRegressionStatusView } from "../regression-status-view"')
  || !regressionHostSource.includes('await import("../regression-runner")')
  || !regressionHostSource.includes('await import("../regression-chat-handoff")')
  || !regressionHostSource.includes('await import("../regression-view")')
  || !regressionHostSource.includes("loadedManifest = context.extension?.packageJSON")
  || !regressionHostSource.includes("contributionsLoaded")
  || !regressionHostSource.includes("createRegressionRunner")
  || !extensionSource.includes("regressionRunner\n              ? regressionContributionIds.openCommand")
  || !extensionSource.includes(': "aro-mgmt.openRegressionStatus"')
  || !extensionSource.includes('node.tooltip = title')
  || !extensionSource.includes('vscode.commands.registerCommand(\n      "aro-mgmt.openRegressionStatus"')
) {
  console.error(
    "Production regression status must remain static while executable modules require dev contributions.",
  );
  process.exit(1);
}
const statusViewSource = fs.readFileSync("src/regression-status-view.ts", "utf8");
if (
  !statusViewSource.includes("Regression setup needed")
  || /(?:require|from|import)\s*\(?\s*["'][^"']*regression-(?:runner|schema|view)/.test(statusViewSource)
  || /\bvscode\.lm\b|\bregisterTool\b|\brunRegression\b/.test(statusViewSource)
) {
  console.error("Regression status view must be a safe, non-executable production surface.");
  process.exit(1);
}
const vscodeIgnore = fs.readFileSync(".vscodeignore", "utf8").split(/\r?\n/);
for (const path of [
  "src/regression-runner.ts",
  "src/regression-chat-handoff.ts",
  "src/regression-schema.ts",
  "src/regression-view.ts",
]) {
  if (!vscodeIgnore.includes(path)) {
    console.error(`Production package must exclude ${path}.`);
    process.exit(1);
  }
}
if (
  vscodeIgnore.includes("src/regression-status-view.ts")
  && !vscodeIgnore.includes("!src/regression-status-view.ts")
) {
  console.error("Production package must include the regression status module.");
  process.exit(1);
}
const runnerGuide = fs.readFileSync("docs/testing/regression-runner.md", "utf8");
if (
  !runnerGuide.includes("npm run dev:prepare")
  || !runnerGuide.includes("npm run dev:prepare:live")
  || !runnerGuide.includes("npm run dev:clean")
  || !runnerGuide.includes("production")
  || !runnerGuide.includes("live source")
  || !runnerGuide.includes("Regression status")
) {
  console.error("Regression runner guide must document the disposable dev overlay workflow.");
  process.exit(1);
}

console.log(`Validated management extension dependencies and ${commands.length} commands.`);
