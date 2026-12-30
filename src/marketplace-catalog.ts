const ARO_MARKETPLACE_CATALOG = Object.freeze([
  Object.freeze({
    name: "aro-agents",
    displayName: "Aro Agents",
    description: "Specialist worker agents for GitHub Copilot.",
    publisher: "UtopikPrompt",
    owner: "UtopikPrompt",
    category: "Agent",
    repositoryUrl: "https://github.com/UtopikPrompt/aro-agents-for-copilot",
    repository: "UtopikPrompt/aro-agents-for-copilot",
    version: "0.0.12",
    installPath: "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agents&harness=copilot",
  }),
  Object.freeze({
    name: "aro-skills",
    displayName: "Aro Skills",
    description: "Reusable workflow skills for GitHub Copilot.",
    publisher: "UtopikPrompt",
    owner: "UtopikPrompt",
    category: "Skill",
    repositoryUrl: "https://github.com/UtopikPrompt/aro-skills-for-copilot",
    repository: "UtopikPrompt/aro-skills-for-copilot",
    version: "0.0.7",
    installPath: "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-skills&harness=copilot",
  }),
  Object.freeze({
    name: "aro-agent-monitor",
    displayName: "Aro Agent Monitor",
    description: "A live Copilot canvas for monitoring session agent activity.",
    publisher: "UtopikPrompt",
    owner: "UtopikPrompt",
    category: "Canvas",
    repositoryUrl: "https://github.com/UtopikPrompt/aro-canvas-for-copilot",
    repository: "UtopikPrompt/aro-canvas-for-copilot",
    version: "0.1.3",
    installPath: "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agent-monitor&harness=copilot",
  }),
]);

function getAroMarketplacePluginNames(): readonly string[] {
  return ARO_MARKETPLACE_CATALOG.map((item) => item.name);
}

function getAroMarketplaceCatalogItem(name: string): (typeof ARO_MARKETPLACE_CATALOG)[number] | null {
  return ARO_MARKETPLACE_CATALOG.find((item) => item.name === name) ?? null;
}

export { ARO_MARKETPLACE_CATALOG,
  getAroMarketplacePluginNames,
  getAroMarketplaceCatalogItem, };