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
locations. Configured agents are distinguished from discovered agents. On SSH
and other remote windows, discovery runs entirely in the active extension host:
paths are derived from that host's home, workspace, and extension
`globalStorage` location. Copilot Chat's remote
`globalStorage/.../agentPlugins/<sync>/<nonce>/.plugin/plugin.json` cache with
sibling `<nonce>/agents/*.agent.md`, the host `prompts` and sync-agent locations, and
`~/.copilot/installed-plugins` are merged with extension contributions. The
extension does not probe a local UI host or guess a desktop profile path when
the active extension host is remote.

Provider-shaped colon identifiers and legacy slash IDs are retained as exact
disk compatibility aliases. `VS Code Synced Data` remains the provider for
synced records. Canonical IDs, file IDs, filenames, and these disk aliases are
not claims of live runtime exposure. Ambiguity is reported only when an exact selector maps to
multiple discovered records; names and aliases are never fuzzy-matched.
Discovery and catalog metadata do not prove an agent is currently exposed to
the Copilot runtime; Aro routes only to workers exposed by the runtime.
`aroGetAgentCatalog` keeps its unfiltered, `ids`, and exact `name` response
contracts and also accepts one flexible exact `selector` matching a
disk/file ID or the frontmatter display name. Results add `diskAliases` and
retain legacy `runtimeId`, `providerQualifiedId`, and compatibility alias
fields for disk-derived identifiers. `runtimeExposed` and
`runtimeExposureEvidence` are separate attestation metadata. No verified live
agent inventory API is currently available, so disk discovery reports
`runtimeExposed: false` and `runtimeExposureEvidence: null`. Those values are
informational gaps, not evidence of runtime absence; Aro independently
determines exposure, and preparation does not require either field to be true
for the exact exposed candidate supplied by Aro. Full results report a
content version plus `deploymentSkew` when
the same canonical ID has multiple discovered versions. A missing canonical
extension/source artifact is not treated as proof that a qualified runtime
record is absent. Opaque `vscode-agent-*` IDs are blocked unless a future
verified live inventory API supplies an exact, unique ID/name attestation.
Dispatch currently accepts no unverified attestation field and does not persist
blocked opaque requests.

The manifest intentionally does not force `extensionKind: workspace`: the
implementation already uses a host-aware discovery abstraction and follows the
extension host selected by VS Code. This keeps existing UI-capable behavior
while ensuring remote discovery is not replaced by local-UI fallback.

Agent display groups are discovered from catalog data. Classification keeps a
human-readable display domain separate from `modelPolicyDomain`. Model-policy
domains must exactly match the canonical registry:

`General`, `Code`, `Infrastructure`, `Data`, `Security`, `Business`,
`Architecture`, `Research`, `Content`, `AI`, or `Orchestrator`.
Classifications are versioned records with a status, method, provenance,
confidence/evidence, and source/classifier fingerprints. Legacy canonical
catalog domains without provenance migrate as human-verified. An exact
frontmatter declaration is declared-verified; an explicit human override has
highest precedence and remains active until cleared.

Unknown agents may be classified by the configured model after discovery and
catalog changes. Model results are accepted only as strict JSON, with exactly
one canonical domain, confidence at least 0.85, and a margin of at least 0.15.
Other results remain unknown/ambiguous or needs-review and are never used for
dispatch policy. They remain available as candidate diagnostics during
dispatch preparation. Per-agent work is serialized and the same source and
classifier fingerprints are not retried implicitly except after a successful
live model-inventory refresh. That refresh automatically retries eligible
unknown, needs-review, and ambiguous records and persists safe classifications
that meet both thresholds; it never uses configured models as live-inventory
fallback when selection fails. Failures can also be retried explicitly or by
changing either fingerprint. Safe automatic applications notify the user that
the domain was applied and offer an optional Override action, while unsafe or
ambiguous results remain blocked. Inventory failures are reported as errors
with a Refresh inventory action; the classification notification opens and
refreshes the Routing Matrix, while inventory-facing panels refresh directly.
Eligible classification records retry after a successful refresh. A successful
refresh clears the error state and retries classification;
configured or saved model identities remain editable during failure but are
never treated as live/routable success. The
Classification view exposes status, confidence, reason, method, fingerprints,
timestamps, retry, clear, and canonical override controls; no review or approval
step is required for an accepted automatic classification.

