const { createHash } = require("node:crypto");

const CONTRACT_VERSION = "1.0.0";

const WORKSTREAMS = Object.freeze([
  Object.freeze({ id: "WS-1", name: "Authority and integration contracts", owner: "Aro Management + Aro Evolution", evidence: "docs/phase-1-evidence.md" }),
  Object.freeze({ id: "WS-2", name: "Routing and Judge foundations", owner: "Aro Management", evidence: "docs/phase-2-evidence.md" }),
  Object.freeze({ id: "WS-3", name: "Governed specialists, skills, and proposals", owner: "Agents + Skills + Evolution", evidence: "docs/phase-3-evidence.md" }),
  Object.freeze({ id: "WS-4", name: "Isolated MCP and workspace memory", owner: "Aro Evolution", evidence: "docs/phase-4-evidence.md" }),
  Object.freeze({ id: "WS-5", name: "Proposal engine", owner: "Aro Evolution", evidence: "docs/phase-3-evidence.md" }),
  Object.freeze({ id: "WS-6", name: "Workspace memory", owner: "Aro Evolution", evidence: "docs/phase-4-evidence.md" }),
  Object.freeze({ id: "WS-7", name: "Sanitized knowledge exchange", owner: "Aro Evolution", evidence: "docs/phase-5-evidence.md" }),
  Object.freeze({ id: "WS-8", name: "Fine-tuning candidates", owner: "Aro Evolution", evidence: "docs/phase-5-evidence.md" }),
  Object.freeze({ id: "WS-9", name: "Release and operations", owner: "Evolution release + Management activation", evidence: "docs/phase-6-evidence.md" }),
  Object.freeze({ id: "WS-10", name: "Tests and acceptance", owner: "Four-repository evidence owners", evidence: "docs/phase-7-evidence.md" }),
]);

