# Approved Execution Flow

This document defines the Aro orchestration flow for implementation, diagnosis,
review, architecture, infrastructure, documentation, Git, and research tasks.

## Flow

```mermaid
flowchart TD
    A[User Request] --> B[Aro: Define Scope and Acceptance Criteria]
    B --> C{Request Is Clear and Safe?}
    C -->|No| D[NEEDS_INPUT or Reject]
    C -->|Yes| E[Choose Specialist]
    E --> F[Specialist: Produce Execution Proposal]
    F --> G[AroJudge: Preflight Review]
    G --> H{Verdict}
    H -->|APPROVED| I{Authorization Required?}
    H -->|NEEDS_REVISION| J[Bounded Plan Revision]
    H -->|REJECTED| K[Stop and Explain]
    H -->|NEEDS_INPUT| D
    J --> F
    I -->|Yes| L[Ask User for Approval]
    I -->|No| M[Execute Within Approved Scope]
    L --> N{Approved?}
    N -->|No| D
    N -->|Yes| M
    M --> O[Specialist Executes Work]
    O --> P[Collect Changes, Tests and Evidence]
    P --> Q[AroJudge: Final Review]
    Q --> R{Verdict}
    R -->|APPROVED| S[Report Completed Result]
    R -->|NEEDS_REVISION| T[One Bounded Correction]
    R -->|REJECTED| K
    R -->|NEEDS_INPUT| D
    T --> O
```

## Gates

### 1. Scope gate

Aro translates the request into:

- a bounded worker and subtask,
- in-scope files or resources,
- measurable acceptance criteria,
- explicit constraints,
- and the smallest useful validation.

Ambiguous requirements or missing authorization stop at `NEEDS_INPUT`.

### 2. Preflight gate

For complex or mutating work, the specialist provides an execution proposal.
AroJudge evaluates that proposal before work starts.

The preflight verdict must address:

- scope correctness,
- criterion coverage,
- repository and platform conventions,
- safety and side effects,
- required authorization,
- and observable evidence needed for final verification.

A preflight approval is not execution approval and does not cover a changed or
expanded scope.

### 3. User approval gate

Mutating work requires explicit approval naming the worker and exact subtask.
Approval covers only that scope. An adjustment to the proposal is not approval
to execute.

Read-only work does not require this gate.

### 4. Execution gate

The specialist performs only the approved work and reports actual changes,
observable side effects, tests, and remaining gaps.

The specialist must not silently expand scope or change a materially different
approach after approval.

### 5. Final gate

AroJudge evaluates the delivered result against:

- the original acceptance criteria,
- the preflight-approved plan,
- actual repository changes,
- test and validation evidence,
- and relevant safety constraints.

The final judgment must not rely on the worker's description alone.

## Revision limits

- Standard tasks: at most one bounded revision.
- Complex tasks: at most two bounded revisions.
- Rejected work: stop or escalate after confirmation; do not retry automatically.
- Missing information: ask only for the fact or authorization that is missing.

Mutating work requires explicit approval before the first edit and before a
materially different retry.
