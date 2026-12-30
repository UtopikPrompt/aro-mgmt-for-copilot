# Agent inventory and classification

- **Audience:** Maintainers and users managing agent visibility and policy domains.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/agent-manager.js`, `src/extension.js`, `package.json`, and contributed `agents/*.agent.md`.
- **Related links:** [Aro UX and provenance contract](../architecture/aro-ux-contract.md), [Technical overview](../technical-overview.md), [System architecture](../architecture/system-architecture.md), [Model routing](../models/model-routing.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Discovery

**Current:** inventory merges extension-contributed agents, workspace
`.github/agents`, user `~/.copilot/agents`, Copilot prompts/sync locations, and
`~/.copilot/installed-plugins` content. Copilot Agent Plugin entries are
labeled with marketplace, plugin, `sourceType`, provider display, and
provenance where available.

**Current:** remote discovery is host-local. It does not guess desktop profile
paths or probe a local UI host.

**Contract:** disk artifacts, aliases, canonical IDs, and extension
registration do not prove live runtime exposure. Aro independently supplies a
currently exposed candidate for preparation. Opaque `vscode-agent-*` IDs remain
blocked without verified unique attestation.
Catalog-declared bundled Aro agents remain canonical selection/fallback
records with `runtimeExposureState: "unverified"` when live inventory is absent.
`runtimeExposed` is true only for exposed host evidence or exact opaque live
attestation. A `not-exposed` state requires host negative evidence.
The bundled planning/review specialist is canonical
`SpecificationAndCodeReviewer` with exact display name
`Aro · Specification and Code Reviewer`; it may be a distinct competitive
candidate only after live or exact runtime exposure is verified.

The live agent inventory is collected from opaque `vscode-agent-*` choices
published in any language-model tool input schema. Tool names and descriptions
must not determine whether the schema is parsed; only normalized opaque choices
count as inventory evidence. Live names are matched exactly first and compact
Aro names second, and the match must be unique. Runtime inventory records are
not merged into catalog candidates as extra identities.
When a live inventory is available, active extension-contributed agents that
are absent from the exact live-name or exact opaque-ID match set are reconciled
to `not-exposed`. This prevents manifest membership or catalog provenance from
inventing a second competitive candidate.

## Identity and lookup

**Current:** catalog and identity resolution remains internal to the management
UI and dispatch coordinator. Exact lookup does not establish live runtime
exposure; current disk-only discovery gaps are informational only.

## Classification

**Current:** canonical `modelPolicyDomain` values are `Product`, `Experience`,
`Architecture`, `Code`, `Infrastructure`, `Data`, `AI`, `Security`, `Research`,
`Content`, and `Coordination`. A human-readable display domain is separate.

Route by the primary deliverable. Concerns such as security, accessibility,
performance, privacy, reliability, observability, compliance, and cost are
represented as orthogonal tags rather than additional primary domains.

## Agent domain-setting model

The exact domain-setting model has three and only three sources:

1. **Frontmatter declaration:** `modelPolicyDomain` in an agent definition
   is a read-only, authoritative domain. It wins resolution and cannot be
   changed or cleared by the Agents page or catalog settings.
2. **Aro guessing:** Aro may infer a missing assignment and persist it as a
   normal setting. This setting has Aro provenance (`✦`) and is not a catalog,
   inherited, global, or live-inventory provenance state.
3. **User selection:** the user may set or clear a domain in the Agents page.
   A selected domain is a normal setting with user provenance (`✎`). Clearing
   it removes the normal setting and allows Aro to fill only a missing setting
   later.

Catalog display metadata and live host inventory may identify or describe an
agent, but neither is a setter or a source of authority for `modelPolicyDomain`.
The model-policy domain is resolved from the frontmatter declaration first,
then from the persisted Aro/user setting. There is no inherited/global or
live-inventory domain fallback.

When neither source is present, the Agents page shows **No domain assigned**
and leaves the domain control editable (unless frontmatter declared the domain).
Catalog `entry.domain`, discovery names, `agent.domain`, and legacy
`modelPolicyDomain` metadata are not assignment sources for editable agents.
For example, an installed copy of `ProductModernizationExpert` with no
`modelPolicyDomain` frontmatter has no assignment until Aro guesses or the
user selects one and persists the classification with its provenance.

Evolution-installed Agent definitions are different: every Agent proposal must
carry a reliable canonical task `domain`, which installation writes as
`modelPolicyDomain` frontmatter. The newly installed Agent therefore appears on
the Agents page with its authoritative, read-only domain immediately; the user
does not need to assign it manually. A missing or unreliable proposal domain
blocks Evolution Agent installation. Evolution Skill definitions have no task
domain.

**Current:** classification records use schema 2 and statuses `unknown`,
`ambiguous`, `declared-verified`, `human-verified`, and `auto-verified`.
Declared frontmatter is read-only evidence; user and Aro assignments are normal
persisted settings.

**UI contract:** the Agents page lists Agent, Domain, Save, and Clear.
Frontmatter declarations disable the domain control and save/clear actions.
Aro-guessed values show Aro provenance and user-selected values show user
provenance. Saving or clearing a normal setting uses the existing setting flow.

**Provenance presentation:** The Agents page implements the repository-wide
[Aro UX and provenance contract](../architecture/aro-ux-contract.md).
Domain and evidence presentation are page-specific uses of that canonical
contract; this page does not restate or redefine cross-page glyph meanings.

**Agents page action icons:** Save uses a stable inline SVG of a floppy disk;
Clear uses a stable inline SVG broom. Both icons include native tooltips and
accessible labels through `title="Save"` / `aria-label="Save domain assignment..."`
and `title="Clear"` / `aria-label="Clear domain assignment..."`. The Clear
action does not use an eraser, emoji, or text glyph.

**Current:** automatic classification requires strict JSON, exactly one
canonical domain, confidence at least `0.85`, and margin at least `0.15`.
Source and classifier fingerprints suppress redundant retries. A successful
inventory refresh can retry eligible uncertain records.

## Routing use

**Contract:** the canonical task `domain` supplied by Aro controls policy and
always takes precedence over a candidate `modelPolicyDomain`. If no narrower
canonical task domain applies, Aro supplies `Coordination` as the deterministic
task-domain fallback. This is not a candidate-domain assignment: preparation
does not infer or persist a fallback, and a missing candidate
`modelPolicyDomain` is non-blocking. Candidate classification and a
candidate-domain mismatch remain diagnostic rather than policy inputs.

## Visibility

**Current:** workspace and user agents are read-only inventory records.
Individual and provider-group visibility preferences are separate. Restoring a
group reveals agents according to saved individual settings. Aro remains
enabled, and hiding Aro only hides its inventory entry.

