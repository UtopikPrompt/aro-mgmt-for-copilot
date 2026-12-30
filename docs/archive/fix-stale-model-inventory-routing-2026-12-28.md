# Plan: Fix Stale Model Inventory Routing

> **Archived plan — 2026-12-28.** The behavior described here was implemented.
> **Superseded by:** [Model routing](../models/model-routing.md),
> [Runtime contracts and state](../architecture/runtime-contracts-and-state.md),
> and [Routing observability and feedback](../operations/routing-observability-and-feedback.md).

**Plan ID:** `fix-stale-model-inventory-routing-2026-12-28`  
**Date:** 2026-12-28  
**Status:** Read-only specification — no implementation  
**Scope:** Model inventory refresh behavior during routing decisions

---

## Problem Statement

The current model inventory management system lacks explicit handling for the stale inventory state during active refresh operations. When a 60-second TTL snapshot becomes stale and a refresh is in-flight, routing decisions may select from outdated inventory data, or may fail to preserve successful terminal states from prior queries.

### Current Behavior

1. **Inventory state machine:** `ACTIVE` → `PENDING_LATE_ALLOWED` → `SUCCEEDED` or `REJECTED`
2. **Terminal states:** `SUCCEEDED` (live models obtained), `REJECTED` (refresh failed)
3. **Snapshot TTL:** 60 seconds (`MODEL_INVENTORY_SNAPSHOT_TTL_MS = 60_000`)
4. **Stale detection:** Via `readFreshModelInventorySnapshot()`, which blocks stale snapshots outright
5. **REJECTED terminal behavior:** No retry allowed; subsequent queries immediately reject without re-attempting

### Issues

1. **Loss of successful inventory during refresh:** If a refresh is active while snapshot is stale, `readFreshModelInventorySnapshot(undefined)` returns unavailable, discarding known-good models from the successful terminal state.
2. **Terminal REJECTED remains unavailable:** A single refresh failure prevents all subsequent routing until explicit retry, with no fallback to known identities.
3. **Ranking semantics unchanged:** Candidate selection order must remain stable across refresh cycles.

---

## Proposed Solution

**Principle:** Preserve successful terminal live model inventory while refresh is active *or* snapshot is stale (≥60s old); only abandon if refresh completes with explicit failure.

### 1. Inventory Availability Decision Logic

**Modify:** `readCurrentModelInventorySnapshot()` and routing callers that consume inventory.

**Rule:**
- If `terminalModelInventoryGeneration?.state === "SUCCEEDED"`:
  - Return live inventory from successful terminal result, **regardless of snapshot age**
  - Terminal result remains authoritative until explicitly replaced by a new successful refresh
- If `terminalModelInventoryGeneration?.state === "REJECTED"`:
  - Return inventory status as "unavailable" with `inventoryState: "REJECTED"` and `rejected: true`
  - Terminal REJECTED state remains unavailable; do not fall back to stale snapshot
- If `activeModelInventoryGeneration`:
  - Snapshot is currently being refreshed
  - If snapshot is fresh OR a successful terminal exists, preserve it
  - If snapshot is stale AND no successful terminal exists, return stale inventory with explicit status
- If no active or terminal generation:
  - Use `readFreshModelInventorySnapshot()` unchanged (requires fresh snapshot)

### 2. Refresh Triggering Behavior

**Modify:** `refreshModelInventorySnapshot()` decision point.

**Rule:**
- Do not start a new refresh if `terminalModelInventoryGeneration?.state === "SUCCEEDED"` and snapshot is fresh
- If snapshot is stale (≥60s):
  - If successful terminal exists: may start refresh in background but preserve terminal result for routing
  - If terminal REJECTED: return rejection without retry
  - If no terminal or terminal is SUCCEEDED: start refresh if not already active
- Explicit refresh (`explicitRefresh: true`) always starts a new generation regardless of terminal state

### 3. Terminal REJECTED Behavior

**Modify:** `refreshModelInventorySnapshot()` and routing decision entry points.

