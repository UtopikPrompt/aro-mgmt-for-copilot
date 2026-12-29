import { css, html, type PropertyValues, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import { AroLitPage, isRecord, pageStyles } from "./shared";

const DOMAINS = [
  "Product", "Experience", "Architecture", "Code", "Infrastructure",
  "Data", "AI", "Security", "Research", "Content", "Coordination",
] as const;

@customElement("aro-agent-catalog-page")
export class AroAgentCatalogPage extends AroLitPage {
  protected readonly pageId = "agent-catalog" as const;

  static override styles = [pageStyles, css`
    .subtitle { margin: -12px 0 16px; color: var(--vscode-descriptionForeground); }
    details {
      margin-top: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 6px;
    }
    summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      min-height: 38px;
      padding: 8px 10px;
      cursor: pointer;
      font-weight: 600;
    }
    .table-wrap {
      max-width: 100%;
      overflow-x: auto;
      border-top: 1px solid var(--vscode-widget-border);
    }
    table {
      width: 100%;
      table-layout: fixed;
      border-collapse: collapse;
    }
    th, td {
      padding: 9px;
      border-bottom: 1px solid var(--vscode-widget-border);
      text-align: left;
      vertical-align: top;
      overflow-wrap: anywhere;
    }
    th { color: var(--vscode-descriptionForeground); }
    th:first-child { width: 55%; }
    th:nth-child(2) { width: 33%; }
    th:nth-child(3), th:nth-child(4) {
      width: 6%;
      text-align: center;
    }
    td:nth-child(3), td:nth-child(4) {
      padding-inline: 2px;
      text-align: center;
    }
    .domain-control { display: flex; align-items: center; gap: 6px; }
    .domain-provenance-slot {
      display: inline-flex;
      flex: 0 0 calc(1.25em + 4px);
      width: calc(1.25em + 4px);
      height: 1.25em;
      align-items: center;
      justify-content: flex-start;
    }
    .provenance-icon { font-size: 1.1em; }
    select { min-width: 180px; max-width: 100%; }
    .agent-name {
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--vscode-textLink-foreground);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
    }
    .agent-name:hover { text-decoration: underline; }
    .muted { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .icon-action {
      display: inline-grid;
      place-items: center;
      width: 30px;
      min-height: 30px;
      padding: 0;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      background: var(--vscode-button-secondaryBackground);
      color: var(--vscode-button-secondaryForeground);
      cursor: pointer;
    }
    .icon-action:disabled { opacity: .55; cursor: default; }
    .icon-action svg { width: 14px; height: 14px; }
    @media (max-width: 760px) {
      table, tbody, tr, td { display: block; width: 100%; }
      thead { display: none; }
      tr {
        box-sizing: border-box;
        padding: 10px 0;
        border-bottom: 1px solid var(--vscode-widget-border);
      }
      td { padding: 4px 9px; border: 0; }
      td:nth-child(3), td:nth-child(4) {
        display: inline-block;
        width: auto;
        padding: 4px 9px;
      }
      select { width: 100%; }
    }
  `];

  protected override updated(changedProperties: PropertyValues<this>): void {
    if (!changedProperties.has("state")) return;
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const focusAgentId = typeof payload.focusAgentId === "string"
      ? payload.focusAgentId
      : "";
    if (!focusAgentId) return;
    const row = [...this.shadowRoot?.querySelectorAll<HTMLElement>("[data-agent]") ?? []]
      .find((candidate) => candidate.dataset.agent === focusAgentId);
    row?.querySelector<HTMLSelectElement>("select")?.focus();
  }

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const groups = Array.isArray(payload.groups)
      ? payload.groups.filter(isRecord)
      : [];
    const fallbackAgents = Array.isArray(payload.agents)
      ? payload.agents.filter(isRecord)
      : [];
    const renderedGroups = groups.length
      ? groups
      : fallbackAgents.length
        ? [{ name: "Aro Management", sourceType: "Extension", agents: fallbackAgents }]
        : [];

    return this.renderPage("Agents", html`
      ${renderedGroups.length
        ? renderedGroups.map((group, index) => this.renderGroup(group, index === 0))
        : html`<p class="muted" role="status">No matching agents.</p>`}
    `);
  }

  private renderGroup(group: Record<string, unknown>, open = false): TemplateResult {
    const name = typeof group.name === "string" ? group.name : "Other";
    const sourceType = typeof group.sourceType === "string" ? group.sourceType : "Extension";
    const agents = Array.isArray(group.agents) ? group.agents.filter(isRecord) : [];
    return html`
      <details ?open=${open}>
        <summary>
          <span>${sourceType}: ${name}</span>
          <span class="muted">(${agents.length})</span>
        </summary>
        <div class="table-wrap">
          <table aria-label=${`${sourceType}: ${name}`}>
            <thead>
              <tr><th scope="col">Agent</th><th scope="col">Domain</th><th scope="col">Save</th><th scope="col">Clear</th></tr>
            </thead>
            <tbody>${agents.map((agent) => this.renderAgent(agent))}</tbody>
          </table>
        </div>
      </details>
    `;
  }

  private renderAgent(agent: Record<string, unknown>): TemplateResult {
    const classification = isRecord(agent.classification) ? agent.classification : {};
    const name = typeof agent.name === "string" ? agent.name : "Unknown agent";
    const id = typeof agent.id === "string" ? agent.id : "";
    const domain = typeof classification.domain === "string"
      ? classification.domain
      : typeof agent.modelPolicyDomain === "string"
        ? agent.modelPolicyDomain
        : "";
    const readOnly = agent.readOnly === true;
    const provenanceKind = typeof agent.provenanceKind === "string"
      ? agent.provenanceKind
      : "";
    const provenance = provenanceKind === "user-set-last"
      ? { icon: "✎", label: "Set or confirmed by the user" }
      : provenanceKind === "aro-set-last"
        ? { icon: "✦", label: "Set automatically by Aro" }
        : null;
    return html`
      <tr data-agent=${id}>
        <td>
          <button
            class="agent-name"
            type="button"
            title="Open definition"
            aria-label=${`Open definition for ${name}`}
            @click=${() => this.post({ type: "openAgentDefinition", id })}>${name}</button>
          <br><span class="muted">${id}</span>
        </td>
        <td>
          <div class="domain-control">
            <select aria-label=${`Domain for ${name}`} ?disabled=${readOnly}>
              <option value="" ?selected=${domain === ""}>No domain assigned</option>
              ${DOMAINS.map((candidate) =>
                html`<option value=${candidate} ?selected=${domain === candidate}>${candidate}</option>`)}
            </select>
            <span class="domain-provenance-slot" aria-hidden=${provenance ? "false" : "true"}>
              ${provenance
                ? html`<span
                    class="provenance-icon"
                    role="img"
                    data-provenance=${provenanceKind}
                    aria-label=${provenance.label}
                    title=${provenance.label}>${provenance.icon}</span>`
                : html``}
            </span>
          </div>
        </td>
        <td>
          <button
            class="icon-action"
            type="button"
            title="Save"
            aria-label=${`Save domain assignment for ${name}`}
            ?disabled=${readOnly}
            @click=${(event: Event) => this.saveDomain(event, id)}>
            ${this.saveIcon()}
          </button>
        </td>
        <td>
          <button
            class="icon-action"
            type="button"
            title="Clear"
            aria-label=${`Clear domain assignment for ${name}`}
            ?disabled=${readOnly || !domain}
            @click=${() => this.post({ type: "changeClassification", id, domain: null })}>
            ${this.clearIcon()}
          </button>
        </td>
      </tr>
    `;
  }

  private saveDomain(event: Event, id: string): void {
    const button = event.currentTarget as HTMLButtonElement;
    const select = button.closest("tr")?.querySelector("select");
    this.post({
      type: "changeClassification",
      id,
      domain: select?.value || null,
    });
  }

  private saveIcon(): TemplateResult {
    return html`<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5">
      <path d="M2.5 2.5h9l2 2v9h-11z"/><path d="M5 2.5v4h6v-4M5 13.5v-5h6v5"/>
    </svg>`;
  }

  private clearIcon(): TemplateResult {
    return html`<svg aria-hidden="true" viewBox="0 0 16 16" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linecap="round">
      <path d="m14 2-7 7"/><path d="m9 7 3 3-5 5-4-4z"/><path d="m4 12 4 4M2.5 14.5h5"/>
    </svg>`;
  }
}
