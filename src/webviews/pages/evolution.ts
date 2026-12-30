import { css, html, type PropertyValues, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import {
  filterEvolutionProposals,
  type EvolutionKind,
  type EvolutionStatus,
  type EvolutionTab,
} from "../../evolution-filtering";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-evolution-page")
export class AroEvolutionPage extends AroLitPage {
  protected readonly pageId = "evolution" as const;
  @state() private activeTab: EvolutionTab = "Agents";
  @state() private search = "";
  @state() private status: EvolutionStatus = "all";
  @state() private kind: EvolutionKind = "all";

  static override styles = [pageStyles, css`
    .evolution-overview,
    .evolution-workspace {
      width: 100%;
      max-width: 100%;
      min-width: 0;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--aro-raised, var(--vscode-editorWidget-background));
    }
    .evolution-overview {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 18px;
      align-items: center;
      margin-bottom: 14px;
      padding: 16px 18px;
    }
    .evolution-overview h2 { margin: 0 0 3px; }
    .evolution-overview p { max-width: 720px; margin: 0; color: var(--vscode-descriptionForeground); }
    .evolution-stats {
      display: grid;
      grid-template-columns: repeat(4, minmax(82px, 1fr));
      min-width: 0;
      gap: 8px;
    }
    .evolution-stat {
      min-width: 0;
      padding: 8px 10px;
      border-left: 2px solid var(--aro-info, var(--vscode-focusBorder));
      background: var(--vscode-editor-background);
    }
    .evolution-stat strong { display: block; font-size: 19px; line-height: 1.1; }
    .evolution-stat span { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .evolution-workspace { overflow: visible; }
    .content-nav {
      display: flex;
      gap: 12px;
      align-items: center;
      justify-content: space-between;
      padding: 10px 14px 0;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .content-nav .aro-tabs { margin-bottom: 0; min-width: 0; }
    .queue-note { margin: 0 0 10px; color: var(--vscode-descriptionForeground); font-size: 11px; }
    .queue-tools {
      display: grid;
      grid-template-columns: minmax(180px, 1fr) minmax(135px, auto) minmax(135px, auto);
      gap: 8px;
      padding: 14px 16px 0;
    }
    .queue-tools label { margin: 0; }
    .queue-tools input,
    .queue-tools select { min-width: 0; }
    .proposal-list {
      display: grid;
      grid-template-columns: minmax(0, 1fr);
      width: 100%;
      gap: 12px;
      padding: 14px 16px 16px;
      box-sizing: border-box;
    }
    .proposal-card {
      width: 100%;
      min-width: 0;
      max-width: 100%;
      display: flex;
      flex-direction: column;
      padding: 14px;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
      box-sizing: border-box;
    }
    .proposal-card.selected { border-color: var(--vscode-focusBorder); }
    .proposal-card.development-sample {
      border-style: dashed;
      border-color: var(--vscode-charts-purple);
    }
    .sample-heading { margin-bottom: 14px; }
    .card-heading,
    .card-footer {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 10px;
    }
    .card-heading { min-width: 0; }
    .card-heading h3 {
      flex: 1 1 180px;
      min-width: 0;
      margin: 0;
      font-size: 15px;
      overflow-wrap: anywhere;
    }
    .badges {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      min-width: 0;
      max-width: 100%;
      gap: 4px;
    }
    .proposal-type-publication { border-left: 3px solid var(--vscode-charts-blue); padding-left: 11px; }
    .proposal-type-update { border-left: 3px solid var(--vscode-charts-orange); padding-left: 11px; }
    .proposal-purpose {
      margin: 10px 0;
      color: var(--vscode-foreground);
      font-size: 13px;
      font-weight: 600;
      line-height: 1.45;
      overflow-wrap: anywhere;
    }
    .proposal-facts {
      display: grid;
      gap: 7px;
      margin: 0;
    }
    .proposal-facts > div {
      display: grid;
      grid-template-columns: 92px minmax(0, 1fr);
      gap: 10px;
      min-width: 0;
    }
    .proposal-facts dt {
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      font-weight: 600;
    }
    .proposal-facts dd {
      min-width: 0;
      margin: 0;
      line-height: 1.4;
      overflow-wrap: anywhere;
    }
    .source-line { margin: 0; color: var(--vscode-descriptionForeground); }
    .unavailable { color: var(--vscode-descriptionForeground); font-style: italic; }
    .card-footer {
      align-items: center;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .card-actions {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      min-width: 0;
      max-width: 100%;
      gap: 6px;
    }
    .card-actions > aro-action-button { max-width: 100%; }
    .detail-dialog { --aro-dialog-width: min(720px, calc(100vw - 40px)); max-width: 100vw; }
    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .dialog-header > div { min-width: 0; }
    .dialog-header h2 { margin: 5px 0 0; overflow-wrap: anywhere; }
    .dialog-purpose {
      margin: 7px 0 0;
      color: var(--vscode-foreground);
      line-height: 1.45;
    }
    .dialog-body {
      display: grid;
      max-height: calc(100vh - 190px);
      max-height: calc(100dvh - 190px);
      overflow-y: auto;
      padding: 4px 18px 12px;
    }
    .review-summary {
      display: grid;
      gap: 0;
      padding: 6px 0;
    }
    .review-summary-item { padding: 11px 0; border-bottom: 1px solid var(--vscode-widget-border); }
    .review-summary-item h3 { margin: 0 0 4px; font-size: 12px; color: var(--vscode-descriptionForeground); }
    .review-summary-item p { margin: 0; line-height: 1.45; overflow-wrap: anywhere; }
    .safety-note {
      margin: 10px 0 2px;
      color: var(--vscode-descriptionForeground);
      font-size: 12px;
      line-height: 1.45;
    }
    .advanced-details,
    .raw-definition {
      margin-top: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      background: var(--vscode-editorWidget-background);
    }
    .advanced-details > summary,
    .raw-definition > summary { padding: 9px 11px; font-weight: 600; }
    .advanced-content { display: grid; padding: 2px 11px 10px; }
    .advanced-content section {
      padding: 9px 0;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .advanced-content section:last-child { border-bottom: 0; }
    .advanced-content h3 { margin: 0 0 4px; font-size: 12px; }
    .advanced-content p { margin: 0; overflow-wrap: anywhere; }
    .definition-grid {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 10px;
      padding: 0 11px 11px;
    }
    .definition-pane {
      min-width: 0;
      padding: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .definition-pane h3 { margin: 0 0 7px; font-size: 12px; }
    .definition-pane pre {
      max-height: 280px;
      margin: 0;
      overflow: auto;
      white-space: pre-wrap;
      overflow-wrap: anywhere;
      font: 11px/1.45 var(--vscode-editor-font-family);
    }
    .dialog-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 18px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    @media (max-width: 900px) {
      .evolution-overview { grid-template-columns: 1fr; }
    }
    @media (max-width: 700px) {
      .evolution-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .content-nav { align-items: flex-start; flex-direction: column; }
      .queue-note { margin-top: -5px; }
      .queue-tools { grid-template-columns: 1fr; }
      .card-footer { align-items: stretch; flex-direction: column; }
      .card-actions { justify-content: flex-start; }
      .definition-grid { grid-template-columns: 1fr; }
    }
    @media (max-width: 440px) {
      .evolution-overview, .proposal-list, .queue-tools { padding-left: 12px; padding-right: 12px; }
      .card-heading { flex-direction: column; }
      .badges { justify-content: flex-start; }
      .card-actions { justify-content: stretch; width: 100%; }
      .card-actions > aro-action-button { flex: 1 1 100px; }
      .detail-dialog { --aro-dialog-width: 100vw; max-width: 100%; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 14px; }
      .dialog-header { flex-direction: column; }
      .dialog-header > aro-action-button,
      .dialog-footer > * { width: 100%; }
      .proposal-facts > div { grid-template-columns: 1fr; gap: 2px; }
    }
    @media (max-width: 300px) {
      .evolution-overview { padding: 10px; }
      .evolution-stats { grid-template-columns: 1fr; }
      .evolution-stat { padding: 7px 8px; }
      .queue-tools, .proposal-list { padding-inline: 8px; }
      .proposal-card { padding: 10px; }
      .card-actions { display: grid; grid-template-columns: 1fr; }
      .card-actions > aro-action-button { width: 100%; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 10px; }
    }
  `];

  protected override updated(changed: PropertyValues<this>): void {
    if (!changed.has("state")) return;
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const hostTab = isRecord(payload.uiState) ? payload.uiState.activeTab : null;
    if (hostTab === "Agents" || hostTab === "Skills" || hostTab === "Publishing") {
      this.activeTab = hostTab;
    }
  }

  private setTab(tab: EvolutionTab): void {
    this.activeTab = tab;
    this.post({ type: "setTab", tab });
  }

  private keyboardTabs(event: KeyboardEvent, index: number): void {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs: EvolutionTab[] = ["Agents", "Skills", "Publishing"];
    const next = event.key === "Home" ? 0
      : event.key === "End" ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    this.setTab(tabs[next] ?? "Agents");
    void this.updateComplete.then(() =>
      this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".aro-tab")[next]?.focus());
  }

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const proposals = Array.isArray(payload.proposals)
      ? payload.proposals.filter(isRecord)
      : [];
    const uiState = isRecord(payload.uiState) ? payload.uiState : {};
    const selectedId = typeof uiState.selectedId === "string" ? uiState.selectedId : "";
    const selected = uiState.detailOpen === true
      ? proposals.find((proposal) => proposal.id === selectedId)
      : undefined;
    const review = proposals.filter((proposal) => proposal.status === "review").length;
    const updates = proposals.filter((proposal) => proposal.type === "Update").length;
    const publication = proposals.filter((proposal) => proposal.type === "Publication").length;
    const visible = filterEvolutionProposals(proposals, {
      tab: this.activeTab,
      status: this.status,
      kind: this.kind,
      search: this.search,
    });

    return this.renderPage("Aro Evolution", html`
      <section class="evolution-overview" aria-labelledby="evolution-summary-title">
        <div>
          <h2 id="evolution-summary-title">Aro proposal review queue</h2>
          <p>Review capabilities Aro proposes from workspace requests and recorded usage. Approving a real agent or skill proposal asks where to install its proposed definition.</p>
        </div>
        <div class="evolution-stats" aria-label="Evolution dashboard summary">
          <div class="evolution-stat"><strong>${review}</strong><span>Needs review</span></div>
          <div class="evolution-stat"><strong>${proposals.length}</strong><span>Total proposals</span></div>
          <div class="evolution-stat"><strong>${updates}</strong><span>Updates</span></div>
          <div class="evolution-stat"><strong>${publication}</strong><span>Marketplace</span></div>
        </div>
      </section>
      ${isRecord(payload.developmentSamples)
        && payload.developmentSamples.enabled === true
        ? html`<aro-status-notice class="sample-heading" tone="attention"
            detail="Development-only sample fixture">
            ${Number(payload.developmentSamples.count ?? 0) > 0
              ? `${String(payload.developmentSamples.count)} explicit Evolution samples are in view. Approving an Agent or Skill sample asks for a scope and writes its real proposed definition; its review status is ephemeral and not persisted. Publication samples are review-only, and samples cannot create GitHub drafts. Disable aro-mgmt.evolution.developmentSamples or remove them with npm run dev:clean.`
              : String(payload.developmentSamples.reason
                ?? "Development Evolution samples are unavailable.")}
          </aro-status-notice>`
        : null}
      ${isRecord(payload.proposalStore) && payload.proposalStore.readOnly === true
        ? html`<aro-status-notice tone="attention">
            ${String(payload.proposalStore.reason ?? "Persisted proposals are unavailable.")}
            ${String(payload.proposalStore.action ?? "")}
          </aro-status-notice>`
        : null}
      <section class="evolution-workspace" aria-label="Proposal review dashboard">
        <div class="content-nav">
          <div class="aro-tabs" role="tablist" aria-label="Proposal categories">
            ${(["Agents", "Skills", "Publishing"] as const).map((tab, index) => html`
              <button class="aro-tab" type="button" role="tab"
                aria-selected=${this.activeTab === tab}
                tabindex=${this.activeTab === tab ? 0 : -1}
                @click=${() => this.setTab(tab)}
                @keydown=${(event: KeyboardEvent) => this.keyboardTabs(event, index)}>
                ${tab} (${tab === "Agents"
                  ? proposals.filter((proposal) => proposal.category === "Agent" && proposal.type !== "Publication").length
                  : tab === "Skills"
                    ? proposals.filter((proposal) => proposal.category === "Skill" && proposal.type !== "Publication").length
                    : publication})
              </button>`)}
          </div>
          <p class="queue-note">Review only · nothing is published automatically</p>
        </div>
        <div class="queue-tools" aria-label="Proposal filters">
          <label>Search proposals
            <input type="search" .value=${this.search}
              @input=${(event: Event) => { this.search = (event.target as HTMLInputElement).value; }}>
          </label>
          <label>Type
            <select @change=${(event: Event) => { this.kind = (event.target as HTMLSelectElement).value as EvolutionKind; }}>
              ${(["all", "New", "Update", "Publication"] as const).map((kind) =>
                html`<option value=${kind} ?selected=${this.kind === kind}>${kind === "all" ? "All types" : kind}</option>`)}
            </select>
          </label>
          <label>Status
            <select @change=${(event: Event) => { this.status = (event.target as HTMLSelectElement).value as EvolutionStatus; }}>
              ${(["review", "approved", "dismissed", "all"] as const).map((status) =>
                html`<option value=${status} ?selected=${this.status === status}>${status === "all" ? "All statuses" : status[0]?.toUpperCase() + status.slice(1)}</option>`)}
            </select>
          </label>
        </div>
        ${visible.length
          ? html`<div class="proposal-list">${visible.map((proposal) => this.renderProposal(proposal, selectedId))}</div>`
          : html`<div class="proposal-list">
              <aro-empty-state heading="No proposals match" state="empty">
                ${proposals.length
                  ? "Change the search or filters to review a different set."
                  : "Aro has not recorded enough real request or usage evidence to propose a capability change."}
              </aro-empty-state>
            </div>`}
      </section>
      ${selected ? this.renderDetail(selected) : null}
    `);
  }

  private renderProposal(proposal: Record<string, unknown>, selectedId: string): TemplateResult {
    const id = String(proposal.id ?? "");
    const status = String(proposal.status ?? "review");
    const type = String(proposal.type ?? "New");
    const developmentSample = proposal.developmentSample === true;
    const purpose = this.proposalText(
      proposal,
      "purpose",
      "Purpose unavailable. Review the details before deciding.",
    );
    return html`<article class="proposal-card proposal-type-${type.toLowerCase()} ${developmentSample ? "development-sample" : ""} ${id === selectedId ? "selected" : ""}">
      <div class="card-heading">
        <h3>${String(proposal.name ?? "Untitled proposal")}</h3>
        <div class="badges">
          ${developmentSample ? html`<aro-badge>Sample · Dev only</aro-badge>` : null}
          <aro-badge>${type}</aro-badge>
          <aro-badge>${String(proposal.category ?? "Proposal")}</aro-badge>
          <aro-badge>${status}</aro-badge>
        </div>
      </div>
      <p class="proposal-purpose">${purpose}</p>
      <dl class="proposal-facts">
        ${this.renderFact("Capability / workflow", proposal.capabilitySummary, "Capability summary unavailable.")}
        ${this.renderFact("Use it when", proposal.intendedUse, "Trigger or intended use unavailable.")}
        ${this.renderFact("Expected outcome", proposal.expectedOutcome, "Expected outcome unavailable.")}
        ${type === "Update"
          ? this.renderFact("What changes", proposal.changeSummary, "Change summary unavailable.")
          : null}
      </dl>
      <div class="card-footer">
        <small class="source-line">${developmentSample
          ? type === "Publication"
            ? "Development sample: review is ephemeral and publication remains review-only."
            : "Development sample: approval installs the proposed definition; review status is ephemeral."
          : type === "Publication"
            ? "Reviewing records a publication decision only; nothing is published automatically."
            : "Approve installs the proposed definition after choosing Workspace or User scope."}</small>
        <div class="card-actions">
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "selectItem", id })}>Review</aro-action-button>
          ${status === "review"
            ? html`<aro-action-button @click=${() => this.post({ type: "approveProposal", id })}>Approve</aro-action-button>`
            : status === "dismissed"
              ? html`<aro-action-button @click=${() => this.post({ type: "restoreProposal", id })}>Restore</aro-action-button>`
              : null}
          ${status !== "dismissed"
            ? html`<aro-action-button variant="secondary" @click=${() => this.post({ type: "dismissProposal", id })}>Dismiss</aro-action-button>`
            : null}
        </div>
      </div>
    </article>`;
  }

  private renderDetail(proposal: Record<string, unknown>): TemplateResult {
    const id = String(proposal.id ?? "");
    const type = String(proposal.type ?? "New");
    const status = String(proposal.status ?? "review");
    const developmentSample = proposal.developmentSample === true;
    const detailEntries: Array<[string, unknown]> = [
      ["Sample status", developmentSample ? "Development-only fixture; never persisted as a proposal." : null],
      ["Reason", proposal.reason],
      ["Source", proposal.source],
      ["Evidence", proposal.evidence],
      ["Capability fingerprint", proposal.capabilityFingerprint],
      ["Evidence privacy", proposal.evidencePrivacy],
      ["Purpose", proposal.purpose],
      ["Current behavior", proposal.currentBehavior],
      ["Proposed behavior", proposal.proposedBehavior],
      ["Scope", proposal.scope],
      ["Impact", proposal.impact],
      ["Usage", proposal.usage],
      ["Success rate", typeof proposal.successRate === "number"
        ? `${Math.round(proposal.successRate * 100)}%`
        : null],
      ["Positive feedback", proposal.positiveFeedback],
      ["Destination", proposal.destination],
      ["Updated", this.displayDate(proposal.updatedAt)],
    ];
    return html`<aro-dialog class="detail-dialog" label=${`${String(proposal.name)} proposal details`}>
      <header class="dialog-header">
        <div>
          <div class="badges">
            ${developmentSample ? html`<aro-badge>Sample · Dev only</aro-badge>` : null}
            <aro-badge>${type}</aro-badge>
            <aro-badge>${String(proposal.category)}</aro-badge>
            <aro-badge>${status}</aro-badge>
          </div>
          <h2>${String(proposal.name)}</h2>
          <p class="dialog-purpose">${this.proposalText(
            proposal,
            "purpose",
            "Purpose unavailable. No additional purpose was supplied.",
          )}</p>
        </div>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
      </header>
      <div class="dialog-body">
        <section class="review-summary" aria-label="Proposal summary">
          ${this.renderSummaryItem("Capability / workflow", proposal.capabilitySummary, "Capability summary unavailable.")}
          ${this.renderSummaryItem("Intended trigger or use", proposal.intendedUse, "Trigger or intended use unavailable.")}
          ${this.renderSummaryItem("Expected outcome", proposal.expectedOutcome, "Expected outcome unavailable.")}
          ${type === "Update"
            ? this.renderSummaryItem("Change summary", proposal.changeSummary, "Change summary unavailable.")
            : null}
        </section>
        <p class="safety-note">${developmentSample
          ? type === "Publication"
            ? "Approve or dismiss records an ephemeral publication review decision. No definition is installed, and nothing is published."
            : "Approve asks for Workspace or User scope, then writes the proposed definition. The sample review status is ephemeral; nothing is published automatically."
          : type === "Publication"
            ? "Approve or dismiss records a publication review decision only. Nothing is installed or published automatically."
            : "Approve asks for Workspace or User scope, then creates or updates the proposed definition and records the review. Nothing is published automatically."}</p>
        <details class="advanced-details">
          <summary>Details</summary>
          <div class="advanced-content">
            ${detailEntries.filter(([, value]) => value != null).map(([label, value]) =>
              html`<section><h3>${label}</h3><p>${value === "" ? "Not provided." : String(value)}</p></section>`)}
          </div>
        </details>
        <details class="raw-definition">
          <summary>Raw definition</summary>
          <div class="definition-grid">
            ${this.renderDefinition(
              "Current",
              proposal.currentDefinition,
              type === "New"
                ? `Unavailable: this is a New ${String(proposal.category ?? "capability")} proposal, so no current definition is expected.`
                : "Current definition unavailable.",
            )}
            ${this.renderDefinition(
              "Proposed",
              proposal.proposedDefinition,
              "Proposed definition unavailable; no definition was included with this proposal.",
            )}
          </div>
        </details>
      </div>
      <footer class="dialog-footer">
        ${status === "review"
          ? html`<aro-action-button @click=${() => this.post({ type: "approveProposal", id })}>Approve</aro-action-button>`
          : status === "dismissed"
            ? html`<aro-action-button @click=${() => this.post({ type: "restoreProposal", id })}>Restore</aro-action-button>`
            : null}
        ${status !== "dismissed"
          ? html`<aro-action-button variant="secondary" @click=${() => this.post({ type: "dismissProposal", id })}>Dismiss</aro-action-button>`
          : null}
      </footer>
    </aro-dialog>`;
  }

  private renderFact(label: string, value: unknown, unavailable: string): TemplateResult {
    return html`<div><dt>${label}</dt><dd class=${typeof value === "string" && value.trim() ? "" : "unavailable"}>
      ${typeof value === "string" && value.trim() ? value : unavailable}
    </dd></div>`;
  }

  private renderSummaryItem(label: string, value: unknown, unavailable: string): TemplateResult {
    return html`<section class="review-summary-item">
      <h3>${label}</h3>
      <p class=${typeof value === "string" && value.trim() ? "" : "unavailable"}>
        ${typeof value === "string" && value.trim() ? value : unavailable}
      </p>
    </section>`;
  }

  private renderDefinition(label: string, value: unknown, unavailable: string): TemplateResult {
    return html`<section class="definition-pane">
      <h3>${label} definition</h3>
      ${typeof value === "string" && value.trim()
        ? html`<pre>${value}</pre>`
        : html`<p class="unavailable">${unavailable}</p>`}
    </section>`;
  }

  private proposalText(
    proposal: Record<string, unknown>,
    key: string,
    unavailable: string,
  ): string {
    const value = proposal[key];
    return typeof value === "string" && value.trim() ? value : unavailable;
  }

  private displayDate(value: unknown): string {
    return typeof value === "string" && value ? value.slice(0, 10) : "No date";
  }
}
