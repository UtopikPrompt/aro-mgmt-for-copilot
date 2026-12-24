const { checkMarketplaceRegistered } = require("./marketplaceDetection");
const { getAgents } = require("./agentManager");

// Canonical Aro agent IDs that should suppress marketplace notifications
const CANONICAL_ARO_AGENT_IDS = new Set([
  "GeneralCodingSpecialist",
  "ArchitectureRecordsSpecialist",
  "AzureDevOpsSpecialist",
  "OfficeDocumentGenerator",
]);

/**
 * Check if any Aro agents are present in the agents list
 * @param {Array} agents - Array of agent objects with id property
 * @returns {boolean} - True if any Aro agent is present
 */
function hasAroAgentsPresentSync(agents) {
  if (!Array.isArray(agents)) {
    return false;
  }

  return agents.some(agent => {
    if (!agent || typeof agent !== 'object') {
      return false;
    }
    return CANONICAL_ARO_AGENT_IDS.has(agent.id);
  });
}

/**
 * Show marketplace notification if conditions are met
 * Suppresses notification when:
 * - Marketplace is already registered
 * - User has dismissed the notification
 * - Any Aro agent is present
 * 
 * @param {vscode} vscode - VS Code API
 * @param {vscode.ExtensionContext} context - Extension context
 */
async function showMarketplaceNotification(vscode, context) {
  const MARKETPLACE_DISMISSED_KEY = "marketplaceNotificationDismissed";

  try {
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

    // Check if any Aro agents are present
    const agents = await getAgents();
    if (hasAroAgentsPresentSync(agents)) {
      return;
    }

    // Show the notification
    const response = await vscode.window.showInformationMessage(
      "Install the Aro agents from the marketplace to enable advanced capabilities.",
      "Install Aro Agents",
      "Dismiss"
    );

    if (response === "Install Aro Agents") {
      await vscode.commands.executeCommand("workbench.extensions.search", "@id:UtopikPrompt aro");
    } else if (response === "Dismiss") {
      await context.globalState.update(MARKETPLACE_DISMISSED_KEY, true);
    }
  } catch (error) {
    // Silently fail - notification is not critical
    console.error("Failed to show marketplace notification:", error);
  }
}

/**
 * Get installed agents (placeholder - actual implementation in agentManager)
 * @returns {Promise<Array>} - Array of agent objects
 */
/**
 * Install Aro agents from the marketplace
 * Targets UtopikPrompt/aro-marketplace with aro-agents and harness=copilot
 * @param {vscode} vscode - VS Code API
 */
async function installAroAgents(vscode) {
  try {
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
    const uri = vscode.Uri.parse("vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-skills&harness=copilot");
    await vscode.env.openExternal(uri);
  } catch (error) {
    console.error("Failed to install Aro skills:", error);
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
  hasAroAgentsPresentSync,
  CANONICAL_ARO_AGENT_IDS,
  showMarketplaceNotification,
  installAroAgents,
  installAroSkills,
};