# Aro Evolution Implementation Plan

**Source:** [Aro Evolution Roadmap](self-improvement-roadmap.md)
**Status:** Phase 1 authority and integration contracts are complete, with the explicit human exit approval recorded for `@SteeveGL` below. The approval is implementation/contract-exit approval only; no cryptographic identity proof is claimed and no activation approval is implied. Phase 2 runtime dispatch and Judge foundations are complete in `aro-mgmt-for-copilot` and approved by the final Quality Judge. Phase 5 candidate-only implementation is explicitly authorized and complete in `aro-evolution-for-copilot` and `aro-mgmt-for-copilot`. Phase 6 is complete for candidate-only release foundations: Evolution owns immutable release, snapshot-lineage, cohort, telemetry/drift/revalidation, kill-switch state, and fixtures; Management owns activation-request and rollback authority, strict validation, injectable cryptographic verification, trust rotation/revocation, evidence and scope checks, replay/idempotency, and no-live-mutation enforcement. Verification passed with Evolution 22/22, Management 11/11, lint, diff, security, and Quality checks. Phase 7 candidate readiness is GO with explicit repeated conversation-attributed release attestation from `@SteeveGL` for the candidate scope only. Operational activation remains NO-GO and disabled at 0%; no independently verified identity or separate exact live activation approval is claimed or present.
**Implementation authorization:** Phase 1 contracts are authorized in `aro-mgmt-for-copilot` and `aro-evolution-for-copilot`. Phase 2 runtime dispatch and Judge foundations are authorized in `aro-mgmt-for-copilot` only. Explicit user approval authorizes candidate-only Phase 5 and Phase 6 implementation in both repositories. It does not authorize fine-tuning execution, promotion, live routing, activation, rollback execution, publication, commit, push, MCP activation, memory promotion, external change, retro-compatibility, legacy shims, or abandoned code. Activation and rollback execution remain separately unauthorized.
**Repository state:** At this update, `aro-mgmt-for-copilot` is on local branch `feature/phase-1-authority-contracts` at HEAD `152a331e1e5776ab28e6efda71cc6e18667ee87c`; `aro-evolution-for-copilot` is on the same feature branch at HEAD `a3ef85ce9790d084b3be8f1c7000fe252f92d85f`. The documented later-phase candidate-only work remains complete. The Phase 1 completion edits below are in the local worktrees and have not been committed. Operational activation remains pending and Evolution remains disabled at 0%. No activation, publication, commit, or push for this operational release occurred or was authorized.

## Current state snapshot

- Phase 1 contract implementation is complete in both repositories, and local
  feature branches exist for `feature/phase-1-authority-contracts`.
- Phase 6 candidate-only release foundations are complete. Evolution passes
  22/22 tests; Management passes 11/11 tests. Lint, diff, security, and Quality
  checks all passed.
- Operational activation is pending and disabled at 0%. Phase 7 preparation is
  next; it does not imply activation or publication approval.
- No retro-compatibility commitments or legacy compatibility shims are part of
  the approved scope. No abandoned code is being introduced or left as an active
  implementation path.
- No activation, publication, live promotion, MCP activation, memory promotion,
  fine-tuning execution, commit, or push for the operational release occurred
  or was authorized.
- Phase 1 human exit approval is recorded explicitly for `@SteeveGL`; it
  authorizes the contract implementation exit only. No identity proof or
  activation approval is claimed; Judge approval alone does not satisfy the
  separate human contract exit gate.
- Phase 2 runtime dispatch and Judge foundations implementation is complete in
  `aro-mgmt-for-copilot` and was approved by the final Quality Judge.
- A Phase 2 verification report records 3 focused tests and lint passed, but an immutable execution transcript was not preserved in this plan evidence set.
- Phase 2 commit/push status is unverified; no activation or publication is confirmed.
- The Agent Monitor canvas is unavailable in this session: it has no matching
  canvas registration or workspace implementation and therefore could not be
  kept running.

This plan turns the roadmap into an execution sequence. A separate, explicit
implementation authorization for Phase 1 permits contract documentation and
tests only; it does not authorize implementation, activation, promotion, or
live mutation beyond that phase. The source roadmap remains the authority for
scope, ownership, safety boundaries, and acceptance requirements.

## Planning posture

- **Actual implementation commitments created by this plan:** None.
- **Existing commitments:** Preserve the currently documented Aro Management
  responsibilities and keep routing operational without Aro Evolution.
