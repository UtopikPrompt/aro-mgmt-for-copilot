// One-time, idempotent conversion of version 1 (per-difficulty) and version 2
// (domain-only) model policy state into version 3. Legacy state is only read;
// nothing here chooses one legacy bucket over another, and no task complexity is
// derived from historical difficulty.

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

// Succeeds only when the within-list precedence constraints allow exactly one
// total order.
function mergeOrderedLists(lists) {
  const nodes = new Map();
  const edges = new Map();
  const incoming = new Map();
  for (const list of lists) {
    for (const candidate of list) {
      const key = identityOf(candidate);
      if (!nodes.has(key)) {
        nodes.set(key, candidate);
        edges.set(key, new Set());
        incoming.set(key, 0);
      }
    }
    for (let index = 1; index < list.length; index += 1) {
      const from = identityOf(list[index - 1]);
      const to = identityOf(list[index]);
      if (!edges.get(from).has(to)) {
        edges.get(from).add(to);
        incoming.set(to, incoming.get(to) + 1);
      }
    }
  }
  const ready = [...nodes.keys()].filter((key) => incoming.get(key) === 0);
  const candidates = [];
  while (ready.length) {
    if (ready.length > 1) return { status: "conflict", reason: "ambiguous-order" };
    const key = ready.pop();
    candidates.push(nodes.get(key));
    for (const next of edges.get(key)) {
      incoming.set(next, incoming.get(next) - 1);
      if (incoming.get(next) === 0) ready.push(next);
    }
  }
  return candidates.length === nodes.size
    ? { status: "merged", candidates }
    : { status: "conflict", reason: "contradictory-order" };
}

function migrateLegacyCells(cells) {
  const defined = LEGACY_CELLS.filter((cell) => Object.hasOwn(cells, cell));
  if (!defined.length) return { status: "unset" };
  const lists = defined.map((cell) => normalizeLegacyList(cells[cell]));
  if (lists.every((list) => !list.length)) {
    return defined.length === LEGACY_CELLS.length
      ? { status: "merged", candidates: [] }
      : { status: "conflict", reason: "ambiguous-empty" };
  }
  if (lists.some((list) => !list.length)) {
    return { status: "conflict", reason: "ambiguous-empty" };
  }
  return mergeOrderedLists(lists);
}

// `inherited` holds the global cells a workspace domain inherited, so the
// merged workspace list keeps the previous effective behavior.
function migrateLegacyDomains(legacyDomains, inherited = {}) {
  const domains = {};
  const conflicts = [];
  for (const [domain, value] of Object.entries(isPlainObject(legacyDomains) ? legacyDomains : {})) {
    if (!isPlainObject(value) || !LEGACY_CELLS.some((cell) => Object.hasOwn(value, cell))) continue;
    const cells = { ...(isPlainObject(inherited?.[domain]) ? inherited[domain] : {}), ...value };
    const result = migrateLegacyCells(cells);
    if (result.status === "merged") {
      domains[domain] = result.candidates;
    } else if (result.status === "conflict") {
      conflicts.push({
        domain,
        reason: result.reason,
        sources: Object.fromEntries(LEGACY_CELLS
          .filter((cell) => Object.hasOwn(cells, cell))
          .map((cell) => [cell, normalizeLegacyList(cells[cell])])),
      });
    }
  }
  return { domains, conflicts };
}

function migrateLegacyPolicy(legacy) {
  const source = isPlainObject(legacy) ? legacy : {};
  const { domains, conflicts } = migrateLegacyDomains(source.domains);
  return {
    schemaVersion: POLICY_SCHEMA_VERSION,
    ...(typeof source.enabled === "boolean" ? { enabled: source.enabled } : {}),
    domains,
    ...(Array.isArray(source.disabledModels) ? { disabledModels: source.disabledModels } : {}),
    pins: {},
    conflicts,
  };
}

// Version 2 lists, pins, disabled models and conflicts carry over unchanged.
// Unknown schema versions are returned as-is so they stay read-only.
function migratePreviousPolicy(previous) {
  if (!isPlainObject(previous)
    || (previous.schemaVersion !== undefined
      && previous.schemaVersion !== PREVIOUS_POLICY_SCHEMA_VERSION)) {
    return previous;
  }
  return { ...previous, schemaVersion: POLICY_SCHEMA_VERSION };
}

// Returns the raw value unchanged unless it is a version 1 or 2 workspace
// policy, so current and unknown schemas are preserved.
function migrateLegacyWorkspacePolicy(raw, legacyGlobal) {
  if (isPlainObject(raw) && raw.version === PREVIOUS_POLICY_SCHEMA_VERSION) {
    return { ...raw, version: POLICY_SCHEMA_VERSION };
  }
  if (!isPlainObject(raw) || raw.version !== 1) return raw;
  const { domains, conflicts } = migrateLegacyDomains(raw.domains, legacyGlobal?.domains);
  return {
    ...raw,
    version: POLICY_SCHEMA_VERSION,
    domains,
    pins: {},
    conflicts,
    migrationSource: { version: 1, domains: raw.domains ?? {} },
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
  LEGACY_CELLS,
  POLICY_SCHEMA_VERSION,
  PREVIOUS_POLICY_SCHEMA_VERSION,
  mergeOrderedLists,
  migrateLegacyCapabilities,
  migrateLegacyDomains,
  migrateLegacyPolicy,
  migrateLegacyWorkspacePolicy,
  migratePreviousPolicy,
};
