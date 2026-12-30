import { isLiveModelInventory } from "./model-inventory-snapshot";

interface GenerationHealth {
  readonly state?: "ACTIVE" | "PENDING_LATE_ALLOWED" | "REJECTED" | string | undefined;
}

interface InventoryHealth {
  readonly inventoryStatus?: "pending" | "cached-fresh" | "cached-stale" | "unavailable" | "unknown" | string | undefined;
  readonly inventoryState?: "PENDING_LATE_ALLOWED" | "SUCCEEDED" | string | undefined;
  readonly modelsSource?: "live" | "identity-snapshot" | string | undefined;
}

export interface AroHealthInput {
  readonly copilotPresent?: boolean | undefined;
  readonly copilotActive?: boolean | undefined;
  readonly pluginSupport?: "disabled" | "unknown" | null | string | undefined;
  readonly inventory?: InventoryHealth | undefined;
  readonly activeGeneration?: GenerationHealth | undefined;
  readonly terminalGeneration?: GenerationHealth | undefined;
  readonly routingEnabled?: boolean | undefined;
}

function aggregateAroHealth({
  copilotPresent,
  copilotActive,
  pluginSupport,
  inventory,
  activeGeneration,
  terminalGeneration,
  routingEnabled = true,
}: AroHealthInput = {}): "Checking" | "Setup" | "Unknown" | "Degraded" | "Healthy" {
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

export { aggregateAroHealth };