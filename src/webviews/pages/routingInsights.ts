import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-insights-page")
export class AroRoutingInsightsPage extends AroLitPage {
  protected readonly pageId = "routing-insights" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const routingHistory = isRecord(payload.routingHistory) ? payload.routingHistory : {};
    const ranking = Array.isArray(payload.ranking) ? payload.ranking.filter(isRecord) : [];
    return this.renderPage("Routing Insights", html`
      <aro-card>
        <p>Compare verified routing outcomes and model assignments across task domains.</p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh evidence</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "openEvolution" })}>Open Evolution</aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Routing summary</h2>
        <aro-data-table>
          <table aria-label="Routing outcome summary">
            <tbody>
              <tr><th scope="row">Verified attempts</th><td>${typeof routingHistory.total === "number" ? routingHistory.total : 0}</td></tr>
              <tr><th scope="row">Approved</th><td>${typeof routingHistory.approved === "number" ? routingHistory.approved : 0}</td></tr>
              <tr><th scope="row">Needs revision</th><td>${typeof routingHistory.needs_revision === "number" ? routingHistory.needs_revision : 0}</td></tr>
              <tr><th scope="row">Needs input</th><td>${typeof routingHistory.needs_input === "number" ? routingHistory.needs_input : 0}</td></tr>
              <tr><th scope="row">Rejected</th><td>${typeof routingHistory.rejected === "number" ? routingHistory.rejected : 0}</td></tr>
              <tr><th scope="row">Confirmed model uses</th><td>${typeof routingHistory.resolvedModelVerified === "number" ? routingHistory.resolvedModelVerified : 0}</td></tr>
            </tbody>
          </table>
        </aro-data-table>
      </aro-card>
      <aro-card>
        <h2>Model ranking</h2>
        ${ranking.length
          ? html`<aro-data-table>
              <table aria-label="Model ranking by domain">
                <thead><tr><th scope="col">Model</th><th scope="col">Domain</th><th scope="col">Exact outcomes</th><th scope="col">Routing basis</th></tr></thead>
                <tbody>${ranking.map((row) => html`<tr>
                  <td><strong>${typeof row.modelId === "string" ? row.modelId : "Unknown model"}</strong></td>
                  <td>${typeof row.domain === "string" ? row.domain : "Unknown"}</td>
                  <td>${typeof row.total === "number" ? row.total : 0}</td>
                  <td>${typeof row.rankBasis === "string" ? row.rankBasis : "Routing state unavailable"}</td>
                </tr>`)}</tbody>
              </table>
            </aro-data-table>`
          : html`<aro-empty-state heading="No routing evidence yet" state="no-results">
              Complete routed Aro tasks to build verified model outcomes and comparisons.
            </aro-empty-state>`}
      </aro-card>
    `);
  }
}
