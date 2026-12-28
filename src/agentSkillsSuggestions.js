const ARO_PROPOSAL_TYPES = Object.freeze(["New", "Update"]);

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function normalizeSuggestion(input, fallback = {}) {
  if (!input || typeof input !== "object") return null;
  const type = ARO_PROPOSAL_TYPES.includes(input.type)
    ? input.type
    : ARO_PROPOSAL_TYPES.includes(fallback.type)
      ? fallback.type
      : "New";
  const name = typeof input.name === "string" && input.name.trim()
    ? input.name.trim()
    : typeof fallback.name === "string"
      ? fallback.name
      : "";
  if (!name) return null;
  return {
    id: typeof input.id === "string" && input.id.trim()
      ? input.id.trim()
      : `${type.toLowerCase()}-${name.toLowerCase().replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "")}`,
    type,
    category: input.category === "Skill" ? "Skill" : "Agent",
    name,
    purpose: typeof input.purpose === "string" ? input.purpose : fallback.purpose ?? "",
    existingCoverage: typeof input.existingCoverage === "string"
      ? input.existingCoverage
      : fallback.existingCoverage ?? "",
    scope: typeof input.scope === "string" ? input.scope : fallback.scope ?? "",
    tools: Array.isArray(input.tools) ? input.tools : Array.isArray(fallback.tools) ? fallback.tools : [],
    evidence: typeof input.evidence === "string" ? input.evidence : fallback.evidence ?? "",
    impact: typeof input.impact === "string" ? input.impact : fallback.impact ?? "",
    status: typeof input.status === "string" ? input.status : "Suggested",
    currentBehavior: typeof input.currentBehavior === "string" ? input.currentBehavior : "",
    proposedBehavior: typeof input.proposedBehavior === "string" ? input.proposedBehavior : "",
    upstreamRepository: typeof input.upstreamRepository === "string"
      ? input.upstreamRepository
      : input.category === "Skill"
        ? "UtopikPrompt/aro-skills-for-copilot"
        : "UtopikPrompt/aro-agents-for-copilot",
  };
}

function createAgentSkillsSuggestionState() {
  return { activeTab: "Agents", selectedId: null, detailOpen: false };
}

function buildUpstreamIssueDraftUrl(suggestion) {
  const normalized = normalizeSuggestion(suggestion);
  if (!normalized) return "";
  const title = `${normalized.type}: ${normalized.name}`;
  const body = [
    `## Proposal`,
    "",
    `- Type: ${normalized.type}`,
    `- Category: ${normalized.category}`,
    `- Purpose: ${normalized.purpose || "Not provided"}`,
    `- Scope: ${normalized.scope || "Not provided"}`,
    `- Existing coverage: ${normalized.existingCoverage || "Not provided"}`,
    `- Evidence: ${normalized.evidence || "Not provided"}`,
    `- Tools: ${normalized.tools.join(", ") || "Not provided"}`,
    `- Impact: ${normalized.impact || "Not provided"}`,
    "",
    "## Local action",
    "",
    "- [ ] Workspace",
    "- [ ] User",
  ].join("\n");
  const url = new URL(`https://github.com/${normalized.upstreamRepository}/issues/new`);
  url.searchParams.set("title", title);
  url.searchParams.set("body", body);
  return url.toString();
}

