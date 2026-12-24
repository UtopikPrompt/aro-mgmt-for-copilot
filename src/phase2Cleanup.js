const crypto = require("node:crypto");

const {
  MARKETPLACE_TARGET,
  isExactCanonicalMarketplaceRef,
  validateMarketplaceList,
} = require("./marketplaceDetection");

const PHASE2_CLEANUP_PROTOCOL = "aro-phase2-stage3-read-only-purge";
const PHASE2_CLEANUP_SCHEMA_VERSION = 1;
const PHASE2_CLEANUP_MARKER_KEY = "aro-mgmt.phase2Cleanup.marker.v1";
const PHASE2_CLEANUP_QUARANTINE_KEY = "aro-mgmt.phase2Cleanup.quarantine.v1";
const PHASE2_CLEANUP_RETAIN_MS = 90 * 24 * 60 * 60 * 1000;
const RFC_4122_UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

const PHASE2_CLEANUP_MATRIX = Object.freeze([
  Object.freeze({
    id: "global:modelPreferences",
    kind: "memento",
    scope: "global",
    key: "aro-mgmt.modelPreferences.v1",
  }),
  Object.freeze({
    id: "workspace:modelPreferences",
    kind: "memento",
    scope: "workspace",
    key: "aro-mgmt.modelPreferences.v1",
  }),
  Object.freeze({
    id: "workspace:modelAvailability",
    kind: "memento",
    scope: "workspace",
    key: "aro-mgmt.modelAvailability.v1",
  }),
  Object.freeze({
    id: "global:marketplaceRegistered",
    kind: "memento",
    scope: "global",
    key: "aro-mgmt.marketplaceRegistered",
  }),
  Object.freeze({
    id: "global:marketplaceConfiguration",
    kind: "marketplaceConfiguration",
    scope: "global",
    key: "chat.plugins.marketplaces",
  }),
  Object.freeze({
    id: "workspace:marketplaceConfiguration",
    kind: "marketplaceConfiguration",
    scope: "workspace",
    key: "chat.plugins.marketplaces",
  }),
  Object.freeze({
    id: "workspaceFolder:marketplaceConfiguration",
    kind: "marketplaceConfiguration",
    scope: "workspaceFolder",
    key: "chat.plugins.marketplaces",
  }),
]);

