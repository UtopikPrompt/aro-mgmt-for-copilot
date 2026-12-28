const { ARO_OPERATIONS_CSS } = require("./webviewTheme");

function sanitizeForMarkdown(text) {
  if (!text) return "";
  return String(text)
    .replaceAll(/[`\\*_[\]()#+=\-.|~!]/g, "\\$&")
    .replaceAll(/```/g, "\\`\\`\\`");
}

function redactSensitiveData(text) {
  if (!text) return "";
  let result = String(text);
  
  // Redact common secret patterns
  result = result.replaceAll(
    /(?:secret|token|password|api[_-]?key|credential|auth|key)\s*[:=]\s*[^\s,;\n]*/gi,
    "[REDACTED]"
  );
  
  // Redact common path patterns
  result = result.replaceAll(/\/[a-z0-9_/-]+\/(?:src|lib|dist|test)/gi, "[REDACTED_PATH]");
  result = result.replaceAll(/C:\\[^:\s]+\\/gi, "[REDACTED_PATH]");
  
  // Redact email patterns
  result = result.replaceAll(/[a-z0-9._%+-]+@[a-z0-9.-]+\.[a-z]{2,}/gi, "[REDACTED_EMAIL]");
  
  // Redact common person identifiers
  result = result.replaceAll(/(?:by|from|user|author):\s*[A-Z][a-z]+\s+[A-Z][a-z]+/g, "$& [REDACTED_PERSON]");
  
  return result;
}

function formatTimestamp(timestamp) {
  if (!timestamp) return "Unknown";
  try {
    const date = new Date(timestamp);
    return date.toISOString();
  } catch {
    return String(timestamp);
  }
}

function createIssueDraft(incidents) {
  if (!incidents || incidents.length === 0) {
    return "";
  }

  const lines = [
    "## Diagnostic Report",
    "",
    `Generated: ${new Date().toISOString()}`,
    "",
  ];

  for (const incident of incidents) {
    lines.push(`### ${sanitizeForMarkdown(incident.category)} - ${sanitizeForMarkdown(incident.status)}`);
    lines.push("");
    
    if (incident.timestamp) {
      lines.push(`**Timestamp:** ${formatTimestamp(incident.timestamp)}`);
      lines.push("");
    }

    if (incident.summary) {
      lines.push(`**Summary:** ${sanitizeForMarkdown(incident.summary)}`);
      lines.push("");
    }

    if (incident.expected) {
      lines.push(`**Expected:** ${sanitizeForMarkdown(incident.expected)}`);
      lines.push("");
    }

    if (incident.observed) {
      lines.push(`**Observed:** ${sanitizeForMarkdown(incident.observed)}`);
      lines.push("");
    }

    if (incident.evidence) {
      lines.push(`**Evidence:**`);
      lines.push("```");
      lines.push(sanitizeForMarkdown(incident.evidence));
      lines.push("```");
      lines.push("");
    }

    if (incident.suggestedFix) {
      lines.push(`**Suggested Fix:** ${sanitizeForMarkdown(incident.suggestedFix)}`);
      lines.push("");
    }

    lines.push("---");
    lines.push("");
  }

  return lines.join("\n");
}

function createDiagnosticsView({ vscode }) {
  let panel = null;
  let currentIncidents = [];

  function getStatusColor(status) {
    if (!status) return "var(--aro-info)";
    const lower = String(status).toLowerCase();
    if (lower.includes("error") || lower.includes("failed")) return "var(--aro-error)";
    if (lower.includes("warn") || lower.includes("attention")) return "var(--aro-attention)";
    if (lower.includes("ready") || lower.includes("pass")) return "var(--aro-ready)";
    return "var(--aro-info)";
  }

  function renderIncident(incident) {
    const statusColor = getStatusColor(incident.status);
    return `
      <div class="incident-card">
        <div class="incident-header">
          <div class="incident-title">
            <span class="status-dot" style="background: ${statusColor};"></span>
            <span class="incident-status">${escapeHtml(incident.status || "Unknown")}</span>
          </div>
          <div class="incident-meta">
            ${incident.timestamp ? `<span class="incident-time">${escapeHtml(formatTimestamp(incident.timestamp))}</span>` : ""}
            ${incident.category ? `<span class="incident-category">${escapeHtml(incident.category)}</span>` : ""}
          </div>
        </div>
        
        ${incident.summary ? `
          <div class="incident-summary">
            <strong>Summary:</strong> ${escapeHtml(incident.summary)}
          </div>
        ` : ""}

        <div class="incident-details">
          ${incident.expected ? `
            <div class="detail-row">
              <span class="detail-label">Expected:</span>
              <span class="detail-value">${escapeHtml(incident.expected)}</span>
            </div>
          ` : ""}
          ${incident.observed ? `
            <div class="detail-row">
              <span class="detail-label">Observed:</span>
              <span class="detail-value">${escapeHtml(incident.observed)}</span>
            </div>
          ` : ""}
        </div>

        ${incident.evidence ? `
          <details class="incident-evidence">
            <summary>Evidence</summary>
            <pre>${escapeHtml(redactSensitiveData(incident.evidence))}</pre>
          </details>
        ` : ""}

        ${incident.suggestedFix ? `
          <div class="incident-fix">
            <strong>Suggested Fix:</strong>
            <p>${escapeHtml(incident.suggestedFix)}</p>
          </div>
        ` : ""}
      </div>
    `;
  }

  function renderTabContent(category) {
    const incidents = currentIncidents.filter(
      (inc) => !category || inc.category === category
    );

    if (incidents.length === 0) {
      return `<div class="empty-state"><p>No incidents in this category.</p></div>`;
    }

    return incidents.map((inc) => renderIncident(inc)).join("");
  }

  function getAllCategories() {
    const categories = new Set();
    for (const incident of currentIncidents) {
      if (incident.category) {
        categories.add(incident.category);
      }
    }
    return Array.from(categories).sort();
  }

  function render() {
    if (!panel) return;

    const categories = getAllCategories();
    const hasIncidents = currentIncidents.length > 0;

    let tabsHtml = "";
    if (categories.length > 0) {
      tabsHtml = `
        <div class="tab-navigation">
          <button class="tab-button active" data-category="">All Categories</button>
          ${categories.map((cat) => `
            <button class="tab-button" data-category="${escapeHtml(cat)}">
              ${escapeHtml(cat)}
            </button>
          `).join("")}
        </div>
      `;
    }

    const issueDraft = hasIncidents ? createIssueDraft(currentIncidents) : "";

    panel.webview.html = `<!doctype html>
      <html>
        <head>
          <meta charset="utf-8">
          <meta
            http-equiv="Content-Security-Policy"
            content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';"
          >
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            ${ARO_OPERATIONS_CSS}
            main { max-width: 900px; margin: auto; padding: 24px; }
            h1 { margin: 0 0 20px; font-size: 22px; }
            .diagnostics-header {
              display: flex;
              justify-content: space-between;
              align-items: center;
              margin-bottom: 24px;
              gap: 16px;
            }
            .header-actions {
              display: flex;
              gap: 8px;
              flex-wrap: wrap;
            }
            .tab-navigation {
              display: flex;
              gap: 8px;
              margin-bottom: 20px;
              flex-wrap: wrap;
              border-bottom: 1px solid var(--aro-border);
              padding-bottom: 12px;
            }
            .tab-button {
              padding: 8px 12px;
              border: 1px solid transparent;
              background: transparent;
              color: var(--aro-muted);
              cursor: pointer;
              border-radius: 3px;
              font-size: 13px;
            }
            .tab-button.active {
              color: var(--vscode-foreground);
              background: var(--aro-raised);
              border-color: var(--aro-border);
            }
            .incident-card {
              margin-bottom: 16px;
              border: 1px solid var(--aro-border);
              border-radius: 6px;
              padding: 12px;
              background: var(--aro-raised);
            }
            .incident-header {
              display: flex;
              justify-content: space-between;
              align-items: flex-start;
              margin-bottom: 12px;
              gap: 12px;
            }
            .incident-title {
              display: flex;
              align-items: center;
              gap: 8px;
              font-weight: 500;
            }
            .incident-status {
              color: var(--vscode-foreground);
            }
            .incident-meta {
              display: flex;
              gap: 12px;
              font-size: 12px;
              color: var(--aro-muted);
              text-align: right;
            }
            .incident-time, .incident-category {
              white-space: nowrap;
            }
            .incident-summary {
              margin-bottom: 12px;
              padding: 8px;
              background: var(--vscode-editor-background);
              border-radius: 3px;
              border-left: 3px solid var(--aro-info);
              color: var(--vscode-foreground);
            }
            .incident-details {
              margin-bottom: 12px;
            }
            .detail-row {
              display: grid;
              grid-template-columns: 100px 1fr;
              gap: 12px;
              margin-bottom: 8px;
              padding: 8px;
              background: var(--vscode-editor-background);
              border-radius: 3px;
              font-size: 12px;
            }
            .detail-label {
              color: var(--aro-muted);
              font-weight: 500;
            }
            .detail-value {
              color: var(--vscode-foreground);
              word-break: break-word;
            }
            .incident-evidence {
              margin-bottom: 12px;
            }
            .incident-evidence summary {
              cursor: pointer;
              padding: 6px 8px;
              color: var(--aro-muted);
              font-size: 12px;
              margin: -6px -8px 8px;
            }
            .incident-evidence pre {
              margin: 0;
              padding: 8px;
              background: var(--vscode-editor-background);
              border-radius: 3px;
              font-size: 11px;
              overflow-x: auto;
              color: var(--vscode-foreground);
            }
            .incident-fix {
              padding: 8px;
              background: var(--vscode-editor-background);
              border-left: 3px solid var(--aro-ready);
              border-radius: 3px;
              font-size: 12px;
            }
            .incident-fix strong {
              color: var(--vscode-foreground);
            }
            .incident-fix p {
              margin: 4px 0 0;
              color: var(--vscode-foreground);
            }
            .empty-state {
              text-align: center;
              padding: 40px 20px;
              color: var(--aro-muted);
            }
            .issue-draft-section {
              margin-top: 32px;
              border-top: 1px solid var(--aro-border);
              padding-top: 20px;
            }
            .issue-draft-section h2 {
              margin: 0 0 12px;
              font-size: 15px;
            }
            .draft-preview {
              background: var(--vscode-editor-background);
              border: 1px solid var(--aro-border);
              border-radius: 6px;
              padding: 12px;
              font-size: 12px;
              color: var(--vscode-foreground);
              max-height: 300px;
              overflow-y: auto;
              white-space: pre-wrap;
              word-wrap: break-word;
              margin-bottom: 12px;
            }
            .draft-actions {
              display: flex;
              gap: 8px;
            }
            button.action { padding: 6px 12px; font-size: 12px; }
            @media (max-width: 600px) {
              main { padding: 16px 12px; }
              .diagnostics-header { flex-direction: column; align-items: flex-start; }
              .detail-row { grid-template-columns: 80px 1fr; font-size: 11px; }
            }
          </style>
        </head>
        <body>
          <main>
            <div class="diagnostics-header">
              <h1>Diagnostics</h1>
              <div class="header-actions">
                <button id="copy-diagnostics" class="action">Copy Diagnostics</button>
              </div>
            </div>

            ${!hasIncidents ? `
              <div class="empty-state">
                <p>No diagnostic incidents recorded.</p>
              </div>
            ` : `
              ${tabsHtml}
              <div id="tab-content">
                ${renderTabContent("")}
              </div>

              ${issueDraft ? `
                <div class="issue-draft-section">
                  <h2>Issue Draft Preview</h2>
                  <div class="draft-preview" id="draft-preview">${escapeHtml(issueDraft)}</div>
                  <div class="draft-actions">
                    <button id="copy-draft" class="action">Copy Draft</button>
                    <button id="open-draft" class="action secondary">Open as Draft Issue</button>
                  </div>
                </div>
              ` : ""}
            `}
          </main>

          <script>
            const vscode = acquireVsCodeApi();

            document.querySelectorAll(".tab-button").forEach((btn) => {
              btn.addEventListener("click", () => {
                document.querySelectorAll(".tab-button").forEach((b) => b.classList.remove("active"));
                btn.classList.add("active");
                vscode.postMessage({ type: "selectTab", category: btn.dataset.category });
              });
            });

            document.getElementById("copy-diagnostics")?.addEventListener("click", () => {
              vscode.postMessage({ type: "copyDiagnostics" });
            });

            document.getElementById("copy-draft")?.addEventListener("click", () => {
              vscode.postMessage({ type: "copyDraft" });
            });

            document.getElementById("open-draft")?.addEventListener("click", () => {
              vscode.postMessage({ type: "openDraft" });
            });
          </script>
        </body>
      </html>`;
  }

  function escapeHtml(text) {
    return String(text || "")
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;")
      .replaceAll("'", "&#39;");
  }

  async function show(incidents = []) {
    currentIncidents = incidents;

    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      render();
      return;
    }

    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.diagnostics",
      "Diagnostics",
      vscode.ViewColumn.Active,
      { enableScripts: true }
    );

    panel.onDidDispose(() => { panel = null; });

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "selectTab") {
        const category = message.category;
        const tabContent = document.getElementById("tab-content");
        if (tabContent) {
          tabContent.innerHTML = renderTabContent(category);
        }
        return;
      }

      if (message.type === "copyDiagnostics") {
        const text = currentIncidents
          .map((inc) => [
            `[${inc.category || "Unknown"}] ${inc.status || "Unknown"}`,
            inc.summary ? `Summary: ${inc.summary}` : "",
            inc.expected ? `Expected: ${inc.expected}` : "",
            inc.observed ? `Observed: ${inc.observed}` : "",
            inc.evidence ? `Evidence: ${redactSensitiveData(inc.evidence)}` : "",
            inc.suggestedFix ? `Fix: ${inc.suggestedFix}` : "",
          ].filter(Boolean).join("\n"))
          .join("\n\n");
        await vscode.env.clipboard.writeText(text);
        await vscode.window.showInformationMessage("Diagnostics copied to clipboard.");
        return;
      }

      if (message.type === "copyDraft") {
        const draft = createIssueDraft(currentIncidents);
        await vscode.env.clipboard.writeText(draft);
        await vscode.window.showInformationMessage("Issue draft copied to clipboard.");
        return;
      }

      if (message.type === "openDraft") {
        const draft = createIssueDraft(currentIncidents);
        const encoded = encodeURIComponent(draft);
        const url = `https://github.com/UtopikPrompt/aro-agents-for-copilot/issues/new?body=${encoded}`;
        await vscode.env.openExternal(vscode.Uri.parse(url));
        return;
      }
    });

    render();
  }

  return { show };
}

module.exports = {
  createDiagnosticsView,
  sanitizeForMarkdown,
  redactSensitiveData,
  formatTimestamp,
  createIssueDraft,
};
