import { css, html, type PropertyValues, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { AroLitPage, isRecord, pageStyles } from "./shared";

type EvolutionTab = "Agents" | "Skills" | "Publishing";
type ProposalStatus = "all" | "review" | "approved" | "dismissed";
type ProposalKind = "all" | "New" | "Update" | "Publication";

@customElement("aro-evolution-page")
export class AroEvolutionPage extends AroLitPage {
  protected readonly pageId = "evolution" as const;
  @state() private activeTab: EvolutionTab = "Agents";
  @state() private search = "";
  @state() private status: ProposalStatus = "review";
  @state() private kind: ProposalKind = "all";

  static override styles = [pageStyles, css`
    .evolution-overview,
    .evolution-workspace {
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
    .evolution-workspace { overflow: hidden; }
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
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 12px;
      padding: 14px 16px 16px;
    }
    .proposal-card {
      min-width: 0;
      display: flex;
      flex-direction: column;
      padding: 14px;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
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
    .card-heading h3 { margin: 0; font-size: 15px; overflow-wrap: anywhere; }
    .badges { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 4px; }
    .proposal-type-publication { border-left: 3px solid var(--vscode-charts-blue); padding-left: 11px; }
    .proposal-type-update { border-left: 3px solid var(--vscode-charts-orange); padding-left: 11px; }
    .card-reason { flex: 1; margin: 9px 0 10px; overflow-wrap: anywhere; }
    .evidence-line,
    .source-line {
      margin: 3px 0;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      overflow-wrap: anywhere;
    }
    .card-footer {
      align-items: center;
      margin-top: 12px;
      padding-top: 10px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .card-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
    .detail-dialog { --aro-dialog-width: min(720px, calc(100vw - 40px)); max-width: 100vw; }
    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .dialog-header h2 { margin: 5px 0 0; }
    .dialog-body {
      display: grid;
      max-height: calc(100vh - 190px);
      overflow-y: auto;
      padding: 4px 18px 12px;
    }
    .detail-section { padding: 11px 0; border-bottom: 1px solid var(--vscode-widget-border); }
    .detail-section:last-child { border-bottom: 0; }
    .detail-section h3 { margin: 0 0 4px; font-size: 13px; }
    .detail-section p { margin: 0; overflow-wrap: anywhere; }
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
      .proposal-list { grid-template-columns: 1fr; }
    }
    @media (max-width: 700px) {
      .evolution-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .content-nav { align-items: flex-start; flex-direction: column; }
      .queue-note { margin-top: -5px; }
      .queue-tools { grid-template-columns: 1fr; }
      .card-footer { align-items: stretch; flex-direction: column; }
      .card-actions { justify-content: flex-start; }
    }
    @media (max-width: 440px) {
      .evolution-overview, .proposal-list, .queue-tools { padding-left: 12px; padding-right: 12px; }
      .detail-dialog { --aro-dialog-width: 100vw; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 14px; }
      .dialog-footer > * { width: 100%; }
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
    const visible = proposals.filter((proposal) => {
      if (this.activeTab === "Agents"
        && (proposal.category !== "Agent" || proposal.type === "Publication")) return false;
      if (this.activeTab === "Skills"
        && (proposal.category !== "Skill" || proposal.type === "Publication")) return false;
      if (this.activeTab === "Publishing" && proposal.type !== "Publication") return false;
      if (this.status !== "all" && proposal.status !== this.status) return false;
      if (this.kind !== "all" && proposal.type !== this.kind) return false;
      const query = this.search.trim().toLowerCase();
      return !query || [proposal.name, proposal.reason, proposal.source, proposal.evidence]
        .some((value) => String(value ?? "").toLowerCase().includes(query));
    });

    return this.renderPage("Aro Evolution", html`
      <section class="evolution-overview" aria-labelledby="evolution-summary-title">
        <div>
          <h2 id="evolution-summary-title">Aro proposal review queue</h2>
          <p>Review capabilities Aro proposes from workspace requests and recorded usage. VS Code remains responsible for creating or updating agents and skills.</p>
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
              ? `${String(payload.developmentSamples.count)} explicit Evolution samples are in view. Their review changes are ephemeral, are not persisted, and cannot create real GitHub drafts. Remove them with npm run dev:clean or run Evolution outside the Development Extension Host.`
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
            <select @change=${(event: Event) => { this.kind = (event.target as HTMLSelectElement).value as ProposalKind; }}>
              ${(["all", "New", "Update", "Publication"] as const).map((kind) =>
                html`<option value=${kind} ?selected=${this.kind === kind}>${kind === "all" ? "All types" : kind}</option>`)}
            </select>
          </label>
          <label>Status
            <select @change=${(event: Event) => { this.status = (event.target as HTMLSelectElement).value as ProposalStatus; }}>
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
      <p class="card-reason">${String(proposal.reason ?? proposal.purpose ?? "No reason recorded.")}</p>
      <p class="source-line">Source: ${String(proposal.source ?? "Aro")}</p>
      <p class="evidence-line">Evidence: ${String(proposal.evidence ?? "No evidence recorded.")}</p>
      ${developmentSample && typeof proposal.capabilityFingerprint === "string"
        ? html`<p class="evidence-line">Capability fingerprint: ${proposal.capabilityFingerprint}</p>`
        : null}
      <div class="card-footer">
        <small class="source-line">${this.displayDate(proposal.updatedAt)}</small>
        <div class="card-actions">
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "selectItem", id })}>Review</aro-action-button>
          ${status === "review"
            ? html`<aro-action-button @click=${() => this.post({ type: "approveProposal", id })}>Approve</aro-action-button>`
            : status === "dismissed"
              ? html`<aro-action-button @click=${() => this.post({ type: "restoreProposal", id })}>Restore</aro-action-button>`
              : html`<aro-action-button variant="secondary"
                  ?disabled=${developmentSample}
                  @click=${() => this.post({ type: "previewUpstream", id })}>${type === "Publication" ? "Open publication draft" : "Open draft"}</aro-action-button>`}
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
    const entries: Array<[string, unknown]> = [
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
        </div>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
      </header>
      <div class="dialog-body">
        ${entries.filter(([, value]) => value != null).map(([label, value]) => html`<section class="detail-section">
          <h3>${label}</h3><p>${value == null || value === "" ? "Not provided." : String(value)}</p>
        </section>`)}
        <section class="detail-section">
          <h3>Review safety</h3>
          <p>${developmentSample
            ? "Sample review changes exist only in this open Development Extension Host panel. No proposal, request, review state, or GitHub draft is persisted."
            : "Approval records your review decision only. A separate draft action opens GitHub; no capability or marketplace listing is created automatically."}</p>
        </section>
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
        <aro-action-button ?disabled=${developmentSample}
          @click=${() => this.post({ type: "previewUpstream", id })}>
          ${type === "Publication" ? "Open publication draft" : "Open review draft"}
        </aro-action-button>
      </footer>
    </aro-dialog>`;
  }

  private displayDate(value: unknown): string {
    return typeof value === "string" && value ? value.slice(0, 10) : "No date";
  }
}
