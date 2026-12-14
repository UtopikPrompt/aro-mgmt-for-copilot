const SETUP_ATTESTATION_KEY = "aro-mgmt.completeAroSetup.v1";
const SETUP_ATTESTATION_VERSION = 1;
const SETUP_FIELDS = ["pluginSupport", "agents", "skills"];
const PLUGIN_REPOSITORIES = Object.freeze({
  agents: "https://github.com/UtopikPrompt/aro-agents-for-copilot",
  skills: "https://github.com/UtopikPrompt/aro-skills-for-copilot",
});
const PLUGIN_COMMANDS = Object.freeze({
  agents: "/plugin install UtopikPrompt/aro-agents-for-copilot",
  skills: "/plugin install UtopikPrompt/aro-skills-for-copilot",
  agentsCli: "copilot plugin install UtopikPrompt/aro-agents-for-copilot",
  skillsCli: "copilot plugin install UtopikPrompt/aro-skills-for-copilot",
});

function environmentId(vscode) {
  const remoteName = typeof vscode?.env?.remoteName === "string"
    ? vscode.env.remoteName.trim()
    : "";
  return remoteName ? `remote:${remoteName}` : "local";
}

function emptyEnvironmentAttestation() {
  return {
    consentedAt: null,
    pluginSupport: "unknown",
    agents: "unknown",
    skills: "unknown",
    completedAt: null,
  };
}

function normalizeAttestation(value) {
  const normalized = {
    version: SETUP_ATTESTATION_VERSION,
    environments: {},
  };
  if (!value || typeof value !== "object" || Array.isArray(value)) return normalized;
  const environments = value.environments && typeof value.environments === "object"
    && !Array.isArray(value.environments) ? value.environments : {};
  for (const [id, record] of Object.entries(environments)) {
    if (!id || !record || typeof record !== "object" || Array.isArray(record)) continue;
    const environment = emptyEnvironmentAttestation();
    if (typeof record.consentedAt === "string" && record.consentedAt) {
      environment.consentedAt = record.consentedAt;
    }
    for (const field of SETUP_FIELDS) {
      environment[field] = record[field] === "confirmed" ? "confirmed" : "unknown";
    }
    if (typeof record.completedAt === "string" && record.completedAt) {
      environment.completedAt = record.completedAt;
    }
    normalized.environments[id] = normalizeCompletion(environment);
  }
  return normalized;
}

function normalizeCompletion(environment) {
  const complete = environment.consentedAt
    && SETUP_FIELDS.every((field) => environment[field] === "confirmed");
  return { ...environment, completedAt: complete ? environment.completedAt : null };
}

function getEnvironmentAttestation(value, id) {
  return normalizeAttestation(value).environments[id]
    ?? emptyEnvironmentAttestation();
}

function isSetupComplete(environment) {
  return Boolean(environment?.consentedAt)
    && SETUP_FIELDS.every((field) => environment?.[field] === "confirmed");
}

function updateEnvironmentAttestation(value, id, update, now = () => new Date().toISOString()) {
  const normalized = normalizeAttestation(value);
  const current = normalized.environments[id] ?? emptyEnvironmentAttestation();
  const next = normalizeCompletion({ ...current, ...update });
  if (isSetupComplete(next) && !next.completedAt) next.completedAt = now();
  normalized.environments[id] = next;
  return normalized;
}

function resetEnvironmentAttestation(value, id) {
  const normalized = normalizeAttestation(value);
  delete normalized.environments[id];
  return normalized;
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;")
    .replaceAll("'", "&#39;");
}

function setupSummary(environment) {
  if (isSetupComplete(environment)) return "Complete";
  return environment?.consentedAt ? "In progress" : "Unknown";
}

