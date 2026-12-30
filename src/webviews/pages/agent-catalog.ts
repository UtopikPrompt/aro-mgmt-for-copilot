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
    .catalog-overview {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: var(--aro-space-3, 18px);
      margin-bottom: var(--aro-space-3, 18px);
      padding: 16px 18px;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--aro-raised, var(--vscode-editorWidget-background));
    }
    .catalog-overview h2 { margin-bottom: 3px; font-size: 15px; }
    .catalog-overview p { max-width: 700px; margin: 0; }
    .catalog-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(78px, 1fr));
      gap: 8px;
    }
    .catalog-stat {
      min-width: 88px;
      padding: 8px 10px;
      border-left: 2px solid var(--aro-info, var(--vscode-focusBorder));
      background: var(--vscode-editor-background);
    }
    .catalog-stat strong { display: block; font-size: 19px; line-height: 1.1; }
    .catalog-stat span { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .provider-group {
      margin-top: var(--aro-space-2, 12px);
      overflow: hidden;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
    }
    .provider-group > summary {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 12px;
      min-height: 48px;
      padding: 10px 14px;
      cursor: pointer;
      font-weight: 600;
      list-style-position: inside;
      background: var(--aro-raised, var(--vscode-editorWidget-background));
    }
    .provider-heading {
      display: flex;
      min-width: 0;
      align-items: center;
      gap: 9px;
    }
    .provider-copy { display: grid; min-width: 0; }
    .provider-copy small { margin-top: 1px; }
    .source-badge,
    .group-count,
    .provenance {
      display: inline-flex;
      align-items: center;
      width: fit-content;
      border-radius: 999px;
      font-size: 10px;
      font-weight: 600;
      line-height: 1.3;
    }
    .source-badge {
      flex: 0 0 auto;
      padding: 3px 7px;
      color: var(--vscode-badge-foreground);
      background: var(--vscode-badge-background);
    }
    .group-count {
      padding: 3px 8px;
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-toolbar-hoverBackground, var(--vscode-editor-background));
    }
    .agent-list {
      max-width: 100%;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .agent-columns,
    .agent-row {
      display: grid;
      grid-template-columns: minmax(220px, 1.1fr) minmax(220px, .9fr) auto;
      gap: 14px;
      align-items: center;
    }
    .agent-columns {
      padding: 7px 14px;
      color: var(--vscode-descriptionForeground);
      background: color-mix(in srgb, var(--vscode-editorWidget-background) 55%, transparent);
      font-size: 11px;
      font-weight: 600;
    }
    .agent-row {
      min-width: 0;
      padding: 13px 14px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .agent-row:hover { background: var(--vscode-list-hoverBackground); }
    .agent-identity,
    .domain-field { min-width: 0; }
    .agent-identity code {
      display: block;
      margin-top: 3px;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      word-break: break-word;
    }
    .domain-label { display: none; }
    .domain-control {
      display: grid;
      grid-template-columns: minmax(150px, 1fr) auto;
      align-items: center;
      gap: 7px;
    }
    .agent-name {
      padding: 0;
      border: 0;
      background: transparent;
      color: var(--vscode-textLink-foreground);
      font: inherit;
      font-weight: 600;
      cursor: pointer;
      text-align: left;
    }
    .agent-name:hover:not(:disabled) { text-decoration: underline; }
    .agent-name:disabled {
      color: var(--vscode-foreground);
      cursor: default;
      opacity: 1;
    }
    .provenance {
      gap: 4px;
      padding: 3px 7px;
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-textCodeBlock-background);
    }
    .provenance[data-provenance="user-set-last"] { color: var(--vscode-textLink-foreground); }
    .provenance[data-provenance="aro-set-last"] { color: var(--vscode-charts-purple); }
    .assignment-actions { display: flex; justify-content: flex-end; gap: 6px; }
    .assignment-actions button { min-height: 30px; white-space: nowrap; }
    .clear-action {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }
    .readonly-note {
      margin: 5px 0 0;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
    }
    @media (max-width: 760px) {
      .catalog-overview { grid-template-columns: 1fr; }
      .catalog-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .agent-columns { display: none; }
      .agent-row { grid-template-columns: 1fr; gap: 11px; }
      .domain-label { display: block; margin-bottom: 5px; font-size: 11px; font-weight: 600; }
      .assignment-actions { justify-content: flex-start; }
    }
    @media (max-width: 440px) {
      .catalog-overview { padding: 14px; }
      .provider-group > summary { align-items: flex-start; padding: 10px 12px; }
      .provider-heading { align-items: flex-start; }
      .domain-control { grid-template-columns: 1fr; }
      .assignment-actions > button { flex: 1; }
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
    const allAgents = renderedGroups.flatMap((group) =>
      Array.isArray(group.agents) ? group.agents.filter(isRecord) : []);
    const assignedCount = allAgents.filter((agent) => {
      const classification = isRecord(agent.classification) ? agent.classification : {};
      return (typeof classification.domain === "string" && classification.domain.length > 0)
        || (typeof agent.modelPolicyDomain === "string" && agent.modelPolicyDomain.length > 0);
    }).length;

    return this.renderPage("Agents", html`
      <section class="catalog-overview" aria-labelledby="catalog-heading">
        <div>
          <h2 id="catalog-heading">Agent inventory and domain assignments</h2>
          <p>Review agents discovered from extensions, local definitions, and host sources. Open a definition to inspect it, then assign the task domain Aro should use.</p>
        </div>
        <div class="catalog-stats" aria-label="Agent catalog summary">
          <div class="catalog-stat"><strong>${allAgents.length}</strong><span>Agents</span></div>
          <div class="catalog-stat"><strong>${assignedCount}/${allAgents.length}</strong><span>Domains assigned</span></div>
        </div>
      </section>
      ${renderedGroups.length
        ? renderedGroups.map((group, index) => this.renderGroup(group, index === 0))
        : html`<aro-empty-state heading="No agents discovered" role="status">
            No matching agents are currently available from this host.
          </aro-empty-state>`}
    `, "Assign task domains to discovered agents and inspect their definitions.");
  }

  private renderGroup(group: Record<string, unknown>, open = false): TemplateResult {
    const name = typeof group.name === "string" ? group.name : "Other";
    const sourceType = typeof group.sourceType === "string" ? group.sourceType : "Extension";
    const agents = Array.isArray(group.agents) ? group.agents.filter(isRecord) : [];
    return html`
      <details class="provider-group" ?open=${open}>
        <summary>
          <span class="provider-heading">
            <span class="source-badge">${sourceType}</span>
            <span class="provider-copy">
              <span>${name}</span>
              <small>Agent provider or source</small>
            </span>
          </span>
          <span class="group-count">${agents.length} agent${agents.length === 1 ? "" : "s"}</span>
        </summary>
        <div class="agent-list" role="group" aria-label=${`${sourceType}: ${name}`}>
          <div class="agent-columns" aria-hidden="true">
            <span>Agent</span><span>Task domain</span><span>Actions</span>
          </div>
          ${agents.map((agent) => this.renderAgent(agent))}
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
    const definitionAvailable = agent.definitionAvailable === true;
    const provenanceKind = typeof agent.provenanceKind === "string"
      ? agent.provenanceKind
      : "";
    const provenance = provenanceKind === "user-set-last"
      ? { icon: "✎", label: "User assigned" }
      : provenanceKind === "aro-set-last"
        ? { icon: "✦", label: "Aro classified" }
        : null;
    return html`
      <article class="agent-row" data-agent=${id}>
        <div class="agent-identity">
          <button
            class="agent-name"
            type="button"
            title=${definitionAvailable ? "Open definition" : "Definition is not available"}
            aria-label=${definitionAvailable ? `Open definition for ${name}` : `${name} definition unavailable`}
            ?disabled=${!definitionAvailable}
            @click=${() => this.post({ type: "openAgentDefinition", id })}>${name}</button>
          <code>${id}</code>
          ${readOnly ? html`<p class="readonly-note">Domain is managed by this agent's source.</p>` : null}
        </div>
        <div class="domain-field">
          <span class="domain-label">Task domain</span>
          <div class="domain-control">
            <select aria-label=${`Domain for ${name}`} ?disabled=${readOnly}>
              <option value="" ?selected=${domain === ""}>No domain assigned</option>
              ${DOMAINS.map((candidate) =>
                html`<option value=${candidate} ?selected=${domain === candidate}>${candidate}</option>`)}
            </select>
            ${provenance
              ? html`<span
                  class="provenance"
                  data-provenance=${provenanceKind}
                  title=${provenance.label}>
                  <span aria-hidden="true">${provenance.icon}</span>${provenance.label}
                </span>`
              : null}
          </div>
        </div>
        <div class="assignment-actions">
          <button
            type="button"
            aria-label=${`Save domain assignment for ${name}`}
            ?disabled=${readOnly}
            @click=${(event: Event) => this.saveDomain(event, id)}>Save</button>
          <button
            class="clear-action"
            type="button"
            aria-label=${`Clear domain assignment for ${name}`}
            ?disabled=${readOnly || !domain}
            @click=${() => this.post({ type: "changeClassification", id, domain: null })}>Clear</button>
        </div>
      </article>
    `;
  }

  private saveDomain(event: Event, id: string): void {
    const button = event.currentTarget as HTMLButtonElement;
    const select = button.closest(".agent-row")?.querySelector("select");
    this.post({
      type: "changeClassification",
      id,
      domain: select?.value || null,
    });
  }
}
