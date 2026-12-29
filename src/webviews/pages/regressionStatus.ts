import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage } from "./shared";

@customElement("aro-regression-status-page")
export class AroRegressionStatusPage extends AroLitPage {
  protected readonly pageId = "regression-status" as const;

  override render(): TemplateResult {
    return this.renderPage("Regression", html`
      <aro-status-notice tone="attention" detail="The executable development runner is not packaged or activated.">
        Production installations provide setup guidance; live regression execution is available only in the prepared development host.
      </aro-status-notice>
      <aro-card>
        <h2>Setup steps</h2>
        <ol>
          <li>Clone the repository and preserve unrelated work.</li>
          <li>Run <code>npm run dev:prepare</code>.</li>
          <li>Launch the Development Extension Host.</li>
          <li>Follow the regression runner approval and evidence workflow.</li>
          <li>Run <code>npm run dev:clean</code> after validation.</li>
        </ol>
      </aro-card>
      <div class="aro-actions">
        <aro-action-button @click=${() => this.post({ type: "openDocumentation" })}>Open documentation</aro-action-button>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "copySetupSteps" })}>Copy setup steps</aro-action-button>
      </div>
    `);
  }
}
