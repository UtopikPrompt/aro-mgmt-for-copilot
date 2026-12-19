# Aro Management Technical Overview

This document describes the management extension's behavior and boundaries.
For approval gates and orchestration steps, see
[Aro Execution Flow](approved-execution-flow.md). Aro's operational
instructions are maintained in [`agents/Aro.agent.md`](../agents/Aro.agent.md).

## Extension components

The extension contributes the Aro dispatcher, separate Preflight and Quality
judges, and the Model Capability Researcher. Aro Agents for Copilot and Aro Skills for Copilot are
separate native Agent Plugins, not extension dependencies.

Aro Management provides read-only detection for plugin support and marketplace
registration. A concise Marketplace button is available in the Agents view for
adding the Aro Marketplace when needed. Marketplace registration detection checks
multiple sources: VS Code workspace settings (`chat.plugins.marketplaces`), project
settings (`.github/copilot/settings.json`), and extension global state after explicit
user confirmation. The detection normalizes both string references (e.g.,
`"UtopikPrompt/aro-marketplace"`) and object references (e.g.,
`{source: "github", repo: "aro-marketplace"}` or `{owner: "UtopikPrompt", repo: "aro-marketplace"}`).
If the marketplace is not detected via any source, the button prompts the user to add it;
upon confirmation, the extension records this in global state to avoid repeated prompts.
Aro Agents, Aro Skills, and the marketplace remain independently actionable and optional.
The extension cannot reliably inventory native plugins, so each stays Unknown until
explicitly confirmed. The marketplace uses the official VS Code deep link only after an
explicit button click and leaves trust/confirmation to VS Code/Copilot. It never
installs plugins or changes settings. Local and remote environments are independent.

The Management view groups its features as:

- **Agents:** inventory and classification.
- **Model Policy:** Routing Matrix and Model Capabilities.
- **Operations:** Routing Health and Routing Insights.

Diagnostics and health checks are available from the Command Palette.

## Agent inventory and classification

The inventory includes agents contributed by real VS Code extensions and agents
discovered from workspace `.github/agents` and user `~/.copilot/agents`
locations. Configured agents are distinguished from discovered agents.
Discovery and catalog metadata do not prove an agent is currently exposed to
the Copilot runtime; Aro routes only to workers exposed by the runtime.
`aroGetAgentCatalog` keeps its unfiltered, `ids`, and exact `name` response
contracts and also accepts one flexible exact `selector` matching a
runtime/file ID or the frontmatter display name.

Agent display groups are discovered from catalog data. Classification keeps a
human-readable display domain separate from `modelPolicyDomain`. Model-policy
domains must exactly match the canonical registry:

`General`, `Code`, `Infrastructure`, `Data`, `Security`, `Business`,
`Architecture`, `Research`, `Content`, `AI`, or `Orchestrator`.

Native Copilot plugin agents are discovered from `~/.copilot/installed-plugins/<marketplace>/<plugin>/com.github.copilot/agents/` and are labeled with:
- `sourceType`: "Copilot plugin"
- `marketplace`: The marketplace name (e.g., "aro-plugins")
- `plugin`: The plugin name from plugin.json manifest
- `providerDisplay`: Formatted as "<marketplace> · <plugin>" (e.g., "aro-plugins · aro-agents")
- `provenance`: "Copilot plugin (<marketplace>)" (e.g., "Copilot plugin (aro-plugins)")

For plugins from the `_direct` marketplace, the format is "_direct · <plugin>".

Workspace and user agents are read-only in the inventory. Provider-group
disablement is stored separately from individual agent preferences; restoring
the group reveals agents according to their saved individual settings. Aro
remains enabled. Hiding Aro from the inventory does not disable it.

![Aro Management agent inventory](images/inventory.png)

## Model policy and dispatch

### Policy inputs and candidates

Aro resolves model policy from the scoped task's canonical domain and
difficulty (`easy`, `standard`, or `complex`), not from the selected worker's
name or catalog alias. Each worker invocation must have a policy lookup before
dispatch. Composite work uses a separate lookup for each distinct domain and
difficulty.

Model identity is the exact `{vendor, id}` pair. Each policy lookup returns
only the highest-ranked eligible candidate and its `modelArgument` for the
subagent tool. Subsequent candidates are retrieved by repeating the lookup with
previously attempted identities in `excludeModels`; the response indicates
whether another candidate is available. Copilot-hosted models use their runtime
model ID; other providers use `vendor/id`.
For `customendpoint`, the provider name shown in Capabilities supplies the
middle segment: `customendpoint/<provider-name>/<model-id>`. Its **Edit name**
control changes both the provider label and the name used for agent routing.
Other provider labels are display-only, and their model arguments use
`vendor/id`.

