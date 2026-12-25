# Model routing

- **Audience:** Maintainers, Aro callers, and routing reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current behavior and active automatic ranking contract.
- **Source of truth:** `src/agentManager.js`, `src/extension.js`, and the [Approved execution flow](../approved-execution-flow.md#4-model-and-worker-routing).
- **Related links:** [Technical overview](../technical-overview.md), [Agent inventory](../agents/agent-inventory-and-classification.md), [Runtime state](../architecture/runtime-contracts-and-state.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Decision table

| Condition | Current/Contract decision | Result |
| --- | --- | --- |
| Routing Matrix globally off or workspace explicitly off | **Contract**: do no live inventory check | `ready` with `disabled:true`; omit `model`, use selected Chat |
| Policy read or validation fails | **Current**: block | Resolver error; no dispatch |
| Fresh live inventory has an eligible exact candidate | **Current**: rank and select from allowed pool | Exact `modelArgument`, live match |
| Inventory unavailable but effective domain list is explicit and nonempty | **Current**: use only exact configured entries if eligible | `configured-unverified`; `selectionMatrixApplied:true` |
| Inventory unavailable, domain list absent, and exact capability candidate exists | **Current**: derive exact domain candidates | `configured-unverified/liveInventoryUnavailable-exactCapability` |
| Explicit domain list is `[]` | **Current**: contribute no candidate and derive none | Distinguish no pool from disabled/excluded candidates |
| Migrated difficulty lists conflict for a domain | **Current**: route nothing for that domain | Choose and save a domain order in the Routing Matrix |
| No configured or capability candidate qualifies | **Current**: omit `model` | `inventory-unavailable-selected-chat` |
| Candidate is enabled and eligible but exact tool coverage is unknown | **Current**: block preparation | Do not infer tool coverage |
| Candidate exactness, identity, or catalog selector is ambiguous | **Current**: block preparation | Return precise conflict/ambiguity |
| `ready` contains `modelArgument` | **Contract**: immediately invoke exact worker/Judge with top-level `model` value | Provenance labels do not stop dispatch |
| Typed pre-start host failure proves no tools ran | **Contract**: retry with exact failed identity in `excludeModels` | Only safe side-effect-free reroute evidence |
| Any tool-capable work or ambiguous failure occurred | **Contract**: stop, do not auto-fallback | Report partial evidence and blocker |

## Policy inputs

**Current:** each lookup uses the canonical task `domain`, model enablement,
the domain's configured pool and pin, exact capability declarations, and
exclusions. There is one candidate pool per domain. Task difficulty is used only
for orchestration and worker dispatch; it never changes model policy, research,
score, or rank. A worker's name or catalog alias does not determine policy.

**Current:** a single lookup returns only the highest-ranked eligible identity.
Subsequent candidates are obtained by adding every attempted exact
`{vendor,id}` to `excludeModels`.

**Contract:** Copilot-hosted models use their runtime ID as `modelArgument`;
other providers use `vendor/id`. Custom endpoints use
`customendpoint/<provider-name>/<model-id>`.

## Precedence and ranking

**Contract:** precedence is fresh live inventory, exact configured candidates,
exact domain capability candidates, then the active selected-Chat host model.
Configured and capability paths are degraded and unverified.

## Quality score and rank

**Current:** two values are kept separate:

- **Score** is a fixed 0–100 domain quality score: the equal-weight mean of the
  actual task-quality scores of the domain's five-task benchmark suite
  (`src/domainScore.js`, suite version `1.0.0`, protocol
  `aro-domain-quality.v1`). Each task is scored as correctness (50),
  completeness (20), constraints (20), and clarity (10).
- **Rank** is `#N of M` among the currently eligible models of a domain. It
  changes with eligibility, pins, and evidence; the score does not.

Each evaluation record holds suite and version, model and domain, and per task
the result, quality, input and output tokens, cost, and latency, plus
provenance and `evaluatedAt`. A model is scored only when all five tasks are
present for the current suite and protocol. Otherwise the score is shown as
unavailable; nothing is estimated or converted from external benchmarks. The
extension does not run models. No evaluation records ship with it, so every
score is unavailable until records are supplied through
`aroApplyModelCapabilityResearch` `evaluationRecords`.

Ordering rules:

1. A manual pin is rank 1. It never changes a score.
2. When at least two eligible models have complete results for the same suite
   and protocol, no older than 180 days, those models order by score. Lower
   total cost, then lower latency, break score ties; remaining ties keep the
   configured order.
3. Otherwise the explicit configured order is preserved, then a deterministic
   fallback.

Confidence is reported separately: `none` without a score; `low` when stale or
fewer than two models are comparable; `high` at 90 days or newer; else
`medium`. External benchmark evidence is shown for reference only.

## Migration from difficulty pools

**Current:** previous Easy/Standard/Complex pools are migrated once to one list
per domain, only when their order constraints give one unambiguous order.
Explicit-empty and Workspace/Global replacement meanings are preserved. A
domain with conflicting order or ambiguous empty intent keeps its source lists
unmodified, routes nothing, and asks for an order choice. Original version 1
settings are not modified. Unknown or newer schemas are preserved.

## Resolution truth

**Current:** a requested `modelArgument` is not proof that the runtime resolved
that identity. Resolved identity is recorded only from verified evidence.
When the model is omitted, preparation and completion do not synthesize an
identity from configured data or policy history.