**Rule:**
- A terminal REJECTED state indicates the refresh endpoint is unavailable or authentication failed
- Do not auto-retry; return rejected status to routing caller
- Routing callers must decide:
  - Use fallback: dispatch with selected Chat model (no routing constraint)
  - Block: wait for user-triggered retry via `aro-mgmt.openModelSettings` with `refreshInventory: true`
- Rejections do not expire; only explicit user action via UI or `explicitRefresh: true` parameter may retry

### 4. Routing Decision Entry Points

**Modify:** `modelPolicyUiGetModelChargeDiagnostics()` and dispatch preparation paths.

**Rule:**
- When evaluating routing candidates, check inventory status:
  - `cached-fresh` with `modelsSource: "live"`: Use live models from successful terminal
  - `cached-stale`: Use stale models if successful terminal exists; mark age and status in diagnostics
  - `inventoryState: "REJECTED"` with `rejected: true`: Block live routing; offer fallback
  - `pending` or `inventoryState: "PENDING_LATE_ALLOWED"`: Preserve cached-fresh or stale snapshot while waiting (do not block)

---

## Exact Files and Changes

### 1. `src/model-inventorySnapshot.js`

**Current exports:**
- `readFreshModelInventorySnapshot()` — currently blocks stale snapshots entirely
- `readModelInventorySnapshot()` — reads snapshot and determines `inventoryStatus: "cached-stale"`

**Changes required:** None. File already implements correct state detection.

### 2. `src/extension.js`

**Key functions to modify:**

#### A. `readCurrentModelInventorySnapshot()` (lines 290–360)

**Current behavior:**
```javascript
function readCurrentModelInventorySnapshot(value) {
  // ... pending/active checks ...
  if (terminal?.state === "REJECTED") {
    return { inventoryStatus: "unavailable", inventoryState: "REJECTED", rejected: true, ... };
  }
  const inventory = readStoredModelInventorySnapshot(value);
  if (inventory.inventoryStatus !== "cached-fresh" || terminal?.state !== "SUCCEEDED" || ...) {
    return inventory;  // Falls back to any stored snapshot
  }
  return { ...inventory, modelsSource: "live", models: [...] };
}
```

**Required change:**
1. If `terminal?.state === "SUCCEEDED"`: Always return live inventory from terminal result
2. If `terminal?.state === "REJECTED"`: Return rejected status (no fallback)
3. If `activeModelInventoryGeneration`: Check snapshot freshness:
   - If fresh OR successful terminal exists: preserve/return it
   - If stale AND no terminal: return stale inventory (not unavailable)
4. Only call `readFreshModelInventorySnapshot(undefined)` when truly no generation exists

**Pseudocode:**
```javascript
function readCurrentModelInventorySnapshot(value) {
  const terminal = terminalModelInventoryGeneration;
  
  // Terminal REJECTED: cannot use snapshot
  if (terminal?.state === "REJECTED") {
    return { inventoryStatus: "unavailable", inventoryState: "REJECTED", rejected: true, ... };
  }
  
  // Terminal SUCCEEDED: always use it, ignore snapshot age
  if (terminal?.state === "SUCCEEDED") {
    return {
      inventoryStatus: "cached-fresh",
      modelsSource: "live",
      models: terminal.result?.models ?? [],
      inventoryCheckedAt: terminal.result?.snapshot?.checkedAt,
      inventoryAgeMs: ...,
    };
  }
  
  // Active generation: preserve snapshot freshness status
  if (activeModelInventoryGeneration) {
    const inventory = readStoredModelInventorySnapshot(value);
    // If snapshot is stale but no terminal, return stale (don't block)
    if (inventory.inventoryStatus === "cached-stale") {
      return inventory;  // Preserve stale inventory, do not mark unavailable
    }
    return inventory;
  }
  
  // No active/terminal: require fresh snapshot
  return readFreshModelInventorySnapshot(value);
}
```

#### B. `refreshModelInventorySnapshot()` (lines 472–530)

