import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const manifest = require("../package.json");

test("Evolution is an optional explicit Management command", async () => {
  assert.ok(manifest.contributes.commands.some(
    (entry) => entry.command === "aro-mgmt.openEvolution",
  ));
  assert.ok(manifest.activationEvents.includes("onCommand:aro-mgmt.openEvolution"));
  assert.equal(Object.hasOwn(manifest, "extensionDependencies"), false);

  const source = await readFile("src/extension.js", "utf8");
  const operations = source.slice(
    source.indexOf('const operations = sectionNode("Operations"'),
    source.indexOf("if (initialTreeFillStartedAt", source.indexOf("const operations")),
  );
  assert.match(operations, /"Evolution".*"aro-mgmt\.openEvolution"/s);
  assert.match(source, /registerCommand\("aro-mgmt\.openEvolution", openEvolutionPage\)/);
});

test("Evolution discovery does not run during Management startup activation", async () => {
  const source = await readFile("src/extension.js", "utf8");
  const activation = source.slice(
    source.indexOf("async function activate"),
    source.indexOf("async function selectModelsForDisplay"),
  );
  assert.match(activation, /createEvolutionPage\(vscode, context\)/);
  assert.doesNotMatch(activation, /readEvolutionIntegration|\.activate\(\)/);
});
