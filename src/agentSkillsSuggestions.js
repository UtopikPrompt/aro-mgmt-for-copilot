const {
  PROPOSAL_CATEGORIES,
  PROPOSAL_TYPES,
  blankProposalFormValues,
  buildUpstreamIssuePreview,
  findProposalForRequest,
} = require("./agentSkillsProposals");
const { ARO_OPERATIONS_CSS } = require("./webviewTheme");

const TAB_CATEGORY = Object.freeze({ Agents: "Agent", Skills: "Skill" });

const EVOLUTION_STYLE = `${ARO_OPERATIONS_CSS}
  :root { color-scheme: light dark; }
  body { margin: 0; font-family: var(--vscode-font-family); color: var(--vscode-foreground); background: var(--vscode-editor-background); }
  .page { max-width: 1120px; margin: 0 auto; padding: 20px; }
  .page-header h1 { margin: 0 0 5px; font-size: 22px; }
  .page-header p { margin: 0 0 14px; color: var(--vscode-descriptionForeground); }
  .new-proposal { display: flex; flex-wrap: wrap; align-items: center; gap: 8px; margin-bottom: 16px; }
  .new-label { color: var(--vscode-descriptionForeground); margin-right: 4px; }
  .banner { border: 1px solid var(--vscode-inputValidation-warningBorder, var(--vscode-widget-border)); border-radius: 6px; padding: 10px 12px; margin: 0 0 14px; background: var(--vscode-inputValidation-warningBackground, transparent); line-height: 1.45; }
  .tabs { display: flex; gap: 4px; border-bottom: 1px solid var(--vscode-widget-border); margin-bottom: 14px; }
  .tab { border: 0; border-bottom: 2px solid transparent; border-radius: 0; background: transparent; color: var(--vscode-descriptionForeground); padding: 9px 12px; cursor: pointer; }
  .tab[aria-selected="true"] { color: var(--vscode-foreground); border-bottom-color: var(--vscode-focusBorder); font-weight: 600; }
  .section-title { margin: 0 0 10px; font-size: 14px; }
  .note { margin: 0 0 10px; color: var(--vscode-descriptionForeground); font-size: 12px; line-height: 1.45; }
  .grid { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: 12px; }
  .suggestion-card { border: 1px solid var(--vscode-widget-border); border-radius: 7px; padding: 14px; background: var(--vscode-sideBar-background); }
  .suggestion-card.selected { border-color: var(--vscode-focusBorder); }
  .card-head { display: flex; align-items: start; justify-content: space-between; gap: 10px; }
  .card-head h3, .request-main h3 { margin: 0; font-size: 15px; }
  .purpose, .request-main p { margin: 8px 0 12px; line-height: 1.45; }
  .request-row { border: 1px solid var(--vscode-widget-border); border-radius: 7px; padding: 12px 14px; margin-bottom: 10px; background: var(--vscode-sideBar-background); }
  .request-main p { margin: 4px 0 6px; color: var(--vscode-descriptionForeground); }
  .requests, .catalog { margin-top: 22px; }
  dl { margin: 0; }
  dl div { display: grid; grid-template-columns: 132px minmax(0, 1fr); gap: 8px; padding: 4px 0; }
  dt { color: var(--vscode-descriptionForeground); }
  dd { margin: 0; overflow-wrap: anywhere; }
  .badge { display: inline-block; border-radius: 10px; padding: 2px 7px; margin-right: 4px; background: var(--vscode-badge-background); color: var(--vscode-badge-foreground); font-size: 11px; }
  .badge.muted { background: transparent; border: 1px solid var(--vscode-widget-border); color: var(--vscode-descriptionForeground); }
  footer { display: flex; flex-wrap: wrap; align-items: center; justify-content: flex-end; gap: 7px; margin-top: 12px; }
  .status { margin-right: auto; color: var(--vscode-descriptionForeground); font-size: 12px; }
  button { border: 1px solid var(--vscode-widget-border); border-radius: 4px; min-height: 28px; padding: 5px 10px; cursor: pointer; }
  button:disabled { opacity: 0.5; cursor: default; }
  button:focus-visible, input:focus-visible, select:focus-visible, textarea:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
  .primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); border-color: var(--vscode-button-background); }
  .secondary { background: var(--vscode-button-secondaryBackground); color: var(--vscode-button-secondaryForeground); }
  .danger { background: transparent; color: var(--vscode-errorForeground); border-color: var(--vscode-inputValidation-errorBorder, var(--vscode-widget-border)); }
  .icon { width: 28px; padding: 0; background: transparent; color: var(--vscode-foreground); }
  .empty { grid-column: 1 / -1; border: 1px dashed var(--vscode-widget-border); border-radius: 7px; padding: 28px; text-align: center; }
  .empty h3 { margin: 0 0 5px; font-size: 15px; }
  .empty p { margin: 0; color: var(--vscode-descriptionForeground); }
  .detail-panel { position: fixed; z-index: 10; top: 0; right: 0; width: min(560px, calc(100vw - 40px)); height: 100vh; box-sizing: border-box; display: flex; flex-direction: column; border-left: 1px solid var(--vscode-widget-border); background: var(--vscode-editor-background); box-shadow: -8px 0 24px color-mix(in srgb, var(--vscode-widget-shadow) 25%, transparent); }
  .scrim { position: fixed; inset: 0; z-index: 9; background: color-mix(in srgb, var(--vscode-editor-background) 55%, transparent); }
  .detail-panel header { display: flex; justify-content: space-between; gap: 12px; padding: 16px 18px; border-bottom: 1px solid var(--vscode-widget-border); }
  .detail-panel header h2 { margin: 7px 0 0; font-size: 18px; }
  .detail-content { overflow: auto; padding: 2px 18px 18px; flex: 1; min-height: 0; }
  .detail-content section { border-bottom: 1px solid var(--vscode-widget-border); padding: 12px 0; }
  .detail-content h3 { margin: 0 0 6px; font-size: 13px; }
  .detail-content p { margin: 0; line-height: 1.5; overflow-wrap: anywhere; }
  .detail-content pre { margin: 0; padding: 10px; max-height: 280px; overflow: auto; white-space: pre-wrap; overflow-wrap: anywhere; border-radius: 4px; font-family: var(--vscode-editor-font-family); font-size: 12px; background: var(--vscode-textCodeBlock-background); }
  .detail-panel footer { margin: 0; padding: 12px 18px; border-top: 1px solid var(--vscode-widget-border); }
  .editor-form { display: flex; flex-direction: column; flex: 1; min-height: 0; }
  .editor-form .detail-content { display: grid; gap: 12px; align-content: start; }
  .editor-form label { display: grid; gap: 4px; font-size: 12px; font-weight: 600; }
  .hint { color: var(--vscode-descriptionForeground); font-size: 11px; font-weight: normal; }
  input, select, textarea { box-sizing: border-box; width: 100%; font: inherit; color: var(--vscode-input-foreground); background: var(--vscode-input-background); border: 1px solid var(--vscode-input-border, var(--vscode-widget-border)); border-radius: 3px; padding: 5px 7px; }
  textarea { resize: vertical; min-height: 52px; }
  .error { margin: 0; padding: 8px 10px; border-radius: 4px; border: 1px solid var(--vscode-inputValidation-errorBorder, var(--vscode-widget-border)); background: var(--vscode-inputValidation-errorBackground, transparent); color: var(--vscode-errorForeground); }
  @media (max-width: 760px) { .grid { grid-template-columns: 1fr; } dl div { grid-template-columns: 1fr; gap: 2px; } .detail-panel { width: 100vw; } }
`;