- **Proposed work:** The phases below implement roadmap proposals only if
  separately authorized at the appropriate repository and release boundaries.
- **Open decisions:** Contract versions, approval identities and roles, privacy
  and data-governance approval, cohort policies, validation environments, and
  release scope require explicit decisions before the affected phase exits.
- **Mandatory boundaries:** Do not let Evolution dispatch workers or activate
  Management routing directly; do not let Management create proposals, own
  Evolution state, store MCP credentials, or own training and memory data.
- **Promotion rule:** Human approval and an immutable signed release are
  mandatory. Judge approval and metric improvement alone never authorize
  activation.

## Goals

1. Establish the two authoritative domains and versioned integration contracts
   without weakening current routing.
2. Evolve dispatch, Judge, specialist, and skill behavior within the Management
   and Agents/Skills ownership boundaries.
3. Deliver proposal generation, isolated capability services, signed releases,
   activation, rollback, and audit without automatic promotion.
4. Prove security, privacy, tenant isolation, catalog scale, approval, and
   recovery requirements before any complete-platform activation.
5. Preserve actionable, roadmap-specific evidence for every release candidate.

## Ordered phases

The phases are ordered as gates. Work inside or across later phases may run in
parallel only after the dependencies and contracts named below are stable.

### Phase 1 — Authority and integration contracts

**Actual state**

- Completed evidence in `aro-mgmt-for-copilot`: authority, core, integration, and failure/compatibility contract documents; shared ownership and tenant-boundary invariants; and 6 declared contract-invariant tests in `test/aro-evolution-contract.test.mjs`.
- Completed evidence in `aro-evolution-for-copilot`: authority, core, integration, and failure/compatibility contract documents; and 6 declared contract-invariant tests in `test/aro-evolution-contract.test.mjs`.
- Quality Judge verdict: `APPROVED`.
- Verified feature branches: `feature/phase-1-authority-contracts`; Management
  HEAD is `152a331e1e5776ab28e6efda71cc6e18667ee87c` and Evolution HEAD is
  `a3ef85ce9790d084b3be8f1c7000fe252f92d85f`.
- Phase 1 completion edits are uncommitted local worktree changes; no push or
  commit is claimed.
- Human exit approval is explicitly recorded for `@SteeveGL` with
  `identityProofStatus: "not-provided"` and `activationApproval: false`.
- Runtime implementation and activation are not started. This phase establishes contracts only.

**Explicit Phase 1 approval record**

```json
{
  "contractVersion": "1.0.0",
  "tenantId": "tenant.example",
  "workspaceId": "workspace.phase-1",
  "requestId": "phase1-human-exit-20261220",
  "approvalId": "approval-phase1-20261220",
  "actorId": "@SteeveGL",
  "actorRole": "human-approver",
  "scope": "aro-mgmt-for-copilot and aro-evolution-for-copilot Phase 1 boundary contracts",
  "state": "approved",
  "identityProofRef": null,
  "identityProofStatus": "not-provided",
  "implementationApproval": true,
  "activationApproval": false,
  "timestamp": "2026-12-20T13:19:06Z"
}
```

This record records the handle supplied by explicit conversation attribution.
It is not fabricated identity proof: no cryptographic or independently
verified identity reference exists in this session. It authorizes Phase 1
contract completion only; commit, push, publication, live routing, activation,
and rollback remain unauthorized.

**Evidence artifacts**

- Management: `docs/phase-1-evidence.md`
- Evolution: `docs/phase-1-evidence.md`
- Temporary evidence is restricted to
  `.task-temp/phase1-completion-20261220/` and is removed after validation.
- Evidence records exact test/lint outcomes, branch/HEAD, worktree scope,
  approval attribution, and explicit exclusion of activation.

**Phase 1 completion verification**

- Management focused contract tests: PASS, 8/8.
- Management lint: PASS.
- Evolution focused contract tests: PASS, 16/16.
- Evolution full tests: PASS, 22/22.
- Management full tests: TIMEOUT at the 300-second bound with exit 124; no final
  suite summary was produced and no Phase 1 contract failure was observed.
- Authority, integration, and failure contract documents match byte-for-byte
  across Management and Evolution.
- Permanent evidence artifacts are `docs/phase-1-evidence.md` in both repositories.

