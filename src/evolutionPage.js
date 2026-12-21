"use strict";

const crypto = require("node:crypto");
const {
  EVOLUTION_DOCS_URL,
  EVOLUTION_EXTENSION_ID,
  EVOLUTION_STATES,
  createEvolutionSnapshot,
  readEvolutionIntegration,
} = require("./evolutionIntegration");

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function actionMarkup(type, label) {
  return `<button type="button" data-action="${type}">${label}</button>`;
}

function renderState(snapshot) {
  switch (snapshot.state) {
    case EVOLUTION_STATES.LOADING:
      return `<section class="state" aria-live="polite"><h2>Loading Evolution</h2><p>Checking the optional provider without changing its installation or enablement.</p></section>`;
    case EVOLUTION_STATES.NOT_INSTALLED:
      return `<section class="state"><h2>Evolution is not installed</h2><p>Routing and the rest of Aro Management continue to work independently.</p><div class="actions">${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case EVOLUTION_STATES.DISABLED:
      return `<section class="state"><h2>Evolution is disabled</h2><p>Enablement is controlled only in VS Code settings. Management will not enable it.</p><div class="actions">${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("retry", "Retry")}</div></section>`;
    case EVOLUTION_STATES.INCOMPATIBLE:
      return `<section class="state warning"><h2>Evolution is incompatible</h2><p>The installed provider does not support the required Evolution API major version.</p><div class="actions">${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case EVOLUTION_STATES.UNAVAILABLE:
      return `<section class="state warning"><h2>Evolution is unavailable</h2><p>The provider could not be read safely. Existing Management behavior is unchanged.</p><div class="actions">${actionMarkup("retry", "Retry")}${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case EVOLUTION_STATES.READY: {
      if (snapshot.dataStatus === "NO_DATA") {
        return `<section class="state"><h2>Evolution is ready</h2><p>No proposals are currently available.</p><div class="actions">${actionMarkup("retry", "Refresh")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
      }
      const proposals = snapshot.proposals.map((proposal) =>
        `<tr><td><code>${escapeHtml(proposal.id)}</code></td><td>${escapeHtml(proposal.state)}</td><td>${escapeHtml(proposal.risk)}</td></tr>`,
      ).join("");
      return `<section class="state"><h2>Evolution is ready</h2><p>Showing at most five provider proposal summaries. Management does not change their state.</p><div class="actions">${actionMarkup("retry", "Refresh")}${actionMarkup("openDocs", "Open documentation")}</div><div class="table-wrap"><table><thead><tr><th>Proposal</th><th>State</th><th>Risk</th></tr></thead><tbody>${proposals}</tbody></table></div></section>`;
    }
    default:
      return `<section class="state warning"><h2>Evolution is unavailable</h2><p>Its state could not be classified safely.</p><div class="actions">${actionMarkup("retry", "Retry")}</div></section>`;
  }
}

function renderEvolutionHtml(snapshot, nonce) {
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <title>Evolution</title>
  <style nonce="${nonce}">
    :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
    * { box-sizing: border-box; }
    body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.5 var(--vscode-font-family); }
    header { padding: 14px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
    main { width: min(900px, 100%); margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 8px; font-size: 22px; } h2 { margin: 0 0 5px; font-size: 17px; }
    p { margin: 5px 0; max-width: 720px; color: var(--muted); }
    .state { padding: 18px; border: 1px solid var(--border); border-radius: 4px; background: var(--raised); }
    .warning { border-color: var(--vscode-editorWarning-foreground); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
    button { min-height: 30px; padding: 5px 11px; border: 1px solid var(--border); border-radius: 3px; color: inherit; background: var(--vscode-button-secondaryBackground, var(--raised)); cursor: pointer; }
    button:hover { border-color: var(--vscode-focusBorder); }
    button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
    .table-wrap { overflow-x: auto; margin-top: 18px; }
    table { width: 100%; border-collapse: collapse; } th, td { padding: 9px 10px; border-bottom: 1px solid var(--border); text-align: left; }
    th { color: var(--muted); font-size: 11px; } code { overflow-wrap: anywhere; }
    @media (max-width: 600px) { main { padding: 16px 12px; } }
  </style>
</head><body>
  <header>Aro Management / Evolution</header>
  <main><h1>Evolution</h1>${renderState(snapshot)}</main>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const allowed = new Set(["openExtensions", "openSettings", "openDocs", "retry"]);
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || !allowed.has(button.dataset.action)) return;
      vscode.postMessage({ type: button.dataset.action });
    });
  </script>
</body></html>`;
}

async function handleEvolutionMessage(message, { vscode, refresh }) {
  if (!message || typeof message.type !== "string") return false;
  switch (message.type) {
    case "openExtensions":
      await vscode.commands.executeCommand(
        "workbench.extensions.search",
        `@id:${EVOLUTION_EXTENSION_ID}`,
      );
      return true;
    case "openSettings":
      await vscode.commands.executeCommand(
        "workbench.action.openSettings",
        `@ext:${EVOLUTION_EXTENSION_ID}`,
      );
      return true;
    case "openDocs":
      await vscode.env.openExternal(vscode.Uri.parse(EVOLUTION_DOCS_URL));
      return true;
    case "retry":
      await refresh();
      return true;
    default:
      return false;
  }
}

function createEvolutionPage(vscode, context) {
  let panel;
  let refreshSequence = 0;

  async function render(snapshot) {
    if (!panel) return;
    const nonce = crypto.randomBytes(24).toString("base64url");
    panel.webview.html = renderEvolutionHtml(snapshot, nonce);
  }

  async function refresh() {
    const sequence = ++refreshSequence;
    await render(createEvolutionSnapshot(EVOLUTION_STATES.LOADING));
    const snapshot = await readEvolutionIntegration(vscode);
    if (sequence === refreshSequence && panel) await render(snapshot);
  }

  return async function openEvolutionPage() {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.evolution",
      "Evolution",
      vscode.ViewColumn.Active,
      { enableScripts: true },
    );
    const messageRegistration = panel.webview.onDidReceiveMessage(
      (message) => handleEvolutionMessage(message, { vscode, refresh }),
    );
    panel.onDidDispose(() => {
      ++refreshSequence;
      messageRegistration.dispose();
      panel = null;
    });
    context.subscriptions.push(panel);
    await refresh();
  };
}

module.exports = {
  escapeHtml,
  renderState,
  renderEvolutionHtml,
  handleEvolutionMessage,
  createEvolutionPage,
};
