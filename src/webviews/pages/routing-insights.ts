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
    const feedback = Array.isArray(payload.feedback) ? payload.feedback.filter(isRecord) : [];
    return this.renderPage("Routing Insights", html`
      <aro-card>
        <h2>Routing summary</h2>
        <p class="muted">Counts include only verified routing outcomes.</p>
        <div class="aro-summary-grid">
          <div class="aro-summary-card"><span>Verified attempts</span><strong>${typeof routingHistory.total === "number" ? routingHistory.total : 0}</strong></div>
          <div class="aro-summary-card approved"><span>Approved</span><strong>${typeof routingHistory.approved === "number" ? routingHistory.approved : 0}</strong></div>
          <div class="aro-summary-card revision"><span>Needs revision</span><strong>${typeof routingHistory.needs_revision === "number" ? routingHistory.needs_revision : 0}</strong></div>
          <div class="aro-summary-card input"><span>Needs input</span><strong>${typeof routingHistory.needs_input === "number" ? routingHistory.needs_input : 0}</strong></div>
          <div class="aro-summary-card rejected"><span>Rejected</span><strong>${typeof routingHistory.rejected === "number" ? routingHistory.rejected : 0}</strong></div>
          <div class="aro-summary-card"><span>Confirmed model uses</span><strong>${typeof routingHistory.resolvedModelVerified === "number" ? routingHistory.resolvedModelVerified : 0}</strong></div>
        </div>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh evidence</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "openEvolution" })}>Open Evolution</aro-action-button>
        </div>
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
      ${feedback.length
        ? html`<aro-card>
            <h2>User feedback</h2>
            ${feedback.map((item) => html`
              <div class="aro-actions">
                <span>${typeof item.description === "string" ? item.description : "Feedback record"}</span>
                <aro-action-button
                  variant="secondary"
                  @click=${() => this.post({
                    type: "feedbackAction",
                    id: String(item.id ?? ""),
                    action: item.ignored === true ? "restore" : "ignore",
                  })}>
                  ${item.ignored === true ? "Restore" : "Ignore"}
                </aro-action-button>
                <aro-action-button
                  variant="secondary"
                  @click=${() => this.post({
                    type: "feedbackAction",
                    id: String(item.id ?? ""),
                    action: "delete",
                  })}>Delete</aro-action-button>
              </div>`)}
          </aro-card>`
        : null}
    `);
  }
}