Dispatch preparation keeps candidate classification and `modelPolicyDomain` as
diagnostics. Verification status, unknown values, and candidate-domain
mismatches do not block preparation; the canonical task `domain` supplied to
prepare controls model policy and never falls back to General.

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
inventory refresh. Each generation calls `vscode.lm.selectChatModels()` without
a vendor scope so all exposed vendors participate. At 10 seconds, current
waiters receive a `pending` / `PENDING_LATE_ALLOWED` result instead of an error:
the single active host promise remains joined by later refreshes, and a late
success may still normalize and write the raw identity-only snapshot through
the serialized write queue, with current-generation guards before and after the
write. The runtime policy does not treat the previous snapshot as fresh while
that generation remains active or pending-late-allowed; inventory UI can show
the separately read saved/last snapshot. A successful raw snapshot is used for
60 seconds and includes `checkedAt`, including after extension restart. Legacy
write envelopes are accepted for migration only when their contained snapshot
passes the normal snapshot/freshness validation; the envelope marker and
in-memory terminal generation do not establish success. An actual host
rejection, including rejection after the pending transition, becomes terminal
and unavailable. Failed refreshes preserve the previous successful snapshot.
Policy lookup never starts a live VS
Code model selection: it consumes only a fresh snapshot and reports
`inventoryStatus: cached-fresh`, `inventoryAgeMs`, and `inventoryCheckedAt`.
Missing, expired, or malformed snapshots report `unavailable` immediately.
Pending inventory is diagnostic, not an error or timeout terminal state, and
actual rejection is reported separately as rejected/unavailable. Configured
identities may remain visible and editable, but while pending or unavailable
they are routing candidates only through the bounded configured-unverified
policy path; they are never described as live inventory matches. If live
inventory is pending or unavailable, an effective explicit matrix cell is
authoritative: a nonempty cell uses only its configured entries, and an explicit
empty cell yields none. Only a truly absent cell may derive exact
domain+difficulty capability candidates. A rejection remains an error with a
retry action, while a successful late or explicit refresh clears the pending or
rejected state and restores ordinary live matching.
When no candidate is eligible, the policy result includes per-candidate
exclusion statuses, which remain distinct from unavailable inventory.
The management UI presents four independent dimensions rather than collapsing
them into a blanket “not verified” label: accepted/pending/rejected live
inventory, enabled/disabled policy state, modeled candidate eligibility, and
historical execution evidence. An inventory rejection therefore does not make
an otherwise eligible configured or capability-derived fallback unroutable.
Likewise, an explicitly absent candidate pool is different from a pool whose
candidates are disabled or otherwise excluded. “Execution-proven” means an
outcome recorded a model identity during execution; it does not mean that the
identity appears in the current live inventory. Health, Routing Insights,
Routing Matrix, conflict notices, and Model Capabilities use those dimensions
consistently and retain the selected-Chat host route as a distinct no-model
fallback.

`customendpoint` models remain visible and use the provider name shown in
Capabilities for agent routing. Unavailable live inventory can still use an
exact configured-matrix or capability-matrix `modelArgument` as degraded and
unverified; selected Chat omission applies only when no modeled candidate
exists. An explicitly assigned live candidate failure remains terminal only
when a fresh live assignment was actually verified.

### Deterministic dispatch coordination

`aroPrepareDispatch` is the only ordinary Aro gateway for policy, exact catalog,
and tool-coverage resolution. Its normalized input tuple creates a stable
request ID. Exact repeats return the saved result; a reused `dispatchKey` with
different input blocks as a conflict. The coordinator does not classify the
task, select a specialist, or infer runtime exposure. Aro supplies a currently
exposed candidate and remains responsible for that evidence.

Preparation reuses the existing Routing Matrix resolver, exact discovered-agent
catalog, and `evaluateAgentRouteTools` matcher. The matcher accepts exact tools,
valid `family/*` declarations, and `*`; an explicit `tools: []` is tool-free and
`null` is unknown. Missing or ambiguous identity, exact-name mismatch, unknown
tool declarations, and uncovered required tools block. Candidate classification
is diagnostic only and its verification status or domain mismatch does not
block. Runtime exposure is never implied by catalog output.

