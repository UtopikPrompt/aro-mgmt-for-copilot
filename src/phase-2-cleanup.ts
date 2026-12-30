import * as crypto from "node:crypto";

import { MARKETPLACE_TARGET, isExactCanonicalMarketplaceRef, validateMarketplaceList } from "./marketplace-detection";

const PHASE2_CLEANUP_PROTOCOL = "aro-phase2-stage3-read-only-purge";
const PHASE2_CLEANUP_SCHEMA_VERSION = 1;
const PHASE2_CLEANUP_MARKER_KEY = "aro-mgmt.phase2Cleanup.marker.v1";
const PHASE2_CLEANUP_QUARANTINE_KEY = "aro-mgmt.phase2Cleanup.quarantine.v1";
const PHASE2_CLEANUP_RETAIN_MS = 90 * 24 * 60 * 60 * 1000;
const RFC_4122_UUID_V4_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i;

export interface CleanupSpecification {
  readonly id: string;
  readonly kind: "memento" | "marketplaceConfiguration";
  readonly scope: "global" | "workspace" | "workspaceFolder";
  readonly key: string;
}

export type CleanupJsonValue =
  | null
  | boolean
  | number
  | string
  | readonly CleanupJsonValue[]
  | { readonly [key: string]: CleanupJsonValue };

export type CleanupSnapshot =
  | { readonly present: false }
  | { readonly present: true; readonly value: CleanupJsonValue };

export interface CleanupTargetPlan {
  readonly id: string;
  readonly kind: "memento" | "marketplaceConfiguration";
  readonly scope: "global" | "workspace" | "workspaceFolder";
  readonly key: string;
  readonly beforeHash: string;
  readonly afterHash: string;
}

export interface CleanupMarker {
  readonly schemaVersion: typeof PHASE2_CLEANUP_SCHEMA_VERSION;
  readonly protocol: typeof PHASE2_CLEANUP_PROTOCOL;
  readonly runId: string;
  readonly status: "pending" | "backed-up" | "completed";
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly completedAt: string | null;
  readonly targets: readonly CleanupTargetPlan[];
}

export interface CleanupQuarantineRecord {
  readonly runId: string;
  readonly target: string;
  readonly before: CleanupSnapshot;
  readonly beforeHash: string;
  readonly after: CleanupSnapshot;
  readonly afterHash: string;
  readonly backedUpAt: string;
  readonly retainUntil: string;
}

export interface CleanupQuarantine {
  readonly schemaVersion: typeof PHASE2_CLEANUP_SCHEMA_VERSION;
  readonly protocol: typeof PHASE2_CLEANUP_PROTOCOL;
  readonly records: readonly CleanupQuarantineRecord[];
}