function buildAgentSkillsSuggestionsHtml({
  activeTab = "Agents",
  agents = [],
  skills = [],
  selectedId = null,
  detailOpen = false,
} = {}) {
  const tab = activeTab === "Skills" ? "Skills" : "Agents";
  const suggestions = tab === "Agents" ? agents : skills;
  const cards = suggestions.length
    ? suggestions.map((suggestion) => {
      const item = normalizeSuggestion(suggestion);
      if (!item) return "";
      const selected = item.id === selectedId;
      return `<article class="suggestion-card${selected ? " selected" : ""}" data-suggestion-id="${escapeHtml(item.id)}">
        <div class="card-head">
          <h2>${escapeHtml(item.name)}</h2>
          <span class="badge">${escapeHtml(item.type)}</span>
        </div>
        <p class="purpose">${escapeHtml(item.purpose || "Purpose not provided.")}</p>
        <dl>
          ${item.existingCoverage ? `<div><dt>Existing coverage</dt><dd>${escapeHtml(item.existingCoverage)}</dd></div>` : ""}
          ${item.scope ? `<div><dt>Scope</dt><dd>${escapeHtml(item.scope)}</dd></div>` : ""}
          ${item.evidence ? `<div><dt>Evidence</dt><dd>${escapeHtml(item.evidence)}</dd></div>` : ""}
        </dl>
        <footer>
          <span class="status">${escapeHtml(item.status)}</span>
          <button type="button" class="secondary" data-learn="${escapeHtml(item.id)}">Learn more</button>
          <button type="button" class="primary" data-action="${escapeHtml(item.id)}">${item.type === "Update" ? "Update" : "Add"}</button>
        </footer>
      </article>`;
    }).join("")
    : `<div class="empty" role="status">
        <h2>No ${tab.toLowerCase()} to suggest yet</h2>
        <p>Aro has not identified a ${tab === "Agents" ? "new or updated agent" : "new or updated skill"} proposal.</p>
      </div>`;

  const detail = detailOpen && selectedId
    ? suggestions.map(normalizeSuggestion).find((item) => item?.id === selectedId)
    : null;
  const detailHtml = detail
    ? `<aside class="detail-panel" aria-label="${escapeHtml(detail.name)} proposal details">
        <header>
          <div>
            <span class="badge">${escapeHtml(detail.type)}</span>
            <h2>${escapeHtml(detail.name)}</h2>
          </div>
          <button type="button" class="icon" data-close-detail aria-label="Close detail panel" title="Close">×</button>
        </header>
        <div class="detail-content">
          <section><h3>Overview</h3><p>${escapeHtml(detail.purpose || "Purpose not provided.")}</p></section>
          ${detail.type === "Update" ? `<section><h3>Current vs. proposed</h3>
            <dl><div><dt>Current</dt><dd>${escapeHtml(detail.currentBehavior || "Not provided.")}</dd></div>
            <div><dt>Proposed</dt><dd>${escapeHtml(detail.proposedBehavior || "Not provided.")}</dd></div></dl></section>` : ""}
          <section><h3>Why suggested</h3><p>${escapeHtml(detail.evidence || "Evidence not provided.")}</p></section>
          <section><h3>Scope</h3><p>${escapeHtml(detail.scope || "Scope not provided.")}</p></section>
          <section><h3>Existing coverage</h3><p>${escapeHtml(detail.existingCoverage || "No existing coverage identified.")}</p></section>
          <section><h3>Tools and dependencies</h3><p>${escapeHtml(detail.tools.length ? detail.tools.join(", ") : "None identified.")}</p></section>
          <section><h3>Impact</h3><p>${escapeHtml(detail.impact || "Impact not provided.")}</p></section>
        </div>
        <footer>
          <button type="button" class="secondary" data-propose="${escapeHtml(detail.id)}">Propose upstream</button>
          <button type="button" class="primary" data-action="${escapeHtml(detail.id)}">${detail.type === "Update" ? "Update locally" : "Add locally"}</button>
        </footer>
      </aside>`
    : "";

  return `<!doctype html>
    <html>
      <head>
        <style>
          :root { color-scheme: light dark; }
          body { margin: 0; font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
          .page { max-width: 1120px; margin: 0 auto; padding: 20px; }
          .page-header h1 { margin: 0 0 5px; font-size: 22px; }
          .page-header p { margin: 0 0 16px; color: var(--vscode-descriptionForeground); }
          .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--vscode-widget-border); margin-bottom: 14px; }
          .tab { border: 0; border-bottom: 2px solid transparent; background: transparent; color: var(--vscode-descriptionForeground); padding: 9px 12px; cursor: pointer; }
          .tab[aria-selected="true"] { color: var(--vscode-foreground); border-bottom-color: var(--vscode-focusBorder); font-weight: 600; }
          .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
          .suggestion-card { border: 1px solid var(--vscode-widget-border); border-radius: 7px; padding: 14px; background: var(--vscode-sideBar-background); }
          .suggestion-card.selected { border-color: var(--vscode-focusBorder); }
          .card-head { display: flex; align-items: start; justify-content: space-between; gap: 10px; }
          .card-head h2 { margin: 0; font-size: 15px; }
          .purpose { margin: 8px 0 12px; line-height: 1.45; }
          dl { margin: 0; }
          dl div { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 8px; padding: 4px 0; }
          dt { color: var(--vscode-descriptionForeground); }
          dd { margin: 0; }
          .badge { display: inline-block; border-radius: 10px; padding: 2px 7px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-size: 11px; }
          footer { display: flex; align-items: center; justify-content: flex-end; gap: 7px; margin-top: 12px; }
          .status { margin-right: auto; color: var(--vscode-descriptionForeground); font-size: 12px; }
          button { border: 1px solid var(--vscode-widget-border); border-radius: 4px; min-height: 28px; padding: 5px 10px; cursor: pointer; }
          button:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
          .primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: var(--vscode-button-background); }
          .secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
          .icon { width: 28px; padding: 0; background: transparent; }
          .empty { grid-column: 1 / -1; border: 1px dashed var(--vscode-widget-border); border-radius: 7px; padding: 28px; text-align: center; }
          .empty h2 { margin: 0 0 5px; font-size: 15px; }
          .empty p { margin: 0; color: var(--vscode-descriptionForeground); }
          .detail-panel { position: fixed; z-index: 10; top: 0; right: 0; width: min(520px, calc(100vw - 40px)); height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; border-left: 1px solid var(--vscode-widget-border); background: var(--vscode-editor-background); box-shadow: -8px 0 24px color-mix(in srgb, var(--vscode-widget-shadow) 25%, transparent); }
          .detail-panel header { display: flex; justify-content: space-between; gap: 12px; padding: 16px 18px; border-bottom: 1px solid var(--vscode-widget-border); }
          .detail-panel header h2 { margin: 7px 0 0; }
          .detail-content { overflow: auto; padding: 2px 18px 18px; }
          .detail-content section { border-bottom: 1px solid var(--vscode-widget-border); padding: 12px 0; }
          .detail-content h3 { margin: 0 0 6px; font-size: 13px; }
          .detail-content p { margin: 0; line-height: 1.5; }
          .detail-panel > footer { margin: 0; padding: 12px 18px; border-top: 1px solid var(--vscode-widget-border); }
          @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } dl div { grid-template-columns: 1fr; gap: 2px; } .detail-panel { width: 100vw; } }
        </style>
      </head>
      <body>
        <main class="page">
          <header class="page-header">
            <h1>Aro Evolution</h1>
            <p>Agent and skill proposals for adding or updating capabilities.</p>
          </header>
          <div class="tabs" role="tablist" aria-label="Suggestion category">
            <button class="tab" type="button" role="tab" aria-selected="${tab === "Agents"}" data-tab="Agents">Agents (${agents.length})</button>
            <button class="tab" type="button" role="tab" aria-selected="${tab === "Skills"}" data-tab="Skills">Skills (${skills.length})</button>
          </div>
          <section class="grid" role="tabpanel" aria-label="${tab} suggestions">${cards}</section>
        </main>
        ${detailHtml}
        <script>
          const vscode = acquireVsCodeApi();
          document.querySelectorAll("[data-tab]").forEach((button) => button.addEventListener("click", () => {
            vscode.postMessage({ type: "setSuggestionTab", tab: button.dataset.tab });
          }));
          document.querySelectorAll("[data-learn]").forEach((button) => button.addEventListener("click", () => {
            vscode.postMessage({ type: "learnSuggestion", id: button.dataset.learn });
          }));
          document.querySelectorAll("[data-close-detail]").forEach((button) => button.addEventListener("click", () => {
            vscode.postMessage({ type: "closeSuggestionDetail" });
          }));
          document.querySelectorAll("[data-action]").forEach((button) => button.addEventListener("click", () => {
            vscode.postMessage({ type: "actionSuggestion", id: button.dataset.action });
          }));
          document.querySelectorAll("[data-propose]").forEach((button) => button.addEventListener("click", () => {
            vscode.postMessage({ type: "proposeSuggestionUpstream", id: button.dataset.propose });
          }));
        </script>
      </body>
    </html>`;
}

module.exports = {
  ARO_PROPOSAL_TYPES,
  escapeHtml,
  normalizeSuggestion,
  createAgentSkillsSuggestionState,
  buildUpstreamIssueDraftUrl,
  buildAgentSkillsSuggestionsHtml,
};