function assertExactKeys(value, expectedKeys, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an object.`);
  }
  const actual = Object.keys(value).sort();
  const expected = [...expectedKeys].sort();
  if (actual.length !== expected.length
    || actual.some((key, index) => key !== expected[index])) {
    throw new Error(`${label} has an unsupported schema.`);
  }
}

function canonicalizeJson(value, seen = new Set()) {
  if (value === null || typeof value === "boolean" || typeof value === "string") {
    return value;
  }
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite numbers cannot be quarantined.");
    return value;
  }
  if (typeof value !== "object") {
    throw new Error("Unsupported value type in persisted cleanup state.");
  }
  if (seen.has(value)) throw new Error("Circular values cannot be quarantined.");
  seen.add(value);
  let canonical;
  if (Array.isArray(value)) {
    canonical = value.map((entry) => canonicalizeJson(entry, seen));
  } else {
    canonical = {};
    for (const key of Object.keys(value).sort()) {
      canonical[key] = canonicalizeJson(value[key], seen);
    }
  }
  seen.delete(value);
  return canonical;
}

function canonicalHash(value) {
  return crypto.createHash("sha256")
    .update(JSON.stringify(canonicalizeJson(value)))
    .digest("hex");
}

function isIsoTimestamp(value) {
  if (typeof value !== "string") return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}

function present(value) {
  return { present: true, value };
}

function absent() {
  return { present: false };
}

function validateSnapshotEnvelope(value, label) {
  if (!value || typeof value !== "object" || Array.isArray(value)) {
    throw new Error(`${label} must be an envelope.`);
  }
  if (value.present === true) {
    assertExactKeys(value, ["present", "value"], label);
  } else if (value.present === false) {
    assertExactKeys(value, ["present"], label);
  } else {
    throw new Error(`${label} must declare an exact presence state.`);
  }
}

function snapshotHash(value, label) {
  validateSnapshotEnvelope(value, label);
  return canonicalHash(value);
}

function sameTarget(left, right) {
  return left.id === right.id
    && left.kind === right.kind
    && left.scope === right.scope
    && left.key === right.key;
}

function validateTargetPlan(plan) {
  assertExactKeys(plan, [
    "id",
    "kind",
    "scope",
    "key",
    "beforeHash",
    "afterHash",
  ], "cleanup target plan");
  const specification = PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === plan.id);
  if (!specification || !sameTarget(plan, specification)) {
    throw new Error(`Unsupported cleanup target plan: ${plan.id}.`);
  }
  if (typeof plan.beforeHash !== "string" || !/^[a-f0-9]{64}$/.test(plan.beforeHash)
    || typeof plan.afterHash !== "string" || !/^[a-f0-9]{64}$/.test(plan.afterHash)) {
    throw new Error(`Cleanup target ${plan.id} has an invalid canonical hash.`);
  }
}

function validateMarker(value) {
  const baseKeys = [
    "schemaVersion",
    "protocol",
    "runId",
    "status",
    "createdAt",
    "updatedAt",
    "completedAt",
    "targets",
  ];
  assertExactKeys(value, baseKeys, "cleanup marker");
  if (value.schemaVersion !== PHASE2_CLEANUP_SCHEMA_VERSION
    || value.protocol !== PHASE2_CLEANUP_PROTOCOL
    || typeof value.runId !== "string"
    || !RFC_4122_UUID_V4_PATTERN.test(value.runId)
    || !["pending", "backed-up", "completed"].includes(value.status)
    || !isIsoTimestamp(value.createdAt)
    || !isIsoTimestamp(value.updatedAt)
    || !(value.completedAt === null || isIsoTimestamp(value.completedAt))
    || Date.parse(value.updatedAt) < Date.parse(value.createdAt)
    || (value.status === "completed"
      ? !value.completedAt
      : value.completedAt !== null)) {
    throw new Error("Cleanup marker has invalid lifecycle metadata.");
  }
  if (!Array.isArray(value.targets)
    || value.targets.length !== PHASE2_CLEANUP_MATRIX.length) {
    throw new Error("Cleanup marker does not contain the exact target matrix.");
  }
  value.targets.forEach(validateTargetPlan);
  for (let index = 0; index < PHASE2_CLEANUP_MATRIX.length; index += 1) {
    if (!sameTarget(value.targets[index], PHASE2_CLEANUP_MATRIX[index])) {
      throw new Error("Cleanup marker target order or scope matrix is unsupported.");
    }
  }
  if (value.status === "completed"
    && Date.parse(value.completedAt) < Date.parse(value.updatedAt)) {
    throw new Error("Cleanup marker completion timestamp is inconsistent.");
  }
  return value;
}

function validateQuarantineRecord(record, marker = null) {
  assertExactKeys(record, [
    "runId",
    "target",
    "before",
    "beforeHash",
    "after",
    "afterHash",
    "backedUpAt",
    "retainUntil",
  ], "cleanup quarantine record");
  const specification = PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === record.target);
  if (!specification || typeof record.runId !== "string"
    || !RFC_4122_UUID_V4_PATTERN.test(record.runId)
    || !isIsoTimestamp(record.backedUpAt)
    || !isIsoTimestamp(record.retainUntil)
    || Date.parse(record.retainUntil) - Date.parse(record.backedUpAt)
    !== PHASE2_CLEANUP_RETAIN_MS) {
    throw new Error("Cleanup quarantine record has invalid metadata.");
  }
  validateSnapshotEnvelope(record.before, "quarantine before snapshot");
  validateSnapshotEnvelope(record.after, "quarantine after snapshot");
  if (!record.before.present) {
    throw new Error(`Cleanup quarantine record ${record.target} cannot back up absence.`);
  }
  if (specification.kind === "memento") {
    if (record.after.present) {
      throw new Error(`Cleanup Memento record ${record.target} must delete to absence.`);
    }
  } else {
    validateMarketplaceList(record.before.value, `quarantine ${record.target}`);
    validateMarketplaceList(record.after.value, `quarantine ${record.target} result`);
    const expectedAfter = transformSnapshot(specification, record.before);
    if (!snapshotEqual(record.after, expectedAfter)) {
      throw new Error(`Cleanup marketplace record ${record.target} has an invalid result.`);
    }
  }
  if (record.beforeHash !== snapshotHash(record.before, "quarantine before snapshot")
    || record.afterHash !== snapshotHash(record.after, "quarantine after snapshot")) {
    throw new Error(`Cleanup quarantine record ${record.target} failed canonical hash validation.`);
  }
  if (marker) {
    const plan = marker.targets.find((entry) => entry.id === record.target);
    if (!plan || record.runId !== marker.runId
      || record.beforeHash !== plan.beforeHash
      || record.afterHash !== plan.afterHash) {
      throw new Error(`Cleanup quarantine record ${record.target} does not match the marker.`);
    }
  }
  return record;
}

function validateQuarantine(value, marker = null) {
  assertExactKeys(value, [
    "schemaVersion",
    "protocol",
    "records",
  ], "cleanup quarantine");
  if (value.schemaVersion !== PHASE2_CLEANUP_SCHEMA_VERSION
    || value.protocol !== PHASE2_CLEANUP_PROTOCOL
    || !Array.isArray(value.records)
    || value.records.length > PHASE2_CLEANUP_MATRIX.length) {
    throw new Error("Cleanup quarantine has an unsupported schema.");
  }
  const recordIds = new Set();
  for (const record of value.records) {
    validateQuarantineRecord(record, marker);
    const identity = `${record.runId}:${record.target}`;
    if (recordIds.has(identity)) {
      throw new Error("Cleanup quarantine contains duplicate target records.");
    }
    recordIds.add(identity);
  }
  if (marker && marker.status !== "completed") {
    const expectedTargets = marker.targets
      .filter((target) => target.beforeHash !== target.afterHash)
      .map((target) => `${marker.runId}:${target.id}`);
    if (expectedTargets.length !== recordIds.size
      || expectedTargets.some((identity) => !recordIds.has(identity))) {
      throw new Error("Cleanup quarantine does not contain the exact marker backup set.");
    }
  }
  return value;
}

function getMementoForScope(context, scope) {
  if (scope === "global") return context.globalState;
  if (scope === "workspace") return context.workspaceState;
  throw new Error(`Unsupported Memento cleanup scope: ${scope}.`);
}

function getConfigurationTarget(vscode, scope) {
  if (scope === "global") return vscode.ConfigurationTarget.Global;
  if (scope === "workspace") return vscode.ConfigurationTarget.Workspace;
  if (scope === "workspaceFolder") return vscode.ConfigurationTarget.WorkspaceFolder;
  throw new Error(`Unsupported configuration cleanup scope: ${scope}.`);
}

function inspectConfigurationScope(vscode, specification) {
  const configuration = vscode.workspace.getConfiguration("chat");
  const inspection = configuration.inspect("plugins.marketplaces");
  if (!inspection) {
    throw new Error("Cannot inspect chat.plugins.marketplaces; cleanup is blocked.");
  }
  let value;
  if (specification.scope === "global") value = inspection.globalValue;
  else if (specification.scope === "workspace") value = inspection.workspaceValue;
  else if (specification.scope === "workspaceFolder") {
    value = inspection.workspaceFolderValue;
  } else {
    throw new Error(`Unsupported configuration scope: ${specification.scope}.`);
  }
  if (value !== undefined) {
    validateMarketplaceList(value, `chat.plugins.marketplaces ${specification.scope}`);
  }
  return value === undefined ? absent() : present(value);
}

function readSnapshot(vscode, context, specification) {
  if (specification.kind === "memento") {
    const state = getMementoForScope(context, specification.scope);
    const value = state.get(specification.key);
    return value === undefined ? absent() : present(value);
  }
  return inspectConfigurationScope(vscode, specification);
}

function transformSnapshot(specification, before) {
  if (!before.present) return absent();
  if (specification.kind === "memento") return absent();
  validateMarketplaceList(before.value, specification.id);
  return present(before.value.filter(
    (entry) => !isExactCanonicalMarketplaceRef(entry),
  ));
}

function snapshotEqual(left, right) {
  return snapshotHash(left, "left cleanup snapshot")
    === snapshotHash(right, "right cleanup snapshot");
}

function buildInitialPlan(vscode, context) {
  return PHASE2_CLEANUP_MATRIX.map((specification) => {
    const before = readSnapshot(vscode, context, specification);
    const after = transformSnapshot(specification, before);
    return {
      specification,
      before,
      after,
      target: {
        ...specification,
        beforeHash: snapshotHash(before, `${specification.id} before`),
        afterHash: snapshotHash(after, `${specification.id} after`),
      },
    };
  });
}

function buildMarker(plans, now) {
  const timestamp = now.toISOString();
  return {
    schemaVersion: PHASE2_CLEANUP_SCHEMA_VERSION,
    protocol: PHASE2_CLEANUP_PROTOCOL,
    runId: crypto.randomUUID(),
    status: "pending",
    createdAt: timestamp,
    updatedAt: timestamp,
    completedAt: null,
    targets: plans.map((plan) => plan.target),
  };
}

async function writeMementoAndReadBack(state, key, value, validate) {
  await state.update(key, value);
  const readBack = state.get(key);
  validate(readBack);
}

async function writeMarker(context, marker) {
  validateMarker(marker);
  await writeMementoAndReadBack(
    context.globalState,
    PHASE2_CLEANUP_MARKER_KEY,
    marker,
    (readBack) => {
      if (canonicalHash(readBack) !== canonicalHash(marker)) {
        throw new Error("Cleanup marker readback mismatch; activation is blocked.");
      }
    },
  );
}

function readMarker(context) {
  const raw = context.globalState.get(PHASE2_CLEANUP_MARKER_KEY);
  if (raw === undefined) return null;
  return validateMarker(raw);
}

function readQuarantine(context) {
  const raw = context.globalState.get(PHASE2_CLEANUP_QUARANTINE_KEY);
  if (raw === undefined) return null;
  return validateQuarantine(raw);
}

function verifyCurrentSnapshotAgainstPlan(vscode, context, plan, allowAfter) {
  const current = readSnapshot(vscode, context, plan.specification);
  const currentHash = snapshotHash(current, `${plan.specification.id} current`);
  if (currentHash !== plan.target.beforeHash
    && (!allowAfter || currentHash !== plan.target.afterHash)) {
    throw new Error(
      `Cleanup target ${plan.specification.id} changed outside the approved purge protocol.`,
    );
  }
  return current;
}

async function writeQuarantine(context, quarantine, marker) {
  validateQuarantine(quarantine, marker);
  await writeMementoAndReadBack(
    context.globalState,
    PHASE2_CLEANUP_QUARANTINE_KEY,
    quarantine,
    (readBack) => {
      const validated = validateQuarantine(readBack, marker);
      if (canonicalHash(validated) !== canonicalHash(quarantine)) {
        throw new Error("Cleanup quarantine readback mismatch; deletion is blocked.");
      }
    },
  );
}

function quarantineForPlans(plans, marker, now) {
  const backedUpAt = now.toISOString();
  const records = plans.flatMap((plan) => {
    if (plan.target.beforeHash === plan.target.afterHash) return [];
    return [{
      runId: marker.runId,
      target: plan.specification.id,
      before: plan.before,
      beforeHash: plan.target.beforeHash,
      after: transformSnapshot(plan.specification, plan.before),
      afterHash: plan.target.afterHash,
      backedUpAt,
      retainUntil: new Date(now.getTime() + PHASE2_CLEANUP_RETAIN_MS).toISOString(),
    }];
  });
  return {
    schemaVersion: PHASE2_CLEANUP_SCHEMA_VERSION,
    protocol: PHASE2_CLEANUP_PROTOCOL,
    records,
  };
}

async function writeTargetAfter(vscode, context, plan) {
  const { specification } = plan;
  const current = verifyCurrentSnapshotAgainstPlan(vscode, context, plan, true);
  if (!snapshotEqual(current, plan.before)) {
    return;
  }
  if (specification.kind === "memento") {
    const state = getMementoForScope(context, specification.scope);
    await state.update(specification.key, undefined);
    const readBack = readSnapshot(vscode, context, specification);
    if (readBack.present || snapshotHash(readBack, "Memento deletion readback")
      !== plan.target.afterHash) {
      throw new Error(`Memento deletion readback failed for ${specification.id}.`);
    }
    return;
  }
  const configuration = vscode.workspace.getConfiguration("chat");
  await configuration.update(
    "plugins.marketplaces",
    transformSnapshot(specification, current).value,
    getConfigurationTarget(vscode, specification.scope),
  );
  const readBack = readSnapshot(vscode, context, specification);
  if (snapshotHash(readBack, "configuration purge readback") !== plan.target.afterHash) {
    throw new Error(`Marketplace configuration readback failed for ${specification.id}.`);
  }
}

function transitionMarker(marker, status, now) {
  const updatedAt = now.toISOString();
  return {
    ...marker,
    status,
    updatedAt,
    completedAt: status === "completed" ? updatedAt : null,
  };
}

async function finishBackedUpPurge(vscode, context, marker, quarantine, now) {
  const plans = marker.targets.map((target) => {
    const specification = PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === target.id);
    const record = quarantine.records.find((entry) => entry.target === target.id);
    const before = record?.before
      ?? absent();
    return { specification, target, before };
  });
  for (const plan of plans) {
    if (plan.target.beforeHash === plan.target.afterHash) {
      continue;
    }
    await writeTargetAfter(vscode, context, plan);
  }
  const completed = transitionMarker(marker, "completed", now);
  await writeMarker(context, completed);
  return completed;
}

async function resumePending(vscode, context, marker, quarantine, now) {
  const existingForRun = quarantine?.records.some((record) => record.runId === marker.runId);
  if (existingForRun && quarantine.records.some((record) => record.runId !== marker.runId)) {
    throw new Error("Cleanup quarantine mixes unrelated purge runs.");
  }
  const plans = marker.targets.map((target) => ({
    specification: PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === target.id),
    target,
    before: null,
  }));
  if (existingForRun) {
    validateQuarantine(quarantine, marker);
  } else {
    for (const plan of plans) {
      plan.before = verifyCurrentSnapshotAgainstPlan(vscode, context, plan, false);
    }
    const nextQuarantine = quarantineForPlans(plans, marker, now);
    if (quarantine?.records.length) {
      throw new Error("A pending cleanup cannot replace unrelated quarantine records.");
    }
    await writeQuarantine(context, nextQuarantine, marker);
    quarantine = nextQuarantine;
  }
  const backedUp = transitionMarker(marker, "backed-up", now);
  await writeMarker(context, backedUp);
  return finishBackedUpPurge(vscode, context, backedUp, quarantine, now);
}

async function runPhase2Stage3Cleanup(vscode, context, {
  now = new Date(),
  onObservation = () => {},
} = {}) {
  const observe = (status) => onObservation({
    protocol: PHASE2_CLEANUP_PROTOCOL,
    status,
    purgeTargets: PHASE2_CLEANUP_MATRIX.map((entry) => entry.id),
  });
  if (!(now instanceof Date) || Number.isNaN(now.getTime())) {
    throw new Error("Cleanup now value must be a valid Date.");
  }
  let marker = readMarker(context);
  let quarantine = readQuarantine(context);
  if (!marker && quarantine?.records.length) {
    throw new Error("Orphaned cleanup quarantine is unsupported; activation is blocked.");
  }
  if (!marker) {
    const plans = buildInitialPlan(vscode, context);
    marker = buildMarker(plans, now);
    await writeMarker(context, marker);
    observe(marker.status);
    const completed = await resumePending(
      vscode,
      context,
      marker,
      quarantine,
      now,
    );
    observe(completed.status);
    return completed;
  }
  if (quarantine) validateQuarantine(quarantine, marker);
  if (marker.status === "completed") {
    const expectedBackupIds = marker.targets
      .filter((target) => target.beforeHash !== target.afterHash)
      .map((target) => `${marker.runId}:${target.id}`);
    const withinRetentionWindow = now.getTime()
      < Date.parse(marker.completedAt) + PHASE2_CLEANUP_RETAIN_MS;
    const backedUpIds = new Set((quarantine?.records ?? []).map(
      (record) => `${record.runId}:${record.target}`,
    ));
    if (withinRetentionWindow
      && (expectedBackupIds.length !== backedUpIds.size
        || expectedBackupIds.some((identity) => !backedUpIds.has(identity)))) {
      throw new Error(
        "Completed cleanup is missing required quarantine backups within the 90-day retention window.",
      );
    }
    const retainedRecords = (quarantine?.records ?? []).filter(
      (record) => Date.parse(record.retainUntil) > now.getTime(),
    );
    if (quarantine && retainedRecords.length !== quarantine.records.length) {
      await writeQuarantine(context, {
        ...quarantine,
        records: retainedRecords,
      }, marker);
    }
    observe("completed");
    return marker;
  }
  if (marker.status === "backed-up") {
    if (!quarantine) {
      throw new Error("Backed-up cleanup marker is missing its quarantine.");
    }
    const completed = await finishBackedUpPurge(
      vscode,
      context,
      marker,
      quarantine,
      now,
    );
    observe(completed.status);
    return completed;
  }
  const completed = await resumePending(
    vscode,
    context,
    marker,
    quarantine,
    now,
  );
  observe(completed.status);
  return completed;
}

module.exports = {
  MARKETPLACE_TARGET,
  PHASE2_CLEANUP_PROTOCOL,
  PHASE2_CLEANUP_SCHEMA_VERSION,
  PHASE2_CLEANUP_MARKER_KEY,
  PHASE2_CLEANUP_QUARANTINE_KEY,
  PHASE2_CLEANUP_RETAIN_MS,
  PHASE2_CLEANUP_MATRIX,
  canonicalHash,
  canonicalizeJson,
  validateMarketplaceList,
  validateMarker,
  validateQuarantine,
  validateQuarantineRecord,
  runPhase2Stage3Cleanup,
};
