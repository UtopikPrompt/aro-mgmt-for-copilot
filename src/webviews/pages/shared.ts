import "../components";
import { LitElement, css, html, type CSSResultGroup, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HostToWebviewMessage, PageId, WebviewToHostMessage } from "../messages";

document.documentElement.dataset.aroBundleLoaded = "true";

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToHostMessage): void;
};

export interface AroPageState {
  readonly title: string;
  readonly payload: unknown;
  readonly loading: boolean;
  readonly error: string | null;
}

export const pageStyles = css`
  :host {
    display: block;
    min-width: 0;
    max-width: 100%;
    min-height: 100vh;
    color: var(--vscode-foreground);
    background: var(--vscode-editor-background);
    font: 13px/1.5 var(--vscode-font-family);
    overflow-wrap: anywhere;
  }

  * { box-sizing: border-box; }

  .aro-topbar {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 7px;
    min-width: 0;
    min-height: 48px;
    padding: 8px 20px;
    border-bottom: 1px solid var(--vscode-panel-border);
    color: var(--vscode-descriptionForeground);
  }

  .aro-topbar strong {
    color: var(--vscode-foreground);
    font-weight: 500;
  }

  .aro-topbar > * {
    min-width: 0;
    overflow-wrap: anywhere;
  }

  .page-header {
    display: flex;
    align-items: flex-start;
    justify-content: space-between;
    gap: 18px;
    margin-bottom: 18px;
  }

  .page-header > * {
    min-width: 0;
  }

  .page-header h1 {
    margin: 0;
    font-size: 21px;
    line-height: 1.25;
    font-weight: 600;
  }

  .page-header p {
    max-width: 760px;
    margin: 5px 0 0;
    color: var(--vscode-descriptionForeground);
  }

  h2 {
    margin: 0 0 10px;
    font-size: 15px;
    line-height: 1.35;
  }

  h3 {
    margin: 16px 0 8px;
    font-size: 13px;
  }

  p {
    margin: 5px 0 10px;
  }

  ul,
  ol {
    margin: 8px 0;
    padding-left: 22px;
  }

  li + li { margin-top: 5px; }

  code,
  pre {
    font-family: var(--vscode-editor-font-family);
    overflow-wrap: anywhere;
  }

  pre {
    padding: 10px;
    overflow: auto;
    border-radius: 4px;
    background: var(--vscode-textCodeBlock-background);
  }

  aro-card + aro-card,
  aro-card + aro-status-notice,
  aro-status-notice + aro-card {
    margin-top: 12px;
  }

  aro-status-notice,
  aro-empty-state {
    display: block;
    margin-bottom: 12px;
  }

  aro-data-table {
    margin-top: 8px;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 4px;
  }

  table {
    width: 100%;
    border-collapse: collapse;
    font-size: 12px;
  }

  th,
  td {
    padding: 9px 10px;
    border-bottom: 1px solid var(--vscode-panel-border);
    text-align: left;
    vertical-align: top;
    overflow-wrap: anywhere;
  }

  th {
    color: var(--vscode-descriptionForeground);
    font-size: 11px;
    font-weight: 600;
    white-space: nowrap;
  }

  tr:last-child td,
  tr:last-child th { border-bottom: 0; }

  tbody tr:hover { background: var(--vscode-list-hoverBackground); }

  button,
  input,
  select,
  textarea {
    font: inherit;
  }

  button:not(.agent-name),
  select,
  input,
  textarea {
    border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
    border-radius: var(--aro-radius-control, 4px);
  }

  button:not(.agent-name) {
    min-height: 30px;
    padding: 6px 12px;
    cursor: pointer;
    color: var(--vscode-button-foreground);
    background: var(--vscode-button-background);
  }

  button:not(.agent-name):hover:not(:disabled) {
    background: var(--vscode-button-hoverBackground);
  }

  button:not(.agent-name):disabled {
    cursor: not-allowed;
    opacity: .55;
  }

  input,
  select,
  textarea {
    width: 100%;
    min-width: 0;
    padding: 6px 8px;
    color: var(--vscode-input-foreground);
    background: var(--vscode-input-background);
  }

  input[type="checkbox"],
  input[type="radio"] {
    width: auto;
    accent-color: var(--vscode-focusBorder);
  }

  textarea {
    min-height: 82px;
    resize: vertical;
    line-height: 1.45;
  }

  label {
    display: grid;
    gap: 5px;
    margin: 10px 0;
  }

  details > summary { cursor: pointer; }

  :where(button, input, select, textarea, summary, [tabindex]):focus-visible {
    outline: 2px solid var(--vscode-focusBorder);
    outline-offset: 2px;
  }

  .aro-actions {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: 8px;
    margin-top: 14px;
  }

  .aro-actions > label {
    min-width: 190px;
    margin: 0;
  }

  .aro-summary-grid,
  .aro-metric-grid,
  .aro-health-grid {
    display: grid;
    grid-template-columns: repeat(auto-fit, minmax(150px, 1fr));
    gap: 10px;
    margin: 12px 0 0;
  }

  .aro-summary-card,
  .aro-metric,
  .aro-health-item {
    min-width: 0;
    padding: 12px 14px;
    border: 1px solid var(--vscode-panel-border);
    border-radius: 6px;
    background: var(--vscode-editor-background);
  }

  .aro-summary-card span,
  .aro-metric span,
  .aro-health-item span {
    display: block;
    color: var(--vscode-descriptionForeground);
    font-size: 11px;
  }

  .aro-summary-card strong,
  .aro-metric strong,
  .aro-health-item strong {
    display: block;
    margin-top: 4px;
    font-size: 21px;
    line-height: 1.2;
  }

  .aro-summary-card.approved { border-top: 3px solid var(--vscode-charts-green); }
  .aro-summary-card.revision { border-top: 3px solid var(--vscode-charts-orange); }
  .aro-summary-card.rejected { border-top: 3px solid var(--vscode-charts-red); }
  .aro-summary-card.input { border-top: 3px solid var(--vscode-charts-blue); }

  .muted,
  .subtle,
  small {
    color: var(--vscode-descriptionForeground);
  }

  .empty,
  .muted-row {
    color: var(--vscode-descriptionForeground);
  }

  .aro-section {
    margin-top: 20px;
  }

  .aro-section-head {
    display: flex;
    align-items: center;
    justify-content: space-between;
    gap: 12px;
  }

  .aro-tabs {
    display: flex;
    flex-wrap: wrap;
    min-width: 0;
    max-width: 100%;
    gap: 4px;
    margin-bottom: 14px;
    border-bottom: 1px solid var(--vscode-widget-border);
  }

  .aro-tab {
    max-width: 100%;
    border: 0 !important;
    border-bottom: 2px solid transparent !important;
    border-radius: 0 !important;
    color: var(--vscode-descriptionForeground) !important;
    background: transparent !important;
    overflow-wrap: anywhere;
  }

  .aro-tab[aria-selected="true"] {
    border-bottom-color: var(--vscode-focusBorder) !important;
    color: var(--vscode-foreground) !important;
    font-weight: 600;
  }

  .aro-panel-grid {
    display: grid;
    grid-template-columns: minmax(0, 1.5fr) minmax(260px, 1fr);
    gap: 10px;
  }

  .aro-list {
    margin: 0;
    padding: 0;
    list-style: none;
  }

  .aro-list li {
    padding: 9px 0;
    border-bottom: 1px solid var(--vscode-panel-border);
  }

  .aro-list li:last-child { border-bottom: 0; }

  .status-ready { border-left-color: var(--vscode-testing-iconPassed) !important; }
  .status-attention { border-left-color: var(--vscode-editorWarning-foreground) !important; }
  .status-error { border-left-color: var(--vscode-errorForeground) !important; }
  .status-info { border-left-color: var(--vscode-focusBorder) !important; }

  @media (max-width: 760px) {
    .aro-topbar { padding-inline: 14px; }
    .page-header { flex-wrap: wrap; }
    .aro-panel-grid { grid-template-columns: 1fr; }
    .aro-summary-grid,
    .aro-metric-grid,
    .aro-health-grid { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  }

  @media (max-width: 440px) {
    .aro-topbar { padding: 7px 10px; }
    .aro-actions { align-items: stretch; flex-direction: column; }
    .aro-actions > * { width: 100%; }
    .aro-summary-grid,
    .aro-metric-grid,
    .aro-health-grid { grid-template-columns: 1fr; }
  }

  @media (prefers-reduced-motion: reduce) {
    *,
    *::before,
    *::after {
      scroll-behavior: auto !important;
      transition-duration: .01ms !important;
      animation-duration: .01ms !important;
      animation-iteration-count: 1 !important;
    }
  }

  @media (forced-colors: active) {
    table,
    th,
    td,
    button,
    input,
    select,
    textarea,
    aro-card,
    aro-status-notice,
    aro-empty-state {
      border-color: CanvasText;
    }
  }
`;

