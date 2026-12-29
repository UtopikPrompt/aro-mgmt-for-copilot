import { css, html, type PropertyValues, type TemplateResult } from "lit";
import { customElement, state } from "lit/decorators.js";
import { AroLitPage, isRecord, pageStyles } from "./shared";

type EvolutionTab = "Agents" | "Skills" | "Requests";

@customElement("aro-evolution-page")
export class AroEvolutionPage extends AroLitPage {
  protected readonly pageId = "evolution" as const;
  @state() private activeTab: EvolutionTab = "Agents";
  @state() private dirty = false;

  static override styles = [pageStyles, css`
    .evolution-overview {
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
    .evolution-overview h2 { margin-bottom: 3px; font-size: 15px; }
    .evolution-overview p { max-width: 680px; margin: 0; }
    .evolution-stats {
      display: grid;
      grid-template-columns: repeat(2, minmax(82px, 1fr));
      gap: 8px;
    }
    .evolution-stat {
      min-width: 86px;
      padding: 8px 10px;
      border-left: 2px solid var(--aro-info, var(--vscode-focusBorder));
      background: var(--vscode-editor-background);
    }
    .evolution-stat strong { display: block; font-size: 19px; line-height: 1.1; }
    .evolution-stat span { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .content-nav { display: flex; align-items: center; justify-content: space-between; gap: 12px; }
    .content-nav .aro-tabs { flex: 1 1 auto; margin-bottom: 0; }
    .content-nav .aro-actions { flex: 0 0 auto; margin-top: 0; }
    .proposal-list { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; margin-top: 12px; }
    .proposal-card,
    .request-card,
    .marketplace-card {
      min-width: 0;
      padding: 14px;
      border: 1px solid var(--aro-border, var(--vscode-panel-border));
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
    }
    .proposal-card.selected { border-color: var(--vscode-focusBorder); }
    .proposal-card:hover { background: var(--vscode-list-hoverBackground); }
    .card-heading {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
    }
    .card-heading h3 { margin: 0; font-size: 15px; }
    .card-copy { min-height: 40px; margin: 8px 0 12px; color: var(--vscode-descriptionForeground); overflow-wrap: anywhere; }
    .card-footer {
      display: flex;
      align-items: center;
      justify-content: space-between;
      gap: 10px;
      padding-top: 10px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .card-status { min-width: 0; color: var(--vscode-descriptionForeground); font-size: 11px; overflow-wrap: anywhere; }
    .card-actions { display: flex; flex-wrap: wrap; justify-content: flex-end; gap: 6px; }
    .request-list { display: grid; gap: 10px; margin-top: 12px; }
    .request-card {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      align-items: center;
      gap: 14px;
    }
    .request-copy h3 { margin: 0; font-size: 14px; }
    .request-copy p { margin: 4px 0 7px; overflow-wrap: anywhere; }
    .marketplace-card { max-width: 760px; margin-top: 12px; }
    .detail-dialog {
      --aro-dialog-width: min(680px, calc(100vw - 40px));
      max-width: 100vw;
    }
    .dialog-header {
      display: flex;
      align-items: flex-start;
      justify-content: space-between;
      gap: 12px;
      padding: 16px 18px;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .dialog-header h2 { margin: 5px 0 0; font-size: 18px; }
    .dialog-body {
      display: grid;
      gap: 0;
      max-height: calc(100vh - 180px);
      overflow-y: auto;
      padding: 4px 18px 12px;
    }
    .detail-section {
      padding: 12px 0;
      border-bottom: 1px solid var(--vscode-widget-border);
    }
    .detail-section:last-child { border-bottom: 0; }
    .detail-section h3 { margin: 0 0 5px; font-size: 13px; }
    .detail-section p { margin: 0; overflow-wrap: anywhere; }
    .detail-section dl { display: grid; gap: 6px; margin: 0; }
    .detail-section dl > div {
      display: grid;
      grid-template-columns: 120px minmax(0, 1fr);
      gap: 10px;
    }
    .detail-section dt { color: var(--vscode-descriptionForeground); }
    .detail-section dd { margin: 0; overflow-wrap: anywhere; }
    .dialog-footer {
      display: flex;
      flex-wrap: wrap;
      justify-content: flex-end;
      gap: 8px;
      padding: 12px 18px;
      border-top: 1px solid var(--vscode-widget-border);
    }
    .editor-body {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 0 14px;
    }
    .editor-body .wide { grid-column: 1 / -1; }
    .danger-action {
      color: var(--vscode-button-secondaryForeground);
      border-color: var(--vscode-inputValidation-errorBorder, var(--vscode-errorForeground));
      background: transparent;
    }
    .notice-copy { margin: 0; }
    @media (max-width: 860px) {
      .proposal-list { grid-template-columns: 1fr; }
    }
    @media (max-width: 760px) {
      .evolution-overview { grid-template-columns: 1fr; }
      .evolution-stats { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      .content-nav { align-items: stretch; flex-direction: column; }
      .content-nav .aro-actions { justify-content: flex-start; }
      .request-card { grid-template-columns: 1fr; }
      .request-card .card-actions { justify-content: flex-start; }
      .editor-body { grid-template-columns: 1fr; }
      .editor-body .wide { grid-column: auto; }
    }
    @media (max-width: 440px) {
      .evolution-overview { padding: 14px; }
      .card-footer { align-items: stretch; flex-direction: column; }
      .card-actions { justify-content: flex-start; }
      .detail-section dl > div { grid-template-columns: 1fr; gap: 2px; }
      .detail-dialog { --aro-dialog-width: 100vw; }
      .dialog-header, .dialog-body, .dialog-footer { padding-inline: 14px; }
      .dialog-footer > * { width: 100%; }
    }
  `];

