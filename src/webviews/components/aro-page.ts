import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-page")
export class AroPage extends LitElement {
  static override styles = css`
    :host {
      display: block;
      min-width: 0;
      max-width: 100%;
      min-height: 100vh;
    }
    main {
      width: min(var(--aro-content-width, 1120px), 100%);
      min-width: 0;
      max-width: 100%;
      box-sizing: border-box;
      margin: 0 auto;
      padding: var(--aro-space-4, 24px);
    }
    @media (max-width: 760px) {
      main { padding: var(--aro-space-3, 18px) var(--aro-space-2, 12px); }
    }
    @media (max-width: 440px) {
      main { padding: 14px 10px; }
    }
  `;

  protected override render(): TemplateResult {
    return html`<main><slot></slot></main>`;
  }
}
