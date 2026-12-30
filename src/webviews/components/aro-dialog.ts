import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-dialog")
export class AroDialog extends LitElement {
  @property({ type: String }) label = "Dialog";

  static override styles = css`
    :host {
      position: fixed;
      z-index: 20;
      inset: 0;
      display: grid;
      place-items: center;
      box-sizing: border-box;
      padding: 20px;
      background: color-mix(in srgb, var(--vscode-editor-background) 55%, transparent);
    }
    section {
      box-sizing: border-box;
      width: min(var(--aro-dialog-width, 560px), 100%);
      max-width: 100%;
      max-height: calc(100vh - 40px);
      max-height: calc(100dvh - 40px);
      overflow: auto;
      border: 1px solid var(--vscode-widget-border);
      border-radius: var(--aro-radius-panel, 6px);
      background: var(--vscode-editor-background);
      box-shadow: 0 12px 32px color-mix(in srgb, var(--vscode-widget-shadow) 25%, transparent);
    }
    @media (max-width: 440px) {
      :host { padding: 10px; }
      section { max-height: calc(100dvh - 20px); }
    }
  `;

  protected override render(): TemplateResult {
    return html`<section role="dialog" aria-modal="true" aria-label=${this.label}><slot></slot></section>`;
  }
}
