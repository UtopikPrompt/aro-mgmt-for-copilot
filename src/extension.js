const vscode = require("vscode");
const fs = require("node:fs");
const { collectDiagnostics } = require("./diagnostics");
const {
  AGENT_EXTENSION_ID,
  DISABLED_AGENTS_KEY,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  isAlwaysEnabled,
  MODEL_POLICY_KEY,
  normalizeModelPolicy,
  normalizeDifficultyMap,
  resolveModelPolicy,
} = require("./agentManager");

async function activate(context) {
  const output = vscode.window.createOutputChannel("Aro Management");
  const treeChanges = new vscode.EventEmitter();
  let modelSettingsState = null;
  const agentExtension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);

  if (agentExtension) {
    let agents = [];
    try {
      agents = getAgents(vscode, disabledAgents);
    } catch {
      agents = (agentExtension.packageJSON?.contributes?.chatAgents ?? []).map((agent) => ({
        id: getAgentId(agent.path),
      }));
    }
    for (const agent of agents) {
      if (agent.manageable === false) continue;
      await vscode.commands.executeCommand(
        "setContext",
        getDisabledContextKey(agent.id),
        !isAlwaysEnabled(agent.id) && disabledAgents.includes(agent.id),
      );
    }
  }

  function refreshDiagnostics(showOutput = true) {
    const text = collectDiagnostics(vscode);
    output.clear();
    output.append(text);
    if (showOutput) {
      output.show(true);
    }
    return text;
  }

  async function setAgentEnabled(agentId, enabled) {
    const disabled = new Set(context.globalState.get(DISABLED_AGENTS_KEY, []));
    if (enabled) {
      disabled.delete(agentId);
    } else {
      disabled.add(agentId);
    }
    await context.globalState.update(DISABLED_AGENTS_KEY, [...disabled].sort());
    await vscode.commands.executeCommand(
      "setContext",
      getDisabledContextKey(agentId),
      !enabled,
    );
    treeChanges.fire();
  }

  function getModelPolicy() {
    return normalizeModelPolicy(context.globalState.get(MODEL_POLICY_KEY));
  }

  function registerModelPolicyTool() {
    return vscode.lm.registerTool("aroGetModelPolicy", {
      prepareInvocation({ input }) {
        return {
          invocationMessage: `Reading model policy for ${input.domain ?? "system"} / ${input.difficulty}`,
        };
      },
      async invoke({ input }) {
        if (!["easy", "standard", "complex"].includes(input.difficulty)) {
          throw new Error("Invalid difficulty.");
        }
        const resolved = resolveModelPolicy(getModelPolicy(), input);
        if (resolved.source === "none") {
          return {
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
          };
        }
        const available = await vscode.lm.selectChatModels();
        const match = available.find((model) =>
          model.id === resolved.id && model.vendor === resolved.vendor,
        );
        return {
          difficulty: input.difficulty,
          source: resolved.source,
          configured: true,
          eligible: Boolean(match),
          modelId: resolved.id,
          vendor: resolved.vendor,
          modelName: resolved.name,
          modelArgument: match
            ? `${resolved.vendor}/${resolved.id}`
            : undefined,
        };
      },
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  async function openModelSettings(selection) {
    if (modelSettingsState?.panel) {
      modelSettingsState.panel.reveal(vscode.ViewColumn.Active);
      if (selection) modelSettingsState.select(selection);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.modelSettings",
      "Aro Model Settings",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    const available = await vscode.lm.selectChatModels();
    const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
    let agents;
    try {
      agents = getAgents(vscode, disabledAgents);
    } catch {
      agents = [];
    }
    const groups = groupAgentsByDomain(agents);
    let policy = getModelPolicy();
    let activeTargetType = selection?.targetType === "system" ? "system" : "domain";
    let activeTargetId = selection?.targetId
      || (activeTargetType === "system" ? "system" : "Code");

    const modelOptions = available
      .slice()
      .sort((left, right) =>
        `${left.name ?? left.id}`.localeCompare(right.name ?? right.id),
      )
      .map((model) => ({
        id: model.id,
        vendor: model.vendor,
        name: model.name ?? model.id,
      }));

    const tabs = [
      { label: "System", targetType: "system", targetId: "system" },
      ...groups.domains.map((group) => ({
        label: group.name,
        targetType: "domain",
        targetId: group.name,
      })),
    ];

    const agentsByDomain = {};
    for (const group of groups.domains) {
      agentsByDomain[group.name] = group.members.map((agent) => ({
        id: agent.id,
        name: agent.name,
        enabled: agent.enabled,
        filePath: agent.filePath,
        domain: agent.domain,
      }));
    }
    const agentsById = new Map();
    for (const agent of agents) {
      agentsById.set(agent.id, agent);
    }
    let selectedAgent = null;

    function applySelection(selection) {
      if (selection?.agentId) {
        const agent = agentsById.get(selection.agentId);
        if (agent) {
          activeTargetType = "domain";
          activeTargetId = agent.domain;
          selectedAgent = agent;
        }
      } else if (selection?.targetType === "system") {
        activeTargetType = "system";
        activeTargetId = "system";
        selectedAgent = null;
      } else if (selection?.targetId) {
        activeTargetType = "domain";
        activeTargetId = selection.targetId;
        selectedAgent = null;
      }
      render();
    }

    if (selection?.agentId) {
      applySelection(selection);
    } else if (selection?.targetType === "system") {
      applySelection(selection);
    } else if (selection?.targetId) {
      applySelection(selection);
    }

    function currentMap() {
      if (activeTargetType === "system") return policy.system;
      return policy.domains[activeTargetId] ?? {};
    }

    function readAgentDetails(agent) {
      let source = "";
      try {
        source = fs.readFileSync(agent.filePath, "utf8");
      } catch {
        source = "";
      }
      const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
      const readFrontmatter = (key) =>
        frontmatter.match(new RegExp(`^${key}:\\s*(.*?)\\s*$`, "m"))?.[1]
          ?.replace(/^["']|["']$/g, "")
        ?? "";
      return {
        id: agent.id,
        name: agent.name,
        domain: agent.domain,
        enabled: agent.enabled,
        description: readFrontmatter("description"),
        model: readFrontmatter("model"),
        tools: readFrontmatter("tools"),
        source,
      };
    }

    function render() {
      const map = currentMap();
      const tabButtons = tabs.map((tab) => {
        const active = tab.targetType === activeTargetType
          && tab.targetId === activeTargetId;
        return `<button class="tab ${active ? "active" : ""}" data-target-type="${escapeHtml(tab.targetType)}" data-target-id="${escapeHtml(tab.targetId)}">${escapeHtml(tab.label)}</button>`;
      }).join("");

      const childAgents = activeTargetType === "domain"
        ? (agentsByDomain[activeTargetId] ?? [])
        : (groups.orchestrator ?? []).map((agent) => ({
            id: agent.id,
            name: agent.name,
            enabled: agent.enabled,
            filePath: agent.filePath,
            domain: agent.domain,
          }));

      const agentRows = childAgents.length > 0
        ? childAgents.map((agent) => `
            <li class="agent-row ${selectedAgent?.id === agent.id ? "selected" : ""}" data-agent-id="${escapeHtml(agent.id)}" tabindex="0" role="button" aria-expanded="${selectedAgent?.id === agent.id}">
              <span class="status ${agent.enabled ? "enabled" : "disabled"}"></span>
              <span>${escapeHtml(agent.name)}</span>
              <span class="agent-id">${escapeHtml(agent.id)}</span>
            </li>`).join("")
        : '<li class="empty">No agents in this group.</li>';

      const difficultyRows = ["easy", "standard", "complex"].map((difficulty) => {
        const selected = map[difficulty];
        const options = modelOptions.map((model) => {
          const isSelected = selected?.id === model.id
            && selected?.vendor === model.vendor;
          return `<option value="${escapeHtml(`${model.vendor}/${model.id}`)}" ${isSelected ? "selected" : ""}>${escapeHtml(model.name)} (${escapeHtml(model.vendor)})</option>`;
        }).join("");
        const label = difficulty[0].toUpperCase() + difficulty.slice(1);
        const inheritance = activeTargetType === "domain"
          ? "Inherit system default"
          : "Not configured";
        return `
          <label class="difficulty">
            <span>${label}</span>
            <select data-difficulty="${difficulty}">
              <option value="">${inheritance}</option>
              ${options}
            </select>
          </label>`;
      }).join("");

      const activeLabel = activeTargetType === "system"
        ? "System"
        : activeTargetId;

      const detailHtml = selectedAgent
        ? (() => {
            const details = readAgentDetails(selectedAgent);
            return `
              <section class="agent-detail">
                <div class="detail-header">
                  <h3>${escapeHtml(details.name)}</h3>
                  <span class="detail-state ${details.enabled ? "enabled" : "disabled"}">${details.enabled ? "Enabled" : "Disabled"}</span>
                </div>
                <div class="form-grid">
                  <label>
                    <span>Name</span>
                    <input type="text" value="${escapeHtml(details.name)}" readonly>
                  </label>
                  <label>
                    <span>Agent ID</span>
                    <input type="text" value="${escapeHtml(details.id)}" readonly>
                  </label>
                  <label>
                    <span>Domain</span>
                    <input type="text" value="${escapeHtml(details.domain)}" readonly>
                  </label>
                  <label>
                    <span>Model</span>
                    <input type="text" value="${escapeHtml(details.model || "Inherited / harness default")}" readonly>
                  </label>
                  <label class="wide">
                    <span>Description</span>
                    <textarea rows="3" readonly>${escapeHtml(details.description)}</textarea>
                  </label>
                  <label class="wide">
                    <span>Tools</span>
                    <input type="text" value="${escapeHtml(details.tools)}" readonly>
                  </label>
                  <label class="wide">
                    <span>Agent definition</span>
                    <textarea class="source" rows="32" readonly>${escapeHtml(details.source)}</textarea>
                  </label>
                </div>
              </section>`;
          })()
        : "";

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                margin: 0;
                padding: 20px;
                font-size: 13px;
              }
              .page {
                max-width: 920px;
                margin: 0 auto;
              }
              .page-header {
                display: flex;
                align-items: baseline;
                justify-content: space-between;
                margin-bottom: 14px;
              }
              .page-header h1 {
                margin: 0;
                font-size: 20px;
                font-weight: 600;
              }
              .page-header p {
                margin: 4px 0 0;
                color: var(--vscode-descriptionForeground);
              }
              .tabs {
                display: flex;
                flex-wrap: wrap;
                gap: 4px;
                border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                margin-bottom: 14px;
              }
              .tab {
                position: relative;
                border: 0;
                background: transparent;
                color: var(--vscode-descriptionForeground);
                border-radius: 5px 5px 0 0;
                padding: 9px 12px 10px;
                white-space: nowrap;
                cursor: pointer;
              }
              .tab:hover {
                color: var(--vscode-foreground);
                background: var(--vscode-toolbar-hoverBackground);
              }
              .tab.active {
                color: var(--vscode-foreground);
                background: var(--vscode-tab-activeBackground);
                font-weight: 600;
              }
              .tab.active::after {
                content: "";
                position: absolute;
                left: 8px;
                right: 8px;
                bottom: -1px;
                height: 2px;
                border-radius: 2px 2px 0 0;
                background: var(--vscode-focusBorder);
              }
              .settings {
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                padding: 14px 16px 16px;
                margin-bottom: 18px;
                background: var(--vscode-editorWidget-background);
                box-shadow: 0 1px 2px color-mix(in srgb, var(--vscode-widget-shadow) 35%, transparent);
              }
              .settings-header,
              .agents-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
              }
              .settings-header h2,
              .agents-header h2 {
                margin: 0;
                font-size: 14px;
                font-weight: 600;
              }
              .difficulty-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 10px;
                margin-top: 12px;
              }
              .difficulty {
                display: grid;
                gap: 6px;
                min-width: 0;
                margin: 0;
              }
              .difficulty span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              select {
                width: 100%;
                min-height: 32px;
                padding: 5px 8px;
                background: var(--vscode-dropdown-background);
                color: var(--vscode-dropdown-foreground);
                border: 1px solid var(--vscode-dropdown-border);
                border-radius: 4px;
                outline: none;
              }
              select:focus {
                border-color: var(--vscode-focusBorder);
              }
              .actions {
                display: flex;
                gap: 8px;
                margin-top: 14px;
              }
              .agents {
                list-style: none;
                margin: 8px 0 0;
                padding: 0;
                max-height: 260px;
                overflow-y: auto;
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
              }
              .agents li {
                display: grid;
                grid-template-columns: 8px minmax(0, 1fr) auto;
                align-items: center;
                gap: 10px;
                min-height: 38px;
                padding: 6px 10px;
                border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
              }
              .agents li:last-child {
                border-bottom: 0;
              }
              .agents li:hover {
                background: var(--vscode-list-hoverBackground);
              }
              .agents li.empty {
                display: block;
                color: var(--vscode-descriptionForeground);
                padding: 12px;
              }
              .status {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                box-shadow: 0 0 0 2px var(--vscode-editor-background);
              }
              .status.enabled { background: var(--vscode-testing-iconPassed, #2ea043); }
              .status.disabled { background: var(--vscode-descriptionForeground); opacity: 0.65; }
              .agent-id {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
              }
              .agent-row {
                cursor: pointer;
                outline: none;
              }
              .agent-row:focus,
              .agent-row:hover {
                background: var(--vscode-list-hoverBackground);
                box-shadow: inset 2px 0 0 var(--vscode-focusBorder);
              }
              .agent-row.selected {
                background: var(--vscode-list-activeSelectionBackground);
                color: var(--vscode-list-activeSelectionForeground);
              }
              .inline-form-grid label {
                display: grid;
                gap: 4px;
                min-width: 0;
              }
              .inline-form-grid label.wide {
                grid-column: 1 / -1;
              }
              .inline-form-grid label > span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .inline-form-grid input,
              .inline-form-grid textarea {
                width: 100%;
                box-sizing: border-box;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 7px 8px;
                font-family: var(--vscode-font-family);
                resize: vertical;
              }
              .inline-form-grid textarea.source {
                font-family: var(--vscode-editor-font-family);
                font-size: var(--vscode-editor-font-size);
                line-height: 1.45;
              }
              .agent-detail {
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                margin-top: 8px;
                padding: 14px;
                background: var(--vscode-editorWidget-background);
              }
              .detail-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 12px;
              }
              .detail-state {
                border-radius: 999px;
                padding: 3px 8px;
                font-size: 12px;
                background: var(--vscode-badge-background);
                color: var(--vscode-badge-foreground);
              }
              .form-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 10px;
              }
              .form-grid label {
                display: grid;
                gap: 5px;
                min-width: 0;
              }
              .form-grid label.wide {
                grid-column: 1 / -1;
              }
              .form-grid label > span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .form-grid input,
              .form-grid textarea {
                width: 100%;
                box-sizing: border-box;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 7px 8px;
                font-family: var(--vscode-font-family);
                resize: vertical;
              }
              .form-grid textarea.source {
                font-family: var(--vscode-editor-font-family);
                font-size: var(--vscode-editor-font-size);
                line-height: 1.45;
              }
              button.action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
              button.action:hover {
                filter: brightness(1.05);
              }
              button.action.primary {
                background: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
              }
              @media (max-width: 640px) {
                body { padding: 12px; }
                .difficulty-grid { grid-template-columns: 1fr; }
                .agent-id { display: none; }
                .form-grid { grid-template-columns: 1fr; }
                .form-grid label.wide { grid-column: 1; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <div>
                  <h1>Model settings</h1>
                  <p>Choose models for each task difficulty.</p>
                </div>
              </header>
              <nav class="tabs">${tabButtons}</nav>
              <section class="settings">
                <div class="settings-header">
                  <h2>${escapeHtml(activeLabel)} models</h2>
                </div>
                <div class="difficulty-grid">
                  ${difficultyRows}
                </div>
                <div class="actions">
                  <button class="action primary" id="save">Save</button>
                  <button class="action" id="reset">${activeTargetType === "domain" ? "Reset to system default" : "Reset"}</button>
                </div>
              </section>
              <header class="agents-header">
                <h2>${escapeHtml(activeLabel)} agents</h2>
              </header>
              <ul class="agents">${agentRows}</ul>
              ${detailHtml}
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.querySelectorAll(".tab").forEach((button) => {
                button.addEventListener("click", () => {
                  vscode.postMessage({
                    type: "select",
                    targetType: button.dataset.targetType,
                    targetId: button.dataset.targetId,
                  });
                });
              });
              document.querySelectorAll(".agent-row").forEach((row) => {
                const openAgent = () => {
                  vscode.postMessage({
                    type: "openAgent",
                    agentId: row.dataset.agentId,
                  });
                };
                row.addEventListener("click", openAgent);
                row.addEventListener("keydown", (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openAgent();
                  }
                });
              });
              document.getElementById("save").addEventListener("click", () => {
                const models = {};
                for (const select of document.querySelectorAll("[data-difficulty]")) {
                  if (!select.value) continue;
                  const slash = select.value.indexOf("/");
                  const vendor = select.value.slice(0, slash);
                  const id = select.value.slice(slash + 1);
                  const label = select.options[select.selectedIndex].text;
                  models[select.dataset.difficulty] = { id, vendor, name: label };
                }
                vscode.postMessage({
                  type: "save",
                  targetType: ${JSON.stringify(activeTargetType)},
                  targetId: ${JSON.stringify(activeTargetId)},
                  models,
                });
              });
              document.getElementById("reset").addEventListener("click", () => {
                vscode.postMessage({
                  type: "reset",
                  targetType: ${JSON.stringify(activeTargetType)},
                  targetId: ${JSON.stringify(activeTargetId)},
                });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "select") {
        activeTargetType = message.targetType === "system" ? "system" : "domain";
        activeTargetId = activeTargetType === "system"
          ? "system"
          : message.targetId;
        selectedAgent = null;
        render();
        return;
      }
      if (message.type === "openAgent") {
        selectedAgent = selectedAgent?.id === message.agentId
          ? null
          : agentsById.get(message.agentId) ?? null;
        render();
        return;
      }
      if (message.type === "save") {
        const stored = getModelPolicy();
        if (message.targetType === "system") {
          stored.system = normalizeDifficultyMap(message.models);
        } else {
          stored.domains[message.targetId] = normalizeDifficultyMap(message.models);
        }
        await context.globalState.update(MODEL_POLICY_KEY, stored);
        policy = getModelPolicy();
        render();
        treeChanges.fire();
        void vscode.window.showInformationMessage("Saved model settings.");
      }
      if (message.type === "reset") {
        const stored = getModelPolicy();
        if (message.targetType === "system") {
          stored.system = {};
        } else {
          delete stored.domains[message.targetId];
        }
        await context.globalState.update(MODEL_POLICY_KEY, stored);
        policy = getModelPolicy();
        render();
        treeChanges.fire();
        void vscode.window.showInformationMessage("Reset model settings.");
      }
    });

    render();
    modelSettingsState = {
      panel,
      select: applySelection,
    };
    panel.onDidDispose(() => {
      if (modelSettingsState?.panel === panel) {
        modelSettingsState = null;
      }
    });
  }

  function toAgentNode(agent, { checkable = true, description } = {}) {
    const node = new vscode.TreeItem(agent.name, vscode.TreeItemCollapsibleState.None);
    node.id = `aro-mgmt.agent.${agent.id}`;
    node.agent = agent;
    node.contextValue = "agent";
    node.description = description;
    node.command = {
      command: "aro-mgmt.openModelSettings",
      title: `Show ${agent.name} in Model Settings`,
      arguments: [{
        agentId: agent.id,
        targetType: "domain",
        targetId: agent.domain,
      }],
    };
    if (checkable && agent.manageable !== false) {
      node.checkboxState = agent.enabled
        ? vscode.TreeItemCheckboxState.Checked
        : vscode.TreeItemCheckboxState.Unchecked;
    } else {
      node.iconPath = new vscode.ThemeIcon("lock");
    }
    return node;
  }

  const agentManagerTree = {
    onDidChangeTreeData: treeChanges.event,
    getTreeItem: (element) => element,
    getChildren(element) {
      if (element?.modelMembers) {
        return element.modelMembers;
      }
      if (element?.members) {
        return element.members.map((agent) => toAgentNode(agent, {
          checkable: agent.manageable !== false,
          description: agent.manageable === false ? "External agent" : "",
        }));
      }
      if (element) {
        return [];
      }

      let groups;
      try {
        const agents = getAgents(
          vscode,
          context.globalState.get(DISABLED_AGENTS_KEY, []),
        );
        groups = groupAgentsByDomain(agents);
      } catch (error) {
        const unavailable = new vscode.TreeItem(
          "Agents unavailable",
          vscode.TreeItemCollapsibleState.None,
        );
        unavailable.description = error.message;
        unavailable.iconPath = new vscode.ThemeIcon("warning");
        return [unavailable];
      }

      const orchestrator = groups.orchestrator.map((agent) =>
        toAgentNode(agent, { checkable: false, description: "Orchestrator, always enabled" }),
      );
      const domains = groups.domains.map((group) => {
        const header = new vscode.TreeItem(group.name, vscode.TreeItemCollapsibleState.Expanded);
        header.members = group.members;
        header.contextValue = "domain";
        header.command = {
          command: "aro-mgmt.openModelSettings",
          title: `Configure ${group.name}`,
          arguments: [{
            title: `${group.name} domain`,
            targetType: "domain",
            targetId: group.name,
          }],
        };
        return header;
      });
      const systemHeader = new vscode.TreeItem(
        "System defaults",
        vscode.TreeItemCollapsibleState.None,
      );
      systemHeader.contextValue = "system";
      systemHeader.command = {
        command: "aro-mgmt.openModelSettings",
        title: "Configure System defaults",
        arguments: [{
          title: "System defaults",
          targetType: "system",
          targetId: "system",
        }],
      };
      systemHeader.iconPath = new vscode.ThemeIcon("gear");
      return [...orchestrator, ...domains, systemHeader];
    },
  };

  const agentTreeView = vscode.window.createTreeView("aro-mgmt.agentManagement", {
    treeDataProvider: agentManagerTree,
  });
  agentTreeView.onDidChangeCheckboxState(async (event) => {
    for (const [element, state] of event.items) {
      if (!element.agent
        || element.agent.manageable === false
        || isAlwaysEnabled(element.agent.id)) {
        continue;
      }
      const enabled = state === vscode.TreeItemCheckboxState.Checked;
      try {
        await setAgentEnabled(element.agent.id, enabled);
      } catch (error) {
        vscode.window.showErrorMessage(
          `Could not update ${element.agent.name}: ${error.message}`,
        );
        treeChanges.fire();
      }
    }
  });

  context.subscriptions.push(
    output,
    treeChanges,
    agentTreeView,
    registerModelPolicyTool(),
    vscode.commands.registerCommand("aro-mgmt.openModelSettings", openModelSettings),
    vscode.commands.registerCommand("aro-mgmt.openDiagnostics", () => {
      refreshDiagnostics(true);
    }),
    vscode.commands.registerCommand("aro-mgmt.runHealthCheck", async () => {
      const text = refreshDiagnostics(true);
      const requiredExtensions = [
        "UtopikPrompt.aro-agents-for-copilot",
        "UtopikPrompt.aro-skills-for-copilot",
        "GitHub.copilot-chat",
      ];
      const missing = requiredExtensions.filter(
        (extensionId) => !vscode.extensions.getExtension(extensionId),
      );
      const inactive = requiredExtensions.filter((extensionId) => {
        const extension = vscode.extensions.getExtension(extensionId);
        return extension?.isActive === false;
      });

      if (missing.length === 0 && inactive.length === 0) {
        vscode.window.showInformationMessage("Aro Management: health check passed.");
      } else {
        const issues = [];
        if (missing.length > 0) {
          issues.push(`missing ${missing.length}`);
        }
        if (inactive.length > 0) {
          issues.push(`inactive ${inactive.length}`);
        }
        vscode.window.showWarningMessage(
          `Aro Management: health check found ${issues.join(" and ")} required extension(s).`,
        );
      }
      return text;
    }),
    vscode.commands.registerCommand("aro-mgmt.showAgentContent", async (item) => {
      const document = await vscode.workspace.openTextDocument(
        vscode.Uri.file(item.agent.filePath),
      );
      await vscode.window.showTextDocument(document, { preview: true });
    }),
    vscode.commands.registerCommand("aro-mgmt.copyDiagnostics", async () => {
      const text = refreshDiagnostics(false);
      await vscode.env.clipboard.writeText(text);
      vscode.window.showInformationMessage("Aro Management diagnostics copied.");
    }),
  );
}

function deactivate() {}

module.exports = { activate, deactivate };
