# Approved Aro execution flow

This document is the authoritative, detailed workflow for Aro coordination.
Agent instructions and other documents summarize it and link here; they must
not redefine a conflicting workflow.

## Roles

- **Aro is thin.** It frames scope, checks runtime exposure, selects the exact
  worker/model route, prepares dispatches, enforces approved authorization and
  gates, records returned outcomes, and reports status. It does not perform the
  specialist's domain work or author its bounded plan.
- **The specialist owns the bounded plan and execution.** It checks prior art
  and the worktree, works only inside the assigned scope, and returns real
  changes, evidence, checks, side effects, and unresolved gaps.
- **The Preflight Judge is read-only.** It reviews consequential or
  correctness-sensitive execution-bound proposals and competitive plans, and
  selects at most one exact plan.
- **The Quality Judge is read-only.** It reviews the actual returned result
  against the request, acceptance criteria, and approved plan; it does not
  accept the specialist's description as proof.

## Framework-free graph-like state model (V3 proposal)

**Proposed:** V3 can provide graph-like orchestration without MAF or LangGraph
by implementing a framework-neutral typed state machine inside Aro Management.
The existing dispatch tools remain authoritative; a framework would not replace
their routing, approval, hashing, or completion contracts.

The proposed run states are:

- `CLASSIFIED`
- `PLANNING`
- `COMPETITIVE_PLANNING`
- `WAITING_PREFLIGHT`
- `PREFLIGHT_APPROVED`
- `EXECUTING`
- `WORKER_COMPLETED`
- `WAITING_QUALITY_REVIEW`
- `QUALITY_APPROVED`
- `NEEDS_REVISION`
- `NEEDS_INPUT`
- `REJECTED`
- `REROUTING`
- `BLOCKED`
- `COMPLETED`

The proposed node sequence for consequential execution is:

```text
CLASSIFIED
  -> PREPARE_PLANNING
  -> INVOKE_PLANNING_WORKER
  -> COMPLETE_PLANNING
  -> PREPARE_PREFLIGHT
  -> INVOKE_PREFLIGHT_JUDGE
  -> COMPLETE_PREFLIGHT
  -> PREPARE_EXECUTION
  -> INVOKE_EXECUTION_WORKER
  -> COMPLETE_WORKER
  -> PREPARE_FINAL
  -> INVOKE_QUALITY_JUDGE
  -> COMPLETE_FINAL
  -> COMPLETED
```

The framework-free executor must preserve these rules:

- Preflight is a planning gate. Approval does not execute the plan or prove
  completion.
- Execution preparation must reuse the exact approved worker, plan, plan
  fingerprint, and model-route fingerprint.
- The execution worker's actual returned payload must be hashed and linked to
  final review.
- Quality review is the final gate for complex or consequential results.
- `WAITING_QUALITY_REVIEW` begins only after the execution worker invocation
  has returned.
- `COMPLETED` requires both `WORKER_COMPLETED` and `QUALITY_APPROVED`.
- Quality `NEEDS_REVISION`, `NEEDS_INPUT`, and `REJECTED` remain terminal for
  the current result; they require a new bounded decision and authorization
  rather than an automatic retry.
- A checkpoint is written after each committed node transition. Resuming a run
  must validate its graph version, plan fingerprint, worker identity, route
  fingerprint, and worker/result hashes.
- A completed side-effecting node must not be invoked again during resume.
- Reroute and revision loops have explicit maximum counts and retain partial
  evidence.

The Quality Judge node is read-only and is never an implementation worker. It
reviews actual changes, side effects, tests, final workspace state, original
acceptance criteria, and the approved plan. It must receive Aro's exact
`workerCompletionRequestId` and `workerResultHash`, and must not approve from
the worker's description alone.

## End-to-end flow

