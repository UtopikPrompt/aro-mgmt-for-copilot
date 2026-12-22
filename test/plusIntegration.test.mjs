import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  PLUS_EXTENSION_ID,
  PLUS_STATES,
  classifyPlusExtension,
  classifyProviderCompatibility,
  classifyProviderInfo,
  classifyPlusPayload,
  classifyPlusFailure,
  readPlusIntegration,
} = require("../src/plusIntegration.js");

const info = {
  name: "aro-plus-for-copilot",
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

test("Plus presence and compatibility use explicit fail-closed states", () => {
  assert.equal(PLUS_EXTENSION_ID, "UtopikPrompt.aro-plus-for-copilot");
  assert.equal(classifyPlusExtension(undefined), PLUS_STATES.NOT_INSTALLED);
  assert.equal(classifyPlusExtension({}), null);
  assert.equal(
    classifyProviderCompatibility(provider({ apiVersion: "2.0.0" })),
    PLUS_STATES.INCOMPATIBLE,
  );
  assert.equal(
    classifyProviderCompatibility(provider({ getProviderInfo: null })),
    PLUS_STATES.UNAVAILABLE,
  );
  assert.equal(classifyProviderInfo({ ...info, supportedMajorVersions: [2] }),
    PLUS_STATES.INCOMPATIBLE);
  assert.equal(classifyPlusFailure(new Error("Extension is disabled")),
    PLUS_STATES.DISABLED);
});

test("valid Plus proposals are bounded, cloned, frozen, and whitelisted", () => {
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
  const result = classifyPlusPayload(info, truncated);
  assert.equal(result.state, PLUS_STATES.READY);
  assert.equal(result.proposals.length, 5);
  assert.deepEqual(Object.keys(result.proposals[0]), ["id", "state", "risk"]);
  assert.ok(Object.isFrozen(result));
  assert.ok(Object.isFrozen(result.proposals));
  assert.ok(Object.isFrozen(result.proposals[0]));
  assert.notEqual(result.proposals[0], truncated.proposals[0]);
  assert.deepEqual(result, classifyPlusPayload(info, truncated));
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
    assert.deepEqual(classifyPlusPayload(info, payload), {
      state: PLUS_STATES.UNAVAILABLE,
    });
  }
});

test("read only activates on explicit invocation and supports all extension states", async () => {
  const missing = await readPlusIntegration({
    extensions: { getExtension: () => undefined },
  });
  assert.equal(missing.state, PLUS_STATES.NOT_INSTALLED);

  let activations = 0;
  const extension = {
    isActive: false,
    activate: async () => {
      activations++;
      return provider();
    },
  };
  const ready = await readPlusIntegration({
    extensions: { getExtension: () => extension },
  });
  assert.equal(activations, 1);
  assert.equal(ready.state, PLUS_STATES.READY);

  const disabled = await readPlusIntegration({
    extensions: {
      getExtension: () => ({
        isActive: false,
        activate: async () => { throw new Error("This extension is disabled."); },
      }),
    },
  });
  assert.equal(disabled.state, PLUS_STATES.DISABLED);
});

test("ready snapshots surface real Plus shell state and audit health", async () => {
  const extension = {
    isActive: true,
    exports: provider({
      getShellState: () => ({
        operationalState: "permanently-inactive",
        operationalActivation: false,
        startupActivated: false,
      }),
      getShellAudit: () => ({
        proposalMutation: false,
        persistence: "none",
      }),
    }),
  };
  const ready = await readPlusIntegration({
    extensions: { getExtension: () => extension },
  });
  assert.deepEqual(ready.shellStatus, {
    operationalState: "permanently-inactive",
    operationalActivation: false,
    startupActivated: false,
    proposalMutation: false,
    persistence: "none",
  });
  assert.ok(Object.isFrozen(ready.shellStatus));
});

test("malformed shell health evidence is omitted instead of fabricated", async () => {
  const extension = {
    isActive: true,
    exports: provider({
      getShellState: () => ({
        operationalState: " ",
        operationalActivation: "yes",
        startupActivated: true,
      }),
      getShellAudit: () => ({
        proposalMutation: "no",
        persistence: null,
      }),
    }),
  };
  const ready = await readPlusIntegration({
    extensions: { getExtension: () => extension },
  });
  assert.equal(ready.state, PLUS_STATES.READY);
  assert.equal(Object.hasOwn(ready, "shellStatus"), false);
});
