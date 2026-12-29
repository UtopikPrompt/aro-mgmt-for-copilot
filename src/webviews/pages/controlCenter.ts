import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-control-center-page")
export class AroControlCenterPage extends AroLitPage {
  protected readonly pageId = "control-center" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Aro Control Center", html`
      <aro-card>
        <aro-status-notice tone="ready">Control Center state is synchronized with the host.</aro-status-notice>
        <aro-action-button @click=${this.refresh}>Refresh</aro-action-button>
      </aro-card>
      ${Object.keys(payload).length
        ? html`<aro-card><aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table></aro-card>`
        : html`<aro-empty-state heading="No status data" state="no-results"></aro-empty-state>`}
    `);
  }
}