```mermaid
flowchart TD
    Request["User request"]
    Classify["Aro: classify bounded task, canonical domain, task complexity, consequential risk, authorization, required tools, and observable acceptance criteria"]
    SimpleReadOnly{"Trivially bounded read-only document task?"}
    SimpleCandidate["Aro selects the narrowest exposed documentation/read specialist"]
    SimplePrepare["Aro prepares one purpose=planning, planningMode=single dispatch"]
    SimpleReady{"aroPrepareDispatch status"}
    SimpleInvoke["Aro immediately calls aroInvokePreparedDispatch; no intervening read, search, or inspection"]
    Competitive{"Competitive read-only planning trigger?"}
    SingleCandidate["Aro selects one currently exposed specialist"]
    SinglePlan["Selected specialist owns one exact bounded plan"]
    MultipleCandidates["Aro selects currently exposed viable specialists"]
    SameEvidence["Every candidate receives the same request, source evidence, constraints, authorization, acceptance criteria, and comparison criteria"]
    MultiplePlans["Each specialist independently owns one read-only exact bounded plan; no editing, execution, delegation, or proposal sharing"]
    PlanPackage["Specialist-owned planning package"]
    PreflightPrepare["Aro calls aroPrepareDispatch for Aro · Preflight Judge"]
    PreflightReady{"aroPrepareDispatch status"}
    PreflightInvoke["Aro calls aroInvokePreparedDispatch for Aro · Preflight Judge"]
    PreflightReturn["Aro · Preflight Judge returns read-only result"]
    PreflightComplete["Aro calls aroCompleteDispatch only after the Preflight Judge invocation returns"]
    PreflightVerdict{"Preflight verdict"}
    Rejection["Non-approved package returns to Aro"]
    Cause["Aro classifies cause: plan / scope / evidence; model capability; agent fit; tool / environment; authorization / policy"]
    EvidenceRank{"Did the return supply model-capability evidence?"}
    RankEffect["Only model-capability evidence can affect model ranking"]
    NoRankEffect["All other evidence does not penalize or change model rank"]
    Revision{"Can one safe, bounded revision resolve the cause?"}
    Revise["Aro reports the cause and smallest follow-up; obtain authorization for any material change; specialist revises its plan"]
    BlockedOutcome["Report the blocker, partial evidence, required capability or input, and smallest concrete next action"]
    ApprovedPlan["One exact approved plan, owning specialist, and route"]
    LiveModel{"Fresh live exact-model match available?"}
    LiveRoute["Use exact live-model match"]
    ConfiguredModel{"Exact configured candidate available?"}
    ConfiguredRoute["Use exact configured modelArgument; label configured-unverified and degraded"]
    CapabilityModel{"Exact domain capability-derived candidate available?"}
    CapabilityRoute["Use exact capability-derived modelArgument; label liveInventoryUnavailable-exactCapability and degraded / unverified"]
    HostRoute["Omit model; use active selected-Chat host; label inventory-unavailable-selected-chat and degraded / unverified"]
    Prepare["Aro calls aroPrepareDispatch with exact exposed worker identity, fresh dispatchKey, canonical classification, and required tools"]
    PrepareStatus{"aroPrepareDispatch result"}
    PrepareBlocked["Aro reports the specific blocked reason"]
    ReadyInvoke["Aro immediately calls aroInvokePreparedDispatch with the exact requestId"]
    Execute["Owning specialist executes only the approved plan"]
    Operation{"Approved operation tool or reasoning branch"}
    ReadSearch["Owning specialist: read / search"]
    Edit["Owning specialist: edit"]
    Validate["Owning specialist: validation"]
    GitPR["Owning specialist with verified coverage: Git / pull request"]
    CloudInfra["Owning specialist with verified coverage: cloud / infrastructure"]
    Research["Owning specialist with verified coverage: research"]
    Reason["Owning specialist: direct reasoning as labeled last resort from verified accessible context"]
    ToolPartial{"Missing tool, partial result, or tool / environment blocker?"}
    Reroute["Aro retains partial evidence and reroutes to another currently exposed candidate with verified coverage; narrow only when safe"]
    ActualResult["Specialist invocation returns actual result evidence: changes, side effects, checks, validation, uncertainty, and unresolved gaps"]
    RoutingComplete["Aro calls aroCompleteDispatch with type routing only after the specialist invocation returns"]
    QualityGate{"Quality Judge required?"}
    QualityPrepare["Aro calls aroPrepareDispatch for Aro · Quality Judge"]
    QualityReady{"aroPrepareDispatch status"}
    QualityInvoke["Aro calls aroInvokePreparedDispatch for Aro · Quality Judge"]
    QualityReturn["Aro · Quality Judge returns review of actual result, side effects, tests, final state, criteria, and approved plan"]
    QualityComplete["Aro calls aroCompleteDispatch with type judge and reviewPhase FINAL only after the Quality Judge invocation returns"]
    QualityVerdict{"Quality Judge verdict"}
    FinalReport["Aro final report: actual worker status, verified evidence, side effects, checks, uncertainty, and unresolved limitations"]

    Request --> Classify
    Classify --> SimpleReadOnly
    SimpleReadOnly -->|Yes| SimpleCandidate
    SimpleCandidate --> SimplePrepare
    SimplePrepare --> SimpleReady
    SimpleReady -->|ready, hard transition| SimpleInvoke
    SimpleReady -->|blocked| PrepareBlocked
    SimpleInvoke --> ActualResult
    SimpleReadOnly -->|No| Competitive
    Competitive -->|No| SingleCandidate
    SingleCandidate --> SinglePlan
    SinglePlan --> PlanPackage
    Competitive -->|Yes| MultipleCandidates
    MultipleCandidates --> SameEvidence
    SameEvidence --> MultiplePlans
    MultiplePlans --> PlanPackage
    PlanPackage --> PreflightPrepare
    PreflightPrepare --> PreflightReady
    PreflightReady -->|ready, hard transition| PreflightInvoke
    PreflightReady -->|blocked| PrepareBlocked
    PreflightInvoke --> PreflightReturn
    PreflightReturn --> PreflightComplete
    PreflightComplete --> PreflightVerdict
    PreflightVerdict -->|Approved: exactly one plan| ApprovedPlan
    PreflightVerdict -->|Needs revision| Rejection
    PreflightVerdict -->|Needs input| Rejection
    PreflightVerdict -->|Rejected| Rejection
    Rejection --> Cause
    Cause --> EvidenceRank
    EvidenceRank -->|Yes: capability evidence only| RankEffect
    EvidenceRank -->|No: plan, scope, evidence, agent fit, tool, environment, authorization, or policy| NoRankEffect
    RankEffect --> Revision
    NoRankEffect --> Revision
    Revision -->|Yes: safe bounded revision possible| Revise
    Revision -->|No: blocker| BlockedOutcome
    Revise --> PlanPackage
    ApprovedPlan --> LiveModel
    LiveModel -->|Yes| LiveRoute
    LiveModel -->|No| ConfiguredModel
    ConfiguredModel -->|Yes| ConfiguredRoute
    ConfiguredModel -->|No| CapabilityModel
    CapabilityModel -->|Yes| CapabilityRoute
    CapabilityModel -->|No| HostRoute
    LiveRoute --> Prepare
    ConfiguredRoute --> Prepare
    CapabilityRoute --> Prepare
    HostRoute --> Prepare
    Prepare --> PrepareStatus
    PrepareStatus -->|ready, hard transition| ReadyInvoke
    PrepareStatus -->|blocked| PrepareBlocked
    PrepareBlocked --> BlockedOutcome
    ReadyInvoke --> Execute
    Execute --> Operation
    Operation -->|read / search| ReadSearch
    Operation -->|edit| Edit
    Operation -->|validation| Validate
    Operation -->|Git / PR| GitPR
    Operation -->|cloud / infrastructure| CloudInfra
    Operation -->|research| Research
    Operation -->|direct reasoning| Reason
    ReadSearch --> ToolPartial
    Edit --> ToolPartial
    Validate --> ToolPartial
    GitPR --> ToolPartial
    CloudInfra --> ToolPartial
    Research --> ToolPartial
    Reason --> ToolPartial
    ToolPartial -->|Yes| Reroute
    ToolPartial -->|No| ActualResult
    Reroute --> Prepare
    ActualResult --> RoutingComplete
    RoutingComplete --> QualityGate
    QualityGate -->|No| FinalReport
    QualityGate -->|Yes| QualityPrepare
    QualityPrepare --> QualityReady
    QualityReady -->|ready, hard transition| QualityInvoke
    QualityReady -->|blocked| PrepareBlocked
    QualityInvoke --> QualityReturn
    QualityReturn --> QualityComplete
    QualityComplete --> QualityVerdict
    QualityVerdict -->|Approved| FinalReport
    QualityVerdict -->|Needs revision| Rejection
    QualityVerdict -->|Needs input| Rejection
    QualityVerdict -->|Rejected| Rejection
    BlockedOutcome --> FinalReport
```

