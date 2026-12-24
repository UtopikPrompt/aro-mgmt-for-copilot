# Model routing

- **Audience:** Maintainers, Aro callers, and routing reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current behavior with a documented implementation gap.
- **Source of truth:** `src/agentManager.js`, `src/extension.js`, and the [Approved execution flow](../approved-execution-flow.md#4-model-and-worker-routing).
- **Related links:** [Technical overview](../technical-overview.md), [Agent inventory](../agents/agent-inventory-and-classification.md), [Runtime state](../architecture/runtime-contracts-and-state.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Decision table

| Condition | Current/Contract decision | Result |
| --- | --- | --- |
| Routing Matrix globally off or workspace explicitly off | **Contract**: do no live inventory check | `ready` with `disabled:true`; omit `model`, use selected Chat |
| Policy read or validation fails | **Current**: block | Resolver error; no dispatch |
| Fresh live inventory has an eligible exact candidate | **Current**: rank and select from allowed pool | Exact `modelArgument`, live match |
| Inventory unavailable but effective cell is explicit and nonempty | **Current**: use only exact configured entries if eligible | `configured-unverified`; `selectionMatrixApplied:true` |
| Inventory unavailable, cell absent, and exact capability candidate exists | **Current**: derive exact domain+difficulty candidates | `configured-unverified/liveInventoryUnavailable-exactCapability` |
| Explicit cell is `[]` | **Current**: contribute no candidate; lower-difficulty fallback may continue | Distinguish no pool from disabled/excluded candidates |
| No configured or capability candidate qualifies | **Current**: omit `model` | `inventory-unavailable-selected-chat` |
| Candidate is enabled and eligible but exact tool coverage is unknown | **Current**: block preparation | Do not infer tool coverage |
| Candidate exactness, identity, or catalog selector is ambiguous | **Current**: block preparation | Return precise conflict/ambiguity |
| `ready` contains `modelArgument` | **Contract**: immediately invoke exact worker/Judge with top-level `model` value | Provenance labels do not stop dispatch |
| Typed pre-start host failure proves no tools ran | **Contract**: retry with exact failed identity in `excludeModels` | Only safe side-effect-free reroute evidence |
| Any tool-capable work or ambiguous failure occurred | **Contract**: stop, do not auto-fallback | Report partial evidence and blocker |

## Policy inputs

**Current:** each lookup uses canonical task `domain`, one of
`easy`, `standard`, or `complex`, model enablement, quarantine, exact configured
pool, exact capability declarations, and exclusions. A worker's name or
catalog alias does not determine policy.

**Current:** a single lookup returns only the highest-ranked eligible identity.
Subsequent candidates are obtained by adding every attempted exact
`{vendor,id}` to `excludeModels`.

**Contract:** Copilot-hosted models use their runtime ID as `modelArgument`;
other providers use `vendor/id`. Custom endpoints use
`customendpoint/<provider-name>/<model-id>`.

## Precedence and ranking

**Contract:** precedence is fresh live inventory, exact configured candidates,
exact domain+difficulty capability candidates, then the active selected-Chat
host model. Configured and capability paths are degraded and unverified.

**Implementation gap:** current code can use historical routing/Judge outcomes,
cost, and user preferences to rank or downrank. The approved contract allows
only model-capability evidence to affect rank. Eligibility remains a separate
concern. No source or schema fix is claimed here.

## Resolution truth

**Current:** a requested `modelArgument` is not proof that the runtime resolved
that identity. Resolved identity is recorded only from verified evidence.
When the model is omitted, preparation and completion do not synthesize an
identity from configured data or policy history.

## Availability quarantine

**Current:** only closed typed synthetic observations are accepted. Three
`model_unavailable` or `provider_unavailable` failures in a rolling 24-hour
window create a one-hour workspace quarantine. A verified-success observation
clears that identity. This store is separate from quality evidence and does
not observe live worker failures.