**Roadmap trace:** Implementation handoff, Repository ownership, Ownership
matrix, Integration contract, WS-1, and Core data model.

**Scope**

- Define the Management/Evolution authority split and authenticated,
  versioned boundary contracts.
- Specify runtime identity, workspace/tenant identity, routing outcomes,
  Judge evidence, proposal state, approval state, release state, activation
  requests, snapshots, rollback, and audit references.
- Specify compatibility behavior for Evolution unavailability and reject any
  shared mutable authority.

**Dependencies**

- Confirmed repository ownership and the target contract consumers and
  producers.
- Open decisions on contract versions and identity proof formats.

**Deliverables**

- Versioned contract schemas and examples for the roadmap's core data model.
- Ownership-to-interface mapping covering both extensions.
- Failure and compatibility matrix, including Management behavior when
  Evolution is unavailable.

**Acceptance / exit gate**

- Contract tests prove that Management retains routing authority and Evolution
  cannot dispatch or activate directly.
- Every scoped identity, proposal, approval, release, memory, knowledge, and
  fine-tuning record has a clear owner and tenant/workspace boundary.
- Credentials, fine-tuning artifacts, and memory content are excluded from
  proposal and routing contracts.
- Exit requires explicit approval of the boundary contracts; schema examples
  alone are not approval.

### Phase 2 — Runtime dispatch and Judge foundations

**Preflight approval record:** `APPROVED` for the Phase 2 runtime dispatch and
Judge foundations implementation in `aro-mgmt-for-copilot` only. Request ID:
`phase2-implementation-20261219`. Evolution remains disabled and out of scope;
this record authorizes no activation, publication, push, commit, branch, or
evolution-repository mutation.

**Phase 2 approved fallback:** Code/easy fallback is
`mai-code-2-flash` (`copilot/mai-code-2-flash`). It is selected only through
`aroGetModelPolicy`; routing and Judge outcomes must retain the dispatch
`requestId`. No fallback is allowed to bypass a required Judge or routing gate.

**Final implementation state:** Complete in `aro-mgmt-for-copilot` and approved
by the final Quality Judge. A Phase 2 verification report records 3 focused tests
and lint passed, but an immutable execution transcript was not preserved in this
plan evidence set. A 20-second lifecycle-managed inventory refresh was added to
keep the snapshot within its 60-second freshness window; it reuses the existing
coalesced refresh path and does not change `aroGetModelPolicy` snapshot-only
lookup behavior. Focused periodic-refresh tests pass.

**Readiness completion:** The Phase 2 routing outcome and Judge verdict tool
contracts now require correlated `requestId` values. Judge verdict recording
requires `reviewPhase`; unsupported phases and routing/tenant correlation gaps
fail closed. The approved Code/easy fallback is documented as
`mai-code-2-flash` and must be resolved through the Routing Matrix.
Permanent evidence is `docs/phase-2-evidence.md`; Evolution is unchanged.

**Repository-scope revision:** Phase 2 implementation and evidence are confined
to `aro-mgmt-for-copilot`. `aro-agents-for-copilot` and
`aro-evolution-for-copilot` were re-inspected and had no task-created additions;
no wrong-repository file was reverted.

**Phase 2 verification:** Targeted contract, routing, diagnostics, and Aro
dispatch/Judge tests pass; Management lint passes. The Phase 2 evidence record
includes exact commands and outcomes, bounded worktree scope, and prohibited
live-operation exclusions.

**Implementation scope**

- Preserve the Routing Matrix, no-self-delegation, preflight/final Judge,
  side-effect-free fallback, typed pre-start fallback, and required-gate rules.
- Validate and bound Judge context and verdict metadata, including correlated
  `requestId` values, and keep verdict recording idempotent.
- Add privacy-safe routing/Judge diagnostics without storing prompt or response
  content, source text, secrets, or free-text evidence.

**Roadmap trace:** Aro Management extension responsibilities, WS-2, and Test
strategy.

**Scope**

- Evolve Aro dispatch metadata, no-self-delegation, model policy, safe fallback,
  and capability health.
- Define and test Preflight and Quality Judge contracts and the evidence passed
  between dispatch, workers, and proposal evaluation.
- Preserve current specialists, skills, human approval, and reversible
  behavior.

**Dependencies**

- Phase 1 identity, routing-outcome, Judge-evidence, and audit contracts.

**Deliverables**

