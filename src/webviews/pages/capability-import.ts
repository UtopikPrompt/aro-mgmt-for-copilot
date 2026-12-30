import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-capability-import-page")
export class AroCapabilityImportPage extends AroLitPage {
  protected readonly pageId = "capability-import" as const;

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const providers = Array.isArray(payload.providers)
      ? payload.providers.filter(isRecord)
      : [];
    const selectedProvider = typeof payload.selectedProvider === "string"
      ? payload.selectedProvider
      : "";
    const models = Array.isArray(payload.models)
      ? payload.models.filter(isRecord)
      : [];
    const preview = isRecord(payload.preview) ? payload.preview : null;
    const mode = payload.mode === "preview" || payload.mode === "result"
      ? payload.mode
      : "selection";
    const status = typeof payload.status === "string" ? payload.status : null;
    const inventoryStatus = typeof payload.inventoryStatus === "string"
      ? payload.inventoryStatus
      : "Unavailable";
    const domainTasks = Array.isArray(payload.domainTasks)
      ? payload.domainTasks.filter((domain): domain is string => typeof domain === "string")
      : [];
    const previewDocument = preview && isRecord(preview.document)
      ? preview.document
      : null;
    const previewModels = previewDocument && Array.isArray(previewDocument.models)
      ? previewDocument.models.filter(isRecord)
      : [];
    const additions = preview && Array.isArray(preview.additions)
      ? preview.additions.filter(isRecord)
      : [];
    const alreadyPresent = preview && Array.isArray(preview.alreadyPresent)
      ? preview.alreadyPresent.filter(isRecord)
      : [];

