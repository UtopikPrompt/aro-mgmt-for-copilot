export type WebviewMessage =
  | { type: "openDocumentation" }
  | { type: "copySetupSteps" };

export interface AroVsCodeApi {
  postMessage(message: WebviewMessage): void;
}
