import test from "node:test";
import assert from "node:assert/strict";
import {
  mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import Module, { createRequire } from "node:module";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const root = fileURLToPath(new URL("..", import.meta.url));
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const { QUALITY_EVIDENCE_KEY } = require("../dist/host/quality-evidence.cjs");
const {
  CANONICAL_ARO_BUNDLE_AGENT_IDS,
  deduplicateAgentIdentities,
  evaluateCompetitiveCandidateGate,
  getLiveRuntimeAgentInventory,
  isApprovedDispatchAliasMatch,
  normalizeDispatchPrepareInput,
  resolveExactAgentIdentity,
} = require("../dist/host/agent-manager.cjs");
const { ROUTING_HISTORY_KEY } = require("../dist/host/agent-manager.cjs");

// Stands in for any VS Code API the coordinator does not depend on.
function inert(overrides = {}) {
  const children = new Map(Object.entries(overrides));
  const stableKeys = [
    "window", "env", "commands", "Uri", "ViewColumn", "extensions", "workspace",
    "lm", "LanguageModelTextPart", "LanguageModelToolResult", "ExtensionMode",
    "EventEmitter", "TreeItem", "TreeItemCollapsibleState", "StatusBarAlignment",
    "CancellationTokenSource", "CancellationToken",
    "prototype", "name", "length", "arguments", "caller", "constructor",
  ];
  return new Proxy(function stub() {}, {
    ownKeys() {
      return [...stableKeys, ...[...children.keys()].filter((key) => !stableKeys.includes(key))];
    },
    getOwnPropertyDescriptor(target, key) {
      if (["prototype", "name", "length", "arguments", "caller", "constructor"].includes(key)) {
        return Object.getOwnPropertyDescriptor(target, key);
      }
      if (stableKeys.includes(key) || children.has(key)) {
        return { enumerable: true, configurable: true };
      }
      return undefined;
    },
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

const DEFAULT_RUNTIME_AGENTS = Object.freeze([
  ["vscode-agent-generalist", "Aro · Generalist"],
  ["vscode-agent-preflight-judge", "Aro · Preflight Judge"],
  ["vscode-agent-quality-judge", "Aro · Quality Judge"],
  ["vscode-agent-no-domain-worker", "Aro · No Domain Worker"],
  ["vscode-agent-domain-mismatch-worker", "Aro · Domain Mismatch Worker"],
  ["vscode-agent-project-assessment-expert", "Aro · Project Assessment Expert"],
  ["vscode-agent-context-and-schema-auditor", "Aro · Context and Schema Auditor"],
  ["vscode-agent-specification-reviewer", "Aro · Specification and Code Reviewer"],
]);

test("live agent inventory parsing reads opaque choices from every tool schema", () => {
  const inventory = getLiveRuntimeAgentInventory({
    lm: {
      tools: [{
        name: "delegate-worker",
        description: "Choose a worker route.",
        inputSchema: {
          properties: {
            worker: {
              oneOf: [
                { const: "vscode-agent-generalist", title: "Aro · Generalist" },
                { const: "vscode-agent-reviewer", title: "Specification and Code Reviewer" },
              ],
            },
          },
        },
      }],
    },
  });
  assert.equal(inventory.available, true);
  assert.deepEqual(inventory.agents, [
    { runtimeAgentId: "vscode-agent-generalist", runtimeAgentName: "Aro · Generalist", exposed: true },
    { runtimeAgentId: "vscode-agent-reviewer", runtimeAgentName: "Specification and Code Reviewer", exposed: true },
  ]);
});

async function activateCoordinator({
  extraExtensions = [],
  workspaceFolders = undefined,
  runtimeAgents = DEFAULT_RUNTIME_AGENTS,
  inventoryModels,
  hostInvocationHandler,
} = {}) {
  const tools = new Map();
  const hostToolInvocations = [];
  let modelInventorySelections = 0;
  const models = inventoryModels ?? [["cheap", 1], ["costly", 9]]
    .map(([id, price]) => ({
      vendor: "provider", id, name: id, family: id, inputCost: price, outputCost: price,
    }));
  const extension = {
    id: `${manifest.publisher}.${manifest.name}`,
    extensionPath: root,
    packageJSON: manifest,
    isActive: true,
  };
  const runtimeAgentTool = {
    name: "agent",
    description: "Invoke a live agent selected from the current host registry.",
    inputSchema: {
      type: "object",
      properties: {
        agentId: {
          oneOf: runtimeAgents.map(([runtimeAgentId, runtimeAgentName]) => ({
            const: runtimeAgentId,
            title: runtimeAgentName,
          })),
        },
      },
    },
  };
  const runSubagentTool = {
    name: "runSubagent",
    description: "Invoke a host-exposed agent.",
    inputSchema: {
      type: "object",
      properties: {
        prompt: { type: "string" },
        description: { type: "string" },
        agentName: { type: "string" },
        model: { type: "string" },
      },
      required: ["prompt", "description"],
    },
  };
  const vscode = inert({
    lm: inert({
      tools: [runtimeAgentTool, runSubagentTool],
      registerTool: (name, provider) => {
        tools.set(name, provider);
        return { dispose() {} };
      },
      invokeTool: async (name, options) => {
        hostToolInvocations.push({ name, input: structuredClone(options.input) });
        if (typeof hostInvocationHandler === "function") {
          return hostInvocationHandler(name, options);
        }
        return new vscode.LanguageModelToolResult([
          new vscode.LanguageModelTextPart(`host-result:${options.input.agentName}`),
        ]);
      },
      selectChatModels: async () => {
        modelInventorySelections += 1;
        return models;
      },
    }),
    extensions: inert({
      all: [extension, ...extraExtensions],
      getExtension: (id) => id === extension.id ? extension : undefined,
    }),
    workspace: inert({
      workspaceFolders,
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
    const extensionModulePath = require.resolve("../dist/extension.js");
    delete require.cache[extensionModulePath];
    await require(extensionModulePath).activate(context);
  } finally {
    Module._load = load;
  }
  const invoke = async (name, input) => {
    const result = await tools.get(name).invoke({ input });
    return JSON.parse(result.content[0].value);
  };
  const invokeRaw = async (name, input) => tools.get(name).invoke({ input });
  const invokePrepared = async (requestId) => invokeRaw(
    "aroInvokePreparedDispatch",
    { requestId, prompt: "Perform the prepared bounded assignment.", description: "Run prepared assignment" },
  );
  return {
    context,
    invoke,
    invokeRaw,
    invokePrepared,
    getHostToolInvocations: () => structuredClone(hostToolInvocations),
    getModelInventorySelections: () => modelInventorySelections,
  };
}

test("activation refreshes the VS Code model inventory", async () => {
  const coordinator = await activateCoordinator();
  assert.equal(coordinator.getModelInventorySelections(), 1);
});

test("live model inventory normalizes Copilot vendors and selects qualified model names", async () => {
  const coordinator = await activateCoordinator({
    inventoryModels: [
      {
        vendor: "Copilot",
        id: "claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        inputCost: 1,
        outputCost: 2,
      },
      {
        vendor: "Copilot",
        id: "gpt-6-luna",
        name: "GPT 6 Luna",
        inputCost: 8,
        outputCost: 10,
      },
    ],
  });
  await new Promise((resolve) => setImmediate(resolve));
  const prepared = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 20, dependencies: 18, uncertainty: 20,
      consequences: 20, verification: 19, confidence: 0.95,
    },
    requiredTools: [],
    dispatchKey: "rp21-live-inventory",
    purpose: "planning",
  });
  assert.equal(prepared.status, "ready", JSON.stringify(prepared));
  assert.equal(prepared.policy.vendor, "copilot");
  assert.equal(prepared.policy.modelId, "claude-haiku-5.5");
  assert.equal(prepared.modelArgument, "Claude Haiku 5.5 (copilot)");
});

test("typed model-route pre-start failure returns exact retry exclusion and stops after exhaustion", async () => {
  const inventoryModels = [
    {
      vendor: "Copilot",
      id: "claude-haiku-5.5",
      name: "Claude Haiku 5.5",
      inputCost: 1,
      outputCost: 2,
    },
    {
      vendor: "Copilot",
      id: "gpt-6-luna",
      name: "GPT 6 Luna",
      inputCost: 8,
      outputCost: 10,
    },
  ];
  const coordinator = await activateCoordinator({
    inventoryModels,
    hostInvocationHandler: (_name, options) => {
      if (options.input.model === "Claude Haiku 5.5 (copilot)") {
        throw Object.assign(
          new Error("The requested model route could not start."),
          {
            code: "MODEL_ROUTE_PRE_START_FAILED",
            noWorkerToolExecuted: true,
            model: { vendor: "copilot", id: "claude-haiku-5.5" },
          },
        );
      }
      if (options.input.model === "GPT 6 Luna (copilot)") {
        throw Object.assign(
          new Error("The requested model route could not start."),
          {
            code: "MODEL_ROUTE_PRE_START_FAILED",
            noWorkerToolExecuted: true,
            model: { vendor: "copilot", id: "gpt-6-luna" },
          },
        );
      }
      throw new Error("Unexpected model route in RP-21 typed-failure test.");
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  const first = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 20, dependencies: 18, uncertainty: 20,
      consequences: 20, verification: 19, confidence: 0.95,
    },
    requiredTools: [],
    dispatchKey: "rp21-typed-failure-1",
    purpose: "planning",
  });
  assert.equal(first.status, "ready", JSON.stringify(first));
  assert.equal(first.modelArgument, "Claude Haiku 5.5 (copilot)");

  const failed = await coordinator.invoke("aroInvokePreparedDispatch", {
    requestId: first.requestId,
    prompt: "Evaluate the two supplied RP-21 routing cases.",
    description: "Run RP-21 routing",
  });
  assert.equal(failed.status, "blocked");
  assert.equal(failed.reason, "typed-host-pre-start-failure");
  assert.equal(failed.workerToolExecuted, false);
  assert.deepEqual(failed.excludeModels, [
    { vendor: "copilot", id: "claude-haiku-5.5" },
  ]);

  const second = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 20, dependencies: 18, uncertainty: 20,
      consequences: 20, verification: 19, confidence: 0.95,
    },
    requiredTools: [],
    dispatchKey: "rp21-typed-failure-2",
    purpose: "planning",
    excludeModels: [{ vendor: "copilot", id: "claude-haiku-5.5" }],
  });
  assert.equal(second.status, "ready", JSON.stringify(second));
  assert.equal(second.modelArgument, "GPT 6 Luna (copilot)");

  const secondFailed = await coordinator.invoke("aroInvokePreparedDispatch", {
    requestId: second.requestId,
    prompt: "Evaluate the two supplied RP-21 routing cases.",
    description: "Run RP-21 routing",
  });
  assert.equal(secondFailed.status, "blocked");
  assert.equal(secondFailed.reason, "typed-host-pre-start-failure");
  assert.deepEqual(secondFailed.excludeModels, [
    { vendor: "copilot", id: "gpt-6-luna" },
  ]);

  const exhausted = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 20, dependencies: 18, uncertainty: 20,
      consequences: 20, verification: 19, confidence: 0.95,
    },
    requiredTools: [],
    dispatchKey: "rp21-typed-failure-exhausted",
    purpose: "planning",
    excludeModels: [
      { vendor: "copilot", id: "claude-haiku-5.5" },
      { vendor: "copilot", id: "gpt-6-luna" },
    ],
  });
  assert.equal(exhausted.status, "blocked");
  assert.equal(exhausted.reason, "no-eligible-model");
});

