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

test("Aro only overrides a worker model with an eligible policy result", () => {
  assert.match(aroAgent, /in Aro's\s+parent context\s+before each\s+actual worker invocation/);
  assert.match(aroAgent, /Do not delegate metadata\s+lookups to a\s+helper or hand\s+a helper saved or truncated file artifacts/);
  assert.match(
    aroAgent,
    /Select a worker only from the agents\s+currently exposed by the runtime, using their runtime descriptions/,
  );
  assert.match(aroAgent, /The catalog is metadata, not proof of runtime exposure/);
  assert.match(
    aroAgent,
    /when catalog metadata is needed, call\s+`UtopikPrompt\.aro-mgmt-for-copilot\/aroGetAgentCatalog` with the already-selected\s+agent's exact exposed runtime name as the `name` selector/,
  );
  assert.match(aroAgent, /Runtime agent IDs may be opaque and must not be used for this lookup/);
  assert.match(aroAgent, /The name match is exact and case-sensitive/);
  assert.match(
    aroAgent,
    /If the catalog tool does not accept the required `name` selector, do not call it\s+without a selector as a fallback and do not ask the user to choose/,
  );
  assert.match(
    aroAgent,
    /do not guess, fuzzy-match, or retry\s+a lookup/,
  );
  assert.match(aroAgent, /Do not rely\s+on an earlier lookup/);
  assert.match(
    aroAgent,
    /If the result is missing, marked ambiguous, or has no model-policy\s+domain,[\s\S]*?skip the worker-specific model-policy\s+lookup and omit the `model` argument/,
  );
  assert.match(aroAgent, /Continue routing only to the already-selected suitable agent exposed by the\s+runtime/);
  assert.match(aroAgent, /If no suitable\s+agent is exposed, stop rather than substituting an\s+unverified agent/);
  assert.match(
    aroAgent,
    /When the selected agent has a unique exact-name catalog match with a\s+model-policy domain, call\s+`UtopikPrompt\.aro-mgmt-for-copilot\/aroGetModelPolicy` with that exact domain and\s+the scoped call's difficulty before invoking the agent/,
  );
  assert.match(aroAgent, /Pass that exact `modelArgument` as\s+the `model` argument to the `agent` tool/);
  assert.match(aroAgent, /do not omit it,\s+substitute another\s+model/);
  assert.match(aroAgent, /Use the policy result's\s+canonical\s+`domain` when recording the routing outcome/);
  assert.match(
    aroAgent,
    /If `explicitAssignmentUnavailable` is true, treat that result as terminal:[\s\S]*?do not\s+invoke the worker without a model,[\s\S]*?do not substitute another model, and do not\s+retry/,
  );
  assert.match(
    aroAgent,
    /no policy\s+result or the policy returns no eligible model for an ordinary reason[\s\S]*?omit the `model` argument\s+and let VS Code use the currently selected Chat model/,
  );
  assert.match(
    aroAgent,
    /There is no verified contract that a delegation error occurred before dispatch\.[\s\S]*?Do not automatically retry or re-invoke a worker after any delegation error/,
  );
  assert.match(
    aroAgent,
    /Do not claim a resolved\s+or applied model unless it has been independently verified/,
  );
  assert.match(aroAgent, /Never revive a model from\s+Aro's prior\s+configuration/);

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
