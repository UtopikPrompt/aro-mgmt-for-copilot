import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-health-page")
export class AroRoutingHealthPage extends AroLitPage {
  protected readonly pageId = "routing-health" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const inventoryStatus = typeof payload.inventoryStatus === "string"
      ? payload.inventoryStatus
      : "Unavailable";
    const providerCount = typeof payload.providerCount === "number" ? payload.providerCount : 0;
    const modelCount = typeof payload.modelCount === "number" ? payload.modelCount : 0;
    const policyEnabled = payload.policyEnabled === true;
    const providerRefreshing = payload.providerRefreshing === true;
    const inventoryError = typeof payload.inventoryError === "string"
      ? payload.inventoryError
      : null;
    const routingStatus = typeof payload.routingStatus === "string"
      ? payload.routingStatus
      : policyEnabled ? "Routing policy enabled" : "Routing policy disabled";
    const routingDetail = typeof payload.routingDetail === "string"
      ? payload.routingDetail
      : "Review the Routing Matrix or refresh model inventory to verify routing availability.";
    return this.renderPage("Routing Health", html`
      <div class="aro-section-head">
        <aro-status-notice
          tone=${inventoryError ? "error" : inventoryStatus === "Live" ? "ready" : "attention"}>
          ${providerRefreshing
            ? "Checking provider inventory and live model availability."
            : inventoryError
              ? inventoryError
              : routingStatus}
        </aro-status-notice>
        <div class="aro-actions">
          <aro-action-button @click=${() => this.post({ type: "refreshInventory" })} ?disabled=${providerRefreshing}>
            ${providerRefreshing ? "Refreshing inventory…" : "Refresh inventory"}
          </aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "openRoutingInsights" })}>
            View routing details
          </aro-action-button>
        </div>
      </div>
      <aro-card>
        <h2>Available models and routing impact</h2>
        <p class="muted">Live provider inventory is kept separate from saved fallback eligibility.</p>
        <div class="aro-health-grid">
          <div class="aro-health-item status-${inventoryError ? "error" : inventoryStatus === "Live" ? "ready" : "attention"}">
            <span>Available models</span><strong>${providerRefreshing ? "Checking" : inventoryStatus}</strong>
            <p class="muted">${modelCount} model${modelCount === 1 ? "" : "s"} from ${providerCount} provider${providerCount === 1 ? "" : "s"}.</p>
          </div>
          <div class="aro-health-item status-${policyEnabled ? "ready" : "attention"}">
            <span>Routing policy</span><strong>${policyEnabled ? "Enabled" : "Disabled"}</strong>
            <p class="muted">${routingStatus}</p>
          </div>
          <div class="aro-health-item status-${inventoryError ? "error" : "info"}">
            <span>Routing impact</span><strong>${inventoryError ? "Needs review" : inventoryStatus === "Live" ? "Live" : "Degraded"}</strong>
            <p class="muted">${routingDetail}</p>
          </div>
        </div>
      </aro-card>
    `);
  }
}
