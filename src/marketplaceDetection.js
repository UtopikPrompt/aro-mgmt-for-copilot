const fs = require("node:fs");
const path = require("node:path");

const MARKETPLACE_TARGET = "UtopikPrompt/aro-marketplace"; // Canonical source
const MARKETPLACE_ALIASES = new Set([
  MARKETPLACE_TARGET.toLowerCase(), // Canonical source
  "utopikprompt/aro-marketplace", // Legacy alias for backward compatibility
]);
let ensureMarketplaceRegistrationPromise = null;

function normalizeMarketplaceRef(ref) {
  if (!ref) return null;
  if (typeof ref === "string") {
    const normalized = ref.trim().toLowerCase();
    if (MARKETPLACE_ALIASES.has(normalized)) return MARKETPLACE_TARGET;
    return normalized;
  }
  if (typeof ref === "object" && ref !== null) {
    if (ref.source === "github" && typeof ref.repo === "string") {
      const normalized = ref.repo.trim().toLowerCase();
      if (MARKETPLACE_ALIASES.has(normalized)) return MARKETPLACE_TARGET;
      return normalized;
    }
    if (typeof ref.owner === "string" && typeof ref.repo === "string") {
      const normalized = `${ref.owner}/${ref.repo}`.trim().toLowerCase();
      if (MARKETPLACE_ALIASES.has(normalized)) return MARKETPLACE_TARGET;
      return normalized;
    }
  }
  return null;
}

async function ensureMarketplaceRegistered(vscode) {
  if (ensureMarketplaceRegistrationPromise) {
    await ensureMarketplaceRegistrationPromise;
    return false;
  }

  ensureMarketplaceRegistrationPromise = (async () => {
    const configuration = vscode.workspace.getConfiguration("chat");
    const inspection = configuration.inspect("plugins.marketplaces");
    const configuredValue = inspection
      ? inspection.globalValue
      : configuration.get("plugins.marketplaces");
    const marketplaces = configuredValue === undefined
      ? []
      : configuredValue;

    if (!Array.isArray(marketplaces)) {
      throw new Error("The chat.plugins.marketplaces setting must be an array.");
    }

    const configuredValues = inspection
      ? [
        inspection.globalValue,
        inspection.workspaceValue,
        inspection.workspaceFolderValue,
      ]
      : [configuration.get("plugins.marketplaces")];
    const alreadyRegistered = configuredValues.some(
      (value) => Array.isArray(value) && value.some(
        (marketplace) => normalizeMarketplaceRef(marketplace) === MARKETPLACE_TARGET,
      ),
    );
    if (alreadyRegistered) return false;

    await configuration.update(
      "plugins.marketplaces",
      [...marketplaces, MARKETPLACE_TARGET],
      vscode.ConfigurationTarget.Global,
    );
    return true;
  })();

  try {
    return await ensureMarketplaceRegistrationPromise;
  } finally {
    ensureMarketplaceRegistrationPromise = null;
  }
}

async function checkMarketplaceRegistered(vscode, context, marketplaceKey, options = {}) {
  try {
    if (options.includeAttestation !== false) {
      const globalStateOverride = context?.globalState?.get(marketplaceKey, false);
      if (globalStateOverride) return true;
    }

    const configuration = vscode.workspace.getConfiguration("chat");
    const marketplaces = configuration.get("plugins.marketplaces");

    if (Array.isArray(marketplaces)) {
      for (const mp of marketplaces) {
        const normalized = normalizeMarketplaceRef(mp);
        if (normalized === MARKETPLACE_TARGET) return true;
      }
    }

    try {
      const workspaceConfig = vscode.workspace.getConfiguration("chat", null);
      const workspaceMarketplaces = workspaceConfig.get("plugins.marketplaces");
      if (Array.isArray(workspaceMarketplaces)) {
        for (const mp of workspaceMarketplaces) {
          const normalized = normalizeMarketplaceRef(mp);
          if (normalized === MARKETPLACE_TARGET) return true;
        }
      }
    } catch {

    }

    try {
      const projectSettingsPath = path.join(vscode.workspace.workspaceFolders?.[0]?.uri?.fsPath || "", ".github", "copilot", "settings.json");
      const projectSettings = JSON.parse(fs.readFileSync(projectSettingsPath, "utf8"));
      const projectMarketplaces = projectSettings?.chat?.plugins?.marketplaces;
      if (Array.isArray(projectMarketplaces)) {
        for (const mp of projectMarketplaces) {
          const normalized = normalizeMarketplaceRef(mp);
          if (normalized === MARKETPLACE_TARGET) return true;
        }
      }
    } catch {

    }

    return false;
  } catch {
    return false;
  }
}

module.exports = {
  normalizeMarketplaceRef,
  ensureMarketplaceRegistered,
  checkMarketplaceRegistered,
  MARKETPLACE_TARGET,
  MARKETPLACE_ALIASES,
};
