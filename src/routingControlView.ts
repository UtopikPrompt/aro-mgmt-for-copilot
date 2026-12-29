export const CONTROL_COMMANDS = Object.freeze({
  openEvolution: "aro-mgmt.openEvolution",
  openRoutingHealth: "aro-mgmt.openRoutingHealth",
  openRoutingInsights: "aro-mgmt.openRoutingInsights",
  openControlCenter: "aro-mgmt.openControlCenter",
  openJudgeMetrics: "aro-mgmt.openJudgeMetrics",
  openAgentCatalog: "aro-mgmt.openAgentCatalog",
  openModelSettings: "aro-mgmt.openModelSettings",
});

export function normalizeDefaultRoutingScope(value: unknown): "global" | "workspace" {
  return value === "workspace" ? "workspace" : "global";
}