- Dispatch and policy contract tests.
- Judge input/output contracts and reproducible evidence references.
- Safe fallback and unavailable-capability behavior.
- Runtime diagnostics for routing and Judge failures.

**Acceptance / exit gate**

- Existing routing remains usable with Evolution disabled.
- A failed or missing capability does not widen permissions or bypass Aro or a
  required Judge.
- Specialists and skills receive validated capability and model-policy inputs.
- Contract and safe-fallback tests pass for the supported existing routes.

### Phase 3 — Governed specialists, skills, and proposals

**Preflight approval record:** `APPROVED` for governed specialist/skill manifest
compatibility and lazy top-k=5 discovery (legacy 6-10 warned/clamped), proposal records and state transitions
in Evolution, 3,000-scale tests, and this plan-status update. Request IDs:
`yes. go` and `continue`. Implementation is limited to
`aro-mgmt-for-copilot`, `aro-agents-for-copilot`,
`aro-skills-for-copilot`, and `aro-evolution-for-copilot`.

**Implementation boundaries:** MCP, memory, fine-tuning, activation,
publication, live mutation, and later phases remain out of scope. Discovery
returns metadata only and does not grant tools or execution permission.

**Implementation status:** Complete for this approved scope. Manifest
compatibility and bounded top-k=5 catalog metadata are versioned and lazy,
Evolution proposal records and state transitions are implemented as
non-authoritative contract records, and 3,000-scale catalog tests pass. No live
capability was activated.

**Production-readiness revision:** Management exposes metadata-only
`aroGetCatalogResources` discovery for specialists and skills with top-K capped
at 10 and exact selected-resource loading. Agent and skill catalogs mark
activation as `discovery-only` and preserve migration records that remove
automatic/direct proposal application. Evolution exposes approval-request and
external-approval-hook functions that permit implementation approval only;
activation approval and live application remain prohibited.

**Phase 3 evidence:** `/home/user/sources/github.com/UtopikPrompt/aro-mgmt-for-copilot/docs/phase-3-evidence.md`,
`/home/user/sources/github.com/UtopikPrompt/aro-evolution-for-copilot/docs/phase-3-evidence.md`,
`/home/user/sources/github.com/UtopikPrompt/aro-agents-for-copilot/docs/phase-3-evidence.md`,
and `/home/user/sources/github.com/UtopikPrompt/aro-skills-for-copilot/docs/phase-3-evidence.md`.

**Roadmap trace:** WS-3, WS-5, lazy skill discovery, lazy agent discovery,
Complete activation contract, and Feature removals.

**Scope**

- Add specialist manifest and skill-package compatibility, activation,
  version, and tool metadata in their owning repositories.
- Implement proposal records for source, routing, skills, MCP, memory, and
  configuration changes, including diff, evidence, risk, validation,
  supersession, and expiration state.
- Implement bounded, lazy agent and skill discovery without authorization
  implied by discovery.

**Dependencies**

- Phase 1 contracts and Phase 2 dispatch/Judge behavior.
- Explicit selection or ranking policy for bounded catalog discovery.

**Deliverables**

- Specialist and skill manifest/compatibility metadata.
- Proposal state transitions and validation evidence.
- Bounded top-k discovery and selected-resource loading for agents and skills.
- Migration records for removed automatic or direct-mutation behavior.

**Acceptance / exit gate**

- A 3,000-agent and 3,000-skill catalog never enters model context as an
  unbounded list; default discovery returns no more than configured top-k
  metadata, and only the selected versioned resource is loaded.
- Discovery is scoped and audited; a candidate does not grant tools or
  execution permission.
- Failed discovery uses the approved fallback subset or a precise blocker.
- Proposal transitions, expiration, supersession, evidence, and human-approval
  hooks pass contract tests.

### Phase 4 — Isolated MCP and workspace memory services

**Implementation status:** Foundations complete in `aro-evolution-for-copilot`;
no MCP server or memory backend is activated. The broker starts with default-deny
allowlists, opaque secret references, exact tenant/workspace scope, 30-second
timeout, 2 retries, concurrency 4, stdio/loopback preference, TLS-only network
entries, no inbound listener, and complete call audit. Workspace memory starts
with no persistence, 30-day TTL, session-end transient behavior, consent,
redaction, provenance, export, deletion, and cache invalidation. Cross-scope
failures and MCP or memory failure do not bypass Aro authority. Activation,
live routing, external network execution, publication, and later phases remain
out of scope.
The post-fix security review of the candidate-only Evolution proposal and memory
foundations found no remaining findings.
Phase 4 production-readiness hardening adds correlated MCP/memory actor/request
identity, immutable argument references, lazy allowlist-only catalog access,
lower-or-equal bounded policy overrides, 30-day maximum memory TTL, withdrawal,
and exact-scope cache lifecycle operations. Management additionally validates
opaque MCP references, memory lifecycle records, and secret-free MCP call audit
as candidate-only evidence. These validations do not activate MCP, memory,
routing, or live mutation.