test("plain model-unavailable host errors become typed pre-start failures", async () => {
  const coordinator = await activateCoordinator({
    inventoryModels: [
      {
        vendor: "Copilot",
        id: "claude-haiku-5.5",
        name: "Claude Haiku 5.5",
        inputCost: 1,
        outputCost: 2,
      },
    ],
    hostInvocationHandler: () => {
      throw Object.assign(
        new Error("The Claude Haiku 5.5 model route is unavailable before worker start."),
        {
          model: { vendor: "copilot", id: "claude-haiku-5.5" },
        },
      );
    },
  });
  await new Promise((resolve) => setImmediate(resolve));
  const prepared = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 20, dependencies: 18, uncertainty: 20,
      consequences: 20, verification: 19, confidence: 0.95,
    },
    requiredTools: [],
    dispatchKey: "rp21-plain-model-unavailable",
    purpose: "planning",
  });
  assert.equal(prepared.status, "ready", JSON.stringify(prepared));
  const failed = await coordinator.invoke("aroInvokePreparedDispatch", {
    requestId: prepared.requestId,
    prompt: "Evaluate RP-21.",
    description: "Run RP-21 routing",
  });
  assert.equal(failed.status, "blocked");
  assert.equal(failed.reason, "typed-host-pre-start-failure");
  assert.equal(failed.workerToolExecuted, false);
  assert.deepEqual(failed.excludeModels, [
    { vendor: "copilot", id: "claude-haiku-5.5" },
  ]);
});

