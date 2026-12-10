import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { initializeCapabilityDisclosure } = require("../src/capabilityDisclosure.js");

function createDisclosure(provider) {
  const attributes = new Map();
  const listeners = new Map();
  const modelList = { hidden: false };
  const group = {
    querySelector(selector) {
      return selector === ".capability-model-list" ? modelList : null;
    },
  };
  const button = {
    dataset: { providerDisclosure: provider },
    setAttribute(name, value) {
      attributes.set(name, value);
    },
    getAttribute(name) {
      return attributes.get(name);
    },
    addEventListener(name, callback) {
      listeners.set(name, callback);
    },
    closest(selector) {
      return selector === ".capability-provider" ? group : null;
    },
    click() {
      listeners.get("click")?.();
    },
    get expanded() {
      return attributes.get("aria-expanded");
    },
    modelList,
  };
  return button;
}

function createWebviewState(initialState = {}) {
  let state = initialState;
  return {
    getState: () => state,
    setState: (next) => {
      state = next;
    },
    read: () => state,
  };
}

test("provider sections start collapsed and expand/collapse accessibly", () => {
  const button = createDisclosure("provider-a");
  const vscode = createWebviewState();

  initializeCapabilityDisclosure([button], vscode);
  assert.equal(button.expanded, "false");
  assert.equal(button.modelList.hidden, true);

  button.click();
  assert.equal(button.expanded, "true");
  assert.equal(button.modelList.hidden, false);
  assert.deepEqual(vscode.read().expandedCapabilityProviders, ["provider-a"]);

  button.click();
  assert.equal(button.expanded, "false");
  assert.equal(button.modelList.hidden, true);
  assert.deepEqual(vscode.read().expandedCapabilityProviders, []);
});

test("provider disclosure state is independent and survives a webview rerender", () => {
  const vscode = createWebviewState({ unrelated: "preserved" });
  const firstRender = [
    createDisclosure("provider-a"),
    createDisclosure("provider-b"),
  ];

  initializeCapabilityDisclosure(firstRender, vscode);
  firstRender[0].click();
  assert.equal(firstRender[0].modelList.hidden, false);
  assert.equal(firstRender[1].modelList.hidden, true);

  const rerendered = [
    createDisclosure("provider-a"),
    createDisclosure("provider-b"),
  ];
  initializeCapabilityDisclosure(rerendered, vscode);
  assert.equal(rerendered[0].expanded, "true");
  assert.equal(rerendered[0].modelList.hidden, false);
  assert.equal(rerendered[1].expanded, "false");
  assert.equal(rerendered[1].modelList.hidden, true);
  assert.equal(vscode.read().unrelated, "preserved");
});
