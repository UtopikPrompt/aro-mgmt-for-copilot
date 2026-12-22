"use strict";

const crypto = require("node:crypto");
const {
  PLUS_DOCS_URL,
  PLUS_EXTENSION_ID,
  PLUS_STATES,
  createPlusSnapshot,
  readPlusIntegration,
} = require("./plusIntegration");

const PLUS_PAGE_IDS = Object.freeze({
  OVERVIEW: "overview",
  HEALTH: "health",
  PROPOSALS: "proposals",
  COMMAND_BOUNDARY: "command-boundary",
  COMPATIBILITY: "compatibility",
  READINESS: "readiness",
  FAILURE_DISPOSITION: "failure-disposition",
});

const PLUS_PAGE_TITLES = Object.freeze({
  [PLUS_PAGE_IDS.OVERVIEW]: "Plus Overview",
  [PLUS_PAGE_IDS.HEALTH]: "Plus Health",
  [PLUS_PAGE_IDS.PROPOSALS]: "Plus Proposals",
  [PLUS_PAGE_IDS.COMMAND_BOUNDARY]: "Plus Command Boundary",
  [PLUS_PAGE_IDS.COMPATIBILITY]: "Plus Compatibility",
  [PLUS_PAGE_IDS.READINESS]: "Plus Readiness",
  [PLUS_PAGE_IDS.FAILURE_DISPOSITION]: "Plus Failure Disposition",
});

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function actionMarkup(type, label) {
  return `<button type="button" class="action" data-action="${type}">${escapeHtml(label)}</button>`;
}

function shellStatusMarkup(snapshot) {
  if (!snapshot.shellStatus) return "";
  const status = snapshot.shellStatus;
  return `<section class="status-card"><span class="status-label">Shell health</span><h2>${escapeHtml(status.operationalState)}</h2><p>Activation: ${status.operationalActivation ? "active" : "inactive"} · Startup activated: ${status.startupActivated ? "yes" : "no"} · Proposal mutation: ${status.proposalMutation ? "enabled" : "disabled"} · Persistence: ${escapeHtml(status.persistence)}</p></section>`;
}

