import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);

// Mock vscode module for showMarketplaceNotification tests
const mockVscodeBase = {
  workspace: {
    getConfiguration: () => ({
      get: () => []
    })
  },
  window: {
    showInformationMessage: async () => null
  },
  extensions: {
    getExtension: () => null
  }
};

// Test showMarketplaceNotification suppression logic with different combinations
// Mock vscode module for showMarketplaceNotification tests
const mockVscode = {
  ...mockVscodeBase,
  window: {
    ...mockVscodeBase.window,
    showInformationMessage: async () => null
  }
};

// Import the testable functions from the marketplaceNotification module
const { hasAroAgentsPresentSync, CANONICAL_ARO_AGENT_IDS } = require("../src/marketplaceNotification.js");

// Test the logic for detecting Aro agents without calling getAgents
// This tests the suppression logic that would be used in showMarketplaceNotification

test("hasAroAgentsPresent logic - no agents", async () => {
  // Simulate no Aro agents present
  const agents = [];
  const result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, false, "Should return false when no agents are present");
});

test("hasAroAgentsPresent logic - non-Aro agent", async () => {
  const agents = [{ id: "SomeOtherAgent" }];
  const result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, false, "Should return false for non-Aro agents");
});

test("hasAroAgentsPresent logic - GeneralCodingSpecialist detected", async () => {
  const agents = [{ id: "GeneralCodingSpecialist" }];
  const result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, true, "Should return true when GeneralCodingSpecialist is present");
});

test("hasAroAgentsPresent logic - multiple agents including Aro", async () => {
  const agents = [
    { id: "SomeOtherAgent" },
    { id: "GeneralCodingSpecialist" },
    { id: "ArchitectureRecordsSpecialist" }
  ];
  const result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, true, "Should return true when any Aro agent is present");
});

test("hasAroAgentsPresent logic - empty agents list", async () => {
  const agents = [];
  const result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, false, "Should return false when agents list is empty");
});

// Test the updated showMarketplaceNotification suppression logic
// This tests the logic directly without importing the full extension module
test("hasAroAgentsPresent should detect Aro agents correctly", async () => {
  // Test with no agents
  let agents = [];
  let result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, false, "Should return false when no agents are present");
  
  // Test with Aro agent present
  agents = [{ id: "GeneralCodingSpecialist" }];
  result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, true, "Should return true when Aro agent is present");
  
  // Test with non-Aro agent
  agents = [{ id: "SomeOtherAgent" }];
  result = hasAroAgentsPresentSync(agents);
  assert.strictEqual(result, false, "Should return false for non-Aro agents");
});

test("CANONICAL_ARO_AGENT_IDS contains expected agent IDs", async () => {
  assert.ok(CANONICAL_ARO_AGENT_IDS.has("GeneralCodingSpecialist"));
  assert.ok(CANONICAL_ARO_AGENT_IDS.has("ArchitectureRecordsSpecialist"));
  assert.ok(CANONICAL_ARO_AGENT_IDS.has("AzureDevOpsSpecialist"));
  assert.ok(CANONICAL_ARO_AGENT_IDS.has("OfficeDocumentGenerator"));
});

// Helper to import with mocked dependencies
async function importWithMocks(mockVscode, mockMarketplaceRegistered, mockAgents) {
  const Module = require("module");
  const originalRequire = Module.prototype.require;
  
  Module.prototype.require = function(id) {
    if (id === "vscode") {
      return mockVscode;
    }
    if (id.includes("marketplaceDetection")) {
      return { checkMarketplaceRegistered: mockMarketplaceRegistered };
    }
    if (id.includes("agentManager")) {
      return { getAgents: () => mockAgents };
    }
    return originalRequire.apply(this, arguments);
  };
  
  // Clear the require cache for marketplaceNotification
  delete require.cache[require.resolve("../src/marketplaceNotification.js")];
  
  const { showMarketplaceNotification } = require("../src/marketplaceNotification.js");
  
  // Restore
  Module.prototype.require = originalRequire;
  
  return { showMarketplaceNotification };
}

test("showMarketplaceNotification - suppresses when marketplaceRegistered is true", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => defaultValue,
      update: async () => {}
    }
  };
  
  const mockVscodeLocal = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async () => {
        throw new Error("Should not show message when marketplaceRegistered is true");
      }
    }
  };
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeLocal,
    async () => true,
    []
  );
  
  await showFn(mockVscodeLocal, mockContext);
});

test("showMarketplaceNotification - suppresses when dismissed is true", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => key === "marketplaceNotificationDismissed" ? true : defaultValue,
      update: async () => {}
    }
  };
  
  const mockVscodeLocal = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async () => {
        throw new Error("Should not show message when dismissed is true");
      }
    }
  };
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeLocal,
    async () => false,
    []
  );
  
  await showFn(mockVscodeLocal, mockContext);
});

test("showMarketplaceNotification - suppresses when Aro agents are present", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => defaultValue,
      update: async () => {}
    }
  };
  
  const mockVscodeLocal = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async () => {
        throw new Error("Should not show message when Aro agents are present");
      }
    }
  };
  
  const mockAgents = [
    { id: "GeneralCodingSpecialist" },
    { id: "ArchitectureRecordsSpecialist" }
  ];
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeLocal,
    async () => false,
    mockAgents
  );
  
  await showFn(mockVscodeLocal, mockContext);
});

test("showMarketplaceNotification - shows notification when all conditions are false", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => defaultValue,
      update: async () => {}
    }
  };
  
  let messageShown = false;
  const mockVscodeWithMessage = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async (message, ...buttons) => {
        messageShown = true;
        return null;
      }
    }
  };
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeWithMessage,
    async () => false,
    []
  );
  
  await showFn(mockVscodeWithMessage, mockContext);
  assert.strictEqual(messageShown, true, "Should show notification when all conditions are false");
});

test("showMarketplaceNotification - respects dismissed state even when agents absent", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => key === "marketplaceNotificationDismissed" ? true : defaultValue,
      update: async () => {}
    }
  };
  
  let messageShown = false;
  const mockVscodeWithMessage = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async (message, ...buttons) => {
        messageShown = true;
        return null;
      }
    }
  };
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeWithMessage,
    async () => false,
    []
  );
  
  await showFn(mockVscodeWithMessage, mockContext);
  assert.strictEqual(messageShown, false, "Should not show notification when dismissed is true, even without agents");
});

test("showMarketplaceNotification - shows notification when dismissed is false and no agents", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => key === "marketplaceNotificationDismissed" ? false : defaultValue,
      update: async () => {}
    }
  };
  
  let messageShown = false;
  const mockVscodeWithMessage = {
    ...mockVscode,
    window: {
      ...mockVscode.window,
      showInformationMessage: async (message, ...buttons) => {
        messageShown = true;
        return null;
      }
    }
  };
  
  const { showMarketplaceNotification: showFn } = await importWithMocks(
    mockVscodeWithMessage,
    async () => false,
    []
  );
  
  await showFn(mockVscodeWithMessage, mockContext);
  assert.strictEqual(messageShown, true, "Should show notification when dismissed is false and no agents present");
});