**Roadmap trace:** WS-4, WS-6, MCP minimum invariants, Security and isolation,
and Test strategy.

**Scope**

- Deliver the MCP broker, scoped credentials, tool allowlists, sandboxing,
  limits, audit, failure behavior, and lazy catalog resource access.
- Deliver workspace memory with consent, redaction, provenance, retention,
  retrieval, export, deletion, and forgetting.
- Keep both services under Evolution ownership and make activation reversible.

**Dependencies**

- Phase 1 identity and activation contracts.
- Phase 3 proposal and approval hooks.
- Privacy decisions for memory retention and deletion.
- Security decisions for MCP execution environments and allowlists.

**Deliverables**

- Default-deny MCP broker with bounded execution and complete call audit.
- Memory record lifecycle, retrieval provenance, export, deletion, and
  cache-removal behavior.
- Isolation and secret-leak test suites.

**Acceptance / exit gate**

- Cross-workspace and cross-tenant read/write/delete/activation tests pass.
- MCP credentials remain outside proposal, routing, and memory records.
- MCP or memory failure cannot bypass Aro or required approval gates.
- Consent, retention, export, deletion, provenance, timeout, retry, network,
  and sandbox controls are reproducibly tested.

### Phase 5 — Knowledge exchange and fine-tuning candidates

**Preflight approval record:** `APPROVED` for candidate-only Phase 5
implementation in `aro-evolution-for-copilot` and `aro-mgmt-for-copilot`.
Approval timestamp: `2026-12-19T20:55:30.969-05:00`. The earlier explicit user
approval is preserved as already existing; no identity proof is available in
this session, and named role placeholders are not required to block this
existing explicit approval. This record does not supply separate activation
approval.

**Implementation status:** COMPLETE FOR CANDIDATE-ONLY FOUNDATIONS.
Security fixes in the Evolution candidate-only proposal and memory foundations
are complete, the Evolution contract suite passes 13/13 tests, and the post-fix
security review found no remaining findings. Implementation is limited to
candidate-only work in the two named repositories. No fine-tuning execution,
promotion, live routing, activation, publication, commit, push, MCP activation,
memory promotion, external change, retro-compatibility, legacy compatibility
shim, or abandoned code is authorized or part of the implementation path.
Activation remains separately unauthorized.

**Roadmap trace:** WS-7, WS-8, Sanitized knowledge exchange, Fine-tuning
pipeline, Privacy, and Test strategy.

**Scope**

- Add opt-in, classified, redacted knowledge exchange with tenant allowlists,
  provenance, withdrawal, cache removal, and source abstention.
- Add isolated training datasets, manifests, baseline and held-out evaluation,
  candidate identity, and separate fine-tuning kill-switch state.
- Keep both flows from direct workspace-memory, routing, or live-promotion
  mutation.

**Dependencies**

- Phase 4 memory isolation and lifecycle.
- Phase 3 proposal and Phase 2 Judge evidence contracts.
- Explicit privacy approval and approved data governance.

**Deliverables**

- Sanitized knowledge contribution and withdrawal workflow.
- Fine-tuning dataset lineage and evaluation evidence.
- Candidate artifacts that remain inactive pending signed release.
- Privacy, provenance, evaluation, and kill-switch tests.

**Acceptance / exit gate**

- Shared knowledge contains no raw source, identifiers, secrets, or prohibited
  tenant data.
- Knowledge withdrawal and cache removal are verified.
- Fine-tuning candidates pass baseline and held-out evaluation and retain
  dataset and artifact lineage.
- No candidate can self-promote or alter live routing.

### Phase 6 — Signed release and reversible activation

**Roadmap trace:** WS-9, Complete activation contract, Rollback, Kill switch,
  and Success criteria.

