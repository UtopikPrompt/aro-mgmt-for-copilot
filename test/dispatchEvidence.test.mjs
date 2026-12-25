import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import Module, { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const { QUALITY_EVIDENCE_KEY } = require("../src/qualityEvidence.js");

// Stands in for any VS Code API the coordinator does not depend on.
function inert(overrides = {}) {
  const children = new Map(Object.entries(overrides));
  return new Proxy(function stub() {}, {
    get(target, key) {
      if (key === "then") return undefined;
      if (key === Symbol.toPrimitive) return () => "";
      if (key === Symbol.iterator) return Array.prototype[Symbol.iterator].bind([]);
      if (!children.has(key)) children.set(key, inert());
      return children.get(key);
    },
    apply: () => inert(),
    construct: () => inert(),
  });
}

function memento() {
  const values = new Map();
  return {
    get: (key, fallback) => (values.has(key) ? structuredClone(values.get(key)) : fallback),
    update: async (key, value) => {
      if (value === undefined) values.delete(key);
      else values.set(key, structuredClone(value));
    },
    keys: () => [...values.keys()],
    setKeysForSync: () => {},
  };
}

async function activateCoordinator() {
  const tools = new Map();
  const models = [["cheap", 1], ["costly", 9]].map(([id, price]) => ({
    vendor: "provider", id, name: id, family: id, inputCost: price, outputCost: price,
  }));
  const extension = {
    id: `${manifest.publisher}.${manifest.name}`,
    extensionPath: root,
    packageJSON: manifest,
  };
  const vscode = inert({
    lm: inert({
      registerTool: (name, provider) => {
        tools.set(name, provider);
        return { dispose() {} };
      },
      selectChatModels: async () => models,
    }),
    extensions: inert({ all: [extension], getExtension: () => extension }),
    workspace: inert({
      workspaceFolders: undefined,
      getConfiguration: () => inert({
        get: (_key, fallback) => fallback,
        inspect: () => ({}),
      }),
    }),
    LanguageModelTextPart: class { constructor(value) { this.value = value; } },
    LanguageModelToolResult: class { constructor(content) { this.content = content; } },
  });
  const load = Module._load;
  Module._load = function (request, ...rest) {
    return request === "vscode" ? vscode : load.call(this, request, ...rest);
  };
  const context = {
    extensionPath: root,
    extensionUri: inert(),
    extension,
    globalState: memento(),
    workspaceState: memento(),
    subscriptions: [],
  };
  try {
    await require("../src/extension.js").activate(context);
  } finally {
    Module._load = load;
  }
  const invoke = async (name, input) => {
    const result = await tools.get(name).invoke({ input });
    return JSON.parse(result.content[0].value);
  };
  return { context, invoke };
}

test("dispatch complexity and final quality become evidence that needs user confirmation", async () => {
  const { context, invoke } = await activateCoordinator();
  const complexity = {
    scope: 4, dependencies: 4, uncertainty: 4, consequences: 4, verification: 4,
    confidence: 0.9,
  };
  const worker = {
    candidateAgentId: "GeneralCodingSpecialist",
    candidateAgentName: "Aro · General Coding Specialist",
    domain: "Code",
    complexity,
    requiredTools: ["read"],
  };
  const judge = {
    candidateAgentId: "QualityJudge",
    candidateAgentName: "Aro · Quality Judge",
    domain: "General",
    complexity,
    requiredTools: ["read"],
  };
  const preflight = {
    candidateAgentId: "PreflightJudge",
    candidateAgentName: "Aro · Preflight Judge",
    domain: "General",
    complexity,
    requiredTools: ["read"],
  };
  const plan = { planId: "plan-1", planFingerprint: "a".repeat(64) };
  const workerResultHash = "b".repeat(64);
  const returned = {
    invocationReturnAttestation: "coordinator-attested", workerResultHash,
  };

  const missing = await invoke("aroPrepareDispatch",
    { ...worker, complexity: undefined, dispatchKey: "none", purpose: "planning" });
  assert.equal(missing.status, "blocked");

  const planning = await invoke("aroPrepareDispatch",
    { ...worker, dispatchKey: "plan", purpose: "planning" });
  assert.equal(planning.status, "ready", JSON.stringify(planning));
  assert.match(planning.routeFingerprint, /^[a-f0-9]{64}$/);
  assert.equal(planning.modelIdentityEvidence.resolved, null);

  const review = await invoke("aroPrepareDispatch", {
    ...preflight, ...plan, dispatchKey: "preflight", purpose: "preflight",
    reviewPhase: "preflight",
  });
  assert.equal(review.status, "ready", JSON.stringify(review));
  const approval = await invoke("aroCompleteDispatch", {
    ...returned, ...plan, requestId: review.requestId, type: "judge",
    reviewPhase: "preflight", verdict: "approved", confidence: "high",
    judgedAgentId: worker.candidateAgentId,
    judgedAgentName: worker.candidateAgentName,
    approvedWorkerAgentId: worker.candidateAgentId,
    approvedWorkerAgentName: worker.candidateAgentName,
    approvedModelRouteFingerprint: planning.routeFingerprint,
  });
  assert.equal(approval.status, "recorded", JSON.stringify(approval));

  const execution = await invoke("aroPrepareDispatch", {
    ...worker, ...plan, dispatchKey: "execute", purpose: "execution",
    preflightApprovalRequestId: review.requestId,
  });
  assert.equal(execution.status, "ready", JSON.stringify(execution));
  assert.equal(execution.routeFingerprint, planning.routeFingerprint);

  const rejected = await invoke("aroCompleteDispatch", {
    ...returned, requestId: execution.requestId, type: "routing", outcome: "approved",
    validatedOutcomeScore: 101, validatedOutcomeConfidence: 0.9,
  });
  assert.equal(rejected.reason, "invalid-quality-score");
  const completion = await invoke("aroCompleteDispatch", {
    ...returned, requestId: execution.requestId, type: "routing", outcome: "approved",
    validatedOutcomeScore: 70, validatedOutcomeConfidence: 0.9,
  });
  assert.equal(completion.status, "recorded", JSON.stringify(completion));

  const finalReview = await invoke("aroPrepareDispatch", {
    ...judge, dispatchKey: "final", purpose: "final", reviewPhase: "final",
    workerCompletionRequestId: execution.requestId, workerResultHash,
  });
  assert.equal(finalReview.status, "ready", JSON.stringify(finalReview));
  const verdict = await invoke("aroCompleteDispatch", {
    ...returned, requestId: finalReview.requestId, type: "judge", reviewPhase: "final",
    verdict: "approved", confidence: "high", quality: 90, qualityConfidence: 0.8,
    judgedAgentId: worker.candidateAgentId,
    judgedAgentName: worker.candidateAgentName,
  });
  assert.equal(verdict.status, "recorded", JSON.stringify(verdict));

  const stored = context.globalState.get(QUALITY_EVIDENCE_KEY);
  assert.equal(stored.observations.length, 1);
  const [observation] = stored.observations;
  assert.equal(observation.routeFingerprint, planning.routeFingerprint);
  assert.deepEqual(observation.complexity, complexity);
  assert.deepEqual(observation.judge, { quality: 90, confidence: 0.8 });
  assert.deepEqual(observation.specialist, { quality: 70, confidence: 0.9 });
  assert.equal(observation.confirmed, null);
  assert.equal(observation.runtimeResolved, null);
});
