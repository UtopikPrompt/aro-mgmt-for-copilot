import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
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

test("Aro routes directly to exposed specialists without an advisor stage", () => {
  assert.match(aroAgent, /Every domain question is delegated/);
  assert.match(aroAgent, /Choose the most\s+specific suitable exposed specialist/);
  assert.doesNotMatch(aroAgent, /\badvisors?\b/i);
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

test("Aro routes task policy by canonical domain and keeps runtime retries gated", () => {
  assert.match(aroAgent, /Do not delegate metadata\s+lookups to a\s+helper or hand\s+a helper saved or truncated file artifacts/);
  assert.match(
    aroAgent,
    /Select a worker only from the agents\s+currently exposed by the runtime, using their runtime descriptions/,
  );
  assert.match(aroAgent, /The catalog is metadata, not proof of runtime exposure/);
  assert.match(aroAgent, /Continue routing only to the already-selected suitable agent\s+exposed by the\s+runtime/);
  assert.match(aroAgent, /If no exposed subagent fits,\s+say so and stop/);
  assert.match(aroAgent, /classify its canonical task domain and difficulty/);
  assert.match(aroAgent, /policy resolution is about the task, not the selected\s+agent's name, catalog alias, or exact catalog match/);
  assert.match(aroAgent, /effective candidate list in order/);
  assert.match(aroAgent, /Exact model\s+identity is the `\{vendor, id\}` pair/);
  assert.match(aroAgent, /Alternatives are only those explicitly present in the\s+effective policy candidate list/);
  assert.doesNotMatch(aroAgent, /When the selected agent has a unique exact-name catalog match/);
  assert.match(aroAgent, /pass\s+its exact `modelArgument` as the `model` argument to the `agent` tool/);
  assert.match(aroAgent, /do not\s+reconstruct the argument from identity fields/);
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
    aroAgent,
    /Do not automatically retry or\s+re-invoke a worker after natural-language errors or any delegation error/,
  );
  assert.match(aroAgent, /Retry integration remains blocked until the\s+host provides verified typed failure and resolved `\{vendor, id\}` signals/);
  assert.match(aroAgent, /Do not claim the requested model resolved/);
  assert.match(aroAgent, /Do not call\s+`aroRecordModelAvailabilityObservation` based on a worker error/);
  assert.match(aroAgent, /Quarantined availability\s+candidates are excluded while\s+quarantined/);

  const policyTool = manifest.contributes.languageModelTools.find(
    (tool) => tool.name === "aroGetModelPolicy",
  );
  assert.ok(policyTool);
  assert.match(policyTool.modelDescription, /canonical task domain and difficulty/);
  assert.match(policyTool.modelDescription, /Workspace candidate lists replace Global lists/);
  assert.match(policyTool.modelDescription, /exact \{vendor,id\} pair/);
  assert.match(policyTool.modelDescription, /runtime retries are not implemented/i);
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
  assert.match(researcherAgent, /Before any web search, enumerate the model\/vendor\/domain\/difficulty combinations/);
  assert.match(researcherAgent, /Exclude every tuple already present in the existing declarations, matching exact model ID and vendor ID/);
  assert.match(researcherAgent, /If there are no undeclared combinations[\s\S]*?do not search or call the apply tool/);
  assert.match(researcherAgent, /Search the public web only for the remaining undeclared combinations/);
  assert.match(researcherAgent, /at least one fetched official page and one fetched independent page/);
  assert.match(researcherAgent, /appends additions[\s\S]*?does not overwrite or remove declarations/);
  assert.match(researcherAgent, /If search\/fetch tools are unavailable[\s\S]*?do not call the apply tool/);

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
});