### Routing Matrix scope

The Routing Matrix is on by default globally. Its Global default can be turned
on or off; Workspace can explicitly turn it on or off, or choose **Inherit
Global** to remove the override. Changes save immediately and preserve pools,
modes, model enablement, and capabilities, even if inventory is unavailable.
When off, the required policy lookup returns `disabled: true` without checking
inventory; Aro dispatches the same worker without a model parameter, using the
selected Chat model. Policy read and validation errors still block dispatch.

Routing Matrix cells are keyed by canonical domain and difficulty:

- A Workspace candidate list replaces the corresponding Global list.
- An unset Workspace cell inherits Global; candidate lists are not merged.
- An explicitly empty candidate list offers no candidates.
- A saved pool is explicit curation and limits the candidates in that cell.
- A saved pool's array order is the manual resolution rank. Move controls and
  drag-and-drop reorder exact `{vendor, id}` identities within that same
  domain/difficulty/scope; eligibility is checked after rank order and does not
  rewrite the pool.
- When Auto has no saved pool, candidates can be derived from matching Model
  Capabilities.
- Manual mode uses only its configured candidate list.

When eligible candidates exist, verified routing outcomes and confirmed
user rank preferences affect ordering. Comparable, task-matched benchmark
results can inform a default order when candidates share the same benchmark
basis. Incomparable results are not ranked. A downrank changes rank only; it
does not change eligibility.

### Enablement and capability eligibility

Detected models are enabled by default. Per-model disables make models
unavailable for new routing. A provider-group checkbox toggles the models
currently detected for that provider and persists their individual states;
newly detected models remain enabled by default. Workspace can disable
additional models but cannot re-enable models disabled Globally.

Capability declarations and enablement are independent. Auto recommendations
require an enabled model with an explicit matching capability declaration.
Missing declarations mean suitability is unknown; they do not imply General.
Capability edits do not toggle model enablement or rewrite explicit Routing
Matrix choices.

The extension stores an identity-only model inventory snapshot in workspace
state. It refreshes asynchronously on activation and after a Model Settings
inventory refresh, with a bounded one-second check. A successful snapshot is
used for 60 seconds and includes `checkedAt`; failed or timed-out refreshes
preserve the previous successful snapshot. Policy lookup never starts a live
VS Code model selection: it consumes only a fresh snapshot and reports
`inventoryStatus: cached-fresh`, `inventoryAgeMs`, and `inventoryCheckedAt`.
Missing, expired, or malformed snapshots report `unavailable` immediately. Use
**Refresh inventory** to update the view and the snapshot.
When no candidate is eligible, the policy result includes per-candidate
exclusion statuses, which remain distinct from unavailable inventory.

`customendpoint` models remain visible and use the provider name shown in
Capabilities for agent routing. An explicitly assigned model that policy
reports unavailable is terminal: Aro stops with the policy reason and does not
silently substitute another model.

### Dispatch parameter and runtime boundary

When policy returns an eligible candidate, Aro must pass its exact
`modelArgument` as the top-level `model` parameter on the subagent invocation.
Mentioning a model in the prompt does not apply the assignment. If the exposed
agent tool cannot accept the parameter, Aro must stop that dispatch rather than
call the worker without it.

An ordinary missing-policy or no-eligible-candidate result may omit `model` and
use the currently selected VS Code Chat model. A returned candidate or
requested parameter does not prove which model the runtime resolved. Aro must
not claim resolution without verified runtime evidence.

Automatic fallback is allowed after an explicit failed task-tool invocation
for an agent verified as side-effect-free: either tool-free (`tools: []`) or
read-only (only read/search tools, with instructions prohibiting execution,
edits, and further delegation). Aro may request and try each remaining
eligible candidate once without asking the user to approve already-listed
models. For other agents, fallback remains limited to typed failures proving
no tools ran. Never retry after a tool-capable worker action or an ambiguous
failure. Availability errors must not affect quality ranking.

