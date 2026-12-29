import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-routing-matrix-page")
export class AroRoutingMatrixPage extends AroLitPage {
  protected readonly pageId = "routing-matrix" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const section = payload.section === "capabilities" ? "capabilities" : "matrix";
    const targetType = payload.targetType === "workspace" ? "workspace" : "global";
    const policyEnabled = payload.policyEnabled === true;
    const inventoryStatus = typeof payload.inventoryStatus === "string"
      ? payload.inventoryStatus
      : "Unavailable";
    const modelCount = typeof payload.modelCount === "number" ? payload.modelCount : 0;
    const rows = Array.isArray(payload.domains)
      ? payload.domains.filter(isRecord)
      : [];
    return this.renderPage("Routing Matrix", html`
      <aro-card>
        <aro-status-notice tone=${policyEnabled ? "ready" : "attention"}>
          ${section === "capabilities"
            ? `Model Capabilities · ${targetType} scope`
            : `${targetType === "workspace" ? "Workspace" : "Global"} Routing Matrix · ${policyEnabled ? "Routing enabled" : "Routing disabled"}`}
        </aro-status-notice>
        <p>
          ${section === "capabilities"
            ? "Model capabilities describe which live models can serve each task domain."
            : "The Routing Matrix assigns preferred models to task domains while preserving live inventory fallback rules."}
        </p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh routing state</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "refreshInventory" })}>Refresh model inventory</aro-action-button>
          ${section === "capabilities"
            ? html`<aro-action-button variant="secondary" @click=${() =>
                this.post({ type: "openCapabilityImport" })}>Import or export capabilities</aro-action-button>`
            : null}
        </div>
      </aro-card>
      <aro-card>
        <h2>${section === "capabilities" ? "Capability coverage" : "Domain routing"}</h2>
        <aro-data-table>
          <table aria-label=${section === "capabilities" ? "Model capability coverage" : "Routing Matrix domains"}>
            <thead><tr><th scope="col">Domain</th><th scope="col">Assigned model</th><th scope="col">Route source</th></tr></thead>
            <tbody>
              ${rows.length
                ? rows.map((row) => html`<tr>
                    <td><strong>${typeof row.domain === "string" ? row.domain : "Unknown"}</strong></td>
                    <td>${typeof row.model === "string" ? row.model : "Use selected Chat model"}</td>
                    <td>${typeof row.source === "string" ? row.source : "Not configured"}</td>
                  </tr>`)
                : html`<tr><td colspan="3">No domain assignments are currently configured.</td></tr>`}
            </tbody>
          </table>
        </aro-data-table>
      </aro-card>
      <aro-card>
        <h2>Inventory state</h2>
        <p>${inventoryStatus} · ${modelCount} model${modelCount === 1 ? "" : "s"} available for routing.</p>
        ${section === "matrix"
          ? html`<p>When live inventory is unavailable, Aro can continue to evaluate saved choices and clearly reports fallback eligibility.</p>`
          : html`<p>Refresh inventory after signing in to a provider or changing the models offered by VS Code.</p>`}
      </aro-card>
    `);
  }
}
