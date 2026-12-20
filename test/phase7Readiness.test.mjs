import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const phase7 = require("../src/phase7Readiness.js");

test("Phase 7 package combines every workstream and remains candidate-only", () => {
  const record = phase7.createPhase7ReadinessPackage({
    releaseEvidence: {
      managementHead: "e296f4a4fabfed29f6089e179d3364f19f8097e1",
      evolutionHead: "029b52293c4bf65a3925db2994ff70c3b0ad77e9",
      agentsHead: "b50599281998063334c80b78713338774ea67d1f",
      skillsHead: "31c56c6328668b67bbc0f5e6d76edfaf4035ba82",
    },
  });

  assert.equal(record.phase, 7);
  assert.equal(record.packageState, "candidate-readiness");
  assert.equal(record.candidateReady, true);
  assert.equal(record.productionGo, false);
  assert.equal(record.overallProductionDecision, "NO-GO");
  assert.equal(record.activationApproval, false);
  assert.equal(record.humanReleaseAttestationAccepted, true);
  assert.equal(record.humanReleaseAttestation.actorId, "@SteeveGL");
  assert.equal(record.humanReleaseAttestation.scope, "Phase 1-7 candidate production-readiness release package only");
  assert.equal(record.humanReleaseAttestation.identityProofStatus, "conversation-attributed");
  assert.equal(record.humanReleaseAttestation.identityIndependentlyVerified, false);
  assert.equal(record.humanReleaseAttestation.activationApproval, false);
  assert.equal(record.separateLiveActivationApproval.absent, true);
  assert.equal(record.separateLiveActivationApproval.exactLiveActivationCommand, null);
  assert.equal(record.workstreams.length, 10);
  assert.equal(record.combinedAcceptance.length, 11);
  assert.equal(record.releaseEvidence.liveMutation, false);
  assert.equal(record.rollbackKillSwitchRehearsal.simulationOnly, true);
  assert.equal(record.rollbackKillSwitchRehearsal.executionRequested, false);
  assert.equal(record.rollbackKillSwitchRehearsal.liveMutation, false);
  assert.equal(record.provenanceIntegrity.mode, "candidate-only");
  assert.equal(record.provenanceIntegrity.liveKeyUse, false);
  assert.equal(record.provenanceIntegrity.secretAccess, false);
  assert.equal(record.provenanceIntegrity.externalEffect, false);
  assert.match(record.provenanceIntegrity.packageDigest, /^[a-f0-9]{64}$/);
  assert.deepEqual(phase7.validatePhase7ReadinessPackage(record), {
    valid: true,
    reason: null,
  });
});

test("Phase 7 migration and ownership map requires retirement and separate approvals", () => {
  const migrations = phase7.buildMigrationRetirementMap();
  const ownership = phase7.buildNamedRoleOwnership();
  assert.ok(migrations.every((entry) =>
    entry.compatibilityWindow && entry.newActivation
      && String(entry.retirementApproval).includes("required")));
  assert.equal(
    migrations.find((entry) => entry.capability === "automatic proposal promotion").replacement,
    "discovery-only proposal plus explicit human and signed-release gates",
  );
  assert.ok(ownership.some((entry) =>
    entry.role === "Aro Evolution Release Producer"
      && entry.liveEffectAllowed === false));
  assert.ok(ownership.some((entry) =>
    entry.role === "Aro Management Activation Authority"
      && entry.prerequisite === "separate human approval"));
  assert.ok(ownership.some((entry) =>
    entry.role === "Human Release Approver"
      && entry.owner === "@SteeveGL"
      && entry.activationApproval === false
      && entry.identityProofStatus === "conversation-attributed"));
});

test("rollback and kill-switch rehearsal is safe and blocks every named path", () => {
  const rehearsal = phase7.rehearseRollbackAndKillSwitch({
    tenantId: "tenant.phase7",
    workspaceId: "workspace.phase7",
  });
  assert.equal(rehearsal.simulationOnly, true);
  assert.equal(rehearsal.executionRequested, false);
  assert.equal(rehearsal.liveMutation, false);
  assert.equal(rehearsal.killSwitch.activated, true);
  assert.equal(rehearsal.killSwitch.liveMutation, false);
  assert.deepEqual(rehearsal.killSwitch.stops, [...phase7.KILL_SWITCH_PATHS]);
  assert.equal(rehearsal.rollbackSteps.includes("verify checksum-bound baseline snapshot"), true);
  assert.equal(rehearsal.result, "simulation_passed");
});

test("Phase 7 package rejects live or incomplete mutation claims", () => {
  const record = phase7.createPhase7ReadinessPackage();
  assert.equal(phase7.validatePhase7ReadinessPackage({
    ...record,
    activationApproval: true,
  }).valid, false);
  assert.equal(phase7.validatePhase7ReadinessPackage({
    ...record,
    rollbackKillSwitchRehearsal: {
      ...record.rollbackKillSwitchRehearsal,
      liveMutation: true,
    },
  }).valid, false);
  assert.equal(phase7.validatePhase7ReadinessPackage({
    ...record,
    workstreams: [],
  }).valid, false);
});

test("Phase 7 evidence and handoff documentation is explicit", async () => {
  const evidence = await readFile("docs/phase-7-evidence.md", "utf8");
  const handoff = await readFile("docs/phase-7-readiness-package.md", "utf8");
  assert.match(evidence, /NO-GO/);
  assert.match(evidence, /safe simulation/i);
  assert.match(handoff, /No live activation/);
  assert.match(handoff, /named human/i);
  assert.match(handoff, /rollback/i);
});