// Webview messages are plain data. Event delegation keeps the markup stateless
// so every change is applied by the extension host and re-rendered.
const EVOLUTION_SCRIPT = `
  const vscode = acquireVsCodeApi();
  const editorForm = document.getElementById("proposal-form");
  const dialog = document.querySelector('[role="dialog"][aria-modal="true"]');
  if (dialog) {
    const preferred = dialog.querySelector("[autofocus], input:not([type='hidden']), textarea, select, button");
    preferred?.focus();
  }
  if (editorForm) {
    const markDirty = () => { editorForm.dataset.dirty = "true"; };
    editorForm.addEventListener("input", markDirty);
    editorForm.addEventListener("change", markDirty);
  }
  function dismissal(type) {
    return type === "cancelEditor"
      ? { type, dirty: editorForm?.dataset.dirty === "true" }
      : { type };
  }
  document.addEventListener("click", (event) => {
    const control = event.target instanceof Element ? event.target.closest("[data-msg]") : null;
    if (!control || control.disabled) return;
    const { msg, ...payload } = control.dataset;
    vscode.postMessage(msg === "cancelEditor" ? dismissal(msg) : { type: msg, ...payload });
  });
  document.addEventListener("submit", (event) => {
    const form = event.target;
    if (!(form instanceof HTMLFormElement) || form.id !== "proposal-form") return;
    event.preventDefault();
    vscode.postMessage({ type: "saveProposal", values: Object.fromEntries(new FormData(form).entries()) });
  });
  document.addEventListener("keydown", (event) => {
    if (event.key === "Escape") {
      const panel = document.querySelector("[data-escape-msg]");
      if (panel) vscode.postMessage(dismissal(panel.dataset.escapeMsg));
      return;
    }
    if (event.key === "Tab" && dialog) {
      const controls = [...dialog.querySelectorAll("button:not(:disabled), input:not(:disabled), select:not(:disabled), textarea:not(:disabled), [tabindex]:not([tabindex='-1'])")]
        .filter((element) => !element.hidden);
      if (!controls.length) return;
      const first = controls[0];
      const last = controls[controls.length - 1];
      if (event.shiftKey && document.activeElement === first) {
        event.preventDefault();
        last.focus();
      } else if (!event.shiftKey && document.activeElement === last) {
        event.preventDefault();
        first.focus();
      }
    }
  });
  if (typeof document.querySelectorAll === "function") {
    const tabs = [...document.querySelectorAll('[role="tab"]')];
    tabs.forEach((tab, index) => {
      tab.setAttribute("tabindex", tab.getAttribute("aria-selected") === "true" ? "0" : "-1");
      tab.addEventListener("keydown", (event) => {
        if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
        event.preventDefault();
        let nextIndex = index;
        if (event.key === "ArrowLeft") nextIndex = (index - 1 + tabs.length) % tabs.length;
        if (event.key === "ArrowRight") nextIndex = (index + 1) % tabs.length;
        if (event.key === "Home") nextIndex = 0;
        if (event.key === "End") nextIndex = tabs.length - 1;
        tabs[nextIndex].focus();
        tabs[nextIndex].click();
      });
    });
  }
`;

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function createAgentSkillsSuggestionState() {
  return { activeTab: "Agents", selectedId: null, detailOpen: false };
}

