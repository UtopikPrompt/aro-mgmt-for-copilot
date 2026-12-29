import { customElement } from "lit/decorators.js";
import { css, html, type TemplateResult } from "lit";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-routing-matrix-page")
export class AroRoutingMatrixPage extends AroLitPage {
  protected readonly pageId = "routing-matrix" as const;

  static override styles = [pageStyles, css`
    .scope, .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    .scope { justify-content: space-between; margin-bottom: 14px; padding: 9px 12px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-editorWidget-background); }
    .scope-group { display: flex; flex-wrap: wrap; gap: 4px; }
    .scope button { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); }
    .scope button[aria-pressed="true"] { color: var(--vscode-button-foreground); background: var(--vscode-button-background); border-color: var(--vscode-button-background); }
    .routing-toggle { display: flex; align-items: center; gap: 8px; margin: 0; }
    .models { display: grid; gap: 8px; grid-template-columns: repeat(auto-fit, minmax(220px, 1fr)); }
    .model {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 7px 9px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      background: var(--vscode-editor-background);
    }
    .model span { overflow-wrap: anywhere; }
    td select { min-width: 220px; }
    .dirty { color: var(--vscode-descriptionForeground); }
    td select { width: auto; }
    @media (max-width: 760px) { .scope { align-items: stretch; flex-direction: column; } .scope-group { width: 100%; } .scope button { flex: 1; } td select { width: 100%; } }
  `];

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
    const models = Array.isArray(payload.models)
      ? payload.models.filter(isRecord)
      : [];
    const dirty = payload.draftDirty === true;
    return this.renderPage(section === "capabilities" ? "Model Capabilities" : "Routing Matrix", html`
      <div class="scope">
        <div class="scope-group" aria-label="Routing scope">
          <button aria-pressed=${targetType === "global"} @click=${() => this.post({ type: "select", targetType: "global" })}>Global</button>
          <button aria-pressed=${targetType === "workspace"} @click=${() => this.post({ type: "select", targetType: "workspace" })}>Workspace</button>
        </div>
        <div class="scope-group" aria-label="Routing settings section">
          <button aria-pressed=${section === "matrix"} @click=${() => this.post({ type: "selectSection", section: "matrix" })}>Matrix</button>
          <button aria-pressed=${section === "capabilities"} @click=${() => this.post({ type: "selectSection", section: "capabilities" })}>Capabilities</button>
        </div>
        <label class="routing-toggle">
          <input
            type="checkbox"
            .checked=${policyEnabled}
            @change=${(event: Event) => this.post({
              type: "setRoutingEnabled",
              value: (event.target as HTMLInputElement).checked,
            })}>
          Routing enabled
        </label>
      </div>
      <aro-card>
        <aro-status-notice tone=${policyEnabled ? "ready" : "attention"}>
          ${section === "capabilities"
            ? `Model Capabilities · ${targetType} scope`
            : `${targetType === "workspace" ? "Workspace" : "Global"} Routing Matrix · ${policyEnabled ? "Routing enabled" : "Routing disabled"}`}
        </aro-status-notice>
        <p class="muted">
          ${section === "capabilities"
            ? "Model capabilities describe which live models can serve each task domain."
            : "The Routing Matrix assigns preferred models to task domains while preserving live inventory fallback rules."}
        </p>
        <div class="actions aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh routing state</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "refreshInventory" })}>Refresh model inventory</aro-action-button>
          ${section === "capabilities"
            ? html`<aro-action-button variant="secondary" @click=${() =>
                this.post({ type: "openCapabilityImport" })}>Import or export capabilities</aro-action-button>`
            : null}
          <aro-action-button @click=${() => this.post({ type: "save" })} ?disabled=${!dirty}>Save</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "reset" })} ?disabled=${!dirty}>Reset</aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>${section === "capabilities" ? "Capability coverage" : "Domain routing"}</h2>
            <p class="muted">${rows.length} task domain${rows.length === 1 ? "" : "s"} configured.</p>
          </div>
          <span class="dirty">${dirty ? "Unsaved changes" : "Saved"}</span>
        </div>
        <aro-data-table>
          <table aria-label=${section === "capabilities" ? "Model capability coverage" : "Routing Matrix domains"}>
            <thead><tr><th scope="col">Domain</th><th scope="col">Assigned model</th><th scope="col">Route source</th></tr></thead>
            <tbody>
              ${rows.length
                ? rows.map((row) => {
                  const domain = typeof row.domain === "string" ? row.domain : "Unknown";
                  const selected = models.find((model) => model.id === row.model);
                  return html`<tr>
                    <td><strong>${domain}</strong></td>
                    <td>
                      <select
                        aria-label=${`Model for ${domain}`}
                        @change=${(event: Event) => {
                          const value = (event.target as HTMLSelectElement).value;
                          const [vendor, id] = value.split("\0");
                          this.post({ type: "setDomainModel", domain, vendor: vendor ?? "", id: id ?? "" });
                        }}>
                        <option value="" ?selected=${!selected}>Use selected Chat model</option>
                        ${models.filter((model) => model.enabled === true).map((model) => html`
                          <option
                            value=${`${model.vendor}\0${model.id}`}
                            ?selected=${model.id === row.model && model.vendor === selected?.vendor}>
                            ${model.name} · ${model.vendor}
                          </option>`)}
                      </select>
                    </td>
                    <td>${typeof row.source === "string" ? row.source : "Not configured"}</td>
                  </tr>`;
                })
                : html`<tr><td colspan="3">No domain assignments are currently configured.</td></tr>`}
            </tbody>
          </table>
        </aro-data-table>
      </aro-card>
      <aro-card>
        <h2>Model enablement</h2>
        <div class="models">
          ${models.map((model) => html`
            <label class="model">
              <input
                type="checkbox"
                .checked=${model.enabled === true}
                @change=${(event: Event) => this.post({
                  type: "setModelEnabled",
                  id: String(model.id ?? ""),
                  vendor: String(model.vendor ?? ""),
                  enabled: (event.target as HTMLInputElement).checked,
                })}>
              <span>${model.name} · ${model.vendor}</span>
            </label>`)}
        </div>
        <p>${inventoryStatus} · ${modelCount} model${modelCount === 1 ? "" : "s"} available for routing.</p>
        ${section === "matrix"
          ? html`<p>When live inventory is unavailable, Aro can continue to evaluate saved choices and clearly reports fallback eligibility.</p>`
          : html`<p>Refresh inventory after signing in to a provider or changing the models offered by VS Code.</p>`}
      </aro-card>
    `);
  }
}
