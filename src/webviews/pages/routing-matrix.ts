import { customElement, state } from "lit/decorators.js";
import { css, html, nothing, type TemplateResult } from "lit";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-routing-matrix-page")
export class AroRoutingMatrixPage extends AroLitPage {
  protected readonly pageId = "routingMatrix" as const;

  @state() private filterText = "";
  @state() private capabilityProvider = "";
  @state() private capabilityDomain = "";

  static override styles = [pageStyles, css`
    .toolbar {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
      justify-content: space-between;
      margin-bottom: 14px;
      padding: 9px 12px;
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      background: var(--vscode-editorWidget-background);
    }
    .button-group, .actions, .filter-row, .model-actions, .domain-editor {
      display: flex;
      flex-wrap: wrap;
      gap: 8px;
      align-items: center;
    }
    .button-group button, .scope button {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
    }
    .button-group button[aria-pressed="true"] {
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      border-color: var(--vscode-button-background);
    }
    .scope-control {
      display: grid;
      gap: 8px;
      min-width: 210px;
    }
    .scope-control label, .filter-control {
      display: grid;
      gap: 4px;
      font-size: 12px;
    }
    .filter-row {
      margin-top: 14px;
      align-items: end;
    }
    .filter-row input, .filter-row select {
      min-width: 180px;
    }
    .filter-row .search { min-width: min(320px, 100%); }
    .provider-list, .domain-list, .candidate-list {
      display: grid;
      gap: 10px;
    }
    .provider {
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      overflow: hidden;
    }
    .provider > summary {
      display: flex;
      gap: 10px;
      align-items: center;
      padding: 10px 12px;
      cursor: pointer;
      background: var(--vscode-sideBar-background);
    }
    .provider-body {
      display: grid;
      gap: 8px;
      padding: 10px;
      grid-template-columns: repeat(auto-fit, minmax(280px, 1fr));
    }
    .model-card {
      display: grid;
      gap: 10px;
      padding: 12px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 5px;
      background: var(--vscode-editor-background);
    }
    .model-card h3 { margin: 0; font-size: 14px; overflow-wrap: anywhere; }
    .model-meta { margin: 2px 0 0; color: var(--vscode-descriptionForeground); font-size: 11px; overflow-wrap: anywhere; }
    .domain-chips {
      display: flex;
      flex-wrap: wrap;
      gap: 6px;
      min-height: 24px;
    }
    .chip {
      display: inline-flex;
      gap: 6px;
      align-items: center;
      padding: 2px 7px;
      border: 1px solid var(--vscode-focusBorder);
      border-radius: 999px;
      color: var(--vscode-foreground);
      background: color-mix(in srgb, var(--vscode-focusBorder) 15%, transparent);
      font-size: 11px;
    }
    .chip button {
      min-width: 18px;
      padding: 0 2px;
      border: 0;
      color: inherit;
      background: transparent;
      font-size: 14px;
    }
    .domain-editor select { min-width: 150px; }
    .metrics {
      display: grid;
      grid-template-columns: repeat(2, minmax(0, 1fr));
      gap: 6px;
      margin: 0;
    }
    .metric {
      display: grid;
      gap: 2px;
      padding: 7px 8px;
      border-radius: 4px;
      background: var(--vscode-textCodeBlock-background);
    }
    .metric dt { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .metric dd { margin: 0; font-variant-numeric: tabular-nums; }
    .domain-group {
      border: 1px solid var(--vscode-panel-border);
      border-radius: 6px;
      overflow: hidden;
      background: var(--vscode-editor-background);
    }
    .domain-group > summary {
      display: grid;
      grid-template-columns: minmax(0, 1fr) auto;
      gap: 12px;
      align-items: center;
      padding: 11px 13px;
      cursor: pointer;
      background: var(--vscode-sideBar-background);
    }
    .domain-summary { display: flex; gap: 8px; align-items: baseline; min-width: 0; }
    .domain-summary strong { font-size: 14px; }
    .candidate-list { padding: 10px; margin: 0; list-style: none; }
    .candidate {
      display: grid;
      grid-template-columns: auto minmax(0, 1fr) auto;
      gap: 10px;
      align-items: start;
      padding: 10px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .candidate:first-child { border-color: var(--vscode-focusBorder); }
    .rank {
      display: grid;
      place-items: center;
      width: 28px;
      height: 28px;
      border-radius: 50%;
      color: var(--vscode-badge-foreground);
      background: var(--vscode-badge-background);
      font-weight: 700;
      font-variant-numeric: tabular-nums;
    }
    .candidate-copy { min-width: 0; }
    .candidate-copy strong { overflow-wrap: anywhere; }
    .candidate-copy p { margin: 3px 0 0; }
    .candidate-facts {
      display: grid;
      gap: 3px;
      justify-items: end;
      color: var(--vscode-descriptionForeground);
      font-size: 11px;
      font-variant-numeric: tabular-nums;
    }
    .candidate-facts b { color: var(--vscode-foreground); }
    .excluded {
      margin: 0 10px 10px;
      padding: 9px 10px;
      border-left: 3px solid var(--vscode-inputValidation-warningBorder);
      color: var(--vscode-descriptionForeground);
      background: var(--vscode-inputValidation-warningBackground);
    }
    .model-enable-list {
      display: grid;
      gap: 6px;
      grid-template-columns: repeat(auto-fit, minmax(230px, 1fr));
    }
    .model-enable {
      display: flex;
      gap: 8px;
      align-items: center;
      padding: 8px 9px;
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
    }
    .saved-state { color: var(--vscode-descriptionForeground); font-size: 12px; }
    @media (max-width: 680px) {
      .toolbar { align-items: stretch; flex-direction: column; }
      .candidate { grid-template-columns: auto minmax(0, 1fr); }
      .candidate-facts { grid-column: 2; justify-items: start; }
      .filter-row input, .filter-row select { width: 100%; min-width: 0; }
    }
  `];

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const section = payload.section === "capabilities" ? "capabilities" : "matrix";
    return this.renderPage(
      section === "capabilities" ? "Model Capabilities" : "Routing Matrix",
      html`
        <div class="toolbar">
          <div class="button-group" aria-label="Model settings section">
            <button aria-pressed=${section === "matrix"} @click=${() =>
              this.post({ type: "selectSection", section: "matrix" })}>Routing Matrix</button>
            <button aria-pressed=${section === "capabilities"} @click=${() =>
              this.post({ type: "selectSection", section: "capabilities" })}>Capabilities</button>
          </div>
          ${section === "matrix" ? this.renderScope(payload) : html`<span class="saved-state">Assignments save immediately</span>`}
        </div>
        ${section === "capabilities"
          ? this.renderCapabilities(payload)
          : this.renderMatrix(payload)}
      `,
    );
  }

  private renderScope(payload: Record<string, unknown>): TemplateResult {
    const targetType = payload.targetType === "workspace" ? "workspace" : "global";
    const override = typeof payload.routingEnabledOverride === "boolean"
      ? String(payload.routingEnabledOverride)
      : "inherit";
    return html`
      <div class="scope-control">
        <div class="button-group" aria-label="Routing scope">
          <button aria-pressed=${targetType === "global"} @click=${() =>
            this.post({ type: "select", targetType: "global" })}>Global</button>
          <button aria-pressed=${targetType === "workspace"} @click=${() =>
            this.post({ type: "select", targetType: "workspace" })}>Workspace</button>
        </div>
        <label>
          Routing
          <select
            aria-label="Routing enablement"
            .value=${targetType === "global" ? (override === "inherit" ? "true" : override) : override}
            @change=${(event: Event) => {
              const value = (event.target as HTMLSelectElement).value;
              this.post({
                type: "setRoutingEnabled",
                value: value === "inherit" ? null : value === "true",
              });
            }}>
            ${targetType === "workspace"
              ? html`<option value="inherit">Inherit Global</option>`
              : nothing}
            <option value="true">On</option>
            <option value="false">Off</option>
          </select>
        </label>
      </div>
    `;
  }

  private renderCapabilities(payload: Record<string, unknown>): TemplateResult {
    const models = Array.isArray(payload.models) ? payload.models.filter(isRecord) : [];
    const domains = Array.isArray(payload.domainTasks)
      ? payload.domainTasks.filter((item): item is string => typeof item === "string")
      : [];
    const providers = [...new Set(models.map((model) =>
      typeof model.providerName === "string" ? model.providerName : String(model.vendor ?? "Unknown")))];
    const text = this.filterText.trim().toLowerCase();
    const visible = models.filter((model) => {
      const vendor = typeof model.vendor === "string" ? model.vendor : "";
      const providerName = typeof model.providerName === "string" ? model.providerName : vendor;
      const name = String(model.name ?? model.id ?? "");
      const id = String(model.id ?? "");
      const assigned = Array.isArray(model.domains) ? model.domains.filter(isString) : [];
      return (!this.capabilityProvider || providerName === this.capabilityProvider)
        && (!this.capabilityDomain || assigned.includes(this.capabilityDomain))
        && (!text || `${name} ${id} ${vendor}`.toLowerCase().includes(text));
    });
    const inventoryStatus = String(payload.inventoryStatus ?? "Unavailable");

    return html`
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Assign model domains</h2>
            <p class="muted">Capability assignments describe a model's intended domains. Adding or removing one is saved immediately.</p>
          </div>
          <span class="saved-state">${inventoryStatus}</span>
        </div>
        <div class="filter-row" role="search" aria-label="Filter model capabilities">
          <label class="filter-control search">
            Search models
            <input
              type="search"
              placeholder="Name, ID, or provider"
              .value=${this.filterText}
              @input=${(event: Event) => {
                this.filterText = (event.target as HTMLInputElement).value;
              }}>
          </label>
          <label class="filter-control">
            Provider
            <select @change=${(event: Event) => {
              this.capabilityProvider = (event.target as HTMLSelectElement).value;
            }}>
              <option value="">All providers</option>
              ${providers.map((provider) => html`<option
                value=${provider}
                ?selected=${provider === this.capabilityProvider}>${provider}</option>`)}
            </select>
          </label>
          <label class="filter-control">
            Assigned domain
            <select @change=${(event: Event) => {
              this.capabilityDomain = (event.target as HTMLSelectElement).value;
            }}>
              <option value="">All domains</option>
              ${domains.map((domain) => html`<option
                value=${domain}
                ?selected=${domain === this.capabilityDomain}>${domain}</option>`)}
            </select>
          </label>
        </div>
        <div class="actions aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh inventory</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "openCapabilityImport" })}>Import or export</aro-action-button>
        </div>
      </aro-card>

      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Models</h2>
            <p class="muted">${visible.length} of ${models.length} model${models.length === 1 ? "" : "s"} shown.</p>
          </div>
        </div>
        ${visible.length
          ? html`<div class="provider-list">${this.renderCapabilityProviders(visible, domains)}</div>`
          : html`<aro-empty-state
            heading=${models.length ? "No models match these filters" : "No models available"}
            state="empty">
            ${models.length
              ? "Clear a filter to show more models."
              : "Refresh live model inventory after signing in to a provider."}
          </aro-empty-state>`}
      </aro-card>
    `;
  }

  private renderCapabilityProviders(
    models: Record<string, unknown>[],
    domains: string[],
  ): TemplateResult {
    const grouped = new Map<string, Record<string, unknown>[]>();
    for (const model of models) {
      const provider = typeof model.providerName === "string"
        ? model.providerName
        : String(model.vendor ?? "Unknown");
      grouped.set(provider, [...(grouped.get(provider) ?? []), model]);
    }
    return html`${[...grouped.entries()].map(([provider, providerModels]) => html`
      <details class="provider" open>
        <summary>
          <strong>${provider}</strong>
          <span class="muted">${providerModels.length} model${providerModels.length === 1 ? "" : "s"}</span>
        </summary>
        <div class="provider-body">${providerModels.map((model) =>
          this.renderCapabilityModel(model, domains))}</div>
      </details>
    `)}`;
  }

  private renderCapabilityModel(
    model: Record<string, unknown>,
    domains: string[],
  ): TemplateResult {
    const vendor = String(model.vendor ?? "");
    const id = String(model.id ?? "");
    const name = String(model.name ?? id);
    const assigned = Array.isArray(model.domains) ? model.domains.filter(isString) : [];
    const available = model.available === true;
    const availableDomains = domains.filter((domain) => !assigned.includes(domain));
    return html`
      <article class="model-card">
        <div>
          <h3>${name}</h3>
          <p class="model-meta">${vendor} · ${id}${available ? "" : " · Saved assignment, currently unavailable"}</p>
        </div>
        <div class="domain-chips">
          ${assigned.length
            ? assigned.map((domain) => html`
              <span class="chip">
                ${domain}
                <button
                  aria-label=${`Remove ${domain} from ${name}`}
                  title=${`Remove ${domain}`}
                  @click=${() => this.post({
                    type: "removeModelDomain",
                    vendor,
                    id,
                    domain,
                  })}>×</button>
              </span>`)
            : html`<span class="muted">No domain assignments</span>`}
        </div>
        <div class="domain-editor">
          <select
            aria-label=${`Add a domain to ${name}`}
            ?disabled=${!available || availableDomains.length === 0}>
            ${availableDomains.map((domain) => html`<option value=${domain}>${domain}</option>`)}
          </select>
          <aro-action-button
            variant="secondary"
            ?disabled=${!available || availableDomains.length === 0}
            @click=${(event: Event) => {
              const editor = (event.currentTarget as HTMLElement).parentElement;
              const select = editor?.querySelector("select") as HTMLSelectElement | null;
              if (select?.value) this.post({
                type: "addModelDomain",
                vendor,
                id,
                domain: select.value,
              });
            }}>Add domain</aro-action-button>
        </div>
        <dl class="metrics">
          <div class="metric"><dt>Input / 1M</dt><dd>${formatCost(model.inputCost)}</dd></div>
          <div class="metric"><dt>Output / 1M</dt><dd>${formatCost(model.outputCost)}</dd></div>
        </dl>
      </article>
    `;
  }

  private renderMatrix(payload: Record<string, unknown>): TemplateResult {
    const domains = Array.isArray(payload.domains) ? payload.domains.filter(isRecord) : [];
    const models = Array.isArray(payload.models) ? payload.models.filter(isRecord) : [];
    const targetType = payload.targetType === "workspace" ? "workspace" : "global";
    const dirty = payload.draftDirty === true;
    const inventoryStatus = String(payload.inventoryStatus ?? "Unavailable");
    const text = this.filterText.trim().toLowerCase();
    const visibleDomains = domains.filter((domain) => {
      if (!text) return true;
      const candidates = Array.isArray(domain.candidates)
        ? domain.candidates.filter(isRecord)
        : [];
      return String(domain.domain ?? "").toLowerCase().includes(text)
        || candidates.some((candidate) =>
          `${String(candidate.name ?? "")} ${String(candidate.id ?? "")} ${String(candidate.vendor ?? "")}`
            .toLowerCase().includes(text));
    });
    return html`
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>How Aro chooses a model</h2>
            <p class="muted">Aro ranks all enabled models for each task domain using confirmed quality, benchmark evidence, configured tie-breaks, and credits.</p>
          </div>
          <span class="saved-state">${inventoryStatus} · ${models.length} model${models.length === 1 ? "" : "s"}</span>
        </div>
        ${targetType === "workspace"
          ? html`<aro-status-notice tone="info">Workspace settings inherit Global unless you override them here.</aro-status-notice>`
          : nothing}
        <div class="filter-row">
          <label class="filter-control search">
            Search domains or models
            <input
              type="search"
              placeholder="Code, provider, or model"
              .value=${this.filterText}
              @input=${(event: Event) => {
                this.filterText = (event.target as HTMLInputElement).value;
              }}>
          </label>
        </div>
        <div class="actions aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh state</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "refreshInventory" })}>Refresh inventory</aro-action-button>
          <aro-action-button @click=${() => this.post({ type: "save" })}
            ?disabled=${!dirty}>Save</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "reset" })} ?disabled=${!dirty}>Reset</aro-action-button>
          <span class="saved-state">${dirty ? "Unsaved changes" : "Saved"}</span>
        </div>
      </aro-card>

      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Domain rankings</h2>
            <p class="muted">${visibleDomains.length} of ${domains.length} domains shown.</p>
          </div>
        </div>
        <div class="domain-list">${visibleDomains.map((domain) =>
          this.renderDomain(domain))}</div>
      </aro-card>

      <aro-card>
        <h2>Model enablement</h2>
        <p class="muted">Disabled models remain visible in inventory but cannot be selected by Aro.</p>
        <div class="model-enable-list">${models.map((model) => html`
          <label class="model-enable">
            <input
              type="checkbox"
              .checked=${model.enabled === true}
              ?disabled=${model.editable === false}
              @change=${(event: Event) => this.post({
                type: "setModelEnabled",
                id: String(model.id ?? ""),
                vendor: String(model.vendor ?? ""),
                enabled: (event.target as HTMLInputElement).checked,
              })}>
            <span><strong>${String(model.name ?? model.id ?? "Unknown model")}</strong><br><small>${String(model.vendor ?? "")}</small></span>
          </label>`)}
        </div>
      </aro-card>
    `;
  }

  private renderDomain(domain: Record<string, unknown>): TemplateResult {
    const candidates = Array.isArray(domain.candidates)
      ? domain.candidates.filter(isRecord)
      : [];
    const excluded = Array.isArray(domain.excluded)
      ? domain.excluded.filter(isRecord)
      : [];
    const label = String(domain.domain ?? "Unknown");
    const top = candidates[0];
    return html`
      <details class="domain-group">
        <summary>
          <span class="domain-summary">
            <strong>${label}</strong>
            <span class="muted">${candidates.length} eligible</span>
          </span>
          <span class="saved-state">${top
            ? `Top: ${String(top.name ?? top.id ?? "Unknown")}`
            : "No eligible model"}</span>
        </summary>
        ${candidates.length
          ? html`<ol class="candidate-list">${candidates.map((candidate, index) =>
            this.renderCandidate(candidate, index))}</ol>`
          : html`<aro-empty-state heading="No eligible model" state="empty">
            ${String(domain.reason ?? "Selected Chat remains available as the non-matrix fallback.")}
          </aro-empty-state>`}
        ${excluded.length
          ? html`<p class="excluded">${excluded.length} model${excluded.length === 1 ? "" : "s"} automatically excluded by recent quality evidence.</p>`
          : nothing}
      </details>
    `;
  }

  private renderCandidate(candidate: Record<string, unknown>, index: number): TemplateResult {
    const name = String(candidate.name ?? candidate.id ?? "Unknown model");
    const vendor = String(candidate.vendor ?? "Unknown provider");
    const rank = typeof candidate.rank === "number" ? candidate.rank : index + 1;
    const rankReason = rankReasonLabel(candidate.rankReason);
    const score = typeof candidate.qualityScore === "number"
      ? candidate.qualityScore
      : null;
    return html`
      <li class="candidate">
        <span class="rank" aria-label=${`Rank ${rank}`}>${rank}</span>
        <div class="candidate-copy">
          <strong>${name}</strong>
          <p class="muted">${vendor} · ${rankReason}</p>
          <p class="muted">${String(candidate.evidenceState ?? "No comparable quality evidence")}</p>
        </div>
        <div class="candidate-facts">
          <span><b>${score === null ? "—" : `${score}/100`}</b> fit</span>
          <span>${formatCost(candidate.inputCost)} input / 1M</span>
          <span>${formatCost(candidate.outputCost)} output / 1M</span>
        </div>
      </li>
    `;
  }
}

function isString(value: unknown): value is string {
  return typeof value === "string";
}

function formatCost(value: unknown): string {
  return typeof value === "number" && Number.isFinite(value) ? String(value) : "—";
}

function rankReasonLabel(value: unknown): string {
  const reason = String(value ?? "");
  return ({
    "learned-complexity": "Confirmed quality for similar complexity",
    "learned-domain": "Confirmed domain quality",
    evidence: "Benchmark evidence",
    configured: "Configured tie-break",
    credits: "Automatic · lowest credits",
  } as Record<string, string>)[reason] ?? "Automatic ranking";
}