function displayDate(value) {
  return typeof value === "string" ? value.slice(0, 10) : "";
}

function capitalize(value) {
  const text = String(value ?? "");
  return text ? `${text.charAt(0).toUpperCase()}${text.slice(1)}` : "";
}

function textOr(value, fallback) {
  return escapeHtml(value || fallback);
}

function listOr(values, fallback) {
  return escapeHtml(Array.isArray(values) && values.length ? values.join(", ") : fallback);
}

function compareByName(a, b) {
  return a.name.localeCompare(b.name, undefined, { sensitivity: "base" });
}

function renderBanner(store, label) {
  if (!store.readOnly) return "";
  return `<div class="banner" role="status"><strong>${escapeHtml(label)} are read-only.</strong> ${escapeHtml(store.reason ?? "")} ${escapeHtml(store.action ?? "")}</div>`;
}

function renderProposalCard(proposal, selectedId, disabled) {
  const id = escapeHtml(proposal.id);
  const selected = proposal.id === selectedId ? " selected" : "";
  const origin = proposal.sourceRequestId ? "From Aro request · " : "";
  return `<article class="suggestion-card${selected}">
        <div class="card-head">
          <h3>${escapeHtml(proposal.name)}</h3>
          <span class="badge">${escapeHtml(proposal.type)}</span>
        </div>
        <p class="purpose">${escapeHtml(proposal.purpose)}</p>
        <footer>
          <span class="status">${origin}Updated ${escapeHtml(displayDate(proposal.updatedAt))}</span>
          <button type="button" class="secondary" data-msg="selectItem" data-id="${id}">Open</button>
          <button type="button" class="secondary" data-msg="editProposal" data-id="${id}"${disabled}>Edit</button>
          <button type="button" class="danger" data-msg="deleteProposal" data-id="${id}"${disabled}>Delete</button>
        </footer>
      </article>`;
}

