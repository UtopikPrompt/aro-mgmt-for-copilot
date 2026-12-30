import * as path from "node:path";
import {
  replaceAroWorkbenchMessageListener,
  showAroWorkbench,
  switchAroWorkbenchPage,
} from "./host/panels";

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
  async function show(): Promise<void> {
    const extensionUri = vscode.Uri.file(path.join(__dirname, ".."));
    if (panel) {
      switchAroWorkbenchPage(
        panel,
        extensionUri,
        "regressionStatus",
        "Regression setup needed",
      );
      panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    panel = showAroWorkbench({
      vscode,
      extensionUri,
      page: "regressionStatus",
      title: "Regression setup needed",
    });
    panel.onDidDispose(() => { panel = null; });
    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) return;
      if (message.type === "openDocumentation") {
        await vscode.env.openExternal(vscode.Uri.parse(DOCUMENTATION_URL));
      } else if (message.type === "copySetupSteps") {
        await vscode.env.clipboard.writeText(SETUP_STEPS);
        await vscode.window.showInformationMessage("Regression development setup steps copied.");
      }
    });
  }
  return { show };
}
