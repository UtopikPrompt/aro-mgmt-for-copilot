import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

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
