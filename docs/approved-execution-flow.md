# Aro Execution Flow

This document summarizes Aro's orchestration behavior for implementation,
diagnosis, review, architecture, infrastructure, documentation, Git, and research
requests. The operational source of truth is
[`agents/Aro.agent.md`](../agents/Aro.agent.md).
Detailed extension behavior and model-policy boundaries are documented in the
[technical overview](technical-overview.md).

## Flow

```mermaid
flowchart TD
    Request["Receive request"]
    Scope["Define scope and acceptance criteria"]
    Classify["Classify task type risk and difficulty"]
    Prepare["aroPrepareDispatch for selected exposed candidate"]
    Candidate{"Preparation ready?"}
    Assign["Pass exact model argument"]
    Selected["Omit model when omission reason is returned"]
    StopPolicy["Reroute or report blocked reason"]
    Worker["Choose exposed worker and tell user"]
    Type{"Request type?"}
    ProposalOnly["Produce proposal without execution"]
    Easy["Execute or inspect with one worker"]
    Standard["Dispatch suitable workers"]
    Proposal["Get specialist proposal"]
    Preflight["Aro · Preflight Judge"]
    PreflightOK{"Approved?"}
    Stop["Report verdict or blocker"]
    Authorization{"Execution authorized?"}
    Execute["Execute within authorized scope"]
    StopAuthorization["Stop or request missing authorization"]
    Result["Collect result and evidence"]
    Review{"Final Judge review required?"}
    FinalReview["Aro · Quality Judge"]
    FinalOK{"Approved?"}
    Report["Report result and remaining gaps"]
    Complete{"Result complete and verified?"}
    Partial["Try safe partial routes"]
    Request --> Scope
    Scope --> Classify
    Classify --> Worker
    Worker --> Prepare
    Prepare --> Candidate
    Candidate -->|Yes| Assign
    Candidate -->|Ready without model| Selected
    Candidate -->|Blocked| StopPolicy
    Assign --> Type
    Selected --> Type
    Type -->|Proposal only| ProposalOnly
    ProposalOnly --> Report
    Type -->|Easy read-only or authorized local| Easy
    Type -->|Standard| Standard
    Type -->|Complex or consequential| Proposal
    Proposal --> Preflight
    Preflight --> PreflightOK
    PreflightOK -->|No| Stop
    PreflightOK -->|Yes| Authorization
    Authorization -->|Yes| Execute
    Authorization -->|No| StopAuthorization
    Easy --> Result
    Standard --> Result
    Execute --> Result
    Result --> Review
    Review -->|Yes| FinalReview
    FinalReview --> FinalOK
    FinalOK -->|No| Stop
    FinalOK -->|Yes| Report
    Review -->|No| Complete
    Complete -->|Yes| Report
    Complete -->|No| Partial
    Partial --> Report
```

The diagram is a high-level view. Aro identifies bounded subtasks and their
dependencies, classifies each scoped task, and selects only from currently
exposed runtime agents. For every invocation, including Judge,
`aroPrepareDispatch` consumes the exact selected ID/name, canonical domain,
difficulty, required tools, and a unique dispatch key. It deterministically
reuses the same request ID for an exact normalized repeat and blocks a
dispatch-key conflict. It does not perform Aro's classification or selection
and never infers runtime exposure.

When the matrix is disabled, preparation is ready with a disabled policy and a
model omission reason. For enabled policy, the lookup consumes only a fresh
identity-only inventory snapshot populated asynchronously on activation and
Model Settings refresh. After the activation refresh wait, an enabled policy
lookup that finds missing, stale, malformed, or unavailable inventory performs
one forced inventory revalidation and re-reads the snapshot. The unscoped
`vscode.lm.selectChatModels()` host request covers all vendors. At 10 seconds it
becomes `PENDING_LATE_ALLOWED`, releases the current policy/UI waiters with a
pending result, and retains exactly one active host promise. Later refreshes join
that generation rather than starting another. A late success still normalizes
and writes the raw snapshot through current-generation guards before and after
the serialized write. Pending or active runtime policy never treats the prior
saved snapshot as fresh, although inventory-facing UI may show it separately as
the last saved inventory. Restarted readers validate the raw snapshot normally.
For migration only, legacy write envelopes are unwrapped only when the contained
snapshot passes the existing snapshot/freshness validator; no in-memory
generation state is required, and no envelope marker itself establishes
freshness or success. No
candidate selection is performed live at the policy boundary: a successful
revalidation can make the saved snapshot fresh and enable normal Routing Matrix
eligibility. Actual host rejection preserves the existing snapshot and is
terminal `REJECTED` / `inventoryStatus: unavailable`; only that rejection, not
the pending transition, is presented as an error. Disabled matrices do not
invoke host inventory refresh. A successful `aroGetModelPolicy` result with
`inventoryStatus: unavailable` is model inventory unavailability, not a
policy-tool read or validation failure. Aro still dispatches the selected
worker without a `model` parameter when the matrix is disabled. Policy read and validation failures block preparation.

