import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const extensionSource = readFileSync(
  fileURLToPath(new URL("../src/extension.js", import.meta.url)),
  "utf8",
);
const packageJson = JSON.parse(readFileSync(
  fileURLToPath(new URL("../package.json", import.meta.url)),
  "utf8",
));

const registeredCommandIds = [...extensionSource.matchAll(
  /registerCommand\(\s*"([^"]+)"/g,
)].map((match) => match[1]);

test("every command is registered exactly once so activate does not throw", () => {
  const seen = new Set();
  const duplicates = new Set();
  for (const id of registeredCommandIds) {
    if (seen.has(id)) duplicates.add(id);
    seen.add(id);
  }
  assert.deepEqual([...duplicates], []);
});

test("aro-mgmt.openJudgeMetrics is activated, contributed, and registered", () => {
  const command = "aro-mgmt.openJudgeMetrics";
  assert.ok(packageJson.activationEvents.includes(`onCommand:${command}`));
  assert.ok(packageJson.contributes.commands.some((entry) => entry.command === command));
  assert.equal(registeredCommandIds.filter((id) => id === command).length, 1);
});

test("every onCommand activation event has a registered command", () => {
  const unregistered = packageJson.activationEvents
    .filter((event) => event.startsWith("onCommand:"))
    .map((event) => event.slice("onCommand:".length))
    .filter((id) => !registeredCommandIds.includes(id));
  assert.deepEqual(unregistered, []);
});