  private setTab(tab: EvolutionTab): void {
    this.activeTab = tab;
    if (tab !== "Requests") this.post({ type: "setTab", tab });
  }

  private setTabFromKeyboard(event: KeyboardEvent, index: number): void {
    if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
    event.preventDefault();
    const tabs: EvolutionTab[] = ["Agents", "Skills", "Requests"];
    const nextIndex = event.key === "Home"
      ? 0
      : event.key === "End"
        ? tabs.length - 1
        : (index + (event.key === "ArrowRight" ? 1 : -1) + tabs.length) % tabs.length;
    this.setTab(tabs[nextIndex] ?? "Agents");
    void this.updateComplete.then(() => {
      this.shadowRoot?.querySelectorAll<HTMLButtonElement>(".aro-tab")[nextIndex]?.focus();
    });
  }

  protected override updated(changedProperties: PropertyValues<this>): void {
    if (!changedProperties.has("state")) return;
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const hostTab = isRecord(payload.uiState) && payload.uiState.activeTab === "Skills"
      ? "Skills"
      : isRecord(payload.uiState) && payload.uiState.activeTab === "Agents"
        ? "Agents"
        : null;
    if (hostTab && this.activeTab !== "Requests") this.activeTab = hostTab;
    if (!isRecord(payload.editor)) this.dirty = false;
  }

  private submitProposal(event: SubmitEvent): void {
    event.preventDefault();
    const form = event.currentTarget as HTMLFormElement;
    const data = new FormData(form);
    const tools = String(data.get("tools") ?? "")
      .split(/[,\n]/)
      .map((tool) => tool.trim())
      .filter(Boolean);
    this.post({
      type: "saveProposal",
      values: {
        type: String(data.get("type") ?? "New"),
        name: String(data.get("name") ?? ""),
        purpose: String(data.get("purpose") ?? ""),
        scope: String(data.get("scope") ?? ""),
        existingCoverage: String(data.get("existingCoverage") ?? ""),
        evidence: String(data.get("evidence") ?? ""),
        impact: String(data.get("impact") ?? ""),
        currentBehavior: String(data.get("currentBehavior") ?? ""),
        proposedBehavior: String(data.get("proposedBehavior") ?? ""),
        tools,
      },
    });
  }

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const proposals = Array.isArray(payload.proposals) ? payload.proposals.filter(isRecord) : [];
    const requests = Array.isArray(payload.requests) ? payload.requests.filter(isRecord) : [];
    const proposalStore = isRecord(payload.proposalStore) ? payload.proposalStore : {};
    const requestStore = isRecord(payload.requestStore) ? payload.requestStore : {};
    const catalog = isRecord(payload.catalog) ? payload.catalog : null;
    const uiState = isRecord(payload.uiState) ? payload.uiState : {};
    const editor = isRecord(payload.editor) ? payload.editor : null;
    const selectedId = typeof uiState.selectedId === "string" ? uiState.selectedId : "";
    const detailOpen = uiState.detailOpen === true;
    const selectedProposal = proposals.find((proposal) => proposal.id === selectedId);
    const selectedRequest = requests.find((request) => request.id === selectedId);
    const agentCount = proposals.filter((proposal) => proposal.category === "Agent").length;
    const skillCount = proposals.filter((proposal) => proposal.category === "Skill").length;
    const activeProposals = proposals
      .filter((proposal) => proposal.category === (this.activeTab === "Skills" ? "Skill" : "Agent"))
      .sort((a, b) => String(a.name).localeCompare(String(b.name)));
    const readOnly = proposalStore.readOnly === true;

