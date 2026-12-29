import { customElement, state } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-evolution-page")
export class AroEvolutionPage extends AroLitPage {
  protected readonly pageId = "evolution" as const;
  @state() private activeTab: "Agents" | "Skills" | "Requests" = "Agents";
  @state() private dirty = false;

  private setTab(tab: "Agents" | "Skills"): void {
    this.activeTab = tab;
    this.post({ type: "setTab", tab });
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
    const proposals = Array.isArray(payload.proposals)
      ? payload.proposals.filter(isRecord)
      : [];
    const requests = Array.isArray(payload.requests)
      ? payload.requests.filter(isRecord)
      : [];
    const proposalStore = isRecord(payload.proposalStore) ? payload.proposalStore : null;
    const requestStore = isRecord(payload.requestStore) ? payload.requestStore : null;
    const catalog = isRecord(payload.catalog) ? payload.catalog : null;
    const uiState = isRecord(payload.uiState) ? payload.uiState : null;
    const hostTab = uiState && typeof uiState.activeTab === "string"
      ? uiState.activeTab
      : null;
    if (hostTab === "Skills" && this.activeTab === "Agents") this.activeTab = "Skills";
    if (hostTab === "Agents" && this.activeTab === "Skills") this.activeTab = "Agents";
    const editor = isRecord(payload.editor) ? payload.editor : null;
    const activeProposals = proposals.filter((proposal) => {
      const category = typeof proposal.category === "string" ? proposal.category : "";
      return this.activeTab === "Skills" ? category === "Skill" : category === "Agent";
    });
    const selectedId = uiState && typeof uiState.selectedId === "string"
      ? uiState.selectedId
      : null;
    const detailOpen = uiState?.detailOpen === true;
    const selectedProposal = proposals.find((proposal) =>
      typeof proposal.id === "string" && proposal.id === selectedId);

    return this.renderPage("Aro Evolution", html`
      <aro-card>
        <p>Develop reusable agents and skills from recorded missing-agent requests and workspace evidence.</p>
        <div class="aro-actions">
          ${(["Agents", "Skills", "Requests"] as const).map((tab) =>
            html`<aro-action-button
              variant=${this.activeTab === tab ? "primary" : "secondary"}
              @click=${() => tab === "Requests"
                ? this.activeTab = "Requests"
                : this.setTab(tab)}>
              ${tab}
            </aro-action-button>`)}
        </div>
      </aro-card>

      ${proposalStore?.readOnly
        ? html`<aro-status-notice tone="attention" detail="Proposal editing unavailable">
            ${typeof proposalStore.reason === "string" ? proposalStore.reason : "The proposal store is read-only."}
            ${typeof proposalStore.action === "string" ? ` ${proposalStore.action}` : ""}
          </aro-status-notice>`
        : null}

      ${this.activeTab === "Requests"
        ? html`<aro-card>
            <h2>Missing-agent requests</h2>
            ${requests.length
              ? html`<aro-data-table>
                  <table aria-label="Missing-agent requests">
                    <thead><tr><th scope="col">Requested capability</th><th scope="col">Suggested role</th><th scope="col">Status</th><th scope="col">Action</th></tr></thead>
                    <tbody>${requests.map((request) => {
                      const id = typeof request.id === "string" ? request.id : "";
                      const task = typeof request.requestedTask === "string"
                        ? request.requestedTask
                        : typeof request.requested_task === "string"
                          ? request.requested_task
                          : "No task summary";
                      const role = typeof request.suggestedRole === "string"
                        ? request.suggestedRole
                        : typeof request.suggested_role === "string"
                          ? request.suggested_role
                          : "Role not specified";
                      const status = typeof request.status === "string" ? request.status : "review";
                      return html`<tr>
                        <td><strong>${role}</strong><br><small>${task}</small></td>
                        <td>${role}</td>
                        <td><aro-badge>${status}</aro-badge></td>
                        <td>${id
                          ? html`<aro-action-button variant="secondary" @click=${() =>
                              this.post({ type: "seedProposal", id })}>Create proposal</aro-action-button>`
                          : html`<span>Unavailable</span>`}</td>
                      </tr>`;
                    })}</tbody>
                  </table>
                </aro-data-table>`
              : html`<aro-empty-state heading="No missing-agent requests" state="empty">
                  Requests recorded by Aro routing appear here so they can become agent or skill proposals.
                </aro-empty-state>`}
            ${requestStore?.readOnly
              ? html`<p>${typeof requestStore.reason === "string" ? requestStore.reason : "The request store is read-only."}</p>`
              : null}
          </aro-card>`
        : html`
          ${editor
            ? html`<aro-card>
                <h2>${editor.mode === "edit" ? "Edit" : "Create"} ${editor.category === "Skill" ? "skill" : "agent"} proposal</h2>
                ${typeof editor.error === "string"
                  ? html`<aro-status-notice tone="error">${editor.error}</aro-status-notice>`
                  : null}
                ${this.renderProposalEditor(editor)}
              </aro-card>`
            : html`<aro-card>
                <h2>${this.activeTab === "Skills" ? "Skill proposals" : "Agent proposals"}</h2>
                <div class="aro-actions">
                  <aro-action-button @click=${() =>
                    this.post({ type: "newProposal", category: this.activeTab === "Skills" ? "Skill" : "Agent" })}>
                    New ${this.activeTab === "Skills" ? "skill" : "agent"} proposal
                  </aro-action-button>
                  ${catalog
                    ? html`<aro-action-button variant="secondary" @click=${() =>
                        this.post({ type: "installAroSkills" })}>Install Aro Skills plugin</aro-action-button>`
                    : null}
                </div>
                ${activeProposals.length
                  ? html`<aro-data-table>
                      <table aria-label=${this.activeTab === "Skills" ? "Skill proposals" : "Agent proposals"}>
                        <thead><tr><th scope="col">Name</th><th scope="col">Type</th><th scope="col">Purpose</th><th scope="col">Updated</th></tr></thead>
                        <tbody>${activeProposals.map((proposal) => {
                          const id = typeof proposal.id === "string" ? proposal.id : "";
                          const name = typeof proposal.name === "string" ? proposal.name : "Untitled proposal";
                          const type = typeof proposal.type === "string" ? proposal.type : "New";
                          const purpose = typeof proposal.purpose === "string" ? proposal.purpose : "No purpose recorded.";
                          const updated = typeof proposal.updatedAt === "string" ? proposal.updatedAt : "";
                          return html`<tr @click=${() => id && this.post({ type: "selectItem", id })}>
                            <td><strong>${name}</strong><br><small>${id}</small></td>
                            <td>${type}</td>
                            <td>${purpose}</td>
                            <td><small>${updated}</small></td>
                          </tr>`;
                        })}</tbody>
                      </table>
                    </aro-data-table>`
                  : html`<aro-empty-state heading=${this.activeTab === "Skills" ? "No skill proposals" : "No agent proposals"} state="empty">
                      Create a proposal from a workspace need or seed it from a missing-agent request.
                    </aro-empty-state>`}
              </aro-card>`}

          ${detailOpen && selectedProposal
            ? html`<aro-card>
                <h2>${typeof selectedProposal.name === "string" ? selectedProposal.name : "Proposal details"}</h2>
                ${this.renderProposalDetails(selectedProposal)}
                <div class="aro-actions">
                  ${typeof selectedProposal.id === "string"
                    ? html`
                        <aro-action-button @click=${() => this.post({ type: "editProposal", id: selectedProposal.id as string })}>Edit</aro-action-button>
                        <aro-action-button variant="secondary" @click=${() => this.post({ type: "previewUpstream", id: selectedProposal.id as string })}>Open GitHub draft</aro-action-button>
                        <aro-action-button variant="secondary" @click=${() => this.post({ type: "deleteProposal", id: selectedProposal.id as string })}>Delete</aro-action-button>`
                    : null}
                  <aro-action-button variant="secondary" @click=${() => this.post({ type: "closeDetail" })}>Close</aro-action-button>
                </div>
              </aro-card>`
            : null}
        `}
    `);
  }

