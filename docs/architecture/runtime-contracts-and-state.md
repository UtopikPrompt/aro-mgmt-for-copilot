# Runtime contracts and state

- **Audience:** Maintainers, tool callers, and reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current contracts; one documented routing gap remains.
- **Source of truth:** `src/agentManager.js`, `src/modelInventorySnapshot.js`, `src/capabilityTransfer.js`, and `package.json` tool descriptions.
- **Related links:** [Technical overview](../technical-overview.md), [Model routing](../models/model-routing.md), [Missing-agent requests](../requests/missing-agent-requests.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Identity and lifecycle contracts

**Contract:** model identity is the exact `{vendor, id}` pair. Agent lookup is
exact by disk/file ID or exact frontmatter display name; duplicate names are
ambiguous. Tool declarations distinguish `[]` (tool-free), `null` (unknown),
exact tools, valid `family/*`, and `*`.

**Contract:** `aroPrepareDispatch` creates a stable request ID from normalized
input. Exact repeats return the saved result; a reused dispatch key with
different input conflicts. A `ready` result contains exactly one exact
`modelArgument` or `modelOmissionReason`.

**Contract:** `status: ready` is a hard transition. The immediate next action is
the exact prepared invocation. `aroCompleteDispatch` is valid only after that
worker or Judge actually returns. See the
[approved flow](../approved-execution-flow.md#5-ready-transition-and-exact-invocation).

## Current state stores

| State family | Scope | Current contract |
| --- | --- | --- |
| Agent catalog/classification | Workspace/global Memento depending on the setting | Versioned domain classification with status, method, provenance, confidence, evidence, and fingerprints |
| Disabled agents/groups | Global | Visibility and enablement preferences; hiding Aro never disables it |
| Model policy/preferences | Workspace/global configuration and Memento | Canonical domain+difficulty pools, explicit replacement/inheritance, exact ordered identities |
| Model capabilities/rankings | Global/workspace state as implemented by settings flow | Exact model/domain/difficulty declarations plus comparable benchmark rankings |
| Model inventory snapshot | Workspace state, key `aro-mgmt.modelInventorySnapshot.v1` | Schema 1, ISO `checkedAt`, identity-only models, 60-second freshness |
| Dispatch coordinator | Workspace state, key `aro-mgmt.dispatchCoordinator.v1` | Stable prepared records and completion deduplication |
| Routing/Judge/feedback | Workspace/global Memento | Separate histories; attribution is not runtime verification |
| Availability quarantine | Workspace state | Typed closed observations; three failures in 24 hours creates a one-hour quarantine |
| Missing-agent requests | Workspace state | Schema 2 envelope `{schemaVersion:2, records:[], quarantine?}`; unknown or future forms are read-only |

## Snapshot contract

**Current:** a valid snapshot has exactly `schema`, `checkedAt`, and `models`;
each model has exactly `id` and `vendor`. Duplicate identities and malformed,
future-dated, or stale values are not treated as fresh. Refresh may become
pending after 10 seconds, while late success remains generation-guarded.

## Configuration precedence

**Current:** Routing Matrix scope is Workspace override, then Global. A
Workspace candidate list replaces rather than merges Global. Explicit `[]`
contributes no candidate. If a cell is truly absent, capability-derived
candidates may be considered.

## Safety on unknown state

**Contract:** malformed or unsupported state is not silently migrated or
overwritten. Missing-agent state exposes explicit repair; future schemas remain
read-only. Policy validation failure blocks dispatch, while inventory
degradation can use precisely labeled configured/capability fallbacks.

## Implementation gap

**Implementation gap:** ranking currently permits non-capability inputs in
some paths, contrary to the
[approved model-ranking contract](../approved-execution-flow.md#4-model-and-worker-routing).