function renderSetupHtml(environment, id, copilotPresent) {
  const complete = isSetupComplete(environment);
  const consented = Boolean(environment.consentedAt);
  const remote = id.startsWith("remote:");
  const environmentLabel = remote ? id.slice("remote:".length) : "Local";
  const status = (field) => environment[field] === "confirmed"
    ? '<span class="known">Confirmed</span>'
    : '<span class="unknown">Unknown</span>';
  const step = (field, title, description, confirmLabel, commandName) => `
    <section class="step">
      <div class="step-title"><h2>${escapeHtml(title)}</h2>${status(field)}</div>
      <p>${escapeHtml(description)}</p>
      <div class="actions">
        <button data-command="${commandName}">${escapeHtml(confirmLabel)}</button>
        <button class="secondary" data-command="unknown:${field}">Mark Unknown</button>
      </div>
    </section>`;

  return `<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; script-src 'unsafe-inline';">
  <title>Complete Aro setup</title>
  <style>
    :root { color-scheme: light dark; }
    body { font: 14px/1.5 var(--vscode-font-family); color: var(--vscode-foreground);
      background: var(--vscode-editor-background); max-width: 900px; margin: 0 auto; padding: 24px; }
    h1 { margin-bottom: 4px; } h2 { font-size: 16px; margin: 0; }
    .muted { color: var(--vscode-descriptionForeground); }
    .notice { border-left: 4px solid var(--vscode-focusBorder); padding: 10px 14px;
      background: var(--vscode-textBlockQuote-background); margin: 18px 0; }
    .step { border: 1px solid var(--vscode-panel-border); padding: 16px; margin: 12px 0; border-radius: 4px; }
    .step-title { display: flex; justify-content: space-between; align-items: center; gap: 16px; }
    .known, .unknown { border-radius: 12px; padding: 2px 9px; font-size: 12px; }
    .known { color: var(--vscode-testing-iconPassed); }
    .unknown { color: var(--vscode-descriptionForeground); }
    .actions { display: flex; flex-wrap: wrap; gap: 8px; align-items: center; }
    button { border: 1px solid var(--vscode-button-border, transparent);
      color: var(--vscode-button-foreground); background: var(--vscode-button-background);
      padding: 7px 10px; cursor: pointer; }
    button.secondary { color: var(--vscode-button-secondaryForeground);
      background: var(--vscode-button-secondaryBackground); }
    button:hover { background: var(--vscode-button-hoverBackground); }
    code { background: var(--vscode-textCodeBlock-background); padding: 3px 5px; }
    a { color: var(--vscode-textLink-foreground); }
    .complete { border-left-color: var(--vscode-testing-iconPassed); }
  </style>
</head>
<body>
  <h1>Complete Aro setup</h1>
  <p class="muted">Environment: <strong>${escapeHtml(environmentLabel)}</strong>
    &middot; Status: <strong>${escapeHtml(setupSummary(environment))}</strong></p>
  <div class="notice ${complete ? "complete" : ""}">
    Aro Management does not install native plugins, change <code>chat.plugins.enabled</code>,
    or alter other settings. This guide records only what you explicitly confirm.
  </div>
  ${remote ? `<div class="notice">This extension is running in the
    <strong>${escapeHtml(environmentLabel)}</strong> remote environment. Complete this setup
    in this environment and use links or commands from this same window. A local
    installation or attestation does not prove remote setup.</div>` : ""}
  <p>GitHub Copilot Chat: <strong>${copilotPresent ? "Detected" : "Not detected"}</strong>.
    This real VS Code extension check is distinct from the native plugins below.</p>
  ${!consented ? `
    <section class="step">
      <h2>Start the guided setup</h2>
      <p>Continue only if you consent to saving environment-scoped setup confirmations
        in VS Code's global state. No installation or settings operation will run.</p>
      <button data-command="begin">Begin guided setup</button>
    </section>` : `
    ${step(
      "pluginSupport",
      "1. Enable native Agent Plugin support",
      "Enable chat.plugins.enabled in this environment using the VS Code Settings UI or your existing approved settings workflow. Aro Management leaves the setting unchanged.",
      "I enabled plugin support",
      "confirm:pluginSupport",
    )}
    <div class="step">
      <div class="step-title"><h2>2. Install Aro Agents</h2>${status("agents")}</div>
      <p>Install the native plugin from source. Aro Management does not perform or verify the installation.</p>
      <p>Copilot Chat: <code>${escapeHtml(PLUGIN_COMMANDS.agents)}</code></p>
      <p>GitHub Copilot CLI: <code>${escapeHtml(PLUGIN_COMMANDS.agentsCli)}</code></p>
      <div class="actions">
        <button data-command="open:agents">Open plugin repository</button>
        <button data-command="copy:agents">Copy Chat command</button>
        <button data-command="copy:agentsCli">Copy CLI command</button>
        <button data-command="confirm:agents">I installed Aro Agents</button>
        <button class="secondary" data-command="unknown:agents">Mark Unknown</button>
      </div>
    </div>
    <div class="step">
      <div class="step-title"><h2>3. Install Aro Skills</h2>${status("skills")}</div>
      <p>Install the separate native skills plugin from source. Aro Management does not perform or verify the installation.</p>
      <p>Copilot Chat: <code>${escapeHtml(PLUGIN_COMMANDS.skills)}</code></p>
      <p>GitHub Copilot CLI: <code>${escapeHtml(PLUGIN_COMMANDS.skillsCli)}</code></p>
      <div class="actions">
        <button data-command="open:skills">Open plugin repository</button>
        <button data-command="copy:skills">Copy Chat command</button>
        <button data-command="copy:skillsCli">Copy CLI command</button>
        <button data-command="confirm:skills">I installed Aro Skills</button>
        <button class="secondary" data-command="unknown:skills">Mark Unknown</button>
      </div>
    </div>
  `}
  <div class="actions">
    <button class="secondary" data-command="retry">Retry / refresh</button>
    <button class="secondary" data-command="reset">Reset this environment</button>
    <button class="secondary" data-command="docs">Open setup documentation</button>
  </div>
  <script>
    const vscode = acquireVsCodeApi();
    for (const button of document.querySelectorAll("button[data-command]")) {
      button.addEventListener("click", () =>
        vscode.postMessage({ command: button.dataset.command }));
    }
  </script>
</body>
</html>`;
}

