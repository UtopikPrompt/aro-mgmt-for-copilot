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

export type HostToWebviewMessage =
  | { type: "state"; page: PageId; payload: unknown }
  | { type: "loading"; page: PageId }
  | { type: "error"; page: PageId; message: string };

export type WebviewToHostMessage =
  | { type: "openDocumentation" }
  | { type: "copySetupSteps" }
  | { type: "copyDiagnostics"; text: string }
  | { type: "openExternal"; url: string }
  | { type: "refresh"; page: PageId }
  | { type: "unknownCommand"; command: string };

export interface AroVsCodeApi {
  postMessage(message: WebviewToHostMessage): void;
}
