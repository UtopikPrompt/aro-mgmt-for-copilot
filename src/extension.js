const vscode = require("vscode");
const { collectDiagnostics } = require("./diagnostics");
const {
  AGENT_EXTENSION_ID,
  DISABLED_AGENTS_KEY,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  isAlwaysEnabled,
} = require("./agentManager");

async function activate(context) {
  const output = vscode.window.createOutputChannel("Aro Management");
  const treeChanges = new vscode.EventEmitter();
  const agentExtension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);

  if (agentExtension) {
    for (const agent of agentExtension.packageJSON?.contributes?.chatAgents ?? []) {
      const id = getAgentId(agent.path);
      await vscode.commands.executeCommand(
        "setContext",
        getDisabledContextKey(id),
        !isAlwaysEnabled(id) && disabledAgents.includes(id),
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

  function toAgentNode(agent, { checkable = true, description } = {}) {
    const node = new vscode.TreeItem(agent.name, vscode.TreeItemCollapsibleState.None);
    node.id = `aro-mgmt.agent.${agent.id}`;
    node.agent = agent;
    node.contextValue = "agent";
    node.description = description;
    if (checkable) {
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
      if (element?.members) {
        return element.members.map((agent) => toAgentNode(agent, { description: "" }));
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
        if (!group.advisor) {
          const header = new vscode.TreeItem(group.name, vscode.TreeItemCollapsibleState.Expanded);
          header.members = group.members;
          return header;
        }
        const header = toAgentNode(group.advisor, {
          description: `${group.name} domain`,
        });
        header.collapsibleState = group.members.length > 0
          ? vscode.TreeItemCollapsibleState.Expanded
          : vscode.TreeItemCollapsibleState.None;
        header.tooltip = `${group.advisor.name} represents the ${group.name} domain.`;
        header.members = group.members;
        return header;
      });
      return [...orchestrator, ...domains];
    },
  };

  const agentTreeView = vscode.window.createTreeView("aro-mgmt.agentManagement", {
    treeDataProvider: agentManagerTree,
  });
  agentTreeView.onDidChangeCheckboxState(async (event) => {
    for (const [element, state] of event.items) {
      if (!element.agent || isAlwaysEnabled(element.agent.id)) {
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
