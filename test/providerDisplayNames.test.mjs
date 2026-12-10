import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  PROVIDER_DISPLAY_NAMES_KEY,
  validateProviderDisplayName,
  normalizeProviderDisplayNames,
  getProviderDisplayName,
  editProviderDisplayName,
} = require("../src/providerDisplayNames.js");

function createGlobalState(initial = {}) {
  const values = new Map(Object.entries(initial));
  const updates = [];
  return {
    values,
    updates,
    get(key, fallback) {
      return values.has(key) ? values.get(key) : fallback;
    },
    async update(key, value) {
      updates.push([key, value]);
      values.set(key, value);
    },
  };
}

test("provider display names use aliases, friendly custom endpoint defaults, and vendor-ID fallback", () => {
  assert.equal(getProviderDisplayName("customendpoint", {}), "Custom Endpoint");
  assert.equal(getProviderDisplayName("CUSTOMENDPOINT", {}), "Custom Endpoint");
  assert.equal(getProviderDisplayName("vendor-123", {}), "vendor-123");
  assert.equal(getProviderDisplayName("customendpoint", {
    customendpoint: " Mistral DC ",
  }), "Mistral DC");
  assert.equal(getProviderDisplayName("", {}), "Other / Unknown provider");
  assert.deepEqual(normalizeProviderDisplayNames({
    customendpoint: "  Mistral DC  ",
    " ": "ignored",
    invalid: " \t ",
    numeric: 42,
  }), { customendpoint: "Mistral DC" });
});

test("provider display names are trimmed and invalid or overlong labels are rejected", () => {
  assert.deepEqual(validateProviderDisplayName("  Mistral DC  "), {
    valid: true,
    displayName: "Mistral DC",
  });
  assert.equal(validateProviderDisplayName(" \t ").valid, false);
  assert.equal(validateProviderDisplayName("line\nbreak").valid, false);
  assert.equal(validateProviderDisplayName("Mistral/DC").valid, false);
  assert.equal(validateProviderDisplayName("x".repeat(81)).valid, false);
});

test("editing persists a provider alias in globalState under its stable vendor ID", async () => {
  const globalState = createGlobalState({
    [PROVIDER_DISPLAY_NAMES_KEY]: { another: "Existing alias" },
  });
  let inputOptions;
  const result = await editProviderDisplayName({
    providerId: " customendpoint ",
    globalState,
    showInputBox: async (options) => {
      inputOptions = options;
      assert.equal(options.value, "Custom Endpoint");
      assert.equal(options.validateInput("  "), "Provider display name cannot be empty.");
      assert.equal(options.validateInput("  Mistral DC  "), undefined);
      return "  Mistral DC  ";
    },
  });

  assert.deepEqual(result, { updated: true, displayName: "Mistral DC" });
  assert.deepEqual(globalState.updates, [[PROVIDER_DISPLAY_NAMES_KEY, {
    another: "Existing alias",
    customendpoint: "Mistral DC",
  }]]);
  assert.equal(getProviderDisplayName("customendpoint",
    globalState.get(PROVIDER_DISPLAY_NAMES_KEY)), "Mistral DC");
  assert.match(inputOptions.title, /customendpoint/);
});

test("canceling or submitting an empty display name preserves the existing alias", async () => {
  const globalState = createGlobalState({
    [PROVIDER_DISPLAY_NAMES_KEY]: { customendpoint: "Mistral DC" },
  });
  const cancelResult = await editProviderDisplayName({
    providerId: "customendpoint",
    globalState,
    showInputBox: async (options) => {
      assert.equal(options.value, "Mistral DC");
      return undefined;
    },
  });
  assert.deepEqual(cancelResult, { cancelled: true });

  const emptyResult = await editProviderDisplayName({
    providerId: "customendpoint",
    globalState,
    showInputBox: async () => " \t ",
  });
  assert.match(emptyResult.error.message, /cannot be empty/);
  assert.deepEqual(globalState.updates, []);
  assert.deepEqual(globalState.get(PROVIDER_DISPLAY_NAMES_KEY), {
    customendpoint: "Mistral DC",
  });
});

test("provider aliases are managed only through globalState and the label prompt", async () => {
  const calls = [];
  const globalState = {
    get: (key, fallback) => {
      calls.push(["get", key]);
      return fallback;
    },
    update: async (key, value) => calls.push(["update", key, value]),
  };
  await editProviderDisplayName({
    providerId: "customendpoint",
    globalState,
    showInputBox: async () => "Custom Endpoint",
  });
  assert.deepEqual(calls.map(([operation, key]) => [operation, key]), [
    ["get", PROVIDER_DISPLAY_NAMES_KEY],
    ["update", PROVIDER_DISPLAY_NAMES_KEY],
  ]);
});

test("only customendpoint provider names can be edited", async () => {
  let promptCalled = false;
  const result = await editProviderDisplayName({
    providerId: "copilot",
    globalState: createGlobalState(),
    showInputBox: async () => {
      promptCalled = true;
      return "Copilot";
    },
  });
  assert.match(result.error.message, /Only the customendpoint/);
  assert.equal(promptCalled, false);
});
