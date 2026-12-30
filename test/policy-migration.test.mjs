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
} = require("../dist/host/policy-migration.cjs");
const {
  normalizeCandidateOrders,
  normalizeWorkspaceModelPolicy,
} = require("../dist/host/agent-manager.cjs");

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

test("v2 domain lists migrate into exact candidate orders and v3 orders are preserved", () => {
  const previous = { version: 2, domains: { Code: [a], Data: [] },
    disabledModels: [b], conflicts: [{ domain: "Debug" }],
    migrationSource: { version: 1, domains: {} }, mode: "auto", enabled: false };
  const migrated = migrateLegacyWorkspacePolicy(previous);
  assert.deepEqual(migrated, {
    version: POLICY_SCHEMA_VERSION,
    disabledModels: previous.disabledModels,
    mode: previous.mode,
    enabled: previous.enabled,
    candidateOrder: {
      Code: [{ vendor: a.vendor, id: a.id }],
    },
  });
  assert.deepEqual(migrateLegacyWorkspacePolicy(migrated), migrated);
  assert.deepEqual(
    migratePreviousPolicy({
      schemaVersion: 2,
      domains: { Code: [a] },
      conflicts: [{ domain: "Code" }],
      migrationSource: { version: 1 },
    }),
    {
      schemaVersion: POLICY_SCHEMA_VERSION,
      candidateOrder: {
        Code: [{ vendor: a.vendor, id: a.id }],
      },
    },
  );
  assert.deepEqual(
    migratePreviousPolicy({
      schemaVersion: POLICY_SCHEMA_VERSION,
      domains: { Code: [a] },
      conflicts: [{ domain: "Code" }],
      migrationSource: { version: 1 },
      candidateOrder: {
        Code: [a, b, a, { vendor: " provider ", id: " a " }],
      },
    }),
    {
      schemaVersion: POLICY_SCHEMA_VERSION,
      candidateOrder: {
        Code: [
          { vendor: a.vendor, id: a.id },
          { vendor: b.vendor, id: b.id },
        ],
      },
    },
  );
  const unknown = { schemaVersion: 9, custom: true };
  assert.equal(migratePreviousPolicy(unknown), unknown);
  const staleCurrent = {
    version: POLICY_SCHEMA_VERSION,
    domains: { Code: [a] },
    conflicts: [{ domain: "Code" }],
    migrationSource: { version: 1 },
    candidateOrder: {
      Code: [{ vendor: "provider", id: "b" }],
    },
  };
  assert.deepEqual(
    migrateLegacyWorkspacePolicy(staleCurrent),
    {
      version: POLICY_SCHEMA_VERSION,
      candidateOrder: {
        Code: [{ vendor: "provider", id: "b" }],
      },
    },
  );
  const future = { version: 9, custom: true };
  assert.equal(migrateLegacyWorkspacePolicy(future), future);
  const normalized = normalizeWorkspaceModelPolicy(staleCurrent);
  assert.equal(normalized.disabledModels, null);
  assert.equal(Object.hasOwn(normalized, "conflicts"), false);
  assert.deepEqual(normalized.candidateOrder.Code, [
    { vendor: "provider", id: "b" },
  ]);
});

test("candidate orders normalize exact vendor/id pairs per canonical domain", () => {
  const orders = normalizeCandidateOrders({
    Code: [
      a,
      { vendor: "provider", id: "a", name: "ignored" },
      b,
      { vendor: "", id: "bad" },
      null,
    ],
    Data: "not-an-array",
    Unknown: [a],
  });
  assert.deepEqual(orders, {
    Code: [
      { vendor: "provider", id: "a" },
      { vendor: "provider", id: "b" },
    ],
  });
  assert.deepEqual(normalizeCandidateOrders(null), {});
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