test("ambiguous host invocation failures do not produce a model retry", async () => {
  const coordinator = await activateCoordinator({
    hostInvocationHandler: () => {
      throw new Error("The host subagent process failed without typed evidence.");
    },
  });
  const prepared = await coordinator.invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
    requiredTools: [],
    dispatchKey: "ambiguous-host-failure",
    purpose: "planning",
  });
  assert.equal(prepared.status, "ready", JSON.stringify(prepared));
  const failed = await coordinator.invoke("aroInvokePreparedDispatch", {
    requestId: prepared.requestId,
    prompt: "Stop on ambiguous host failure.",
    description: "Test fail-fast",
  });
  assert.equal(failed.status, "blocked");
  assert.equal(failed.reason, "host-invocation-failed");
  assert.equal(failed.excludeModels, undefined);
});

test("dispatch preparation reports complexity totals of 0 and 100", async () => {
  const { invoke } = await activateCoordinator();
  for (const [value, total] of [[0, 0], [20, 100]]) {
    const result = await invoke("aroPrepareDispatch", {
      candidateAgentId: "Generalist",
      candidateAgentName: "Aro · Generalist",
      domain: "Code",
      complexity: {
        scope: value,
        dependencies: value,
        uncertainty: value,
        consequences: value,
        verification: value,
        confidence: 0.9,
      },
      requiredTools: [],
      dispatchKey: `complexity-total-${total}`,
      purpose: "planning",
    });
    assert.equal(result.status, "ready");
    assert.equal(result.complexityTotal, total);
    assert.deepEqual(result.complexity, {
      scope: value,
      dependencies: value,
      uncertainty: value,
      consequences: value,
      verification: value,
      confidence: 0.9,
    });
  }
});

test("competitive planning applies the live candidate gate for every competitive dispatch", async () => {
  const { invoke } = await activateCoordinator({
    runtimeAgents: [
      ["vscode-agent-generalist", "Aro · Generalist"],
    ],
  });
  const result = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity: {
      scope: 2,
      dependencies: 1,
      uncertainty: 1,
      consequences: 1,
      verification: 2,
      confidence: 0.8,
    },
    requiredTools: [],
    dispatchKey: "competitive-generalist-only-normal-plan",
    purpose: "planning",
    planningMode: "competitive",
    planId: "ordinary-competitive-plan",
    planFingerprint: "a".repeat(64),
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.reason, "competitive-exposure-gate-failed");
  assert.equal(result.reasonDetails, "fewer-than-two-distinct-exposed-candidates");
});

test("RP-02 accepts the bundled reviewer and Generalist as two distinct live competitors", async () => {
  const { invoke } = await activateCoordinator({
    runtimeAgents: [
      ["vscode-agent-generalist", "Aro · Generalist"],
      ["vscode-agent-specification-reviewer", "Aro · Specification and Code Reviewer"],
    ],
  });
  const result = await invoke("aroPrepareDispatch", {
    candidateAgentId: "SpecificationAndCodeReviewer",
    candidateAgentName: "Aro · Specification and Code Reviewer",
    domain: "Code",
    complexity: {
      scope: 5,
      dependencies: 4,
      uncertainty: 5,
      consequences: 4,
      verification: 5,
      confidence: 0.9,
    },
    requiredTools: ["read", "search"],
    dispatchKey: "rp02-bundled-distinct-competitors",
    purpose: "planning",
    planningMode: "competitive",
    planId: "rp02-catalog-validation-plan",
    planFingerprint: "b".repeat(64),
  });
  assert.equal(result.status, "ready", JSON.stringify(result));
  assert.equal(result.planningMode, "competitive");
  assert.equal(result.catalog.agents[0].id, "SpecificationAndCodeReviewer");
  assert.equal(result.catalog.agents[0].canonicalName, "Aro · Specification and Code Reviewer");
});

test("catalog bundle candidates stay unverified and opaque Aro claims are fail-closed", async () => {
  const { invoke } = await activateCoordinator();
  const complexity = {
    scope: 2, dependencies: 1, uncertainty: 1,
    consequences: 1, verification: 2, confidence: 0.8,
  };
  const canonical = await invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity,
    requiredTools: [],
    dispatchKey: "bundled-generalist-unverified",
    purpose: "planning",
  });
  assert.equal(canonical.status, "ready");
  assert.deepEqual(canonical.complexity, complexity);
  assert.equal(canonical.complexityTotal, 7);
  assert.equal(canonical.catalog.agents[0].runtimeExposed, true);
  assert.equal(canonical.catalog.agents[0].runtimeExposureState, "exposed");
  assert.equal(
    canonical.catalog.agents[0].runtimeExposureEvidence.source,
    "language-model-agent-tool-schema",
  );

  const aroOnlyClaim = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity,
    requiredTools: [],
    dispatchKey: "bundled-generalist-aro-only",
    purpose: "planning",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "aro-exposure-claim",
    },
  });
  assert.equal(aroOnlyClaim.status, "blocked");
  assert.equal(aroOnlyClaim.reason, "candidate-runtime-attestation-invalid");
  assert.equal(Object.hasOwn(aroOnlyClaim, "complexity"), false);
  assert.equal(Object.hasOwn(aroOnlyClaim, "complexityTotal"), false);
  assert.equal(aroOnlyClaim.candidate.name, "Aro · Generalist");
  assert.equal(aroOnlyClaim.observedExposureCount, 4);
  assert.match(aroOnlyClaim.nextAction, /exact host-exposed opaque ID/);
});

test("RP-01 canonical fallback normalizes planning defaults and exact live specialists stay exact", async () => {
  const minimalFallback = normalizeDispatchPrepareInput({
    dispatchKey: "rp01-minimal-canonical-fallback",
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
  });
  assert.equal(minimalFallback.purpose, "planning");
  assert.equal(minimalFallback.planningMode, "single");
  assert.deepEqual(minimalFallback.requiredTools, []);
  const notApplicablePhase = normalizeDispatchPrepareInput({
    dispatchKey: "rp01-canonical-fallback-not-applicable",
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
    requiredTools: [],
    purpose: "planning",
    planningMode: "single",
    reviewPhase: "not-applicable",
  });
  assert.equal(notApplicablePhase?.purpose, "planning");
  assert.equal(notApplicablePhase?.reviewPhase, undefined);

  const live = await activateCoordinator({
    runtimeAgents: [
      ["vscode-agent-specification-reviewer", "Aro · Specification and Code Reviewer"],
    ],
  });
  const specialist = await live.invoke("aroPrepareDispatch", {
    candidateAgentId: "SpecificationAndCodeReviewer",
    candidateAgentName: "Aro · Specification and Code Reviewer",
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
    requiredTools: [],
    dispatchKey: "rp01-exact-live-specialist",
  });
  assert.equal(specialist.status, "ready", JSON.stringify(specialist));
  assert.equal(
    specialist.catalog.agents[0].runtimeExposureEvidence.source,
    "language-model-agent-tool-schema",
  );
  assert.equal(
    specialist.catalog.agents[0].runtimeExposureEvidence.runtimeAgentId,
    "vscode-agent-specification-reviewer",
  );

  const { invoke } = await activateCoordinator({ runtimeAgents: [] });
  const canonical = await invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.8,
    },
    requiredTools: [],
    dispatchKey: "active-canonical-without-opaque-inventory",
    purpose: "planning",
  });
  assert.equal(canonical.status, "ready");
  assert.equal(
    canonical.catalog.agents[0].runtimeExposureEvidence.source,
    "active-extension-chat-agent-contribution",
  );
  const result = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.8,
    },
    requiredTools: [],
    dispatchKey: "opaque-live-inventory-unavailable",
    purpose: "planning",
  });
  assert.equal(result.status, "blocked");
  assert.equal(result.reason, "opaque-runtime-attestation-required");
});

