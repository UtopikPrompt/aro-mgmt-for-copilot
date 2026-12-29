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
    const domains = [
      "Product", "Experience", "Architecture", "Code", "Infrastructure",
      "Data", "AI", "Security", "Research", "Content", "Coordination",
    ];
    return this.renderPage("Agents", html`
      <aro-card>
        <p>Browse discovered agents and assign the task domain they are best suited to serve.</p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh catalog</aro-action-button>
        </div>
        ${agents.length
          ? html`<aro-data-table>
              <table aria-label="Discovered agents">
                <thead><tr><th scope="col">Agent</th><th scope="col">Domain</th><th scope="col">Classification</th><th scope="col">Action</th></tr></thead>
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
                    : "unknown";
                  const statusLabel = state.replaceAll("-", " ");
                  const domainValue = domain === "No domain" ? "" : domain;
                  return html`<tr>
                    <td><strong>${name}</strong><br><small>${id}</small></td>
                    <td>
                      <select
                        aria-label=${`Domain for ${name}`}
                        @change=${(event: Event) => {
                          const value = (event.target as HTMLSelectElement).value;
                          if (id) this.post({
                            type: "changeClassification",
                            id,
                            domain: value || null,
                          });
                        }}>
                        <option value="" ?selected=${domainValue === ""}>No domain assigned</option>
                        ${domains.map((candidate) =>
                          html`<option value=${candidate} ?selected=${domainValue === candidate}>${candidate}</option>`)}
                      </select>
                    </td>
                    <td><aro-badge>${statusLabel}</aro-badge></td>
                    <td>
                      ${id
                        ? html`<aro-action-button variant="secondary" @click=${() =>
                            this.post({ type: "openAgentDefinition", id })}>Open definition</aro-action-button>`
                        : html`<span>Unavailable</span>`}
                    </td>
                  </tr>`;
                })}</tbody>
              </table>
            </aro-data-table>`
          : html`
              <aro-empty-state heading="No agents discovered" state="empty">
                Refresh catalog discovery after installing or enabling an Aro agent plugin.
              </aro-empty-state>`}
      </aro-card>
    `);
  }
}