Preparation is `ready` with either the exact `modelArgument` or a
`modelOmissionReason`; Aro must not invent either value. `status: ready` is a
hard transition: Aro's immediate next action is the exact selected worker or
Judge invocation with the prepared context. Before that invocation, Aro must
not emit `NO_RIGHT_FIT`, validate the mode, reinterpret catalog runtime
exposure, read package files, run shell commands, call another Judge, complete
the dispatch, or perform domain work. A preflight or final phase remains an
assigned route and never converts readiness into a stop. A ready preparation
containing `modelArgument` is dispatchable with that exact top-level model
argument regardless of whether the selection mode is `configured-matrix` or
`capability-matrix`; provenance and degraded labels are reporting-only after
dispatch, not authorization conditions. A fresh inventory first
selects an exact live matrix candidate. If inventory is pending or rejected,
enabled policy resolves each requested/lower difficulty's effective cell.
Workspace replaces Global for the same cell, an unset Workspace cell inherits
Global, and an explicit empty cell contributes zero candidates before fallback
continues. A nonempty explicit cell uses only its configured candidates. Only a
truly absent effective cell derives candidates from exact domain+difficulty
capability declarations. Candidates then receive the existing normalization,
enablement, quarantine, exclusion, and preference/ranking checks. Configured
fallback supplies the exact persisted `modelArgument`, `vendor`, and `modelId`;
it is labeled `configured-unverified` / `liveInventoryUnavailable`, uses
`selectionMatrixApplied: true` and `selectionMode: configured-matrix`.
Capability-derived fallback uses the exact canonical `modelArgument`, is labeled
`configured-unverified` / `liveInventoryUnavailable-exactCapability`, and uses
`selectionMatrixApplied: false` and `selectionMode: capability-matrix`.
Pending policy uses the corresponding `liveInventoryPending` and
`liveInventoryPending-exactCapability` reasons. These values remain degraded
and unverified; no configured identity is promoted to a live match before a
late or explicit refresh succeeds.
Capability-matrix transparently denotes capability-derived degraded routing and
is not a failure. Both keep requested and resolved verification false. The
Judge destination and `reviewPhase` are phase metadata only; they do not
invalidate a ready preparation or prevent the assigned preflight, final, or
ordinary dispatch. The
catalog's disk-derived `runtimeExposed: false` /
`runtimeExposureEvidence: null` values are informational only; Aro decides
runtime exposure and preparation does not require attestation from disk
discovery for the exact exposed runtime candidate. Completion persists that
requested identity without `requestedModelVerifiedId` or a resolved identity.

If no modeled candidate or `modelArgument` exists because no configured or
capability-derived candidate qualifies anywhere in the fallback order,
preparation retains
`modelOmissionReason: inventory-unavailable-selected-chat`; Aro dispatches
without `model` and the active Chat host selects its model. In SSH/remote
windows this remains host-local, with no local UI-host probe. If the agent tool
cannot accept a required `model`, stop rather than omit it. Only a typed host
pre-start/no-tools failure allows the next candidate through another prepare
with the exact prior vendor/id in `excludeModels`; ambiguity, tool action, or
untyped prose stops. Ordinary no-candidate results keep the existing selected
Chat omission. A fresh-inventory explicit unavailability remains terminal.

## Request classes and review gates

Preflight and final reviews use separate agents: `Aro · Preflight Judge` handles
ONLY PREFLIGHT plan review, while `Aro · Quality Judge` handles ONLY FINAL
completed-result review.

- **Easy:** an explicitly authorized, bounded, reversible, low-risk local task
  goes to one suitable worker for execution and validation, followed by Aro's
  check of the returned evidence against the criteria. No separate Judge is
  required unless a task-specific gate applies. Small local documentation or
  code changes may qualify when their effects are nonconsequential, do not change
  user-facing or operational behavior, and can be validated and reverted safely.
  Easy read-only work follows the same principle.
- **Standard:** route bounded work to suitable workers. Use Judge for final
  review for correctness-sensitive synthesis of independent sources, or changes
  to user-facing or operational behavior that do not meet the Complex criteria.
  Allow at most one bounded revision.
- **Complex or consequential mutation:** use Judge for plan preflight and
  final review. For non-mutating complex work only, a user may explicitly
  authorize bypassing a gate unless a task-specific gate is mandatory. A
  consequential mutation cannot bypass either gate. Allow at most two bounded
  revisions for complex work; materially different retries require authorization.

