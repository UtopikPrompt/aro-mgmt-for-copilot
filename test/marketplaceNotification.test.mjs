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