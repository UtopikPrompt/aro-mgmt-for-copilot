import test from "node:test";
import assert from "node:assert/strict";
import path from "node:path";
import { createRequire } from "node:module";
import {
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync,
} from "node:fs";
import { tmpdir } from "node:os";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  checkMarketplaceRegistered,
  ensureMarketplaceRegistered,
  MARKETPLACE_TARGET,
} = require("../dist/host/marketplace-detection.cjs");
const {
  getCopilotPluginInstallationDetails,
  getCopilotPluginInstallationStates,
} = require("../dist/host/agent-manager.cjs");
const {
  ARO_MARKETPLACE_CATALOG,
  getAroMarketplaceCatalogItem,
  getAroMarketplacePluginNames,
} = require("../dist/host/marketplace-catalog.cjs");
const {
  isAroAgentsPluginInstalled,
  isLocalDesktopEnvironment,
  openPluginInstallLink,
} = require("../dist/host/marketplace-notification.cjs");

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

test("Plugin installation details verify monitor versions and conflicts", () => {
  const copilotHome = mkdtempSync(
    path.join(tmpdir(), "aro-mgmt-plugin-details-"),
  );
  const pluginDirectory = path.join(
    copilotHome,
    "installed-plugins",
    "aro-marketplace",
    "aro-agent-monitor",
  );
  const manifestPath = path.join(pluginDirectory, "plugin.json");
  const syncedRoot = path.join(copilotHome, "synced-plugins");
  const syncedManifestPath = path.join(
    syncedRoot,
    "aro-marketplace",
    "nonce",
    ".plugin",
    "plugin.json",
  );

  try {
    assert.deepEqual(
      getCopilotPluginInstallationDetails(["aro-agent-monitor"], copilotHome),
      {
        "aro-agent-monitor": {
          state: "Missing",
          version: null,
          versions: [],
          reason: "not-installed",
        },
      },
    );

    mkdirSync(pluginDirectory, { recursive: true });
    writeFileSync(manifestPath, JSON.stringify({
      name: "aro-agent-monitor",
      version: "0.1.2",
    }));
    assert.deepEqual(
      getCopilotPluginInstallationDetails(["aro-agent-monitor"], copilotHome),
      {
        "aro-agent-monitor": {
          state: "Installed",
          version: "0.1.2",
          versions: ["0.1.2"],
          reason: null,
        },
      },
    );

    writeFileSync(manifestPath, JSON.stringify({
      name: "aro-agent-monitor",
      version: "0.1.3",
    }));
    assert.equal(
      getCopilotPluginInstallationDetails(
        ["aro-agent-monitor"],
        copilotHome,
      )["aro-agent-monitor"].version,
      "0.1.3",
    );

    writeFileSync(manifestPath, JSON.stringify({
      name: "aro-agent-monitor",
    }));
    const unreadableVersion = getCopilotPluginInstallationDetails(
      ["aro-agent-monitor"],
      copilotHome,
    )["aro-agent-monitor"];
    assert.deepEqual(unreadableVersion, {
      state: "Unknown",
      version: null,
      versions: [],
      reason: "unreadable-version",
    });
    assert.equal(
      getCopilotPluginInstallationStates(
        ["aro-agent-monitor"],
        copilotHome,
      )["aro-agent-monitor"],
      "Installed",
    );

    writeFileSync(manifestPath, JSON.stringify({
      name: "aro-agent-monitor",
      version: "0.1.3",
    }));
    mkdirSync(path.dirname(syncedManifestPath), { recursive: true });
    writeFileSync(syncedManifestPath, JSON.stringify({
      name: "aro-agent-monitor",
      version: "0.1.2",
    }));
    assert.deepEqual(
      getCopilotPluginInstallationDetails(
        ["aro-agent-monitor"],
        copilotHome,
        { syncedPluginRoots: [syncedRoot] },
      )["aro-agent-monitor"],
      {
        state: "Unknown",
        version: null,
        versions: ["0.1.2", "0.1.3"],
        reason: "conflicting-versions",
      },
    );
  } finally {
    rmSync(copilotHome, { recursive: true, force: true });
  }
});