test("opaque host-picker attestation authorizes the exact catalog identity", async () => {
  const { invoke } = await activateCoordinator({
    runtimeAgents: [],
  });
  const result = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-live-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-live-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.8,
    },
    requiredTools: ["read", "search"],
    dispatchKey: "opaque-live-host-picker-attestation",
    purpose: "planning",
  });
  assert.equal(result.status, "ready", JSON.stringify(result));
  assert.equal(result.catalog.agents[0].runtimeId, "vscode-agent-live-generalist");
  assert.equal(
    result.invocation.candidateAgentId,
    "vscode-agent-live-generalist",
  );
  assert.deepEqual(
    result.invocation.rejectSyntheticAgentIds,
    ["none", "null", "undefined"],
  );
  assert.equal(
    result.catalog.agents[0].runtimeExposureEvidence.source,
    "live-agent-inventory",
  );
  assert.equal(result.toolCoverage.fullyCovered, true);
});

test("RP-01 uses canonical Generalist after a missing dedicated route", async () => {
  const { invoke } = await activateCoordinator({ runtimeAgents: [] });
  const assessment = {
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
    requiredTools: [],
    purpose: "planning",
    planningMode: "single",
  };
  const dedicated = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "MissingDedicatedReviewer",
    candidateAgentName: "Aro · Missing Dedicated Reviewer",
    dispatchKey: "rp01-missing-dedicated",
  });
  assert.equal(dedicated.status, "blocked");
  assert.equal(dedicated.reason, "candidate-not-found");

  const fallback = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    dispatchKey: "rp01-canonical-generalist",
  });
  assert.equal(fallback.status, "ready", JSON.stringify(fallback));
  assert.equal(
    fallback.catalog.agents[0].runtimeExposureEvidence.source,
    "active-extension-chat-agent-contribution",
  );
});

test("no-domain candidate routes ready and dispatch evidence uses task policy", async () => {
  const extensionPath = mkdtempSync(join(tmpdir(), "aro-no-domain-"));
  const agentPath = "./NoDomainWorker.agent.md";
  writeFileSync(join(extensionPath, "NoDomainWorker.agent.md"), [
    "---",
    'name: "Aro · No Domain Worker"',
    'description: "Test worker with known tools and no model policy domain."',
    "tools: [ read ]",
    "---",
    "",
    "# No Domain Worker",
    "",
  ].join("\n"));
  const noDomainExtension = {
    id: "tests.no-domain-workers",
    extensionPath,
    packageJSON: {
      name: "no-domain-workers",
      contributes: { chatAgents: [{ path: agentPath }] },
    },
  };
  process.once("exit", () => {
    rmSync(extensionPath, { recursive: true, force: true });
  });

  const { context, invoke, invokePrepared } = await activateCoordinator({
    extraExtensions: [noDomainExtension],
  });
  const complexity = {
    scope: 4, dependencies: 4, uncertainty: 4, consequences: 4, verification: 4,
    confidence: 0.9,
  };
  const worker = {
    candidateAgentId: "vscode-agent-no-domain-worker",
    candidateAgentName: "Aro · No Domain Worker",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-no-domain-worker",
      runtimeAgentName: "Aro · No Domain Worker",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity,
    requiredTools: ["read"],
  };
  const judge = {
    candidateAgentId: "vscode-agent-quality-judge",
    candidateAgentName: "Aro · Quality Judge",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-quality-judge",
      runtimeAgentName: "Aro · Quality Judge",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
    complexity,
    requiredTools: ["read"],
  };
  const preflight = {
    candidateAgentId: "vscode-agent-preflight-judge",
    candidateAgentName: "Aro · Preflight Judge",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-preflight-judge",
      runtimeAgentName: "Aro · Preflight Judge",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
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
    { ...worker, ...plan, dispatchKey: "plan", purpose: "planning" });
  assert.equal(planning.status, "ready", JSON.stringify(planning));
  assert.equal(planning.catalog.agents[0].modelPolicyDomain, null);
  assert.equal(planning.domain, "Code");
  assert.equal(planning.policy.domain, "Code");
  const catalogState = context.globalState.get("aro-mgmt.agentCatalog.v1");
  assert.equal(
    catalogState?.NoDomainWorker?.classification?.domain,
    undefined,
  );
  assert.match(planning.routeFingerprint, /^[a-f0-9]{64}$/);
  assert.equal(planning.modelIdentityEvidence.resolved, null);

  const candidateNotFound = await invoke("aroPrepareDispatch", {
    candidateAgentId: "MissingWorker",
    candidateAgentName: "Aro · Missing Worker",
    domain: "Code",
    complexity,
    requiredTools: [],
    dispatchKey: "candidate-not-found",
    purpose: "planning",
  });
  assert.equal(candidateNotFound.status, "blocked");
  assert.equal(candidateNotFound.reason, "candidate-not-found");

  const notPrepared = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: "not-prepared",
    type: "routing",
    outcome: "needs_input",
  });
  assert.equal(notPrepared.reason, "request-id-not-prepared");

  const unsupportedPlanningFields = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: planning.requestId,
    type: "routing",
    outcome: "needs_input",
    reviewPhase: "preflight",
  });
  assert.equal(
    unsupportedPlanningFields.reason,
    "unsupported-completion-field",
  );
  assert.deepEqual(
    unsupportedPlanningFields.unsupportedFields,
    ["reviewPhase"],
  );

  const invalidConfidence = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: planning.requestId,
    type: "routing",
    outcome: "needs_input",
    confidence: "unknown",
  });
  assert.equal(invalidConfidence.reason, "invalid-confidence");

  const invalidHash = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: planning.requestId,
    type: "routing",
    outcome: "needs_input",
    workerResultHash: "not-a-sha256",
  });
  assert.equal(invalidHash.reason, "invocation-return-attestation-required");

  await invokePrepared(planning.requestId);
  const planningCompletion = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: planning.requestId,
    type: "routing",
    outcome: "needs_input",
    confidence: "high",
    causeClasses: ["evidence"],
  });
  assert.equal(planningCompletion.status, "recorded", JSON.stringify(planningCompletion));
  assert.equal(planningCompletion.type, "routing");
  const routingHistory = context.workspaceState.get(ROUTING_HISTORY_KEY, []);
  assert.equal(routingHistory.length, 1);
  assert.equal(routingHistory[0].requestId, planning.requestId);
  assert.equal(routingHistory[0].outcome, "needs_input");
  assert.equal(routingHistory[0].domain, "Code");

  const duplicatePlanningCompletion = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: planning.requestId,
    type: "routing",
    outcome: "needs_input",
    confidence: "high",
    causeClasses: ["evidence"],
  });
  assert.equal(duplicatePlanningCompletion.status, "recorded");
  assert.equal(duplicatePlanningCompletion.duplicate, true);

  const missingReviewPhase = await invoke("aroPrepareDispatch", {
    ...preflight,
    ...plan,
    dispatchKey: "preflight-missing-review-phase",
    purpose: "preflight",
  });
  assert.equal(missingReviewPhase.status, "ready", JSON.stringify(missingReviewPhase));
  assert.equal(missingReviewPhase.reviewPhase, "preflight");

  const mismatchedReviewPhase = await invoke("aroPrepareDispatch", {
    ...preflight,
    ...plan,
    dispatchKey: "preflight-explicit-final-phase",
    purpose: "preflight",
    reviewPhase: "final",
  });
  assert.equal(mismatchedReviewPhase.status, "blocked");
  assert.equal(mismatchedReviewPhase.reason, "invalid-input");

  const mismatchedPlanReference = await invoke("aroPrepareDispatch", {
    ...preflight,
    planId: "plan-not-prepared",
    planFingerprint: "d".repeat(64),
    dispatchKey: "preflight-mismatched-plan",
    purpose: "preflight",
    reviewPhase: "preflight",
  });
  assert.equal(mismatchedPlanReference.status, "blocked");
  assert.equal(mismatchedPlanReference.reason, "preflight-plan-reference-conflict");
  assert.equal(
    mismatchedPlanReference.planReference.registeredPlanningPreparation,
    false,
  );
  assert.match(mismatchedPlanReference.nextAction, /purpose=planning/);
  assert.match(mismatchedPlanReference.nextAction, /status=ready/);

  const review = await invoke("aroPrepareDispatch", {
    ...preflight, ...plan, dispatchKey: "preflight", purpose: "preflight",
    reviewPhase: "preflight",
  });
  assert.equal(review.status, "ready", JSON.stringify(review));
  const wrongReviewCompletion = await invoke("aroCompleteDispatch", {
    ...returned,
    requestId: review.requestId,
    type: "routing",
    outcome: "approved",
  });
  assert.equal(wrongReviewCompletion.reason, "completion-purpose-conflict");
  assert.equal(wrongReviewCompletion.preparedPurpose, "preflight");
  assert.equal(wrongReviewCompletion.expectedCompletionType, "judge");

  await invokePrepared(review.requestId);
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
  await invokePrepared(execution.requestId);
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
  await invokePrepared(finalReview.requestId);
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

