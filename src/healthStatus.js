const { isLiveModelInventory } = require("./modelInventorySnapshot");

function aggregateAroHealth({
  copilotPresent,
  copilotActive,
  pluginSupport,
  inventory,
  activeGeneration,
  terminalGeneration,
  routingEnabled = true,
} = {}) {
  if (activeGeneration?.state === "ACTIVE"
    || activeGeneration?.state === "PENDING_LATE_ALLOWED"
    || inventory?.inventoryStatus === "pending"
    || inventory?.inventoryState === "PENDING_LATE_ALLOWED") {
    return "Checking";
  }
  if (copilotPresent === false || copilotActive === false || pluginSupport === "disabled") {
    return "Setup";
  }
  if (pluginSupport == null || pluginSupport === "unknown") {
    return "Unknown";
  }
  if (routingEnabled === false
    || terminalGeneration?.state === "REJECTED"
    || inventory?.inventoryStatus === "cached-stale"
    || inventory?.inventoryStatus === "unavailable"
    || (inventory?.inventoryStatus === "cached-fresh"
      && inventory?.modelsSource === "identity-snapshot")) {
    return "Degraded";
  }
  if (isLiveModelInventory(inventory) && copilotPresent && copilotActive) {
    return "Healthy";
  }
  return "Unknown";
}

module.exports = { aggregateAroHealth };
