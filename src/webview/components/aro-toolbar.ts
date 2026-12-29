import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-toolbar")
export class AroToolbar extends LitElement {
  static styles = css`
    :host {
      display: flex;
      flex-wrap: wrap;
      align-items: center;
      gap: var(--aro-space-1, 6px);
      margin: var(--aro-space-2, 12px) 0;
    }
  `;

  protected render(): TemplateResult {
    return html`<slot></slot>`;
  }
}
