const { ARO_OPERATIONS_CSS } = require("./webviewTheme");
const path = require("node:path");

const DOCUMENTATION_URL =
  "https://github.com/UtopikPrompt/aro-mgmt-for-copilot/blob/main/docs/testing/regression-runner.md";

const SETUP_STEPS = [
  "Clone the Aro Management repository and preserve the current worktree state.",
  "Run npm run dev:prepare.",
  "Launch the Development Extension Host with the prepared manifest overlay.",
  "Follow docs/testing/regression-runner.md for the approval and evidence workflow.",
  "Run npm run dev:clean when development validation is complete.",
].join("\n");

function createRegressionStatusView({ vscode }) {
  let panel = null;

  function render() {
    if (!panel) return;
    const themeUri = panel.webview.asWebviewUri
      ? panel.webview.asWebviewUri(vscode.Uri.file(path.join(__dirname, "..", "media", "aro-theme.css")))
      : "";
    const scriptUri = panel.webview.asWebviewUri
      ? panel.webview.asWebviewUri(vscode.Uri.file(path.join(__dirname, "..", "media", "regressionStatus.js")))
      : "";
    panel.webview.html = `<!doctype html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta
            http-equiv="Content-Security-Policy"
            content="default-src 'none'; style-src ${panel.webview.cspSource || "'self'"} 'unsafe-inline'; script-src ${panel.webview.cspSource || "'self'"};"
          >
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          ${themeUri ? `<link rel="stylesheet" href="${themeUri}">` : ""}
          <style>
            ${ARO_OPERATIONS_CSS}
            :root { color-scheme: light dark; }
            * { box-sizing: border-box; }
            body {
              margin: 0;
              color: var(--vscode-foreground);
              background: var(--vscode-editor-background);
              font: 13px/1.5 var(--vscode-font-family);
            }
            main { max-width: 760px; margin: auto; padding: 28px; }
            h1 { margin: 0 0 12px; font-size: 22px; }
            h2 { margin: 24px 0 8px; font-size: 15px; }
            p, li { color: var(--vscode-foreground); }
            .notice {
              border: 1px solid var(--vscode-inputValidation-warningBorder);
              border-left-width: 4px;
              padding: 12px 14px;
              background: var(--vscode-editorWidget-background);
            }
            .actions { display: flex; gap: 8px; flex-wrap: wrap; margin-top: 18px; }
            button {
              border: 0;
              border-radius: 3px;
              padding: 7px 11px;
              color: var(--vscode-button-foreground);
              background: var(--vscode-button-background);
              cursor: pointer;
            }
            button.secondary {
              color: var(--vscode-button-secondaryForeground);
              background: var(--vscode-button-secondaryBackground);
            }
            ol { padding-left: 22px; }
            code { overflow-wrap: anywhere; }
            @media (max-width: 440px) { main { padding: 16px 12px; } .actions { align-items: stretch; flex-direction: column; } button { width: 100%; } }
          </style>
        </head>
        <body>
          <aro-page>
            <h1 class="aro-page-title">Regression setup needed</h1>
            <aro-status-notice>
              This installation can show setup guidance, but it is not ready to start paid or live regression runs.
              <details>
                <summary>Technical details</summary>
                <p>Production installations include status and setup instructions only. The executable development runner is not packaged or activated.</p>
              </details>
            </aro-status-notice>
            <h2 class="aro-section-title">Next steps</h2>
            <p>Use an isolated development profile, preserve unrelated work, and follow these steps:</p>
            <ol>
              <li>Clone the Aro Management repository and preserve the current worktree state.</li>
              <li>Run <code>npm run dev:prepare</code>.</li>
              <li>Launch the Development Extension Host with the prepared manifest overlay.</li>
              <li>Follow the regression runner guide for approval, evidence, and cleanup rules.</li>
              <li>Run <code>npm run dev:clean</code> after validation.</li>
            </ol>
            <div class="aro-actions">
              <aro-action-button id="open-docs">Open regression documentation</aro-action-button>
              <aro-action-button id="copy-steps" variant="secondary">Copy setup steps</aro-action-button>
            </div>
          </aro-page>
          ${scriptUri ? `<script type="module" src="${scriptUri}"></script>` : ""}
        </body>
      </html>`;
  }

  async function show() {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.regressionStatus",
      "Regression",
      vscode.ViewColumn.Active,
      { enableScripts: true },
    );
    panel.onDidDispose(() => { panel = null; });
    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "openDocumentation") {
        await vscode.env.openExternal(vscode.Uri.parse(DOCUMENTATION_URL));
        return;
      }
      if (message.type === "copySetupSteps") {
        await vscode.env.clipboard.writeText(SETUP_STEPS);
        await vscode.window.showInformationMessage("Regression development setup steps copied.");
      }
    });
    render();
  }

  return { show };
}

module.exports = { createRegressionStatusView };
