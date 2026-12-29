import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-regression-runner-page")
export class AroRegressionRunnerPage extends AroLitPage {
  protected readonly pageId = "regression-runner" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const status = isRecord(payload.status) ? payload.status : null;
    const catalog = isRecord(payload.catalog) ? payload.catalog : null;
    return this.renderPage("Development Regression Runner", html`
      <aro-status-notice tone="attention" detail="Development-only surface">
        Live runner callbacks are available only in a prepared development extension host.
      </aro-status-notice>
      <aro-card>
        <p>Review a regression batch, confirm the requested work in Copilot Chat, and wait for Aro's validated completion callback.</p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh runner</aro-action-button>
        </div>
        ${status
          ? html`<aro-data-table>
              <table aria-label="Regression runner status">
                <thead><tr><th scope="col">Status field</th><th scope="col">Value</th></tr></thead>
                <tbody>${Object.entries(status).map(([key, value]) => html`<tr>
                  <td><strong>${key}</strong></td>
                  <td>${typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}</td>
                </tr>`)}</tbody>
              </table>
            </aro-data-table>`
          : html`<aro-empty-state heading="No executable batch selected" state="unavailable">
              Prepare the development host, then select or start a regression batch to populate runner status.
            </aro-empty-state>`}
      </aro-card>
      <aro-card>
        <h2>Regression catalog</h2>
        ${catalog
          ? html`<aro-data-table>
              <table aria-label="Regression catalog">
                <thead><tr><th scope="col">Catalog field</th><th scope="col">Value</th></tr></thead>
                <tbody>${Object.entries(catalog).map(([key, value]) => html`<tr>
                  <td><strong>${key}</strong></td>
                  <td>${typeof value === "object" ? JSON.stringify(value, null, 2) : String(value)}</td>
                </tr>`)}</tbody>
              </table>
            </aro-data-table>`
          : html`<p>The runner catalog is not loaded until the development host is prepared.</p>`}
      </aro-card>
    `);
  }
}
