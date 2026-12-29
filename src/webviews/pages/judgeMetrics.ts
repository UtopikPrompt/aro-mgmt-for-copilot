import { customElement } from "lit/decorators.js";
import { html, type TemplateResult } from "lit";
import { AroLitPage, isRecord } from "./shared";

@customElement("aro-judge-metrics-page")
export class AroJudgeMetricsPage extends AroLitPage {
  protected readonly pageId = "judge-metrics" as const;
  override render(): TemplateResult {
    const payload = isRecord(this.state.payload) ? this.state.payload : {};
    return this.renderPage("Judge Metrics", html`
      <aro-card>
        ${Object.keys(payload).length
          ? html`<aro-data-table><pre>${JSON.stringify(payload, null, 2)}</pre></aro-data-table>`
          : html`<aro-empty-state heading="No Judge evidence" state="empty"></aro-empty-state>`}
      </aro-card>
    `);
  }
}
