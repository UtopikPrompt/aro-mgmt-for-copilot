import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-insights-page")
export class AroRoutingInsightsPage extends AroLitPage {
  protected readonly pageId = "routing-insights" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Routing Insights", html`
      <aro-card>
        ${Object.keys(payload).length
          ? html`<aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="No routing evidence" state="no-results"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
