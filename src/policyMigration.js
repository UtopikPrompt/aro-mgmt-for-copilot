// One-time, idempotent conversion of legacy model policy state into version 3.
// Legacy candidate assignments are discarded; task routing remains dynamic.

const POLICY_SCHEMA_VERSION = 3;
const PREVIOUS_POLICY_SCHEMA_VERSION = 2;
function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function migrateLegacyPolicy(legacy) {
  const source = isPlainObject(legacy) ? legacy : {};
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof source.enabled === "boolean" ? { enabled: source.enabled } : {}),
    ...(Array.isArray(source.disabledModels) ? { disabledModels: source.disabledModels } : {}),
  };
}

// Current and previous schemas keep only policy inputs in the active schema.
// Unknown schema versions are returned as-is so they stay read-only.
function migratePreviousPolicy(previous) {
  if (!isPlainObject(previous)
    || (previous.schemaVersion !== undefined
      && ![PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION]
        .includes(previous.schemaVersion))) {
    return previous;
  }
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof previous.enabled === "boolean" ? { enabled: previous.enabled } : {}),
    ...(Array.isArray(previous.disabledModels) ? { disabledModels: previous.disabledModels } : {}),
    ...(typeof previous.mode === "string" ? { mode: previous.mode } : {}),
  };
}

// Version 1 workspace policies migrate; previous and current versions shed
// stale legacy migration metadata. Unknown schemas are preserved.
function migrateLegacyWorkspacePolicy(raw) {
  if (isPlainObject(raw)
    && [PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(raw.version)) {
    return {
      version: POLICY_SCHEMA_VERSION,
      ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
      ...(typeof raw.mode === "string" ? { mode: raw.mode } : {}),
      ...(Array.isArray(raw.disabledModels) ? { disabledModels: raw.disabledModels } : {}),
    };
  }
  if (!isPlainObject(raw) || raw.version !== 1) return raw;
  return {
    version: POLICY_SCHEMA_VERSION,
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
    ...(typeof raw.mode === "string" ? { mode: raw.mode } : {}),
    ...(Array.isArray(raw.disabledModels) ? { disabledModels: raw.disabledModels } : {}),
  };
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
  POLICY_SCHEMA_VERSION,
  PREVIOUS_POLICY_SCHEMA_VERSION,
  migrateLegacyCapabilities,
  migrateLegacyPolicy,
  migrateLegacyWorkspacePolicy,
  migratePreviousPolicy,
};
