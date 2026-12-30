import { collectDiagnostics } from "../diagnostics";
import { createDiagnosticsView } from "../diagnostics-view";

export function createDiagnosticsOrchestration({
  vscode,
  output,
}: {
  readonly vscode: typeof import("vscode");
  readonly output: import("vscode").OutputChannel;
}) {
  const view = createDiagnosticsView({ vscode });

  function refresh(showOutput = true): string {
    const text = collectDiagnostics(vscode);
    output.clear();
    output.append(text);
    if (showOutput) output.show(true);
    return text;
  }

  async function open(): Promise<void> {
    refresh(true);
    await view.show([
      {
        category: "Health/State",
        status: "info",
        summary: "Diagnostics collected",
        timestamp: new Date().toISOString(),
      },
    ]);
  }

  async function copy(): Promise<string> {
    const text = refresh(false);
    await vscode.env.clipboard.writeText(text);
    await vscode.window.showInformationMessage(
      "Aro Management diagnostics copied.",
    );
    return text;
  }

  async function runHealthCheck(): Promise<string> {
    const text = refresh(true);
    const requiredExtensions = ["GitHub.copilot-chat"];
    const missing = requiredExtensions.filter(
      (extensionId) => !vscode.extensions.getExtension(extensionId),
    );
    const inactive = requiredExtensions.filter((extensionId) => {
      const extension = vscode.extensions.getExtension(extensionId);
      return extension?.isActive === false;
    });
    if (missing.length === 0 && inactive.length === 0) {
      await vscode.window.showInformationMessage(
        "Aro Management: VS Code extension health passed. Native plugin setup remains separately attested as Unknown or Confirmed.",
      );
    } else {
      const issues: string[] = [];
      if (missing.length > 0) issues.push(`missing ${missing.length}`);
      if (inactive.length > 0) issues.push(`inactive ${inactive.length}`);
      await vscode.window.showWarningMessage(
        `Aro Management: health check found ${issues.join(" and ")} required extension(s).`,
      );
    }
    return text;
  }

  return { refresh, open, copy, runHealthCheck };
}