The current Copilot task failure and hook events do not provide a verified
pre-start classification or resolved model identity for tool-capable agents.
Successive-candidate lookup is implemented; runtime fallback is safe for
verified side-effect-free agents but is not generally integrated for agents
that can perform writes or execute commands.
Workspace availability quarantine is a separate state mechanism: it accepts
only closed typed synthetic observations, quarantines after three failures
within 24 hours for one hour, and does not observe live worker failures.

## Model Capabilities

Models are grouped using detected provider metadata. Missing provider metadata
is shown under **Other / Unknown provider**, not inferred from the model name.
Provider display aliases are local labels keyed by stable vendor ID; they do
not change model identity. The extension does not read custom-provider
configuration or secrets to determine provider names.

### Research workflow

**Research all** starts an extension-managed run across every provider.
Each provider group also has a **Research** button for a provider-only run.
Provider scope is matched by stable model vendor ID; any display alias is
shown only for readability. Both actions use the currently selected VS Code
Chat model; this is not a dedicated per-agent model setting. Each batch
contains at most ten tuples. After a successful save, the controller verifies
coverage and ranking state before launching the next batch; incomplete batches
are retried up to three times. Resume and Stop commands are available if the
run is interrupted.

The researcher processes the detected model/domain/difficulty matrix—or only
the selected provider's matrix—through a resumable coverage ledger. A
provider-scoped run neither marks other providers' tuples as complete nor
counts them as unfinished. Researcher settings add guidance only and do not
change provider scope. It records
supported, unsupported, blocked, or unexamined coverage. Existing declarations
are preserved and rechecked; a declaration remains pending until its ranking
assessment is complete. New declarations require fetched official and
independent sources from distinct hosts supporting the exact tuple. A
benchmark rank is recorded only when the compared models share a
task-matched benchmark, version, metric, scale, and scoring direction.
Public model and benchmark registries may guide evidence discovery, but there
is no universal registry with standardized domain/difficulty ratings; those
labels remain task-specific and are never inferred from an overall leaderboard
rank.

Research updates do not change model enablement or explicit Routing Matrix
assignments. The researcher reports incomplete coverage rather than claiming a
complete audit when work remains blocked or unexamined. The run is marked
complete only when all current inventory tuples have reviewed coverage and all
declared tuples have reviewed rankings.

### Import and export

Provider-level JSON uses `format: "aro-model-capabilities"` and `version: 1`,
with a `provider` object, `domainTasks`, and `models`. Each model includes its
exact ID, display name, and capability tuples with domain task and difficulty.

Export includes all currently listed models for the provider, including
disabled models and empty capability lists. Import validates the schema,
provider and model identities, canonical domains, difficulties, and duplicates,
then shows a read-only preview. State changes only after **Apply import**.
Applying an import merges declarations; it does not remove existing
capabilities or change enablement, Routing Matrix assignments, Workspace
policy, or other settings. Dialog cancellation, invalid files, and preview
cancellation leave state unchanged.

## Routing outcomes and user feedback

The Routing Insights view summarizes verified outcome evidence and rank preferences.

![Routing Insights view](images/learning.png)

Verified routing outcomes and optional user-reported feedback are stored and
reviewed separately. Outcomes can inform the ordering of eligible policy
candidates. Feedback is user-reported context, not a model-quality verdict,
and does not affect Auto selection.

Feedback requires explicit opt-in and confirmation of model, domain, and
difficulty attribution; unverified fields remain unknown. No prompt, response,
or free-text reason is retained. Workspace feedback history is limited to a
rolling 100 records. The extension does not infer a runtime-resolved model from
the requested model.

## Missing-agent requests

When Aro returns a confirmed `NO_RIGHT_FIT`, the management extension can store
a bounded, privacy-safe request for post-work review. The Requests page and the
Routing Insights page show the sanitized task, attempted and searched workers,
reason, evidence, deduplication key, target repository, and privacy redactions.
Supported states are review, edited, reviewed, deferred, suppressed, routed,
existing-issue duplicate, and dismissed/no-action.

Recording a request does not create or comment on an issue. Review, edit,
suppress, and defer are local actions. An issue-filing route is opened only
after an explicit review action: if no existing issue URL is known, the UI
opens a sanitized GitHub issue form in the target repository; if an existing
issue URL is known, it opens that issue instead of creating a duplicate.
The issue is still not submitted by the extension.
The approved payload is meant to be routed to `Aro · GitHub Issues and Projects
Specialist`, which must target exactly
`UtopikPrompt/aro-agents-for-copilot` and deduplicate before filing.

![Routing Health view](images/health.png)
