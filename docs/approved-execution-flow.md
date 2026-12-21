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
    Policy["Resolve policy for each worker invocation"]
    Candidate{"Eligible model returned?"}
    Assign["Pass exact model argument"]
    Selected["Use current Chat model"]
    StopPolicy["Stop and report policy reason"]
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
    Classify --> Policy
    Policy --> Candidate
    Candidate -->|Yes| Assign
    Candidate -->|No eligible candidate| Selected
    Candidate -->|Explicit assignment unavailable| StopPolicy
    Assign --> Worker
    Selected --> Worker
    Worker --> Type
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
dependencies before dispatch. Independent subtasks can go to suitable
specialists in parallel; dependent subtasks run in order. Aro then integrates
the returned work against the original acceptance criteria. Before **each
worker invocation**, including specialists and Judge, Aro classifies that
scoped subtask's canonical domain and difficulty, resolves the applicable
Routing Matrix policy, and passes the selected model as the top-level `model`
parameter when a candidate is returned. Policy is resolved separately for
each invocation.

When the matrix is disabled, the lookup returns `disabled: true` without an
inventory check. For enabled policy, the lookup consumes only a fresh
identity-only inventory snapshot populated asynchronously on activation and
Model Settings refresh. After the activation refresh wait, an enabled policy
lookup that finds missing, stale, malformed, or unavailable inventory performs
one forced inventory revalidation, waits for the existing timeout and sequence
guards, then re-reads the snapshot. No candidate selection is performed live at
the policy boundary: a successful revalidation can make the saved snapshot fresh
and enable normal Routing Matrix eligibility, while failure preserves the existing
snapshot and returns `inventoryStatus: unavailable`. Disabled matrices do not
invoke host inventory refresh. A successful `aroGetModelPolicy` result with
`inventoryStatus: unavailable` is model inventory unavailability, not a
policy-tool read or validation failure. Aro still dispatches the selected
worker without a `model` parameter when the matrix is disabled. Policy read and
validation errors remain blockers.

If the agent tool cannot accept the required `model` parameter, Aro must stop
that dispatch rather than invoke the worker without the assignment. If policy
returns no eligible model for an ordinary reason, Aro omits the parameter and
uses the currently selected VS Code Chat model. An explicit assignment reported
unavailable is terminal; Aro does not substitute another candidate.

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
task. Aro selects workers only from agents exposed by the runtime; a catalog
entry is management metadata, not proof of runtime exposure. If no suitable
worker covers the whole request, Aro decomposes it into the smallest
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
It records observed routing outcomes after worker or Judge
outcomes; optional user feedback is collected only with explicit opt-in.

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