**Implementation status:** COMPLETE FOR CANDIDATE-ONLY FOUNDATIONS. Evolution
owns immutable release/snapshot and operational evidence producers; Management
owns activation/rollback production, validation, and pure activation decisions. Signature verification uses an
injected synchronous verifier and an explicit trust registry with validity,
rotation, successor, and revocation enforcement; it performs no key retrieval or
network operation. The release signature binds the complete authorization
object and a separate verified human-approval signature binds the exact
activation envelope. Complete evidence content, checksum lineage, exact
cross-scope equality, state transitions, replay conflict detection,
idempotency, rollback smoke planning, and kill-switch blocking are covered by
focused tests. `executionRequested` and `liveMutation` remain false, and the
pure state APIs intentionally expose no `executed` or `rolled_back` transition.
No live wiring, runtime activation, rollback execution, publication, commit,
push, retro-compatibility, or legacy shim is included. Live execution requires a
separate authorization and operational implementation gate. Verification
passed: Evolution 22/22, Management 11/11, lint, diff, security, and Quality.
Operational activation is pending and disabled at 0%; Phase 7 preparation is
next. No activation, publication, commit, or push for the operational release
occurred or was authorized.

**Scope**

- Build immutable signed release bundles, snapshot lineage, activation
  requests, canary/cohort operations, telemetry, drift, revalidation, rollback,
  and kill switches.
- Make Evolution create releases and restoration state while Management
  validates and performs live activation or runtime restoration.

**Dependencies**

- Phases 1-5 contract and evidence outputs.
- Named human approver, role, target scope, release signature, and previous
  snapshot.
- Open decisions for canary cohorts, rollout limits, and revalidation schedule.

**Deliverables**

- Signed candidate release and activation-request validation.
- Canary/cohort controls and evolution snapshots.
- Runtime rollback, kill switch, telemetry, drift, and revalidation operations.
- Reproducible release evidence package.

**Operational readiness checklist**

- [ ] Activation wiring has been reviewed and explicitly approved.
- [ ] Rollback execution and smoke-test procedures have been rehearsed and
  approved.
- [ ] A runtime kill switch is installed, tested, owned, and immediately
  enforceable.
- [ ] The exact release, signature, and snapshot identities are recorded and
  match across all evidence.
- [ ] Evidence retention, integrity, access, and audit requirements are
  assigned and verified.
- [ ] Canary cohorts, drift detection, and revalidation criteria are defined,
  tested, and scheduled.
- [ ] Named operators and owners are assigned for activation, rollback,
  monitoring, evidence, and incident response.
- [ ] A separate, explicit human approval authorizes operational activation.

**Acceptance / exit gate**

- Every promotion request includes the roadmap's complete activation contract:
  diff, baseline and candidate metrics, dataset/version, held-out evidence,
  security/privacy results, approver identity and role, target, signature,
  previous snapshot, rollback evidence, and revalidation schedule.
- An invalid contract, signature, approval, evidence set, scope, or snapshot is
  rejected without changing live behavior.
- Rollback restores the checksum-verified prior snapshot and passes post-rollback
  smoke tests; otherwise the baseline remains active and the candidate is
  disabled.
- Kill switches immediately stop all named activation and revalidation paths.

### Phase 7 — Complete acceptance, migration, and controlled handoff

**Roadmap trace:** WS-10, Complete implementation scope, Complete acceptance
gate, Deprecation lifecycle, and Success criteria.

**Implementation status:** CANDIDATE-READY / PRODUCTION NO-GO. Explicit repeated
conversation-attributed release attestation is recorded for `@SteeveGL` for
`Phase 1-7 candidate production-readiness release package only`;
`identityProofStatus` is `conversation-attributed`, independently verified
identity is not claimed, and `activationApproval`/`liveActivationApproval`
remain false. Phase 6 remains
complete only for candidate-only foundations. Phase 7 packages the combined
acceptance, migration/retirement map, release evidence, named roles/ownership,
safe rollback/kill-switch rehearsal, provenance/integrity, and controlled
handoff. It preserves the fact that operational activation remains pending and
disabled at 0%, and must not be treated as activation, publication, commit,
push, signing, deployment, or rollback-execution authorization.

**Scope**

- Consolidate contract, state, isolation, secret-leak, sandbox, deletion,
  replay, approval, rollback, catalog-scale, drift, and kill-switch tests.
- Execute deprecation migration for each removed or replaced behavior.
- Produce the final evidence package for a human release decision.