    return this.renderPage("Aro Evolution", html`
      <section class="evolution-overview" aria-labelledby="evolution-overview-title">
        <div>
          <h2 id="evolution-overview-title">Workspace capability roadmap</h2>
          <p>Develop agents and skills from recorded needs. Proposals stay local until you open a GitHub draft and submit it.</p>
        </div>
        <div class="evolution-stats" aria-label="Evolution summary">
          <div class="evolution-stat"><strong>${agentCount}</strong><span>Agent proposals</span></div>
          <div class="evolution-stat"><strong>${skillCount}</strong><span>Skill proposals</span></div>
          <div class="evolution-stat"><strong>${requests.length}</strong><span>Aro requests</span></div>
          <div class="evolution-stat"><strong>${catalog?.installed === true ? "Installed" : "Available"}</strong><span>Skills plugin</span></div>
        </div>
      </section>

      ${proposalStore.readOnly
        ? html`<aro-status-notice tone="attention" detail="Proposal editing unavailable">
            <p class="notice-copy">${String(proposalStore.reason ?? "The proposal store is read-only.")} ${String(proposalStore.action ?? "")}</p>
          </aro-status-notice>`
        : null}

      <aro-card>
        <div class="content-nav">
          <div class="aro-tabs" role="tablist" aria-label="Evolution content">
            ${(["Agents", "Skills", "Requests"] as const).map((tab, index) => html`<button
              class="aro-tab"
              type="button"
              role="tab"
              aria-selected=${this.activeTab === tab}
              tabindex=${this.activeTab === tab ? 0 : -1}
              @click=${() => this.setTab(tab)}
              @keydown=${(event: KeyboardEvent) => this.setTabFromKeyboard(event, index)}>
              ${tab} (${tab === "Agents" ? agentCount : tab === "Skills" ? skillCount : requests.length})
            </button>`)}
          </div>
          <div class="aro-actions" aria-label="Create proposal">
            <aro-action-button ?disabled=${readOnly}
              @click=${() => this.post({ type: "newProposal", category: "Agent" })}>New agent</aro-action-button>
            <aro-action-button variant="secondary" ?disabled=${readOnly}
              @click=${() => this.post({ type: "newProposal", category: "Skill" })}>New skill</aro-action-button>
          </div>
        </div>
      </aro-card>

      ${this.activeTab === "Requests"
        ? this.renderRequests(requests, proposals, requestStore, readOnly)
        : this.renderProposalSection(activeProposals, selectedId, readOnly, catalog)}

      ${editor
        ? this.renderEditor(editor, readOnly)
        : detailOpen && selectedProposal
          ? this.renderProposalDetail(selectedProposal, readOnly)
          : detailOpen && selectedRequest
            ? this.renderRequestDetail(selectedRequest, proposals, readOnly)
            : null}
    `);
  }

  private renderProposalSection(
    proposals: Record<string, unknown>[],
    selectedId: string,
    readOnly: boolean,
    catalog: Record<string, unknown> | null,
  ): TemplateResult {
    const category = this.activeTab === "Skills" ? "skill" : "agent";
    return html`
      <section aria-labelledby="proposal-section-title">
        <div class="aro-section-head">
          <div>
            <h2 id="proposal-section-title">${category === "skill" ? "Skill" : "Agent"} proposals</h2>
            <p class="muted">${category === "skill"
              ? "Reusable workflow capabilities packaged as skills."
              : "Specialized workers and domain roles proposed for this workspace."}</p>
          </div>
        </div>
        ${proposals.length
          ? html`<div class="proposal-list">${proposals.map((proposal) => this.renderProposalCard(proposal, selectedId, readOnly))}</div>`
          : html`<aro-empty-state heading=${`No ${category} proposals`} state="empty">
              Create a proposal from a workspace need${category === "agent" ? " or an Aro request" : ""}.
            </aro-empty-state>`}
      </section>
      ${this.activeTab === "Skills" && catalog
        ? html`<section class="aro-section" aria-labelledby="marketplace-title">
            <h2 id="marketplace-title">Marketplace</h2>
            <article class="marketplace-card">
              <div class="card-heading">
                <div><h3>${String(catalog.name ?? "Aro Skills")}</h3>
                  <p class="card-copy">${String(catalog.description ?? "Aro workflow skills.")}</p></div>
                <aro-badge>${catalog.installed === true ? "Installed" : "Available"}</aro-badge>
              </div>
              <div class="card-footer">
                <span class="card-status">${catalog.installed === true ? "Update the installed plugin" : "Install the optional skills plugin"}</span>
                <aro-action-button @click=${() => this.post({ type: "installAroSkills" })}>
                  ${catalog.installed === true ? "Update" : "Install"}
                </aro-action-button>
              </div>
            </article>
          </section>`
        : null}
    `;
  }

  private renderProposalCard(
    proposal: Record<string, unknown>,
    selectedId: string,
    readOnly: boolean,
  ): TemplateResult {
    const id = typeof proposal.id === "string" ? proposal.id : "";
    const name = typeof proposal.name === "string" ? proposal.name : "Untitled proposal";
    return html`<article class="proposal-card ${proposal.id === selectedId ? "selected" : ""}">
      <div class="card-heading">
        <h3>${name}</h3>
        <aro-badge>${String(proposal.type ?? "New")}</aro-badge>
      </div>
      <p class="card-copy">${String(proposal.purpose ?? "No purpose recorded.")}</p>
      <div class="card-footer">
        <span class="card-status">${proposal.sourceRequestId ? "From Aro request · " : ""}${this.displayDate(proposal.updatedAt)}</span>
        <div class="card-actions">
          <aro-action-button variant="secondary" ?disabled=${!id}
            @click=${() => this.post({ type: "selectItem", id })}>Open</aro-action-button>
          <aro-action-button variant="secondary" ?disabled=${readOnly || !id}
            @click=${() => this.post({ type: "editProposal", id })}>Edit</aro-action-button>
        </div>
      </div>
    </article>`;
  }

  private renderRequests(
    requests: Record<string, unknown>[],
    proposals: Record<string, unknown>[],
    requestStore: Record<string, unknown>,
    readOnly: boolean,
  ): TemplateResult {
    return html`<section aria-labelledby="requests-section-title">
      <div class="aro-section-head">
        <div>
          <h2 id="requests-section-title">Aro requests</h2>
          <p class="muted">Missing-agent requests recorded by routing. Creating a proposal copies the request into an editable draft.</p>
        </div>
      </div>
      ${requestStore.readOnly
        ? html`<aro-status-notice tone="attention">${String(requestStore.reason ?? "Aro requests are read-only.")} ${String(requestStore.action ?? "")}</aro-status-notice>`
        : null}
      ${requests.length
        ? html`<div class="request-list">${requests
            .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
            .map((request) => {
              const id = typeof request.id === "string" ? request.id : "";
              const linked = proposals.find((proposal) =>
                proposal.sourceRequestId === request.id);
              return html`<article class="request-card">
                <div class="request-copy">
                  <h3>${String(request.suggestedRole ?? request.requestedTask ?? "Requested capability")}</h3>
                  <p>${String(request.requestedTask ?? "No task summary recorded.")}</p>
                  <aro-badge>${String(request.status ?? "review")}</aro-badge>
                  <small> · ${this.displayDate(request.createdAt)}</small>
                </div>
                <div class="card-actions">
                  <aro-action-button variant="secondary" ?disabled=${!id}
                    @click=${() => this.post({ type: "selectItem", id })}>Details</aro-action-button>
                  ${linked
                    ? html`<aro-action-button
                        @click=${() => this.post({ type: "selectItem", id: String(linked.id) })}>Open proposal</aro-action-button>`
                    : html`<aro-action-button ?disabled=${readOnly || !id}
                        @click=${() => this.post({ type: "seedProposal", id })}>Create proposal</aro-action-button>`}
                </div>
              </article>`;
            })}</div>`
        : html`<aro-empty-state heading="No Aro requests" state="empty">
            When Aro needs a specialist that is unavailable, its request appears here.
          </aro-empty-state>`}
    </section>`;
  }

  private renderProposalDetail(
    proposal: Record<string, unknown>,
    readOnly: boolean,
  ): TemplateResult {
    const id = typeof proposal.id === "string" ? proposal.id : "";
    const name = String(proposal.name ?? "Proposal details");
    const entries: Array<[string, unknown]> = [
      ["Overview", proposal.purpose],
      ["Why suggested", proposal.evidence],
      ["Scope", proposal.scope],
      ["Existing coverage", proposal.existingCoverage],
      ["Tools and dependencies", Array.isArray(proposal.tools) ? proposal.tools.join(", ") : proposal.tools],
      ["Impact", proposal.impact],
      ["Current behavior", proposal.currentBehavior],
      ["Proposed behavior", proposal.proposedBehavior],
      ["Created", this.displayDate(proposal.createdAt)],
      ["Updated", this.displayDate(proposal.updatedAt)],
    ];
    return html`<aro-dialog class="detail-dialog" label=${`${name} proposal details`}>
      <header class="dialog-header">
        <div><aro-badge>${String(proposal.type ?? "New")}</aro-badge> <aro-badge>${String(proposal.category ?? "Proposal")}</aro-badge>
          <h2>${name}</h2></div>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
      </header>
      <div class="dialog-body">
        ${entries.map(([label, value]) => html`<section class="detail-section">
          <h3>${label}</h3><p>${value == null || value === "" ? "Not provided." : String(value)}</p>
        </section>`)}
        <section class="detail-section">
          <h3>Upstream draft</h3>
          <p class="muted">Nothing is sent to GitHub automatically. Review the prepared issue text in the draft before submitting.</p>
        </section>
      </div>
      <footer class="dialog-footer">
        <button class="danger-action" type="button" ?disabled=${readOnly || !id}
          @click=${() => this.post({ type: "deleteProposal", id })}>Delete</button>
        <aro-action-button variant="secondary" ?disabled=${!id}
          @click=${() => this.post({ type: "previewUpstream", id })}>Open GitHub draft</aro-action-button>
        <aro-action-button ?disabled=${readOnly || !id}
          @click=${() => this.post({ type: "editProposal", id })}>Edit</aro-action-button>
      </footer>
    </aro-dialog>`;
  }

  private renderRequestDetail(
    request: Record<string, unknown>,
    proposals: Record<string, unknown>[],
    readOnly: boolean,
  ): TemplateResult {
    const id = typeof request.id === "string" ? request.id : "";
    const linked = proposals.find((proposal) => proposal.sourceRequestId === request.id);
    const title = String(request.suggestedRole ?? request.requestedTask ?? "Aro request");
    const entries: Array<[string, unknown]> = [
      ["Requested task", request.requestedTask],
      ["Reason", request.reason],
      ["Evidence", request.evidence],
      ["Acceptance criteria", request.acceptanceCriteria],
      ["Scope exclusions", request.scopeExclusions],
      ["Attempted specialists", Array.isArray(request.attemptedSpecialists) ? request.attemptedSpecialists.join(", ") : request.attemptedSpecialists],
      ["Searched specialists", Array.isArray(request.searchedSpecialists) ? request.searchedSpecialists.join(", ") : request.searchedSpecialists],
      ["Required tools", Array.isArray(request.requiredTools) ? request.requiredTools.join(", ") : request.requiredTools],
      ["Created", this.displayDate(request.createdAt)],
    ];
    return html`<aro-dialog class="detail-dialog" label=${`${title} request details`}>
      <header class="dialog-header">
        <div><aro-badge>Aro request</aro-badge> <aro-badge>${String(request.status ?? "review")}</aro-badge>
          <h2>${title}</h2></div>
        <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
      </header>
      <div class="dialog-body">
        <section class="detail-section"><p class="muted">Read-only routing record. Creating a proposal copies these details into a draft without changing the request.</p></section>
        ${entries.map(([label, value]) => html`<section class="detail-section">
          <h3>${label}</h3><p>${value == null || value === "" ? "Not provided." : String(value)}</p>
        </section>`)}
      </div>
      <footer class="dialog-footer">
        ${linked
          ? html`<aro-action-button @click=${() => this.post({ type: "selectItem", id: String(linked.id) })}>Open proposal</aro-action-button>`
          : html`<aro-action-button ?disabled=${readOnly || !id}
              @click=${() => this.post({ type: "seedProposal", id })}>Create proposal</aro-action-button>`}
      </footer>
    </aro-dialog>`;
  }

  private renderEditor(
    editor: Record<string, unknown>,
    readOnly: boolean,
  ): TemplateResult {
    const values = isRecord(editor.values) ? editor.values : {};
    const tools = Array.isArray(values.tools)
      ? values.tools.filter((tool): tool is string => typeof tool === "string")
      : [];
    const field = (name: string, label: string, required = false, wide = false): TemplateResult => html`
      <label class=${wide ? "wide" : ""}>${label}
        <textarea name=${name} ?required=${required} @input=${() => { this.dirty = true; }}>
${typeof values[name] === "string" ? values[name] : ""}</textarea>
      </label>`;
    return html`<aro-dialog class="detail-dialog" label="${editor.mode === "edit" ? "Edit" : "New"} ${editor.category} proposal">
      <header class="dialog-header">
        <div><aro-badge>${String(editor.category ?? "Agent")}</aro-badge>
          <h2>${editor.mode === "edit" ? "Edit" : "New"} ${editor.category === "Skill" ? "skill" : "agent"} proposal</h2></div>
        <aro-action-button variant="secondary"
          @click=${() => this.post({ type: "cancelEditor", dirty: this.dirty })}>Close</aro-action-button>
      </header>
      <form @submit=${this.submitProposal}>
        <div class="dialog-body editor-body">
          ${typeof editor.error === "string"
            ? html`<aro-status-notice class="wide" tone="error">${editor.error}</aro-status-notice>`
            : null}
          ${editor.sourceRequestId
            ? html`<p class="muted wide">Seeded from an Aro request. The request is unchanged; review every field before saving.</p>`
            : null}
          <label>Name
            <input name="name" required
              value=${typeof values.name === "string" ? values.name : ""}
              @input=${() => { this.dirty = true; }}>
          </label>
          <label>Proposal type
            <select name="type" @change=${() => { this.dirty = true; }}>
              <option value="New" ?selected=${values.type !== "Update"}>New</option>
              <option value="Update" ?selected=${values.type === "Update"}>Update</option>
            </select>
          </label>
          ${field("purpose", "Purpose", true, true)}
          ${field("scope", "Scope")}
          ${field("existingCoverage", "Existing coverage")}
          ${field("evidence", "Evidence", false, true)}
          ${field("impact", "Impact")}
          <label>Tools (comma-separated)
            <input name="tools" value=${tools.join(", ")} @input=${() => { this.dirty = true; }}>
          </label>
          ${field("currentBehavior", "Current behavior")}
          ${field("proposedBehavior", "Proposed behavior")}
        </div>
        ${this.dirty
          ? html`<div class="dialog-body"><aro-status-notice tone="attention">Unsaved changes</aro-status-notice></div>`
          : null}
        <footer class="dialog-footer">
          <aro-action-button variant="secondary"
            @click=${() => this.post({ type: "cancelEditor", dirty: this.dirty })}>Cancel</aro-action-button>
          <button type="submit" ?disabled=${readOnly}>Save proposal</button>
        </footer>
      </form>
    </aro-dialog>`;
  }

  private displayDate(value: unknown): string {
    return typeof value === "string" && value ? value.slice(0, 10) : "No date";
  }
}
