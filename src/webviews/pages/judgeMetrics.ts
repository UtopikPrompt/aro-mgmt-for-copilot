import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-judge-metrics-page")
export class AroJudgeMetricsPage extends AroLitPage {
  protected readonly pageId = "judge-metrics" as const;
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
    return this.renderPage("Judge Metrics", html`
      <aro-card>
        <p>Review Judge outcomes and compare model performance across recorded task samples.</p>
        <div class="aro-actions">
          <aro-action-button @click=${this.refresh}>Refresh metrics</aro-action-button>
        </div>
      </aro-card>
      <aro-card>
        <h2>Evidence summary</h2>
        <aro-data-table>
          <table aria-label="Judge evidence summary">
            <tbody>
              <tr><th scope="row">Recorded Judge verdicts</th><td>${verdictCount}</td></tr>
              <tr><th scope="row">Model comparison samples</th><td>${sampleCount}</td></tr>
              <tr><th scope="row">Models compared</th><td>${topModels.length}</td></tr>
            </tbody>
          </table>
        </aro-data-table>
      </aro-card>
      <aro-card>
        <h2>Model comparisons</h2>
        ${topModels.length
          ? html`<aro-data-table>
              <table aria-label="Model Judge comparisons">
                <thead><tr><th scope="col">Model</th><th scope="col">Samples</th><th scope="col">Approved</th><th scope="col">Needs revision</th><th scope="col">Needs input</th><th scope="col">Rejected</th></tr></thead>
                <tbody>${topModels.map((model) => {
                  const byVerdict = isRecord(model.byVerdict) ? model.byVerdict : {};
                  const count = (key: string) => typeof byVerdict[key] === "number" ? byVerdict[key] : 0;
                  return html`<tr>
                    <td><strong>${typeof model.label === "string" ? model.label : "Unknown"}</strong></td>
                    <td>${typeof model.sampleCount === "number" ? model.sampleCount : 0}</td>
                    <td>${count("approved")}</td>
                    <td>${count("needs_revision")}</td>
                    <td>${count("needs_input")}</td>
                    <td>${count("rejected")}</td>
                  </tr>`;
                })}</tbody>
              </table>
            </aro-data-table>`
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