## 1. Scope and authorization

Aro defines the smallest useful bounded task, canonical domain, task complexity
(scope, dependencies, uncertainty, consequences, verification),
required tools or tool families, authorization state, observable acceptance
criteria, constraints, and consequential risks. A directly authorized bounded
request permits necessary routine steps; a proposal-only request does not permit
execution. Material ambiguity, missing external consent, destructive effects
not specifically authorized, or a materially different retry stops the flow.

Before mutation or review, the assigned specialist must inspect relevant prior
art, tests, helpers, repository conventions, branch, status, staged/unstaged
diffs, and untracked files. It preserves all unrelated and newly appearing
work. It continues only where intended edits are non-overlapping and
unambiguous; a genuine conflict returns to Aro with the affected files and the
smallest decision needed. Never reset, restore, overwrite, clean, or discard
unknown work without specific authorization.

## 2. Planning strategy

A trivially bounded, low-risk read-only document task, such as reading and
summarizing one README, uses the narrowest currently exposed documentation/read
specialist directly. Aro prepares one `purpose: planning`,
`planningMode: single` dispatch. This invocation performs the requested read and
summary; it is not an execution proposal, and it does not require Preflight.

Trigger competitive **read-only** planning when any of these is true:

- the task is not trivially bounded;
- it spans multiple domains;
- it has high-precision or high-stakes criteria;
- evidence or approach contains material uncertainty; or
- execution has consequential scope.

