import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  checkMarketplaceRegistered,
  ensureMarketplaceRegistered,
  MARKETPLACE_TARGET,
} = require("../src/marketplaceDetection.js");
const {
  getCopilotPluginInstallationStates,
} = require("../src/agentManager.js");
const {
  ARO_MARKETPLACE_CATALOG,
  getAroMarketplaceCatalogItem,
  getAroMarketplacePluginNames,
} = require("../src/marketplaceCatalog.js");
const {
  isAroAgentsPluginInstalled,
} = require("../src/marketplaceNotification.js");

test("Aro Agent Monitor is a complete local Marketplace catalog item", () => {
  assert.deepEqual(
    getAroMarketplacePluginNames(),
    ["aro-agents", "aro-skills", "aro-agent-monitor"],
  );
  assert.equal(
    getAroMarketplaceCatalogItem("aro-agent-monitor")?.displayName,
    "Aro Agent Monitor",
  );
  assert.deepEqual(
    ARO_MARKETPLACE_CATALOG.find((item) => item.name === "aro-agent-monitor"),
    {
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
    },
  );
});

test("Marketplace status falls back to configuration value when inspection is unavailable", async () => {
  const vscode = {
    workspace: {
      getConfiguration: () => ({
        inspect: () => undefined,
        get: (key) => key === "plugins.marketplaces"
          ? [MARKETPLACE_TARGET]
          : undefined,
      }),
    },
  };

  assert.equal(await checkMarketplaceRegistered(vscode), true);
});

test("Concurrent Marketplace registration shares one update and one result", async () => {
  let updateCount = 0;
  let globalValue = [];
  const configuration = {
    inspect: () => ({
      globalValue,
      workspaceValue: undefined,
      workspaceFolderValue: undefined,
    }),
    get: () => globalValue,
    update: async (_key, value) => {
      updateCount += 1;
      globalValue = value;
    },
  };
  const vscode = {
    workspace: {
      getConfiguration: () => configuration,
    },
    ConfigurationTarget: { Global: "Global" },
  };

  const results = await Promise.all([
    ensureMarketplaceRegistered(vscode),
    ensureMarketplaceRegistered(vscode),
  ]);

  assert.deepEqual(results, [true, true]);
  assert.equal(updateCount, 1);
  assert.equal(globalValue.includes(MARKETPLACE_TARGET), true);
});

test("Missing plugin directories report Missing instead of Unknown", () => {
  const missingHome = path.join(
    fileURLToPath(new URL("../test", import.meta.url)),
    ".missing-copilot-home",
  );
  const states = getCopilotPluginInstallationStates(
    ["aro-agents", "aro-skills", "aro-agent-monitor"],
    missingHome,
  );

  assert.deepEqual(states, {
    "aro-agents": "Missing",
    "aro-skills": "Missing",
    "aro-agent-monitor": "Missing",
  });
});

test("Marketplace notification uses canonical plugin installed state", () => {
  assert.equal(typeof isAroAgentsPluginInstalled, "function");
});

test("Marketplace notification and install actions register before external action", () => {
  const notificationSource = readFileSync(
    fileURLToPath(new URL("../src/marketplaceNotification.js", import.meta.url)),
    "utf8",
  );
  assert.match(notificationSource, /getCopilotPluginInstallationStates/);
  assert.match(notificationSource, /states\["aro-agents"\] === "Installed"/);
  assert.doesNotMatch(notificationSource, /CANONICAL_ARO_AGENT_IDS|hasAroAgentsPresentSync|const agents = getAgents/);
  assert.match(
    notificationSource,
    /await ensureMarketplaceRegistered\(vscode\)[\s\S]*executeCommand\("aro-mgmt\.openMarketplace"\)/,
  );
  assert.match(
    notificationSource,
    /async function installAroAgents[\s\S]*?await ensureMarketplaceRegistered\(vscode\)[\s\S]*?plugin=aro-agents/,
  );
  assert.match(
    notificationSource,
    /async function installAroSkills[\s\S]*?await ensureMarketplaceRegistered\(vscode\)[\s\S]*?plugin=aro-skills/,
  );
  assert.match(
    notificationSource,
    /async function installAroAgentMonitor[\s\S]*?await ensureMarketplaceRegistered\(vscode\)[\s\S]*?plugin=aro-agent-monitor/,
  );
});