    return this.renderPage("Capability Import", html`
      ${status ? html`
        <aro-status-notice tone=${payload.statusTone === "ready"
          ? "ready"
          : payload.statusTone === "error"
            ? "error"
            : "info"}>
          ${status}
        </aro-status-notice>` : null}

      <aro-card>
        <h2>Provider transfer</h2>
        <p>Export or import model-to-domain capability assignments for a provider with live model inventory.</p>
        ${providers.length
          ? html`
            <label>
              Provider
              <select
                aria-label="Capability provider"
                @change=${(event: Event) => {
                  const provider = (event.target as HTMLSelectElement).value;
                  if (provider) this.post({ type: "selectCapabilityProvider", provider });
                }}>
                ${providers.map((provider) => html`
                  <option
                    value=${typeof provider.id === "string" ? provider.id : ""}
                    ?selected=${typeof provider.id === "string" && provider.id === selectedProvider}>
                    ${typeof provider.name === "string" ? provider.name : "Unknown provider"}
                    (${typeof provider.modelCount === "number" ? provider.modelCount : 0} models)
                  </option>`)}
              </select>
            </label>
            <div class="aro-actions">
              <aro-action-button
                @click=${() => {
                  if (selectedProvider) this.post({ type: "exportCapabilities", provider: selectedProvider });
                }}>
                Export capabilities
              </aro-action-button>
              <aro-action-button
                variant="secondary"
                @click=${() => {
                  if (selectedProvider) this.post({ type: "importCapabilities", provider: selectedProvider });
                }}>
                Choose JSON file
              </aro-action-button>
              <aro-action-button variant="secondary" @click=${this.refresh}>Refresh inventory</aro-action-button>
            </div>`
          : html`
            <aro-empty-state heading="No provider models available" state="empty">
              Refresh model inventory before exporting or importing capabilities.
            </aro-empty-state>`}
      </aro-card>

      ${mode === "preview" && preview
        ? html`
          <aro-card>
            <h2>Import preview</h2>
            <aro-status-notice tone="attention">
              Applying will add ${additions.length} capability assignment${additions.length === 1 ? "" : "s"};
              ${alreadyPresent.length} assignment${alreadyPresent.length === 1 ? " is" : "s are"} already present.
            </aro-status-notice>
            ${previewModels.length
              ? html`
                <aro-data-table>
                  <table aria-label="Capability import model preview">
                    <thead><tr><th scope="col">Model</th><th scope="col">Domains</th></tr></thead>
                    <tbody>${previewModels.map((model) => {
                      const modelDomains = Array.isArray(model.domains)
                        ? model.domains.filter((domain): domain is string => typeof domain === "string")
                        : [];
                      return html`<tr>
                        <td><strong>${typeof model.name === "string" ? model.name : "Unknown model"}</strong><br><small>${typeof model.id === "string" ? model.id : ""}</small></td>
                        <td>${modelDomains.length ? modelDomains.join(", ") : "No capability assignments"}</td>
                      </tr>`;
                    })}</tbody>
                  </table>
                </aro-data-table>`
              : html`<p>No model assignments are included in this document.</p>`}
            ${additions.length
              ? html`
                <h3>New assignments</h3>
                <aro-data-table>
                  <table aria-label="New capability assignments">
                    <thead><tr><th scope="col">Model</th><th scope="col">Domain</th></tr></thead>
                    <tbody>${additions.map((assignment) => html`
                      <tr>
                        <td>${typeof assignment.id === "string" ? assignment.id : "Unknown model"}</td>
                        <td>${typeof assignment.domain === "string" ? assignment.domain : "Unknown domain"}</td>
                      </tr>`)}</tbody>
                  </table>
                </aro-data-table>`
              : html`<p><strong>There are no new capability assignments to add.</strong></p>`}
            ${alreadyPresent.length
              ? html`
                <h3>Already present</h3>
                <p>${alreadyPresent.map((assignment) =>
                  `${typeof assignment.id === "string" ? assignment.id : "Unknown model"} · ${typeof assignment.domain === "string" ? assignment.domain : "Unknown domain"}`
                ).join("; ")}</p>`
              : null}
            <div class="aro-actions">
              <aro-action-button
                ?disabled=${additions.length === 0}
                @click=${() => {
                  if (selectedProvider) this.post({ type: "applyCapabilityImport", provider: selectedProvider });
                }}>
                Apply
              </aro-action-button>
              <aro-action-button
                variant="secondary"
                @click=${() => {
                  if (selectedProvider) this.post({ type: "cancelCapabilityImport", provider: selectedProvider });
                }}>
                Cancel
              </aro-action-button>
            </div>
          </aro-card>`
        : null}

      ${mode === "selection"
        ? html`
          <aro-card>
            <h2>Current provider inventory</h2>
            <p>${inventoryStatus} · ${models.length} model${models.length === 1 ? "" : "s"} · ${domainTasks.length} domain${domainTasks.length === 1 ? "" : "s"}</p>
            ${models.length
              ? html`
                <aro-data-table>
                  <table aria-label="Current provider model inventory">
                    <thead><tr><th scope="col">Model</th><th scope="col">Provider</th><th scope="col">Current domains</th></tr></thead>
                    <tbody>${models.map((model) => {
                      const modelVendor = typeof model.vendor === "string" ? model.vendor : "";
                      const modelDomains = Array.isArray(model.domains)
                        ? model.domains.filter((domain): domain is string => typeof domain === "string")
                        : [];
                      return html`<tr>
                        <td><strong>${typeof model.name === "string" ? model.name : typeof model.id === "string" ? model.id : "Unknown model"}</strong><br><small>${typeof model.id === "string" ? model.id : ""}</small></td>
                        <td>${typeof model.providerName === "string" ? model.providerName : modelVendor || "Unknown"}</td>
                        <td>${modelDomains.length ? modelDomains.join(", ") : "No assignments"}</td>
                      </tr>`;
                    })}</tbody>
                  </table>
                </aro-data-table>`
              : html`<aro-empty-state heading="No live models" state="empty">Refresh model inventory to detect providers and models.</aro-empty-state>`}
          </aro-card>`
        : null}
    `);
  }
}
