const ARO_OPERATIONS_CSS = `
  :root {
    color-scheme: light dark;
    --aro-space-1: 6px;
    --aro-space-2: 12px;
    --aro-space-3: 18px;
    --aro-space-4: 24px;
    --aro-radius-control: 4px;
    --aro-radius-panel: 6px;
    --aro-content-width: 1120px;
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
    border: 1px solid var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-background)));
    border-radius: var(--aro-radius-control);
    padding: var(--aro-space-1) var(--aro-space-2);
    cursor: pointer;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
  }
  button.secondary, .action.secondary {
    color: var(--vscode-button-secondaryForeground);
    background: var(--vscode-button-secondaryBackground);
    border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
  }
  button:hover:not(:disabled), .action:hover:not(:disabled) {
    background: var(--vscode-button-hoverBackground, var(--vscode-button-background));
  }
  button.secondary:hover:not(:disabled), .action.secondary:hover:not(:disabled) {
    background: var(--vscode-button-secondaryHoverBackground, var(--vscode-button-secondaryBackground));
  }
  button:active:not(:disabled), .action:active:not(:disabled) {
    border-color: var(--vscode-focusBorder);
  }
  button:disabled, .action:disabled {
    cursor: not-allowed;
    color: var(--vscode-disabledForeground, var(--vscode-button-secondaryForeground));
    background: var(--vscode-button-secondaryBackground);
    border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
    opacity: 0.55;
  }
  :where(button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }
  .page-header, .header, .section-head {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: var(--aro-space-2);
  }
  .page-header h1 { margin: 0; font-size: 21px; line-height: 1.25; }
  .section-head h2 { margin: 0; font-size: 15px; }
  .toolbar, .actions { display: flex; flex-wrap: wrap; align-items: center; gap: var(--aro-space-1); }
  .card, .metric, .health-item, .detail-card, .request, .stat {
    border: 1px solid var(--aro-border);
    border-radius: var(--aro-radius-panel);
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
    border: 0;
    color: var(--aro-muted);
    font-family: inherit;
    font-size: 12px;
    font-weight: 700;
    line-height: 1;
    vertical-align: 1px;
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
  @media (forced-colors: active) {
    button, input, select, textarea, summary, [tabindex],
    .card, .metric, .health-item, .detail-card, .request, .stat,
    .notice, table, th, td {
      border-color: CanvasText;
    }
    button, .action {
      color: ButtonText;
      background: ButtonFace;
    }
    button:disabled, .action:disabled {
      color: GrayText;
      opacity: 1;
    }
    :where(button, input, select, textarea, summary, [tabindex]):focus-visible {
      outline: 2px solid Highlight;
    }
    .status-dot, .aro-provenance-icon {
      color: CanvasText;
      background: Canvas;
    }
  }
`;

function addAroOperationsThemeCss(styles) {
  return `${ARO_OPERATIONS_CSS}\n${styles || ""}`;
}

const ARO_PROVENANCE = Object.freeze({
  "aro-set-last": Object.freeze({ icon: "✦", label: "Set automatically by Aro" }),
  "user-set-last": Object.freeze({ icon: "✎", label: "Set or confirmed by the user" }),
  inherited: Object.freeze({ icon: "↳", label: "Inherited from Global" }),
  "live-detected": Object.freeze({ icon: "◉", label: "Confirmed by live inventory" }),
  "user-confirmed": Object.freeze({ icon: "✓", label: "Optionally confirmed by the user" }),
});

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
  ARO_OPERATIONS_CSS,
  ARO_PROVENANCE,
  addAroOperationsThemeCss,
  getAroProvenanceIcon,
  renderAroProvenanceIcon,
};
