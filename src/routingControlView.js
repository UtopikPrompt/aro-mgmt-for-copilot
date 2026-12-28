const CONTROL_COMMANDS = Object.freeze({
  matrix: "aro-mgmt.openModelSettings",
  insights: "aro-mgmt.openRoutingInsights",
  health: "aro-mgmt.openRoutingHealth",
  evolution: "aro-mgmt.openEvolution",
  judge: "aro-mgmt.openJudgeMetrics",
  diagnostics: "aro-mgmt.openDiagnostics",
});

function escapeHtml(value) {
  return String(value ?? "")
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function normalizeDefaultRoutingScope(value) {
  return value === "workspace" ? "workspace" : "global";
}

function renderRoutingMatrixControl({
  isWorkspace,
  enabled,
  hasWorkspaceFile,
  workspaceError,
  inventoryMessage,
  refreshDisabled,
  refreshButtonMarkup,
}) {
  const disabled = isWorkspace && (!hasWorkspaceFile || workspaceError);
  return `<div class="routing-controls"><label for="routing-enabled">Routing Matrix ${isWorkspace ? "Workspace setting" : "Global default"}</label>
    <select id="routing-enabled" ${disabled ? "disabled" : ""}>
      ${isWorkspace ? `<option value="inherit" ${enabled === undefined ? "selected" : ""}>Inherit Global</option>` : ""}
      <option value="on" ${(isWorkspace ? enabled === true : enabled !== false) ? "selected" : ""}>On</option>
      <option value="off" ${(isWorkspace ? enabled === false : enabled === false) ? "selected" : ""}>Off</option>
    </select>
    ${inventoryMessage ?? ""}
    ${refreshButtonMarkup ?? `<button class="action" id="refresh-routing-models" ${refreshDisabled ? "disabled" : ""}>Refresh inventory</button>`}
  </div>`;
}

function renderRoutingStateSummary({ enabled, scope }) {
  const normalizedScope = normalizeDefaultRoutingScope(scope);
  return `<div class="routing-state" role="status" aria-live="polite">
    <span class="status-dot ${enabled ? "ready" : "attention"}" aria-hidden="true"></span>
    <strong>Routing Matrix: ${enabled ? "Enabled" : "Disabled"}</strong>
    <span class="muted">${normalizedScope === "workspace" ? "Workspace scope" : "Global scope"}</span>
  </div>`;
}

function renderControlCenterCards({ enabled, scope }) {
  const cards = [
    ["matrix", "table", "Routing Matrix", "Configure enablement, scope, and model priorities."],
    ["insights", "graph", "Routing Insights", "Review rankings, routing outcomes, and evidence."],
    ["health", "pulse", "Routing Health", "Check inventory and recent routing availability."],
    ["evolution", "sparkle", "Evolution", "Manage governed proposals and agent improvements."],
    ["judge", "law", "Judge Metrics", "Review judge quality, verdicts, and calibration."],
    ["diagnostics", "bug", "Diagnostics", "Inspect extension, host, plugin, and workspace state."],
  ];
  return `${renderRoutingStateSummary({ enabled, scope })}
    <section class="control-grid" aria-label="Aro controls">
      ${cards.map(([key, icon, label, description]) =>
        `<button class="control-card" type="button" data-control-command="${escapeHtml(key)}" aria-label="${escapeHtml(`Open ${label}`)}">
          <span class="control-icon" aria-hidden="true">${escapeHtml(icon)}</span>
          <span class="control-copy"><strong>${escapeHtml(label)}</strong><span>${escapeHtml(description)}</span></span>
        </button>`).join("")}
    </section>`;
}

function renderControlCenterDashboard({
  enabled,
  scope,
  inventoryStatus = "Unavailable",
  modelCount = 0,
  providerCount = 0,
  routeCount = 0,
  approvedCount = 0,
  judgeCount = 0,
  proposalCount = 0,
  agentCount = 0,
  activities = [],
  nextActions = [],
}) {
  const metrics = [
    ["Models", modelCount, inventoryStatus],
    ["Routes", routeCount, `${approvedCount} approved or completed`],
    ["Judges", judgeCount, `${approvedCount} approved outcomes`],
    ["Agents", agentCount, `${proposalCount} proposals ready for review`],
  ];
  const activityRows = activities.length
    ? activities.slice(0, 5).map((activity) =>
      `<li><span class="activity-dot ${escapeHtml(activity.tone || "ready")}" aria-hidden="true"></span><div><strong>${escapeHtml(activity.title)}</strong><span>${escapeHtml(activity.detail)}</span></div></li>`
    ).join("")
    : `<li class="empty-activity"><strong>No recent activity</strong><span>Routing and Judge activity will appear here as tasks run.</span></li>`;
  const actionRows = nextActions.length
    ? nextActions.slice(0, 4).map((action) =>
      `<li>${escapeHtml(action)}</li>`
    ).join("")
    : "<li>Aro has no immediate actions to recommend.</li>";

  return `<section class="dashboard" aria-label="Aro operational dashboard">
    <div class="dashboard-head">
      ${renderRoutingStateSummary({ enabled, scope })}
      <div class="dashboard-actions">
        <button class="action" type="button" data-dashboard-action="toggle-routing">${enabled ? "Disable routing" : "Enable routing"}</button>
        <button class="action" type="button" data-dashboard-action="refresh-inventory">Refresh inventory</button>
      </div>
    </div>
    <div class="metric-grid" aria-label="Aro summary">
      ${metrics.map(([label, value, detail]) =>
        `<article class="metric-card"><span>${escapeHtml(label)}</span><strong>${escapeHtml(value)}</strong><small>${escapeHtml(detail)}</small></article>`
      ).join("")}
    </div>
    <div class="dashboard-columns">
      <section class="dashboard-panel" aria-labelledby="recent-activity-heading">
        <div class="dashboard-panel-head"><h2 id="recent-activity-heading">Recent activity</h2></div>
        <ul class="activity-list">${activityRows}</ul>
      </section>
      <section class="dashboard-panel" aria-labelledby="next-actions-heading">
        <div class="dashboard-panel-head"><h2 id="next-actions-heading">Next actions</h2></div>
        <ul class="next-action-list">${actionRows}</ul>
      </section>
    </div>
  </section>
  ${renderControlCenterCards({ enabled, scope })}`;
}

function getControlCenterScript() {
  return `<script>
    const vscode = acquireVsCodeApi();
    document.querySelectorAll("[data-control-command]").forEach((button) => {
      button.addEventListener("click", () => {
        vscode.postMessage({
          type: "openControl",
          control: button.dataset.controlCommand,
        });
      });
    });
    document.querySelectorAll("[data-dashboard-action]").forEach((button) => {
      button.addEventListener("click", () => {
        vscode.postMessage({
          type: "dashboardAction",
          action: button.dataset.dashboardAction,
        });
      });
    });
  </script>`;
}

module.exports = {
  CONTROL_COMMANDS,
  normalizeDefaultRoutingScope,
  renderRoutingMatrixControl,
  renderRoutingStateSummary,
  renderControlCenterCards,
  renderControlCenterDashboard,
  getControlCenterScript,
};
