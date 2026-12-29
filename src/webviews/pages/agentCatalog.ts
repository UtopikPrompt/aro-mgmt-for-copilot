import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-agent-catalog-page")
export class AroAgentCatalogPage extends AroLitPage {
  protected readonly pageId = "agent-catalog" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const agents = Array.isArray(payload.agents)
      ? payload.agents.filter(isRecord)
      : [];
    return this.renderPage("Agents", html`
      <aro-card>
        <aro-action-button @click=${this.refresh}>Refresh catalog</aro-action-button>
        ${agents.length
          ? html`<aro-data-table>
              <table>
                <thead><tr><th scope="col">Agent</th><th scope="col">Domain</th><th scope="col">State</th></tr></thead>
                <tbody>${agents.map((agent) => {
                  const classification = isRecord(agent.classification)
                    ? agent.classification
                    : null;
                  const name = typeof agent.name === "string" ? agent.name : "Unknown agent";
                  const id = typeof agent.id === "string" ? agent.id : "";
                  const domain = classification && typeof classification.domain === "string"
                    ? classification.domain
                    : typeof agent.modelPolicyDomain === "string"
                      ? agent.modelPolicyDomain
                      : "No domain";
                  const state = classification && typeof classification.status === "string"
                    ? classification.status
                    : "Unknown";
                  return html`<tr>
                    <td><strong>${name}</strong><br><small>${id}</small></td>
                    <td>${domain}</td>
                    <td>${state}</td>
                  </tr>`;
                })}</tbody>
              </table>
            </aro-data-table>`
          : html`<aro-empty-state heading="No agents discovered" state="empty"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