The result is `ready` with exactly one of `modelArgument` or
`modelOmissionReason`, plus canonical policy, catalog, tool-coverage, and
attribution evidence. A ready result is a hard transition: Aro must immediately
invoke the exact selected worker or Judge as its next action with the prepared
context. No interim `NO_RIGHT_FIT`, mode validation, catalog exposure
interpretation, package reading, shell command, completion, substitute Judge, or
domain work is permitted before that invocation. Preflight and final phases do
not turn an assigned route into a stop. Any ready result with `modelArgument` is
dispatchable with that exact value regardless of selection mode; provenance and
degraded labels are reporting-only after dispatch. Disabled matrices and ordinary no-eligible inventory may
return a ready result with their existing omission reasons. Enabled policy with
pending, rejected, stale, malformed, or missing live inventory is also
`ready` when a fallback candidate qualifies. For each requested/lower
difficulty, Workspace replacement or Global inheritance determines the
effective explicit cell. A nonempty explicit cell never receives derived
additions; an explicit `[]` contributes none and fallback continues lower. A
truly absent property derives candidates only from exact domain+difficulty
capability declarations, followed by normalization, enablement, quarantine,
exclusion, and preference/ranking. An explicit configured result returns the
exact persisted `modelArgument` as `configured-unverified` /
`liveInventoryUnavailable`, with `selectionMatrixApplied: true` and
`selectionMode: configured-matrix`. An absent-cell capability result returns the
exact canonical `modelArgument` as `configured-unverified` /
`liveInventoryUnavailable-exactCapability`, with `selectionMatrixApplied: false`
and `selectionMode: capability-matrix`. Capability-matrix is a valid
capability-derived degraded selection, not a preparation failure. Both set
requested/resolved verification false. Judge destinations and `reviewPhase`
are phase metadata only and do not invalidate preparation readiness or the
exact model assignment. If no modeled candidate exists and no configured or
capability-derived candidate qualifies anywhere, the existing
`inventory-unavailable-selected-chat` omission remains. Policy resolver failures
still block.

`aroCompleteDispatch` is discriminated by `type: "routing"` or
`type: "judge"`. A request ID must already have a ready preparation, and the
corresponding worker or Judge invocation must actually have returned. Completion
is forbidden before that return; callers cannot supply model identity or
fabricate worker findings. The coordinator enriches existing canonical
Routing History, Judge Context, and workspace/global Judge Verdict stores from
the saved preparation. Dedupe identity is request ID, type, and review phase:
an exact repeat is recorded as a duplicate, while conflicting data is blocked.
When preparation omitted a model, completion does not synthesize requested or
resolved model identity from policy history or configured data. For configured
fallback it persists the requested model id, vendor, and canonical argument,
but never a `requestedModelVerifiedId`, resolved identity, or true verification
flag. The legacy recording tools remain registered and retain their existing
contracts.

The legacy `aroEvaluateAgentRouteTools` tool also remains registered for direct
diagnostics, but Aro's thin prompt does not choreograph it separately.

When preparation returns an eligible candidate, Aro must pass its exact
`modelArgument` as the top-level `model` parameter on the subagent invocation.
Mentioning a model in the prompt does not apply the assignment. If the exposed
agent tool cannot accept the parameter, Aro must stop that dispatch rather than
call the worker without it.

An ordinary missing-policy or no-eligible-candidate result may omit `model` and
use the currently selected VS Code Chat model. A returned candidate or
requested parameter does not prove which model the runtime resolved. Aro must
not claim resolution without verified runtime evidence. Inventory degradation
is transparently labeled as a selected-Chat fallback and not as exact
domain/difficulty routing. On SSH or another remote window, omitted `model`
delegates to the selected Chat model of the active remote extension host; there
is no fallback probe against a local UI host.

Automatic model fallback is allowed only after a typed host pre-start failure
that explicitly proves no worker tools ran. Aro supplies every attempted exact
vendor/id in `excludeModels` and may try the next prepared candidate. Never
retry after a tool-capable worker action or an ambiguous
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

