# Aro UX and provenance contract

- **Audience:** Users, maintainers, UI contributors, reviewers, and operators.
- **Owner:** Aro Management maintainers.
- **Status:** Approved UX contract.
- **Source of truth:** This contract defines cross-page presentation. It does
  not change routing, dispatch, Judge, or state-store behavior.
- **Related links:** [System architecture](system-architecture.md),
  [Runtime contracts and state](runtime-contracts-and-state.md),
  [Approved execution flow](../approved-execution-flow.md),
  [Agent inventory and classification](../agents/agent-inventory-and-classification.md),
  [Model routing](../models/model-routing.md).

## Automatic Aro behavior

**Contract:** Aro acts automatically by default for both rookie and advanced
users. Classification, policy resolution, candidate selection, routing,
rerouting, and other bounded operational choices use Aro's normal automatic
behavior without an introductory, advanced-only, or review-gated setup step.

The interface may expose direct controls for a user to inspect or override a
value, but the absence of an override or attestation must not disable Aro,
block dispatch, or add a manual review gate. Rookie and advanced users see the
same automatic behavior and share the same routing and operation guarantees.

## Provenance treatment

**Contract:** every page indicates Aro-managed values with a consistent,
field-adjacent icon and provenance treatment. The treatment is visible next to
the value it describes; it must not be replaced by a separate provenance column
or a generic banner. Existing detail panels and tables may place evidence in a
native disclosure, but the owner/source signal remains adjacent and visible.

Use these exact states:

| State | Icon | Meaning |
| --- | --- | --- |
| Aro-managed | `✦` | Aro set or changed the value automatically. |
| User-managed | `✎` | The user set or explicitly confirmed the value. |
| Inherited | `↳` | The value comes from Global scope or another parent scope. |
| Live/detected | `◉` | The value is confirmed from current runtime or live inventory evidence. |
| Optional validation | Outline or filled `✓` | The user may attest a value. An outline check is unattested; a filled check is user-attested. |

The glyphs are compact text or icon treatments and must remain field-adjacent.
The optional validation check may also be exposed as a native control. Its
absence must never imply failure or add visible process emphasis.

## Provenance dimensions

**Contract:** provenance means four distinct dimensions:

- **Owner/source:** who or what set the value — Aro, the user, an inherited
  scope, or a detected runtime source.
- **Evidence:** the underlying declaration, inventory, benchmark, execution,
  Judge, or user-confirmed record supporting the value.
- **Freshness/live state:** whether evidence is current, pending, stale,
  rejected, missing, or malformed. Freshness is not owner or attestation.
- **Optional user attestation:** whether the user has explicitly confirmed or
  reviewed the value. Attestation is optional and is distinct from live
  detection or source authority.

For agent domain assignments, the value has exactly three allowed sources:
`modelPolicyDomain` frontmatter (authoritative and read-only), a persisted
Aro guess (`aro-set-last`), or a persisted user selection (`user-set-last`).
Catalog metadata and live/discovered domains are not agent-domain provenance.
No assignment record means “No domain assigned,” not an inherited or
live-detected fallback.

The UI must not collapse these dimensions into a generic "verified,"
"reviewed," or "Needs review" label. For example, a live match remains a live
detection even if the user has not attested it, and a user confirmation remains
an attestation even if the underlying runtime evidence is stale.

## Validation and review language

**Contract:** human validation is optional. It may strengthen an attestation or
provide feedback, but it never blocks normal routing or operation.

The visible UI must not emphasize a generic **Needs review** state. Replace that
emphasis with the applicable provenance-neutral state: `Aro-managed`,
`User-managed`, `Inherited`, `Live/detected`, or `Optional validation`.

Legitimate Judge outcomes remain unchanged and are not provenance states:

- **Approved**
- **Needs revision**
- **Needs input**
- **Rejected**

Judge verdicts describe a planning or quality decision. They must not be
relabelled as owner/source, freshness, or user-attestation badges.

Internal lifecycle records may retain narrower operational state names for
compatibility and diagnosis. They must not create a visible
`Needs review` requirement or prevent the normal route when attestation is
missing.

## Cross-page scope

The contract applies to every Management page and surface, including:

- **Agents:** discovery, classification, domain, visibility, and plugin status.
- **Models/Capabilities/Routing:** enablement, Routing Matrix, policy scope,
  model candidates, capabilities, quality, benchmarks, and resolution evidence.
- **Operations:** routing history, Judge records, feedback, health, and
  routing insights.
- **Requests:** missing-agent and NO_RIGHT_FIT records, local review state,
  outbound preview, search, and issue-draft actions.
- **Regression:** catalog status, live attempt state, callback/expiry state,
  PASS/FAIL/CANCELLED/NOT_EXECUTABLE outcomes, and setup guidance.
- **Marketplace:** source, installation, update, reinstall, and plugin status.
- **Diagnostics:** collection, host, plugin, workspace, inventory, policy,
  and health evidence.

This is a presentation contract. It does not replace page-specific technical
contracts or turn optional UI metadata into routing authority.

## Technical disclosure and accessibility

**Contract:** use native disclosures, native tooltips, and ARIA labels for
technical detail. A native `<details>/<summary>` disclosure or equivalent
platform-native control may expose evidence, freshness, timestamps, hashes,
raw state, or diagnostic text.

- Icon-only controls must have an accessible label and a native tooltip.
- Glyph meaning must be available from adjacent text or an accessible label,
  not from color or tooltip alone.
- Do not use custom tooltip styling or custom popover implementations when a
  native equivalent is available.
- Do not convey provenance by color alone.
- Keyboard focus, screen-reader output, and visible text must preserve the
  owner/source, evidence, freshness, and optional-attestation distinction.

## Acceptance criteria

### Documentation acceptance

1. This page defines automatic Aro behavior, all five provenance states,
   optional validation, provenance-neutral treatment, Judge outcomes, disclosure,
   accessibility, and the complete page scope.
2. The documentation index links to this contract, and the technical overview
   identifies it as the authority for cross-page UX presentation.
3. No documentation defines a second set of glyph meanings or a conflicting
   `Needs review` requirement.
4. Existing Judge-outcome names remain exactly
   `Approved`, `Needs revision`, `Needs input`, and `Rejected`.

### Test acceptance

1. A rookie and advanced surface can enter normal operation without completing
   human setup or validation.
2. Every in-scope page renders `✦`, `✎`, `↳`, `◉`, or optional `✓` only
   for values whose owner/source it describes; the treatment is field-adjacent
   and consistent.
3. No in-scope page visibly emphasizes a generic `Needs review` state.
4. Missing or outline optional validation does not block routing, an operation,
   a reroute, or a page action.
5. Owner/source, evidence, freshness/live state, and optional user attestation
   remain distinguishable in displayed data and accessible output.
6. Preflight and Quality Judge outcomes retain the four approved Judge names
   and are not rendered as provenance states.
7. Technical detail is available through native disclosure/tooltip or ARIA,
   icon-only controls have native tooltips and accessible labels, and keyboard
   and screen-reader navigation expose the same meaning as the visual glyph.
