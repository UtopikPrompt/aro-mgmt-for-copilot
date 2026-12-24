# Regression runner

- **Audience:** Maintainers, release reviewers, and operators.
- **Status:** Production-safe status plus a development-only v3 batch orchestrator for real/no-mock regression handoffs.
- **Source catalog:** [Manual regression prompts](regression-prompts.md).

## Enablement

Regression contributions are absent from production `package.json`. Prepare the
disposable development overlay with `npm run dev:prepare`, then use F5. The
development manifest is held outside the production package and contribution
IDs are checked for duplicates. The overlay links to the live source tree, and
`npm run dev:clean` removes the disposable host.

Production contributes **Operations > Regression** and the static Regression status
command, `aro-mgmt.openRegressionStatus`. That view is non-executable. The full
runner is lazy-loaded only in development mode when the required command,
activation event, and completion tool are present in the loaded manifest.

## Catalog contract

The runner parses `regression-prompts.md` without editing it. The catalog is
executable only with exactly `RP-01` through `RP-20` in order, one prompt, and
these seven ordered expected fields:

`route`, `mode`, `review_status`, `execution_evidence`,
`completion_ordering`, `worktree_preservation`, and `model_verification`.

Malformed content is global `NOT_EXECUTABLE`; history is not overwritten.

## State, storage, and migration

Current state is written under `aro-mgmt.regressionRuns.v3`. A valid v2 store is
migrated only if v3 is absent, and the v2 value is retained. If v3 exists, v2 is
not inspected for migration. Malformed current state—or malformed legacy state
when no v3 exists—is preserved as raw read-only state; no reset, repair, or
discard is attempted.

Every accepted v3 write is followed by an exact readback. Each store and batch
persists the immutable plan metadata:

- plan: `regression-batch-orchestration-v3-preflight-1`
- owner: `GeneralCodingSpecialist`
- route: `Code/complex`
- fingerprint: `2171063da25065e894ede2667c8efe17e4971566deac1f86d659740f6ec02d62`

The state machine is:

`NOT_STARTED -> PREFLIGHT -> HANDOFF_ACCEPTED -> AWAITING_CALLBACK -> terminal`

Cancellation passes through `CANCELLING`. Terminal states are `PASS`, `FAIL`,
`UNKNOWN`, `BLOCKED`, `CANCELLED`, and `NOT_EXECUTABLE`. Exactly one correlation
may be active globally. Correlations are append-only and late callbacks after
any terminal state are rejected.

## Handoff and completion

Starting a scenario requires isolated-development and worktree attestations
plus an explicit modal confirmation. Every next scenario in a batch requires a
separate confirmation. Opening or reloading the extension only re-renders
persisted state: it never opens Chat and never resumes a handoff.

The prompt invokes one real Chat scenario without mocks. It includes only
non-secret linkage IDs and the plan/catalog fingerprints. After invocation
return, Chat may call
`UtopikPrompt.aro-mgmt-for-copilot/aroCompleteRegressionAttempt`. This is a
coordinator-attested callback, not host-observed proof or bearer
authentication.

The completion tool accepts one exact globally active run/correlation/request
tuple before its 30-minute expiry and compares the seven structured values with
the catalog. A callback records `PASS` or `FAIL`. Missing or expired callbacks
become `UNKNOWN`; an expired tuple is finalized when a late callback arrives.
The view also supports explicit `BLOCKED`, `CANCELLED`, and scenario-local
`NOT_EXECUTABLE` controls. Local cancellation cannot stop or observe Chat.

Continuation is allowed only after `PASS`, `FAIL`, or scenario-local
`NOT_EXECUTABLE`. `UNKNOWN`, `BLOCKED`, `CANCELLED`, and global
`NOT_EXECUTABLE` stop the batch.

## Evidence and UI

History stores handoff metadata, immutable attempt identity, terminal events,
the exact seven-field result, coordinator attestations, bounded check
outcomes, plan metadata, and catalog fingerprints. It does not store
credentials, raw transcripts, raw prompts, file contents, or user paths.

The executable view supports selected/all scenario batches, progress,
per-attempt state controls, reports, and a privacy-safe JSON export. It does
not automatically chain scenarios. Development-profile and worktree evidence
remain user/coordinator attested rather than host-observed.

## Security boundary

Language-model tool inputs are visible Chat context. The random-looking
workflow IDs are correlation data, not unguessable bearer capabilities.
Callers that obtain an exact tuple may attempt a callback; the runner enforces
global activity, exact linkage, catalog linkage, state, and TTL. A hidden
host callback or signed invocation channel would be required for caller
authentication.