In this view, “execution-proven” is deliberately not interchangeable with
“live-verified.” Historical resolved identity can inform learning while the
current inventory remains pending or rejected. Pending and rejected inventory
states can still show a separately eligible configured fallback; a disabled
model or an absent modeled candidate is reported as a distinct exclusion.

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

The Requests page can also create a request directly with **Create a local
request**. **Save locally** persists it in the workspace with a clear local
status and opens the existing review/edit flow. Local creation never opens,
creates, or submits a GitHub issue. Opening a GitHub draft remains a separate
action available only after review.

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

## End-to-end test strategy

Status: **planned for future implementation.** This section adds no harness,
dependency, script, test code, or CI job. Docker is unavailable and is neither
used nor required. Local reproduction uses a VS Code Extension Development Host
on Windows; CI uses native Linux runners under Xvfb.

Current baseline:

- `npm test` runs `node --test test/*.test.mjs` (CI job `test`, `ubuntu-latest`,
  Node 22). The VS Code task **Aro Management: Test** runs the same command.
- `npm run lint` runs `node scripts/validate.mjs`, which also checks the
  Extension Host launch configuration.
- **Debug Aro Management Extension** (F5, `.vscode/launch.json`) starts an
  Extension Development Host with `--disable-extension=UtopikPrompt.agent-roster-for-copilot-chat`.
  Any future E2E launch must keep that argument. F5 uses the developer's normal
  profile and is not E2E evidence.

Names marked *proposed* below do not exist yet.

### 1. Goal and scope

Show, inside an extension host, that the contributed feature families work
together against deterministic fixtures, with no effect on real GitHub services,
Marketplace, user settings, or live models, and leave reviewable evidence for
each run.

Non-goals: live model quality, benchmark accuracy, live GitHub writes, and
real Marketplace installs.

### 2. Environment isolation

Each run creates a fresh temporary root (*proposed* layout):

- `profile/`: `--user-data-dir`. Holds the host's `globalState` and
  `workspaceState`.
- `extensions/`: `--extensions-dir`. Contains only the extension under test; the
  legacy extension is absent.
- `workspace/`: fixture folder opened as the workspace, with `.github/agents`
  and `.github/copilot/settings.json` fixtures.
- `home/`: `HOME`/`USERPROFILE` (and `XDG_*` on Linux) so that
  `~/.copilot/agents` and `~/.copilot/installed-plugins` resolve inside the tree.
- `evidence/<run-id>/`: outputs (section 6).

Rules:

- The normal VS Code profile is never opened. The run fails if the user-data
  directory resolves to the developer's default profile.
- Assertions use only the temporary `globalState` and `workspaceState`. No test
  reads or writes the developer's real stores.
- Temporary roots are removed after a passing run; failing runs keep them for
  diagnosis, with paths recorded as `<tmp>` in evidence.

### 3. Test layers

| Layer | Runner | Scope | Where it runs |
| --- | --- | --- | --- |
| Unit | `node --test test/*.test.mjs` (existing) | Pure modules and handlers; `vscode` API mocked in each test | Windows and Linux CI today |
| Integration and contracts | Same runner plus `scripts/validate.mjs` (existing) | `package.json` contributions versus code registrations, agent definitions, launch configuration | Windows and Linux CI today, no host |
| Extension-host E2E (*proposed* `test/e2e/`) | Runner entry to be chosen (section 10) | Activation, registrations, commands, LM tools, views, webviews, and workflows in a real host | Windows locally; Linux CI under `xvfb-run -a` |

No runner is selected here. `@vscode/test-electron` is a common wrapper, but it
is not a current dependency and needs separate approval.

### 4. Feature families

Surfaces are taken from `package.json` (`contributes`, `activationEvents`) and
`src/extension.js`. Current counts: 21 commands, 12 language model tools, and 4
chat agents.

