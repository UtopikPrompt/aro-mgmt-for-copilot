import assert from "node:assert/strict";
import test from "node:test";
import { readFile } from "node:fs/promises";

const docs = new URL("../docs/", import.meta.url);

async function readDoc(name) {
  return readFile(new URL(name, docs), "utf8");
}

function jsonExamples(markdown) {
  return [...markdown.matchAll(/```json\r?\n([\s\S]*?)\r?\n```/g)].map((match) =>
    JSON.parse(match[1]),
  );
}

function assertEnvelope(record) {
  assert.match(record.contractVersion, /^\d+\.\d+\.\d+$/);
  assert.equal(typeof record.tenantId, "string");
  assert.ok(record.tenantId.length > 0);
  assert.equal(typeof record.workspaceId, "string");
  assert.ok(record.workspaceId.length > 0);
}

function assertCorrelatedEnvelope(record) {
  assertEnvelope(record);
  assert.equal(typeof record.actorId, "string");
  assert.ok(record.actorId.length > 0);
  assert.equal(typeof record.actorRole, "string");
  assert.ok(record.actorRole.length > 0);
  assert.equal(typeof record.requestId, "string");
  assert.ok(record.requestId.length > 0);
}

test("Phase 1 authority contract preserves Management and Evolution domains", async () => {
  const markdown = await readDoc("aro-evolution-authority-contract.md");
  assert.match(markdown, /\*\*Contract status:\*\* Phase 1 contract-only/);
  assert.match(markdown, /Routing and dispatch \| Aro Management/);
  assert.match(markdown, /Evolution dispatching workers or changing routing directly/);
  assert.match(markdown, /Activation and rollback \| Aro Management/);
  assert.match(markdown, /Evolution activating or rolling back live behavior/);
  assert.match(markdown, /Runtime identity \| Aro Management/);
  assert.match(markdown, /Knowledge exchange \| Aro Evolution/);
  assert.match(markdown, /Credentials, fine-tuning artifacts, and memory content are excluded/);
  assert.match(markdown, /Management may not create a proposal or own its approval-state transition/);
  assert.match(markdown, /Evolution.*record.*approval decision[\s\S]*never.*grant/i);
});

test("Phase 1 plan records explicit human attribution without identity-proof fabrication", async () => {
  const plan = await readDoc("self-improvement-implementation-plan.md");
  assert.match(plan, /actorId["\s:]+@SteeveGL/);
  assert.match(plan, /"identityProofStatus": "not-provided"/);
  assert.match(plan, /"activationApproval": false/);
  assert.match(plan, /contract implementation exit only/);
  assert.match(plan, /commit, push, publication, live routing, activation,/);
  assert.match(plan, /docs\/phase-1-evidence\.md/);
});

test("integration contract examples have the required envelope shape", async () => {
  const markdown = await readDoc("aro-evolution-integration-contract.md");
  const examples = jsonExamples(markdown);
  assert.equal(examples.length, 2);
  for (const record of examples) {
    assertCorrelatedEnvelope(record);
  }

  assert.equal(examples[0].actorId, "user-123");
  assert.equal(examples[0].actorRole, "contract-author");
  assert.equal(examples[0].payload.constructor, Object);

  assert.equal(examples[1].actorId, "management-router-001");
  assert.equal(examples[1].actorRole, "management-routing");
  assert.equal(examples[1].status, "selected");
  assert.equal(examples[1].fallbackUsed, false);
  assert.equal(examples[1].judgeRequired, true);
  assert.match(markdown, /\| Memory record \| Evolution \| Management \|/);
  assert.match(markdown, /\| Knowledge record \| Evolution \| Management \|/);
  assert.match(markdown, /\| Fine-tuning record \| Evolution \| Management \|/);
  assert.match(markdown, /\| MCP credential reference \| Evolution \| Management \|/);
});

test("core contract examples use valid states and tenant boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");
  const examples = jsonExamples(markdown);
  assert.equal(examples.length, 14);
  for (const record of examples) {
    assertCorrelatedEnvelope(record);
  }

  assert.ok(["draft", "validated", "superseded", "expired", "rejected"].includes(examples[0].state));
  assert.equal(examples[0].source, "evolution");
  assert.equal(examples[0].actorRole, "evolution-producer");
  assert.equal(examples[0].requestId, "proposal-request-001");
  assert.match(examples[0].diffRef, /^audit:/);

  assert.equal(examples[1].state, "approved");
  assert.equal(examples[1].requestId, "approval-request-001");
  assert.equal(examples[1].actorRole, "release-owner");

  assert.equal(examples[3].state, "signed");
  assert.equal(examples[3].previousSnapshotId, "snapshot-000");
  assertCorrelatedEnvelope(examples[3].activationRequest);
  assert.equal(examples[3].activationRequest.requestId, "activation-001");
  assert.equal(examples[3].activationRequest.state, "pending");

  assert.equal(examples[4].judgeId, "quality-journal");
  assert.equal(examples[4].state, "accepted");

  const explicitApproval = examples.find((record) => record.approvalId === "approval-phase1-20261220");
  assert.ok(explicitApproval);
  assert.equal(explicitApproval.actorId, "@SteeveGL");
  assert.equal(explicitApproval.actorRole, "human-approver");
  assert.equal(explicitApproval.state, "approved");
  assert.equal(explicitApproval.identityProofRef, null);
  assert.equal(explicitApproval.identityProofStatus, "not-provided");
  assert.equal(explicitApproval.implementationApproval, true);
  assert.equal(explicitApproval.activationApproval, false);

  for (const recordName of [
    "Runtime identity",
    "Routing outcome",
    "Rollback record",
    "Memory",
    "Knowledge",
    "Fine-tuning candidate",
    "MCP credential reference",
  ]) {
    assert.match(markdown, new RegExp(`\\| ${recordName} \\|`));
  }

  assert.equal(examples.find((record) => record.memoryId)?.contentExcluded, true);
  assert.equal(examples.find((record) => record.knowledgeId)?.rawSourceExcluded, true);
  assert.equal(examples.find((record) => record.candidateId)?.liveMutation, false);
  assert.equal(examples.find((record) => record.mcpCredentialId)?.secretValueExcluded, true);
});

