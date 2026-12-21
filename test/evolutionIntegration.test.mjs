import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  EVOLUTION_EXTENSION_ID,
  EVOLUTION_STATES,
  classifyEvolutionExtension,
  classifyProviderCompatibility,
  classifyProviderInfo,
  classifyEvolutionPayload,
  classifyEvolutionFailure,
  readEvolutionIntegration,
} = require("../src/evolutionIntegration.js");

const info = {
  name: "aro-evolution-for-copilot",
  apiVersion: "1.2.3",
  supportedMajorVersions: [1],
  operationalState: "permanently-inactive",
  persistence: "none",
};

function provider(overrides = {}) {
  return {
    apiVersion: "1.0.0",
    supportedMajorVersions: [1],
    getProviderInfo: () => ({ ...info }),
    listProposals: () => ({ status: "NO_DATA", proposals: [] }),
    ...overrides,
  };
}

test("Evolution presence and compatibility use explicit fail-closed states", () => {
  assert.equal(EVOLUTION_EXTENSION_ID, "UtopikPrompt.aro-evolution-for-copilot");
  assert.equal(classifyEvolutionExtension(undefined), EVOLUTION_STATES.NOT_INSTALLED);
  assert.equal(classifyEvolutionExtension({}), null);
  assert.equal(
    classifyProviderCompatibility(provider({ apiVersion: "2.0.0" })),
    EVOLUTION_STATES.INCOMPATIBLE,
  );
  assert.equal(
    classifyProviderCompatibility(provider({ getProviderInfo: null })),
    EVOLUTION_STATES.UNAVAILABLE,
  );
  assert.equal(classifyProviderInfo({ ...info, supportedMajorVersions: [2] }),
    EVOLUTION_STATES.INCOMPATIBLE);
  assert.equal(classifyEvolutionFailure(new Error("Extension is disabled")),
    EVOLUTION_STATES.DISABLED);
});

test("valid Evolution proposals are bounded, cloned, frozen, and whitelisted", () => {
  const input = {
    status: "READY",
    proposals: Array.from({ length: 6 }, (_, index) => ({
      id: `p-${index}`,
      state: "review",
      risk: "low",
      secret: "discarded",
    })),
  };
  const truncated = { ...input, proposals: input.proposals.slice(0, 5) };
  const result = classifyEvolutionPayload(info, truncated);
  assert.equal(result.state, EVOLUTION_STATES.READY);
  assert.equal(result.proposals.length, 5);
  assert.deepEqual(Object.keys(result.proposals[0]), ["id", "state", "risk"]);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.proposals));
  assert.ok(Object.isFrozen(result.proposals[0]));
  assert.notEqual(result.proposals[0], truncated.proposals[0]);
  assert.deepEqual(result, classifyEvolutionPayload(info, truncated));
});

test("malformed provider payloads become unavailable without leaking detail", () => {
  for (const payload of [
    undefined,
    { status: "READY", proposals: "bad" },
    { status: "NO_DATA", proposals: [{ id: "p", state: "review", risk: "low" }] },
    { status: "READY", proposals: [{ id: "", state: "review", risk: "low" }] },
    { status: "READY", proposals: Array.from({ length: 6 }, () => (
      { id: "p", state: "review", risk: "low" })) },
  ]) {
    assert.deepEqual(classifyEvolutionPayload(info, payload), {
      state: EVOLUTION_STATES.UNAVAILABLE,
    });
  }
});

test("read only activates on explicit invocation and supports all extension states", async () => {
  const missing = await readEvolutionIntegration({
    extensions: { getExtension: () => undefined },
  });
  assert.equal(missing.state, EVOLUTION_STATES.NOT_INSTALLED);

  let activations = 0;
  const extension = {
    isActive: false,
    activate: async () => {
      activations++;
      return provider();
    },
  };
  const ready = await readEvolutionIntegration({
    extensions: { getExtension: () => extension },
  });
  assert.equal(activations, 1);
  assert.equal(ready.state, EVOLUTION_STATES.READY);

  const disabled = await readEvolutionIntegration({
    extensions: {
      getExtension: () => ({
        isActive: false,
        activate: async () => { throw new Error("This extension is disabled."); },
      }),
    },
  });
  assert.equal(disabled.state, EVOLUTION_STATES.DISABLED);
});
