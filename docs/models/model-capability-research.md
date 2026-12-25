# Model capability research

- **Audience:** Users and maintainers curating model capabilities.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/extension.js`, `src/capabilityTransfer.js`, and `agents/ModelCapabilityResearcher.agent.md`.
- **Related links:** [Technical overview](../technical-overview.md), [Model routing](model-routing.md), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Research scope

**Current:** users can run Research all or research one provider group. A
provider run matches the stable vendor ID; display aliases do not change the
identity. The current selected VS Code Chat model executes the research
prompts.

**Current:** a run uses a resumable coverage ledger over detected
model/domain/difficulty tuples. A batch contains at most ten tuples.
Incomplete batches may be retried up to three times before continuation is
blocked. Resume and Stop are explicit controls.

## Evidence standard

**Contract:** a new declaration requires fetched official and independent
sources on distinct hosts supporting the exact tuple. Existing declarations
are preserved and rechecked. Benchmark ranking requires the same task-matched
benchmark, version, metric, scale, and direction; incomparable results are
not ranked.

**Current:** supported, unsupported, blocked, and unexamined coverage remain
distinct. A run is complete only when all current inventory tuples have
reviewed coverage and all declared tuples have reviewed rankings. Research
does not infer a universal domain/difficulty score from an overall
leaderboard.

## Domain benchmark suitability (shadow)

**Current:** research may also submit `domainEvaluations`: one benchmark
result for an exact model and canonical domain, with the same official and
independent source validation as ranks. The model needs a declared capability
in that domain. Evidence is shown per domain in the Routing Matrix and per
model in Capabilities.

**Contract:** suitability is advisory. It never changes candidate membership,
order, enablement, or routing, and manual Routing Matrix assignments remain
authoritative. Easy/Standard/Complex cells are unchanged. Outcomes, Judge
verdicts, and feedback are not inputs.

**Current:** rules applied to the evidence:

- A 0–100 score exists only when the benchmark publishes a fixed
  `scaleMin`/`scaleMax`: the score's position in that range, inverted when
  lower is better. Results without a published range are kept but not scored.
- Scores are never blended. The domain's reference benchmark is the one that
  covers the most models (then the most recently published). Only models with
  identical benchmark, version, metric, scale, direction, and range receive a
  shadow rank, and at least two are required.
- Freshness uses the source's `publishedAt`: `current` up to 180 days,
  `stale` after that, `unknown` when absent.
- Confidence is separate from the score: `none` without a score; `moderate`
  when the shown result is current and at least two different benchmarks have
  current scores; otherwise `low`. There is no `high` level without measured
  task samples. A result is provisional unless ranked with `moderate`
  confidence.
- Cost is shown separately and is not part of the score.

**Current:** evidence accumulates per benchmark, version, and metric (20 most
recent per model and domain); resubmitting the same one replaces it. State is
`aro-mgmt.modelDomainSuitability.v1` with `schemaVersion: 1`. An unrecognized
schema reads as empty and is not overwritten. Clearing or deleting capability
declarations removes the matching evidence. Provider JSON import/export does
not include it.

**Planned:** measured task benchmarks and any automatic rank changes need
approved task fixtures, scoring rubrics, and cross-benchmark weights first.

## State and policy effects

**Current:** research updates capability declarations, rankings, coverage, and
domain benchmark evidence only. It
does not enable models, alter explicit Routing Matrix assignments, or convert
display labels into model identities.

## Import and export

**Current:** provider JSON uses
`format:"aro-model-capabilities"` and `version:1`, with exact `provider`,
`domainTasks`, and `models` entries. Export includes every currently listed
provider model, including disabled models and empty capability lists.

**Contract:** import validates exact schema, provider/model identity, canonical
domains, difficulty labels, and duplicate entries. It presents a read-only
preview and revalidates before Apply. Applying merges additions only; it never
removes declarations or edits enablement, pools, Workspace policy, or other
settings. Cancel, invalid input, or preview cancellation changes nothing.

## Operational caution

**Current:** public registries can guide discovery, but they do not define the
canonical Aro rating matrix. Research performs external reads when explicitly
requested; it must use sanitized task context and not expose credentials or
private prompt content.