function renderRequestsSection(requests, proposals, requestStore, disabled) {
  const rows = [...requests]
    .sort((a, b) => String(b.createdAt).localeCompare(String(a.createdAt)))
    .map((request) => {
      const id = escapeHtml(request.id);
      const linked = findProposalForRequest(proposals, request.id);
      const action = linked
        ? `<button type="button" class="secondary" data-msg="selectItem" data-id="${escapeHtml(linked.id)}">Open proposal</button>`
        : `<button type="button" class="primary" data-msg="seedProposal" data-id="${id}"${disabled}>Create proposal</button>`;
      return `<article class="request-row">
          <div class="request-main">
            <h3>${escapeHtml(request.suggestedRole || request.requestedTask)}</h3>
            <p>${escapeHtml(request.requestedTask)}</p>
            <span class="status">${escapeHtml(capitalize(request.status))} · ${escapeHtml(displayDate(request.createdAt))}</span>
          </div>
          <footer>
            <button type="button" class="secondary" data-msg="selectItem" data-id="${id}">Details</button>
            ${action}
          </footer>
        </article>`;
    }).join("");
  const empty = requestStore.readOnly
    ? ""
    : `<div class="empty" role="status"><h3>No Aro requests</h3><p>When Aro needs a specialist that is not available, the request appears here.</p></div>`;
  return `<section class="requests" aria-labelledby="requests-title">
      <h2 class="section-title" id="requests-title">Aro requests</h2>
      <p class="note">Missing-agent requests recorded by Aro. Creating a proposal copies its details into a new editable proposal; the request itself does not change.</p>
      ${renderBanner(requestStore, "Aro requests")}
      ${rows || empty}
    </section>`;
}

function renderCatalogSection(catalog) {
  return `<section class="catalog" aria-labelledby="catalog-title">
      <h2 class="section-title" id="catalog-title">Marketplace</h2>
      <article class="suggestion-card">
        <div class="card-head">
          <h3>${escapeHtml(catalog.name)}</h3>
          <span class="badge muted">Marketplace</span>
        </div>
        <p class="purpose">${textOr(catalog.description, "Aro workflow skills.")}</p>
        <footer>
          <span class="status">${catalog.installed ? "Installed" : "Available"}</span>
          <button type="button" class="primary" data-msg="installAroSkills">${catalog.installed ? "Update" : "Install"}</button>
        </footer>
      </article>
    </section>`;
}

