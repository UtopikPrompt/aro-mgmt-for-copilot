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
  const independentPlusManifestFixture = Object.freeze({
    name: "aro-plus-for-copilot",
  });
  const compatibility = buildStaticCompatibility({
    standaloneManifest: managementManifest,
    pairedManifests: [
      managementManifest,
      independentPlusManifestFixture,
    ],
    rehearsalSource: phase7Source,
  });

  assert.equal(compatibility.compatible, true);
  assert.equal(compatibility.standalone.compatible, true);
  assert.equal(compatibility.paired.compatible, true);
  assert.equal(Object.hasOwn(managementManifest, "extensionDependencies"), false);
  assert.equal(JSON.stringify(managementManifest.dependencies ?? {}).includes("aro-plus"), false);
  assert.equal(JSON.stringify(managementManifest.optionalDependencies ?? {}).includes("aro-plus"), false);
  assert.doesNotMatch(phase7Source, /(?:require|from|import)[^\n]*aro-plus/i);
  assert.doesNotMatch(extensionSource, /phase7Readiness/);
  assert.doesNotMatch(packageText, /"extensionDependencies"/);
  assert.ok(managementManifest.activationEvents.includes(
    "onCommand:aro-mgmt.openPlus",
  ));
});

test("P7 static compatibility rejects Plus dependencies imports or calls", () => {
  const compatibility = buildStaticCompatibility({
    standaloneManifest: {
      name: "aro-mgmt-for-copilot",
      extensionDependencies: ["UtopikPrompt.aro-plus-for-copilot"],
    },
    pairedManifests: [{ name: "aro-mgmt-for-copilot" }],
    rehearsalSource: 'require("aro-plus-for-copilot");',
  });

  assert.equal(compatibility.compatible, false);
  assert.equal(compatibility.plusRuntimeCall, false);
  assert.equal(compatibility.plusRuntimeImport, true);
  assert.equal(buildStaticCompatibility({
    standaloneManifest: { name: "aro-mgmt-for-copilot" },
    pairedManifests: [{ name: "aro-mgmt-for-copilot" }],
    rehearsalSource: "invokePlus();",
  }).plusRuntimeCall, true);
});
