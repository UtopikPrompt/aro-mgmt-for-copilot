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

export function createAroWebviewController(options: {
  readonly vscode: typeof import("vscode");
  readonly extensionUri: vscode.Uri;
  readonly viewType: string;
  readonly title: string;
  readonly page: PageId;
  readonly retainContextWhenHidden?: boolean;
}): AroWebviewController {
  const panel = options.vscode.window.createWebviewPanel(
    options.viewType,
    options.title,
    options.vscode.ViewColumn.Active,
    {
      enableScripts: true,
      retainContextWhenHidden: options.retainContextWhenHidden ?? true,
    },
  );
  setAroWebviewHtml(panel, options.extensionUri, options.page);
  return {
    panel,
    reveal: () => panel.reveal(options.vscode.ViewColumn.Active),
    postState: (payload) => panel.webview.postMessage({
      type: "state",
      page: options.page,
      payload,
    }),
    onDidReceiveMessage: (listener) =>
      panel.webview.onDidReceiveMessage(listener),
    onDidDispose: (listener) => panel.onDidDispose(listener),
  };
}

const initializedWebviews = new WeakSet<vscode.Webview>();

export function setAroWebviewHtml(
  panel: AroWebviewPanel,
  extensionUri: vscode.Uri,
  page: PageId,
): void {
  if (initializedWebviews.has(panel.webview)) return;
  initializedWebviews.add(panel.webview);
  const scriptUri = panel.webview.asWebviewUri(
    vscode.Uri.joinPath(extensionUri, "media", `${page}.js`),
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
    <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${panel.webview.cspSource} ${styleUri} 'unsafe-inline'; script-src ${panel.webview.cspSource} 'nonce-${nonce}'; img-src ${panel.webview.cspSource} https: data:;">
    <link rel="stylesheet" href="${styleUri}">
  </head>
  <body data-aro-page="${page}">
    <aro-${page}-page>
      <aro-page>
        <aro-empty-state heading="Loading Aro page" state="loading">
          Loading page controls. If this remains visible, reload the page.
        </aro-empty-state>
      </aro-page>
    </aro-${page}-page>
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
