import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-control-center-page")
export class AroControlCenterPage extends AroLitPage {
  protected readonly pageId = "control-center" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const enabled = payload.enabled === true;
    const inventoryStatus = typeof payload.inventoryStatus === "string"
      ? payload.inventoryStatus
      : "Unavailable";
    const routeCount = typeof payload.routeCount === "number" ? payload.routeCount : 0;
    const proposalCount = typeof payload.proposalCount === "number" ? payload.proposalCount : 0;
    const nextActions = Array.isArray(payload.nextActions)
      ? payload.nextActions.filter((action): action is string => typeof action === "string")
      : [];
    return this.renderPage("Aro Control Center", html`
      <aro-card>
        <aro-status-notice tone=${enabled ? "ready" : "attention"}>
          Routing is ${enabled ? "enabled" : "disabled"}. Model inventory is ${inventoryStatus.toLowerCase()}.
        </aro-status-notice>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "dashboardAction", action: "toggle-routing" })}>
            ${enabled ? "Disable routing" : "Enable routing"}
          </aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "dashboardAction", action: "refresh-inventory" })}>
            Refresh model inventory
          </aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Workspace summary</h2>
        <aro-data-table>
          <table aria-label="Aro workspace summary">
            <tbody>
              <tr><th scope="row">Routing</th><td>${enabled ? "Enabled" : "Disabled"}</td></tr>
              <tr><th scope="row">Model inventory</th><td>${inventoryStatus}</td></tr>
              <tr><th scope="row">Verified routing records</th><td>${routeCount}</td></tr>
              <tr><th scope="row">Evolution proposals</th><td>${proposalCount}</td></tr>
            </tbody>
          </table>
        </aro-data-table>
      </aro-card>
      <aro-card>
        <h2>Recommended next actions</h2>
        ${nextActions.length
          ? html`<ol>${nextActions.map((action) => html`<li>${action}</li>`)}</ol>`
          : html`<p>Aro is ready. Run a task and review Routing Insights and Judge Metrics for outcomes.</p>`}
        <div class="aro-actions">
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "matrix" })}>Open Routing Matrix</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openRoutingHealth" })}>Open Health</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openRoutingInsights" })}>Open Routing Insights</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openEvolution" })}>Open Evolution</aro-action-button>
        </div>
      </aro-card>
    `);
  }
}
