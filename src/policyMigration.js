// One-time, idempotent conversion of version 1 (per-difficulty) and version 2
// (domain-only) model policy state into version 3. Legacy state is only read,
// and task complexity is not derived from historical difficulty.

const POLICY_SCHEMA_VERSION = 3;
const PREVIOUS_POLICY_SCHEMA_VERSION = 2;
const LEGACY_CELLS = Object.freeze(["easy", "standard", "complex"]);

function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function identityOf(candidate) {
  return `${candidate.vendor}\u0000${candidate.id}`;
}

function normalizeLegacyList(value) {
  const seen = new Set();
  const list = [];
  for (const entry of Array.isArray(value) ? value : [value]) {
    if (!entry || typeof entry.id !== "string" || !entry.id
      || typeof entry.vendor !== "string" || !entry.vendor) continue;
    if (seen.has(identityOf(entry))) continue;
    seen.add(identityOf(entry));
    list.push({
      id: entry.id,
      vendor: entry.vendor,
      name: typeof entry.name === "string" ? entry.name : entry.id,
    });
  }
  return list;
}

function migrateLegacyCells(cells) {
  if (!LEGACY_CELLS.some((cell) => Object.hasOwn(cells, cell))) return null;
  const seen = new Set();
  const candidates = [];
  for (const cell of LEGACY_CELLS) {
    if (!Object.hasOwn(cells, cell)) continue;
    for (const candidate of normalizeLegacyList(cells[cell])) {
      const key = identityOf(candidate);
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(candidate);
    }
  }
  return candidates;
}

function migrateLegacyDomains(legacyDomains) {
  const domains = {};
  for (const [domain, value] of Object.entries(isPlainObject(legacyDomains) ? legacyDomains : {})) {
    if (!isPlainObject(value) || !LEGACY_CELLS.some((cell) => Object.hasOwn(value, cell))) continue;
    domains[domain] = migrateLegacyCells(value);
  }
  return domains;
}

function migrateLegacyPolicy(legacy) {
  const source = isPlainObject(legacy) ? legacy : {};
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof source.enabled === "boolean" ? { enabled: source.enabled } : {}),
    domains: migrateLegacyDomains(source.domains),
    ...(Array.isArray(source.disabledModels) ? { disabledModels: source.disabledModels } : {}),
    pins: {},
  };
}

function withoutLegacyOrderState(value, versionProperty) {
  const cleaned = { ...value };
  delete cleaned.conflicts;
  delete cleaned.migrationSource;
  cleaned[versionProperty] = POLICY_SCHEMA_VERSION;
  return cleaned;
}

// Current and previous schemas shed stale order-choice migration metadata.
// Unknown schema versions are returned as-is so they stay read-only.
function migratePreviousPolicy(previous) {
  if (!isPlainObject(previous)
    || (previous.schemaVersion !== undefined
      && ![PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION]
        .includes(previous.schemaVersion))) {
    return previous;
  }
  return withoutLegacyOrderState(previous, "schemaVersion");
}

// Version 1 workspace policies migrate; previous and current versions shed
// stale legacy migration metadata. Unknown schemas are preserved.
function migrateLegacyWorkspacePolicy(raw) {
  if (isPlainObject(raw)
    && [PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(raw.version)) {
    return withoutLegacyOrderState(raw, "version");
  }
  if (!isPlainObject(raw) || raw.version !== 1) return raw;
  return withoutLegacyOrderState({
    ...raw,
    domains: migrateLegacyDomains(raw.domains),
    pins: {},
  }, "version");
}

// Migrated capabilities are unreviewed: research progress is not carried over
// and difficulty-specific benchmark ranks are not promoted.
function migrateLegacyCapabilities(legacy) {
  const seen = new Set();
  const migrated = [];
  for (const entry of Array.isArray(legacy) ? legacy : []) {
    if (typeof entry?.id !== "string" || typeof entry?.vendor !== "string"
      || typeof entry?.domain !== "string") continue;
    const key = `${entry.vendor}\u0000${entry.id}\u0000${entry.domain}`;
    if (seen.has(key)) continue;
    seen.add(key);
    migrated.push({ id: entry.id, vendor: entry.vendor, domain: entry.domain });
  }
  return migrated;
}

module.exports = {
  LEGACY_CELLS,
  POLICY_SCHEMA_VERSION,
  PREVIOUS_POLICY_SCHEMA_VERSION,
  migrateLegacyCapabilities,
  migrateLegacyDomains,
  migrateLegacyPolicy,
  migrateLegacyWorkspacePolicy,
  migratePreviousPolicy,
};
