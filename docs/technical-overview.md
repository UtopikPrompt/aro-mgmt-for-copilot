# Aro Management Technical Overview

This document describes the management extension's behavior and boundaries.
For approval gates and orchestration steps, see
[Aro Execution Flow](approved-execution-flow.md). Aro's operational
instructions are maintained in [`agents/Aro.agent.md`](../agents/Aro.agent.md).

## Existing and newly appearing work

Execution plans and final reviews explicitly account for shared worktrees.
Unexpected staged, unstaged, untracked, or newly appearing edits can be manual
user changes or parallel-session changes and do not establish agent error.
Before continuing, workers re-inspect current status and diffs, reassess the
intended scope, and preserve all unrelated edits. They proceed only for
non-overlapping, unambiguous intended edits; otherwise they stop, identify the
affected files, and request only the smallest needed decision. The preflight
judge requires this in plans, and the quality judge verifies it against actual
diffs, side effects, and final state.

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
state. It refreshes asynchronously on activation, every 20 seconds, and after a
Model Settings inventory refresh, with a bounded 10-second check. A successful
snapshot is used for 60 seconds and includes `checkedAt`; failed or timed-out
refreshes preserve the previous successful snapshot. Periodic refreshes use the
same coalesced refresh path and stop with extension disposal. Policy lookup never
starts a live VS Code model selection: it consumes only a fresh snapshot and reports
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

Missing-agent recording reads, deduplicates, and writes the workspace store
inside one extension-scoped transaction queue. The state is reread inside the
queue, so concurrent requests cannot overwrite one another or both record the
same deduplication key. After recording, the structured result reports
`panelOpened` and `focusRequested`; opening or refreshing the panel is not an
acknowledgement that webview DOM focus completed.

Requests is a local workflow with explicit, click-gated outbound actions.
Generate preview sends only the strict saved-form allowlist to the selected
VS Code Chat model and shows a schema-validated local draft. Opening a draft
uses a browser URL with the same bounded fields; it never creates an issue
through the API. Marker search sends a read-only query for the exact
`<!-- aro-request: <opaque request id> -->` comment in the configured repository. It may
reuse an already-active GitHub login for convenience, with no requested OAuth
scopes and no persisted token.

Recording a request does not create or comment on an issue. Review, edit,
copy, suppress, and defer are local actions. The draft uses only bounded saved
fields, follows the Agent Request template field order, and carries the visible
request marker. Search candidates must contain that exact marker line and are
not linked automatically. A user may instead paste the exact canonical issue
URL; a direct GET supplies the canonical issue metadata before linkage. The
selected issue stores repository, number, URL, title, creator, marker, linkage
state, issue state, link method, last-checked/updated times, sync result, and a
sanitized error.

Required tools come from the local harness and agent definitions, can be
searched, and support explicit custom entries. Saved edits invalidate cached
searches and AI previews; selection revalidates the candidate against the latest
selected marker and reject stale results clearly. Linked issues refresh only on
an explicit user GET. Offline, authentication, rate-limit, and not-found
failures preserve the prior link and cached metadata while recording a concise
sync result and error. There is no polling, webhook, background refresh, or
GitHub write mutation.

The request record uses canonical camel-case fields and one `existingIssue`
object with the complete issue fields listed above; URL-only, number-only,
snake-case, duplicate-status, and other noncanonical shapes are not synthesized
or converted. Status values are exactly `review`, `edited`, `reviewed`,
`deferred`, `suppressed`, `routed`, `duplicate`, and `dismissed`; invalid
values are rejected. The current canonical store is
`{ schemaVersion: 2, records: [] }`, with optional quarantine data and retained
unknown fields. Earlier releases wrote a bare record array to the same canonical
Memento key, so that array (or any other object missing `schemaVersion`) is now
malformed rather than migrated. Future stores remain read-only. A malformed
store is never overwritten during recording: the tool opens Requests in a
minimal repair state and reports a blocked, actionable result.

Repair runs in the same serialized missing-agent transaction queue. After the
user chooses **Repair requests** and confirms a modal VS Code dialog, the
transaction rereads the latest state and compares it with the malformed snapshot
rendered in the panel. The canonical quarantine key is read first. An absent
backup is created there, an identical backup is reused, and a different backup
is preserved there while the raw value is written to an additional
collision-safe key with a timestamp, counter, and random component. The repair
then verifies that the live value still matches the snapshot before replacing
it with an empty schema-v2 envelope. Backup writes precede the live reset, and
a failed write or stale-state check leaves the live store in place. No records
are salvaged or interpreted, and no data is discarded. The structured repair
result identifies `repairStatus`, `backupAction`, and `backupKey`; the failed
tool request is not replayed. The panel remains open with
**Repaired. Retry the request.**

Unsaved form changes require an explicit discard confirmation before an action
can rerender the page.

Requests perform no automatic GitHub action. They never link, create, submit,
comment on, label, close, poll, webhook-refresh, or launch a browser automatically. Specialist/external
issue filing is a separately authorized future action. When separately
authorized, `Aro · GitHub Issues and Projects
Specialist` may be routed the approved payload and must target exactly
`UtopikPrompt/aro-agents-for-copilot`, deduplicate, and follow the user's
separate filing authorization.

![Routing Health view](images/health.png)
