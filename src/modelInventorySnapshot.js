const MODEL_INVENTORY_SNAPSHOT_KEY = "aro-mgmt.modelInventorySnapshot.v1";
const MODEL_INVENTORY_SNAPSHOT_SCHEMA = 1;
const MODEL_INVENTORY_SNAPSHOT_TTL_MS = 60_000;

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
    const vendor = model.vendor.trim();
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

function readFreshModelInventorySnapshot(value, now = Date.now(), ttlMs =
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
  if (checkedAtMs > now || ageMs >= ttlMs) {
    return {
      inventoryStatus: "unavailable",
      inventoryCheckedAt: value.checkedAt,
      inventoryAgeMs: ageMs,
      reason: checkedAtMs > now
        ? "The saved VS Code Chat model inventory snapshot is malformed."
        : "The saved VS Code Chat model inventory snapshot has expired.",
    };
  }
  return {
    inventoryStatus: "cached-fresh",
    inventoryCheckedAt: value.checkedAt,
    inventoryAgeMs: ageMs,
    models: normalized.identities,
  };
}

module.exports = {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  MODEL_INVENTORY_SNAPSHOT_SCHEMA,
  MODEL_INVENTORY_SNAPSHOT_TTL_MS,
  normalizeModelInventorySelection,
  createModelInventorySnapshot,
  readFreshModelInventorySnapshot,
};
