import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-status-notice")
export class AroStatusNotice extends LitElement {
  @property({ type: String }) tone: "info" | "attention" | "error" | "ready" = "info";

  static override styles = css`
    .notice {
      display: block;
      min-width: 0;
      max-width: 100%;
      padding: var(--aro-space-2, 12px) var(--aro-space-3, 18px);
      border: 1px solid var(--vscode-panel-border);
      border-left: 3px solid var(--vscode-focusBorder);
      border-radius: var(--aro-radius-control, 4px);
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-editorWidget-background);
      overflow-wrap: anywhere;
      word-break: normal;
    }
    .attention { border-left-color: var(--vscode-editorWarning-foreground); }
    .error { border-left-color: var(--vscode-errorForeground); }
    .ready { border-left-color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
    .notice:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
  `;

  protected override render(): TemplateResult {
    return html`<div class="notice ${this.tone}" role="status" aria-live="polite"><slot></slot></div>`;
  }
}
