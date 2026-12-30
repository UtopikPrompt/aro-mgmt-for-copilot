# Runtime contracts and state

- **Audience:** Maintainers, tool callers, and reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current contracts; one documented routing gap remains.
- **Source of truth:** `src/agent-manager.js`, `src/phase-2-cleanup.js`, `src/model-inventorySnapshot.js`, `src/capability-transfer.js`, and `package.json` tool descriptions.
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
| Agent catalog/classification | Global Memento | Persisted normal Agent domain settings: frontmatter wins and remains read-only; Aro-inferred and user-selected domains are the only setting setters |
| Model policy | Workspace/global configuration and Memento | Routing Matrix enablement and model enable/disable policy; Aro resolves candidates dynamically |
| Model capabilities | Global/workspace state as implemented by settings flow | Exact model/domain declarations |
| Domain quality evaluations | Global state, key `aro-mgmt.modelDomainScores.v1` | Schema 1 supplied records per model/domain/suite version; unknown schemas are not overwritten |
| Domain benchmark suitability | Global state, key `aro-mgmt.modelDomainSuitability.v1` | Schema 1 attested external evidence, reference only, never a routing input; unknown schemas are not overwritten. See [Model capabilities and domain evidence](../models/model-capability-research.md#domain-benchmark-suitability) |
| Model inventory snapshot | Workspace state, key `aro-mgmt.model-inventorySnapshot.v1` | Schema 1, ISO `checkedAt`, identity-only models, 60-second freshness |
| Dispatch coordinator | Workspace state, key `aro-mgmt.dispatchCoordinator.v1` | Stable prepared records and completion deduplication |
| Routing/Judge/feedback | Workspace/global Memento | Separate histories; attribution is not runtime verification |
| Missing-agent requests | Workspace state | Schema 2 envelope `{schemaVersion:2, records:[], quarantine?}`; unknown or future forms are read-only |

## Phase 2 Stage 3 cleanup

On upgrade, activation runs the exact, one-time
`aro-phase2-stage3-read-only-purge` protocol before runtime state is consumed.
Its marker advances only through `pending`, `backed-up`, and `completed`.
Every mutated value is copied to the versioned quarantine store with canonical
SHA-256 before/after hashes and is read back before deletion. Backups remain for
90 days. Any malformed marker, quarantine, hash mismatch, external state change,
or malformed/unknown marketplace configuration fails closed and blocks
activation.

The Memento allowlist deletes only:

- Global: `aro-mgmt.modelPreferences.v1`,
  `aro-mgmt.marketplaceRegistered`.
- Workspace: `aro-mgmt.modelPreferences.v1`,
  `aro-mgmt.modelAvailability.v1`.

Global, Workspace, and Workspace Folder
`chat.plugins.marketplaces` values have only exact canonical Aro marketplace
entries removed; unrelated entries are preserved. The dispatch coordinator,
missing-agent request state, current model policy/capability stores, agent
catalog/classification, and all other keys are outside the matrix.

Cleanup is resumable at the persisted lifecycle boundary. It is not a recurring
compatibility reader: incompatible cleanup metadata blocks rather than being
reinterpreted.

## Snapshot contract

**Current:** a valid snapshot has exactly `schema`, `checkedAt`, and `models`;
each model has exactly `id` and `vendor`. Duplicate identities and malformed,
future-dated, or stale values are not treated as fresh. Refresh may become
pending after 10 seconds, while late success remains generation-guarded.

## Configuration precedence

**Current:** Routing Matrix scope is Workspace setting, then Global. Legacy
candidate lists and explicit candidate order are not policy inputs.

## Safety on unknown state

**Contract:** malformed or unsupported state is not silently migrated or
overwritten. Missing-agent state exposes explicit repair; future schemas remain
read-only. Legacy agent IDs, catalog records, classifications, and policy
domains are not migrated during startup. Policy validation failure blocks
dispatch, while inventory degradation can use precisely labeled
configured/capability fallbacks.

## Ranking contract

**Current:** Aro dynamically ranks candidates using domain plus task complexity:
models order by user-confirmed local quality, then comparable benchmark evidence
no older than 180 days, then credits.
Unevaluated scores are unavailable. Quality evidence is a separate bounded
`globalState` store (`aro-mgmt.quality-evidence.v1`). See
[Model routing](../models/model-routing.md#candidate-order).

