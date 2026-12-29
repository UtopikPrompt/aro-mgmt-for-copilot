import * as path from "node:path";
import { setAroWebviewHtml } from "./host/panels";

export function createRegressionView(options: {
  readonly vscode: typeof import("vscode");
  readonly runner: {
    readonly list?: () => Promise<unknown>;
    readonly readCatalog?: () => unknown | Promise<unknown>;
    readonly [key: string]: unknown;
  };
}) {
  const vscode = options.vscode;
  const runner = options.runner;
  let panel: import("vscode").WebviewPanel | null = null;
  let catalog: unknown = null;

  async function render(): Promise<void> {
    if (!panel) return;
    const runnerRecord = typeof runner === "object" && runner !== null
      ? runner
      : {};
    let status: unknown = null;
    if (typeof runnerRecord.list === "function") {
      status = await Promise.resolve(runnerRecord.list());
    }
    if (typeof runnerRecord.readCatalog === "function") {
      try {
        catalog = await Promise.resolve(runnerRecord.readCatalog());
      } catch (error) {
        catalog = {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
    await panel.webview.postMessage({
      type: "state",
      page: "regression-runner",
      payload: { status, catalog },
    });
  }

  async function show(): Promise<void> {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      await render();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.regressionRunner",
      "Regression",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    panel.onDidDispose(() => { panel = null; });
    panel.webview.onDidReceiveMessage(async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) return;
      if (message.type === "refresh") await render();
    });
    const extensionUri = vscode.Uri.file(path.join(__dirname, ".."));
    setAroWebviewHtml(panel, extensionUri, "regression-runner");
    await render();
  }

  return {
    show,
    refresh: render,
  };
}
