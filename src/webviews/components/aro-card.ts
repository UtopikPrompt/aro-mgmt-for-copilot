import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-card")
export class AroCard extends LitElement {
  static override styles = css`
    :host {
      display: block;
      min-width: 0;
      margin-bottom: var(--aro-space-2, 12px);
      border: 1px solid var(--vscode-panel-border);
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editorWidget-background);
    }
    article { min-width: 0; padding: var(--aro-space-2, 12px) var(--aro-space-3, 18px); }
  `;

  protected override render(): TemplateResult {
    return html`<article><slot></slot></article>`;
  }
}