test("proposal and approval transitions enforce authority boundaries", async () => {
  const markdown = await readDoc("aro-evolution-core-contracts.md");

  assert.match(markdown, /draft --> validated/);
  assert.match(markdown, /pending --> approved/);
  assert.match(markdown, /approved --> expired/);
  assert.match(markdown, /Proposal creation and approval-state transitions belong exclusively to\s+Evolution/);
  assert.match(markdown, /Management may not create a proposal or own its approval-state transitions/);
  assert.match(markdown, /Evolution records the exact external human decision but never grants that/);
  assert.match(markdown, /Management owns digest-bound validated live application and restore[\s\S]*evidence/);
});

test("Evolution remains unavailable and cannot dispatch or activate", async () => {
  const failure = await readDoc("aro-evolution-failure-compatibility.md");
  const authority = await readDoc("aro-evolution-authority-contract.md");

  assert.match(failure, /Evolution unavailable/);
  assert.match(failure, /Continue existing routing and approved fallback/);
  assert.match(failure, /Evolution failure cannot dispatch workers or activate, promote, or roll back live state/);
  assert.match(authority, /Evolution dispatching workers or changing routing directly/);
});

test("failure compatibility contract is fail-safe and supports unavailable Evolution", async () => {
  const markdown = await readDoc("aro-evolution-failure-compatibility.md");
  assert.match(markdown, /Evolution unavailable/);
  assert.match(markdown, /Continue existing routing and approved fallback/);
  assert.match(markdown, /Missing snapshot or checksum/);
  assert.match(markdown, /Evolution failure cannot dispatch workers or activate, promote, or roll back live state/);
  assert.match(markdown, /Unsupported major versions fail closed/);
});

test("Phase 2 foundations preserve Evolution-disabled routing and consequential Judge gates", async () => {
  const plan = await readDoc("self-improvement-implementation-plan.md");
  const aro = await readFile(new URL("../agents/Aro.agent.md", docs), "utf8");
  const preflight = await readFile(new URL("../agents/PreflightJudge.agent.md", docs), "utf8");
  const quality = await readFile(new URL("../agents/QualityJudge.agent.md", docs), "utf8");
  const packageJson = JSON.parse(await readFile(new URL("../package.json", docs), "utf8"));
  const tools = packageJson.contributes.languageModelTools;
  const routing = tools.find((tool) => tool.name === "aroRecordRoutingOutcome");
  const judgeContext = tools.find((tool) => tool.name === "aroBeginJudgeContext");
  const judgeVerdict = tools.find((tool) => tool.name === "aroRecordJudgeVerdict");
  const catalogResources = tools.find((tool) => tool.name === "aroGetCatalogResources");

  assert.match(plan, /Evolution remains disabled and out of scope/);
  assert.match(aro, /Aro must never delegate work to itself/);
  assert.match(aro, /It must not substitute consistency checks for specialist or Judge gates/);
  assert.match(preflight, /Do not edit files, execute[\s\S]*state[\s\S]*delegate work/);
  assert.match(quality, /Do not edit files, execute[\s\S]*state[\s\S]*delegate work/);
  assert.match(aro, /When neither specialist nor the required phase-specific judge is available/);
  assert.match(aro, /mai-code-2-flash/);
  assert.match(aro, /A routing or Judge outcome recorded/);
  assert.ok(routing);
  assert.ok(routing.inputSchema.required.includes("requestId"));
  assert.equal(routing.inputSchema.additionalProperties, false);
  assert.ok(judgeContext);
  assert.ok(judgeContext.inputSchema.required.includes("requestId"));
  assert.ok(judgeVerdict);
  assert.ok(["requestId", "reviewPhase", "verdict"].every((field) =>
    judgeVerdict.inputSchema.required.includes(field)));
  assert.equal(judgeVerdict.inputSchema.additionalProperties, false);
  assert.ok(catalogResources);
  assert.equal(catalogResources.inputSchema.additionalProperties, false);
  assert.equal(catalogResources.inputSchema.properties.topK.maximum, 10);
  assert.equal(catalogResources.inputSchema.properties.topK.default, 5);
  assert.deepEqual(catalogResources.inputSchema.properties.resourceType.enum, ["specialist", "skill"]);
});