| Family | Surfaces | E2E assertions (*proposed*) |
| --- | --- | --- |
| Routing | `aroGetModelPolicy`, `aroSetModelPreference`, `aroRecordModelAvailabilityObservation`; Routing Matrix global and workspace controls; Routing Health | Eligible result carries the exact `modelArgument`; unavailable live inventory can still use an exact configured-matrix or capability-matrix `modelArgument` as degraded/unverified, and selected Chat omission applies only when no modeled candidate exists; an explicitly assigned live candidate failure is terminal only after a fresh live assignment was verified; matrix off returns `disabled: true` without inventory |
| Catalog | `aroGetAgentCatalog` (unfiltered, `ids`, `name`, `selector`), `aroUpdateAgentCatalog`, Agents tree (`aro-mgmt.agentManagement`), `openAgentCatalog`, `openAgentInventory` | Workspace and user agents are read-only; group disablement keeps individual preferences |
| Capabilities | Model Capabilities panel; `aro-model-capabilities` v1 import and export; `researchModelCapabilities`, `resumeModelCapabilityResearch`, `stopModelCapabilityResearch`; `aroGetModelCapabilityResearchContext`, `aroApplyModelCapabilityResearch` | Import preview changes nothing; cancel leaves state unchanged; research reads only mocked sources |
| Settings | `openModelSettings`, `openModelCapabilityResearcherSettings`; `aroMgmt.agentDisabled.*` `when` clauses; Routing Matrix settings | Changes persist only in the temporary profile; disabling one chat agent leaves Aro enabled |
| UI | Agents tree; webview panels (Requests, Routing Health, Routing Insights, Judge Metrics, Model Learning); Marketplace button | Views register; rows render; webview messages dispatch only to known handlers |
| Commands | All 21 `contributes.commands` entries | Every contributed ID is registered in the host; each runs or has a recorded skip reason |
| LM tools | All 12 `contributes.languageModelTools` entries | Manifest names equal registered names; each returns a JSON text envelope |
| Chat agents | Aro, Preflight Judge, Quality Judge, Model Capability Researcher (`contributes.chatAgents`) | Each agent's `when` clause hides only its target |
| Diagnostics | `openDiagnostics`, `runHealthCheck`, `copyDiagnostics`; `collectDiagnostics` | Report lists required extensions and workspace folders; copy uses a clipboard stub; no secrets |
| Judge and Metrics | `aroBeginJudgeContext`, `aroRecordJudgeVerdict`, `openJudgeMetrics`, `openModelLearning`, `aroRecordRoutingOutcome`, `aroRecordUserFeedback`, `aroRecordMissingAgentRequest` | One verdict per context; feedback retains no free text; missing-agent records deduplicate |
| External-service mocks | GitHub REST reads, `vscode.env.openExternal`, plugin deep links, Chat model inventory, research sources | Section 8 |

### 5. Scenario registry fixture

*Proposed* single source: `test/e2e/fixtures/scenarios.json`. Each entry has:

- `id`: stable and unique, for example `routing.policy.matrix-off`.
- `family`, `layer`, and `platforms` (`windows-local`, `linux-xvfb-ci`).
- `preconditions`: workspace fixture, profile seed, inventory snapshot, and mock responses.
- `steps`: a command ID, LM tool name, or webview message.
- `expected`: state assertions, envelope fields, and evidence files.
- `mocks`: allowlisted services used by the scenario.
- `status`: `planned` or `active`.

A coverage check (*proposed*) compares the registry with `package.json`. Every
contributed command, LM tool, and chat agent must map to at least one scenario
or to a declared `not-applicable` reason. Duplicate IDs and unknown families
fail the check.

### 6. Evidence format

Per run, under `evidence/<run-id>/` (*proposed*):

- `manifest.json`: run ID, UTC start and end, registry version, extension
  version from `package.json`, commit and dirty flag (HEAD plus local changes;
  do not imply the commit alone reproduces a dirty checkout), OS, VS Code and
  Node versions, platform tag, isolation roots as `<tmp>`-relative paths, mock
  request counts, and the denied-operation count.
- `results/<scenario-id>.json`: each assertion with expected and actual values,
  timings, and redacted log excerpts. Status is `PASS`, `FAIL`, or `SKIPPED`
  with a reason.
- `summary.md`: human-readable table of the same results.
- Screenshots only on failure, optional.

Redact tokens, raw prompts and responses, and absolute user paths. The evidence
directory is git-ignored and uploaded as a CI artifact on failure.

### 7. Local reproduction

