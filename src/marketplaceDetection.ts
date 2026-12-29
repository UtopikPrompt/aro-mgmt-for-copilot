const MARKETPLACE_TARGET = "UtopikPrompt/aro-marketplace"; // Canonical source
let ensureMarketplaceRegistrationPromise: Promise<boolean> | null = null;

function isExactCanonicalMarketplaceRef(ref: unknown): boolean {
  if (ref === MARKETPLACE_TARGET) return true;
  if (!ref || typeof ref !== "object" || Array.isArray(ref)) return false;
  const keys = Object.keys(ref).sort();
  if (keys.length === 2 && keys[0] === "repo" && keys[1] === "source") {
    return "source" in ref && "repo" in ref
      && ref.source === "github" && ref.repo === MARKETPLACE_TARGET;
  }
  if (keys.length === 2 && keys[0] === "owner" && keys[1] === "repo") {
    return "owner" in ref && "repo" in ref
      && ref.owner === "UtopikPrompt" && ref.repo === "aro-marketplace";
  }
  return false;
}

function validateMarketplaceList(value: unknown, label = "chat.plugins.marketplaces"): unknown[] {
  if (!Array.isArray(value)) {
    throw new Error(`${label} must be an array.`);
  }
  for (const entry of value) {
    if (typeof entry === "string" && entry.length > 0) continue;
    if (!entry || typeof entry !== "object" || Array.isArray(entry)) {
      throw new Error(`${label} contains a malformed entry.`);
    }
    const keys = Object.keys(entry).sort();
    const isGithubRef = keys.length === 2
      && keys[0] === "repo"
      && keys[1] === "source"
      && entry.source === "github"
      && typeof entry.repo === "string"
      && entry.repo.length > 0;
    const isOwnerRepoRef = keys.length === 2
      && keys[0] === "owner"
      && keys[1] === "repo"
      && typeof entry.owner === "string"
      && entry.owner.length > 0
      && typeof entry.repo === "string"
      && entry.repo.length > 0;
    if (!isGithubRef && !isOwnerRepoRef) {
      throw new Error(`${label} contains an unknown marketplace structure.`);
    }
  }
  return value;
}

async function ensureMarketplaceRegistered(vscode: typeof import("vscode")): Promise<boolean> {
  if (ensureMarketplaceRegistrationPromise) {
    return ensureMarketplaceRegistrationPromise;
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
    validateMarketplaceList(marketplaces);

    const configuredValues = inspection
      ? [
        inspection.globalValue,
        inspection.workspaceValue,
        inspection.workspaceFolderValue,
      ]
      : [configuration.get("plugins.marketplaces")];
    for (const value of configuredValues) {
      if (value !== undefined) validateMarketplaceList(value);
    }
    const alreadyRegistered = configuredValues.some(
      (value) => Array.isArray(value) && value.some(
        (marketplace) => isExactCanonicalMarketplaceRef(marketplace),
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

async function checkMarketplaceRegistered(vscode: typeof import("vscode")): Promise<boolean> {
  try {
    const configuration = vscode.workspace.getConfiguration("chat");
    const inspection = configuration.inspect("plugins.marketplaces");
    const configuredValues = inspection
      ? [
        inspection.globalValue,
        inspection.workspaceValue,
        inspection.workspaceFolderValue,
      ]
      : [configuration.get("plugins.marketplaces")];
    for (const value of configuredValues) {
      if (value !== undefined) validateMarketplaceList(value);
    }
    return configuredValues.some((value) =>
      Array.isArray(value)
      && value.some((entry) => isExactCanonicalMarketplaceRef(entry)));
  } catch {
    return false;
  }
}

export { isExactCanonicalMarketplaceRef,
  validateMarketplaceList,
  ensureMarketplaceRegistered,
  checkMarketplaceRegistered,
  MARKETPLACE_TARGET, };