test("Marketplace browse routes through the plugin view, never the Customizations browse command", () => {
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const registration = extensionSource.match(
    /vscode\.commands\.registerCommand\("aro-mgmt\.openMarketplace"[\s\S]*?\n\s*\}\),/,
  )?.[0];

  assert.ok(registration);
  assert.match(registration, /ensureMarketplaceRegistered\(vscode\)/);
  assert.match(registration, /workbench\.action\.chat\.managePlugins/);
  assert.match(registration, /https:\/\/github\.com\/UtopikPrompt\/aro-marketplace/);
  assert.doesNotMatch(registration, /aiCustomization\.openMarketplace/);
  assert.doesNotMatch(registration, /pluginMarketplaces\.github:/);

  const packageJson = JSON.parse(readFileSync(
    fileURLToPath(new URL("../package.json", import.meta.url)),
    "utf8",
  ));
  assert.equal(
    packageJson.activationEvents.includes("onCommand:aro-mgmt.openMarketplace"),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aro-mgmt.openMarketplace"
        && entry.title === "Aro Management: Browse Marketplace",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aiCustomization.openMarketplace",
    ),
    false,
  );
});

test("Marketplace tree keeps plugin cards and exactly one Marketplace refresh", () => {
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  assert.match(extensionSource, /let pluginInstallationStatesCache = null/);
  assert.match(extensionSource, /Reinstall Agents/);
  assert.match(extensionSource, /Reinstall Skills/);
  assert.match(extensionSource, /Reinstall \/ Update Canvas/);
  assert.match(extensionSource, /Install Agents/);
  assert.match(extensionSource, /Install Skills/);
  assert.match(extensionSource, /Install Canvas/);
  assert.match(extensionSource, /Agents install unavailable/);
  assert.match(extensionSource, /Skills install unavailable/);
  assert.match(extensionSource, /Canvas install unavailable/);
  assert.match(extensionSource, /Use Manage Plugins or Browse Marketplace/);
  assert.match(extensionSource, /Installing Aro Agents is unavailable/);
  assert.match(extensionSource, /Installing Aro Skills is unavailable/);
  assert.match(extensionSource, /Installing Aro Agent Monitor is unavailable/);
  assert.doesNotMatch(extensionSource, /Aro Agent Monitor repository|openAroAgentMonitorRepository/);
  assert.match(extensionSource, /aro-mgmt\.installAroAgentMonitor/);
  assert.match(extensionSource, /aro-mgmt\.updateAroAgentMonitor/);
  assert.doesNotMatch(extensionSource, /Refresh Agents status|Refresh Skills status|Refresh Canvas status/);
  assert.match(extensionSource, /Refresh Marketplace status/);
  assert.match(extensionSource, /accessibilityInformation = \{ label:/);
  assert.match(extensionSource, /aro-mgmt\.refreshMarketplaceStatus/);
  assert.doesNotMatch(extensionSource, /Refresh Agents status|Refresh Skills status|Refresh Canvas status/);
  assert.equal(
    (extensionSource.match(/statusNode\("Refresh Marketplace status"/g) ?? []).length,
    1,
  );
  assert.match(extensionSource, /command: "aro-mgmt\.managePlugins"/);
  assert.match(extensionSource, /Copilot Chat plugin management is unavailable/);
  assert.match(extensionSource, /"Refresh status"[\s\S]*"Open Marketplace"/);
  assert.doesNotMatch(extensionSource, /Update Aro Agents|Uninstall Aro Agents|Update Aro Skills|Uninstall Aro Skills/);
  assert.doesNotMatch(extensionSource, /<button[^>]*><button/);

  const packageJson = JSON.parse(readFileSync(
    fileURLToPath(new URL("../package.json", import.meta.url)),
    "utf8",
  ));
  assert.equal(
    packageJson.activationEvents.includes(
      "onCommand:aro-mgmt.refreshMarketplaceStatus",
    ),
    true,
  );
  assert.equal(
    packageJson.activationEvents.includes(
      "onCommand:aro-mgmt.managePlugins",
    ),
    true,
  );
  assert.equal(
    packageJson.activationEvents.includes(
      "onCommand:aro-mgmt.installAroAgentMonitor",
    ),
    true,
  );
  assert.equal(
    packageJson.activationEvents.includes(
      "onCommand:aro-mgmt.updateAroAgentMonitor",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aro-mgmt.refreshMarketplaceStatus",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aro-mgmt.managePlugins",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aro-mgmt.installAroAgentMonitor",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) => entry.command === "aro-mgmt.updateAroAgentMonitor",
    ),
    true,
  );
});
