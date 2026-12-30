# Model routing

- **Audience:** Maintainers, Aro callers, and routing reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current behavior and active automatic ranking contract.
- **Source of truth:** `src/agent-manager.js`, `src/extension.js`, and the [Approved execution flow](../approved-execution-flow.md#4-model-and-worker-routing).
- **Related links:** [Technical overview](../technical-overview.md), [Agent inventory](../agents/agent-inventory-and-classification.md), [Runtime state](../architecture/runtime-contracts-and-state.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Decision table

| Condition | Current/Contract decision | Result |
| --- | --- | --- |
| Routing Matrix globally off or workspace explicitly off | **Contract**: do no live inventory check | `ready` with `disabled:true`; omit `model`, use selected Chat |
| Policy read or validation fails | **Current**: block | Resolver error; no dispatch |
| Fresh live inventory has an eligible exact candidate | **Current**: rank and select from allowed pool | Exact `modelArgument`, live match |
| Inventory unavailable and exact capability identities are known | **Current**: resolve from those identities | `configured-unverified/liveInventoryUnavailable-exactCapability` |
| No candidate qualifies | **Current**: omit `model` | `inventory-unavailable-selected-chat` |
| Candidate is enabled and eligible but exact tool coverage is unknown | **Current**: block preparation | Do not infer tool coverage |
| Candidate exactness, identity, or catalog selector is ambiguous | **Current**: block preparation | Return precise conflict/ambiguity |
| `ready` contains `modelArgument` | **Contract**: immediately invoke exact worker/Judge with top-level `model` value | Provenance labels do not stop dispatch |
| Typed pre-start host failure proves no tools ran | **Contract**: retry with exact failed identity in `excludeModels` | Only safe side-effect-free reroute evidence |
| Any tool-capable work or ambiguous failure occurred | **Contract**: stop, do not auto-fallback | Report partial evidence and blocker |

## Status bar health

The VS Code status bar reports overall Aro health, not model inventory alone:
**Healthy**, **Degraded**, **Checking**, **Setup**, or **Unknown**. Its tooltip
includes Copilot Chat, plugin support, Routing Matrix, model/provider counts,
snapshot age and last-checked time, terminal refresh state, and health actions.
Live inventory is only one healthy prerequisite; saved or stale inventory,
rejected refreshes, setup gaps, disabled routing, and missing evidence keep the
aggregate out of Healthy. See [Diagnostics and health](../operations/diagnostics-and-health.md#status-bar-aggregation).

## Policy inputs

**Current:** each lookup uses the canonical task `domain`, model enablement,
optional task complexity, and local quality evidence. Every globally eligible
model that is not disabled by policy is a candidate in every domain, including
models discovered later. Aro dynamically ranks candidates. A worker's name or
catalog alias does not determine policy.

**Current:** a single lookup returns only the highest-ranked eligible identity.
Subsequent candidates are obtained by adding every attempted exact
`{vendor,id}` to `excludeModels`.

**Contract:** Models discovered in live inventory use the host's qualified
`name (vendor)` identity as `modelArgument`. The canonical vendor/ID pair
remains the policy identity for ranking, exclusions, and evidence. Identity-only
fallback state preserves the prior canonical argument because live display
metadata is unavailable; that route is explicitly unverified.

## Task domains

**Current:** the canonical task domains are the `MODEL_POLICY_DOMAINS` registry,
in that exact order. The Capabilities page and the Routing Matrix both list
every registry domain in this order, including domains with no candidates yet.
Routing lookups use only the domain passed in by the caller.

**Current:** a model's domain assignments are edited per model in Capabilities.
Adding a domain requires a model in live inventory; removing one is key-only and
also works for saved entries whose model is no longer listed. Changes save
immediately. Assignments never enable or disable a model and do not reorder
explicit Routing Matrix candidates.

## Task complexity

**Contract:** `aroPrepareDispatch` requires `complexity`: `scope`,
`dependencies`, `uncertainty`, `consequences`, and `verification`, each an
integer 0–20, plus a separate `confidence` from 0 to 1. The total (0–100) is
derived, never supplied. Complexity describes the task. It is not a model score
or bucket and is never compared with a quality value. There are no
difficulty-based routing cells.

The Routing Matrix has no manual task-complexity setting. Rankings use
task-provided complexity when dispatch or lifecycle context supplies it. When
no task context exists, routing uses an explicit neutral complexity profile.
This fallback does not rename or alter model fit, benchmark, rank, or cost
evidence.

## Candidate order

**Current:**

1. Auto-managed models with supported learned quality, highest first.
2. Auto-managed models with comparable benchmark evidence.
3. All others by input plus output credits per 1M tokens, lowest first. Unknown
   credits sort last and are never treated as zero.

**Contract:** precedence for inventory is fresh live inventory, then locally
known identities (degraded and unverified), then the active selected-Chat host
model. Execution reuses the preflight-approved route while that model is still
an eligible candidate, even if learned ranking has since moved.

## Learned quality

**Current:** evidence is collected per completed execution result and is local
to this machine (`src/quality-evidence.js`).

| Signal | Weight | Source |
| --- | --- | --- |
| Final Judge quality 0–100 with confidence | 50% | `quality`, `qualityConfidence` |
| Validated specialist outcome 0–100 with confidence | 30% | `validatedOutcomeScore`, `validatedOutcomeConfidence` |
| User rating 1–5, mapped to 0/25/50/75/100 | 20% | Routing Insights |

Weights are renormalized over the signals present, so a missing rating is
neutral. Verdict labels are never converted to quality.

**Contract:** a result counts only after you confirm in Routing Insights the
model you observed. The confirmation is bound to the request ID, worker result
hash, and route fingerprint, requires the model to be in the current live
inventory, can be changed or revoked, and is recorded as `user-confirmed`. It
is your attestation, not host proof. Requested models, approved routes,
inventory availability, and coordinator attestations never rank or exclude.

Learned quality is used only with at least five distinct results no older than
180 days and aggregate confidence of 0.70 or more. Results for similar tasks
(mean absolute difference of at most 4 per complexity factor) are used,
then all domain results, then the non-learned order. Sparse or stale evidence
never disqualifies a model.

## Exclusion and reinstatement

**Current:** an auto-managed model is excluded from a domain after at least five
fresh results below 60 with aggregate confidence of 0.80 or more. It is
reinstated after three later results averaging at least 70 with confidence 0.80
or when the low results age out. This exclusion is automatic routing evidence,
not a fixed candidate order.

## Quality score and rank

**Current:** benchmark evidence is optional and supplemental. Two values are
kept separate:

- **Score** is a fixed 0–100 domain quality score: the equal-weight mean of the
  actual task-quality scores of the domain's five-task benchmark suite
  (`src/domain-score.js`, suite version `1.0.0`, protocol
  `aro-domain-quality.v1`). Each task is scored as correctness (50),
  completeness (20), constraints (20), and clarity (10).
- **Rank** is `#N of M` among the currently eligible models of a domain. It
  changes with eligibility and evidence; the score does not.

Each evaluation record holds suite and version, model and domain, and per task
the result, quality, input and output tokens, cost, and latency, plus
provenance and `evaluatedAt`. A model is scored only when all five tasks are
present for the current suite and protocol. Otherwise the score is shown as
unavailable; nothing is estimated or converted from external benchmarks. The
extension does not run models. No evaluation records ship with it, so every
score is unavailable until records are supplied through the persisted domain
score state.

Ordering rules:

1. Benchmark evidence never outranks supported learned quality and never changes
   because of it.
2. When at least two eligible auto-managed models have complete results for the
   same suite and protocol, no older than 180 days, those models order by score.
   Lower total cost, then lower latency, break score ties.
3. Otherwise models order by credits.

Confidence is reported separately: `none` without a score; `low` when stale or
fewer than two models are comparable; `high` at 90 days or newer; else
`medium`. External benchmark evidence is shown for reference only.

## Migration

**Current:** released version 1 and version 2 policy state migrates to version
3 without preserving legacy candidate pools or explicit candidate order.
Model enable/disable policy and Routing Matrix enablement remain policy inputs.
No complexity is inferred from historical difficulty. Stale migration metadata
is removed from current and previous records. Unknown or newer schemas are
preserved and read-only.

## Resolution truth

**Current:** a requested `modelArgument` is not proof that the runtime resolved
that identity. Resolved identity is recorded only from verified evidence.
When the model is omitted, preparation and completion do not synthesize an
identity from configured data or policy history.