For competitive planning, Aro selects the currently exposed viable specialists.
Every competitor receives the same request, evidence, authorization state,
constraints, acceptance criteria, and comparison criteria. Competitors do not
edit, execute, delegate, or depend on another proposal. Each returns one
bounded plan, its risks, required checks, and expected evidence. The specialist
owns proposal quality; Aro does not write a composite implementation plan.

## 3. Preflight verdict

Plans intended for consequential or correctness-sensitive execution go to
`Aro · Preflight Judge` in the same evidence package. Simple read-only planning
does not go to Preflight. The Judge reviews authorization, scope, safety,
feasibility, repository constraints, acceptance criteria, and observable
evidence. It must not invent missing facts or merge competitive plans.

The Judge emits exactly one verdict:

- **Approved** — one exact plan and its owning worker/model route may execute.
- **Needs revision** — one bounded plan correction can resolve a correctable
  gap without changing scope.
- **Needs input** — a required fact, consent, or authorization is missing.
- **Rejected** — the plan package is unsafe, materially incorrect, infeasible,
  outside scope, internally contradictory, or not repairable by one bounded
  revision.

Defects are classified as **authorization, safety/destructiveness, scope,
evidence, feasibility, criteria, or plan consistency**. Every verdict returns
to Aro with supporting evidence and required follow-up. Non-approved verdicts
do not authorize retry, plan switching, rerouting, or scope change. Aro reports
the smallest correctable request, and `Approved` selects exactly one plan.

An `Approved` verdict authorizes execution of the complete approved plan,
including every in-scope step, required check, validation, and cleanup. It does
not end the orchestration. Aro must continue through execution and final review
when required until every approved item is complete or an exact blocker prevents
the next bounded step. Reroutes retain the uncompleted plan remainder; partial
results, worker descriptions, or Preflight approval alone do not prove overall
completion.

## 4. Model and worker routing

Aro selects only a worker currently exposed by the runtime. Catalog entries,
disk discovery, provider aliases, and agent names do not prove live exposure.
Required tools determine the worker route; the canonical task domain plus task
complexity determine model policy. The canonical task `domain` supplied by Aro
takes precedence over a candidate's `modelPolicyDomain`. If no narrower
canonical task domain applies, use `Coordination` as the deterministic
task-domain fallback. This required preparation value is never inferred or
persisted as a candidate assignment. A missing candidate
`modelPolicyDomain` is non-blocking, and a mismatch remains diagnostic.

Model resolution follows this precedence:

1. a fresh, live-inventory exact match;
2. an exact configured candidate;
3. an exact locally known capability identity; then
4. the active selected-Chat host model when no modeled candidate qualifies.

## 4a. Sole dispatcher and direct worker execution

Aro is the sole dispatcher. Every worker, including `Aro · Generalist` and the
Judges, must execute its assigned work directly and must never invoke agent,
subagent, delegation, worker, or agent-creation tools or create nested agents.
Aro includes that instruction in every dispatch. Missing capability produces a
`REROUTE` back to Aro rather than nested delegation.

Generalist keeps `tools: [ "*" ]` for broad last-resort coverage; the wildcard
does not exclude an `agent` tool. Generalist and Judge agent-scoped hooks deny
host delegation and Aro coordinator tools. Their instructions are the fallback
when hooks are unavailable. Aro has no direct delegation tool: it must use
`aroInvokePreparedDispatch`, which derives the route from an exact ready
preparation. Aro must reject and flag nested dispatch as a policy violation.

Configured and capability-derived fallback is degraded and unverified. It may
be dispatched only with its exact returned `modelArgument`; it must not be
represented as a live match or resolved runtime model. A selected-Chat fallback
uses a model omission, not an invented argument. In SSH or another remote
window, that fallback is local to the active remote extension host. Aro never
probes or substitutes the local UI host.

