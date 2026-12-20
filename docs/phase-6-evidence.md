# Phase 6 Candidate-Only Evidence

**Repository:** `aro-mgmt-for-copilot`  
**Branch:** `feature/phase-1-authority-contracts`  
**Head before validation:** `b68478a827d2ced640cf32800c6daee6d205d185`  
**Scope:** Management-owned activation and rollback authority, strict release
validation, trust registry, human approval, replay/idempotency, kill-switch
binding, and candidate-only decision state.

## Boundaries

- Verification is synchronous and uses an injected verifier plus an explicit
  trust registry. It performs no key retrieval or network operation.
- Activation and rollback contracts remain `executionRequested: false` and
  `liveMutation: false`.
- The runtime exposes no `executed` or `rolled_back` state.
- No live wiring, activation, publication, deployment, rollback execution,
  commit, or push is included.

## Scoped implementation

- `src/evolutionReleaseContracts.js`
- `test/evolutionReleaseContracts.test.mjs`
- `docs/aro-evolution-release-contract.md`
- `docs/phase-6-evidence.md`
- `README.md`
- `.gitattributes`

## Targeted validation

```text
node --test test/evolutionReleaseContracts.test.mjs
npm run lint
```

Results:

- `node --test test/evolutionReleaseContracts.test.mjs`: PASS, 13/13 tests.
- `npm run lint`: PASS, validated 21 commands and management extension dependencies.
- `git diff --check`: PASS with default options.

## Phase 6 revision

`validateSnapshotLineage` now rejects ancestry entries that are empty, blank, or
non-string even when a recomputed lineage checksum is otherwise valid.
The focused Management contract test recomputes the checksum for `""`, `"   "`,
`42`, and `null` entries and verifies rejection.

Only the Phase 6 task-owned CRLF files receive exact `whitespace=cr-at-eol`
attributes in `.gitattributes`; no unrelated file or repository-wide line-ending
formatting is changed.

## P6 persistence, knowledge, and training validators

The Management release contracts now validate candidate-only P6 evidence for:

- disabled, non-real, non-durable memory adapters and exact content-free
  lifecycle tombstones;
- same-scope, in-process knowledge policy and withdrawal invalidation;
- fine-tuning governance, evaluation, artifact lineage, and disabled jobs; and
- a strict `validateP6Evidence` aggregate.

Unknown fields, raw secrets or content, URLs, transports, endpoints, callbacks,
and service providers fail closed. Omitted real/durable and capability flags do
not inherit permissive defaults. Every record remains
`executionRequested: false`, `liveMutation: false`, and `activation: false`.

This evidence layer is pure. It adds no Evolution import/call, package or
extension/runtime wiring, dependency, network, filesystem, database, storage,
upload, training, or promotion operation.