const PHASE2_CLEANUP_MATRIX: readonly CleanupSpecification[] = Object.freeze([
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

function isPlainObject(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

function assertExactKeys(value: unknown, expectedKeys: readonly string[], label: string): asserts value is Record<string, unknown> {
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

function canonicalizeJson(value: unknown, seen = new Set<object>()): CleanupJsonValue {
  if (value === null || typeof value === "boolean" || typeof value === "string") return value;
  if (typeof value === "number") {
    if (!Number.isFinite(value)) throw new Error("Non-finite numbers cannot be quarantined.");
    return value;
  }
  if (typeof value !== "object") {
    throw new Error("Unsupported value type in persisted cleanup state.");
  }
  if (seen.has(value)) throw new Error("Circular values cannot be quarantined.");
  seen.add(value);
  let canonical: CleanupJsonValue;
  if (Array.isArray(value)) {
    canonical = value.map((entry) => canonicalizeJson(entry, seen));
  } else {
    if (!isPlainObject(value)) throw new Error("Unsupported value type in persisted cleanup state.");
    const canonicalObject: { [key: string]: CleanupJsonValue } = {};
    for (const key of Object.keys(value).sort()) {
      canonicalObject[key] = canonicalizeJson(value[key], seen);
    }
    canonical = canonicalObject;
  }
  seen.delete(value);
  return canonical;
}

function canonicalHash(value: unknown): string {
  return crypto.createHash("sha256")
    .update(JSON.stringify(canonicalizeJson(value)))
    .digest("hex");
}

function isIsoTimestamp(value: unknown): value is string {
  if (typeof value !== "string") return false;
  const parsed = new Date(value);
  return !Number.isNaN(parsed.getTime()) && parsed.toISOString() === value;
}

function present(value: unknown): CleanupSnapshot {
  return { present: true, value: canonicalizeJson(value) };
}

function absent(): CleanupSnapshot {
  return { present: false };
}

function validateSnapshotEnvelope(value: unknown, label: string): asserts value is { readonly present: true; readonly value: CleanupJsonValue } | { readonly present: false } {
  if (!isPlainObject(value)) {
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

function snapshotHash(value: unknown, label: string): string {
  validateSnapshotEnvelope(value, label);
  return canonicalHash(value);
}

function sameTarget(left: unknown, right: unknown): boolean {
  if (!isPlainObject(left) || !isPlainObject(right)) return false;
  return left.id === right.id
}

function validateTargetPlan(plan: unknown): asserts plan is CleanupTargetPlan {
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

function validateMarker(value: unknown): CleanupMarker {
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
  if (typeof value.status !== "string"
    || (value.status !== "pending"
      && value.status !== "backed-up"
      && value.status !== "completed")) {
    throw new Error("Cleanup marker has invalid lifecycle metadata.");
  }
  if (value.schemaVersion !== PHASE2_CLEANUP_SCHEMA_VERSION
    || value.protocol !== PHASE2_CLEANUP_PROTOCOL
    || typeof value.runId !== "string"
    || !RFC_4122_UUID_V4_PATTERN.test(value.runId)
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
  const targets: CleanupTargetPlan[] = [];
  for (const target of value.targets) {
    validateTargetPlan(target);
    targets.push({
      id: target.id,
      kind: target.kind,
      scope: target.scope,
      key: target.key,
      beforeHash: target.beforeHash,
      afterHash: target.afterHash,
    });
  }
  for (let index = 0; index < PHASE2_CLEANUP_MATRIX.length; index += 1) {
    const target = targets[index];
    const specification = PHASE2_CLEANUP_MATRIX[index];
    if (!target || !specification || !sameTarget(target, specification)) {
      throw new Error("Cleanup marker target order or scope matrix is unsupported.");
    }
  }
  if (value.status === "completed"
    && isIsoTimestamp(value.completedAt)
    && Date.parse(value.completedAt) < Date.parse(value.updatedAt)) {
    throw new Error("Cleanup marker completion timestamp is inconsistent.");
  }
  if (typeof value.runId !== "string"
    || !isIsoTimestamp(value.createdAt)
    || !isIsoTimestamp(value.updatedAt)
    || !(value.completedAt === null || isIsoTimestamp(value.completedAt))) {
    throw new Error("Cleanup marker has invalid lifecycle metadata.");
  }
  return {
    schemaVersion: PHASE2_CLEANUP_SCHEMA_VERSION,
    protocol: PHASE2_CLEANUP_PROTOCOL,
    runId: value.runId,
    status: value.status,
    createdAt: value.createdAt,
    updatedAt: value.updatedAt,
    completedAt: value.completedAt,
    targets,
  };
}

function validateQuarantineRecord(record: unknown, marker: CleanupMarker | null = null): asserts record is CleanupQuarantineRecord {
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
    if (!record.before.present || !record.after.present) {
      throw new Error(`Cleanup marketplace record ${record.target} is missing configuration values.`);
    }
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
}

function validateQuarantine(value: unknown, marker: CleanupMarker | null = null): CleanupQuarantine {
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
  const recordIds = new Set<string>();
  const records: CleanupQuarantineRecord[] = [];
  for (const record of value.records) {
    validateQuarantineRecord(record, marker);
    const identity = `${record.runId}:${record.target}`;
    if (recordIds.has(identity)) {
      throw new Error("Cleanup quarantine contains duplicate target records.");
    }
    recordIds.add(identity);
    records.push(record);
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
  return {
    schemaVersion: PHASE2_CLEANUP_SCHEMA_VERSION,
    protocol: PHASE2_CLEANUP_PROTOCOL,
    records,
  };
}

function getMementoForScope(context: import("vscode").ExtensionContext, scope: "global" | "workspace" | "workspaceFolder"): import("vscode").Memento {
  if (scope === "global") return context.globalState;
  if (scope === "workspace") return context.workspaceState;
  throw new Error(`Unsupported Memento cleanup scope: ${scope}.`);
}

function getConfigurationTarget(vscode: typeof import("vscode"), scope: "global" | "workspace" | "workspaceFolder"): import("vscode").ConfigurationTarget {
  if (scope === "global") return vscode.ConfigurationTarget.Global;
  if (scope === "workspace") return vscode.ConfigurationTarget.Workspace;
  if (scope === "workspaceFolder") return vscode.ConfigurationTarget.WorkspaceFolder;
  throw new Error(`Unsupported configuration cleanup scope: ${scope}.`);
}

function inspectConfigurationScope(vscode: typeof import("vscode"), specification: CleanupSpecification): CleanupSnapshot {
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

function readSnapshot(vscode: typeof import("vscode"), context: import("vscode").ExtensionContext, specification: CleanupSpecification): CleanupSnapshot {
  if (specification.kind === "memento") {
    const state = getMementoForScope(context, specification.scope);
    const value = state.get(specification.key);
    return value === undefined ? absent() : present(value);
  }
  return inspectConfigurationScope(vscode, specification);
}

function transformSnapshot(specification: CleanupSpecification, before: CleanupSnapshot): CleanupSnapshot {
  if (!before.present) return absent();
  if (specification.kind === "memento") return absent();
  if (!Array.isArray(before.value)) {
    throw new Error(`${specification.id} contains invalid marketplace configuration.`);
  }
  const entries = before.value;
  validateMarketplaceList(entries, specification.id);
  return present(entries.filter(
    (entry) => !isExactCanonicalMarketplaceRef(entry),
  ));
}

function snapshotEqual(left: CleanupSnapshot, right: CleanupSnapshot): boolean {
  return snapshotHash(left, "left cleanup snapshot")
    === snapshotHash(right, "right cleanup snapshot");
}

export interface CleanupPlan {
  readonly specification: CleanupSpecification;
  readonly before: CleanupSnapshot;
  readonly after: CleanupSnapshot;
  readonly target: CleanupTargetPlan;
}

function buildInitialPlan(vscode: typeof import("vscode"), context: import("vscode").ExtensionContext): CleanupPlan[] {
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

function buildMarker(plans: readonly CleanupPlan[], now: Date): CleanupMarker {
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

async function writeMementoAndReadBack(
  state: import("vscode").Memento,
  key: string,
  value: unknown,
  validate: (readBack: unknown) => void,
): Promise<void> {
  await state.update(key, value);
  const readBack = state.get(key);
  validate(readBack);
}

async function writeMarker(context: import("vscode").ExtensionContext, marker: CleanupMarker): Promise<void> {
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

function readMarker(context: import("vscode").ExtensionContext): CleanupMarker | null {
  const raw = context.globalState.get(PHASE2_CLEANUP_MARKER_KEY);
  if (raw === undefined) return null;
  return validateMarker(raw);
}

function readQuarantine(context: import("vscode").ExtensionContext): CleanupQuarantine | null {
  const raw = context.globalState.get(PHASE2_CLEANUP_QUARANTINE_KEY);
  if (raw === undefined) return null;
  return validateQuarantine(raw);
}

function verifyCurrentSnapshotAgainstPlan(
  vscode: typeof import("vscode"),
  context: import("vscode").ExtensionContext,
  plan: { readonly specification: CleanupSpecification; readonly target: CleanupTargetPlan },
  allowAfter: boolean,
): CleanupSnapshot {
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

async function writeQuarantine(
  context: import("vscode").ExtensionContext,
  quarantine: CleanupQuarantine,
  marker: CleanupMarker,
): Promise<void> {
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

function quarantineForPlans(plans: readonly CleanupPlan[], marker: CleanupMarker, now: Date): CleanupQuarantine {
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

async function writeTargetAfter(
  vscode: typeof import("vscode"),
  context: import("vscode").ExtensionContext,
  plan: { readonly specification: CleanupSpecification; readonly target: CleanupTargetPlan; readonly before: CleanupSnapshot },
): Promise<void> {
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
  const transformed = transformSnapshot(specification, current);
  if (!transformed.present) {
    throw new Error(`Marketplace configuration purge readback failed for ${specification.id}.`);
  }
  await configuration.update(
    "plugins.marketplaces",
    transformed.value,
    getConfigurationTarget(vscode, specification.scope),
  );
  const readBack = readSnapshot(vscode, context, specification);
  if (snapshotHash(readBack, "configuration purge readback") !== plan.target.afterHash) {
    throw new Error(`Marketplace configuration readback failed for ${specification.id}.`);
  }
}

function transitionMarker(
  marker: CleanupMarker,
  status: "pending" | "backed-up" | "completed",
  now: Date,
): CleanupMarker {
  const updatedAt = now.toISOString();
  return {
    ...marker,
    status,
    updatedAt,
    completedAt: status === "completed" ? updatedAt : null,
  };
}

async function finishBackedUpPurge(
  vscode: typeof import("vscode"),
  context: import("vscode").ExtensionContext,
  marker: CleanupMarker,
  quarantine: CleanupQuarantine,
  now: Date,
): Promise<CleanupMarker> {
  const plans = marker.targets.map((target) => {
    const specification = PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === target.id);
    if (!specification) {
      throw new Error(`Unsupported cleanup target plan: ${target.id}.`);
    }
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

async function resumePending(
  vscode: typeof import("vscode"),
  context: import("vscode").ExtensionContext,
  marker: CleanupMarker,
  quarantine: CleanupQuarantine | null,
  now: Date,
): Promise<CleanupMarker> {
  const existingForRun = quarantine?.records.some((record) => record.runId === marker.runId);
  if (existingForRun && quarantine?.records.some((record) => record.runId !== marker.runId)) {
    throw new Error("Cleanup quarantine mixes unrelated purge runs.");
  }
  const plans: Array<{ specification: CleanupSpecification; target: CleanupTargetPlan; before: CleanupSnapshot | null }> = [];
  for (const target of marker.targets) {
    const specification = PHASE2_CLEANUP_MATRIX.find((entry) => entry.id === target.id);
    if (!specification) throw new Error(`Unsupported cleanup target plan: ${target.id}.`);
    plans.push({ specification, target, before: null });
  }
  if (existingForRun) {
    validateQuarantine(quarantine, marker);
  } else {
    for (const plan of plans) {
      plan.before = verifyCurrentSnapshotAgainstPlan(vscode, context, plan, false);
    }
    const completePlans: CleanupPlan[] = plans.map((plan) => ({
      specification: plan.specification,
      target: plan.target,
      before: plan.before ?? absent(),
      after: transformSnapshot(plan.specification, plan.before ?? absent()),
    }));
    const nextQuarantine = quarantineForPlans(completePlans, marker, now);
    if (quarantine?.records.length) {
      throw new Error("A pending cleanup cannot replace unrelated quarantine records.");
    }
    await writeQuarantine(context, nextQuarantine, marker);
    quarantine = nextQuarantine;
  }
  const backedUp = transitionMarker(marker, "backed-up", now);
  await writeMarker(context, backedUp);
  if (!quarantine) throw new Error("Backed-up cleanup marker is missing its quarantine.");
  return finishBackedUpPurge(vscode, context, backedUp, quarantine, now);
}

async function runPhase2Stage3Cleanup(vscode: typeof import("vscode"), context: import("vscode").ExtensionContext, {
  now = new Date(),
  onObservation = () => {},
}: { readonly now?: Date; readonly onObservation?: (observation: { readonly protocol: typeof PHASE2_CLEANUP_PROTOCOL; readonly status: string; readonly purgeTargets: readonly string[] }) => void } = {}): Promise<CleanupMarker> {
  const observe = (status: string) => onObservation({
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
    if (!marker.completedAt) throw new Error("Completed cleanup marker is missing a completion timestamp.");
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

export { MARKETPLACE_TARGET,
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
  runPhase2Stage3Cleanup, };