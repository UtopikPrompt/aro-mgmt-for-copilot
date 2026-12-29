import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-page-header")
export class AroPageHeader extends LitElement {
  @property({ type: String }) heading = "";

  static override styles = css`
    header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: var(--aro-space-2, 12px);
      margin-bottom: var(--aro-space-3, 18px);
    }
    h1 {
      margin: 0;
      font-size: 21px;
      line-height: 1.25;
    }
    @media (max-width: 760px) {
      header { flex-wrap: wrap; }
    }
  `;

  protected override render(): TemplateResult {
    return html`
      <header>
        <h1>${this.heading}</h1>
        <slot name="actions"></slot>
      </header>
    `;
  }
}
