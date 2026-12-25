import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { mergeManifests } from "../scripts/dev-host/prepare.mjs";

const repositoryRoot = new URL("../", import.meta.url);
const productionManifest = JSON.parse(
  readFileSync(fileURLToPath(new URL("package.json", repositoryRoot)), "utf8"),
);
const developmentFragment = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("scripts/dev-host/regression-contributions.json", repositoryRoot),
    ),
    "utf8",
  ),
);

test("regression callback is development-only and requires no API proposal", () => {
  assert.equal(Object.hasOwn(productionManifest, "enabledApiProposals"), false);
  assert.equal(Object.hasOwn(developmentFragment, "enabledApiProposals"), false);
  const developmentManifest = mergeManifests(productionManifest, developmentFragment);
  assert.equal(Object.hasOwn(developmentManifest, "enabledApiProposals"), false);
  assert.equal(Object.hasOwn(productionManifest, "enabledApiProposals"), false);
  assert.equal(
    productionManifest.contributes.languageModelTools.some(
      ({ name }) => name === "aroCompleteRegressionAttempt",
    ),
    false,
  );
  assert.ok(
    developmentManifest.contributes.languageModelTools.some(
      ({ name }) => name === "aroCompleteRegressionAttempt",
    ),
  );
  const callback = developmentManifest.contributes.languageModelTools.find(
    ({ name }) => name === "aroCompleteRegressionAttempt",
  );
  assert.deepEqual(callback.inputSchema.required, [
    "runId", "correlationId", "requestId", "outcome", "result", "reason",
  ]);
  assert.deepEqual(callback.inputSchema.properties.reason.type, ["string", "null"]);
  assert.equal(callback.inputSchema.properties.reason.maxLength, 500);
});
