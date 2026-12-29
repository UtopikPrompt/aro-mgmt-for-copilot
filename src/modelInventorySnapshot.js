const MODEL_INVENTORY_SNAPSHOT_KEY = "aro-mgmt.modelInventorySnapshot.v1";
const MODEL_INVENTORY_SNAPSHOT_SCHEMA = 1;
const MODEL_INVENTORY_SNAPSHOT_TTL_MS = 60_000;
const ROUTING_MATRIX_CACHE_KEY = "aro-mgmt.routingMatrixCache.v1";
const ROUTING_MATRIX_CACHE_SCHEMA = 1;

function normalizeModelInventorySelection(models) {
  if (!Array.isArray(models)) {
    throw new Error("The VS Code Chat model inventory response was not a list.");
  }

  const seen = new Set();
  const identities = [];
  const uniqueModels = [];
  for (const model of models) {
    if (!model || typeof model !== "object"
      || typeof model.vendor !== "string"
      || typeof model.id !== "string") {
      throw new Error("The VS Code Chat model inventory contains a malformed model identity.");
    }
    const vendor = model.vendor.trim().toLowerCase();
    const id = model.id.trim();
    if (!vendor || !id || vendor.length > 300 || id.length > 300) {
      throw new Error("The VS Code Chat model inventory contains a malformed model identity.");
    }
    const key = `${vendor}\u0000${id}`;
    if (seen.has(key)) continue;
    seen.add(key);
    identities.push({ vendor, id });
    uniqueModels.push({ ...model, vendor, id });
  }
  return { identities, uniqueModels };
}

function createModelInventorySnapshot(identities, now = Date.now()) {
  return {
    schema: MODEL_INVENTORY_SNAPSHOT_SCHEMA,
    checkedAt: new Date(now).toISOString(),
    models: identities.map(({ vendor, id }) => ({ vendor, id })),
  };
}

function readModelInventorySnapshot(value, now = Date.now(), ttlMs =
  MODEL_INVENTORY_SNAPSHOT_TTL_MS) {
  if (value === undefined || value === null) {
    return {
      inventoryStatus: "unavailable",
      inventoryAgeMs: null,
      reason: "No VS Code Chat model inventory snapshot is available.",
    };
  }
  if (!value || typeof value !== "object" || Array.isArray(value)
    || value.schema !== MODEL_INVENTORY_SNAPSHOT_SCHEMA
    || typeof value.checkedAt !== "string"
    || !Array.isArray(value.models)) {
    return {
      inventoryStatus: "unavailable",
      inventoryAgeMs: null,
      reason: "The saved VS Code Chat model inventory snapshot is malformed.",
    };
  }
  const checkedAtMs = Date.parse(value.checkedAt);
  if (!Number.isFinite(checkedAtMs)
    || value.checkedAt !== new Date(checkedAtMs).toISOString()) {
    return {
      inventoryStatus: "unavailable",
      inventoryAgeMs: null,
      reason: "The saved VS Code Chat model inventory snapshot is malformed.",
    };
  }
  let normalized;
  try {
    normalized = normalizeModelInventorySelection(value.models);
  } catch {
    return {
      inventoryStatus: "unavailable",
      inventoryAgeMs: null,
      reason: "The saved VS Code Chat model inventory snapshot is malformed.",
    };
  }
  if (normalized.identities.length !== value.models.length
    || value.models.some((model) => Object.keys(model).sort().join(",") !== "id,vendor")) {
    return {
      inventoryStatus: "unavailable",
      inventoryAgeMs: null,
      reason: "The saved VS Code Chat model inventory snapshot is malformed.",
    };
  }
  const ageMs = Math.max(0, now - checkedAtMs);
  if (checkedAtMs > now) {
    return {
      inventoryStatus: "unavailable",
      inventoryCheckedAt: value.checkedAt,
      inventoryAgeMs: ageMs,
      reason: "The saved VS Code Chat model inventory snapshot is malformed.",
    };
  }
  return {
    inventoryStatus: ageMs >= ttlMs ? "cached-stale" : "cached-fresh",
    inventoryCheckedAt: value.checkedAt,
    inventoryAgeMs: ageMs,
    modelsSource: "identity-snapshot",
    models: normalized.identities,
    ...(ageMs >= ttlMs
      ? { reason: "The saved VS Code Chat model inventory snapshot is stale." }
      : {}),
  };
}

function readFreshModelInventorySnapshot(value, now = Date.now(), ttlMs =
  MODEL_INVENTORY_SNAPSHOT_TTL_MS) {
  const inventory = readModelInventorySnapshot(value, now, ttlMs);
  if (inventory.inventoryStatus === "cached-fresh") return inventory;
  if (inventory.inventoryStatus !== "cached-stale") return inventory;
  return {
    inventoryStatus: "unavailable",
    inventoryCheckedAt: inventory.inventoryCheckedAt,
    inventoryAgeMs: inventory.inventoryAgeMs,
    reason: "The saved VS Code Chat model inventory snapshot has expired.",
  };
}

function isLiveModelInventory(inventory) {
  return inventory?.inventoryStatus === "cached-fresh"
    && inventory?.modelsSource === "live"
    && Array.isArray(inventory?.models);
}

