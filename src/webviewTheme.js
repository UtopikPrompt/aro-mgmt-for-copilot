const path = require("node:path");

const ARO_PROVENANCE = Object.freeze({
  "aro-set-last": Object.freeze({ icon: "✦", label: "Set automatically by Aro" }),
  "user-set-last": Object.freeze({ icon: "✎", label: "Set or confirmed by the user" }),
  inherited: Object.freeze({ icon: "↳", label: "Inherited from Global" }),
  "live-detected": Object.freeze({ icon: "◉", label: "Confirmed by live inventory" }),
  "user-confirmed": Object.freeze({ icon: "✓", label: "Optionally confirmed by the user" }),
});

function getAroWebviewAssets(panel, vscode) {
  if (!panel?.webview?.asWebviewUri) {
    return { themeUri: "", scriptUri: "" };
  }
  const mediaDirectory = path.join(__dirname, "..", "media");
  return {
    themeUri: panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaDirectory, "aro-theme.css"))),
    scriptUri: panel.webview.asWebviewUri(vscode.Uri.file(path.join(mediaDirectory, "aro-webviews.js"))),
  };
}

function renderAroWebviewHead(panel, vscode) {
  const { themeUri, scriptUri } = getAroWebviewAssets(panel, vscode);
  const cspSource = panel?.webview?.cspSource || "'self'";
  return `          <meta charset="utf-8">
          <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src ${cspSource} 'unsafe-inline'; script-src ${cspSource} 'unsafe-inline';">
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          ${themeUri ? `<link rel="stylesheet" href="${themeUri}">` : ""}
          ${scriptUri ? `<script type="module" src="${scriptUri}"></script>` : ""}`;
}

function getAroProvenanceIcon(kind) {
  const icon = ARO_PROVENANCE[kind]?.icon;
  return typeof icon === "string" ? icon : "";
}

function renderAroProvenanceIcon(kind, { detail = "", escapeHtml = (value) => String(value) } = {}) {
  const provenance = ARO_PROVENANCE[kind];
  if (!provenance) return "";
  const label = detail
    ? `${provenance.label}: ${detail}`
    : provenance.label;
  return `<span class="aro-provenance-icon" data-provenance="${escapeHtml(kind)}" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}">${escapeHtml(provenance.icon)}</span>`;
}

module.exports = {
  ARO_PROVENANCE,
  getAroProvenanceIcon,
  getAroWebviewAssets,
  renderAroProvenanceIcon,
  renderAroWebviewHead,
};