test("Marketplace notification uses canonical plugin installed state", () => {
  assert.equal(typeof isAroAgentsPluginInstalled, "function");
});

test("Remote plugin install blocks deep links and uses native source install with no arguments", async () => {
  const openedUris = [];
  const parsedUris = [];
  const commandCalls = [];
  let warningMessage;
  let warningActions;
  const vscode = {
    env: {
      remoteName: "ssh-remote",
      appName: "Visual Studio Code",
      uiKind: 1,
      openExternal: async (uri) => {
        openedUris.push(uri);
        return true;
      },
    },
    Uri: {
      parse: (value) => {
        parsedUris.push(value);
        return { value };
      },
    },
    commands: {
      executeCommand: async (...args) => commandCalls.push(args),
    },
    window: {
      showWarningMessage: async (message, ...actions) => {
        warningMessage = message;
        warningActions = actions;
        return "Install from Source";
      },
    },
  };

  assert.equal(isLocalDesktopEnvironment(vscode), false);
  const result = await openPluginInstallLink(vscode, "aro-agents");
  assert.deepEqual(result, { opened: false, reason: "remote-or-web" });
  assert.equal(
    warningMessage,
    "Plugin installation is available through VS Code plugin management in this session.",
  );
  assert.deepEqual(warningActions, ["Manage Plugins", "Install from Source"]);
  assert.deepEqual(commandCalls, [
    ["workbench.action.chat.installPluginFromSource"],
  ]);
  assert.deepEqual(parsedUris, []);
  assert.deepEqual(openedUris, []);
});

test("Remote plugin install routes Manage Plugins to the native command", async () => {
  const commandCalls = [];
  const vscode = {
    env: {
      remoteName: "dev-container",
      appName: "Visual Studio Code",
      uiKind: 1,
      openExternal: async () => {
        assert.fail("remote installs must not open external URLs");
      },
    },
    commands: {
      executeCommand: async (...args) => commandCalls.push(args),
    },
    window: {
      showWarningMessage: async (message, ...actions) => {
        assert.equal(
          message,
          "Plugin installation is available through VS Code plugin management in this session.",
        );
        assert.deepEqual(actions, ["Manage Plugins", "Install from Source"]);
        return "Manage Plugins";
      },
    },
  };

  const result = await openPluginInstallLink(vscode, "aro-skills");
  assert.deepEqual(result, { opened: false, reason: "remote-or-web" });
  assert.deepEqual(commandCalls, [
    ["workbench.action.chat.managePlugins"],
  ]);
});

test("Plugin install links block affirmative web contexts only", async () => {
  for (const env of [
    { remoteName: null, appName: "Visual Studio Code", uiKind: 2 },
    { remoteName: null, appName: "Visual Studio Code", uiKind: "web" },
    { remoteName: null, appName: "Visual Studio Code for vscode.dev", uiKind: 1 },
    { remoteName: null, appName: "GitHub.dev Web", uiKind: 1 },
  ]) {
    const vscode = {
      env: {
        ...env,
        openExternal: async () => {
          assert.fail("web installs must not open external URLs");
        },
      },
      Uri: {
        parse: () => {
          assert.fail("web installs must not generate plugin deep links");
        },
      },
      window: {
        showWarningMessage: async (message, ...actions) => {
          assert.equal(
            message,
            "Plugin installation is available through VS Code plugin management in this session.",
          );
          assert.deepEqual(actions, ["Manage Plugins", "Install from Source"]);
        },
      },
    };

    assert.equal(isLocalDesktopEnvironment(vscode), false);
    const result = await openPluginInstallLink(vscode, "aro-agents");
    assert.deepEqual(result, { opened: false, reason: "remote-or-web" });
  }

  assert.equal(
    isLocalDesktopEnvironment({
      env: {
        remoteName: null,
        appName: "Unknown Code Host",
        uiKind: 1,
      },
    }),
    true,
  );
});