Classify task type, impact, reversibility, consequences, domain complexity, and
uncertainty; reassess when evidence changes. Multiple steps, files, repositories,
stages, or workers alone do not make a task complex. Mutation alone does not
make it either easy or complex. A small consequential code change still requires
the higher gates.

For example, creating and checking out a new branch at current HEAD in one or
more repositories can use the Easy flow if explicitly authorized and local:
the worker verifies existing edits are preserved and stops before overwrite or
other destructive effects. Reset requires explicit authorization for the
specific operation and target; push requires explicit authorization for the
external effect. Both use the consequential-mutation gates, and neither is a
routine part of branch creation.

For work requiring preflight, the specialist first proposes a plan. Judge
checks the proposal against the request, acceptance criteria, constraints,
repository conventions, safety, and required authorization. A preflight
approval permits proceeding to the next gate; it is not user authorization to
make changes. A direct instruction authorizes the requested scope and necessary
routine steps with reasonable defaults; do not ask again for already authorized
work. A proposal-only request does not authorize execution. Stop for material
ambiguity, missing authorization, out-of-scope actions, external effects not
explicitly authorized, or destructive effects not explicitly authorized for
the specific operation and target. Never discard existing edits without
authorization naming the affected files and proposed restoration. Honor
mandatory platform consent even when the user has authorized the task.

The final review compares the delivered result with both the original
acceptance criteria and the approved plan, using actual changes, side effects,
tests, and evidence—not the worker's description alone. A rejected result is
not retried automatically: Aro reports the Judge's specific defect and
supporting evidence to the user, then proposes one bounded remediation tied to
that evidence. The proposal does not authorize edits, retries, or escalation;
Aro obtains any authorization not already supplied before proceeding. Missing
information or authorization stops the flow until the specific gap is resolved.

## Project assessments

Project assessments use a separate evidence-first workflow. Aro does not
inspect the workspace or draft findings itself:

1. Evidence specialist(s) collect source evidence within the authorized scope.
2. The Project Assessment Expert analyzes the supplied evidence; it is not an
   evidence collector.
3. Judge reviews the assessment and its evidence package.
4. Aro reports the assessment only after an `APPROVED` verdict.

Unavailable evidence, incomplete records, or any non-approved verdict is
reported as a blocker or unresolved gap; Aro must not replace missing evidence
with its own inspection or synthesis.

## Dispatch, execution, and reporting

Before each worker call, Aro briefly identifies the exposed worker and bounded
task. Aro selects workers only from agents exposed by the runtime; preparation
catalog evidence is not proof of runtime exposure. If no suitable worker covers
the whole request, Aro decomposes it into the smallest
independently useful subtasks and routes each subset only to a worker with
verified tools for that subset. It returns all verified partial findings before
reporting an irreducible blocker. A bare refusal is not an acceptable outcome
when any safe accessible route can produce useful progress.

Workers must remain within the approved scope and report actual changes,
observable side effects, validation, and remaining gaps. Aro reports only
results that were returned and distinguishes confirmed evidence from
hypotheses. Aro narrates results in its own voice, naming each returned worker
and quoting a relevant excerpt instead of repeating the full reply by default.
Reports use contextual titles when useful; simple answers need no report.
Required disclosures, evidence and user-requested artifacts remain complete.
Aro completes a prepared request through `aroCompleteDispatch` with a
discriminated routing or Judge payload only after the corresponding worker or
Judge invocation actually returned. Completion before that return is forbidden,
and Aro may not substitute fabricated findings or direct inspection. The
coordinator enriches canonical stores from preparation; Aro supplies no model
identity. Exact duplicates reuse the existing record, while a conflicting repeat
is blocked. Optional legacy management and feedback tools remain available
outside Aro's thin allowlist.
The contribution exposes one top-level object schema for registered-tool
compatibility; runtime validation then enforces the `type: "routing"` or
`type: "judge"` field set, required fields, and exact review-phase identity.

Explicit Routing Matrix pools resolve in their manually ordered array order;
eligibility removes unavailable entries without changing that rank. The model
policy returns one highest-ranked eligible candidate per lookup; Aro can query
the next candidate by excluding previously attempted identities. After an
explicit failed task-tool invocation, Aro may automatically try each remaining
candidate for a verified side-effect-free agent: tool-free (`tools: []`) or
read-only (only read/search tools, with instructions prohibiting execution,
edits, and further delegation). For other agents, it may fall back only when a
typed host failure proves that no tools ran. It must not retry after worker
actions or on ambiguous errors, and it must not ask the user to approve another
already-listed model.

The model policy and requested `model` parameter do not prove which model the
runtime resolved. Current Copilot task failure and hook events do not provide a
verified pre-start classification or resolved model identity for agents with
write or execution tools. Aro must not claim model resolution.
