import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";
import fs from "node:fs";

const require = createRequire(import.meta.url);
const manifest = require("../package.json");

test("aro-mgmt.agentManagement view is declared as tree type", () => {
  const agentManagementView = manifest.contributes.views["aro-mgmt"].find(
    (view) => view.id === "aro-mgmt.agentManagement",
  );
  assert.ok(agentManagementView, "aro-mgmt.agentManagement view must be declared");
  assert.equal(
    agentManagementView.type,
    "tree",
    "aro-mgmt.agentManagement must be declared as type 'tree' to match createTreeView usage",
  );
});

test("activation events include agentManagement view", () => {
  assert.ok(
    manifest.activationEvents.includes("onView:aro-mgmt.agentManagement"),
    "onView:aro-mgmt.agentManagement must be in activationEvents",
  );
});

test("startup activation does not mutate marketplace configuration", () => {
  const source = fs.readFileSync(new URL("../src/extension.js", import.meta.url), "utf8");
  const activation = source.match(/async function activate[\s\S]*?\n  async function selectModelsForDisplay/);
  assert.ok(activation, "activate and its following helper must be present");
  assert.doesNotMatch(
    activation[0],
    /ensureMarketplaceRegistered\s*\(/,
    "activation must not trigger a plugin/marketplace configuration refresh",
  );
});

test("Plus page commands do not add a sidebar or extra view container", () => {
  const viewIds = Object.keys(manifest.contributes.views || {});
  assert.deepEqual(viewIds, ["aro-mgmt"]);
  assert.equal(Object.hasOwn(manifest.contributes, "viewsContainers"), true);
});
