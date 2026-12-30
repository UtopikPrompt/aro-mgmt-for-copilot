import { checkMarketplaceRegistered, ensureMarketplaceRegistered } from "./marketplace-detection";
import { getCopilotPluginInstallationStates } from "./agent-manager";
import { getAroMarketplaceCatalogItem } from "./marketplace-catalog";

const MARKETPLACE_WEB_URL = "https://github.com/UtopikPrompt/aro-marketplace";
const LOCAL_PLUGIN_LINK_MESSAGE =
  "This plugin link can only be opened in a local VS Code desktop window. Open this command in your local VS Code instance.";
const REMOTE_OR_WEB_PLUGIN_MESSAGE =
  "Plugin installation is available through VS Code plugin management in this session.";

function isLocalDesktopEnvironment(vscode: typeof import("vscode")): boolean {
  const uiKind: unknown = vscode?.env?.uiKind;
  const appName = vscode?.env?.appName;
  const remoteName = vscode?.env?.remoteName;
  if (remoteName) return false;
  if (uiKind === 2 || uiKind === "web" || uiKind === "Web") return false;
  if (
    typeof appName === "string"
    && /vscode\.dev|github\.dev/i.test(appName)
  ) return false;
  return true;
}

async function tryOpenExternal(vscode: typeof import("vscode"), uri: import("vscode").Uri): Promise<boolean> {
  try {
    return await vscode.env.openExternal(uri);
  } catch {
    return false;
  }
}

interface PluginInstallResult {
  readonly opened: boolean;
  readonly reason: "remote-or-web" | "desktop-open-failed" | null;
}

async function openPluginInstallLink(vscode: typeof import("vscode"), pluginName: string): Promise<PluginInstallResult> {
  const item = getAroMarketplaceCatalogItem(pluginName);
  if (!item) throw new Error(`Unknown Aro Marketplace plugin: ${pluginName}`);

  if (!isLocalDesktopEnvironment(vscode)) {
    const choice = await vscode.window.showWarningMessage(
      REMOTE_OR_WEB_PLUGIN_MESSAGE,
      "Manage Plugins",
      "Install from Source",
    );
    if (choice === "Manage Plugins") {
      await vscode.commands.executeCommand(
        "workbench.action.chat.managePlugins",
      );
    } else if (choice === "Install from Source") {
      await vscode.commands.executeCommand(
        "workbench.action.chat.installPluginFromSource",
      );
    }
    return { opened: false, reason: "remote-or-web" };
  }

  await ensureMarketplaceRegistered(vscode);
  const uri = vscode.Uri.parse(item.installPath);
  const opened = await tryOpenExternal(vscode, uri);
  if (opened === false) {
    const choice = await vscode.window.showWarningMessage(
      LOCAL_PLUGIN_LINK_MESSAGE,
      "Copy Plugin Link",
      "Open Marketplace",
    );
    if (choice === "Copy Plugin Link") {
      await vscode.env.clipboard.writeText(item.installPath);
      await vscode.window.showInformationMessage(
        "Plugin link copied. Open it in a local VS Code desktop window.",
      );
    } else if (choice === "Open Marketplace") {
      await tryOpenExternal(vscode, vscode.Uri.parse(MARKETPLACE_WEB_URL));
    }
    return { opened: false, reason: "desktop-open-failed" };
  }
  return { opened: true, reason: null };
}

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
async function showMarketplaceNotification(
  vscode: typeof import("vscode"),
  context: import("vscode").ExtensionContext,
): Promise<void> {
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
async function installAroAgents(vscode: typeof import("vscode")): Promise<PluginInstallResult> {
  try {
    return await openPluginInstallLink(vscode, "aro-agents");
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
async function installAroSkills(vscode: typeof import("vscode")): Promise<PluginInstallResult> {
  try {
    return await openPluginInstallLink(vscode, "aro-skills");
  } catch (error) {
    console.error("Failed to install Aro skills:", error);
    throw error;
  }
}

/**
 * Install Aro Agent Monitor from the marketplace.
 * Targets UtopikPrompt/aro-marketplace with aro-agent-monitor and harness=copilot.
 * @param {vscode} vscode - VS Code API
 */
async function installAroAgentMonitor(vscode: typeof import("vscode")): Promise<PluginInstallResult> {
  try {
    return await openPluginInstallLink(vscode, "aro-agent-monitor");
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
export { isAroAgentsPluginInstalled,
  isLocalDesktopEnvironment,
  openPluginInstallLink,
  showMarketplaceNotification,
  installAroAgents,
  installAroSkills,
  installAroAgentMonitor, };