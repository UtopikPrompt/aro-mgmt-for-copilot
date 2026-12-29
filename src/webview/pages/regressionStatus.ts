import "../components";
import type { AroVsCodeApi, WebviewMessage } from "../messages";

declare function acquireVsCodeApi(): AroVsCodeApi;

const vscode = acquireVsCodeApi();

function postMessage(message: WebviewMessage): void {
  vscode.postMessage(message);
}

document.querySelector("#open-docs")?.addEventListener("click", () =>
  postMessage({ type: "openDocumentation" }));
document.querySelector("#copy-steps")?.addEventListener("click", () =>
  postMessage({ type: "copySetupSteps" }));
