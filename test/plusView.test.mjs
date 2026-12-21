import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const manifest = require("../package.json");

test("Plus is an optional explicit Management command", async () => {
  assert.ok(manifest.contributes.commands.some(
    (entry) => entry.command === "aro-mgmt.openPlus",
  ));
  assert.ok(manifest.activationEvents.includes("onCommand:aro-mgmt.openPlus"));
  assert.equal(Object.hasOwn(manifest, "extensionDependencies"), false);

  const source = await readFile("src/extension.js", "utf8");
  const operations = source.slice(
    source.indexOf('const operations = sectionNode("Operations"'),
    source.indexOf("if (initialTreeFillStartedAt", source.indexOf("const operations")),
  );
  assert.match(operations, /"Plus".*"aro-mgmt\.openPlus"/s);
  assert.match(source, /registerCommand\("aro-mgmt\.openPlus", openPlusPage\)/);
});

test("Plus discovery does not run during Management startup activation", async () => {
  const source = await readFile("src/extension.js", "utf8");
  const activation = source.slice(
    source.indexOf("async function activate"),
    source.indexOf("async function selectModelsForDisplay"),
  );
  assert.match(activation, /createPlusPage\(vscode, context\)/);
  assert.doesNotMatch(activation, /readPlusIntegration|\.activate\(\)/);
});
