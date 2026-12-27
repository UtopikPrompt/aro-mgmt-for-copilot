// One-time, idempotent conversion of legacy model policy state into version 3.
// Simple legacy domain lists become routing tie-break orders; difficulty-specific
// candidate assignments are discarded.

const POLICY_SCHEMA_VERSION = 3;
const PREVIOUS_POLICY_SCHEMA_VERSION = 2;
function isPlainObject(value) {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function migrateCandidateOrder(source, { acceptDomains = false } = {}) {
  const explicit = isPlainObject(source?.candidateOrder)
    ? source.candidateOrder
    : acceptDomains && isPlainObject(source?.domains)
      ? source.domains
      : {};
  const migrated = {};
  for (const [domain, value] of Object.entries(explicit)) {
    if (typeof domain !== "string" || !domain.trim() || !Array.isArray(value)) continue;
    const seen = new Set();
    const candidates = [];
    for (const candidate of value) {
      if (!isPlainObject(candidate)
        || typeof candidate.vendor !== "string" || !candidate.vendor.trim()
        || typeof candidate.id !== "string" || !candidate.id.trim()) continue;
      const normalized = {
        vendor: candidate.vendor.trim(),
        id: candidate.id.trim(),
      };
      const key = `${normalized.vendor}\u0000${normalized.id}`;
      if (seen.has(key)) continue;
      seen.add(key);
      candidates.push(normalized);
    }
    if (candidates.length) migrated[domain.trim()] = candidates;
  }
  return migrated;
}

function migrateLegacyPolicy(legacy) {
  const source = isPlainObject(legacy) ? legacy : {};
  const candidateOrder = migrateCandidateOrder(source);
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof source.enabled === "boolean" ? { enabled: source.enabled } : {}),
    ...(Array.isArray(source.disabledModels) ? { disabledModels: source.disabledModels } : {}),
    ...(Object.keys(candidateOrder).length ? { candidateOrder } : {}),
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
  const candidateOrder = migrateCandidateOrder(previous, {
    acceptDomains: previous.schemaVersion === PREVIOUS_POLICY_SCHEMA_VERSION,
  });
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof previous.enabled === "boolean" ? { enabled: previous.enabled } : {}),
    ...(Array.isArray(previous.disabledModels) ? { disabledModels: previous.disabledModels } : {}),
    ...(typeof previous.mode === "string" ? { mode: previous.mode } : {}),
    ...(Object.keys(candidateOrder).length ? { candidateOrder } : {}),
  };
}

// Version 1 workspace policies migrate; previous and current versions shed
// stale legacy migration metadata. Unknown schemas are preserved.
function migrateLegacyWorkspacePolicy(raw) {
  if (isPlainObject(raw)
    && [PREVIOUS_POLICY_SCHEMA_VERSION, POLICY_SCHEMA_VERSION].includes(raw.version)) {
    const candidateOrder = migrateCandidateOrder(raw, {
      acceptDomains: raw.version === PREVIOUS_POLICY_SCHEMA_VERSION,
    });
    return {
      version: POLICY_SCHEMA_VERSION,
      ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
      ...(typeof raw.mode === "string" ? { mode: raw.mode } : {}),
      ...(Array.isArray(raw.disabledModels) ? { disabledModels: raw.disabledModels } : {}),
      ...(Object.keys(candidateOrder).length ? { candidateOrder } : {}),
    };
  }
  if (!isPlainObject(raw) || raw.version !== 1) return raw;
  const candidateOrder = migrateCandidateOrder(raw);
  return {
    version: POLICY_SCHEMA_VERSION,
    ...(typeof raw.enabled === "boolean" ? { enabled: raw.enabled } : {}),
    ...(typeof raw.mode === "string" ? { mode: raw.mode } : {}),
    ...(Array.isArray(raw.disabledModels) ? { disabledModels: raw.disabledModels } : {}),
    ...(Object.keys(candidateOrder).length ? { candidateOrder } : {}),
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