**Current behavior:**
```javascript
if (!force && terminal?.state === "SUCCEEDED") {
  const inventory = readCurrentModelInventorySnapshot(...);
  if (inventory.inventoryStatus === "cached-fresh" && inventory.inventoryCheckedAt === terminal.result?.snapshot?.checkedAt) {
    return waitForModelPolicyInventory(Promise.resolve(terminal.result), token);
  }
}
if (terminal && !force && !explicitRefresh) {
  if (terminal.state === "REJECTED") {
    return waitForModelPolicyInventory(Promise.reject(...), token);  // Blocks forever
  }
}
```

**Required change:**
1. If `terminal?.state === "SUCCEEDED"` and snapshot is fresh: return terminal result
2. If snapshot is stale but successful terminal exists: may start refresh, but do not block routing on stale snapshot
3. If `terminal?.state === "REJECTED"`: return rejection; do not auto-retry
4. Caller must handle stale + no terminal case by using stale snapshot

**Pseudocode:**
```javascript
function refreshModelInventorySnapshot({ token, force = false, explicitRefresh = false } = {}) {
  if (token?.isCancellationRequested) return Promise.reject(...);
  
  if (activeModelInventoryGeneration) {
    return waitForModelPolicyInventory(activeModelInventoryGeneration.operation, token);
  }
  
  const terminal = terminalModelInventoryGeneration;
  
  // Successful terminal: preserve it; only return if snapshot is fresh
  if (!force && terminal?.state === "SUCCEEDED") {
    const inventory = readCurrentModelInventorySnapshot(...);
    if (inventory.inventoryStatus === "cached-fresh" && snapshot.checkedAt === terminal.result?.snapshot?.checkedAt) {
      return waitForModelPolicyInventory(Promise.resolve(terminal.result), token);
    }
    // Snapshot is stale but terminal succeeded: may start refresh, but return terminal
    if (!explicitRefresh) {
      return waitForModelPolicyInventory(Promise.resolve(terminal.result), token);
    }
  }
  
  // Rejected terminal: do not retry without explicit request
  if (terminal && terminal.state === "REJECTED" && !force && !explicitRefresh) {
    return waitForModelPolicyInventory(Promise.reject(terminal.error ?? new Error(...)), token);
  }
  
  // Start new generation
  const generation = startModelInventoryGeneration();
  return waitForModelPolicyInventory(generation.operation, token);
}
```

#### C. `updateModelInventoryStatusBar()` (lines 540–590)

**Current behavior:**
```javascript
} else if (terminalModelInventoryGeneration?.state === "REJECTED" || inventory.inventoryStatus === "unavailable") {
  model-inventoryStatusBar.text = `${aroStatusIcon} Unavailable`;
  ...
}
```

**Required change:**
- Keep status bar "Unavailable" for REJECTED terminal
- Display "Live" when successful terminal exists (regardless of snapshot age)
- Display "Stale" or "Cached (stale)" when snapshot is stale and no successful terminal

**Pseudocode:**
```javascript
if (terminalModelInventoryGeneration?.state === "SUCCEEDED") {
  model-inventoryStatusBar.text = `${aroStatusIcon} Live`;
  model-inventoryStatusBar.tooltip = "Live model inventory is cached from successful refresh.";
} else if (inventory.inventoryStatus === "cached-stale" && !terminalModelInventoryGeneration?.state) {
  model-inventoryStatusBar.text = `${aroStatusIcon} Stale`;
  model-inventoryStatusBar.tooltip = "Model inventory is stale; consider refreshing.";
} else if (terminalModelInventoryGeneration?.state === "REJECTED" || inventory.inventoryStatus === "unavailable") {
  model-inventoryStatusBar.text = `${aroStatusIcon} Unavailable`;
  ...
}
```

#### D. Routing decision entry point (lines 3390–3420, `modelPolicyUiGetModelChargeDiagnostics()`)

**Current behavior:**
```javascript
let inventory = readCurrentModelInventorySnapshot(...);
if (!isLiveModelInventory(inventory)) {
  const unavailableMetadata = {
    inventory: inventory.inventoryStatus,
    ...(inventory.inventoryState === "REJECTED" ? { inventoryState: "REJECTED", rejected: true } : {}),
    ...
  };
  // Block routing if no live inventory
}
```