test("candidate domain mismatch is diagnostic without changing task policy or assignment", async () => {
  const extensionPath = mkdtempSync(join(tmpdir(), "aro-domain-mismatch-"));
  process.once("exit", () => {
    rmSync(extensionPath, { recursive: true, force: true });
  });
  const agentPath = "./DomainMismatchWorker.agent.md";
  writeFileSync(join(extensionPath, "DomainMismatchWorker.agent.md"), [
    "---",
    'name: "Aro · Domain Mismatch Worker"',
    'description: "Test worker assigned to a different canonical domain."',
    "tools: [ read ]",
    "modelPolicyDomain: Coordination",
    "---",
    "",
    "# Domain Mismatch Worker",
    "",
  ].join("\n"));
  const mismatchExtension = {
    id: "tests.domain-mismatch-workers",
    extensionPath,
    packageJSON: {
      name: "domain-mismatch-workers",
      contributes: { chatAgents: [{ path: agentPath }] },
    },
  };
  const { context, invoke } = await activateCoordinator({
    extraExtensions: [mismatchExtension],
  });
  const preparation = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-domain-mismatch-worker",
    candidateAgentName: "Aro · Domain Mismatch Worker",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-domain-mismatch-worker",
      runtimeAgentName: "Aro · Domain Mismatch Worker",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity: {
      scope: 4, dependencies: 4, uncertainty: 4, consequences: 4, verification: 4,
      confidence: 0.9,
    },
    requiredTools: ["read"],
    dispatchKey: "domain-mismatch",
    purpose: "planning",
  });

  assert.equal(preparation.status, "ready", JSON.stringify(preparation));
  assert.equal(preparation.diagnostics.candidateDomainMismatch, true);
  assert.equal(preparation.domain, "Code");
  assert.equal(preparation.policy.domain, "Code");
  assert.equal(
    preparation.catalog.agents[0].modelPolicyDomain,
    "Coordination",
  );
  assert.equal(context.globalState.get("aro-mgmt.agentCatalog.v1"), undefined);
});

