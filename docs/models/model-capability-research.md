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

## State and policy effects

**Current:** research updates capability declarations and rankings only. It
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