test("Desktop plugin install offers copy and marketplace fallback when external opening fails", async () => {
  const vscode = {
    env: {
      remoteName: null,
      appName: "Visual Studio Code",
      uiKind: 1,
      openExternal: async () => false,
      clipboard: { writeText: async () => {} },
    },
    Uri: { parse: (value) => ({ value }) },
    ConfigurationTarget: { Global: 1 },
    workspace: {
      getConfiguration: () => ({
        inspect: () => ({
          globalValue: [MARKETPLACE_TARGET],
          workspaceValue: undefined,
          workspaceFolderValue: undefined,
        }),
        get: () => [MARKETPLACE_TARGET],
        update: async () => {},
      }),
    },
    window: {
      showWarningMessage: async (message) => {
        assert.match(message, /local VS Code desktop window/i);
        return "Copy Plugin Link";
      },
      showInformationMessage: async () => {},
    },
  };
  assert.equal(isLocalDesktopEnvironment(vscode), true);
  const result = await openPluginInstallLink(vscode, "aro-skills");
  assert.deepEqual(result, { opened: false, reason: "desktop-open-failed" });
});

test("Local desktop opens plugin install link successfully", async () => {
  const openedUris = [];
  const vscode = {
    env: {
      remoteName: null,
      appName: "Visual Studio Code",
      uiKind: 1,
      openExternal: async (uri) => {
        openedUris.push(uri.value);
        return true;
      },
    },
    Uri: { parse: (value) => ({ value }) },
    ConfigurationTarget: { Global: 1 },
    workspace: {
      getConfiguration: () => ({
        inspect: () => ({
          globalValue: [MARKETPLACE_TARGET],
          workspaceValue: undefined,
          workspaceFolderValue: undefined,
        }),
        get: () => [MARKETPLACE_TARGET],
        update: async () => {},
      }),
    },
  };

  assert.equal(isLocalDesktopEnvironment(vscode), true);
  const result = await openPluginInstallLink(vscode, "aro-agents");
  assert.deepEqual(result, { opened: true, reason: null });
  assert.deepEqual(openedUris, [
    "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-agents&harness=copilot",
  ]);
});

test("Desktop plugin install handles synchronous throws, promise rejections, and rejecting thenables", async () => {
  const openers = [
    () => { throw new Error("synchronous open failure"); },
    async () => { throw new Error("promise rejection"); },
    () => ({
      then(_resolve, reject) {
        reject(new Error("thenable rejection"));
      },
    }),
  ];

  for (const openExternal of openers) {
    const vscode = {
      env: {
        remoteName: null,
        appName: "Visual Studio Code",
        uiKind: 1,
        openExternal,
        clipboard: { writeText: async () => {} },
      },
      Uri: { parse: (value) => ({ value }) },
      ConfigurationTarget: { Global: 1 },
      workspace: {
        getConfiguration: () => ({
          inspect: () => ({
            globalValue: [MARKETPLACE_TARGET],
            workspaceValue: undefined,
            workspaceFolderValue: undefined,
          }),
          get: () => [MARKETPLACE_TARGET],
          update: async () => {},
        }),
      },
      window: {
        showWarningMessage: async () => undefined,
        showInformationMessage: async () => {},
      },
    };

    const result = await openPluginInstallLink(vscode, "aro-agent-monitor");
    assert.deepEqual(result, {
      opened: false,
      reason: "desktop-open-failed",
    });
  }
});