test("project assessment routing replays supplied evidence, collector, and blocked routes", async () => {
  const extensionPath = mkdtempSync(join(tmpdir(), "aro-project-assessment-"));
  process.once("exit", () => {
    rmSync(extensionPath, { recursive: true, force: true });
  });
  const assessmentPath = "./ProjectAssessmentExpert.agent.md";
  const collectorPath = "./ContextAndSchemaAuditor.agent.md";
  writeFileSync(join(extensionPath, "ProjectAssessmentExpert.agent.md"), [
    "---",
    'name: "Aro · Project Assessment Expert"',
    'description: "Assess supplied project evidence without tools."',
    "tools: []",
    "modelPolicyDomain: Architecture",
    "---",
    "",
    "# Project Assessment Expert",
    "",
  ].join("\n"));
  writeFileSync(join(extensionPath, "ContextAndSchemaAuditor.agent.md"), [
    "---",
    'name: "Aro · Context and Schema Auditor"',
    'description: "Collect technical project evidence read-only."',
    "tools: [ read, search ]",
    "modelPolicyDomain: Data",
    "---",
    "",
    "# Context and Schema Auditor",
    "",
  ].join("\n"));
  const provider = {
    id: "tests.project-assessment-workers",
    extensionPath,
    packageJSON: {
      name: "project-assessment-workers",
      contributes: {
        chatAgents: [{ path: assessmentPath }, { path: collectorPath }],
      },
    },
  };
  const { invoke } = await activateCoordinator({ extraExtensions: [provider] });
  const complexity = {
    scope: 5, dependencies: 4, uncertainty: 5, consequences: 4, verification: 4,
    confidence: 0.9,
  };
  const assessment = {
    candidateAgentId: "vscode-agent-project-assessment-expert",
    candidateAgentName: "Aro · Project Assessment Expert",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-project-assessment-expert",
      runtimeAgentName: "Aro · Project Assessment Expert",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Architecture",
    complexity,
    requiredTools: [],
    dispatchKey: "supplied-evidence",
    purpose: "planning",
  };
  const collector = {
    candidateAgentId: "vscode-agent-context-and-schema-auditor",
    candidateAgentName: "Aro · Context and Schema Auditor",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-context-and-schema-auditor",
      runtimeAgentName: "Aro · Context and Schema Auditor",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Data",
    complexity,
    requiredTools: ["read", "search"],
  };

  const suppliedEvidence = await invoke("aroPrepareDispatch", assessment);
  assert.equal(suppliedEvidence.status, "ready", JSON.stringify(suppliedEvidence));
  assert.deepEqual(suppliedEvidence.toolCoverage.requiredTools, []);
  assert.equal(suppliedEvidence.candidateAgentName, assessment.candidateAgentName);

  const evidenceCollection = await invoke("aroPrepareDispatch", {
    ...collector,
    dispatchKey: "technical-evidence",
    purpose: "planning",
  });
  assert.equal(evidenceCollection.status, "ready", JSON.stringify(evidenceCollection));
  assert.deepEqual(evidenceCollection.toolCoverage.requiredTools, ["read", "search"]);

  const inventedTool = await invoke("aroPrepareDispatch", {
    ...collector,
    requiredTools: ["read", "search", "execute"],
    dispatchKey: "invented-tool",
    purpose: "planning",
  });
  assert.equal(inventedTool.status, "blocked");
  assert.equal(inventedTool.reason, "tool-coverage-incomplete");
  assert.deepEqual(inventedTool.toolCoverage.missingTools, ["execute"]);

  const unapprovedExecution = await invoke("aroPrepareDispatch", {
    ...collector,
    dispatchKey: "unapproved-execution",
    purpose: "execution",
    planId: "project-assessment-plan",
    planFingerprint: "c".repeat(64),
    preflightApprovalRequestId: "missing-preflight",
  });
  assert.equal(unapprovedExecution.status, "blocked");
  assert.equal(unapprovedExecution.reason, "preflight-approval-not-recorded");

  const canonicalSelf = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "Aro",
    candidateAgentName: "Aro",
    dispatchKey: "canonical-self",
  });
  assert.equal(canonicalSelf.status, "blocked");
  assert.equal(canonicalSelf.reason, "coordinator-self-dispatch-not-allowed");

  const opaqueSelf = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "vscode-agent-opaque-self",
    candidateAgentName: "Aro",
    dispatchKey: "opaque-self",
  });
  assert.equal(opaqueSelf.status, "blocked");
  assert.equal(opaqueSelf.reason, "coordinator-self-dispatch-not-allowed");

  const aliasSelf = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "Aro Coordinator",
    candidateAgentName: "ARO COORDINATOR",
    dispatchKey: "alias-self",
  });
  assert.equal(aliasSelf.status, "blocked");
  assert.equal(aliasSelf.reason, "coordinator-self-dispatch-not-allowed");

  const opaqueGeneralist = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    dispatchKey: "opaque-generalist",
  });
  assert.equal(opaqueGeneralist.status, "ready", JSON.stringify(opaqueGeneralist));
  assert.equal(opaqueGeneralist.catalog.agents[0].name, "Aro · Generalist");
  assert.equal(opaqueGeneralist.catalog.agents[0].runtimeExposed, true);

  const mismatchedAttestation = await invoke("aroPrepareDispatch", {
    ...assessment,
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Quality Judge",
      exposed: true,
      source: "live-agent-inventory",
    },
    dispatchKey: "mismatched-generalist",
  });
  assert.equal(mismatchedAttestation.status, "blocked");
  assert.equal(
    mismatchedAttestation.reason,
    "candidate-runtime-attestation-invalid",
  );
});

test("prepared dispatch bridge is the only worker invocation and is single-use", async () => {
  const { invoke, invokeRaw, getHostToolInvocations } = await activateCoordinator();
  const prepared = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity: {
      scope: 2, dependencies: 1, uncertainty: 1,
      consequences: 1, verification: 2, confidence: 0.9,
    },
    requiredTools: [],
    dispatchKey: "bridge-only",
    purpose: "planning",
  });
  assert.equal(prepared.status, "ready", JSON.stringify(prepared));

  const completionWithoutInvocation = await invoke("aroCompleteDispatch", {
    requestId: prepared.requestId,
    type: "routing",
    outcome: "approved",
    invocationReturnAttestation: "coordinator-attested",
    workerResultHash: "a".repeat(64),
  });
  assert.equal(completionWithoutInvocation.reason, "prepared-dispatch-not-invoked");

  const result = await invokeRaw("aroInvokePreparedDispatch", {
    requestId: prepared.requestId,
    prompt: "Inspect the bounded source.",
    description: "Inspect source",
  });
  assert.equal(result.content[0].value, "host-result:Aro · Generalist");
  const [hostInvocation] = getHostToolInvocations();
  assert.equal(hostInvocation.name, "runSubagent");
  assert.equal(hostInvocation.input.agentName, "Aro · Generalist");
  assert.match(hostInvocation.input.prompt, /Aro is the sole dispatcher/);

  const replay = await invokeRaw("aroInvokePreparedDispatch", {
    requestId: prepared.requestId,
    prompt: "Inspect the bounded source again.",
    description: "Replay source",
  });
  assert.equal(JSON.parse(replay.content[0].value).reason, "prepared-dispatch-already-invoked");
  assert.equal(getHostToolInvocations().length, 1);

  const completed = await invoke("aroCompleteDispatch", {
    requestId: prepared.requestId,
    type: "routing",
    outcome: "approved",
    invocationReturnAttestation: "coordinator-attested",
    workerResultHash: "a".repeat(64),
  });
  assert.equal(completed.status, "recorded", JSON.stringify(completed));
});