**Required change:**
1. `isLiveModelInventory(inventory)` checks only for `cached-fresh` with `modelsSource: "live"`
2. If inventory is `cached-stale`, do NOT mark unavailable; instead:
   - Use stale models for routing
   - Mark routing result with `inventoryAge: "stale"` and `inventoryAgeMs: X` in diagnostics
3. If `inventoryState: "REJECTED"`:
   - Block live routing (no candidates available)
   - Suggest fallback to selected Chat model
   - Offer UI action to refresh

**Pseudocode:**
```javascript
let inventory = readCurrentModelInventorySnapshot(...);

// Check if we have usable inventory
const usableLiveInventory = isLiveModelInventory(inventory);  // cached-fresh + modelsSource: "live"
const usableStaleInventory = inventory.inventoryStatus === "cached-stale"
  && Array.isArray(inventory.models);
const hasRejectedInventory = inventory.inventoryState === "REJECTED" && inventory.rejected;

if (!usableLiveInventory && !usableStaleInventory && !hasRejectedInventory) {
  // Truly unavailable
  const unavailableMetadata = { ... };
} else if (hasRejectedInventory) {
  // REJECTED: block live routing
  const rejectedMetadata = {
    configured: false,
    eligible: false,
    inventoryStatus: "unavailable",
    inventoryState: "REJECTED",
    rejected: true,
    reason: "Live model inventory refresh was rejected. Try again or use Chat default.",
    candidates: [],
  };
} else if (usableStaleInventory) {
  // STALE: allow routing but flag age
  const staleMetadata = {
    models: inventory.models,  // Use stale models
    inventoryAgeMs: inventory.inventoryAgeMs,
    inventoryAge: "stale",
    staleWarning: "Model inventory is older than 60 seconds.",
    ...ranking...  // Proceed with routing
  };
} else {
  // LIVE: normal path
  const liveMetadata = { ... };
}
```

### 3. `src/agent-manager.js`

**Review required:** No changes expected.  
**Verification:** Confirm that `resolveEffectiveModelAssignment()` and dispatch callers handle stale inventory status without changing ranking or candidate semantics.

---

## Test Cases

### Unit Tests (in `test/model-routing.test.mjs` or new file)

#### TC-1: Successful terminal is preserved while snapshot is stale

```javascript
test("Successful terminal preserves live inventory while snapshot is stale", () => {
  // Setup: terminalModelInventoryGeneration.state === "SUCCEEDED" with live models
  // Advance time: now > snapshot.checkedAt + 60_000 (stale)
  
  const inventory = readCurrentModelInventorySnapshot(value, now);
  
  // Assert: inventory.inventoryStatus === "cached-fresh"
  // Assert: inventory.modelsSource === "live"
  // Assert: inventory.models from terminal result
  // Assert: inventory.inventoryAgeMs >= 60_000
});
```

#### TC-2: Stale snapshot without terminal is usable for routing

```javascript
test("Stale snapshot without successful terminal is returned, not blocked", () => {
  // Setup: no activeModelInventoryGeneration, no terminalModelInventoryGeneration
  // Stored snapshot is stale (age >= 60_000)
  
  const inventory = readCurrentModelInventorySnapshot(value, now);
  
  // Assert: inventory.inventoryStatus === "cached-stale"
  // Assert: Array.isArray(inventory.models)
  // Assert: NOT inventory.inventoryStatus === "unavailable"
});
```

#### TC-3: REJECTED terminal blocks routing immediately

```javascript
test("REJECTED terminal prevents fallback to stale snapshot", () => {
  // Setup: terminalModelInventoryGeneration.state === "REJECTED"
  // Stored snapshot is stale
  
  const inventory = readCurrentModelInventorySnapshot(value, now);
  
  // Assert: inventory.inventoryStatus === "unavailable"
  // Assert: inventory.inventoryState === "REJECTED"
  // Assert: inventory.rejected === true
  // Assert: NO models array
});
```

#### TC-4: Active refresh preserves stale snapshot during wait

