import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-diagnostics-page")
export class AroDiagnosticsPage extends AroLitPage {
  protected readonly pageId = "diagnostics" as const;
  private copy(): void {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const incidents = Array.isArray(payload.incidents)
      ? payload.incidents.filter(isRecord)
      : [];
    const text = incidents.map((incident) => {
      const category = typeof incident.category === "string" ? incident.category : "Unknown";
      const status = typeof incident.status === "string" ? incident.status : "Unknown";
      const summary = typeof incident.summary === "string" ? incident.summary : "";
      return `[${category}] ${status}${summary ? `\nSummary: ${summary}` : ""}`;
    }).join("\n\n");
    this.post({ type: "copyDiagnostics", text: text || "No incidents found." });
  }
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const incidents = Array.isArray(payload.incidents)
      ? payload.incidents.filter(isRecord)
      : [];
    return this.renderPage("Diagnostics", html`
      <aro-card>
        <p>Review collected Aro health and state incidents. Sensitive values are redacted before issue drafts are generated.</p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh</aro-action-button>
          <aro-action-button variant="secondary" @click=${this.copy}>Copy diagnostics</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "copyDraft" })}>Copy issue draft</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "openDraft" })}>Open GitHub draft</aro-action-button>
        </div>
        ${incidents.length
          ? html`<aro-data-table>
              <table aria-label="Aro diagnostics incidents">
                <thead><tr><th scope="col">Incident</th><th scope="col">Status</th><th scope="col">Summary</th><th scope="col">Recommended fix</th></tr></thead>
                <tbody>${incidents.map((incident) => {
                  const category = typeof incident.category === "string" ? incident.category : "Unknown";
                  const status = typeof incident.status === "string" ? incident.status : "Unknown";
                  const summary = typeof incident.summary === "string" ? incident.summary : "No summary recorded.";
                  const fix = typeof incident.suggestedFix === "string"
                    ? incident.suggestedFix
                    : typeof incident.observed === "string"
                      ? incident.observed
                      : "Review the incident details in VS Code.";
                  const timestamp = typeof incident.timestamp === "string"
                    ? incident.timestamp
                    : "";
                  return html`<tr>
                    <td><strong>${category}</strong>${timestamp ? html`<br><small>${timestamp}</small>` : null}</td>
                    <td><aro-badge>${status}</aro-badge></td>
                    <td>${summary}</td>
                    <td>${fix}</td>
                  </tr>`;
                })}</tbody>
              </table>
            </aro-data-table>`
          : html`<aro-empty-state heading="No incidents collected" state="empty">
              Run a health check or refresh diagnostics after the relevant Aro action.
            </aro-empty-state>`}
      </aro-card>
    `);
  }
}
