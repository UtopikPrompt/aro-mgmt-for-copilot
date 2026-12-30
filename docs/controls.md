# Aro user controls

Aro Management exposes its controls in the Aro activity-bar view, Command
Palette, and webview panels. Commands with the `Aro Management:` title are
available from the Command Palette.

## Control Center

**Aro Management: Open Control Center** opens the unified Aro Control Center.
It shows an operational dashboard with:

- Effective Routing Matrix enablement and scope
- Live model and provider inventory counts
- Routing, Judge, Agent, and Evolution summary counts
- Recent Routing and Judge activity
- Recommended next actions
- Inline routing toggle and inventory refresh controls

The dashboard also links to:

- Routing Matrix
- Routing Insights
- Routing Health
- Evolution
- Judge Metrics
- Diagnostics

The Control Center reuses the existing panel commands; it does not maintain a
second routing policy or routing decision implementation.

## Status bar health badge

The VS Code status bar reports conservative overall Aro health: **Healthy**,
**Degraded**, **Checking**, **Setup**, or **Unknown**. Its primary click action
opens Aro Control Center. The badge tooltip shows Copilot Chat, plugin support,
Routing Matrix, and model inventory evidence, and provides links to Aro Health,
Control Center, and inventory refresh. Model counts and live/fallback/stale/
rejected/unavailable inventory states remain available in the tooltip rather
than as the badge's primary meaning.

## Routing settings

The standard VS Code settings are:

- `aro-mgmt.routing.enabled` — defaults to `true`. It supplies routing
  enablement only when neither the Global nor Workspace model policy explicitly
  sets `enabled`.
- `aro-mgmt.routing.defaultScope` — defaults to `global`; accepts `global` or
  `workspace`. It selects the initial scope when Routing Matrix or Control
  Center opens the Matrix. A workspace without a writable Workspace policy
  falls back to Global.

An explicit `enabled` value in an existing Global or Workspace model policy
takes precedence over `aro-mgmt.routing.enabled`. The setting is a fallback,
not a duplicate copy of policy state. Existing policy migration and unknown
schema read-only behavior remain unchanged.

## Routing Matrix

**Aro Management: Open Routing Matrix** opens the model policy editor.
Use the scope selector to edit Global or Workspace state. Workspace policy
inherits Global enablement and eligibility unless explicitly overridden.
The Matrix presents one ranked candidate pool for every canonical task domain,
including the winning rank basis and live model costs. Routing enablement and
model enable/disable changes are staged until **Save** is used; **Reset**
discards the current draft.

The **Capabilities** section is deliberately separate from routing policy.
It groups models by provider and edits exact model-to-domain assignments.
Capability additions and removals save immediately, including removals for
saved models that are no longer present in live inventory.

**Aro Management: Toggle Routing Matrix** toggles the effective Global or
Workspace `enabled` value and writes only the existing model-policy state
location. It reports an error instead of overwriting unsupported policy
schemas.

## Routing Insights

**Aro Management: Open Routing Insights** shows model rankings, recent routing
results, feedback, and routing evidence. Its inventory and ranking state is
the existing routing observability implementation.

## Routing Health

**Aro Management: Open Routing Health** shows provider inventory, routing
availability, and recent health details. A disabled Routing Matrix directs
users back to Routing Matrix rather than maintaining a separate enablement
control.

## Evolution

**Aro Management: Open Evolution** opens the Evolution dashboard and request
repair workflows. The review-first dashboard has **Agents**, **Skills**, and
**Publishing** tabs. Approving a New or Update Agent or Skill asks for
**Workspace** or **User** on every attempt, with Workspace selected by default,
and writes the proposed definition to the corresponding VS Code customization
directory. Update replaces the matching definition. Review status is persisted
only after a successful write.

Proposal types are **New**, **Update**, and **Publication**. Legacy `Improve`
and `Optimization` values normalize to Update. Evidence is local and
aggregate; raw request content is transient and discarded. Agent proposals must
carry a reliable canonical task domain, which is installed as
`modelPolicyDomain`; Skills have no task domain. Publication remains review-only
and requires a manual preview followed by an explicit upstream submission.

See the authoritative [Aro Evolution lifecycle, privacy, and UX specification](aro-evolution-scopes-and-ux.md)
for the evidence fingerprint, storage, review, draft, and publication gates.
Where an older implementation surface differs, the specification is the target
contract rather than a claim that the surface is already implemented.

## Judge Metrics

**Aro Management: Open Judge Metrics** shows judge verdict summaries and
model-quality evidence. Use the panel's existing review and evidence controls;
it does not change routing policy.

## Diagnostics

**Aro Management: Open Diagnostics** shows extension, host, plugin, workspace,
and policy diagnostics. Use **Copy Diagnostics** for a text copy and
**Run Health Check** to refresh health results.

## Agents view controls

The Agents activity-bar view includes:

- **Control Center** in the view title and Operations section.
- **Routing Matrix**, **Routing Insights**, and **Refresh Agent Discovery**
  in the view title.
- **Agents**, **Marketplace**, **Models**, and **Operations** sections.
- Agent, Marketplace, and plugin item actions that open or refresh their
  corresponding existing panels and workflows.
