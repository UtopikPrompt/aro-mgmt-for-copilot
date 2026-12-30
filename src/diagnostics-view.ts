import * as path from "node:path";
import {
  replaceAroWorkbenchMessageListener,
  showAroWorkbench,
  switchAroWorkbenchPage,
} from "./host/panels";

type Incident = Record<string, unknown>;

function isIncident(value: unknown): value is Incident {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function sanitizeForMarkdown(text: unknown): string {
  if (!text) return "";
  return String(text)
    .replaceAll(/[`\\*_[\]()#+=\-.|~!]/g, "\\$&")
    .replaceAll(/```/g, "\\`\\`\\`");
}

export function redactSensitiveData(text: unknown): string {
  if (!text) return "";
  let result = String(text);
  result = result.replaceAll(
    /(?:secret|token|password|api[_-]?key|credential|auth|key)\s*[:=]\s*[^\s,;\n]*/gi,
    "[REDACTED]",
  );
  result = result.replaceAll(/\/[a-z0-9_/-]+\/(?:src|lib|dist|test)/gi, "[REDACTED_PATH]");
  result = result.replaceAll(/C:\\[^:\s]+\\/gi, "[REDACTED_PATH]");
  result = result.replaceAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.{1}[a-z]{2,}/gi, "[REDACTED_EMAIL]");
  result = result.replaceAll(/(?:by|from|user|author):\s*[A-Z][a-z]+\s+[A-Z][a-z]+/g, "$& [REDACTED_PERSON]");
  return result;
}

export function formatTimestamp(timestamp: unknown): string {
  if (!timestamp) return "Unknown";
  try {
    return new Date(String(timestamp)).toISOString();
  } catch {
    return String(timestamp);
  }
}

export function createIssueDraft(incidents: unknown): string {
  if (!Array.isArray(incidents) || incidents.length === 0) {
    return "# Aro Diagnostics\n\nNo incidents found.";
  }
  const sections = incidents.map((value) => {
    const incident: Incident = isIncident(value)
      ? value
      : {};
    const lines = [
      `## ${sanitizeForMarkdown(String(incident.category ?? "Unknown"))}`,
      `- Status: ${sanitizeForMarkdown(String(incident.status ?? "Unknown"))}`,
    ];
    for (const [label, key] of [
      ["Timestamp", "timestamp"],
      ["Summary", "summary"],
      ["Expected", "expected"],
      ["Observed", "observed"],
      ["Evidence", "evidence"],
      ["Fix", "suggestedFix"],
    ] as const) {
      const detail = incident[key];
      if (detail) lines.push(`- ${label}: ${sanitizeForMarkdown(String(detail))}`);
    }
    return lines.join("\n");
  });
  return `# Aro Diagnostics\n\n${sections.join("\n\n---\n\n")}`;
}

export function createDiagnosticsView({ vscode }: { vscode: typeof import("vscode") }) {
  let panel: import("vscode").WebviewPanel | null = null;
  let currentIncidents: unknown[] = [];
  function render(): void {
    if (!panel) return;
    void panel.webview.postMessage({
      type: "state",
      page: "diagnostics",
      payload: { incidents: currentIncidents },
    });
  }
  async function show(incidents: unknown[] = []): Promise<void> {
    const extensionUri = vscode.Uri.file(path.join(__dirname, ".."));
    currentIncidents = incidents;
    if (panel) {
      switchAroWorkbenchPage(panel, extensionUri, "diagnostics", "Diagnostics");
      panel.reveal(vscode.ViewColumn.Active);
      render();
      return;
    }
    panel = showAroWorkbench({
      vscode,
      extensionUri,
      page: "diagnostics",
      title: "Diagnostics",
    });
    panel.onDidDispose(() => { panel = null; });
    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) return;
      if (message.type === "copyDiagnostics") {
        const text = currentIncidents.map((value) => {
          const incident: Incident = isIncident(value) ? value : {};
          return [
            `[${String(incident.category ?? "Unknown")}] ${String(incident.status ?? "Unknown")}`,
            incident.summary ? `Summary: ${String(incident.summary)}` : "",
            incident.expected ? `Expected: ${String(incident.expected)}` : "",
            incident.observed ? `Observed: ${String(incident.observed)}` : "",
            incident.evidence ? `Evidence: ${redactSensitiveData(incident.evidence)}` : "",
            incident.suggestedFix ? `Fix: ${String(incident.suggestedFix)}` : "",
          ].filter(Boolean).join("\n");
        }).join("\n\n");
        await vscode.env.clipboard.writeText(text);
        await vscode.window.showInformationMessage("Diagnostics copied to clipboard.");
      } else if (message.type === "copyDraft") {
        await vscode.env.clipboard.writeText(createIssueDraft(currentIncidents));
        await vscode.window.showInformationMessage("Issue draft copied to clipboard.");
      } else if (message.type === "openDraft") {
        const draft = createIssueDraft(currentIncidents);
        await vscode.env.openExternal(vscode.Uri.parse(
          `https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/new?body=${encodeURIComponent(draft)}`,
        ));
      }
    });
    render();
  }
  return { show };
}