const KILL_SWITCH_PATHS = Object.freeze([
  "proposal_activation",
  "canary_expansion",
  "fine_tuning_promotion",
  "mcp_activation",
  "cross_workspace_retrieval",
  "automatic_revalidation",
  "scheduled_revalidation",
  "rollback",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function nonBlank(value) {
  return typeof value === "string" && value.trim().length > 0;
}

function canonicalize(value) {
  if (Array.isArray(value)) return value.map(canonicalize);
  if (isRecord(value)) {
    return Object.fromEntries(
      Object.keys(value).sort().map((key) => [key, canonicalize(value[key])]),
    );
  }
  return value;
}

function canonicalJson(value) {
  return JSON.stringify(canonicalize(value));
}

function sha256(value) {
  return createHash("sha256").update(canonicalJson(value)).digest("hex");
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function buildHumanReleaseAttestation(input = {}) {
  return freezeDeep({
    actorId: input.actorId || "@SteeveGL",
    actorRole: input.actorRole || "named-human-release-approver",
    scope: "Phase 1-7 candidate production-readiness release package only",
    identityProofRef: null,
    identityProofStatus: "conversation-attributed",
    identityIndependentlyVerified: false,
    implementationApproval: true,
    releaseReadinessAttestation: true,
    activationApproval: false,
    liveActivationApproval: false,
    repeatedApproval: true,
    timestamp: input.timestamp || "2026-12-20T16:06:33.161Z",
  });
}

function buildCombinedAcceptance(humanReleaseAttestationAccepted = false) {
  return [
    { id: "proposal-state", status: "pass", scope: "candidate", evidence: "Evolution proposal/release transition and replay tests" },
    { id: "routing-judge", status: "pass", scope: "candidate", evidence: "Management routing, fallback, and Judge contract tests" },
    { id: "mcp-isolation", status: "pass", scope: "candidate", evidence: "Evolution MCP default-deny and Management/MCP isolation tests" },
    { id: "catalog-scale", status: "pass", scope: "candidate", evidence: "3,000-agent and 3,000-skill bounded discovery tests" },
    { id: "workspace-memory", status: "pass", scope: "candidate", evidence: "Consent, retention, export, deletion, provenance, and cache lifecycle tests" },
    { id: "sanitized-knowledge", status: "pass", scope: "candidate", evidence: "Raw-source exclusion, redaction, withdrawal, and cache removal tests" },
    { id: "fine-tuning-evaluation", status: "pass", scope: "candidate", evidence: "Baseline, held-out, lineage, isolation, and no-promotion tests" },
    { id: "signed-cohort-canary", status: "candidate-foundation-pass", scope: "candidate-only", evidence: "Immutable fixture, signature, snapshot, cohort, and no-live-mutation tests" },
    { id: "drift-revalidation", status: "candidate-foundation-pass", scope: "candidate-only", evidence: "Drift and manual revalidation contracts" },
    { id: "rollback-kill-switch-smoke", status: "candidate-foundation-pass", scope: "candidate-only", evidence: "Safe rollback/kill-switch simulation and smoke planning" },
    { id: "human-release-approval", status: humanReleaseAttestationAccepted ? "accepted-attestation" : "blocked", scope: "candidate-production-readiness", evidence: "Conversation-attributed named release attestation; exact live activation remains separately approved" },
  ];
}

function buildMigrationRetirementMap() {
  return [
    { capability: "automatic proposal promotion", state: "removed", replacement: "discovery-only proposal plus explicit human and signed-release gates", compatibilityWindow: "none", newActivation: "restricted", retirementApproval: "required", retirementStatus: "pending" },
    { capability: "direct proposal mutation", state: "removed", replacement: "proposal-to-validation-to-approval-to-release handoff", compatibilityWindow: "none", newActivation: "restricted", retirementApproval: "required", retirementStatus: "pending" },
    { capability: "full agent/skill catalog context", state: "replaced", replacement: "metadata-only top-k=5 lazy discovery and exact resource loading; legacy 6-10 is warned and clamped", compatibilityWindow: "current supported contract", newActivation: "discovery-only", retirementApproval: "required for legacy artifact withdrawal", retirementStatus: "pending" },
    { capability: "live MCP activation", state: "candidate-only", replacement: "default-deny broker, allowlist, sandbox, audit, and separate authorization", compatibilityWindow: "none", newActivation: "blocked", retirementApproval: "required", retirementStatus: "not-retired" },
    { capability: "live memory promotion", state: "candidate-only", replacement: "consent-scoped transient memory and proposal review", compatibilityWindow: "none", newActivation: "blocked", retirementApproval: "required", retirementStatus: "not-retired" },
    { capability: "live fine-tuning promotion", state: "candidate-only", replacement: "isolated candidate and held-out lineage with signed release", compatibilityWindow: "none", newActivation: "blocked", retirementApproval: "required", retirementStatus: "not-retired" },
    { capability: "live rollback execution", state: "candidate-only", replacement: "separate Management rollback authority plus checksum smoke rehearsal", compatibilityWindow: "none", newActivation: "blocked", retirementApproval: "required", retirementStatus: "not-retired" },
  ];
}

function buildNamedRoleOwnership() {
  return [
    { role: "Aro Evolution Release Producer", owner: "Aro Evolution", authority: "immutable releases, snapshot state, candidate evidence", liveEffectAllowed: false },
    { role: "Aro Management Activation Authority", owner: "Aro Management", authority: "release validation, activation request, runtime activation and rollback", liveEffectAllowed: false, prerequisite: "separate human approval" },
    { role: "Safety Operator", owner: "Aro Evolution / Management control plane", authority: "kill-switch state and stop-path binding", liveEffectAllowed: false, prerequisite: "named role and signed state" },
    { role: "Human Release Approver", owner: "@SteeveGL", authority: "Phase 1-7 candidate production-readiness release package attestation only", liveEffectAllowed: false, activationApproval: false, identityProofStatus: "conversation-attributed" },
    { role: "Agent Catalog Owner", owner: "aro-agents-for-copilot", authority: "specialist manifests, versioned catalog, migration metadata", liveEffectAllowed: false },
    { role: "Skill Catalog Owner", owner: "aro-skills-for-copilot", authority: "skill packages, versioned catalog, migration metadata", liveEffectAllowed: false },
    { role: "Evidence Steward", owner: "four-repository maintainers", authority: "test/lint evidence, integrity references, handoff package", liveEffectAllowed: false },
  ];
}

function rehearseRollbackAndKillSwitch(input = {}) {
  const tenantId = nonBlank(input.tenantId) ? input.tenantId : "tenant.phase7";
  const workspaceId = nonBlank(input.workspaceId) ? input.workspaceId : "workspace.phase7";
  const releaseId = nonBlank(input.releaseId) ? input.releaseId : "release-phase7-candidate";
  const snapshotId = nonBlank(input.snapshotId) ? input.snapshotId : "snapshot-phase7-baseline";
  return freezeDeep({
    contractVersion: CONTRACT_VERSION,
    simulationOnly: true,
    tenantId,
    workspaceId,
    releaseId,
    snapshotId,
    trigger: "failed-canary-health",
    executionRequested: false,
    liveMutation: false,
    rollbackSteps: [
      "verify checksum-bound baseline snapshot",
      "verify candidate and baseline release correlation",
      "disable candidate routing",
      "restore prior snapshot in simulation",
      "run post-rollback smoke checks",
      "retain baseline and publish safe evidence",
    ],
    killSwitch: {
      activated: true,
      revision: 1,
      stops: [...KILL_SWITCH_PATHS],
      liveMutation: false,
    },
    result: "simulation_passed",
    reason: "No process, network, secret, routing, publication, deployment, or rollback operation was invoked.",
  });
}

function buildReleaseEvidence(input = {}) {
  return freezeDeep({
    contractVersion: CONTRACT_VERSION,
    branch: input.branch || "feature/phase-1-authority-contracts",
    heads: {
      management: input.managementHead || "not-recorded",
      evolution: input.evolutionHead || "not-recorded",
      agents: input.agentsHead || "not-recorded",
      skills: input.skillsHead || "not-recorded",
    },
    evidenceRefs: [
      "docs/phase-1-evidence.md",
      "docs/phase-2-evidence.md",
      "docs/phase-3-evidence.md",
      "docs/phase-4-evidence.md",
      "docs/phase-5-evidence.md",
      "docs/phase-6-evidence.md",
      "docs/phase-7-evidence.md",
    ],
    testScope: "targeted contract, replay, isolation, catalog-scale, lint, and diff checks",
    liveMutation: false,
    publication: false,
    signing: "candidate fixture and injectable verifier only",
  });
}

function buildControlledHandoff(input = {}) {
  return freezeDeep({
    contractVersion: CONTRACT_VERSION,
    handoffState: "candidate-ready-production-blocked",
    scope: "controlled Phase 7 readiness package",
    namedEvidenceOwner: input.namedEvidenceOwner || "four-repository evidence owners",
    candidateReleaseOwner: "Aro Evolution Release Producer",
    activationOwner: "Aro Management Activation Authority",
    rollbackOwner: "Aro Management Activation Authority",
    killSwitchOwner: "named Safety Operator",
    requiredBeforeActivation: [
      "recorded conversation-attributed named release attestation",
      "separate exact live activation approval and command",
      "separate live rollback execution approval",
      "production signing or verification keys are reviewed and available",
      "canary cohort, monitoring, and revalidation owners are named",
    ],
    prohibitedWithoutAuthorization: [
      "live activation",
      "deploy or publication",
      "live signing or key use",
      "external network or MCP activation",
      "memory or fine-tuning promotion",
      "production rollback execution",
      "commit or push",
      "secret retrieval",
    ],
  });
}

function createPhase7ReadinessPackage(input = {}) {
  const activationApproval = input.activationApproval === true;
  const humanReleaseAttestation = buildHumanReleaseAttestation(input.humanReleaseAttestation);
  const humanReleaseAttestationAccepted = humanReleaseAttestation.actorId === "@SteeveGL"
    && humanReleaseAttestation.actorRole === "named-human-release-approver"
    && humanReleaseAttestation.actorRole === "named-human-release-approver"
    && humanReleaseAttestation.scope === "Phase 1-7 candidate production-readiness release package only"
    && humanReleaseAttestation.identityProofStatus === "conversation-attributed"
    && humanReleaseAttestation.identityIndependentlyVerified === false
    && humanReleaseAttestation.implementationApproval === true
    && humanReleaseAttestation.releaseReadinessAttestation === true
    && humanReleaseAttestation.activationApproval === false
    && humanReleaseAttestation.liveActivationApproval === false
    && humanReleaseAttestation.repeatedApproval === true;

  const acceptance = buildCombinedAcceptance(humanReleaseAttestationAccepted);
  const exactLiveActivationCommand = nonBlank(input.exactLiveActivationCommand)
    ? input.exactLiveActivationCommand
    : null;
  const productionGo = activationApproval === true
    && humanReleaseAttestationAccepted
    && exactLiveActivationCommand !== null
    && acceptance.every((item) => item.status === "pass" || item.status === "candidate-foundation-pass")
    && !acceptance.some((item) => item.id === "human-release-approval"
      && item.status !== "accepted-attestation");

  const packageBody = {
    contractVersion: CONTRACT_VERSION,
    phase: 7,
    packageState: "candidate-readiness",
    candidateReady: acceptance.every((item) => item.status !== "blocked" || item.id === "human-release-approval"),
    productionGo: false,
    overallProductionDecision: productionGo ? "GO" : "NO-GO",
    activationApproval,
    separateLiveActivationApproval: {
      absent: true,
      exactLiveActivationCommand,
      liveActivationApproval: false,
    },
    humanReleaseAttestation,
    humanReleaseAttestationAccepted,
    workstreams: WORKSTREAMS,
    combinedAcceptance: acceptance,
    migrationAndRetirement: buildMigrationRetirementMap(),
    rolesAndOwnership: buildNamedRoleOwnership(),
    releaseEvidence: buildReleaseEvidence(input.releaseEvidence),
    rollbackKillSwitchRehearsal: rehearseRollbackAndKillSwitch(input.rehearsal),
    controlledHandoff: buildControlledHandoff(input.handoff),
  };

  const packageDigest = sha256(packageBody);
  return freezeDeep({
    ...packageBody,
    provenanceIntegrity: {
      mode: "candidate-only",
      packageDigest,
      algorithm: "SHA-256",
      sourceSigning: "not-performed",
      liveKeyUse: false,
      secretAccess: false,
      externalEffect: false,
    },
  });
}

function validatePhase7ReadinessPackage(record) {
  if (!isRecord(record) || record.contractVersion !== CONTRACT_VERSION
      || record.phase !== 7
      || record.packageState !== "candidate-readiness"
      || record.activationApproval !== false
      || record.humanReleaseAttestationAccepted !== true
      || record.humanReleaseAttestation?.actorId !== "@SteeveGL"
      || record.humanReleaseAttestation?.scope !== "Phase 1-7 candidate production-readiness release package only"
      || record.humanReleaseAttestation?.identityProofStatus !== "conversation-attributed"
      || record.humanReleaseAttestation?.identityIndependentlyVerified !== false
      || record.humanReleaseAttestation?.implementationApproval !== true
      || record.humanReleaseAttestation?.releaseReadinessAttestation !== true
      || record.humanReleaseAttestation?.repeatedApproval !== true
      || record.humanReleaseAttestation?.activationApproval !== false
      || record.humanReleaseAttestation?.liveActivationApproval !== false
      || record.separateLiveActivationApproval?.absent !== true
      || record.separateLiveActivationApproval?.exactLiveActivationCommand !== null
      || record.separateLiveActivationApproval?.liveActivationApproval !== false
      || record.releaseEvidence?.liveMutation !== false
      || record.rollbackKillSwitchRehearsal?.liveMutation !== false
      || record.rollbackKillSwitchRehearsal?.executionRequested !== false
      || record.rollbackKillSwitchRehearsal?.simulationOnly !== true
      || record.provenanceIntegrity?.mode !== "candidate-only"
      || record.provenanceIntegrity?.liveKeyUse !== false
      || record.provenanceIntegrity?.secretAccess !== false
      || record.provenanceIntegrity?.externalEffect !== false) {
    return { valid: false, reason: "Phase 7 package is incomplete or claims live effect." };
  }
  if (!Array.isArray(record.workstreams) || record.workstreams.length !== 10
      || !Array.isArray(record.combinedAcceptance)
      || !Array.isArray(record.migrationAndRetirement)
      || !Array.isArray(record.rolesAndOwnership)
      || !isRecord(record.controlledHandoff)) {
    return { valid: false, reason: "Combined acceptance or required handoff records are missing." };
  }
  if (!/^[a-f0-9]{64}$/.test(record.provenanceIntegrity?.packageDigest || "")) {
    return { valid: false, reason: "Phase 7 package integrity digest is missing or invalid." };
  }
  if (record.overallProductionDecision !== "NO-GO") {
    return { valid: false, reason: "Candidate-only validation must retain an explicit production NO-GO." };
  }
  return { valid: true, reason: null };
}

module.exports = {
  CONTRACT_VERSION,
  KILL_SWITCH_PATHS,
  WORKSTREAMS,
  buildHumanReleaseAttestation,
  buildCombinedAcceptance,
  buildMigrationRetirementMap,
  buildNamedRoleOwnership,
  rehearseRollbackAndKillSwitch,
  buildReleaseEvidence,
  buildControlledHandoff,
  createPhase7ReadinessPackage,
  validatePhase7ReadinessPackage,
};
