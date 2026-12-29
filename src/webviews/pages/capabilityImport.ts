import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-capability-import-page")
export class AroCapabilityImportPage extends AroLitPage {
  protected readonly pageId = "capability-import" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Capability Import Preview", html`
      <aro-card>
        ${Object.keys(payload).length
          ? html`<aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="No capability document" state="empty"></aro-empty-state>`}
      </aro-card>
      <aro-action-button @click=${() => this.post({ type: "refresh", page: this.pageId })}>Apply</aro-action-button>
      <aro-action-button variant="secondary" @click=${() => this.post({ type: "refresh", page: this.pageId })}>Cancel</aro-action-button>
    `);
  }
}