**Windows (local, no Docker, no Xvfb)**

1. `npm ci`
2. `npm test` and `npm run lint`: baseline, no host required.
3. *Proposed:* `npm run test:e2e`, which launches an isolated Extension
   Development Host with the section 2 layout and writes evidence.

**Linux CI (native runner, no Docker)**

- *Proposed* separate job on `ubuntu-latest` with Node 22 (matching `ci.yml`).
  Install the Electron runtime libraries required by the selected VS Code
  download, plus `xvfb` and `xauth`.
- Run `xvfb-run -a npm run test:e2e`.
- Keep the existing `test` and `lint` jobs unchanged so unit failures remain fast.
- Upload `evidence/` on failure.

### 8. External mutation deny policy and network mock policy

**Deny policy (default deny; any violation fails the run)**

- No GitHub write method (POST, PUT, PATCH, DELETE) to any host. No issue
  creation, comment, label, or close.
- `vscode.env.openExternal` is replaced by a recorder. Tests assert URL shape
  only (GitHub draft URL, `vscode://chat-plugin/install` deep link). No browser
  is launched.
- No Marketplace or plugin installation, and no writes to real user or
  workspace settings outside the temporary roots.
- No credential-store or keyring access. GitHub sessions are fake.
- `vscode.lm.selectChatModels` is replaced by fixture inventory. No prompt
  reaches a real model.
- No child processes except the VS Code host and Xvfb.
- Filesystem writes are allowed only under the temporary roots. The default
  user-data directory is snapshotted (file list and mtimes, not contents)
  before and after the run.

**Network mock policy**

- Serve fixtures from `127.0.0.1` on an ephemeral port. Allowlist localhost
  only.
- Cover GitHub REST reads (issue by number, exact marker search) and research
  source hosts with hand-authored, sanitized fixtures. Do not record against live
  services in CI.
- Model the documented sync states as fixtures: authentication failure, rate
  limit, offline, and not found.
- An unmatched request fails the scenario and records the URL in evidence.
- Routing the extension's GitHub and research calls through the mock needs an
  injectable base URL. Confirm whether such a seam exists before relying on it;
  adding one is a separate production change.

### 9. Minimal first slice (*proposed*)

Single scenario on Windows and Linux Xvfb, no new dependency if the runner
choice allows it:

1. Launch the host with the section 2 isolation.
2. Activate the extension and assert the 21 contributed command IDs and 12 LM
   tool names are registered and match `package.json`.
3. Call `aroGetModelPolicy` against a fixture inventory snapshot; assert one
   eligible candidate with its `modelArgument`.
4. Assert zero denied operations and zero unmatched requests.
5. Write `manifest.json` and `summary.md`.

### 10. Implementation backlog (later, each item separately approved)

1. Choose the runner and approve any dependency (for example
   `@vscode/test-electron`).
2. Build the `test/e2e/` harness: isolation helper and evidence writer.
3. Add the scenario registry and coverage check; decide whether it joins
   `npm run lint`.
4. Add injectable base-URL seams for GitHub and research fetches, if missing.
5. Add network and filesystem guards.
6. Create fixtures: workspace, inventory snapshot, profile seeds, sanitized mock
   responses.
7. Expand by family in this order: registration parity, routing, catalog,
   capabilities, settings, UI, diagnostics, Judge and Metrics, missing-agent
   requests.
8. Add the Linux `e2e` CI job with `xvfb-run -a`, evidence upload on failure,
   and a git-ignore entry for `evidence/`.
9. Document `npm run test:e2e` in the README once it exists.

### 11. Acceptance criteria

- The first slice (section 9) passes locally on Windows and in the Linux CI job
  under Xvfb, with no Docker.
- The real default profile is unchanged after the run, per the snapshot.
- Zero denied mutations and zero unmatched external requests. Any violation
  fails the run.
- Every contributed command, LM tool, and chat agent maps to a scenario or a
  declared `not-applicable` reason.
- `manifest.json` records the commit, dirty flag, versions, and platform, and
  contains no secrets, raw prompts, or absolute user paths.
- Re-running with the same registry and fixtures gives the same per-scenario
  outcomes.
- `npm test` and `npm run lint` keep their current commands and pass.
