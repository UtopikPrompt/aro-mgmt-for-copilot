import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
const judgeAgent = fs.readFileSync(path.join(root, "agents", "AroJudge.agent.md"), "utf8");
const frontmatter = aroAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];
const researcherAgent = fs.readFileSync(
  path.join(root, "agents", "ModelCapabilityResearcher.agent.md"),
  "utf8",
);
const researcherFrontmatter = researcherAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];
const manifest = JSON.parse(fs.readFileSync(path.join(root, "package.json"), "utf8"));

test("Aro leaves its Chat model to the current VS Code selection", () => {
  assert.ok(frontmatter, "Aro agent frontmatter must be present");
  assert.doesNotMatch(frontmatter, /^model(?:-policy)?:/m);
});

test("AroJudge grounds rejections in evidence and Aro explains them to the user", () => {
  assert.match(
    judgeAgent,
    /For `REJECTED`, identify the specific defect in `Defects or gaps`, explain why it\s+warrants rejection against the acceptance criteria or safety and scope constraints,\s+and cite the supporting facts in `Evidence`\./,
  );
  assert.match(
    aroAgent,
    /For `REJECTED`, tell the user the Judge's specific defect, why it warrants\s+rejection, and the supporting evidence cited in the verdict\./,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /Then offer one bounded remediation grounded in that defect and evidence, stating its proposed scope and how it addresses the defect\. This is a proposal only: do not edit, retry, or escalate automatically; ask for explicit confirmation before a materially different retry, escalation, or mutating execution\./,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /If no safe, evidence-based remediation can be identified, say what information is missing instead of guessing\./,
  );
});

