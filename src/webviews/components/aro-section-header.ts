import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-section-header")
export class AroSectionHeader extends LitElement {
  @property({ type: String }) heading = "";

  static override styles = css`
    header {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: var(--aro-space-2, 12px);
      margin: var(--aro-space-3, 18px) 0 var(--aro-space-1, 6px);
    }
    h2 { margin: 0; font-size: 15px; }
  `;

  protected override render(): TemplateResult {
    return html`<header><h2>${this.heading}</h2><slot></slot></header>`;
  }
}
