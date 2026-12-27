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
model/domain tuples. A batch contains at most ten tuples.
Incomplete batches may be retried up to three times before continuation is
blocked. Resume and Stop are explicit controls.

## Evidence standard

**Contract:** a new declaration requires fetched official and independent
sources on distinct hosts supporting the exact tuple. Existing declarations
are preserved and rechecked.

**Current:** supported, unsupported, blocked, and unexamined coverage remain
distinct. A run is complete only when all current inventory tuples have
reviewed coverage. Capabilities migrated from difficulty tuples are merged per
model and domain and start unreviewed.

**Contract:** research never runs candidate models or benchmarks and never
derives a domain quality score from a leaderboard. Scores come only from actual
evaluation records; see
[Quality score and rank](model-routing.md#quality-score-and-rank).

## Domain benchmark suitability

**Current:** research may also submit `domainEvaluations`: one benchmark
result for an exact model and canonical domain, with attested official and
independent HTTPS sources from distinct hosts. The model needs a declared
capability in that domain. The extension validates source shape and hosts, not
source content. Evidence is shown per domain in the Routing Matrix and per
model in Capabilities for reference only. It never changes routing order or the
quality score. Outcomes, Judge verdicts, and feedback are not research inputs;
local [learned quality](model-routing.md#learned-quality) is separate.

**Current:** rules applied to the evidence:

- A 0–100 external value exists only when the benchmark publishes a fixed
  `scaleMin`/`scaleMax`: the result's position in that range, inverted when
  lower is better. Results without a published range are kept but not
  normalized.
- External results are never blended.
- Freshness uses `publishedAt`: `current` from age zero through 180 days,
  `stale` after that, `future` for future dates, and `unknown` when absent.
- Confidence is separate from the value: `none` without a normalized value;
  `moderate` when the model has current results from at least two different
  benchmarks; otherwise `low`.
- Source status is **attested**. The extension validates source shape, HTTPS,
  and host distinctness; it does not independently verify source content.

**Current:** evidence accumulates per benchmark, version, and metric (20 most
recent per model and domain); resubmitting the same one replaces it. State is
`aro-mgmt.modelDomainSuitability.v1` with `schemaVersion: 1`. An unrecognized
schema reads as empty and is not overwritten. Removing or deleting capability
declarations removes the matching evidence. Provider JSON import/export does
not include it.

## State and policy effects

**Current:** research updates capability declarations, coverage, and domain
benchmark evidence only. It does not enable models, alter explicit Routing
Matrix assignments, or convert display labels into model identities.

## Import and export

**Current:** provider JSON uses
`format:"aro-model-capabilities"` and `version:2`, with exact `provider`,
`domainTasks`, and `models` entries (`{id, name, domains}`). Export includes every currently listed
provider model, including disabled models and empty capability lists.

**Contract:** import validates exact schema, provider/model identity, canonical
domains, and duplicate entries. It presents a read-only
preview and revalidates before Apply. Applying merges additions only; it never
removes declarations or edits enablement, pools, Workspace policy, or other
settings. Cancel, invalid input, or preview cancellation changes nothing.

## Operational caution

**Current:** public registries can guide discovery, but they do not define the
canonical Aro rating matrix. Research performs external reads when explicitly
requested; it must use sanitized task context and not expose credentials or
private prompt content.

