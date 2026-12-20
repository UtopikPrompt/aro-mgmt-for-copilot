import assert from "node:assert/strict";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const {
  validateMcpCallAudit,
  validateMcpSandboxEvidence,
  validateMcpSecretResolutionEvidence,
  validateP5SandboxEvidence,
} = require("../src/evolutionReleaseContracts.js");

const scope = {
  contractVersion: "1.0.0",
  tenantId: "tenant.p5",
  workspaceId: "workspace.p5",
  environmentId: "candidate",
  actorId: "evolution-mcp-001",
  actorRole: "evolution-mcp",
  requestId: "p5-sandbox-request-001",
};

function sandboxEvidence() {
  return {
    ...scope,
    sandboxId: "sandbox-001",
    serverId: "local-tools",
    toolName: "inspect",
    transport: "stdio",
    credentialRef: "opaque://mcp/credential-001",
    allowlistRef: "audit://mcp/allowlist-001",
    policyRef: "audit://mcp/sandbox-policy-001",
    resourcePolicyRef: "audit://mcp/resource-policy-001",
    terminationRef: "audit://mcp/termination-001",
    auditRef: "audit://mcp/sandbox-audit-001",
    cleanupState: "completed",
    terminationState: "terminated",
    realFilesystemIsolation: false,
    realProcessIsolation: false,
    realNetworkIsolation: false,
    productionSecretProvider: false,
    executionRequested: false,
    liveMutation: false,
    activation: false,
  };
}

function secretResolutionEvidence() {
  return {
    ...scope,
    resolutionId: "resolution-001",
    sandboxId: "sandbox-001",
    credentialRef: "opaque://mcp/credential-001",
    providerRef: "opaque://mcp/provider-001",
    policyRef: "audit://mcp/secret-policy-001",
    cleanupRef: "audit://mcp/secret-cleanup-001",
    terminationRef: "audit://mcp/secret-termination-001",
    auditRef: "audit://mcp/secret-audit-001",
    cleanupState: "completed",
    terminationState: "terminated",
    secretValueExcluded: true,
    secretReleased: true,
    rawSecretExcluded: true,
    productionSecretProvider: false,
    executionRequested: false,
    liveMutation: false,
    activation: false,
  };
}

function callAudit() {
  return {
    ...scope,
    serverId: "local-tools",
    toolName: "inspect",
    transport: "stdio",
    outcome: "success",
    argsRef: "audit://mcp/call-args-001",
    liveMutation: false,
    activation: false,
  };
}

function p5Evidence() {
  return {
    ...scope,
    mcpSandboxEvidence: [sandboxEvidence()],
    mcpSecretResolutionEvidence: [secretResolutionEvidence()],
    mcpCallAudits: [callAudit()],
    realFilesystemIsolation: false,
    realProcessIsolation: false,
    realNetworkIsolation: false,
    productionSecretProvider: false,
    secretValueExcluded: true,
    secretReleased: true,
    rawSecretExcluded: true,
    executionRequested: false,
    liveMutation: false,
    activation: false,
  };
}

test("P5 validates correlated candidate-only sandbox, secret cleanup, and immutable audit evidence", () => {
  assert.equal(validateMcpSandboxEvidence(sandboxEvidence()).valid, true);
  assert.equal(validateMcpSecretResolutionEvidence(secretResolutionEvidence()).valid, true);
  assert.equal(validateMcpCallAudit(callAudit()).valid, true);
  assert.equal(validateP5SandboxEvidence(p5Evidence()).valid, true);
});

test("P5 sandbox evidence rejects real isolation, production provider, execution, and mutation", () => {
  for (const field of [
    "realFilesystemIsolation",
    "realProcessIsolation",
    "realNetworkIsolation",
    "productionSecretProvider",
    "executionRequested",
    "liveMutation",
    "activation",
  ]) {
    assert.equal(validateMcpSandboxEvidence({
      ...sandboxEvidence(),
      [field]: true,
    }).valid, false);
  }
});

test("P5 secret resolution rejects retained, raw, errored, or secret-bearing content", () => {
  for (const field of ["secretValueExcluded", "secretReleased", "rawSecretExcluded"]) {
    assert.equal(validateMcpSecretResolutionEvidence({
      ...secretResolutionEvidence(),
      [field]: false,
    }).valid, false);
  }
  assert.equal(validateMcpSecretResolutionEvidence({
    ...secretResolutionEvidence(),
    rawSecret: "never-store-this",
  }).valid, false);
  assert.equal(validateMcpSecretResolutionEvidence({
    ...secretResolutionEvidence(),
    output: "never-store-this",
  }).valid, false);
  assert.equal(validateMcpSecretResolutionEvidence({
    ...secretResolutionEvidence(),
    cleanupState: "in-progress",
  }).valid, false);
  assert.equal(validateMcpSecretResolutionEvidence({
    ...secretResolutionEvidence(),
    terminationState: "running",
  }).valid, false);
});

test("P5 evidence rejects unknown fields, non-opaque refs, mutable audit refs, and scope drift", () => {
  assert.equal(validateMcpSandboxEvidence({
    ...sandboxEvidence(),
    credentialRef: "https://provider.example/credential-001",
  }).valid, false);
  assert.equal(validateMcpSandboxEvidence({
    ...sandboxEvidence(),
    auditRef: "file:///tmp/sandbox-audit",
  }).valid, false);
  assert.equal(validateMcpCallAudit({
    ...callAudit(),
    argsRef: null,
  }).valid, false);
  assert.equal(validateMcpCallAudit({
    ...callAudit(),
    rawArgs: "{\"token\":\"not-allowed\"}",
  }).valid, false);
  assert.equal(validateP5SandboxEvidence({
    ...p5Evidence(),
    mcpCallAudits: [{ ...callAudit(), workspaceId: "workspace.other" }],
  }).valid, false);
  assert.equal(validateP5SandboxEvidence({
    ...p5Evidence(),
    mcpSecretResolutionEvidence: [],
  }).valid, false);
  assert.equal(validateP5SandboxEvidence({
    ...p5Evidence(),
    secretReleased: false,
  }).valid, false);
});