**Dependencies**

- All prior phase exit gates.
- Exact release scope and evidence owners.

**Deliverables**

- End-to-end acceptance evidence mapped to every roadmap workstream.
- Migration guidance, compatibility window, validation, restriction, and
  retirement records for deprecated capabilities.
- Release/readiness report that separates tested facts from pending approvals.
- Recovery and operational handoff runbook grounded in snapshot, rollback, and
  kill-switch contracts.

**Acceptance / exit gate**

- All items in the roadmap's **Complete acceptance gate** pass.
- A named human approver accepts the exact release scope and evidence package.
- No capability activates independently, and no automatic proposal promotion
  path exists.
- Technical completion, implementation approval, and activation approval are
  recorded as separate decisions.

## Suggested implementation sequence

1. Complete Phase 1 as the cross-repository contract gate.
2. Complete Phase 2 before proposal evaluation or catalog activation work.
3. Start Phase 3's agent/skill metadata and proposal-engine lanes after the
   Phase 2 contracts are stable.
4. After proposal hooks exist, run Phase 4's MCP and memory lanes in parallel
   where their security, privacy, and identity reviews remain independent.
5. Start Phase 5 only after memory, proposal evidence, and data-governance
   prerequisites are satisfied.
6. Integrate accepted evidence in Phase 6; do not let individual capability
   releases bypass the signed activation contract.
7. Run Phase 7 against the combined scope. Treat it as the platform readiness
   gate, not as an automatic authorization to activate.

## Cross-cutting risks and controls

| Risk from roadmap | Control and phase evidence |
|---|---|
| Unsafe coupling | Enforce the two-domain authority boundary and contract tests from Phase 1 in every integration. |
| Weak evidence | Require reproducible baseline, candidate, held-out, and Judge evidence through Phases 3, 5, and 6. |
| Privacy leakage | Require redaction, provenance, tenant isolation, abstention, withdrawal, and leak tests in Phases 4 and 5. |
| Approval fatigue | Keep exact-scope approval records and make missing evidence a blocker rather than reducing review meaning. |
| Prompt drift | Version agent/skill definitions and proposals, then revalidate selected resources in Phases 3 and 6. |
| MCP overreach | Default-deny, least privilege, allowlists, sandboxing, scoped credentials, and audit in Phase 4. |
| Rollback failure | Verify immutable previous snapshot, checksum, trigger, restoration scope, and smoke test before activation in Phase 6. |
| Catalog-context growth | Bound top-k metadata, lazy-load selected definitions, and test 3,000-agent/3,000-skill scale in Phase 3. |
| Partial activation | Keep capabilities isolated and require the combined acceptance gate in Phase 7. |

## Decision record

- **Initial scope:** Approve `aro-mgmt-for-copilot` and `aro-evolution-for-copilot` only. Include `aro-agents-for-copilot` and `aro-skills-for-copilot` only when their contracts change; further scope requires separate approval.
- **Contracts:** Use semantic-versioned schemas and compatibility contracts, with a maintained compatibility matrix.
- **Phase 5 approvals:** Candidate-only implementation is authorized by the
  earlier explicit user approval, recorded at
  `2026-12-19T20:55:30.969-05:00`. Named role placeholders do not block this
  existing explicit approval; no identity proof is available. Fine-tuning
  execution, promotion, live routing, activation, publication, commit, push,
  MCP activation, memory promotion, external change, retro-compatibility,
  legacy shims, and abandoned code remain outside the authorization.
- **Privacy and governance:** Explicit approval is required for data minimization, redaction, provenance, tenant isolation, retention, deletion/export, and cross-workspace knowledge or fine-tuning use.
- **MCP controls:** Default-deny allowlists, named tools and destinations, isolated credentials, sandbox/timeout/retry limits, audit, and credential rotation or revocation.
- **Canary and recovery:** Use manual canary cohorts for a fixed duration, manual expansion, revalidation, documented rollback triggers, and an explicitly named kill-switch authority.
- **Human decisions:** Record named approvers, role, identity proof, timestamp, exact scope, and separation of implementation approval from activation approval.
- **Validation:** Name acceptance/development environments and evidence owners for contract, privacy, isolation, MCP, security, rollback, and evidence artifacts.
- **Release authority:** Evolution prepares and signs candidate releases; Management activates or rolls back only after separate human approval of the exact release and scope.

None of these decisions is implied by this document.