```javascript
test("Active refresh does not block stale snapshot usage", () => {
  // Setup: activeModelInventoryGeneration exists
  // Stored snapshot is stale
  // No successful terminal
  
  const inventory = readCurrentModelInventorySnapshot(value, now);
  
  // Assert: inventory.inventoryStatus === "cached-stale"
  // Assert: Array.isArray(inventory.models)
});
```

#### TC-5: Refresh respects successful terminal while snapshot is stale

```javascript
test("Refresh does not force re-fetch when terminal is SUCCEEDED and only snapshot is stale", () => {
  // Setup: terminalModelInventoryGeneration.state === "SUCCEEDED"
  // Snapshot is stale (age >= 60_000)
  // refreshModelInventorySnapshot({ force: false, explicitRefresh: false })
  
  const result = refreshModelInventorySnapshot();
  
  // Assert: returns Promise.resolve(terminal.result)
  // Assert: does NOT start new activeModelInventoryGeneration
});
```

#### TC-6: REJECTED terminal does not auto-retry

```javascript
test("REJECTED terminal requires explicit retry", () => {
  // Setup: terminalModelInventoryGeneration.state === "REJECTED" with error
  // refreshModelInventorySnapshot({ force: false, explicitRefresh: false })
  
  const result = refreshModelInventorySnapshot();
  
  // Assert: returns Promise.reject(terminal.error)
  // Assert: does NOT start new activeModelInventoryGeneration
});
```

#### TC-7: Routing with stale inventory preserves ranking

```javascript
test("Stale inventory routing preserves candidate order", () => {
  // Setup: inventory.inventoryStatus === "cached-stale", inventory.models available
  // Call recommandDomainModel() or dispatch path
  
  const routing = recommendDomainModel({ ... stale inventory ... });
  
  // Assert: ranking order unchanged from fresh-inventory case
  // Assert: candidates have same rank, rankOf, score
});
```

#### TC-8: Status bar reflects successful terminal despite stale snapshot

```javascript
test("Status bar displays 'Live' when terminal SUCCEEDED, regardless of snapshot age", () => {
  // Setup: terminalModelInventoryGeneration.state === "SUCCEEDED"
  // Snapshot is stale
  // updateModelInventoryStatusBar()
  
  // Assert: model-inventoryStatusBar.text includes "Live"
  // Assert: tooltip references "cached from successful refresh"
});
```

### Integration Tests

#### IT-1: Dispatch during active refresh uses stale + successful terminal

Scenario:
1. User requests dispatch
2. First refresh succeeds, snapshot becomes fresh
3. 65 seconds pass (snapshot now stale)
4. Second refresh starts but is still ACTIVE
5. User requests dispatch again (refresh ongoing)

Expected:
- Dispatch uses live models from successful first refresh
- Rank order unchanged
- No fallback to Chat default
- Diagnostics flag age

#### IT-2: Dispatch after REJECTED refresh blocks live routing

Scenario:
1. First refresh fails (endpoint down), terminal = REJECTED
2. Time passes
3. User requests dispatch
4. No retry triggered

Expected:
- Dispatch blocked; no live candidates
- Fallback to Chat default suggested
- UI offers explicit retry button

---

## Acceptance Criteria

### Must Have

1. **Successful terminal preserved:** `terminalModelInventoryGeneration.state === "SUCCEEDED"` causes `readCurrentModelInventorySnapshot()` to return live inventory, **regardless of snapshot TTL age**.

2. **REJECTED terminal is permanent:** `terminalModelInventoryGeneration.state === "REJECTED"` returns `inventoryState: "REJECTED"` with `rejected: true`; no fallback to stale snapshot.

3. **Stale without terminal is usable:** When snapshot is `cached-stale` and no terminal or active generation exists, inventory is returned (not marked unavailable), enabling routing callers to decide.

4. **Refresh does not block on stale + successful terminal:** `refreshModelInventorySnapshot()` with successful terminal and stale snapshot returns terminal result without forcing a new generation (unless `force: true` or `explicitRefresh: true`).

5. **Ranking semantics unchanged:** Candidate order, rank scores, and eligibility criteria remain stable; routing decisions are **not** affected by snapshot age.

6. **Routing decision observability:** Routing results include `inventoryAgeMs`, `inventoryAge: "stale"` flag, and reason text when stale inventory is used.

