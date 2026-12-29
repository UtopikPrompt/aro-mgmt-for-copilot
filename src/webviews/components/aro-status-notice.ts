import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-status-notice")
export class AroStatusNotice extends LitElement {
  @property({ type: String }) tone: "info" | "attention" | "error" | "ready" = "info";

  static override styles = css`
    .notice {
      display: block;
      padding: var(--aro-space-2, 12px) var(--aro-space-3, 18px);
      border: 1px solid var(--vscode-panel-border);
      border-left: 3px solid var(--vscode-focusBorder);
      border-radius: var(--aro-control-radius, 4px);
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-editorWidget-background);
    }
    .attention { border-left-color: var(--vscode-editorWarning-foreground); }
    .error { border-left-color: var(--vscode-errorForeground); }
    .ready { border-left-color: var(--vscode-testing-iconPassed); }
  `;

  protected override render(): TemplateResult {
    return html`<div class="notice ${this.tone}" role="status" aria-live="polite"><slot></slot></div>`;
  }
}
