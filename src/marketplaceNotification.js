const {
  checkMarketplaceRegistered,
  ensureMarketplaceRegistered,
} = require("./marketplaceDetection");
const {
  getCopilotPluginInstallationStates,
} = require("./agentManager");

/**
 * Use the repository-native plugin-layout detector as the canonical
 * installed-state source for the Aro Agents plugin.
 */
function isAroAgentsPluginInstalled() {
  const states = getCopilotPluginInstallationStates(["aro-agents"]);
  return states["aro-agents"] === "Installed";
}

/**
 * Show marketplace notification if conditions are met
 * Suppresses notification when:
 * - Marketplace is already registered
 * - User has dismissed the notification
 * - The Aro Agents plugin is installed
 * 
 * @param {vscode} vscode - VS Code API
 * @param {vscode.ExtensionContext} context - Extension context
 */
async function showMarketplaceNotification(vscode, context) {
  const MARKETPLACE_DISMISSED_KEY = "marketplaceNotificationDismissed";

  try {
    if (isAroAgentsPluginInstalled()) {
      return;
    }

    // Check if marketplace is already registered
    const marketplaceRegistered = await checkMarketplaceRegistered(vscode);
    if (marketplaceRegistered) {
      return;
    }

    // Check if user has dismissed the notification
    const dismissed = await context.globalState.get(MARKETPLACE_DISMISSED_KEY, false);
    if (dismissed) {
      return;
    }

    // Show the notification
    const response = await vscode.window.showInformationMessage(
      "Install the Aro agents from the marketplace to enable advanced capabilities.",
      "Install Aro Agents",
      "Dismiss"
    );

    if (response === "Install Aro Agents") {
      await ensureMarketplaceRegistered(vscode);
      await vscode.commands.executeCommand("aro-mgmt.openMarketplace");
    } else if (response === "Dismiss") {
      await context.globalState.update(MARKETPLACE_DISMISSED_KEY, true);
    }
  } catch (error) {
    // Silently fail - notification is not critical
    console.error("Failed to show marketplace notification:", error);
  }
}

/**
 * Install Aro agents from the marketplace
 * Targets UtopikPrompt/aro-marketplace with aro-agents and harness=copilot
 * @param {vscode} vscode - VS Code API
 */
async function installAroAgents(vscode) {
  try {
    await ensureMarketplaceRegistered(vscode);
    const uri = vscode.Uri.parse("vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agents&harness=copilot");
    await vscode.env.openExternal(uri);
  } catch (error) {
    console.error("Failed to install Aro agents:", error);
    throw error;
  }
}

/**
 * Install Aro skills from the marketplace
 * Targets UtopikPrompt/aro-marketplace with aro-skills and harness=copilot
 * @param {vscode} vscode - VS Code API
 */
async function installAroSkills(vscode) {
  try {
    await ensureMarketplaceRegistered(vscode);
    const uri = vscode.Uri.parse("vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-skills&harness=copilot");
    await vscode.env.openExternal(uri);
  } catch (error) {
    console.error("Failed to install Aro skills:", error);
    throw error;
  }
}

/**
 * Install or reinstall Aro Agent Monitor from the marketplace.
 * Targets UtopikPrompt/aro-marketplace with aro-agent-monitor and harness=copilot.
 * @param {vscode} vscode - VS Code API
 */
async function installAroAgentMonitor(vscode) {
  try {
    await ensureMarketplaceRegistered(vscode);
    const uri = vscode.Uri.parse("vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agent-monitor&harness=copilot");
    await vscode.env.openExternal(uri);
  } catch (error) {
    console.error("Failed to install Aro Agent Monitor:", error);
    throw error;
  }
}

/**
 * Register the Aro marketplace for plugin discovery.
 * This is intentionally idempotent: repeated calls do not add duplicate entries.
 * @param {vscode} vscode - VS Code API
 * @returns {Promise<boolean>} Whether a new global entry was added
 */
module.exports = {
  isAroAgentsPluginInstalled,
  showMarketplaceNotification,
  installAroAgents,
  installAroSkills,
  installAroAgentMonitor,
};