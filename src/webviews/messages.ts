export type PageId =
  | "agent-catalog"
  | "capability-import"
  | "control-center"
  | "diagnostics"
  | "evolution"
  | "judge-metrics"
  | "regression-runner"
  | "regression-status"
  | "routing-health"
  | "routing-insights"
  | "routing-matrix";

export interface WebviewRegressionPreflight {
  readonly confirmed: boolean;
  readonly worktreePreserved: boolean;
  readonly profileIsolated: boolean;
}

export type HostToWebviewMessage =
  | { type: "state"; page: PageId; payload: unknown }
  | { type: "loading"; page: PageId }
  | { type: "error"; page: PageId; message: string };

export type WebviewToHostMessage =
  | { type: "openDocumentation" }
  | { type: "copySetupSteps" }
  | { type: "copyDraft" }
  | { type: "openDraft" }
  | { type: "copyDiagnostics"; text: string }
  | { type: "openExternal"; url: string }
  | { type: "refresh"; page: PageId }
  | { type: "openAgentDefinition"; id: string }
  | { type: "changeClassification"; id: string; domain: string | null }
  | { type: "dashboardAction"; action: "toggle-routing" | "refresh-inventory" }
  | { type: "openControl"; control: string }
  | { type: "openRoutingInsights" }
  | { type: "openEvolution" }
  | { type: "openCapabilityImport"; provider?: string }
  | { type: "selectCapabilityProvider"; provider: string }
  | { type: "exportCapabilities"; provider: string }
  | { type: "importCapabilities"; provider: string }
  | { type: "applyCapabilityImport"; provider: string }
  | { type: "cancelCapabilityImport"; provider: string }
  | { type: "refreshInventory" }
  | { type: "select"; targetType: "global" | "workspace" }
  | { type: "selectSection"; section: "matrix" | "capabilities" }
  | { type: "setRoutingEnabled"; value: boolean }
  | { type: "setModelEnabled"; id: string; vendor: string; enabled: boolean }
  | { type: "setDomainModel"; domain: string; id: string; vendor: string }
  | { type: "save" }
  | { type: "reset" }
  | { type: "startBatch"; catalogIds: string[]; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "continueBatch"; batchId: string; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "rerunBatch"; batchId: string; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "deleteBatch"; batchId: string }
  | { type: "resetState" }
  | { type: "setTab"; tab: "Agents" | "Skills" }
  | { type: "selectItem"; id: string }
  | { type: "closeDetail" }
  | { type: "newProposal"; category: "Agent" | "Skill" }
  | { type: "seedProposal"; id: string }
  | { type: "editProposal"; id: string }
  | { type: "saveProposal"; values: Record<string, unknown> }
  | { type: "cancelEditor"; dirty: boolean }
  | { type: "deleteProposal"; id: string }
  | { type: "previewUpstream"; id: string }
  | { type: "installAroSkills" }
  | { type: "feedbackAction"; action: "ignore" | "restore" | "delete"; id: string }
  | { type: "unknownCommand"; command: string };

export interface AroVsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
}