function renderState(snapshot) {
  switch (snapshot.state) {
    case PLUS_STATES.LOADING:
      return `<section class="state status-card status-loading" role="status" aria-live="polite" aria-atomic="true"><span class="status-label">Checking</span><h2>Refreshing Plus status</h2><p>Aro is checking the optional provider. Its installation and enablement remain unchanged.</p></section>`;
    case PLUS_STATES.NOT_INSTALLED:
      return `<section class="state status-card"><span class="status-label">Not installed</span><h2>Plus is not installed</h2><p>Routing and the rest of Aro Management continue to work independently.</p><div class="actions" aria-label="Plus actions">${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case PLUS_STATES.DISABLED:
      return `<section class="state status-card"><span class="status-label">Disabled</span><h2>Plus is disabled</h2><p>Enablement is controlled only in VS Code settings. Aro Management will not enable it.</p><div class="actions" aria-label="Plus actions">${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("retry", "Refresh status")}</div></section>`;
    case PLUS_STATES.INCOMPATIBLE:
      return `<section class="state status-card warning status-warning" role="alert"><span class="status-label">Incompatible</span><h2>Plus is incompatible</h2><p>The installed provider does not support the required Plus API major version.</p><div class="actions" aria-label="Plus actions">${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case PLUS_STATES.UNAVAILABLE:
      return `<section class="state status-card warning status-warning" role="alert"><span class="status-label">Unavailable</span><h2>Plus is unavailable</h2><p>The provider could not be read safely. Existing Aro Management behavior is unchanged.</p><div class="actions" aria-label="Plus actions">${actionMarkup("retry", "Refresh status")}${actionMarkup("openExtensions", "Open Extensions")}${actionMarkup("openSettings", "Open Settings")}${actionMarkup("openDocs", "Open documentation")}</div></section>`;
    case PLUS_STATES.READY: {
      if (snapshot.dataStatus === "NO_DATA") {
        return `<div class="status-grid"><section class="status-card status-ready"><span class="status-label">Ready</span><h2>Plus is ready</h2><p>The optional provider is available and Aro Management is in read-only mode.</p></section><section class="status-card"><span class="status-label">Proposals</span><h2>No proposals available</h2><p>No proposals are currently available.</p></section>${shellStatusMarkup(snapshot)}</div><div class="actions status-actions" aria-label="Plus actions">${actionMarkup("retry", "Refresh status")}${actionMarkup("openDocs", "Open documentation")}</div>`;
      }
      const proposals = snapshot.proposals.map((proposal) =>
        `<tr><td data-label="Proposal"><code>${escapeHtml(proposal.id)}</code></td><td data-label="State">${escapeHtml(proposal.state)}</td><td data-label="Risk">${escapeHtml(proposal.risk)}</td></tr>`,
      ).join("");
      const proposalCount = snapshot.proposals.length;
      return `<div class="status-grid"><section class="status-card status-ready"><span class="status-label">Ready</span><h2>Plus is ready</h2><p>The optional provider is available and Aro Management is in read-only mode.</p></section><section class="status-card"><span class="status-label">Proposal count</span><h2>${proposalCount}</h2><p>${proposalCount === 1 ? "proposal" : "proposals"} currently available.</p></section>${shellStatusMarkup(snapshot)}</div><div class="actions status-actions" aria-label="Plus actions">${actionMarkup("retry", "Refresh status")}${actionMarkup("openDocs", "Open documentation")}</div><section class="proposal-section" aria-labelledby="proposal-heading"><div class="section-head"><div><span class="section-kicker">Read-only</span><h2 id="proposal-heading">Provider proposals</h2></div><p>Showing at most five summaries. Aro Management never changes proposal state.</p></div><div class="table-wrap"><table><caption class="sr-only">Provider proposal summaries</caption><thead><tr><th scope="col">Proposal</th><th scope="col">State</th><th scope="col">Risk</th></tr></thead><tbody>${proposals}</tbody></table></div></section>`;
    }
    default:
      return `<section class="status-card status-warning" role="alert"><span class="status-label">Unavailable</span><h2>Plus is unavailable</h2><p>Its state could not be classified safely. Existing Aro Management behavior is unchanged.</p><div class="actions" aria-label="Plus actions">${actionMarkup("retry", "Refresh status")}</div></section>`;
  }
}

function providerIdentityMarkup(snapshot) {
  if (!snapshot.provider) return "";
  return `<p>Provider: ${escapeHtml(snapshot.provider.name)} · API: ${escapeHtml(snapshot.provider.apiVersion)}</p>`;
}

function proposalFormMarkup() {
  return `<section class="status-card proposal-form" aria-labelledby="proposal-create-heading">
    <span class="status-label">Create draft</span>
    <h2 id="proposal-create-heading">New Aro Plus proposal</h2>
    <p>Creates a process-local draft only. It is not persisted, applied, approved, published, or activated.</p>
    <div class="proposal-fields">
      <label for="proposal-requested-change">Requested change</label>
      <textarea id="proposal-requested-change" name="requestedChange" maxlength="500" rows="4" placeholder="Describe the concrete implementation change"></textarea>
      <label for="proposal-evidence">Evidence</label>
      <textarea id="proposal-evidence" name="evidence" maxlength="1000" rows="3" placeholder="Source files, tests, errors, or acceptance criteria"></textarea>
      <label for="proposal-risk">Risk</label>
      <select id="proposal-risk" name="risk">
        <option value="low">Low</option>
        <option value="medium">Medium</option>
        <option value="high">High</option>
      </select>
    </div>
    <div class="actions"><button type="button" class="action" data-action="createProposal">Create draft</button></div>
  </section>`;
}

function renderPageState(snapshot, pageId) {
  if (pageId === PLUS_PAGE_IDS.OVERVIEW) return renderState(snapshot);

  if (pageId === PLUS_PAGE_IDS.HEALTH) {
    if (!snapshot.shellStatus) {
      return `${renderState(snapshot)}<section class="status-card"><span class="status-label">Health evidence</span><h2>Shell health unavailable</h2><p>No verified shell health evidence is available for this provider snapshot.</p></section>`;
    }
    const status = snapshot.shellStatus;
    return `<div class="status-grid"><section class="status-card"><span class="status-label">Operational state</span><h2>${escapeHtml(status.operationalState)}</h2><p>Activation: ${status.operationalActivation ? "active" : "inactive"} · Startup activated: ${status.startupActivated ? "yes" : "no"}</p></section><section class="status-card"><span class="status-label">Audit</span><h2>${status.proposalMutation ? "Proposal mutation enabled" : "Proposal mutation disabled"}</h2><p>Persistence: ${escapeHtml(status.persistence)}</p></section></div>`;
  }

  if (pageId === PLUS_PAGE_IDS.PROPOSALS) {
    if (snapshot.state !== PLUS_STATES.READY) return renderState(snapshot);
    if (snapshot.dataStatus === "NO_DATA") {
      return `${proposalFormMarkup()}<section class="status-card"><span class="status-label">No data</span><h2>No proposals available</h2><p>The real provider returned NO_DATA. Aro Management has not fabricated proposals.</p></section>`;
    }
    const rows = (snapshot.proposals || []).map((proposal) =>
      `<tr><td data-label="Proposal"><code>${escapeHtml(proposal.id)}</code></td><td data-label="State">${escapeHtml(proposal.state)}</td><td data-label="Risk">${escapeHtml(proposal.risk)}</td></tr>`,
    ).join("");
    return `${proposalFormMarkup()}<section class="proposal-section"><div class="section-head"><div><span class="section-kicker">Read-only</span><h2>Provider proposals</h2></div><p>Showing real process-local provider summaries only.</p></div><div class="table-wrap"><table><thead><tr><th scope="col">Proposal</th><th scope="col">State</th><th scope="col">Risk</th></tr></thead><tbody>${rows}</tbody></table></div></section>`;
  }

  if (pageId === PLUS_PAGE_IDS.COMMAND_BOUNDARY) {
    return `<section class="status-card"><span class="status-label">Read-only boundary</span><h2>Management observes; Plus governs</h2><p>Plus proposal creation and approval changes remain outside Management. This panel never dispatches workers, activates behavior, or changes live routing.</p>${providerIdentityMarkup(snapshot)}</section>`;
  }

  if (pageId === PLUS_PAGE_IDS.COMPATIBILITY) {
    if (snapshot.state === PLUS_STATES.INCOMPATIBLE) {
      return `<section class="status-card status-warning" role="alert"><span class="status-label">Compatibility</span><h2>Unsupported major version</h2><p>The installed provider does not support the required Plus API major version.</p></section>`;
    }
    if (snapshot.provider) {
      return `<section class="status-card status-ready"><span class="status-label">Compatibility</span><h2>Provider API accepted</h2>${providerIdentityMarkup(snapshot)}<p>Supported major version: 1.</p></section>`;
    }
    return `<section class="status-card status-warning" role="alert"><span class="status-label">Compatibility</span><h2>Provider compatibility unavailable</h2><p>No verified provider identity or API compatibility evidence is available.</p></section>`;
  }

  if (pageId === PLUS_PAGE_IDS.READINESS) {
    if (snapshot.state === PLUS_STATES.READY) {
      if (snapshot.dataStatus === "NO_DATA") {
        return `<section class="status-card status-ready"><span class="status-label">Readiness</span><h2>Provider ready; proposal data unavailable</h2>${providerIdentityMarkup(snapshot)}<p>The provider is READY, but proposal data is NO_DATA. Proposal readiness is not available and Management remains read-only.</p></section>`;
      }
      return `<section class="status-card status-ready"><span class="status-label">Readiness</span><h2>Ready</h2>${providerIdentityMarkup(snapshot)}<p>The provider is READY and proposal data is available. Management remains read-only.</p></section>`;
    }
    return `<section class="status-card status-warning" role="alert"><span class="status-label">Readiness</span><h2>${escapeHtml(snapshot.state.replaceAll("_", " "))}</h2><p>The provider is not ready for read-only Plus data presentation.</p></section>`;
  }

  if (pageId === PLUS_PAGE_IDS.FAILURE_DISPOSITION) {
    if (snapshot.state === PLUS_STATES.READY) {
      return `<section class="status-card status-ready"><span class="status-label">Failure disposition</span><h2>No failure disposition required</h2><p>The provider snapshot is ready. Aro Management made no failure or recovery change.</p></section>`;
    }
    return `<section class="status-card status-warning" role="alert"><span class="status-label">Failure disposition</span><h2>${escapeHtml(snapshot.state.replaceAll("_", " "))}</h2><p>Fail closed: existing Aro Management behavior is unchanged. No activation, routing, persistence, or publication action was taken.</p><div class="actions" aria-label="Plus actions">${actionMarkup("retry", "Refresh status")}</div></section>`;
  }

  return renderState(snapshot);
}

function renderPlusHtml(snapshot, nonce, pageId = PLUS_PAGE_IDS.OVERVIEW) {
  const title = PLUS_PAGE_TITLES[pageId] || PLUS_PAGE_TITLES[PLUS_PAGE_IDS.OVERVIEW];
  return `<!doctype html>
<html lang="en"><head>
  <meta charset="UTF-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'nonce-${nonce}'; script-src 'nonce-${nonce}';">
  <title>${escapeHtml(title)}</title>
  <style nonce="${nonce}">
    :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
    * { box-sizing: border-box; }
    body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.5 var(--vscode-font-family); }
    .topbar { min-height: 48px; display: flex; align-items: center; padding: 8px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
    main { width: min(1120px, 100%); margin: 0 auto; padding: 24px; }
    h1 { margin: 0 0 16px; font-size: 21px; } h2 { margin: 4px 0 6px; font-size: 16px; }
    p { margin: 5px 0; max-width: 720px; color: var(--muted); }
    .status-grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
    .status-card { min-height: 132px; padding: 16px 18px; border: 1px solid var(--border); border-radius: 5px; background: var(--raised); }
    .status-ready { border-left: 3px solid var(--vscode-charts-green, var(--vscode-focusBorder)); }
    .status-warning { border-left: 3px solid var(--vscode-editorWarning-foreground); }
    .status-loading { max-width: 720px; border-left: 3px solid var(--vscode-focusBorder); }
    .status-label, .section-kicker { display: block; color: var(--muted); font-size: 11px; font-weight: 600; text-transform: uppercase; letter-spacing: .04em; }
    .status-card h2 { font-size: 17px; }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; margin-top: 14px; }
    .status-actions { margin: 12px 0 20px; }
    button, .action { min-height: 32px; padding: 6px 12px; border: 1px solid var(--border); border-radius: 4px; color: var(--vscode-button-secondaryForeground, inherit); background: var(--vscode-button-secondaryBackground, var(--raised)); cursor: pointer; }
    button:hover { border-color: var(--vscode-focusBorder); }
    button:focus-visible { outline: 1px solid var(--vscode-focusBorder); outline-offset: 2px; }
    .proposal-section { margin-top: 4px; }
    .proposal-form { max-width: 720px; margin-bottom: 12px; }
    .proposal-fields { display: grid; gap: 6px; margin-top: 12px; }
    .proposal-fields label { color: var(--muted); font-size: 11px; font-weight: 600; }
    .proposal-fields textarea, .proposal-fields select { width: 100%; min-height: 34px; padding: 8px; border: 1px solid var(--border); border-radius: 4px; color: var(--vscode-input-foreground); background: var(--vscode-input-background); font: inherit; }
    .proposal-fields textarea { resize: vertical; }
    .section-head { display: flex; align-items: end; justify-content: space-between; gap: 16px; margin-bottom: 8px; }
    .section-head h2 { margin: 2px 0 0; }
    .section-head p { max-width: 440px; margin: 0; text-align: right; }
    .table-wrap { max-width: 100%; overflow-x: auto; border: 1px solid var(--border); border-radius: 5px; }
    table { width: 100%; border-collapse: collapse; }
    th, td { padding: 10px 12px; border-bottom: 1px solid var(--border); text-align: left; vertical-align: top; }
    th { color: var(--muted); font-size: 11px; font-weight: 600; }
    tbody tr:last-child td { border-bottom: 0; }
    code { overflow-wrap: anywhere; }
    .sr-only { position: absolute; width: 1px; height: 1px; padding: 0; margin: -1px; overflow: hidden; clip: rect(0, 0, 0, 0); white-space: nowrap; border: 0; }
    @media (max-width: 760px) { main { padding: 17px 14px; } .status-grid { grid-template-columns: 1fr; } .section-head { align-items: flex-start; display: block; } .section-head p { margin-top: 6px; text-align: left; } }
    @media (max-width: 520px) { .topbar { padding: 7px 10px; } main { padding: 14px 10px; } .status-card { min-height: 0; } .table-wrap { overflow: visible; border: 0; } table, tbody, tr, td { display: block; width: 100%; } thead { position: absolute; width: 1px; height: 1px; overflow: hidden; clip: rect(0, 0, 0, 0); } tbody { display: grid; gap: 8px; } tr { padding: 6px 12px; border: 1px solid var(--border); border-radius: 5px; background: var(--raised); } td { display: grid; grid-template-columns: 88px minmax(0, 1fr); gap: 8px; border-bottom: 0; padding: 5px 0; } td::before { content: attr(data-label); color: var(--muted); font-size: 11px; font-weight: 600; } .actions { align-items: stretch; flex-direction: column; } .actions .action { width: 100%; } }
  </style>
</head><body>
  <header class="topbar">Aro Management / Plus / ${escapeHtml(title)}</header>
  <main><h1>${escapeHtml(title)}</h1>${renderPageState(snapshot, pageId)}</main>
  <script nonce="${nonce}">
    const vscode = acquireVsCodeApi();
    const allowed = new Set(["openExtensions", "openSettings", "openDocs", "retry", "createProposal"]);
    document.addEventListener("click", (event) => {
      const button = event.target.closest("[data-action]");
      if (!button || !allowed.has(button.dataset.action)) return;
      if (button.dataset.action === "createProposal") {
        const requestedChange = document.getElementById("proposal-requested-change")?.value || "";
        const evidence = document.getElementById("proposal-evidence")?.value || "";
        const risk = document.getElementById("proposal-risk")?.value || "low";
        vscode.postMessage({ type: "createProposal", requestedChange, evidence, risk });
        return;
      }
      vscode.postMessage({ type: button.dataset.action });
    });
  </script>
</body></html>`;
}

async function handlePlusMessage(message, { vscode, refresh }) {
  if (!message || typeof message.type !== "string") return false;
  switch (message.type) {
    case "openExtensions":
      await vscode.commands.executeCommand(
        "workbench.extensions.search",
        `@id:${PLUS_EXTENSION_ID}`,
      );
      return true;
    case "openSettings":
      await vscode.commands.executeCommand(
        "workbench.action.openSettings",
        `@ext:${PLUS_EXTENSION_ID}`,
      );
      return true;
    case "openDocs":
      await vscode.env.openExternal(vscode.Uri.parse(PLUS_DOCS_URL));
      return true;
    case "retry":
      await refresh();
      return true;
    case "createProposal": {
      const result = await vscode.commands.executeCommand(
        "aro-plus.createProposal",
        {
          requestedChange: message.requestedChange,
          evidence: message.evidence,
          risk: message.risk,
        },
      );
      if (result?.proposalId) await refresh();
      return true;
    }
    default:
      return false;
  }
}

function createPlusPage(vscode, context, pageId = PLUS_PAGE_IDS.OVERVIEW) {
  let panel;
  let refreshSequence = 0;
  const title = PLUS_PAGE_TITLES[pageId] || PLUS_PAGE_TITLES[PLUS_PAGE_IDS.OVERVIEW];

  async function render(snapshot) {
    if (!panel) return;
    const nonce = crypto.randomBytes(24).toString("base64url");
    panel.webview.html = renderPlusHtml(snapshot, nonce, pageId);
  }

  async function refresh() {
    const sequence = ++refreshSequence;
    await render(createPlusSnapshot(PLUS_STATES.LOADING));
    const snapshot = await readPlusIntegration(vscode);
    if (sequence === refreshSequence && panel) await render(snapshot);
  }

  return async function openPlusPage() {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      await refresh();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      `aro-mgmt.plus.${pageId}`,
      title,
      vscode.ViewColumn.Active,
      { enableScripts: true },
    );
    const messageRegistration = panel.webview.onDidReceiveMessage(
      (message) => handlePlusMessage(message, { vscode, refresh }),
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
  PLUS_PAGE_IDS,
  PLUS_PAGE_TITLES,
  escapeHtml,
  renderState,
  renderPageState,
  renderPlusHtml,
  handlePlusMessage,
  createPlusPage,
};