test("Desktop plugin install opens the Marketplace web fallback when selected", async () => {
  const openedUris = [];
  const vscode = {
    env: {
      remoteName: null,
      appName: "Visual Studio Code",
      uiKind: 1,
      openExternal: async (uri) => {
        openedUris.push(uri.value);
        return openedUris.length === 1 ? false : true;
      },
    },
    Uri: { parse: (value) => ({ value }) },
    ConfigurationTarget: { Global: 1 },
    workspace: {
      getConfiguration: () => ({
        inspect: () => ({
          globalValue: [MARKETPLACE_TARGET],
          workspaceValue: undefined,
          workspaceFolderValue: undefined,
        }),
        get: () => [MARKETPLACE_TARGET],
        update: async () => {},
      }),
    },
    window: {
      showWarningMessage: async () => "Open Marketplace",
    },
  };

  const result = await openPluginInstallLink(vscode, "aro-skills");
  assert.deepEqual(result, { opened: false, reason: "desktop-open-failed" });
  assert.deepEqual(openedUris, [
    "vscode://chat-plugin/install?source=UtopikPrompt%2Faro-marketplace&plugin=aro-skills&harness=copilot",
    "https://github.com/UtopikPrompt/aro-marketplace",
  ]);
});

test("Marketplace notification and install actions register before external action", () => {
  const notificationSource = readFileSync(
    fileURLToPath(new URL("../dist/host/marketplace-notification.cjs", import.meta.url)),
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
    /async function openPluginInstallLink[\s\S]*?getAroMarketplaceCatalogItem\(pluginName\)/,
  );
  assert.match(
    notificationSource,
    /async function openPluginInstallLink[\s\S]*?await ensureMarketplaceRegistered\(vscode\)/,
  );
  assert.match(
    notificationSource,
    /async function installAroAgents[\s\S]*?openPluginInstallLink\(vscode, "aro-agents"\)/,
  );
  assert.match(
    notificationSource,
    /async function installAroSkills[\s\S]*?openPluginInstallLink\(vscode, "aro-skills"\)/,
  );
  assert.match(
    notificationSource,
    /async function installAroAgentMonitor[\s\S]*?openPluginInstallLink\(vscode, "aro-agent-monitor"\)/,
  );
});

test("Marketplace browse routes through the plugin view, never the Customizations browse command", () => {
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
    "utf8",
  );
  const registration = extensionSource.match(
    /vscode\.commands\.registerCommand\("aro-mgmt\.openMarketplace"[\s\S]*?\n\s*\}\),/,
  )?.[0];

  assert.ok(registration);
  assert.doesNotMatch(registration, /ensureMarketplaceRegistered\(vscode\)/);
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

test("Add Aro Marketplace command and tree expose the plus icon", () => {
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
    "utf8",
  );
  assert.match(
    extensionSource,
    /statusNode\(\s*"Add Aro's Marketplace",\s*"",\s*"add",\s*\)/,
  );

  const packageJson = JSON.parse(readFileSync(
    fileURLToPath(new URL("../package.json", import.meta.url)),
    "utf8",
  ));
  assert.equal(
    packageJson.contributes.commands.some(
      (entry) =>
        entry.command === "aro-mgmt.addMarketplace"
        && entry.title === "Aro Management: Add Aro's Marketplace"
        && entry.icon === "$(add)",
    ),
    true,
  );
  assert.equal(
    packageJson.contributes.menus.commandPalette.some(
      (entry) =>
        entry.command === "aro-mgmt.addMarketplace"
        && entry.when === "aro-mgmt.marketplaceRegistered == false",
    ),
    true,
  );
});