test("RP-03 preflight accepts only a prepared matching Generalist plan", async () => {
  const { invoke } = await activateCoordinator();
  const complexity = {
    scope: 2, dependencies: 1, uncertainty: 1,
    consequences: 2, verification: 2, confidence: 1,
  };
  const plan = {
    planId: "rp03-operator-led-plan",
    planFingerprint: "2".repeat(64),
  };
  const planning = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity,
    requiredTools: [],
    dispatchKey: "rp03-generalist-plan",
    purpose: "planning",
    planningMode: "single",
    ...plan,
  });
  assert.equal(planning.status, "ready", JSON.stringify(planning));

  const mismatch = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-preflight-judge",
    candidateAgentName: "Aro · Preflight Judge",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-preflight-judge",
      runtimeAgentName: "Aro · Preflight Judge",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp03-wrong-plan-reference",
    purpose: "preflight",
    reviewPhase: "preflight",
    planId: "different-plan",
    planFingerprint: "3".repeat(64),
  });
  assert.equal(mismatch.status, "blocked");
  assert.equal(mismatch.reason, "preflight-plan-reference-conflict");

  const preflight = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-preflight-judge",
    candidateAgentName: "Aro · Preflight Judge",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-preflight-judge",
      runtimeAgentName: "Aro · Preflight Judge",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp03-preflight",
    purpose: "preflight",
    reviewPhase: "preflight",
    ...plan,
  });
  assert.equal(preflight.status, "ready", JSON.stringify(preflight));
});

test("RP-03 accepts compact Aro names for opaque Generalist and PreflightJudge", async () => {
  const { invoke } = await activateCoordinator();
  const complexity = {
    scope: 2, dependencies: 1, uncertainty: 1,
    consequences: 2, verification: 2, confidence: 1,
  };
  const plan = {
    planId: "rp03-compact-operator-led-plan",
    planFingerprint: "4".repeat(64),
  };
  const planning = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro·Generalist",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro·Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Code",
    complexity,
    requiredTools: [],
    dispatchKey: "rp03-compact-generalist-plan",
    purpose: "planning",
    planningMode: "single",
    ...plan,
  });
  assert.equal(planning.status, "ready", JSON.stringify(planning));

  const preflight = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-preflight-judge",
    candidateAgentName: "Aro·PreflightJudge",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-preflight-judge",
      runtimeAgentName: "Aro·PreflightJudge",
      exposed: true,
      source: "live-agent-inventory",
    },
    domain: "Coordination",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp03-compact-preflight",
    purpose: "preflight",
    reviewPhase: "preflight",
    ...plan,
  });
  assert.equal(preflight.status, "ready", JSON.stringify(preflight));
  assert.equal(preflight.catalog.agents[0].id, "PreflightJudge");
  assert.equal(preflight.catalog.agents[0].name, "Aro · Preflight Judge");
});

test("canonical compact Aro Judge IDs resolve mechanically", async () => {
  const { invoke } = await activateCoordinator({ runtimeAgents: [] });
  const plan = {
    planId: "compact-judge-alias-plan",
    planFingerprint: "8".repeat(64),
  };
  const planning = await invoke("aroPrepareDispatch", {
    candidateAgentId: "Generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity: {
      scope: 4, dependencies: 3, uncertainty: 3,
      consequences: 4, verification: 4, confidence: 0.9,
    },
    requiredTools: [],
    dispatchKey: "compact-judge-alias-planning",
    purpose: "planning",
    planningMode: "single",
    ...plan,
  });
  assert.equal(planning.status, "ready", JSON.stringify(planning));

  const preflight = await invoke("aroPrepareDispatch", {
    candidateAgentId: "aropreflightjudge",
    candidateAgentName: "Aro · Preflight Judge",
    domain: "Coordination",
    complexity: {
      scope: 4, dependencies: 3, uncertainty: 3,
      consequences: 4, verification: 4, confidence: 0.9,
    },
    requiredTools: [],
    dispatchKey: "compact-judge-alias-preflight",
    purpose: "preflight",
    planningMode: "single",
    reviewPhase: "preflight",
    ...plan,
  });
  assert.equal(preflight.status, "ready", JSON.stringify(preflight));
  assert.equal(preflight.catalog.agents[0].id, "PreflightJudge");
});

test("linked workspace identities remain unverified until exact live attestation", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-rp02-workers-"));
  const sourceDirectory = join(tempRoot, "source");
  const workspace = join(tempRoot, "workspace");
  const targetDirectory = join(workspace, ".github", "agents");
  mkdirSync(sourceDirectory, { recursive: true });
  mkdirSync(targetDirectory, { recursive: true });
  const workers = [
    ["SpecificationAndCodeReviewer", "Aro · Specification and Code Reviewer"],
    ["GeneralCodingSpecialist", "Aro · General Coding Specialist"],
  ];
  for (const [id, name] of workers) {
    const source = join(sourceDirectory, `${id}.agent.md`);
    writeFileSync(source, [
      "---",
      `name: "${name}"`,
      "tools: [ read ]",
      "modelPolicyDomain: Code",
      "---",
      "",
      `# ${name}`,
      "",
    ].join("\n"));
    symlinkSync(source, join(targetDirectory, `${id}.agent.md`));
  }
  process.once("exit", () => {
    rmSync(tempRoot, { recursive: true, force: true });
  });

  const { invoke } = await activateCoordinator({
    workspaceFolders: [{ uri: { fsPath: workspace } }],
  });
  const complexity = {
    scope: 5, dependencies: 4, uncertainty: 5, consequences: 4, verification: 4,
    confidence: 0.9,
  };
  const unattestedOpaque = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-specification-reviewer",
    candidateAgentName: "Aro · Specification and Code Reviewer",
    domain: "Code",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp02-unattested-exact-worker",
    purpose: "planning",
    planningMode: "competitive",
    planId: "regression-batch-orchestration-v3-preflight-1",
  });
  assert.equal(unattestedOpaque.status, "ready", JSON.stringify(unattestedOpaque));
  assert.equal(
    unattestedOpaque.catalog.agents[0].runtimeExposureEvidence.runtimeAgentId,
    "vscode-agent-specification-reviewer",
  );
  const candidates = await invoke("aroPrepareDispatch", {
    candidateAgentId: "SpecificationAndCodeReviewer",
    candidateAgentName: "Aro · Specification and Code Reviewer",
    domain: "Code",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp02-competitive-gate",
    purpose: "planning",
    planningMode: "competitive",
    planId: "regression-batch-orchestration-v3-preflight-1",
  });
  assert.equal(candidates.status, "ready", JSON.stringify(candidates));
  assert.equal(candidates.planningMode, "competitive");
  for (const [candidateAgentId, candidateAgentName, exposed] of [
    ["SpecificationAndCodeReviewer", "Aro · Specification and Code Reviewer", true],
    ["GeneralCodingSpecialist", "Aro · General Coding Specialist", false],
  ]) {
    const preparation = await invoke("aroPrepareDispatch", {
      candidateAgentId,
      candidateAgentName,
      domain: "Code",
      complexity,
      requiredTools: ["read"],
      dispatchKey: `rp02-${candidateAgentId}`,
      purpose: "planning",
    });
    assert.equal(
      preparation.status,
      exposed ? "ready" : "blocked",
      JSON.stringify(preparation),
    );
    if (!exposed) {
      assert.equal(preparation.reason, "runtime-exposure-unverified");
    }
    assert.equal(preparation.catalog.agents.length, 1);
    assert.equal(preparation.catalog.agents[0].name, candidateAgentName);
  }

  const generalist = await invoke("aroPrepareDispatch", {
    candidateAgentId: "vscode-agent-generalist",
    candidateAgentName: "Aro · Generalist",
    domain: "Coordination",
    complexity,
    requiredTools: ["read"],
    dispatchKey: "rp02-generalist-fallback",
    purpose: "planning",
    runtimeAttestation: {
      runtimeAgentId: "vscode-agent-generalist",
      runtimeAgentName: "Aro · Generalist",
      exposed: true,
      source: "live-agent-inventory",
    },
  });
  assert.equal(generalist.status, "ready", JSON.stringify(generalist));
  assert.equal(generalist.catalog.agents[0].name, "Aro · Generalist");
  assert.equal(generalist.catalog.agents[0].canonicalName, "Aro · Generalist");
  assert.equal(generalist.catalog.agents[0].runtimeExposed, true);
});