function registerSetup(context, vscode) {
  let panel = null;
  const statusItem = typeof vscode.window.createStatusBarItem === "function"
    ? vscode.window.createStatusBarItem(vscode.StatusBarAlignment?.Left ?? 1, 50)
    : { command: undefined, text: "", tooltip: "", show() {}, dispose() {} };
  statusItem.command = "aro-mgmt.completeAroSetup";
  const id = environmentId(vscode);

  function current() {
    return getEnvironmentAttestation(context.globalState.get(SETUP_ATTESTATION_KEY), id);
  }

  function updateStatus() {
    const environment = current();
    const summary = setupSummary(environment);
    statusItem.text = summary === "Complete"
      ? "$(check) Aro setup: Complete"
      : "$(question) Aro setup: " + summary;
    statusItem.tooltip = summary === "Complete"
      ? `Aro setup was attested for ${id}.`
      : `Aro setup for ${id} is not fully attested. Open the guided setup.`;
    statusItem.show();
  }

  function refresh() {
    updateStatus();
    if (panel) {
      panel.webview.html = renderSetupHtml(
        current(),
        id,
        Boolean(vscode.extensions.getExtension("GitHub.copilot-chat")),
      );
    }
  }

  async function saveEnvironment(update) {
    const stored = context.globalState.get(SETUP_ATTESTATION_KEY);
    await context.globalState.update(
      SETUP_ATTESTATION_KEY,
      updateEnvironmentAttestation(stored, id, update),
    );
    refresh();
  }

  async function openExternal(url) {
    await vscode.env.openExternal(vscode.Uri.parse(url));
  }

  async function onMessage(message) {
    const command = typeof message?.command === "string" ? message.command : "";
    if (command === "begin") {
      await saveEnvironment({ consentedAt: current().consentedAt ?? new Date().toISOString() });
      return;
    }
    if (command.startsWith("confirm:")) {
      const field = command.slice("confirm:".length);
      if (!SETUP_FIELDS.includes(field)) return;
      if (!current().consentedAt) return;
      await saveEnvironment({ [field]: "confirmed" });
      return;
    }
    if (command.startsWith("unknown:")) {
      const field = command.slice("unknown:".length);
      if (!SETUP_FIELDS.includes(field)) return;
      if (!current().consentedAt) return;
      await saveEnvironment({ [field]: "unknown", completedAt: null });
      return;
    }
    if (command === "copy:agents" || command === "copy:agentsCli"
      || command === "copy:skills" || command === "copy:skillsCli") {
      const key = command.slice("copy:".length);
      await vscode.env.clipboard.writeText(PLUGIN_COMMANDS[key]);
      void vscode.window.showInformationMessage("Aro plugin command copied.");
      return;
    }
    if (command === "open:agents" || command === "open:skills") {
      await openExternal(PLUGIN_REPOSITORIES[command.slice("open:".length)]);
      return;
    }
    if (command === "docs") {
      await openExternal(
        "https://github.com/UtopikPrompt/aro-mgmt-for-copilot/blob/main/docs/complete-setup.md",
      );
      return;
    }
    if (command === "retry") {
      refresh();
      return;
    }
    if (command === "reset") {
      const confirmation = await vscode.window.showWarningMessage(
        `Reset the Aro setup attestation for ${id}? Installed plugins and settings will not be changed.`,
        { modal: true },
        "Reset attestation",
      );
      if (confirmation !== "Reset attestation") return;
      await context.globalState.update(
        SETUP_ATTESTATION_KEY,
        resetEnvironmentAttestation(context.globalState.get(SETUP_ATTESTATION_KEY), id),
      );
      refresh();
    }
  }

  function showSetup() {
    if (panel) {
      panel.reveal();
      refresh();
      return panel;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.completeSetup",
      "Complete Aro setup",
      vscode.ViewColumn.One,
      { enableScripts: true },
    );
    panel.webview.onDidReceiveMessage(onMessage, undefined, context.subscriptions);
    panel.onDidDispose(() => {
      panel = null;
    }, undefined, context.subscriptions);
    refresh();
    return panel;
  }

  const commands = [
    vscode.commands.registerCommand("aro-mgmt.completeAroSetup", showSetup),
    vscode.commands.registerCommand("aro-mgmt.retryAroSetup", () => {
      showSetup();
      refresh();
    }),
    vscode.commands.registerCommand("aro-mgmt.resetAroSetup", async () => {
      showSetup();
      await onMessage({ command: "reset" });
    }),
    vscode.commands.registerCommand("aro-mgmt.openAroSetup", showSetup),
    vscode.commands.registerCommand("aro-mgmt.openAroSetupDocumentation", () =>
      openExternal(
        "https://github.com/UtopikPrompt/aro-mgmt-for-copilot/blob/main/docs/complete-setup.md",
      )),
  ];
  updateStatus();
  return [statusItem, ...commands];
}

module.exports = {
  SETUP_ATTESTATION_KEY,
  SETUP_ATTESTATION_VERSION,
  SETUP_FIELDS,
  PLUGIN_REPOSITORIES,
  PLUGIN_COMMANDS,
  environmentId,
  normalizeAttestation,
  getEnvironmentAttestation,
  updateEnvironmentAttestation,
  resetEnvironmentAttestation,
  isSetupComplete,
  setupSummary,
  renderSetupHtml,
  registerSetup,
};
