import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";

@customElement("aro-data-table")
export class AroDataTable extends LitElement {
  static override styles = css`
    :host { display: block; max-width: 100%; overflow-x: auto; }
    table {
      width: 100%;
      border-collapse: collapse;
    }
    ::slotted(table) { width: 100%; border-collapse: collapse; }
  `;

  protected override render(): TemplateResult {
    return html`<slot></slot>`;
  }
}