export abstract class AroLitPage extends LitElement {
  @property({ attribute: false })
  state: AroPageState = { title: "Aro", payload: null, loading: false, error: null };

  @state()
  protected localPayload: unknown = null;

  protected abstract readonly pageId: PageId;
  private readonly vscode = acquireVsCodeApi();

  protected post(message: WebviewToHostMessage): void {
    this.vscode.postMessage(message);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("message", this.receiveHostMessage);
    const requestState = () => this.post({ type: "refresh", page: this.pageId });
    queueMicrotask(requestState);
    window.setTimeout(requestState, 0);
  }

  override disconnectedCallback(): void {
    window.removeEventListener("message", this.receiveHostMessage);
    super.disconnectedCallback();
  }

  private readonly receiveHostMessage = (event: MessageEvent<unknown>): void => {
    if (!isHostToWebviewMessage(event.data) || event.data.page !== this.pageId) return;
    if (event.data.type === "loading") {
      this.state = { ...this.state, loading: true, error: null };
    } else if (event.data.type === "error") {
      this.state = { ...this.state, loading: false, error: event.data.message };
    } else {
      this.localPayload = event.data.payload;
      this.state = { ...this.state, payload: event.data.payload, loading: false, error: null };
    }
  };

  protected renderPage(
    title: string,
    content: TemplateResult,
    subtitle = pageDescriptions[title] ?? "",
  ): TemplateResult {
    return html`
      <div class="aro-topbar">
        <span>Aro Management</span><span aria-hidden="true">/</span><strong>${title}</strong>
      </div>
      <aro-page>
        <header class="page-header">
          <div>
            <h1>${title}</h1>
            ${subtitle ? html`<p>${subtitle}</p>` : null}
          </div>
        </header>
        ${this.state.loading
          ? html`<aro-empty-state heading="Loading" state="loading"></aro-empty-state>`
          : this.state.error
            ? html`<aro-status-notice tone="error" detail="${this.state.error}">${this.state.error}</aro-status-notice>`
            : content}
      </aro-page>
    `;
  }

