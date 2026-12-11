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
    Request["Receive request"] --> Scope["Define scope and acceptance criteria"]
    Scope --> Decompose["Identify bounded subtasks and dependencies"]
    Decompose --> Classify["Classify each subtask domain and difficulty"]
    Classify --> Policy["Resolve Routing Matrix policy for each worker invocation"]
    Policy --> Candidate{"Eligible model returned?"}
    Candidate -->|Yes| Assign["Pass exact modelArgument as model parameter"]
    Candidate -->|No eligible candidate| Selected["Use current VS Code Chat model"]
    Candidate -->|Explicit assignment unavailable| StopPolicy["Stop and report policy reason"]
    Assign --> Worker["Choose exposed worker and tell user"]
    Selected --> Worker
    Worker --> Type{"Request type?"}
    Type -->|Easy read-only| Easy["Dispatch once"]
    Type -->|Standard| Standard["Dispatch once"]
    Type -->|Complex or mutating| Proposal["Get specialist proposal"]
    Proposal --> Preflight["AroJudge preflight"]
    Preflight --> PreflightOK{"Approved?"}
    PreflightOK -->|No| Stop["Stop and report verdict"]
    PreflightOK -->|Yes| Mutating{"Will work make changes?"}
    Mutating -->|Yes| Approval["Ask user to approve exact scope"]
    Approval --> UserApproved{"Approved?"}
    UserApproved -->|No| Stop
    UserApproved -->|Yes| Execute["Execute within approved scope"]
    Mutating -->|No| Execute
    Easy --> Result["Collect result and evidence"]
    Standard --> Result
    Execute --> Result
    Result --> Review{"Final Judge review required?"}
    Review -->|Yes| FinalReview["AroJudge final review"]
    FinalReview --> FinalOK{"Approved?"}
    FinalOK -->|No| Stop
    FinalOK -->|Yes| Report["Report result and remaining gaps"]
    Review -->|No| Complete{"Result complete?"}
    Complete -->|Yes| Report
    Complete -->|No| Stop
```

The diagram is a high-level view. Aro identifies bounded subtasks and their
dependencies before dispatch. Independent subtasks can go to suitable
specialists in parallel; dependent subtasks run in order. Aro then integrates
the returned work against the original acceptance criteria. Before **each
worker invocation**, including specialists and AroJudge, Aro classifies that
scoped subtask's canonical domain and difficulty, resolves the applicable
Routing Matrix policy, and passes the selected model as the top-level `model`
parameter when a candidate is returned. Policy is resolved separately for
each invocation.

If the agent tool cannot accept the required `model` parameter, Aro must stop
that dispatch rather than invoke the worker without the assignment. If policy
returns no eligible model for an ordinary reason, Aro omits the parameter and
uses the currently selected VS Code Chat model. An explicit assignment reported
unavailable is terminal; Aro does not substitute another candidate.

## Request classes and review gates

- **Easy, read-only:** a cohesive task normally needs one worker; split and
  route separable subtasks when the request requires them. Report only if the
  requested results are complete.
- **Standard:** decompose multi-part work into bounded subtasks and route each
  to suitable worker(s). Use AroJudge for correctness-sensitive, multi-source,
  or user-impacting results. Final review may be omitted only for clearly
  lowest-risk read-only work.
- **Complex:** use AroJudge for plan preflight and final review unless the user
  explicitly authorizes bypassing a gate. Allow at most two bounded revisions.
- **Mutating:** require plan preflight, explicit user approval of the exact
  scope, specialist execution, and final review. Approval does not authorize
  work outside that scope. Allow at most one bounded revision for standard
  work; materially different retries require approval.

For complex or mutating work, the specialist first proposes a plan. AroJudge
checks the proposal against the request, acceptance criteria, constraints,
repository conventions, safety, and required authorization. A preflight
approval permits proceeding to the next gate; it is not user approval to make
changes.

The final review compares the delivered result with both the original
acceptance criteria and the approved plan, using actual changes, side effects,
tests, and evidence—not the worker's description alone. A rejected result is
not retried automatically: Aro reports the Judge's specific defect and
supporting evidence to the user, then proposes one bounded remediation tied to
that evidence. The proposal does not authorize edits, retries, or escalation;
Aro seeks explicit confirmation before proceeding. Missing information or
authorization stops the flow until the specific gap is resolved.

## Project assessments

Project assessments use a separate evidence-first workflow. Aro does not
inspect the workspace or draft findings itself:

1. Evidence specialist(s) collect source evidence within the authorized scope.
2. The Project Assessment Expert analyzes the supplied evidence; it is not an
   evidence collector.
3. AroJudge reviews the assessment and its evidence package.
4. Aro reports the assessment only after an `APPROVED` verdict.

Unavailable evidence, incomplete records, or any non-approved verdict is
reported as a blocker or unresolved gap; Aro must not replace missing evidence
with its own inspection or synthesis.

## Dispatch, execution, and reporting

Before each worker call, Aro briefly identifies the exposed worker and bounded
task. Aro selects workers only from agents exposed by the runtime; a catalog
entry is management metadata, not proof of runtime exposure. If no suitable
worker is available, Aro stops.

Workers must remain within the approved scope and report actual changes,
observable side effects, validation, and remaining gaps. Aro reports only
results that were returned and distinguishes confirmed evidence from
hypotheses. It records observed routing outcomes after worker or Judge
outcomes; optional user feedback is collected only with explicit opt-in.

The model policy returns one highest-ranked candidate per lookup; Aro can query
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
