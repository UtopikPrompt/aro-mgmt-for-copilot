import { customElement } from "lit/decorators.js";
import { css, html, type TemplateResult } from "lit";
import { AroLitPage, isRecord, pageStyles } from "./shared";

@customElement("aro-judge-metrics-page")
export class AroJudgeMetricsPage extends AroLitPage {
  protected readonly pageId = "judge-metrics" as const;
  static override styles = [pageStyles, css`
    .model-chart { display: grid; gap: 14px; padding: 14px; border: 1px solid var(--vscode-panel-border); border-radius: 6px; background: var(--vscode-editor-background); }
    .model-chart-label { display: flex; align-items: baseline; justify-content: space-between; gap: 12px; margin-bottom: 5px; }
    .model-chart-label strong { overflow-wrap: anywhere; }
    .model-chart-label span { color: var(--vscode-descriptionForeground); font-size: 11px; }
    .verdict-bar { display: flex; min-height: 22px; overflow: hidden; border-radius: 3px; background: var(--vscode-input-background); }
    .verdict-bar span { min-width: 0; }
    .verdict-bar .approved { background: var(--vscode-charts-green); }
    .verdict-bar .needs_revision { background: var(--vscode-charts-orange); }
    .verdict-bar .needs_input { background: var(--vscode-charts-blue); }
    .verdict-bar .rejected { background: var(--vscode-charts-red); }
    .verdict-counts { display: flex; flex-wrap: wrap; gap: 5px 12px; margin-top: 5px; font-size: 11px; }
    .verdict-counts span { display: inline-flex; align-items: center; gap: 4px; background: transparent; }
    .verdict-counts span::before { width: 7px; height: 7px; border-radius: 50%; content: ""; background: currentColor; }
    .verdict-counts .approved { color: var(--vscode-charts-green); }
    .verdict-counts .needs_revision { color: var(--vscode-charts-orange); }
    .verdict-counts .needs_input { color: var(--vscode-charts-blue); }
    .verdict-counts .rejected { color: var(--vscode-charts-red); }
    @media (max-width: 760px) {
      .model-chart-label { align-items: flex-start; flex-direction: column; gap: 2px; }
      .verdict-counts { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); }
    }
  `];

  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    const verdictCount = typeof payload.verdictCount === "number" ? payload.verdictCount : 0;
    const sampleCount = typeof payload.sampleCount === "number" ? payload.sampleCount : 0;
    const topModels = Array.isArray(payload.topModels)
      ? payload.topModels.filter(isRecord)
      : [];
    const verdicts = Array.isArray(payload.verdicts)
      ? payload.verdicts.filter(isRecord)
      : [];
    const verdictLabels: Record<string, string> = {
      approved: "Approved",
      needs_revision: "Needs revision",
      needs_input: "Needs input",
      rejected: "Rejected",
    };
    const verdictTotal = (key: string) => verdicts.filter((verdict) => verdict.verdict === key).length;
    return this.renderPage("Judge Metrics", html`
      <aro-card>
        <div class="aro-section-head">
          <div>
            <h2>Evidence overview</h2>
            <p class="muted">${verdictCount} Judge result${verdictCount === 1 ? "" : "s"} recorded across ${sampleCount} model comparison sample${sampleCount === 1 ? "" : "s"}.</p>
          </div>
          <aro-action-button @click=${this.refresh}>Refresh metrics</aro-action-button>
        </div>
        <div class="aro-summary-grid">
          <div class="aro-summary-card"><span>Total results</span><strong>${verdictCount}</strong></div>
          <div class="aro-summary-card approved"><span>Approved</span><strong>${verdictTotal("approved")}</strong></div>
          <div class="aro-summary-card revision"><span>Needs revision</span><strong>${verdictTotal("needs_revision")}</strong></div>
          <div class="aro-summary-card rejected"><span>Rejected</span><strong>${verdictTotal("rejected")}</strong></div>
          <div class="aro-summary-card input"><span>Needs input</span><strong>${verdictTotal("needs_input")}</strong></div>
        </div>
      </aro-card>
      <aro-card>
        <h2>Verdict Results by Top Models</h2>
        <p class="muted">Models are ranked by verdict sample count. Up to five attributed models are shown.</p>
        ${topModels.length
          ? html`<div class="model-chart">
              ${topModels.map((model) => {
                  const byVerdict = isRecord(model.byVerdict) ? model.byVerdict : {};
                  const count = (key: string) => typeof byVerdict[key] === "number" ? byVerdict[key] : 0;
                  const modelSamples = typeof model.sampleCount === "number" ? model.sampleCount : 0;
                  const width = (value: number) => modelSamples > 0 ? `${value / modelSamples * 100}%` : "0%";
                  return html`<div class="model-chart-row">
                    <div class="model-chart-label">
                      <strong>${typeof model.label === "string" ? model.label : "Unknown"}</strong>
                      <span>${modelSamples} sample${modelSamples === 1 ? "" : "s"}</span>
                    </div>
                    <div class="verdict-bar" role="img" aria-label=${`${count("approved")} approved, ${count("needs_revision")} needs revision, ${count("needs_input")} needs input, ${count("rejected")} rejected`}>
                      <span class="approved" style=${`width:${width(count("approved"))}`}></span>
                      <span class="needs_revision" style=${`width:${width(count("needs_revision"))}`}></span>
                      <span class="needs_input" style=${`width:${width(count("needs_input"))}`}></span>
                      <span class="rejected" style=${`width:${width(count("rejected"))}`}></span>
                    </div>
                    <div class="verdict-counts">
                      <span class="approved">Approved ${count("approved")}</span>
                      <span class="needs_revision">Needs revision ${count("needs_revision")}</span>
                      <span class="needs_input">Needs input ${count("needs_input")}</span>
                      <span class="rejected">Rejected ${count("rejected")}</span>
                    </div>
                  </div>`;
                })}
            </div>`
          : html`<aro-empty-state heading="No model comparisons yet" state="empty">
              Complete more routed tasks and record Judge outcomes to compare models.
            </aro-empty-state>`}
      </aro-card>
      <aro-card>
        <h2>Recent Judge results</h2>
        ${verdicts.length
          ? html`<aro-data-table>
              <table aria-label="Recent Judge verdicts">
                <thead><tr><th scope="col">Result</th><th scope="col">Judge</th><th scope="col">Agent</th><th scope="col">Domain</th><th scope="col">Model</th><th scope="col">Recorded</th></tr></thead>
                <tbody>${verdicts.slice(0, 20).map((verdict) => {
                  const result = typeof verdict.verdict === "string"
                    ? verdictLabels[verdict.verdict] ?? "Result unavailable"
                    : "Result unavailable";
                  const judge = typeof verdict.judgeName === "string"
                    ? verdict.judgeName
                    : typeof verdict.judgeId === "string" ? verdict.judgeId : "Unknown";
                  const agent = typeof verdict.judgedAgentName === "string"
                    ? verdict.judgedAgentName
                    : typeof verdict.judgedAgentId === "string" ? verdict.judgedAgentId : "Unknown";
                  const model = typeof verdict.requestedModelVerifiedId === "string"
                    ? verdict.requestedModelVerifiedId
                    : typeof verdict.resolvedModelId === "string"
                      ? verdict.resolvedModelId
                      : typeof verdict.requestedModelId === "string"
                        ? `${verdict.requestedModelId} (unverified)`
                        : "Unknown";
                  const timestamp = typeof verdict.timestamp === "string" || typeof verdict.timestamp === "number"
                    ? String(verdict.timestamp)
                    : "Unknown";
                  return html`<tr>
                    <td><aro-badge>${result}</aro-badge></td>
                    <td>${judge}</td>
                    <td>${agent}</td>
                    <td>${typeof verdict.domain === "string" ? verdict.domain : "Unknown"}</td>
                    <td>${model}</td>
                    <td><small>${timestamp}</small></td>
                  </tr>`;
                })}</tbody>
              </table>
            </aro-data-table>`
          : html`<p>No Judge results have been recorded. Start an Aro task and have its work reviewed to build evidence.</p>`}
      </aro-card>
    `);
  }
}