function renderProposalDetail(proposal, disabled) {
  const preview = buildUpstreamIssuePreview(proposal);
  const id = escapeHtml(proposal.id);
  const comparison = proposal.type === "Update"
    ? `<section>
          <h3>Current vs. proposed</h3>
          <dl>
            <div><dt>Current</dt><dd>${textOr(proposal.currentBehavior, "Not provided.")}</dd></div>
            <div><dt>Proposed</dt><dd>${textOr(proposal.proposedBehavior, "Not provided.")}</dd></div>
          </dl>
        </section>`
    : "";
  return `<aside class="detail-panel" aria-label="${escapeHtml(proposal.name)} proposal details" data-escape-msg="closeDetail">
      <header>
        <div>
          <span class="badge">${escapeHtml(proposal.type)}</span>
          <span class="badge muted">${escapeHtml(proposal.category)}</span>
          <h2>${escapeHtml(proposal.name)}</h2>
        </div>
        <button type="button" class="icon" data-msg="closeDetail" aria-label="Close detail panel" title="Close">×</button>
      </header>
      <div class="detail-content">
        <section><h3>Overview</h3><p>${textOr(proposal.purpose, "Purpose not provided.")}</p></section>
        ${comparison}
        <section><h3>Why suggested</h3><p>${textOr(proposal.evidence, "Evidence not provided.")}</p></section>
        <section><h3>Scope</h3><p>${textOr(proposal.scope, "Scope not provided.")}</p></section>
        <section><h3>Existing coverage</h3><p>${textOr(proposal.existingCoverage, "No existing coverage identified.")}</p></section>
        <section><h3>Tools and dependencies</h3><p>${listOr(proposal.tools, "None identified.")}</p></section>
        <section><h3>Impact</h3><p>${textOr(proposal.impact, "Impact not provided.")}</p></section>
        <section class="upstream-preview" aria-labelledby="upstream-preview-title">
          <h3 id="upstream-preview-title">Upstream issue preview</h3>
          <p class="note">Preview only. No issue is created automatically. Opening the GitHub draft prefills this text; you still submit it there.</p>
          <dl>
            <div><dt>Destination</dt><dd>${escapeHtml(preview.repository)}</dd></div>
            <div><dt>Title</dt><dd>${escapeHtml(preview.title)}</dd></div>
          </dl>
          <pre>${escapeHtml(preview.body)}</pre>
        </section>
      </div>
      <footer>
        <button type="button" class="danger" data-msg="deleteProposal" data-id="${id}"${disabled}>Delete</button>
        <button type="button" class="secondary" data-msg="previewUpstream" data-id="${id}">Open GitHub draft</button>
        <button type="button" class="primary" data-msg="editProposal" data-id="${id}"${disabled}>Edit</button>
      </footer>
    </aside>`;
}

function renderRequestDetail(request, linked, disabled) {
  const id = escapeHtml(request.id);
  const action = linked
    ? `<button type="button" class="primary" data-msg="selectItem" data-id="${escapeHtml(linked.id)}">Open proposal</button>`
    : `<button type="button" class="primary" data-msg="seedProposal" data-id="${id}"${disabled}>Create proposal</button>`;
  const title = request.suggestedRole || request.requestedTask;
  return `<aside class="detail-panel" aria-label="${escapeHtml(title)} request details" data-escape-msg="closeDetail">
      <header>
        <div>
          <span class="badge muted">Aro request</span>
          <span class="badge muted">${escapeHtml(capitalize(request.status))}</span>
          <h2>${escapeHtml(title)}</h2>
        </div>
        <button type="button" class="icon" data-msg="closeDetail" aria-label="Close detail panel" title="Close">×</button>
      </header>
      <div class="detail-content">
        <p class="note">Read-only record from Aro. Creating a proposal copies these details into a new proposal you can edit. The request does not change.</p>
        <section><h3>Requested task</h3><p>${textOr(request.requestedTask, "Not provided.")}</p></section>
        <section><h3>Reason</h3><p>${textOr(request.reason, "Not provided.")}</p></section>
        <section><h3>Evidence</h3><p>${textOr(request.evidence, "Not provided.")}</p></section>
        <section><h3>Acceptance criteria</h3><p>${textOr(request.acceptanceCriteria, "Not provided.")}</p></section>
        <section><h3>Scope exclusions</h3><p>${textOr(request.scopeExclusions, "Not provided.")}</p></section>
        <section><h3>Attempted specialists</h3><p>${listOr(request.attemptedSpecialists, "None recorded.")}</p></section>
        <section><h3>Searched specialists</h3><p>${listOr(request.searchedSpecialists, "None recorded.")}</p></section>
        <section><h3>Required tools</h3><p>${listOr(request.requiredTools, "None recorded.")}</p></section>
        <section><h3>Created</h3><p>${escapeHtml(displayDate(request.createdAt))}</p></section>
      </div>
      <footer>${action}</footer>
    </aside>`;
}

