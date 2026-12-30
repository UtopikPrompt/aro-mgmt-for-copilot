import { css, html, type TemplateResult } from "lit";
import { customElement } from "lit/decorators.js";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-regression-runner-page")
export class AroRegressionRunnerPage extends AroLitPage {
  protected readonly pageId = "regression-runner" as const;

  static override styles = [pageStyles, css`
    .scenarios, .batches { display: grid; gap: 8px; }
    .scenario, .batch {
      border: 1px solid var(--vscode-widget-border);
      border-radius: 4px;
      padding: 9px;
    }
    .batch-actions { display: flex; flex-wrap: wrap; gap: 6px; margin-top: 8px; }
    .muted { color: var(--vscode-descriptionForeground); }
    .preflight { display: grid; gap: 7px; margin: 10px 0; }
    .preflight label { display: flex; align-items: flex-start; gap: 8px; }
  `];

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const status = isRecord(payload.status) ? payload.status : {};
    const catalog = isRecord(payload.catalog) ? payload.catalog : {};
    const entries = Array.isArray(catalog.entries) ? catalog.entries.filter(isRecord) : [];
    const batches = Array.isArray(status.batches) ? status.batches.filter(isRecord) : [];
    const runs = Array.isArray(status.runs) ? status.runs.filter(isRecord) : [];

    return this.renderPage("Development Regression Runner", html`
      <aro-status-notice tone="attention" detail="Development-only surface">
        Runs use the prepared development extension host and may require Aro Chat completion.
      </aro-status-notice>
      <aro-card>
        <h2>Regression scenarios</h2>
        <div class="scenarios">
          ${entries.length
            ? entries.map((entry) => html`
                <label class="scenario">
                  <input type="checkbox" class="scenario-check" value=${String(entry.id ?? "")} checked>
                  <strong>${entry.title ?? entry.id}</strong>
                  ${entry.prompt ? html`<div class="muted">${entry.prompt}</div>` : null}
                </label>`)
            : html`<p>No executable scenarios are loaded.</p>`}
        </div>
        <fieldset class="preflight">
          <legend>Execution preflight confirmations</legend>
          <label>
            <input id="preflight-confirmed" type="checkbox">
            I confirm that this run may execute.
          </label>
          <label>
            <input id="preflight-worktree" type="checkbox">
            The repository worktree and any session worktree will be preserved.
          </label>
          <label>
            <input id="preflight-profile" type="checkbox">
            This run uses the isolated development profile.
          </label>
        </fieldset>
        <div class="aro-actions">
          <label>
            On failure
            <select id="on-fail-policy">
              <option value="stopAfterThree">Stop after three failures</option>
              <option value="stop">Stop on first failure</option>
              <option value="continue">Continue</option>
            </select>
          </label>
          <aro-action-button @click=${this.startBatch} ?disabled=${entries.length === 0}>
            Start run
          </aro-action-button>
          <aro-action-button variant="secondary" @click=${this.refresh}>Refresh</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({ type: "resetState" })}>
            Reset local state
          </aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Run history</h2>
        ${batches.length
          ? html`<div class="batches">${batches.map((batch) => this.renderBatch(batch, runs))}</div>`
          : html`<p class="muted">No regression runs yet.</p>`}
      </aro-card>
    `);
  }

  private renderBatch(batch: Record<string, unknown>, runs: Record<string, unknown>[]): TemplateResult {
    const id = typeof batch.id === "string" ? batch.id : "";
    const state = typeof batch.state === "string" ? batch.state : "UNKNOWN";
    const batchRuns = runs.filter((run) => run.batchId === id);
    return html`
      <div class="batch">
        <strong>${id}</strong>
        <span class="muted"> · ${state} · ${batchRuns.length} scenario run(s)</span>
        <div class="batch-actions">
          <aro-action-button @click=${() => this.post({
            type: "continueBatch", batchId: id, onFailPolicy: this.onFailPolicy(),
            preflight: this.preflight(),
          })}>Continue</aro-action-button>
          <aro-action-button variant="secondary" @click=${() => this.post({
            type: "rerunBatch", batchId: id, onFailPolicy: this.onFailPolicy(),
            preflight: this.preflight(),
          })}>Rerun</aro-action-button>
          <aro-action-button variant="secondary" @click=${() =>
            this.post({ type: "deleteBatch", batchId: id })}>Delete</aro-action-button>
        </div>
      </div>
    `;
  }

  private startBatch(): void {
    const catalogIds = [...this.shadowRoot?.querySelectorAll<HTMLInputElement>(".scenario-check:checked") ?? []]
      .map((input) => input.value);
    if (!catalogIds.length) return;
    this.post({
      type: "startBatch",
      catalogIds,
      onFailPolicy: this.onFailPolicy(),
      preflight: this.preflight(),
    });
  }

  private preflight() {
    return {
      confirmed: this.shadowRoot?.querySelector<HTMLInputElement>("#preflight-confirmed")?.checked === true,
      worktreePreserved: this.shadowRoot?.querySelector<HTMLInputElement>("#preflight-worktree")?.checked === true,
      profileIsolated: this.shadowRoot?.querySelector<HTMLInputElement>("#preflight-profile")?.checked === true,
    };
  }

  private onFailPolicy(): string {
    return this.shadowRoot?.querySelector<HTMLSelectElement>("#on-fail-policy")?.value
      ?? "stopAfterThree";
  }
}
