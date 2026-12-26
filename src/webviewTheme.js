const ARO_OPERATIONS_CSS = `
  :root {
    color-scheme: light dark;
    --aro-border: var(--vscode-panel-border, var(--vscode-widget-border));
    --aro-muted: var(--vscode-descriptionForeground);
    --aro-raised: var(--vscode-editorWidget-background);
    --aro-ready: var(--vscode-testing-iconPassed, var(--vscode-charts-green));
    --aro-attention: var(--vscode-testing-iconQueued, var(--vscode-editorWarning-foreground));
    --aro-error: var(--vscode-testing-iconFailed, var(--vscode-errorForeground));
    --aro-info: var(--vscode-progressBar-background, var(--vscode-focusBorder));
  }
  * { box-sizing: border-box; }
  body {
    margin: 0;
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    font: 13px/1.5 var(--vscode-font-family);
  }
  button, input, select, textarea { font: inherit; }
  button {
    min-height: 30px;
    border: 1px solid transparent;
    border-radius: 4px;
    padding: 6px 12px;
    cursor: pointer;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
  }
  button.secondary, .action.secondary {
    color: var(--vscode-button-secondaryForeground);
    background: var(--vscode-button-secondaryBackground);
  }
  button:hover, .action:hover { background: var(--vscode-button-hoverBackground, var(--vscode-button-background)); }
  button:disabled, .action:disabled { cursor: not-allowed; opacity: 0.55; }
  :where(button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
  .page-header, .header, .section-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 16px;
  }
  .card, .metric, .health-item, .detail-card, .request, .stat {
    border: 1px solid var(--aro-border);
    border-radius: 6px;
    background: var(--aro-raised);
  }
  .notice {
    margin: 12px 0;
    padding: 10px 12px;
    border: 1px solid var(--aro-border);
    border-left: 3px solid var(--aro-info);
    border-radius: 4px;
    color: var(--aro-muted);
    background: var(--aro-raised);
  }
  .notice.ready, .status-ready { border-left-color: var(--aro-ready); }
  .notice.attention, .status-attention { border-left-color: var(--aro-attention); }
  .notice.error, .status-error { border-left-color: var(--aro-error); }
  .notice.info, .status-info { border-left-color: var(--aro-info); }
  .status-dot {
    display: inline-block;
    width: 7px;
    height: 7px;
    margin-right: 7px;
    border-radius: 50%;
    background: var(--aro-info);
    vertical-align: 1px;
  }
  .status-ready .status-dot { background: var(--aro-ready); }
  .status-attention .status-dot { background: var(--aro-attention); }
  .status-error .status-dot { background: var(--aro-error); }
  .status-info .status-dot { background: var(--aro-info); }
  .table-wrap { max-width: 100%; overflow-x: auto; }
  table { width: 100%; border-collapse: collapse; }
  th, td {
    padding: 9px 10px;
    border-bottom: 1px solid var(--aro-border);
    text-align: left;
    vertical-align: top;
  }
  th {
    color: var(--aro-muted);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }
  tr:last-child td { border-bottom: 0; }
  tbody tr:hover { background: var(--vscode-list-hoverBackground); }
  details > summary { cursor: pointer; }
  .aro-provenance-icon {
    display: inline-flex;
    width: 1.25em;
    height: 1.25em;
    align-items: center;
    justify-content: center;
    flex: 0 0 1.25em;
    margin-inline-end: 4px;
    position: relative;
    border: 0;
    color: var(--aro-muted);
    vertical-align: 1px;
  }
  .aro-provenance-icon::before,
  .aro-provenance-icon::after {
    box-sizing: border-box;
  }
  .aro-provenance-icon[data-provenance="aro-set-last"]::before {
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--vscode-charts-blue);
    border-radius: 50%;
    content: "";
  }
  .aro-provenance-icon[data-provenance="aro-set-last"]::after {
    position: absolute;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--vscode-charts-blue);
    content: "";
  }
  .aro-provenance-icon[data-provenance="user-set-last"]::before {
    width: 7px;
    height: 7px;
    border: 1.5px solid var(--vscode-charts-yellow, var(--vscode-editorWarning-foreground));
    border-radius: 50%;
    content: "";
  }
  .aro-provenance-icon[data-provenance="inherited"]::before {
    width: 7px;
    height: 7px;
    border-right: 1.5px solid var(--vscode-charts-purple);
    border-bottom: 1.5px solid var(--vscode-charts-purple);
    content: "";
    transform: translateY(-1px) rotate(45deg);
  }
  .aro-provenance-icon[data-provenance="live-detected"]::before {
    width: 8px;
    height: 8px;
    border: 1.5px solid var(--aro-ready);
    border-radius: 50%;
    content: "";
  }
  .aro-provenance-icon[data-provenance="live-detected"]::after {
    position: absolute;
    width: 3px;
    height: 3px;
    border-radius: 50%;
    background: var(--aro-ready);
    content: "";
  }
  .aro-provenance-icon[data-provenance="user-confirmed"]::before {
    width: 8px;
    height: 5px;
    border-left: 1.5px solid var(--aro-ready);
    border-bottom: 1.5px solid var(--aro-ready);
    content: "";
    transform: translateY(-1px) rotate(-45deg);
  }
  .muted, .subtle, small { color: var(--aro-muted); }
  .empty, [role="status"].loading {
    color: var(--aro-muted);
  }
  [aria-busy="true"] { cursor: progress; }
  code, pre { overflow-wrap: anywhere; }
  @media (max-width: 760px) {
    .page, main { padding: 17px 14px; }
    .page-header, .header, .section-head { flex-wrap: wrap; }
  }
  @media (max-width: 440px) {
    .page, main { padding: 14px 10px; }
  }
  @media (prefers-reduced-motion: reduce) {
    *, *::before, *::after {
      scroll-behavior: auto !important;
      transition-duration: 0.01ms !important;
      animation-duration: 0.01ms !important;
      animation-iteration-count: 1 !important;
    }
  }
`;

function addAroOperationsThemeCss(styles) {
  return `${ARO_OPERATIONS_CSS}\n${styles || ""}`;
}

const ARO_PROVENANCE = Object.freeze({
  "aro-set-last": Object.freeze({ icon: "codicon-sparkle", label: "Aro set it last" }),
  "user-set-last": Object.freeze({ icon: "codicon-account", label: "User set it last" }),
  inherited: Object.freeze({ icon: "codicon-arrow-down", label: "Inherited" }),
  "live-detected": Object.freeze({ icon: "codicon-radio-tower", label: "Live/detected" }),
  "user-confirmed": Object.freeze({ icon: "codicon-pass", label: "User-confirmed" }),
});

function getAroProvenanceIcon(kind) {
  const icon = ARO_PROVENANCE[kind]?.icon;
  return typeof icon === "string" && icon.startsWith("codicon-")
    ? `$(${icon.slice("codicon-".length)})`
    : "";
}

function renderAroProvenanceIcon(kind, { detail = "", escapeHtml = (value) => String(value) } = {}) {
  const provenance = ARO_PROVENANCE[kind];
  if (!provenance) return "";
  const label = detail
    ? `${provenance.label}: ${detail}`
    : provenance.label;
  return `<span class="aro-provenance-icon ${escapeHtml(provenance.icon)}" data-provenance="${escapeHtml(kind)}" role="img" aria-label="${escapeHtml(label)}" title="${escapeHtml(label)}"></span>`;
}

module.exports = {
  ARO_OPERATIONS_CSS,
  ARO_PROVENANCE,
  addAroOperationsThemeCss,
  getAroProvenanceIcon,
  renderAroProvenanceIcon,
};