function reconcileLiveModelInventory(value, terminal, now = Date.now()) {
  if (terminal?.state !== "SUCCEEDED"
    || !terminal.result?.snapshot
    || !Array.isArray(terminal.result?.models)) {
    return null;
  }
  const snapshot = readModelInventorySnapshot(value, now);
  if (!snapshot.inventoryCheckedAt
    || snapshot.inventoryCheckedAt !== terminal.result.snapshot.checkedAt) {
    return null;
  }
  let normalized;
  try {
    normalized = normalizeModelInventorySelection(terminal.result.models);
  } catch {
    return null;
  }
  const snapshotKeys = new Set(snapshot.models.map(({ vendor, id }) =>
    `${vendor}\u0000${id}`));
  const terminalKeys = new Set(normalized.identities.map(({ vendor, id }) =>
    `${vendor}\u0000${id}`));
  if (snapshotKeys.size !== terminalKeys.size
    || [...snapshotKeys].some((key) => !terminalKeys.has(key))) {
    return null;
  }
  return {
    ...snapshot,
    inventoryStatus: "cached-fresh",
    inventoryState: "SUCCEEDED",
    modelsSource: "live",
    models: normalized.uniqueModels,
  };
}

function routingMatrixCacheScore(rank, rankOf) {
  return Math.round(rank / rankOf * 100);
}

function routingMatrixCacheRarity(score) {
  return score < 20
    ? "poor"
    : score < 40
      ? "common"
      : score < 60
        ? "uncommon"
        : score < 80
          ? "rare"
          : score < 100
            ? "epic"
            : "legendary";
}

function createRoutingMatrixCache(rankings, now = Date.now()) {
  const rankingEntries = rankings instanceof Map
    ? rankings.entries()
    : Object.entries(rankings && typeof rankings === "object" ? rankings : {});
  return {
    schema: ROUTING_MATRIX_CACHE_SCHEMA,
    checkedAt: new Date(now).toISOString(),
    rankings: Object.fromEntries(
      [...rankingEntries].map(([domain, candidates]) => [
        domain,
        (Array.isArray(candidates) ? candidates : []).map((candidate) => {
          const score = routingMatrixCacheScore(candidate.rank, candidate.rankOf);
          return {
            vendor: candidate.vendor,
            id: candidate.id,
            rank: candidate.rank,
            rankOf: candidate.rankOf,
            score,
            rarity: routingMatrixCacheRarity(score),
            rankReason: typeof candidate.rankReason === "string"
              ? candidate.rankReason
              : "cached",
          };
        }),
      ]),
    ),
  };
}

function readRoutingMatrixCache(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)
    || value.schema !== ROUTING_MATRIX_CACHE_SCHEMA
    || typeof value.checkedAt !== "string"
    || !value.rankings || typeof value.rankings !== "object"
    || Array.isArray(value.rankings)) {
    return { cacheStatus: "unavailable", rankings: {} };
  }
  const checkedAtMs = Date.parse(value.checkedAt);
  if (!Number.isFinite(checkedAtMs)
    || value.checkedAt !== new Date(checkedAtMs).toISOString()) {
    return { cacheStatus: "unavailable", rankings: {} };
  }
  const rankings = {};
  for (const [domain, candidates] of Object.entries(value.rankings)) {
    if (typeof domain !== "string" || !domain || !Array.isArray(candidates)) {
      return { cacheStatus: "unavailable", rankings: {} };
    }
    const seen = new Set();
    const normalized = [];
    for (const candidate of candidates) {
      if (!candidate || typeof candidate !== "object"
        || typeof candidate.vendor !== "string"
        || !candidate.vendor.trim()
        || typeof candidate.id !== "string"
        || !candidate.id.trim()
        || !Number.isInteger(candidate.rank)
        || candidate.rank < 1
        || !Number.isInteger(candidate.rankOf)
        || candidate.rankOf < 1
        || candidate.rank > candidate.rankOf) {
        return { cacheStatus: "unavailable", rankings: {} };
      }
      const score = routingMatrixCacheScore(candidate.rank, candidate.rankOf);
      if (candidate.score !== undefined
        && (candidate.score !== score || !Number.isInteger(candidate.score))) {
        return { cacheStatus: "unavailable", rankings: {} };
      }
      if (candidate.rarity !== undefined
        && candidate.rarity !== routingMatrixCacheRarity(score)) {
        return { cacheStatus: "unavailable", rankings: {} };
      }
      const key = `${candidate.vendor}\u0000${candidate.id}`;
      if (seen.has(key)) {
        return { cacheStatus: "unavailable", rankings: {} };
      }
      seen.add(key);
      normalized.push({
        vendor: candidate.vendor,
        id: candidate.id,
        rank: candidate.rank,
        rankOf: candidate.rankOf,
        score,
        rarity: routingMatrixCacheRarity(score),
        rankReason: typeof candidate.rankReason === "string"
          ? candidate.rankReason
          : "cached",
      });
    }
    rankings[domain] = normalized;
  }
  return {
    cacheStatus: "available",
    checkedAt: value.checkedAt,
    rankings,
  };
}

module.exports = {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  MODEL_INVENTORY_SNAPSHOT_SCHEMA,
  MODEL_INVENTORY_SNAPSHOT_TTL_MS,
  ROUTING_MATRIX_CACHE_KEY,
  ROUTING_MATRIX_CACHE_SCHEMA,
  normalizeModelInventorySelection,
  createModelInventorySnapshot,
  readModelInventorySnapshot,
  readFreshModelInventorySnapshot,
  isLiveModelInventory,
  reconcileLiveModelInventory,
  createRoutingMatrixCache,
  readRoutingMatrixCache,
};
