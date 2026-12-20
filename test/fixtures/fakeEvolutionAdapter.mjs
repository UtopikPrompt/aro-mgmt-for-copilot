import { createHash } from "node:crypto";

function clone(value) {
  return structuredClone(value);
}

function digest(value) {
  const canonicalize = (item) => {
    if (Array.isArray(item)) return item.map(canonicalize);
    if (item !== null && typeof item === "object") {
      return Object.fromEntries(Object.keys(item).sort().map((key) => [
        key, canonicalize(item[key]),
      ]));
    }
    return item;
  };
  return createHash("sha256")
    .update(JSON.stringify(canonicalize(value)))
    .digest("hex");
}

export function createFakeEvolutionAdapter({
  baseline,
  health,
  killSwitch,
} = {}) {
  const state = {
    baseline: clone(baseline),
    active: {
      modelId: baseline.modelId,
      releaseId: baseline.releaseId,
      generation: baseline.generation,
      payload: clone(baseline.payload),
      revision: 0,
    },
    health: clone(health ?? baseline.healthyEvidence),
    fences: new Map(),
    outcomes: new Map(),
    journal: [],
    evidence: [],
    staged: new Map(),
    crashes: [],
    mutationCount: 0,
    nextFence: 1,
    killSwitch: clone(killSwitch),
  };

  function mutation() {
    state.mutationCount += 1;
  }

  function scopeKey(scope) {
    return `${scope.tenantId}/${scope.workspaceId}/${scope.environmentId}`;
  }

  return {
    async refreshKillSwitch(scope, expectedRevision) {
      if (scopeKey(scope) !== scopeKey(state.baseline.scope)
          || state.killSwitch === undefined
          || scopeKey(state.killSwitch) !== scopeKey(scope)
          || expectedRevision !== state.killSwitch.revision) {
        return undefined;
      }
      return clone(state.killSwitch);
    },
    async getOutcome(idempotencyKey, operation) {
      return clone(state.outcomes.get(`${operation}:${idempotencyKey}`));
    },
    async acquireFence(scope, idempotencyKey, operation) {
      mutation();
      const key = `${operation}:${idempotencyKey}`;
      const previous = state.fences.get(key);
      if (previous) return clone(previous);
      const fence = {
        token: `fence-${state.nextFence++}`,
        scopeKey: scopeKey(scope),
        operation,
        idempotencyKey,
        generation: state.active.revision,
      };
      state.fences.set(key, fence);
      return clone(fence);
    },
    async getActive(scope) {
      if (scopeKey(scope) !== scopeKey(state.baseline.scope)) return null;
      return clone(state.active);
    },
    async captureBaseline(scope, fence) {
      if (scopeKey(scope) !== fence.scopeKey) throw new Error("Fence scope mismatch");
      return clone(state.baseline);
    },
    async appendJournal(entry) {
      mutation();
      const known = [...state.fences.values()].some(
        (fence) => fence.token === entry.fence.token,
      );
      if (!known) throw new Error("Unknown execution fence");
      state.journal.push(clone(entry));
    },
    async stage(fence, candidate) {
      mutation();
      state.staged.set(fence.token, clone(candidate));
    },
    async commit(fence, command) {
      mutation();
      if (state.active.revision !== command.expectedRevision
          || fence.generation !== command.expectedRevision) {
        const error = new Error("Active generation compare-and-set failed");
        error.code = "CAS_CONFLICT";
        throw error;
      }
      if (!state.staged.has(fence.token)
          || JSON.stringify(state.staged.get(fence.token))
            !== JSON.stringify(clone(command.candidate))) {
        throw new Error("Candidate was not staged under the same fence");
      }
      state.active = {
        modelId: command.candidate.modelId ?? state.baseline.modelId,
        releaseId: command.candidate.releaseId ?? state.baseline.releaseId,
        generation: command.candidate.generation,
        payload: clone(command.candidate.payload),
        revision: state.active.revision + 1,
      };
      return clone(state.active);
    },
    async restore(fence, snapshot, command) {
      mutation();
      if (state.active.revision !== command.expectedRevision) {
        const error = new Error("Restore compare-and-set failed");
        error.code = "CAS_CONFLICT";
        throw error;
      }
      if (command.approvedBaselineOnly !== true) {
        throw new Error("Restore requires approved-baseline-only authority");
      }
      state.active = {
        modelId: snapshot.modelId,
        releaseId: snapshot.releaseId,
        generation: snapshot.generation,
        payload: clone(snapshot.payload),
        revision: state.active.revision + 1,
      };
      state.health = clone(snapshot.healthyEvidence);
      return clone(state.active);
    },
    async verifyHealth(scope, snapshot) {
      if (scopeKey(scope) !== scopeKey(snapshot.scope)) {
        return { verified: false, checksum: digest({ mismatch: true }) };
      }
      return {
        verified: state.health.verified === true
          && state.active.modelId === snapshot.modelId
          && state.active.releaseId === snapshot.releaseId
          && state.active.generation === snapshot.generation
          && digest(state.active.payload) === snapshot.payloadChecksum,
        checksum: digest(state.health),
      };
    },
    async writeEvidence(evidence) {
      mutation();
      state.evidence.push(clone(evidence));
      state.outcomes.set(`${evidence.operation}:${evidence.idempotencyKey}`, clone(evidence));
      return clone(evidence);
    },
    crash({ point }) {
      state.crashes.push(point);
    },
    snapshot() {
      return clone(state);
    },
    forceActive(active) {
      state.active = { ...clone(active), revision: state.active.revision + 1 };
      mutation();
    },
    setKillSwitch(nextKillSwitch) {
      state.killSwitch = clone(nextKillSwitch);
    },
  };
}