function renderEditor(editor, disabled) {
  const values = { ...blankProposalFormValues(), ...editor.values };
  const isEdit = editor.mode === "edit";
  const title = `${isEdit ? "Edit" : "New"} ${editor.category} proposal`;
  const typeOptions = PROPOSAL_TYPES.map((type) =>
    `<option value="${type}"${values.type === type ? " selected" : ""}>${type}</option>`).join("");
  const seedNote = editor.sourceRequestId
    ? `<p class="note">Seeded from an Aro request. The request is unchanged; review every field before saving.</p>`
    : "";
  const error = editor.error
    ? `<p class="error" role="alert">${escapeHtml(editor.error)}</p>`
    : "";
  return `<aside class="detail-panel" role="dialog" aria-modal="true" aria-labelledby="editor-title" data-escape-msg="cancelEditor">
      <header>
        <div>
          <span class="badge muted">${escapeHtml(editor.category)}</span>
          <h2 id="editor-title">${escapeHtml(title)}</h2>
        </div>
        <button type="button" class="icon" data-msg="cancelEditor" aria-label="Close editor" title="Close">×</button>
      </header>
      <form id="proposal-form" class="editor-form">
        <div class="detail-content">
          ${error}
          ${seedNote}
          <p class="note">The category is set when the proposal is created and cannot change.</p>
          <label>Name
            <input name="name" required value="${escapeHtml(values.name)}" />
          </label>
          <label>Type
            <select name="type">${typeOptions}</select>
          </label>
          <label>Purpose
            <textarea name="purpose" rows="3" required>${escapeHtml(values.purpose)}</textarea>
          </label>
          <label>Scope
            <textarea name="scope" rows="2">${escapeHtml(values.scope)}</textarea>
          </label>
          <label>Existing coverage
            <textarea name="existingCoverage" rows="2">${escapeHtml(values.existingCoverage)}</textarea>
          </label>
          <label>Evidence
            <textarea name="evidence" rows="3">${escapeHtml(values.evidence)}</textarea>
          </label>
          <label>Impact
            <textarea name="impact" rows="2">${escapeHtml(values.impact)}</textarea>
          </label>
          <label>Tools
            <input name="tools" value="${escapeHtml(values.tools)}" />
            <span class="hint">Comma-separated tool names.</span>
          </label>
          <label>Current behavior
            <textarea name="currentBehavior" rows="2">${escapeHtml(values.currentBehavior)}</textarea>
            <span class="hint">Required for Update proposals.</span>
          </label>
          <label>Proposed behavior
            <textarea name="proposedBehavior" rows="2">${escapeHtml(values.proposedBehavior)}</textarea>
            <span class="hint">Required for Update proposals.</span>
          </label>
        </div>
        <footer>
          <button type="button" class="secondary" data-msg="cancelEditor">Cancel</button>
          <button type="submit" class="primary"${disabled}>Save proposal</button>
        </footer>
      </form>
    </aside>`;
}

