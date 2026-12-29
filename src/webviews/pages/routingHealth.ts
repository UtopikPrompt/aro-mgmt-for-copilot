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
      <aro-card>
        <aro-status-notice
          tone=${inventoryError ? "error" : inventoryStatus === "Live" ? "ready" : "attention"}
          detail=${providerRefreshing ? "Refreshing model inventory" : `Inventory status: ${inventoryStatus}`}>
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
            Open Routing Insights
          </aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Provider inventory</h2>
        <aro-data-table>
          <table aria-label="Routing health summary">
            <tbody>
              <tr><th scope="row">Inventory</th><td>${inventoryStatus}</td></tr>
              <tr><th scope="row">Providers detected</th><td>${providerCount}</td></tr>
              <tr><th scope="row">Models detected</th><td>${modelCount}</td></tr>
              <tr><th scope="row">Routing policy</th><td>${policyEnabled ? "Enabled" : "Disabled"}</td></tr>
              <tr><th scope="row">Routing state</th><td>${routingStatus}</td></tr>
            </tbody>
          </table>
        </aro-data-table>
        <p>${routingDetail}</p>
      </aro-card>
    `);
  }
}
