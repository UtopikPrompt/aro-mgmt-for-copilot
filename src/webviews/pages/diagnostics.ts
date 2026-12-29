import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-diagnostics-page")
export class AroDiagnosticsPage extends AroLitPage {
  protected readonly pageId = "diagnostics" as const;
  private copy(): void {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    this.post({ type: "copyDiagnostics", text: JSON.stringify(payload, null, 2) });
  }
  override render(): TemplateResult {
    return this.renderPage("Diagnostics", html`
      <aro-card>
        <aro-action-button @click=${this.refresh}>Refresh</aro-action-button>
        <aro-action-button variant="secondary" @click=${this.copy}>Copy diagnostics</aro-action-button>
        ${this.state.payload
          ? html`<aro-data-table><pre>${JSON.stringify(this.state.payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="No incidents" state="empty"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