  protected refresh(): void {
    this.post({ type: "refresh", page: this.pageId });
  }

  static override styles: CSSResultGroup = pageStyles;
}

const pageDescriptions: Readonly<Record<string, string>> = Object.freeze({
  "Agents": "Assign domains and manage model enablement.",
  "Aro Control Center": "Review routing health and open the controls used to manage Aro.",
  "Aro Evolution": "Turn workspace needs and missing-agent requests into reusable agents and skills.",
  "Capability Import": "Review and transfer provider capability assignments safely.",
  "Development Regression Runner": "Run development-only regression scenarios in the isolated profile.",
  "Diagnostics": "Review collected incidents, copy evidence, and prepare a redacted issue draft.",
  "Judge Metrics": "Review Judge outcomes and compare recorded model performance.",
  "Regression": "Prepare the isolated development host for regression validation.",
  "Routing Health": "See which models are available and whether Aro can route requests.",
  "Routing Insights": "Compare verified routing outcomes and model assignments across task domains.",
  "Routing Matrix": "Configure model priorities, enablement, and capability coverage by scope.",
});

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHostToWebviewMessage(value: unknown): value is HostToWebviewMessage {
  if (!isRecord(value) || typeof value.type !== "string" || typeof value.page !== "string") return false;
  if (value.type === "state") return "payload" in value;
  if (value.type === "error") return typeof value.message === "string";
  return value.type === "loading";
}
