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
- **Aro Management: Open Model Capabilities** - Enables/disables provider-grouped models, manages independent per-model domain and difficulty declarations used to filter Auto recommendations, and imports/exports provider-level capability JSON.
- **Research missing capability declarations** - The **Research missing declarations** button on the Model Capabilities page starts the exact `@Model Capability Researcher` Chat agent directly. It skips every existing model/vendor/domain/difficulty declaration before researching and adds only evidence-backed undeclared combinations; when there are none, it reports that without searching or applying. **Researcher settings** lets you configure additional research scope. Research uses the currently selected VS Code Chat model; this is not a dedicated per-agent model setting.
- **Aro Management: Open Routing Matrix** - Opens the separate canonical task-domain × difficulty matrix. Each cell stores an ordered list of exact `{vendor, id}` candidates; Workspace lists replace Global lists for that cell, and unset Workspace cells inherit Global without merging.
- **Aro Management: Open Routing Health** - Shows routing outcome totals and recent worker outcomes; available from the Command Palette and Operations tree.
- **Aro Management: Open Model Learning** - Shows verified routing outcomes separately from optional user-reported feedback, which can be reviewed, marked ignored/misattributed, restored, or cleared.

The **Management** view in the **Aro Management** Activity Bar container provides the native tree hierarchy **Agents → Inventory**, **Model Policy → Routing Matrix / Model Capabilities**, and **Operations → Routing Health / Model Learning**. Inventory includes agent classification/display settings and Aro's opt-in visibility setting. The classifier assigns a human-readable display `domain` separately from `modelPolicyDomain`; the latter must exactly match one of `General`, `Code`, `Infrastructure`, `Data`, `Security`, `Business`, `Architecture`, `Research`, `Content`, `AI`, or `Orchestrator` and is the only catalog field used for model-policy matching. Aliases and case variations are rejected. Routing Matrix rows show active canonical domains used by agents or already present in assignments, modes, or capability declarations, rather than every possible taxonomy value. The tree reuses existing webviews and commands; diagnostics remain commands. Inventory lists Aro Management and Aro Agents contributions plus external agents found in workspace `.github/agents` folders and the user's `~/.copilot/agents` folder. Groups are discovered from catalog data rather than hardcoded filename prefixes. Provider-group headings have an **Enable group** checkbox that applies a separately persisted group-level disable override without changing individual agent preferences; re-enabling the group restores each agent's saved individual state. Agent checkboxes show effective enablement while a group is disabled. **Aro** remains always enabled, including when its provider group is disabled. Workspace and user agents and their groups are read-only. Agent routing uses Copilot `description`, tools, and available subagent state. **Aro** is hidden from Inventory by default and can be revealed in its display settings; this visibility setting does not disable Aro.

Agent rows distinguish **Aro Management / Aro Agents configured** entries from **workspace/user discovered** entries. The panel does not claim that a discovered agent is currently active in Copilot or that a configured model is resolved at runtime. Model settings are policy preferences; runtime availability and resolution must be verified by Copilot.

Chat inventory and Model Capabilities describe Chat availability and declared suitability; they do not prove that the default provider can route a model to an agent. Routing Matrix cells preserve user-ordered candidate alternatives using exact `{vendor, id}` identity. Legacy single-model assignments normalize to one-item lists in memory; reads do not write settings, and explicit Global or Workspace settings saves persist list form. In Auto mode, every eligible declared-capability candidate is visible in the cell's ordered list: configured candidates take priority, followed by remaining Auto-ranked candidates with duplicates removed. The complete effective list is returned to policy consumers. Manual mode uses only its configured candidate list. `customendpoint` models remain visible and assignable in Chat policy settings, but are excluded from Auto recommendations for agent delegation. An explicit `customendpoint` assignment is preserved and terminally reported as unavailable for delegation; Aro must stop with the policy reason rather than omit the model or substitute another one. Ordinary missing-policy or no-candidate results may omit the model and use the currently selected Chat model.

Workspace-scoped model availability state is separate from quality/routing outcome history. The state-transition contract accepts only a closed typed synthetic availability-failure observation or a verified success naming the exact resolved `{vendor, id}`; it stores no free-form text. Three confirmed synthetic availability failures in a rolling 24-hour window quarantine a model for one hour. Quarantined models remain visible/configured but are excluded from active policy candidate results. After expiry, the host contract permits a single in-process probe claim per candidate; a verified success clears its quarantine/history and a subsequent typed failure can quarantine it again. This is state handling only: no live failure detection is connected, no free-form agent error feeds quarantine, and quality-learning/routing outcomes are not used as availability failures.