test("Aro decomposes composite work and coordinates suitable exposed specialists", () => {
  const normalizedAroAgent = aroAgent.replace(/\s+/g, " ");
  assert.match(aroAgent, /Every domain question is delegated/);
  assert.match(normalizedAroAgent, /choose the most specific suitable exposed specialist/i);
  assert.match(normalizedAroAgent, /For a composite request, decompose it into bounded subtasks and route each subtask to the best-fit exposed specialist/);
  assert.match(normalizedAroAgent, /Dispatch independent subtasks in parallel/);
  assert.match(normalizedAroAgent, /Run dependent subtasks in order/);
  assert.match(normalizedAroAgent, /check each result against its subtask's acceptance criteria/);
  assert.match(normalizedAroAgent, /Resolve Routing Matrix policy separately for every worker invocation/);
  assert.match(normalizedAroAgent, /do not force extra agents for a simple request/);
});

test("Aro makes dispatch and access status transparent", () => {
  assert.match(aroAgent, /Before each worker invocation, briefly tell the user which exposed worker is\s+selected and the bounded task it will perform/);
  assert.match(aroAgent, /neither lookup means the worker has\s+started/);
  assert.match(aroAgent, /do not call the tool unfiltered or ask permission to read a broader\s+result/);
  assert.match(aroAgent, /no catalog result was read, and that the affected dispatch is stopping/);
  assert.match(aroAgent, /describe that access as\s+pending until the user responds/);
  assert.match(aroAgent, /do not call it\s+without a selector as a fallback or ask permission to read the full catalog/i);
  assert.match(aroAgent, /tell the user that the exposed tool schema\s+lacks the required selector/);
});

test("Aro resolves the Routing Matrix before every worker invocation", () => {
  assert.match(aroAgent, /Before each worker invocation, resolve the applicable Routing Matrix selection/);
  assert.match(aroAgent, /mandatory for every task, including easy or read-only work/);
  assert.match(aroAgent, /do not dispatch without Routing\s+Matrix resolution/);
});

test("Aro gates project assessments on evidence specialists and AroJudge", () => {
  assert.match(aroAgent, /For any request to assess a project, including a general "assess this project"\s+request/);
  assert.match(aroAgent, /do not inspect the workspace, collect source evidence, or draft\s+assessment findings yourself/);
  assert.match(aroAgent, /First invoke the exposed read-only evidence\s+specialist or specialists/);
  assert.match(aroAgent, /Project\s+Assessment Expert\. It analyzes supplied evidence but is tool-free/);
  assert.match(aroAgent, /Forward the specialist's complete evidence records unchanged/);
  assert.match(aroAgent, /successful listing of the exact authorized scope for\s+an EMPTY status/);
  assert.match(aroAgent, /submit the assessment and its evidence package to AroJudge for a final\s+gate/);
  assert.match(aroAgent, /only after AroJudge returns\s+`APPROVED`/);
  assert.match(aroAgent, /This gate is mandatory for\s+project assessments, including easy and read-only assessments/);
});

test("Aro selects one policy model and gates fallback on verified pre-start failure", () => {
  assert.match(aroAgent, /Do not delegate metadata\s+lookups to a\s+helper or hand\s+a helper saved or truncated file artifacts/);
  assert.match(
    aroAgent,
    /Select workers only from the agents\s+currently exposed by the runtime, using their runtime descriptions/,
  );
  assert.match(aroAgent, /The catalog is metadata, not proof of runtime exposure/);
  assert.match(aroAgent, /Continue routing only to the already-selected suitable agent\s+exposed by the\s+runtime/);
  assert.match(aroAgent, /If no exposed subagent fits,\s+say so and stop/);
  assert.match(aroAgent, /classify its canonical task domain and difficulty/);
  assert.match(aroAgent, /policy resolution is about the task, not the selected\s+agent's name, catalog alias, or exact catalog match/);
  assert.match(aroAgent, /one highest-ranked eligible candidate/);
  assert.match(aroAgent, /Exact model\s+identity is the `\{vendor, id\}` pair/);
  assert.match(aroAgent.replace(/\s+/g, " "), /previously attempted `\{vendor, id\}` pair in `excludeModels`/);
  assert.match(aroAgent.replace(/\s+/g, " "), /Try each exact identity at most once/);
  assert.match(aroAgent, /automatically\s+try the next eligible candidate without asking the user/);
  assert.match(aroAgent, /`agent` tool invocation itself returns a failed result/);
  assert.match(aroAgent, /explicitly tool-free/);
  assert.match(aroAgent, /explicitly read-only/);
  assert.match(aroAgent, /grants only read\/search tools and its instructions prohibit/);
  assert.match(aroAgent, /verified side-effect-free/);
  assert.match(aroAgent.replace(/\s+/g, " "), /Retry the same bounded task and same subagent; change only the model/);
  assert.match(aroAgent, /For any subagent that is not verified side-effect-free, retry only when a\s+host-provided typed failure confirms/);
  assert.doesNotMatch(aroAgent, /When the selected agent has a unique exact-name catalog match/);
  assert.match(aroAgent, /pass\s+its exact `modelArgument` as the top-level `model`\s+parameter on the `agent`\s+tool invocation/);
  assert.match(aroAgent, /mentioning the model in\s+the prompt or relying on the worker to\s+choose it does not apply the assignment/);
  assert.match(aroAgent, /If the exposed `agent`\s+tool does not accept a `model`\s+parameter, stop and report/);
  assert.match(aroAgent, /do not\s+invoke the worker without it or substitute\s+another model/);
  assert.match(aroAgent, /do not\s+reconstruct the argument from\s+identity fields/i);
  assert.match(aroAgent, /Use the policy result's\s+canonical\s+`domain` when recording a routing outcome/);
  assert.match(
    aroAgent,
    /If `explicitAssignmentUnavailable` is true, treat the result as terminal:[\s\S]*?do\s+not invoke the worker without a model or substitute another candidate/,
  );
  assert.match(
    aroAgent,
    /If policy returns no\s+eligible model for an ordinary reason, omit the `model` argument and let VS Code\s+use the currently selected Chat model/,
  );
  assert.match(
    aroAgent.replace(/\s+/g, " "),
    /do not retry after a worker response, a worker tool action, a natural-language error, or an ambiguous failure/i,
  );
  assert.match(aroAgent, /current Copilot task failure and hook events do not provide verified\s+pre-start classification/);
  assert.match(aroAgent.replace(/\s+/g, " "), /do not claim the requested model resolved/i);
  assert.match(aroAgent.replace(/\s+/g, " "), /do not call `aroRecordModelAvailabilityObservation` based on a worker error/i);
  assert.match(aroAgent, /Quarantined\s+availability\s+candidates are excluded while\s+quarantined/);

  const policyTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroGetModelPolicy",
  );
  assert.ok(policyTool);
  assert.match(policyTool.modelDescription, /canonical task domain and difficulty/);
  assert.match(policyTool.modelDescription, /Workspace candidate lists replace Global lists/);
  assert.match(policyTool.modelDescription, /exact \{vendor,id\} pair/);
  assert.match(policyTool.modelDescription, /returns only the highest-ranked candidate/i);
  assert.match(policyTool.modelDescription, /excludeModels/);
  assert.equal(policyTool.inputSchema.properties.excludeModels.maxItems, 100);
  const availabilityTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroRecordModelAvailabilityObservation",
  );
  assert.ok(availabilityTool);
  assert.equal(availabilityTool.inputSchema.oneOf.length, 2);
  assert.ok(availabilityTool.inputSchema.oneOf.every((schema) =>
    schema.additionalProperties === false,
  ));

  const catalogTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroGetAgentCatalog",
  );
  assert.ok(catalogTool);
  assert.equal(catalogTool.inputSchema.additionalProperties, false);
  assert.deepEqual(catalogTool.inputSchema.required ?? [], []);
  assert.deepEqual(Object.keys(catalogTool.inputSchema.properties), ["ids", "name"]);
  assert.deepEqual(catalogTool.inputSchema.properties.ids, {
    type: "array",
    maxItems: 100,
    items: { type: "string", minLength: 1, maxLength: 300 },
  });
  assert.deepEqual(catalogTool.inputSchema.properties.name, {
    type: "string",
    minLength: 1,
    maxLength: 300,
  });
  assert.deepEqual(catalogTool.inputSchema.not, { required: ["ids", "name"] });
  assert.match(catalogTool.modelDescription, /Omit both selectors for the legacy full result/);
  assert.match(catalogTool.modelDescription, /provide ids to get only matching \{id, modelPolicyDomain\} entries, in discovered-agent order/);
  assert.match(catalogTool.modelDescription, /Unknown IDs or names never trigger a full result/);
  assert.match(catalogTool.modelDescription, /exact, case-sensitive name match/);
  assert.match(catalogTool.modelDescription, /Duplicate exact names are explicitly marked ambiguous/);
  assert.match(catalogTool.modelDescription, /Do not provide both ids and name/);
  assert.match(catalogTool.modelDescription, /This inventory is not proof of current Copilot runtime exposure/);
});

test("Model Capability Researcher uses public research and the scoped automatic merge tools", () => {
  assert.ok(researcherFrontmatter, "research agent frontmatter must be present");
  assert.match(researcherFrontmatter, /^name:\s*"Model Capability Researcher"$/m);
  assert.match(researcherFrontmatter, /user-invocable:\s*true/);
  assert.match(researcherFrontmatter, /tools:.*\bsearch\b.*\bweb\b/);
  assert.match(researcherFrontmatter, /aroGetModelCapabilityResearchContext/);
  assert.match(researcherFrontmatter, /aroApplyModelCapabilityResearch/);
  assert.match(researcherAgent, /currently selected VS Code Chat model; this is not a dedicated per-agent model setting/);
  assert.match(researcherAgent, /Call `aroGetModelCapabilityResearchContext` with `\{ "offset": 0, "limit": 100 \}`/);
  assert.match(researcherAgent, /process only tuples in the returned page/);
  assert.match(researcherAgent, /extension controller starts bounded batches in fresh chats/);
  assert.match(researcherAgent, /include its `Batch ID` as `researchBatchId`/);
  assert.match(researcherAgent, /Skip a tuple only when its saved coverage status is `supported` or `unsupported`/);
  assert.match(researcherAgent, /Submit one `coverageAssessments` entry for every tuple actually examined/);
  assert.match(researcherAgent, /use at least three distinct avenues per model/);
  assert.match(researcherAgent, /Do not label an unsearched tuple unsupported/);
  assert.match(researcherAgent, /batches of at most 100 items per array/);
  assert.match(researcherAgent, /Never claim completion while `progress\.complete` is false/);

  assert.ok(manifest.contributes.chatAgents.some((agent) =>
    agent.path === "./agents/ModelCapabilityResearcher.agent.md"
      && agent.when === "!aroMgmt.agentDisabled.ModelCapabilityResearcher",
  ));
  assert.ok(manifest.contributes.languageModelTools.some((tool) =>
    tool.name === "aroGetModelCapabilityResearchContext",
  ));
  const applyTool = manifest.contributes.languageModelTools.find((tool) =>
    tool.name === "aroApplyModelCapabilityResearch",
  );
  assert.ok(applyTool);
  assert.equal(applyTool.inputSchema.additionalProperties, false);
  assert.equal(
    applyTool.inputSchema.properties.proposals.items.properties.sources.items
      .additionalProperties,
    false,
  );
  assert.equal(applyTool.inputSchema.properties.rankingAssessments.maxItems, 100);
  assert.equal(applyTool.inputSchema.properties.coverageAssessments.maxItems, 100);
  assert.equal(applyTool.inputSchema.properties.researchBatchId.type, "string");
  assert.equal(applyTool.inputSchema.properties.proposals.minItems, 0);
  assert.equal(
    applyTool.inputSchema.properties.rankingAssessments.items.properties.ranking.oneOf[0].type,
    "null",
  );
  const contextTool = manifest.contributes.languageModelTools.find((tool) =>
    tool.name === "aroGetModelCapabilityResearchContext",
  );
  assert.equal(contextTool.inputSchema.properties.limit.maximum, 100);
  assert.equal(contextTool.inputSchema.properties.vendor.maxLength, 300);
});
