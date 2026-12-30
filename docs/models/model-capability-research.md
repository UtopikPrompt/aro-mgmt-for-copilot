# Model capabilities and domain evidence

- **Audience:** Users and maintainers curating model capabilities.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/extension.js`, `src/capability-transfer.js`, `src/domain-suitability.js`, and `src/domain-score.js`.
- **Related links:** [Technical overview](../technical-overview.md), [Model routing](model-routing.md), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Capability declarations

**Current:** users can declare exact model/domain capabilities in the
Capabilities UI. Declarations use stable detected provider and model identity;
display names and provider aliases do not change the identity.

**Current:** each model card has an **Add domain** control and removable domain
chips.
Changes persist immediately to the saved capability state (no draft or Save).
Models and the Routing Matrix list the same task domains in canonical
`MODEL_POLICY_DOMAINS` registry order. Capabilities are grouped by provider;
the separate Routing Matrix view groups ranked candidates by task domain.

**Contract:**

- Add requires a model in the live inventory and a canonical domain. Adding a
  domain the model already has is a silent no-op.
- Remove is key-only (`vendor`, `id`, `domain`). It can remove a stale entry
  whose model is no longer in live inventory. Unknown domains and malformed
  model keys are rejected.
- Saved entries for models absent from live inventory are kept until removed
  explicitly. Their cards are labeled "Saved assignment, currently
  unavailable" and still allow removal.
- Entries with noncanonical domains are normalized away on the next write,
  matching `normalizeModelCapabilities`.
- A declaration affects capability metadata and capability-based
  dispatch context only. It does not enable or disable a model and does not
  change explicit Routing Matrix assignments.

## Domain benchmark suitability

**Current:** saved domain benchmark evaluations are displayed per domain in the
Routing Matrix and per model in Capabilities for reference only. They never
change routing order or learned domain quality scores.

**Contract:** rules for suitability evidence:

- A 0–100 external value exists only when the benchmark publishes a fixed
  `scaleMin`/`scaleMax`.
- External results are never blended.
- Freshness uses `publishedAt`: `current` from age zero through 180 days,
  `stale` after that, `future` for future dates, and `unknown` when absent.
- Confidence is separate from value; source status is **attested**.
- State is `aro-mgmt.modelDomainSuitability.v1` with `schemaVersion: 1`.
  Unrecognized schemas are read as empty and are not overwritten.
- Removing or deleting a capability declaration removes matching evidence.
  Provider JSON import/export does not include it.

## Domain quality scores

**Current:** domain quality scores come only from complete supplied evaluation
records for the current suite and protocol. No records ship with the extension,
and the extension does not estimate or run model benchmarks.

**Contract:** quality records remain separate from external benchmark
suitability, routing outcomes, Judge verdicts, and feedback. State is
`aro-mgmt.modelDomainScores.v1`; unknown schemas are not overwritten.

## Import and export

**Current:** provider JSON uses
`format:"aro-model-capabilities"` and `version:2`, with exact `provider`,
`domainTasks`, and `models` entries (`{id, name, domains}`). Export includes every
currently listed provider model, including disabled models and empty capability
lists.

**Contract:** import validates exact schema, provider/model identity, canonical
domains, and duplicate entries. It presents a read-only preview and revalidates
before Apply. Applying merges additions only; it never removes declarations or
edits enablement, pools, Workspace policy, or other settings. Cancel, invalid
input, or preview cancellation changes nothing.