**Model-ranking contract:** every eligible, non-disabled model is a candidate.
Other models order dynamically by user-confirmed local quality for similar
complexity, then domain quality, then comparable benchmark evidence no older
than 180 days, then lowest credits. Aro owns task-to-agent and task-to-model
selection; execution reuses the approved route
while that model remains eligible. See
[Candidate order](models/model-routing.md#candidate-order).

## 5. Ready transition and exact invocation

For every invocation, including Judges, Aro calls `aroPrepareDispatch` with a
fresh unique `dispatchKey`, the exact exposed worker identity, canonical
classification, and required tools. Preparation is `ready` with exactly one
of the following. The required task domain is present even when the candidate
has no assigned `modelPolicyDomain`:

- an exact `modelArgument`, which `aroInvokePreparedDispatch` passes to the
  host subagent tool unchanged; or
- a `modelOmissionReason`, which Aro reports while omitting `model`.

`status: ready` is a hard transition. The immediate next action is
`aroInvokePreparedDispatch` with the exact returned `requestId`. Between
preparation and invocation Aro
must not read or search, inspect files, inspect or reinterpret the preparation
payload, validate a mode, emit `NO_RIGHT_FIT`, invoke a substitute, complete the
dispatch, or perform the worker's work. A large or summarized result is not
evidence that Routing Matrix selection failed. The bridge invokes the exact
runtime name and model route from stored preparation; never synthesize an
opaque or alternate Judge ID. Completion is blocked until the bridge records a
returned host result. Provenance, configured/capability matrix mode, and
degraded labels are reporting context, not stop conditions. A Judge
destination or `reviewPhase` is likewise only route metadata.

If a typed host pre-start failure proves that no worker tool executed, the next
candidate may be prepared with the exact prior vendor/id excluded. Ambiguity,
an executed tool, a non-typed error, or missing no-tools evidence stops the
attempt. A blocked preparation returns its specific reason to Aro.

## 6. Execution and completion

The approved specialist executes only the one approved plan and reports actual
results, side effects, validation, and gaps. Aro never claims completion while
the invocation is running and never substitutes direct inspection for the
worker's returned evidence.
Completion requires coverage of every approved plan item and every required
check. Aro does not report completion from Preflight approval or partial
worker coverage alone.

`aroCompleteDispatch` is called only after the corresponding worker or Judge
invocation has actually returned. Aro supplies the explicit
`coordinator-attested` invocation-return marker and a SHA-256
`workerResultHash` of the returned payload. This is coordinator input, not
host-observed invocation proof. Preflight approval stores the exact `planId`,
`planFingerprint`, worker, and model-route fingerprint. Execution preparation
must match all recorded approval references; final preparation must link the
exact worker completion and result hash. Before a required final review, Aro routes
the actual result and evidence to `Aro · Quality Judge`; preparation,
invocation, and completion remain distinct steps. The Quality Judge reviews
actual changes, side effects, tests, and final state against the original
criteria and approved plan. It does not approve from description alone.

Use the contributed `aroHashPayload` Language Model tool for hashes. For a
`planFingerprint`, deterministically serialize the complete canonical plan
envelope to exact JSON text, pass it unchanged in `payload`, and use the
returned lowercase `sha256` digest. For a `workerResultHash`, pass the exact
complete worker-return payload text unchanged, without a summary, wrapper, or
reformatting. The tool hashes only caller-supplied UTF-8 text; neither its
output nor `coordinator-attested` proves that the invocation actually happened.

Final completion is recorded only after the relevant invocation returns. A
failed, rejected, partial, or incomplete result is reported as such, never as
completed work. A Quality verdict of `Needs revision`, `Needs input`, or
`Rejected` returns to Aro for evidence-based reporting; it does not authorize
an automatic retry.

## 7. Reroutes and reporting

A missing-tool return may be rerouted to another currently exposed candidate
with verified coverage while retaining the partial evidence. If necessary, Aro
narrowens the task into independently useful fully covered subtasks. It emits
`NO_RIGHT_FIT` only after safe exposed candidates and the Generalist fallback
have been exhausted.

Aro reports the returned worker, actual status, verification evidence,
uncertainty, side effects, checks, and unresolved limitations. Required
artifacts remain complete. A final blocker names the unavailable capability,
partial evidence, attempted reroute or narrowing, remaining blocker, and
smallest concrete next action.

## 8. Parallel session worktrees

Ordinary parallel workers share the active worktree and use bounded file scopes.
Independent Copilot sessions use separate sibling worktrees and
`aro/session/<session-id>` branches. A session worktree is created only with
explicit session-isolation intent or an external session launcher.

An Aro-created worktree is registered in the repository's common Git directory.
At completion, Aro requires a clean status and removes only that registered
worktree. Dirty, unregistered, or already-absent worktrees are preserved and
reported. Branches and commits remain by default; branch deletion requires
explicit authorization and a merged-branch check.
