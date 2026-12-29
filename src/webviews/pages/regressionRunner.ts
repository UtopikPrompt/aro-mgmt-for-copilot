import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage } from "./shared";

@customElement("aro-regression-runner-page")
export class AroRegressionRunnerPage extends AroLitPage {
  protected readonly pageId = "regression-runner" as const;
  override render(): TemplateResult {
    return this.renderPage("Development Regression Runner", html`
      <aro-status-notice tone="attention" detail="Development-only surface">
        Live runner callbacks are available only in a prepared development host.
      </aro-status-notice>
      <aro-card>
        <aro-action-button variant="secondary" @click=${this.refresh}>Refresh</aro-action-button>
        <aro-empty-state heading="No executable runner state" state="unavailable"></aro-empty-state>
      </aro-card>
    `);
  }
}
