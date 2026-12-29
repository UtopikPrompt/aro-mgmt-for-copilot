import * as path from "node:path";
import { setAroWebviewHtml } from "./host/panels";

const DOCUMENTATION_URL =
  "https://github.com/UtopikPrompt/aro-mgmt-for-copilot/blob/main/docs/testing/regression-runner.md";
const SETUP_STEPS = [
  "Clone the Aro Management repository and preserve the current worktree state.",
  "Run npm run dev:prepare.",
  "Launch the Development Extension Host with the prepared manifest overlay.",
  "Follow docs/testing/regression-runner.md for the approval and evidence workflow.",
  "Run npm run dev:clean when development validation is complete.",
].join("\n");

export function createRegressionStatusView({ vscode }: { vscode: typeof import("vscode") }) {
  let panel: import("vscode").WebviewPanel | null = null;
  function render(): void {
    if (!panel) return;
    const extensionUri = vscode.Uri.file(path.join(__dirname, ".."));
    setAroWebviewHtml(panel, extensionUri, "regression-status");
  }
  async function show(): Promise<void> {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.regressionStatus",
      "Regression setup needed",
      vscode.ViewColumn.Active,
      { enableScripts: true },
    );
    panel.onDidDispose(() => { panel = null; });
    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) return;
      if (message.type === "openDocumentation") {
        await vscode.env.openExternal(vscode.Uri.parse(DOCUMENTATION_URL));
      } else if (message.type === "copySetupSteps") {
        await vscode.env.clipboard.writeText(SETUP_STEPS);
        await vscode.window.showInformationMessage("Regression development setup steps copied.");
      }
    });
    render();
  }
  return { show };
}
