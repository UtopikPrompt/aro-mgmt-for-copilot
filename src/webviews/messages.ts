export type PageId =
  | "agentCatalog"
  | "capabilityImport"
  | "controlCenter"
  | "diagnostics"
  | "evolution"
  | "judgeMetrics"
  | "regressionRunner"
  | "regressionStatus"
  | "routingHealth"
  | "routingInsights"
  | "routingMatrix";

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
  | { type: "setRoutingEnabled"; value: boolean | null }
  | { type: "setModelEnabled"; id: string; vendor: string; enabled: boolean }
  | { type: "addModelDomain"; domain: string; id: string; vendor: string }
  | { type: "removeModelDomain"; domain: string; id: string; vendor: string }
  | { type: "save" }
  | { type: "reset" }
  | { type: "startBatch"; catalogIds: string[]; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "continueBatch"; batchId: string; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "rerunBatch"; batchId: string; onFailPolicy: string; preflight: WebviewRegressionPreflight }
  | { type: "deleteBatch"; batchId: string }
  | { type: "resetState" }
  | { type: "setTab"; tab: "Agents" | "Skills" | "Publishing" }
  | { type: "selectItem"; id: string }
  | { type: "closeDetail" }
  | { type: "approveProposal"; id: string }
  | { type: "dismissProposal"; id: string }
  | { type: "restoreProposal"; id: string }
  | { type: "previewUpstream"; id: string }
  | { type: "feedbackAction"; action: "ignore" | "restore" | "delete"; id: string }
  | { type: "unknownCommand"; command: string };

export interface AroVsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
}
