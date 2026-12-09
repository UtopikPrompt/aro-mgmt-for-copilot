import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const root = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const aroAgent = fs.readFileSync(path.join(root, "agents", "Aro.agent.md"), "utf8");
const frontmatter = aroAgent.match(/^---\r?\n([\s\S]*?)\r?\n---/m)?.[1];

test("Aro leaves its Chat model to the current VS Code selection", () => {
  assert.ok(frontmatter, "Aro agent frontmatter must be present");
  assert.doesNotMatch(frontmatter, /^model(?:-policy)?:/m);
});

test("Aro only overrides a worker model with an eligible policy result", () => {
  assert.match(aroAgent, /Pass that exact `modelArgument` as the `model`\s+argument to the `agent` tool/);
  assert.match(aroAgent, /do not omit it,\s+substitute another model/);
  assert.match(aroAgent, /Use the policy result's canonical\s+`domain` when recording the routing outcome/);
  assert.match(
    aroAgent,
    /returns no eligible\s+model[\s\S]*?do not pass a model argument; let VS Code\s+use the currently selected\s+Chat model/,
  );
  assert.match(aroAgent, /Never revive a model from Aro's prior\s+configuration/);
});
