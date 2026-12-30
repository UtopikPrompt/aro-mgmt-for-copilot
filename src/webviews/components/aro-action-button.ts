import { css, html, LitElement, type TemplateResult } from "lit";
import { customElement, property } from "lit/decorators.js";

@customElement("aro-action-button")
export class AroActionButton extends LitElement {
  @property({ type: String }) variant: "primary" | "secondary" = "primary";
  @property({ type: Boolean }) disabled = false;

  static override styles = css`
    :host {
      display: inline-block;
      min-width: 0;
      max-width: 100%;
      vertical-align: middle;
    }
    button {
      max-width: 100%;
      min-height: 30px;
      border: 1px solid var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-background)));
      border-radius: var(--aro-radius-control, 4px);
      padding: 6px 12px;
      cursor: pointer;
      color: var(--vscode-button-foreground);
      background: var(--vscode-button-background);
      font: inherit;
      overflow-wrap: anywhere;
      white-space: normal;
    }
    button.secondary {
      color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground);
      border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
    }
    button:hover:not(:disabled) {
      background: var(--vscode-button-hoverBackground);
    }
    button.secondary:hover:not(:disabled) {
      background: var(--vscode-button-secondaryHoverBackground);
    }
    button:disabled {
      cursor: not-allowed;
      opacity: 0.55;
    }
    button:focus-visible {
      outline: 2px solid var(--vscode-focusBorder);
      outline-offset: 2px;
    }
  `;

  protected override render(): TemplateResult {
    return html`
      <button class=${this.variant} type="button" ?disabled=${this.disabled}>
        <slot></slot>
      </button>
    `;
  }
}
