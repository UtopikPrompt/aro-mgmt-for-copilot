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
  assert.match(aroAgent, /only when the policy result says the model is\s+eligible/);
  assert.match(
    aroAgent,
    /returns no eligible model[\s\S]*?do not pass a model argument; let VS Code use the\s+currently selected Chat model/,
  );
  assert.match(aroAgent, /Never revive a model from Aro's prior\s+configuration/);
});
