import { customElement } from "lit/decorators.js";
import { css, html, type TemplateResult } from "lit";
import { state } from "lit/decorators.js";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-diagnostics-page")
export class AroDiagnosticsPage extends AroLitPage {
  protected readonly pageId = "diagnostics" as const;
  @state() private activeCategory = "";
  static override styles = [pageStyles, css`
    .incident-list { display: grid; gap: 12px; }
    .incident-card { padding: 14px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-editor-background); }
    .incident-head { display: flex; align-items: flex-start; justify-content: space-between; gap: 12px; margin-bottom: 10px; }
    .incident-title { display: flex; align-items: center; gap: 8px; }
    .incident-meta { color: var(--vscode-descriptionForeground); font-size: 11px; text-align: right; }
    .incident-summary, .incident-fix { padding: 8px 10px; border-left: 3px solid var(--vscode-focusBorder); border-radius: 3px; background: var(--vscode-editorWidget-background); }
    .incident-fix { border-left-color: var(--vscode-testing-iconPassed, var(--vscode-charts-green)); }
    .detail-grid { display: grid; grid-template-columns: 100px minmax(0, 1fr); gap: 8px 12px; margin: 10px 0; padding: 9px; border-radius: 3px; background: var(--vscode-editorWidget-background); font-size: 12px; }
    .detail-grid dt { color: var(--vscode-descriptionForeground); }
    .detail-grid dd { margin: 0; overflow-wrap: anywhere; }
    @media (max-width: 640px) { .incident-head { flex-direction: column; } .incident-meta { text-align: left; } .detail-grid { grid-template-columns: 1fr; gap: 2px; } }
  `];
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
    const categories = [...new Set(incidents
      .map((incident) => typeof incident.category === "string" ? incident.category : "Unknown"))]
      .sort();
    const visibleIncidents = this.activeCategory
      ? incidents.filter((incident) => (typeof incident.category === "string" ? incident.category : "Unknown") === this.activeCategory)
      : incidents;
    return this.renderPage("Diagnostics", html`
      <aro-card>
        <div class="aro-section-head">
          <p class="muted">Sensitive values are redacted before diagnostics leave this webview.</p>
          <div class="aro-actions">
            <aro-action-button @click=${this.refresh}>Refresh</aro-action-button>
            <aro-action-button variant="secondary" @click=${this.copy}>Copy diagnostics</aro-action-button>
            <aro-action-button variant="secondary" @click=${() => this.post({ type: "copyDraft" })}>Copy issue draft</aro-action-button>
            <aro-action-button variant="secondary" @click=${() => this.post({ type: "openDraft" })}>Open GitHub draft</aro-action-button>
          </div>
        </div>
      </aro-card>
      <aro-card>
        ${categories.length
          ? html`<nav class="aro-tabs" aria-label="Diagnostic categories">
              <button class="aro-tab" aria-selected=${this.activeCategory === ""} @click=${() => { this.activeCategory = ""; }}>All categories</button>
              ${categories.map((category) => html`<button class="aro-tab" aria-selected=${this.activeCategory === category} @click=${() => { this.activeCategory = category; }}>${category}</button>`)}
            </nav>`
          : null}
        ${visibleIncidents.length
          ? html`<div class="incident-list">
              ${visibleIncidents.map((incident) => {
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
                  return html`<article class="incident-card">
                    <div class="incident-head">
                      <div class="incident-title"><strong>${category}</strong><aro-badge>${status}</aro-badge></div>
                      ${timestamp ? html`<span class="incident-meta">${timestamp}</span>` : null}
                    </div>
                    <div class="incident-summary">${summary}</div>
                    <dl class="detail-grid">
                      <dt>Expected</dt><dd>${typeof incident.expected === "string" ? incident.expected : "Not recorded"}</dd>
                      <dt>Observed</dt><dd>${typeof incident.observed === "string" ? incident.observed : "Not recorded"}</dd>
                    </dl>
                    ${incident.evidence
                      ? html`<details><summary>Evidence</summary><pre>${String(incident.evidence)}</pre></details>`
                      : null}
                    <div class="incident-fix"><strong>Recommended fix</strong><p>${fix}</p></div>
                  </article>`;
                })}
            </div>`
          : html`<aro-empty-state heading="No incidents collected" state="empty">
              Run a health check or refresh diagnostics after the relevant Aro action.
            </aro-empty-state>`}
      </aro-card>
    `);
  }
}
