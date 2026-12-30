import * as vscode from "vscode";
import type { PageId } from "../shared/messaging";

export interface AroWebviewPanel {
  readonly webview: vscode.Webview;
}

export interface AroWebviewController {
  readonly panel: vscode.WebviewPanel;
  reveal(): void;
  postState(payload: unknown): Thenable<boolean>;
  onDidReceiveMessage(
    listener: (message: unknown) => unknown,
  ): vscode.Disposable;
  onDidDispose(listener: () => unknown): vscode.Disposable;
}

let workbenchPanel: vscode.WebviewPanel | null = null;
let workbenchPage: PageId | null = null;
const workbenchMessageListeners = new WeakMap<vscode.Webview, vscode.Disposable[]>();
const workbenchPageListeners = new Map<PageId, Array<(message: any) => unknown>>();

export function showAroWorkbench(options: {
  readonly vscode: typeof import("vscode");
  readonly extensionUri: vscode.Uri;
  readonly title: string;
  readonly page: PageId;
}): vscode.WebviewPanel {
  if (!workbenchPanel) {
    const createdPanel = options.vscode.window.createWebviewPanel(
      "aro-mgmt.workbench",
      options.title,
      options.vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    const createdWebview = createdPanel.webview;
    workbenchPanel = createdPanel;
    createdPanel.onDidDispose(() => {
      workbenchMessageListeners.get(createdWebview)?.forEach((item) => item.dispose());
      workbenchMessageListeners.delete(createdWebview);
      if (workbenchPanel === createdPanel) {
        workbenchPanel = null;
        workbenchPage = null;
      }
    });
  }
  switchAroWorkbenchPage(workbenchPanel, options.extensionUri, options.page, options.title);
  workbenchPanel.reveal(options.vscode.ViewColumn.Active);
  return workbenchPanel;
}

export function switchAroWorkbenchPage(
  panel: vscode.WebviewPanel,
  extensionUri: vscode.Uri,
  page: PageId,
  title: string,
): void {
  panel.title = title;
  if (workbenchPage !== page || initializedWebviews.get(panel.webview) !== page) {
    workbenchMessageListeners.get(panel.webview)?.forEach((item) => item.dispose());
    workbenchMessageListeners.delete(panel.webview);
    setAroWebviewHtml(panel, extensionUri, page, true);
    workbenchPage = page;
    const restored = (workbenchPageListeners.get(page) ?? [])
      .map((listener) => panel.webview.onDidReceiveMessage(listener));
    if (restored.length) workbenchMessageListeners.set(panel.webview, restored);
  }
}

export function replaceAroWorkbenchMessageListener(
  panel: vscode.WebviewPanel,
  listener: (message: any) => unknown,
): vscode.Disposable {
  workbenchMessageListeners.get(panel.webview)?.forEach((item) => item.dispose());
  const disposable = panel.webview.onDidReceiveMessage(listener);
  workbenchMessageListeners.set(panel.webview, [disposable]);
  if (workbenchPage) workbenchPageListeners.set(workbenchPage, [listener]);
  return disposable;
}

export function addAroWorkbenchMessageListener(
  panel: vscode.WebviewPanel,
  listener: (message: any) => unknown,
): vscode.Disposable {
  const disposable = panel.webview.onDidReceiveMessage(listener);
  const listeners = workbenchMessageListeners.get(panel.webview) ?? [];
  listeners.push(disposable);
  workbenchMessageListeners.set(panel.webview, listeners);
  if (workbenchPage) {
    const pageListeners = workbenchPageListeners.get(workbenchPage) ?? [];
    pageListeners.push(listener);
    workbenchPageListeners.set(workbenchPage, pageListeners);
  }
  return disposable;
}

export function createAroWebviewController(options: {
  readonly vscode: typeof import("vscode");
  readonly extensionUri: vscode.Uri;
  readonly viewType: string;
  readonly title: string;
  readonly page: PageId;
  readonly retainContextWhenHidden?: boolean;
}): AroWebviewController {
  const panel = showAroWorkbench({
    vscode: options.vscode,
    extensionUri: options.extensionUri,
    title: options.title,
    page: options.page,
  });
  return {
    panel,
    reveal: () => panel.reveal(options.vscode.ViewColumn.Active),
    postState: (payload) => panel.webview.postMessage({
      type: "state",
      page: options.page,
      payload,
    }),
    onDidReceiveMessage: (listener) =>
      replaceAroWorkbenchMessageListener(panel, listener),
    onDidDispose: (listener) => panel.onDidDispose(listener),
  };
}

const initializedWebviews = new WeakMap<vscode.Webview, PageId>();

const pageAssetNames: Record<PageId, string> = {
  agentCatalog: "agent-catalog",
  capabilityImport: "capability-import",
  controlCenter: "control-center",
  diagnostics: "diagnostics",
  evolution: "evolution",
  judgeMetrics: "judge-metrics",
  regressionRunner: "regression-runner",
  regressionStatus: "regression-status",
  routingHealth: "routing-health",
  routingInsights: "routing-insights",
  routingMatrix: "routing-matrix",
};

export function setAroWebviewHtml(
  panel: AroWebviewPanel,
  extensionUri: vscode.Uri,
  page: PageId,
  force = false,
): void {
  if (!force && initializedWebviews.get(panel.webview) === page) return;
  initializedWebviews.set(panel.webview, page);
  const scriptUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, "media", `${pageAssetNames[page]}.js`),
  );
  const styleUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, "media", "aro-theme.css"),
  );
  const nonce = cryptoNonce();
  panel.webview.html = `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8">
    <meta name="viewport" content="width=device-width, initial-scale=1.0">
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${panel.webview.cspSource} 'unsafe-inline'; script-src ${panel.webview.cspSource} 'nonce-${nonce}'; img-src ${panel.webview.cspSource} https: data:;">
    <link rel="stylesheet" href="${styleUri}">
  </head>
  <body data-aro-page="${page}">
    <aro-${pageAssetNames[page]}-page>
      <aro-page>
        <aro-empty-state heading="Loading Aro page" state="loading">
          Loading page controls. If this remains visible, reload the page.
        </aro-empty-state>
      </aro-page>
    </aro-${pageAssetNames[page]}-page>
    <script nonce="${nonce}" type="module" src="${scriptUri}"></script>
  </body>
</html>`;
}

function cryptoNonce(): string {
  const characters = "ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789";
  let nonce = "";
  for (let index = 0; index < 32; index += 1) {
    nonce += characters[Math.floor(Math.random() * characters.length)] ?? "A";
  }
  return nonce;
}
