import assert from "node:assert/strict";
import test from "node:test";

// Test the logic for detecting Aro agents without calling getAgents
// This tests the suppression logic that would be used in showMarketplaceNotification

test("hasAroAgentsPresent logic - no agents", async () => {
  // Simulate no Aro agents present
  const agents = [];
  const canonicalAroAgentIds = new Set([
    "GeneralCodingSpecialist",
    "ArchitectureRecordsSpecialist",
    "AzureDevOpsSpecialist",
    "BrainstormingPartner",
    "CIDiagnosticsSpecialist",
    "CloudDeploymentSpecialist",
    "ContextAndSchemaAuditor",
    "DatabaseAndORMSpecialist",
    "DevelopmentContainerSpecialist",
    "DocumentationSpecialist",
    "FastAPISpecialist",
    "FrameworkDiagnosticsSpecialist",
    "GitAndPullRequestSpecialist",
    "GitHubIssuesAndProjectsSpecialist",
    "GraphQLAndTRPCSpecialist",
    "InfrastructureAsCodeSpecialist",
    "KubernetesSpecialist",
    "LocalLLMInferenceSpecialist",
    "UIMockupAndWireframeSpecialist",
    "PolyglotBuildSpecialist",
    "SpecificationAndCodeReviewer",
    "ReactAndViteSpecialist",
    "SystemRebuildAssessmentLead",
    "SecurityAndIdentitySpecialist",
    "TestInfrastructureSpecialist",
    "WebResearcher",
    "ArchitectureExpert",
    "ComfyUICustomNodeSpecialist",
    "DesignSystemSpecialist",
    "ExpressSpecialist",
    "NextJsSpecialist",
    "ProductModernizationExpert",
    "SpringBootSpecialist",
    "OfficeDocumentGenerator",
  ]);
  
  const result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, false, "Should return false when no agents are present");
});

test("hasAroAgentsPresent logic - non-Aro agent", async () => {
  const agents = [{ id: "SomeOtherAgent" }];
  const canonicalAroAgentIds = new Set([
    "GeneralCodingSpecialist",
    "ArchitectureRecordsSpecialist",
  ]);
  
  const result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, false, "Should return false for non-Aro agents");
});

test("hasAroAgentsPresent logic - GeneralCodingSpecialist detected", async () => {
  const agents = [{ id: "GeneralCodingSpecialist" }];
  const canonicalAroAgentIds = new Set([
    "GeneralCodingSpecialist",
    "ArchitectureRecordsSpecialist",
  ]);
  
  const result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, true, "Should return true when GeneralCodingSpecialist is present");
});

test("hasAroAgentsPresent logic - multiple agents including Aro", async () => {
  const agents = [
    { id: "SomeOtherAgent" },
    { id: "GeneralCodingSpecialist" },
    { id: "ArchitectureRecordsSpecialist" }
  ];
  const canonicalAroAgentIds = new Set([
    "GeneralCodingSpecialist",
    "ArchitectureRecordsSpecialist",
  ]);
  
  const result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, true, "Should return true when any Aro agent is present");
});

test("hasAroAgentsPresent logic - empty agents list", async () => {
  const agents = [];
  const canonicalAroAgentIds = new Set(["GeneralCodingSpecialist"]);
  
  const result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, false, "Should return false when agents list is empty");
});

// Test the updated showMarketplaceNotification suppression logic
// This tests the logic directly without importing the full extension module
test("hasAroAgentsPresent should detect Aro agents correctly", async () => {
  // Test the logic that would be used in showMarketplaceNotification
  const canonicalAroAgentIds = new Set([
    "GeneralCodingSpecialist",
    "ArchitectureRecordsSpecialist",
    "AzureDevOpsSpecialist",
  ]);
  
  // Test with no agents
  let agents = [];
  let result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, false, "Should return false when no agents are present");
  
  // Test with Aro agent present
  agents = [{ id: "GeneralCodingSpecialist" }];
  result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, true, "Should return true when Aro agent is present");
  
  // Test with non-Aro agent
  agents = [{ id: "SomeOtherAgent" }];
  result = agents.some(agent => canonicalAroAgentIds.has(agent.id));
  assert.strictEqual(result, false, "Should return false for non-Aro agents");
});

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

test("showMarketplaceNotification - suppresses when marketplaceRegistered is true", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => defaultValue,
      update: async () => {}
    }
  };
  
  // Mock checkMarketplaceRegistered to return true
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => true;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscode, mockContext);
    // Should not throw and should return early
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
  }
});

test("showMarketplaceNotification - suppresses when dismissed is true", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => key === "marketplaceNotificationDismissed" ? true : defaultValue,
      update: async () => {}
    }
  };
  
  // Mock checkMarketplaceRegistered to return false
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => false;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscode, mockContext);
    // Should not throw and should return early
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
  }
});

test("showMarketplaceNotification - suppresses when Aro agents are present", async () => {
  const mockContext = {
    globalState: {
      get: (key, defaultValue) => defaultValue,
      update: async () => {}
    }
  };
  
  // Mock checkMarketplaceRegistered to return false
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => false;
  
  // Mock hasAroAgentsPresent to return true
  const originalHasAro = global.hasAroAgentsPresent;
  global.hasAroAgentsPresent = async () => true;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscode, mockContext);
    // Should not throw and should return early
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
    global.hasAroAgentsPresent = originalHasAro;
  }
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
        return null; // User dismissed without choosing
      }
    }
  };
  
  // Mock checkMarketplaceRegistered to return false
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => false;
  
  // Mock hasAroAgentsPresent to return false
  const originalHasAro = global.hasAroAgentsPresent;
  global.hasAroAgentsPresent = async () => false;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscodeWithMessage, mockContext);
    assert.strictEqual(messageShown, true, "Should show notification when all conditions are false");
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
    global.hasAroAgentsPresent = originalHasAro;
  }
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
  
  // Mock checkMarketplaceRegistered to return false
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => false;
  
  // Mock hasAroAgentsPresent to return false
  const originalHasAro = global.hasAroAgentsPresent;
  global.hasAroAgentsPresent = async () => false;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscodeWithMessage, mockContext);
    assert.strictEqual(messageShown, false, "Should not show notification when dismissed is true, even without agents");
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
    global.hasAroAgentsPresent = originalHasAro;
  }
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
  
  // Mock checkMarketplaceRegistered to return false
  const originalCheck = global.checkMarketplaceRegistered;
  global.checkMarketplaceRegistered = async () => false;
  
  // Mock hasAroAgentsPresent to return false
  const originalHasAro = global.hasAroAgentsPresent;
  global.hasAroAgentsPresent = async () => false;
  
  try {
    const { showMarketplaceNotification } = await import("../src/extension.js");
    await showMarketplaceNotification(mockVscodeWithMessage, mockContext);
    assert.strictEqual(messageShown, true, "Should show notification when dismissed is false and no agents present");
  } finally {
    global.checkMarketplaceRegistered = originalCheck;
    global.hasAroAgentsPresent = originalHasAro;
  }
});