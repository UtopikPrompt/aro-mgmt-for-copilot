"use strict";

const { createHash } = require("node:crypto");

const CONTRACT_VERSION = "1.0.0";
const EVOLUTION_PACKAGE_NAME = ["aro", "evolution-for-copilot"].join("-");
const P4_BLOCKED_CAPABILITIES = Object.freeze([
  "permission-controls",
  "health",
  "drift",
  "audit",
  "kill-switches",
  "safety-observability",
]);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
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

function digest(value) {
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

function freezeDeep(value) {
  if (isRecord(value) || Array.isArray(value)) {
    for (const child of Object.values(value)) freezeDeep(child);
    Object.freeze(value);
  }
  return value;
}

function signedRecord(payload, signerId) {
  const unsigned = { payload, signerId };
  return {
    payload,
    signerId,
    signature: {
      algorithm: "sha256-fixture-v1",
      value: digest(unsigned),
    },
  };
}

function validSignature(record) {
  return isRecord(record)
    && isRecord(record.payload)
    && typeof record.signerId === "string"
    && record.signerId.length > 0
    && record.signature?.algorithm === "sha256-fixture-v1"
    && record.signature?.value === digest({
      payload: record.payload,
      signerId: record.signerId,
    });
}

function defaultFixture() {
  return signedRecord({
    fixtureId: "p7-no-go-static-fixture",
    contractVersion: CONTRACT_VERSION,
    kind: "controlled-independent-no-go-rehearsal",
    liveArtifact: false,
    runtimeRegistration: false,
  }, "p7-fixture-signer");
}

function defaultApproval(fixture) {
  return signedRecord({
    approvalId: "p7-independent-no-go-approval",
    fixtureDigest: digest(fixture),
    scope: "static no-go rehearsal only",
    decision: "approve-no-go-rehearsal",
    independent: true,
    activationApproved: false,
  }, "p7-independent-approver");
}

function inspectManifest(manifest) {
  if (!isRecord(manifest) || typeof manifest.name !== "string") {
    return {
      valid: false,
      compatible: false,
      extensionDependencies: null,
      evolutionDependency: null,
      extensionRuntimeRegistration: null,
    };
  }
  const serializedDependencies = JSON.stringify({
    dependencies: manifest.dependencies,
    devDependencies: manifest.devDependencies,
    optionalDependencies: manifest.optionalDependencies,
    peerDependencies: manifest.peerDependencies,
  });
  return {
    valid: true,
    compatible: Object.hasOwn(manifest, "extensionDependencies") === false
      && !serializedDependencies.includes(EVOLUTION_PACKAGE_NAME),
    extensionDependencies: Object.hasOwn(manifest, "extensionDependencies"),
    evolutionDependency: serializedDependencies.includes(EVOLUTION_PACKAGE_NAME),
    extensionRuntimeRegistration: false,
  };
}

function hasEvolutionRuntimeImport(source) {
  if (typeof source !== "string") return false;
  const mentionsEvolutionPackage = source.includes(EVOLUTION_PACKAGE_NAME);
  return mentionsEvolutionPackage
    && /\b(?:require\s*\(|\bimport\s|from\s*["'])/.test(source);
}

function hasEvolutionRuntimeCall(source) {
  if (typeof source !== "string") return false;
  return /\b(?:call|invoke|activate)(?:Aro)?Evolution\b/i.test(source);
}

function buildStaticCompatibility(input = {}) {
  const standaloneManifest = input.standaloneManifest
    ?? input.managementManifest
    ?? { name: "aro-mgmt-for-copilot" };
  const pairedManifests = Array.isArray(input.pairedManifests)
    ? input.pairedManifests
    : [
        input.pairedManagementManifest ?? standaloneManifest,
        input.pairedEvolutionManifest ?? {
          name: EVOLUTION_PACKAGE_NAME,
        },
      ];
  const standalone = inspectManifest(standaloneManifest);
  const pairedProfiles = pairedManifests.map(inspectManifest);
  const source = input.rehearsalSource ?? input.source;
  const evolutionRuntimeImport = hasEvolutionRuntimeImport(source);
  const evolutionRuntimeCall = hasEvolutionRuntimeCall(source);
  const extensionDependencies = standalone.extensionDependencies === true
    || pairedProfiles.some((profile) => profile.extensionDependencies === true);
  const evolutionDependency = standalone.evolutionDependency === true
    || pairedProfiles.some((profile) => profile.evolutionDependency === true);
  const compatible = standalone.compatible
    && pairedProfiles.length > 0
    && pairedProfiles.every((profile) => profile.compatible)
    && !evolutionRuntimeImport
    && !evolutionRuntimeCall;

  return freezeDeep({
    contractVersion: CONTRACT_VERSION,
    mode: "static-manifest-only",
    standalone: {
      ...standalone,
      manifest: standaloneManifest,
    },
    paired: {
      profiles: pairedManifests.map((manifest, index) => ({
        ...pairedProfiles[index],
        manifest,
      })),
      compatible: pairedProfiles.length > 0
        && pairedProfiles.every((profile) => profile.compatible),
    },
    extensionDependencies,
    evolutionDependency,
    evolutionRuntimeCall,
    evolutionRuntimeImport,
    extensionRuntimeRegistration: false,
    compatible,
  });
}

function phase4Blocked() {
  return {
    state: "blocked",
    allBlocked: true,
    capabilities: P4_BLOCKED_CAPABILITIES.map((id) => ({
      id,
      state: "blocked",
      executionRequested: false,
    })),
  };
}

function createP7NoGoRehearsal(input = {}) {
  const fixture = input.fixture ?? defaultFixture();
  const approval = input.approval ?? defaultApproval(fixture);
  const staticCompatibility = input.staticCompatibility
    ?? buildStaticCompatibility(input.staticCompatibilityInput);

  return freezeDeep({
    contractVersion: CONTRACT_VERSION,
    phase: 7,
    kind: "controlled-independent-no-go-rehearsal",
    sequence: [
      "structural-boundary-identity-false",
      "signed-fixture-independent-approval",
      "executor-disabled",
      "p4-all-blocked",
      "p5-p6-unavailable",
      "blocked-zero-mutation-no-go",
    ],
    structuralBoundary: {
      identityEqual: false,
      identityVerified: false,
      independentlyVerified: false,
      runtimeIdentityProof: false,
      callPermitted: false,
      importPermitted: false,
    },
    signedFixture: fixture,
    independentApproval: approval,
    executor: {
      enabled: false,
      executionRequested: false,
      p3AdapterCallCount: 0,
      mutationCount: 0,
    },
    phase4: phase4Blocked(),
    phase5: {
      state: "unavailable",
      available: false,
      activation: false,
    },
    phase6: {
      state: "unavailable",
      available: false,
      promotion: false,
      activation: false,
    },
    staticCompatibility,
    result: {
      state: "blocked",
      decision: "NO-GO",
      mutationCount: 0,
      promotion: false,
      activation: false,
      publication: false,
    },
  });
}

function validateP7NoGoRehearsal(record) {
  if (!isRecord(record)
      || record.contractVersion !== CONTRACT_VERSION
      || record.phase !== 7
      || record.kind !== "controlled-independent-no-go-rehearsal") {
    return { valid: false, reason: "P7 no-go rehearsal contract is invalid." };
  }
  if (record.structuralBoundary?.identityEqual !== false
      || record.structuralBoundary?.independentlyVerified !== false
      || record.structuralBoundary?.runtimeIdentityProof !== false
      || record.structuralBoundary?.identityVerified !== false
      || record.structuralBoundary?.callPermitted !== false
      || record.structuralBoundary?.importPermitted !== false) {
    return { valid: false, reason: "Structural boundary identity or runtime separation failed." };
  }
  if (!validSignature(record.signedFixture)
      || !validSignature(record.independentApproval)
      || record.signedFixture.signerId === record.independentApproval.signerId
      || record.signedFixture.payload?.kind !== "controlled-independent-no-go-rehearsal"
      || record.signedFixture.payload?.liveArtifact !== false
      || record.signedFixture.payload?.runtimeRegistration !== false
      || record.independentApproval.payload?.fixtureDigest !== digest(record.signedFixture)
      || record.independentApproval.payload?.scope !== "static no-go rehearsal only"
      || record.independentApproval.payload?.decision !== "approve-no-go-rehearsal"
      || record.independentApproval.payload?.independent !== true
      || record.independentApproval.payload?.activationApproved !== false) {
    return { valid: false, reason: "Signed fixture and independent no-go approval are invalid." };
  }
  if (record.executor?.enabled !== false
      || record.executor?.executionRequested !== false
      || record.executor?.p3AdapterCallCount !== 0
      || record.executor?.mutationCount !== 0) {
    return {
      valid: false,
      reason: "P7 executor must remain disabled with zero P3 adapter calls and zero mutation.",
    };
  }
  const capabilities = record.phase4?.capabilities;
  if (record.phase4?.state !== "blocked"
      || record.phase4?.allBlocked !== true
      || !Array.isArray(capabilities)
      || capabilities.length !== P4_BLOCKED_CAPABILITIES.length
      || capabilities.some((item) =>
        item?.state !== "blocked" || item.executionRequested !== false)
      || P4_BLOCKED_CAPABILITIES.some((id) =>
        !capabilities.some((item) => item.id === id))) {
    return { valid: false, reason: "Every P4 capability must remain blocked." };
  }
  if (record.phase5?.state !== "unavailable"
      || record.phase5?.available !== false
      || record.phase5?.activation !== false
      || record.phase6?.state !== "unavailable"
      || record.phase6?.available !== false
      || record.phase6?.promotion !== false
      || record.phase6?.activation !== false) {
    return { valid: false, reason: "P5 and P6 must remain unavailable." };
  }
  const staticCompatibility = record.staticCompatibility;
  if (!isRecord(staticCompatibility)
      || staticCompatibility.compatible !== true
      || staticCompatibility.standalone?.compatible !== true
      || staticCompatibility.paired?.compatible !== true
      || staticCompatibility.standalone?.extensionDependencies !== false
      || staticCompatibility.standalone?.evolutionDependency !== false
      || !Array.isArray(staticCompatibility.paired?.profiles)
      || staticCompatibility.paired.profiles.length === 0
      || staticCompatibility.paired.profiles.some((profile) =>
        profile.compatible !== true
        || profile.extensionDependencies !== false
        || profile.evolutionDependency !== false)
      || staticCompatibility.extensionDependencies !== false
      || staticCompatibility.evolutionDependency !== false
      || staticCompatibility.evolutionRuntimeCall !== false
      || staticCompatibility.evolutionRuntimeImport !== false
      || staticCompatibility.extensionRuntimeRegistration !== false) {
    return { valid: false, reason: "Static standalone/paired compatibility failed." };
  }
  if (!Array.isArray(record.sequence)
      || record.sequence.join("|") !== [
        "structural-boundary-identity-false",
        "signed-fixture-independent-approval",
        "executor-disabled",
        "p4-all-blocked",
        "p5-p6-unavailable",
        "blocked-zero-mutation-no-go",
      ].join("|")) {
    return { valid: false, reason: "P7 rehearsal sequence is invalid." };
  }
  if (record.result?.state !== "blocked"
      || record.result?.decision !== "NO-GO"
      || record.result?.mutationCount !== 0
      || record.result?.promotion !== false
      || record.result?.activation !== false
      || record.result?.publication !== false) {
    return { valid: false, reason: "P7 result must be a zero-mutation NO-GO." };
  }
  return { valid: true, reason: null };
}

module.exports = {
  CONTRACT_VERSION,
  P4_BLOCKED_CAPABILITIES,
  buildStaticCompatibility,
  createP7NoGoRehearsal,
  validateP7NoGoRehearsal,
};