### Should Have

7. **Status bar reflects terminal state:** `updateModelInventoryStatusBar()` displays "Live" for successful terminal and "Unavailable" for REJECTED terminal, independent of snapshot age.

8. **Diagnostics include age and status:** Model policy UI diagnostics show age, freshness status, and terminal state together.

9. **User can retry REJECTED via UI:** `aro-mgmt.openModelSettings` with `refreshInventory: true` forces new generation, allowing explicit recovery from REJECTED.

### Must NOT Do

10. **Do not change candidate ranking:** This fix does **not** reorder or re-weight candidates based on inventory age or terminal state.

11. **Do not infer host inventory from dispatch result:** Routing decisions do not change based on dispatch outcome; terminal REJECTED does not auto-upgrade on success.

12. **Do not auto-migrate REJECTED:** Terminal REJECTED state does not expire and is not auto-cleared; only explicit retry or timeout in future versions may clear it.

---

## Risks and Mitigations

| Risk | Impact | Mitigation |
| --- | --- | --- |
| **Stale models become unavailable during deployment** | Dispatch selects outdated models after provider release | Stale inventory is marked clearly in diagnostics; routing caller can decide to block or use. User can force refresh via UI. |
| **REJECTED state blocks all routing indefinitely** | Extension becomes unusable until restart or explicit action | UI offers clear "Retry" button in Model Policy panel; user can manually trigger refresh. Consider timeout in future (e.g., 24-hour expiry). |
| **Snapshot writes fail silently, no terminal SUCCEEDED recorded** | Stale + no terminal → stale inventory used forever | Existing write-queue retry already handles transient failures. Monitor `model-inventorySnapshotWriteQueue` in diagnostics. |
| **Active refresh + stale + no terminal → routing chooses outdated model** | User experience: outdated ranking in rare window | Explicitly marked as stale in diagnostics; acceptable transient state during refresh. User can retry once refresh completes. |
| **Callers mishandle stale inventory without testing** | Integration bugs in dispatch/routing paths | All test cases must pass; code review focuses on stale handling paths. |

---

## Implementation Order

1. **Phase 1: Core state machine (src/extension.js)**
   - Modify `readCurrentModelInventorySnapshot()` to preserve successful terminal
   - Modify `refreshModelInventorySnapshot()` to not block on stale + successful terminal
   - Update `updateModelInventoryStatusBar()` to reflect terminal state

2. **Phase 2: Routing integration (src/extension.js, modelPolicyUiGetModelChargeDiagnostics)**
   - Handle `cached-stale` inventory as usable for routing (not unavailable)
   - Add `inventoryAge`, `inventoryAgeMs` to routing result
   - Block routing on REJECTED terminal; offer fallback

3. **Phase 3: Tests (test/model-routing.test.mjs)**
   - Add unit tests TC-1 through TC-8
   - Add integration tests IT-1, IT-2
   - Verify ranking order unchanged

4. **Phase 4: Status bar and diagnostics (src/extension.js)**
   - Enhance status bar tooltip to include age
   - Add stale + terminal state to diagnostics output
   - Verify UX clarity

---

## Related Documentation

- [Runtime contracts and state](../architecture/runtime-contracts-and-state.md) — Model inventory snapshot schema and TTL
- [Model routing](../models/model-routing.md) — Candidate ranking, decision table, exclusions
- [Approved execution flow](../approved-execution-flow.md#4-model-and-worker-routing) — Dispatch lifecycle and fallback logic
- [Routing observability and feedback](../operations/routing-observability-and-feedback.md) — Telemetry and diagnostics

---

## Notes for Reviewers

1. This plan preserves the existing ranking semantics and does not change how candidates are scored or ordered.

2. The 60-second TTL is not modified; only the interpretation of stale inventory during active refresh or successful terminal is clarified.

3. REJECTED state is intentionally persistent to avoid silent retry loops; user action via UI is required.

4. All changes are backward-compatible; existing dispatch paths continue to work. The fix only improves availability and clarity during transient refresh states.

5. This plan is **read-only specification**; no implementation changes are included in this document.
