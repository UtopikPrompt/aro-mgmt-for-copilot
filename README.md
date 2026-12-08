# Aro Management for Copilot

A VS Code extension and repository for managing Aro agent and skills deployments.

## Structure

- `src/` - Extension runtime and management features.
- `agents/` - Aro dispatcher and Judge agent definitions.
- `scripts/` - Validation and maintenance scripts.
- `test/` - Management extension tests.
- `docs/` - Management workflows.

## Dependencies

The management extension contributes Aro and AroJudge and depends on [Aro Agents for Copilot](https://github.com/UtopikPrompt/aro-agents-for-copilot) for specialist workers.

## Debugging

Open this repository in VS Code and use **Debug: Start Debugging** with
**Debug Aro Management Extension**. The Extension Development Host exposes
these commands from the Command Palette:

- **Aro Management: Open Diagnostics** - Shows the Aro runtime and workspace diagnostic report.
- **Aro Management: Run Health Check** - Checks required Aro and Copilot extensions.
- **Aro Management: Copy Diagnostics** - Copies the diagnostic report to the clipboard.
- **Aro Management: Open Eligible Models** - Opens provider-grouped detected models and the explicit Global/Workspace eligibility policy.
- **Aro Management: Open Model Capabilities** - Manages shared per-model domain and difficulty declarations used to filter Auto recommendations.
- **Aro Management: Open Routing Matrix** - Opens the separate Domain × Difficulty assignment matrix.
- **Aro Management: Open Routing Health** - Shows routing outcome totals and recent worker outcomes; available from the Command Palette and Operations tree.
- **Aro Management: Open Model Learning** - Shows verified routing outcomes grouped by model, domain, and difficulty and allows resetting the workspace scorecard.

The **Management** view in the **Aro Management** Activity Bar container provides the native tree hierarchy **Agents → Inventory**, **Model Policy → Eligible Models / Routing Matrix / Model Capabilities**, and **Operations → Routing Health / Model Learning**. Inventory includes agent classification/display settings and Aro's opt-in visibility setting. The tree reuses existing webviews and commands; diagnostics remain commands. Inventory lists Aro Management and Aro Agents contributions plus external agents found in workspace `.github/agents` folders and the user's `~/.copilot/agents` folder. Groups are discovered from catalog data rather than hardcoded filename prefixes. Agent routing uses Copilot `description`, tools, and available subagent state. External agents are read-only in the panel and cannot be disabled by Aro Management. **Aro** is hidden from Inventory by default and can be revealed in its display settings; this visibility setting does not disable Aro.

Agent rows distinguish **Aro Management / Aro Agents configured** entries from **workspace/user discovered** entries. The panel does not claim that a discovered agent is currently active in Copilot or that a configured model is resolved at runtime. Model settings are policy preferences; runtime availability and resolution must be verified by Copilot.

Eligible Models groups detected rows by Copilot provider metadata; missing provider metadata is shown under **Other / Unknown provider**, never inferred from a model name. Detection is availability, not permission. A fresh or unconfigured Global policy has an empty allowlist and permits no model. Workspace explicitly chooses **Use Global eligibility** or **Restrict further**; Global is a hard ceiling, Workspace can never widen it, and an empty restricted Workspace permits no model. Both Eligible Models and Routing Matrix display their active Global/Workspace scope. The matrix shows assignments that conflict with eligibility so they can be repaired; saving is blocked until each affected assignment is explicitly changed or cleared. A denied manual or automatic choice returns no eligible model and is never substituted. Inventory loading failures and empty inventories are shown clearly and never imply permission. **Model Capabilities** groups detected models by their actual provider metadata and stores explicit shared model/domain/difficulty declarations. An empty declaration set is unknown, not General; Auto recommendations use only declared capabilities, with verified learning applied within those candidates. Capability changes never rewrite explicit Routing Matrix choices, and a declaration cannot be removed or changed while that exact model assignment remains in the matrix.

## Aro execution flow

Aro uses two Judge gates for complex or mutating work:

1. Define measurable acceptance criteria and scope.
2. Delegate a plan or implementation to the most specific available specialist.
3. Run AroJudge **preflight** review before user approval or execution.
4. Obtain explicit user approval for mutating work.
5. Execute only within the approved scope.
6. Run AroJudge **final** review against the original criteria and approved plan.
7. Report completion or request one bounded revision.

```mermaid
flowchart TD
    A[User Request] --> B[Aro: Scope and Acceptance Criteria]
    B --> C{Clear and Safe?}
    C -->|No| D[NEEDS_INPUT or Rejection]
    C -->|Yes| E[Choose Specialist]
    E --> F[Specialist: Execution Proposal]
    F --> G[AroJudge: Preflight]
    G --> H{Verdict}
    H -->|APPROVED| I{User Approval Required?}
    H -->|NEEDS_REVISION| J[Bounded Plan Revision]
    H -->|REJECTED| K[Stop and Explain]
    H -->|NEEDS_INPUT| D
    J --> F
    I -->|Yes| L[Ask for Approval]
    I -->|No| M[Execute Approved Scope]
    L --> N{Approved?}
    N -->|No| D
    N -->|Yes| M
    M --> O[Specialist Executes]
    O --> P[Collect Changes, Tests and Evidence]
    P --> Q[AroJudge: Final Review]
    Q --> R{Verdict}
    R -->|APPROVED| S[Report Completion]
    R -->|NEEDS_REVISION| T[Bounded Correction]
    R -->|REJECTED| K
    R -->|NEEDS_INPUT| D
    T --> O
```

The full operational contract is documented in [docs/approved-execution-flow.md](docs/approved-execution-flow.md).