test("Marketplace tree keeps plugin cards and exactly one Marketplace refresh", () => {
  const extensionSource = readFileSync(
    fileURLToPath(new URL("../src/extension.ts", import.meta.url)),
    "utf8",
  );
  assert.match(extensionSource, /let pluginInstallationStatesCache:/);
  assert.match(extensionSource, /registered \? "Aro agents" : "Install Aro agents"/);
  assert.match(extensionSource, /registered \? "Aro skills" : "Install Aro skills"/);
  assert.match(extensionSource, /statusNode\(monitorAction\.label,/);
  assert.match(extensionSource, /"Install Aro Agent Monitor"/);
  assert.match(extensionSource, /"Update Aro Agent Monitor"/);
  assert.match(extensionSource, /label: "Aro Agent Monitor"/);
  assert.match(extensionSource, /label: registered[\s\S]*"Aro Agent Monitor"[\s\S]*"Install Aro Agent Monitor"/);
  assert.match(extensionSource, /"aro-mgmt\.refreshMarketplaceStatus"/);
  assert.match(extensionSource, /monitorAction\.command === null/);
  assert.match(extensionSource, /getCopilotPluginInstallationDetails/);
  assert.doesNotMatch(extensionSource, /statusNode\("Install",|statusNode\("Update",/);
  assert.match(extensionSource, /contextValue = "marketplace"/);
  assert.doesNotMatch(extensionSource, /statusNode\("Refresh"/);
  assert.doesNotMatch(extensionSource, /statusNode\("Manage"/);
  assert.doesNotMatch(extensionSource, /aro-mgmt\.managePlugins/);
  assert.match(extensionSource, /"Add Aro's Marketplace"/);
  const marketplaceActions = extensionSource.match(
    /const marketplace = sectionNode\("Marketplace"[\s\S]*?\n\s*\]\);/,
  )?.[0];
  assert.ok(marketplaceActions);
  assert.match(
    marketplaceActions,
    /Browse Aro's Marketplace[\s\S]*marketplaceRegisteredCache === false\s*\?[\s\S]*Add Aro's Marketplace[\s\S]*: null/,
  );
  assert.match(
    extensionSource,
    /marketplaceRegisteredCache = await checkMarketplaceRegisteredImpl\(vscode\);[\s\S]*executeCommand\(\s*"setContext",\s*"aro-mgmt\.marketplaceRegistered",\s*marketplaceRegisteredCache/,
  );
  assert.doesNotMatch(extensionSource, /"Registered"|"Not registered"/);
  assert.doesNotMatch(extensionSource, /marketplace\.description = marketplaceRegisteredCache/);
  assert.doesNotMatch(extensionSource, /Reinstall Agents|Reinstall Skills|Reinstall \/ Update Canvas|Checking Agents|Checking Skills|Checking Canvas/);
  assert.doesNotMatch(extensionSource, /Agents install unavailable|Skills install unavailable|Canvas install unavailable/);
  assert.match(extensionSource, /Use Browse Marketplace/);
  assert.match(extensionSource, /Installing Aro Agents is unavailable/);
  assert.match(extensionSource, /Installing Aro Skills is unavailable/);
  assert.match(extensionSource, /Installing Aro Agent Monitor is unavailable/);
  assert.doesNotMatch(extensionSource, /Aro Agent Monitor repository|openAroAgentMonitorRepository/);
  assert.match(extensionSource, /aro-mgmt\.installAroAgentMonitor/);
  assert.match(extensionSource, /aro-mgmt\.updateAroAgentMonitor/);
  assert.doesNotMatch(extensionSource, /Refresh Agents status|Refresh Skills status|Refresh Canvas status/);
  assert.match(extensionSource, /accessibilityInformation = \{ label:/);
  assert.match(extensionSource, /aro-mgmt\.refreshMarketplaceStatus/);
  assert.doesNotMatch(extensionSource, /Refresh Agents status|Refresh Skills status|Refresh Canvas status/);
  assert.match(extensionSource, /"aro-mgmt\.addMarketplace", async \(\) => \{\s*const choice = await vscode\.window\.showWarningMessage\([\s\S]*?\{ modal: true \}[\s\S]*?if \(choice !== "Add"\) return;[\s\S]*?ensureMarketplaceRegistered\(vscode\)/);
  assert.doesNotMatch(extensionSource, /Copilot Chat plugin management is unavailable/);
  assert.match(extensionSource, /"Open Marketplace"[\s\S]*"Refresh"/);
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
    false,
  );
  assert.equal(
    packageJson.contributes.menus["view/item/context"].some(
      (entry) =>
        entry.command === "aro-mgmt.refreshMarketplaceStatus"
        && entry.when.includes("viewItem == marketplace")
        && entry.group === "inline",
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
