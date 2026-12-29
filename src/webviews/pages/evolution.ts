import { customElement, state } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage } from "./shared";

@customElement("aro-evolution-page")
export class AroEvolutionPage extends AroLitPage {
  protected readonly pageId = "evolution" as const;
  @state() private activeTab = "Proposals";
  @state() private dirty = false;
  override render(): TemplateResult {
    return this.renderPage("Aro Evolution", html`
      ${(["Proposals", "Requests", "History"] as const).map((tab) =>
        html`<aro-action-button variant=${this.activeTab === tab ? "primary" : "secondary"} @click=${() => { this.activeTab = tab; }}>${tab}</aro-action-button>`)}
      <aro-card>
        <h2>${this.activeTab}</h2>
        <label>Proposal details
          <textarea @input=${(event: Event) => { this.dirty = (event.target as HTMLTextAreaElement).value.length > 0; }}></textarea>
        </label>
        ${this.dirty
          ? html`<aro-status-notice tone="attention">Unsaved changes</aro-status-notice>`
          : html`<aro-empty-state heading="No unsaved changes" state="empty"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