test("agent identity deduplication keeps canonical names and rejects generic name guesses", () => {
  const duplicateIdentity = {
    id: "SpecificationAndCodeReviewer",
    canonicalId: "SpecificationAndCodeReviewer",
    canonicalName: "Aro · Specification and Code Reviewer",
    name: "Aro · Specification and Code Reviewer",
  };
  assert.equal(
    deduplicateAgentIdentities([duplicateIdentity, duplicateIdentity]).length,
    1,
  );
  const generic = [
    {
      id: "WorkerA",
      canonicalId: "WorkerA",
      canonicalName: "Reviewer",
      name: "Reviewer",
    },
    {
      id: "WorkerB",
      canonicalId: "WorkerB",
      canonicalName: "Reviewer",
      name: "Reviewer",
    },
  ];
  const identity = resolveExactAgentIdentity(generic, "Reviewer");
  assert.equal(identity.status, "ambiguous");
  assert.equal(identity.matches.length, 2);
});

test("approved code-review, general-purpose, and Generalist identities resolve exact workers", () => {
  const codeReviewer = {
    id: "SpecificationAndCodeReviewer",
    canonicalId: "SpecificationAndCodeReviewer",
    canonicalName: "Aro · Specification and Code Reviewer",
    name: "Aro · Specification and Code Reviewer",
    aliases: ["code-review"],
  };
  const generalCoding = {
    id: "GeneralCodingSpecialist",
    canonicalId: "GeneralCodingSpecialist",
    name: "General Coding Specialist",
    aliases: ["general-purpose"],
  };
  const generalist = {
    id: "Generalist",
    canonicalId: "Generalist",
    canonicalName: "Aro · Generalist",
    name: "Aro · Generalist",
  };
  const agents = [codeReviewer, generalCoding, generalist];

  assert.equal(
    resolveExactAgentIdentity(agents, "code-review").status,
    "exact",
  );
  assert.equal(
    isApprovedDispatchAliasMatch("code-review", codeReviewer),
    true,
  );
  assert.equal(
    resolveExactAgentIdentity(agents, "SpecificationAndCodeReviewer").status,
    "exact",
  );
  assert.equal(
    isApprovedDispatchAliasMatch("SpecificationAndCodeReviewer", codeReviewer),
    true,
  );
  assert.equal(
    isApprovedDispatchAliasMatch("Aro · Specification and Code Reviewer", codeReviewer),
    true,
  );
  assert.equal(
    resolveExactAgentIdentity(agents, "general-purpose").status,
    "exact",
  );
  assert.equal(
    isApprovedDispatchAliasMatch("general-purpose", generalCoding),
    true,
  );
  assert.equal(
    isApprovedDispatchAliasMatch("code-review", generalCoding),
    false,
  );
  assert.equal(
    resolveExactAgentIdentity(agents, "Aro · Generalist").status,
    "exact",
  );
  assert.equal(
    resolveExactAgentIdentity(agents, "Generalist").status,
    "exact",
  );
  assert.equal(
    isApprovedDispatchAliasMatch("Aro · Generalist", generalist),
    true,
  );
});

test("canonical Aro bundle includes the real Specification and Code Reviewer specialist", () => {
  assert.deepEqual(CANONICAL_ARO_BUNDLE_AGENT_IDS, [
    "Aro",
    "Generalist",
    "SpecificationAndCodeReviewer",
    "PreflightJudge",
    "QualityJudge",
  ]);
});

test("competitive planning gate rejects one worker, duplicate identities, and duplicate names", () => {
  const one = [{
    id: "SpecificationAndCodeReviewer",
    canonicalId: "SpecificationAndCodeReviewer",
    canonicalName: "Specification and Code Reviewer",
    name: "Specification and Code Reviewer",
    runtimeExposed: true,
  }];
  assert.equal(evaluateCompetitiveCandidateGate(one).eligible, false);

  const duplicatedIdentity = [
    one[0],
    { ...one[0] },
  ];
  assert.equal(evaluateCompetitiveCandidateGate(duplicatedIdentity).eligible, false);

  const duplicatedName = [
    one[0],
    {
      id: "GeneralCodingSpecialist",
      canonicalId: "GeneralCodingSpecialist",
      canonicalName: "Specification and Code Reviewer",
      name: "Specification and Code Reviewer",
      runtimeExposed: true,
    },
  ];
  assert.equal(evaluateCompetitiveCandidateGate(duplicatedName).eligible, false);

  const compactDuplicateName = [
    one[0],
    {
      id: "GeneralCodingSpecialist",
      canonicalId: "GeneralCodingSpecialist",
      canonicalName: "Specification and code reviewer",
      name: "Specification and code reviewer",
      runtimeExposed: true,
    },
  ];
  assert.equal(
    evaluateCompetitiveCandidateGate(compactDuplicateName).eligible,
    false,
  );

  const distinct = [
    one[0],
    {
      id: "GeneralCodingSpecialist",
      canonicalId: "GeneralCodingSpecialist",
      canonicalName: "General Coding Specialist",
      name: "General Coding Specialist",
      runtimeExposed: true,
    },
  ];
  const gate = evaluateCompetitiveCandidateGate(distinct);
  assert.equal(gate.eligible, true);
  assert.equal(gate.candidates.length, 2);
});
