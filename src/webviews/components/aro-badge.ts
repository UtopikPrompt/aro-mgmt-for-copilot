import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-badge")
export class AroBadge extends LitElement {
  static override styles = css`
    :host {
      display: inline-block;
      max-width: 100%;
      padding: 2px 7px;
      border: 1px solid transparent;
      border-radius: 10px;
      color: var(--vscode-badge-foreground);
      background: var(--vscode-badge-background);
      font-size: 11px;
      line-height: 1.25;
      overflow-wrap: anywhere;
    }
  `;

  protected override render(): TemplateResult {
    return html`<slot></slot>`;
  }
}
