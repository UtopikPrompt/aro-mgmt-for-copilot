# Aro Evolution Implementation Plan

**Source:** [Aro Evolution Roadmap](self-improvement-roadmap.md)  
**Status:** Phase 1 contract implementation authorized  
**Implementation authorization:** Authorized for Phase 1 contracts only. This authorization permits documentation and contract-invariant tests in `aro-mgmt-for-copilot` and `aro-evolution-for-copilot`; it does not authorize implementation of later phases, activation, publication, MCP, memory, fine-tuning, proposal-engine execution, or live mutation.
**Repository state:** The `aro-evolution-for-copilot` repository shell exists. Phase 1 contract implementation is authorized, while implementation and activation of all later phases remain blocked.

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
- **Privacy and governance:** Explicit approval is required for data minimization, redaction, provenance, tenant isolation, retention, deletion/export, and cross-workspace knowledge or fine-tuning use.
- **MCP controls:** Default-deny allowlists, named tools and destinations, isolated credentials, sandbox/timeout/retry limits, audit, and credential rotation or revocation.
- **Canary and recovery:** Use manual canary cohorts for a fixed duration, manual expansion, revalidation, documented rollback triggers, and an explicitly named kill-switch authority.
- **Human decisions:** Record named approvers, role, identity proof, timestamp, exact scope, and separation of implementation approval from activation approval.
- **Validation:** Name acceptance/development environments and evidence owners for contract, privacy, isolation, MCP, security, rollback, and evidence artifacts.
- **Release authority:** Evolution prepares and signs candidate releases; Management activates or rolls back only after separate human approval of the exact release and scope.

None of these decisions is implied by this document.
