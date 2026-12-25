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
  resolveModelPolicy,
} = require("../src/agentManager.js");

const model = (id) => ({ id, vendor: "provider", name: id });
const [a, b, c] = ["a", "b", "c"].map(model);
const ids = (list) => list.map(({ id }) => id);

test("unambiguous difficulty lists merge into one deduplicated domain list", () => {
  const legacy = {
    enabled: false,
    domains: { Code: { easy: [a, b], standard: [b, c], complex: [a, b, c] } },
  };
  const migrated = migrateLegacyPolicy(legacy);
  assert.equal(migrated.schemaVersion, POLICY_SCHEMA_VERSION);
  assert.equal(migrated.enabled, false);
  assert.deepEqual(ids(migrated.domains.Code), ["a", "b", "c"]);
  assert.deepEqual(migrated.conflicts, []);
  assert.deepEqual(legacy.domains.Code.easy, [a, b], "source lists are not modified");
  assert.deepEqual(migrateLegacyPolicy(legacy), migrated);
});

test("contradictory or ambiguous order is surfaced instead of picking a bucket", () => {
  for (const cells of [
    { easy: [a, b], complex: [b, a] },
    { easy: [a], complex: [b] },
  ]) {
    const migrated = migrateLegacyPolicy({ domains: { Code: cells } });
    assert.equal(Object.hasOwn(migrated.domains, "Code"), false);
    assert.equal(migrated.conflicts[0].domain, "Code");
    assert.deepEqual(Object.keys(migrated.conflicts[0].sources), Object.keys(cells));
    assert.equal(
      resolveModelPolicy(migrated, { domain: "Code" }).source,
      "order-choice-required",
    );
  }
});

test("explicit empty stays empty and ambiguous empty intent is not guessed", () => {
  const empty = migrateLegacyPolicy({
    domains: { Code: { easy: [], standard: [], complex: [] } },
  });
  assert.deepEqual(empty.domains.Code, []);
  assert.equal(resolveModelPolicy(empty, { domain: "Code" }).source, "domain");
  for (const cells of [{ easy: [] }, { easy: [], complex: [a] }]) {
    const migrated = migrateLegacyPolicy({ domains: { Code: cells } });
    assert.equal(migrated.conflicts[0].reason, "ambiguous-empty");
    assert.equal(Object.hasOwn(migrated.domains, "Code"), false);
  }
});

test("workspace migration keeps inherited behavior and replacement semantics", () => {
  const global = { domains: { Code: { easy: [a, b] }, Data: { standard: [c] } } };
  const raw = { version: 1, domains: { Code: { complex: [b, c] } } };
  const migrated = migrateLegacyWorkspacePolicy(raw, global);
  assert.equal(migrated.version, POLICY_SCHEMA_VERSION);
  assert.deepEqual(ids(migrated.domains.Code), ["a", "b", "c"]);
  assert.equal(Object.hasOwn(migrated.domains, "Data"), false, "unset domains still inherit");
  assert.deepEqual(migrated.migrationSource, { version: 1, domains: raw.domains });
  assert.equal(migrateLegacyWorkspacePolicy(migrated, global), migrated);
});

test("released v1 and v2 migrate once while current and unknown schemas are preserved", () => {
  const previous = { version: 2, domains: { Code: [a], Data: [] }, pins: { Code: a },
    disabledModels: [b], conflicts: [], mode: "auto", enabled: false };
  const migrated = migrateLegacyWorkspacePolicy(previous);
  assert.deepEqual(migrated, { ...previous, version: POLICY_SCHEMA_VERSION });
  assert.equal(migrateLegacyWorkspacePolicy(migrated), migrated);
  assert.deepEqual(
    migratePreviousPolicy({ schemaVersion: 2, domains: { Code: [a] } }),
    { schemaVersion: POLICY_SCHEMA_VERSION, domains: { Code: [a] } },
  );
  const unknown = { schemaVersion: 9, custom: true };
  assert.equal(migratePreviousPolicy(unknown), unknown);
  for (const raw of [
    { version: POLICY_SCHEMA_VERSION, domains: { Code: [a] } },
    { version: 9, custom: true },
  ]) {
    assert.equal(migrateLegacyWorkspacePolicy(raw), raw);
  }
  assert.equal(normalizeWorkspaceModelPolicy({ version: 3, domains: {} }).disabledModels, null);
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
