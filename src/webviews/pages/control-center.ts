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
      <div class="aro-section-head">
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
      </div>
      <div class="aro-summary-grid">
        <div class="aro-summary-card ${enabled ? "approved" : "input"}">
          <span>Routing state</span><strong>${enabled ? "Enabled" : "Disabled"}</strong>
        </div>
        <div class="aro-summary-card ${inventoryStatus === "Live" ? "approved" : "revision"}">
          <span>Model inventory</span><strong>${inventoryStatus}</strong>
        </div>
        <div class="aro-summary-card">
          <span>Verified routing records</span><strong>${routeCount}</strong>
        </div>
        <div class="aro-summary-card">
          <span>Evolution proposals</span><strong>${proposalCount}</strong>
        </div>
      </div>
      <aro-card>
        <h2>Controls</h2>
        <p class="muted">Open a focused Aro management surface without losing the current dashboard.</p>
        <div class="aro-actions">
          <aro-action-button @click=${() =>
            this.post({ type: "openControl", control: "matrix" })}>Open Routing Matrix</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openRoutingHealth" })}>Open Health</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openRoutingInsights" })}>Open Routing Insights</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openControl", control: "openEvolution" })}>Open Evolution</aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Recommended next actions</h2>
        ${nextActions.length
          ? html`<ol class="aro-list">${nextActions.map((action) => html`<li>${action}</li>`)}</ol>`
          : html`<p>Aro is ready. Run a task and review Routing Insights and Judge Metrics for outcomes.</p>`}
      </aro-card>
    `);
  }
}
