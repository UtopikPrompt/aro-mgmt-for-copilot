import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-health-page")
export class AroRoutingHealthPage extends AroLitPage {
  protected readonly pageId = "routing-health" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Routing Health", html`
      <aro-card>
        <aro-action-button @click=${this.refresh}>Refresh inventory</aro-action-button>
        ${Object.keys(payload).length
          ? html`<aro-status-notice tone="ready">Routing recovery state is available.</aro-status-notice><aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="Routing health unavailable" state="unavailable"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