Ordered alternatives are policy data, not evidence that VS Code can safely retry a worker invocation. Automatic runtime retry integration remains blocked until the host exposes verified typed failure and resolved-model identity signals; Aro must not automatically retry on natural-language errors or claim that a requested model was resolved.

**Model Capabilities** groups detected models by Copilot provider metadata; missing provider metadata is shown under **Other / Unknown provider**, never inferred from a model name. Copilot exposes a stable vendor ID but no provider display-name field, so Aro Management lets users set a friendly name from each known provider group's header. These aliases are trimmed, validated, stored in `context.globalState` by vendor ID, and affect only the group heading; the stable vendor ID remains visible in the group details and is still used for model identity and routing. Without an override, `customendpoint` displays as **Custom Endpoint** and other providers display their vendor ID. Aro does not read custom-provider configuration or secrets to determine display names.

Each provider group with known provider metadata offers **Edit name**, **Export JSON**, and **Import JSON**. Export includes every currently listed model for that provider, whether enabled or disabled, exact provider/model IDs and displayed names, empty capability lists where none are declared, and the current capability-domain choices. The JSON `provider.id` remains the stable vendor ID and `provider.name` contains the current display name. Import validates the versioned `aro-model-capabilities` schema and stable provider ID, model identities, domains, difficulties, and duplicates; `provider.name` is informational display metadata and may differ from the current local alias. Imported capabilities use the current inventory's canonical vendor ID. Import then displays a read-only preview. Nothing changes until **Apply import** is selected; imports merge declarations and do not remove existing capabilities. Import/export changes only the global Model Capabilities declarations, never enablement, Routing Matrix assignments, Workspace policy, or other settings. Dialog cancellation, invalid files, and preview cancellation leave state unchanged. Capabilities referenced by Routing Matrix assignments are not removed by this merge-only import.

The **Model Capability Researcher** is an on-demand chat agent for online research that fills missing declarations only. It reads the exact model inventory and existing declarations first, skips every existing model/vendor/domain/difficulty combination before searching, and searches only undeclared combinations. If none are missing, it reports that without searching or applying. It adds a declaration only after fetching both official and independent public sources from distinct hosts that support the exact model/vendor/domain/difficulty combination. Its settings page stores additional research scope and launches the same Chat agent with the currently selected VS Code Chat model; this is not a dedicated per-agent model setting, and the agent's fixed evidence and safety requirements remain in force. Its apply tool validates model IDs and canonical policy values, appends additions without overwriting existing declarations, and never changes model enablement or Routing Matrix assignments. It does not claim unsupported capabilities; unavailable search, fetch, or evidence means no update. Every applied declaration is returned with its evidence summary and source URLs in the chat result.

The JSON document uses `format: "aro-model-capabilities"` and `version: 1`, with `provider: { "id", "name" }`, a `domainTasks` list, and a `models` list. Each model has its exact `id` and `name`, and `capabilities` entries contain a `domainTask` plus `difficulties` using `Easy`, `Standard`, or `Complex`.

All detected models are Enabled by default; only explicit per-model disables make them unavailable for new routing. A provider-group checkbox toggles all models currently detected for that provider and persists through their individual enablement entries; it does not save a provider-wide rule, so newly detected models remain enabled by default. Individual model toggles remain available. Workspace inherits Global enablement unless it explicitly disables additional models, and cannot re-enable a model disabled Globally. Disabled models are excluded from new matrix choices and automatic resolution, without substitution. Existing Routing Matrix assignments are preserved and clearly marked disabled/unavailable until explicitly changed or cleared. Capability declarations are independent of enablement: an empty declaration set is unknown, not General; Auto recommendations use only enabled models with declared capabilities, with verified learning applied within those candidates. Capability edits never toggle enablement or rewrite explicit Routing Matrix choices. Inventory loading failures and empty inventories are shown clearly and never imply permission.

After a result, Aro offers an optional feedback submission. It records only the user's selected category and their explicit confirmation, correction, or unknown status for model, domain, and difficulty. It is stored locally in workspace state, separately from routing outcomes; it is user-reported context for review, not a model-quality verdict, and does not affect Auto selection. No reliable per-invocation resolved-result ID is available, so Aro must not infer the runtime-resolved model from a requested model or policy; mark the applied model unknown when it cannot be confirmed. No prompt, response, or free-text reason is retained. Model Learning lets users mark a report ignored/misattributed, restore it, or permanently clear an individual report.

The feedback tool independently asks for explicit confirmation in a modal Save/Cancel prompt before writing anything. Cancelling, dismissing the prompt, or running without the consent UI available leaves feedback unchanged. Ignored/misattributed reports are retained only while they remain in the configured rolling 100-record workspace feedback history; this is not an unlimited audit log.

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
