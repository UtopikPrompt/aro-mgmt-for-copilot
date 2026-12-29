import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-empty-state")
export class AroEmptyState extends LitElement {
  static override styles = css`
    :host {
      display: block;
      padding: var(--aro-space-4, 24px);
      border: 1px dashed var(--vscode-widget-border);
      border-radius: var(--aro-radius-panel, 6px);
      color: var(--vscode-descriptionForeground);
      text-align: center;
    }
  `;

  protected override render(): TemplateResult {
    return html`<slot></slot>`;
  }
}
