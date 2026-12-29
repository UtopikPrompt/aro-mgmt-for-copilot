import "../components";
import { LitElement, css, html, type TemplateResult } from "lit";
import { property, state } from "lit/decorators.js";
import type { HostToWebviewMessage, PageId, WebviewToHostMessage } from "../messages";

document.documentElement.dataset.aroBundleLoaded = "true";

declare function acquireVsCodeApi(): {
  postMessage(message: WebviewToHostMessage): void;
};

export interface AroPageState {
  readonly title: string;
  readonly payload: unknown;
  readonly loading: boolean;
  readonly error: string | null;
}

export abstract class AroLitPage extends LitElement {
  @property({ attribute: false })
  state: AroPageState = { title: "Aro", payload: null, loading: false, error: null };

  @state()
  protected localPayload: unknown = null;

  protected abstract readonly pageId: PageId;
  private readonly vscode = acquireVsCodeApi();

  protected post(message: WebviewToHostMessage): void {
    this.vscode.postMessage(message);
  }

  override connectedCallback(): void {
    super.connectedCallback();
    window.addEventListener("message", this.receiveHostMessage);
    queueMicrotask(() => this.post({ type: "refresh", page: this.pageId }));
  }

  override disconnectedCallback(): void {
    window.removeEventListener("message", this.receiveHostMessage);
    super.disconnectedCallback();
  }

  private readonly receiveHostMessage = (event: MessageEvent<unknown>): void => {
    if (!isHostToWebviewMessage(event.data) || event.data.page !== this.pageId) return;
    if (event.data.type === "loading") {
      this.state = { ...this.state, loading: true, error: null };
    } else if (event.data.type === "error") {
      this.state = { ...this.state, loading: false, error: event.data.message };
    } else {
      this.localPayload = event.data.payload;
      this.state = { ...this.state, payload: event.data.payload, loading: false, error: null };
    }
  };

  protected renderPage(
    title: string,
    content: TemplateResult,
  ): TemplateResult {
    return html`
      <aro-page>
        <aro-page-header heading="${title}"></aro-page-header>
        ${this.state.loading
          ? html`<aro-empty-state heading="Loading" state="loading"></aro-empty-state>`
          : this.state.error
            ? html`<aro-status-notice tone="error" detail="${this.state.error}">${this.state.error}</aro-status-notice>`
            : content}
      </aro-page>
    `;
  }

  protected refresh(): void {
    this.post({ type: "refresh", page: this.pageId });
  }

  static override styles = css`:host { display: block; }`;
}

export function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function isHostToWebviewMessage(value: unknown): value is HostToWebviewMessage {
  if (!isRecord(value) || typeof value.type !== "string" || typeof value.page !== "string") return false;
  if (value.type === "state") return "payload" in value;
  if (value.type === "error") return typeof value.message === "string";
  return value.type === "loading";
}
