import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  POLICY_SCHEMA_VERSION,
  migrateLegacyCapabilities,
  migrateLegacyPolicy,
  migrateLegacyWorkspacePolicy,
  migratePreviousPolicy,
} = require("../src/policyMigration.js");
const {
  normalizeWorkspaceModelPolicy,
} = require("../src/agentManager.js");

const model = (id) => ({ id, vendor: "provider", name: id });
const [a, b, c] = ["a", "b", "c"].map(model);

test("legacy difficulty candidate lists are removed during migration", () => {
  const legacy = {
    enabled: false,
    domains: {
      Code: {
        easy: [b, { ...a, name: "easy" }],
        standard: [{ ...a, name: "standard" }, c],
        complex: [{ ...b, name: "complex" }, { id: "a", vendor: "other", name: "other a" }],
      },
    },
  };
  const migrated = migrateLegacyPolicy(legacy);
  assert.equal(migrated.schemaVersion, POLICY_SCHEMA_VERSION);
  assert.equal(migrated.enabled, false);
  assert.equal(Object.hasOwn(migrated, "domains"), false);
  assert.equal(Object.hasOwn(migrated, "conflicts"), false);
  assert.deepEqual(
    legacy.domains.Code.easy,
    [b, { ...a, name: "easy" }],
    "source lists are not modified",
  );
  assert.deepEqual(migrateLegacyPolicy(legacy), migrated);
});

test("contradictory legacy candidate lists are discarded", () => {
  for (const cells of [
    { easy: [a, b], complex: [b, a] },
    { easy: [a], complex: [b] },
  ]) {
    const migrated = migrateLegacyPolicy({ domains: { Code: cells } });
    assert.equal(Object.hasOwn(migrated, "domains"), false);
  }
});

test("empty legacy candidate lists are discarded", () => {
  const empty = migrateLegacyPolicy({
    domains: { Code: { easy: [], standard: [], complex: [] } },
  });
  assert.equal(Object.hasOwn(empty, "domains"), false);
});

test("workspace migration removes obsolete candidate pool state", () => {
  const raw = { version: 1, domains: { Code: { complex: [b, c] } } };
  const migrated = migrateLegacyWorkspacePolicy(raw);
  assert.equal(migrated.version, POLICY_SCHEMA_VERSION);
  assert.equal(Object.hasOwn(migrated, "domains"), false);
  assert.equal(Object.hasOwn(migrated, "migrationSource"), false);
  assert.deepEqual(migrateLegacyWorkspacePolicy(migrated), migrated);
});

test("released v1 and v2 migrate once while current and unknown schemas are preserved", () => {
  const previous = { version: 2, domains: { Code: [a], Data: [] },
    disabledModels: [b], conflicts: [{ domain: "Debug" }],
    migrationSource: { version: 1, domains: {} }, mode: "auto", enabled: false };
  const migrated = migrateLegacyWorkspacePolicy(previous);
  assert.deepEqual(migrated, {
    version: POLICY_SCHEMA_VERSION,
    disabledModels: previous.disabledModels,
    mode: previous.mode,
    enabled: previous.enabled,
  });
  assert.deepEqual(migrateLegacyWorkspacePolicy(migrated), migrated);
  assert.deepEqual(
    migratePreviousPolicy({
      schemaVersion: 2,
      domains: { Code: [a] },
      conflicts: [{ domain: "Code" }],
      migrationSource: { version: 1 },
    }),
    { schemaVersion: POLICY_SCHEMA_VERSION },
  );
  assert.deepEqual(
    migratePreviousPolicy({
      schemaVersion: POLICY_SCHEMA_VERSION,
      domains: { Code: [a] },
      conflicts: [{ domain: "Code" }],
      migrationSource: { version: 1 },
    }),
    { schemaVersion: POLICY_SCHEMA_VERSION },
  );
  const unknown = { schemaVersion: 9, custom: true };
  assert.equal(migratePreviousPolicy(unknown), unknown);
  const staleCurrent = {
    version: POLICY_SCHEMA_VERSION,
    domains: { Code: [a] },
    conflicts: [{ domain: "Code" }],
    migrationSource: { version: 1 },
  };
  assert.deepEqual(
    migrateLegacyWorkspacePolicy(staleCurrent),
    { version: POLICY_SCHEMA_VERSION },
  );
  const future = { version: 9, custom: true };
  assert.equal(migrateLegacyWorkspacePolicy(future), future);
  const normalized = normalizeWorkspaceModelPolicy(staleCurrent);
  assert.equal(normalized.disabledModels, null);
  assert.equal(Object.hasOwn(normalized, "conflicts"), false);
});

test("migrated capabilities are deduplicated by model and domain without ranks", () => {
  const migrated = migrateLegacyCapabilities([
    { id: "a", vendor: "provider", domain: "Code", difficulty: "easy", ranking: { score: 1 } },
    { id: "a", vendor: "provider", domain: "Code", difficulty: "complex" },
    { id: "a", vendor: "provider", domain: "Data", difficulty: "easy" },
  ]);
  assert.deepEqual(migrated, [
    { id: "a", vendor: "provider", domain: "Code" },
    { id: "a", vendor: "provider", domain: "Data" },
  ]);
});
