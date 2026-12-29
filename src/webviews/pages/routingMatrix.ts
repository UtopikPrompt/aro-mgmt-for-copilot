import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-matrix-page")
export class AroRoutingMatrixPage extends AroLitPage {
  protected readonly pageId = "routing-matrix" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Routing Matrix", html`
      <aro-card>
        ${Object.keys(payload).length
          ? html`<aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="Routing Matrix state unavailable" state="unavailable"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