function buildAgentSkillsSuggestionsHtml({
  activeTab = "Agents",
  proposals = [],
  proposalStore = { readOnly: false },
  requests = [],
  requestStore = { readOnly: false },
  catalog = null,
  selectedId = null,
  detailOpen = false,
  editor = null,
} = {}) {
  const tab = activeTab === "Skills" ? "Skills" : "Agents";
  const category = TAB_CATEGORY[tab];
  const disabled = proposalStore.readOnly ? " disabled" : "";
  const counts = Object.fromEntries(PROPOSAL_CATEGORIES.map((name) => [
    name,
    proposals.filter((proposal) => proposal.category === name).length,
  ]));
  const tabProposals = proposals
    .filter((proposal) => proposal.category === category)
    .sort(compareByName);
  const cards = tabProposals.map((proposal) => renderProposalCard(proposal, selectedId, disabled)).join("");
  const emptyCards = `<div class="empty" role="status"><h3>No ${category.toLowerCase()} proposals yet</h3><p>${tab === "Agents" ? "Use New Agent proposal, or create one from an Aro request below." : "Use New Skill proposal to draft a skill for Aro."}</p></div>`;

  const selectedProposal = detailOpen && selectedId
    ? proposals.find((proposal) => proposal.id === selectedId) ?? null
    : null;
  const selectedRequest = detailOpen && selectedId && !selectedProposal
    ? requests.find((request) => request.id === selectedId) ?? null
    : null;
  let detail = "";
  if (editor) detail = renderEditor(editor, disabled);
  else if (selectedProposal) detail = renderProposalDetail(selectedProposal, disabled);
  else if (selectedRequest) {
    detail = renderRequestDetail(
      selectedRequest,
      findProposalForRequest(proposals, selectedRequest.id),
      disabled,
    );
  }

  const agentSection = tab === "Agents"
    ? renderRequestsSection(requests, proposals, requestStore, disabled)
    : "";
  const skillSection = tab === "Skills" && catalog ? renderCatalogSection(catalog) : "";
  // The scrim makes the editor modal, so a click elsewhere cannot silently
  // discard unsaved input.
  const scrim = editor ? `<div class="scrim" aria-hidden="true"></div>` : "";

  return `<!doctype html>
    <html>
      <head>
        <meta charset="utf-8">
        <meta name="viewport" content="width=device-width, initial-scale=1">
        <style>${EVOLUTION_STYLE}</style>
      </head>
      <body>
        <main class="page">
          <header class="page-header">
            <h1>Aro Evolution</h1>
            <p>Agent and skill proposals for adding or updating capabilities. Proposals are saved in this workspace. Nothing is sent to GitHub unless you open a draft and submit it there.</p>
            <div class="new-proposal" role="group" aria-label="New proposal">
              <span class="new-label">New proposal</span>
              <button type="button" class="primary" data-msg="newProposal" data-category="Agent"${disabled}>New Agent proposal</button>
              <button type="button" class="primary" data-msg="newProposal" data-category="Skill"${disabled}>New Skill proposal</button>
            </div>
          </header>
          ${renderBanner(proposalStore, "Proposals")}
          <div class="tabs" role="tablist" aria-label="Proposal category">
            <button class="tab" type="button" role="tab" aria-selected="${tab === "Agents"}" data-msg="setTab" data-tab="Agents">Agents (${counts.Agent})</button>
            <button class="tab" type="button" role="tab" aria-selected="${tab === "Skills"}" data-msg="setTab" data-tab="Skills">Skills (${counts.Skill})</button>
          </div>
          <section role="tabpanel" aria-label="${category} proposals">
            <h2 class="section-title">${category} proposals</h2>
            <div class="grid">${cards || emptyCards}</div>
          </section>
          ${agentSection}
          ${skillSection}
        </main>
        ${scrim}
        ${detail}
        <script>${EVOLUTION_SCRIPT}</script>
      </body>
    </html>`;
}

module.exports = {
  createAgentSkillsSuggestionState,
  buildAgentSkillsSuggestionsHtml,
};