  private renderProposalEditor(editor: Record<string, unknown>): TemplateResult {
    const values = isRecord(editor.values) ? editor.values : {};
    const tools = Array.isArray(values.tools) ? values.tools.filter((tool): tool is string => typeof tool === "string") : [];
    const field = (name: string, label: string, required = false): TemplateResult => html`
      <label>${label}
        <textarea
          name=${name}
          ?required=${required}
          @input=${() => { this.dirty = true; }}
        >${typeof values[name] === "string" ? values[name] : ""}</textarea>
      </label>`;
    return html`
      <form @submit=${this.submitProposal}>
        <label>Proposal type
          <select name="type" @change=${() => { this.dirty = true; }}>
            <option value="New" ?selected=${values.type !== "Update"}>New</option>
            <option value="Update" ?selected=${values.type === "Update"}>Update</option>
          </select>
        </label>
        ${field("name", "Name", true)}
        ${field("purpose", "Purpose", true)}
        ${field("scope", "Scope")}
        ${field("existingCoverage", "Existing coverage")}
        ${field("evidence", "Evidence")}
        ${field("impact", "Impact")}
        ${field("currentBehavior", "Current behavior")}
        ${field("proposedBehavior", "Proposed behavior")}
        <label>Tools (comma-separated)
          <textarea name="tools" @input=${() => { this.dirty = true; }}>${tools.join(", ")}</textarea>
        </label>
        ${this.dirty
          ? html`<aro-status-notice tone="attention">Unsaved changes</aro-status-notice>`
          : null}
        <div class="aro-actions">
          <button type="submit">Save proposal</button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "cancelEditor", dirty: this.dirty })}>Cancel</aro-action-button>
        </div>
      </form>`;
  }

  private renderProposalDetails(proposal: Record<string, unknown>): TemplateResult {
    const tools = Array.isArray(proposal.tools)
      ? proposal.tools.filter((tool): tool is string => typeof tool === "string")
      : [];
    const entries: Array<[string, unknown]> = [
      ["Type", proposal.type],
      ["Purpose", proposal.purpose],
      ["Scope", proposal.scope],
      ["Existing coverage", proposal.existingCoverage],
      ["Evidence", proposal.evidence],
      ["Impact", proposal.impact],
      ["Current behavior", proposal.currentBehavior],
      ["Proposed behavior", proposal.proposedBehavior],
      ["Tools", tools.join(", ") || "None specified"],
      ["Created", proposal.createdAt],
      ["Updated", proposal.updatedAt],
    ];
    return html`<aro-data-table>
      <table aria-label="Proposal details">
        <tbody>${entries.map(([label, value]) => html`<tr>
          <th scope="row">${label}</th>
          <td>${value == null || value === "" ? "Not specified" : String(value)}</td>
        </tr>`)}</tbody>
      </table>
    </aro-data-table>`;
  }
}
