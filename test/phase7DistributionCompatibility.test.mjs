import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { buildStaticCompatibility } = require("../src/phase7Readiness.js");

test("P7 static manifests are compatible standalone and paired without coupling", async () => {
  const [packageText, phase7Source, extensionSource] = await Promise.all([
    readFile("package.json", "utf8"),
    readFile("src/phase7Readiness.js", "utf8"),
    readFile("src/extension.js", "utf8"),
  ]);
  const managementManifest = JSON.parse(packageText);
  const independentEvolutionManifestFixture = Object.freeze({
    name: "aro-evolution-for-copilot",
  });
  const compatibility = buildStaticCompatibility({
    standaloneManifest: managementManifest,
    pairedManifests: [
      managementManifest,
      independentEvolutionManifestFixture,
    ],
    rehearsalSource: phase7Source,
  });

  assert.equal(compatibility.compatible, true);
  assert.equal(compatibility.standalone.compatible, true);
  assert.equal(compatibility.paired.compatible, true);
  assert.equal(Object.hasOwn(managementManifest, "extensionDependencies"), false);
  assert.equal(JSON.stringify(managementManifest.dependencies ?? {}).includes("aro-evolution"), false);
  assert.equal(JSON.stringify(managementManifest.optionalDependencies ?? {}).includes("aro-evolution"), false);
  assert.doesNotMatch(phase7Source, /(?:require|from|import)[^\n]*aro-evolution/i);
  assert.doesNotMatch(extensionSource, /phase7Readiness/);
  assert.doesNotMatch(packageText, /"extensionDependencies"/);
  assert.ok(managementManifest.activationEvents.includes(
    "onCommand:aro-mgmt.openEvolution",
  ));
});

test("P7 static compatibility rejects Evolution dependencies imports or calls", () => {
  const compatibility = buildStaticCompatibility({
    standaloneManifest: {
      name: "aro-mgmt-for-copilot",
      extensionDependencies: ["UtopikPrompt.aro-evolution-for-copilot"],
    },
    pairedManifests: [{ name: "aro-mgmt-for-copilot" }],
    rehearsalSource: 'require("aro-evolution-for-copilot");',
  });

  assert.equal(compatibility.compatible, false);
  assert.equal(compatibility.evolutionRuntimeCall, false);
  assert.equal(compatibility.evolutionRuntimeImport, true);
  assert.equal(buildStaticCompatibility({
    standaloneManifest: { name: "aro-mgmt-for-copilot" },
    pairedManifests: [{ name: "aro-mgmt-for-copilot" }],
    rehearsalSource: "invokeEvolution();",
  }).evolutionRuntimeCall, true);
});
