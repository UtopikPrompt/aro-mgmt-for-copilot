# Aro Evolution lifecycle, privacy, and UX specification

- **Audience:** Aro users, maintainers, reviewers, extension implementers, and
  privacy/security reviewers.
- **Owner:** Aro Evolution maintainers.
- **Status:** Authoritative agreed model for Evolution lifecycle, privacy, and
  UX. The model is not, by itself, implementation authorization.
- **Related links:** [Documentation hub](README.md), [Aro Evolution roadmap](self-improvement-roadmap.md),
  [Proposal detail view](aro-proposal-detail-view.md), [Missing-agent requests](requests/missing-agent-requests.md),
  [Privacy and security](security/privacy-and-security.md), [Aro user controls](controls.md).

This specification reconciles earlier documents that described Evolution as an
auto-mutating editor or used `Improve` and `Optimization` as proposal types.
Where an older document or current implementation differs, this document owns
the lifecycle and privacy behavior described here.

## Product model

Aro Evolution is a governed, local-evidence-to-proposal system. It discovers
capability needs and quality patterns, presents aggregate evidence, and lets a
reviewer decide whether a VS Code draft should be prepared. It is not a
background source editor, an automatic publisher, or a substitute for human
approval.

### Evolution dashboard

The Evolution dashboard is **review-only**. It displays proposals, aggregate
evidence, confidence, status, scope, and the available review decisions. It
does not directly edit agent or skill definitions.

The dashboard has three tabs:

| Tab | Purpose |
| --- | --- |
| **Agents** | Review agent New and Update proposals and their aggregate evidence. |
| **Skills** | Review skill New and Update proposals, including operational fingerprints. |
| **Publishing** | Review approved local candidates and publication proposals without publishing them. |

Selecting a review action opens or focuses the **one shared Aro editor tab** in
VS Code. Agents and skills do not get separate Evolution editors. The shared tab
is a draft/update workspace for the selected item; it must preserve unsaved
work and make the target scope and proposal type explicit.

## Proposal types

Evolution recognizes exactly three proposal types:

| Type | Meaning |
| --- | --- |
| **New** | A capability gap that existing cataloged agents or skills do not cover. |
| **Update** | A proposed change to an existing agent or skill, including correctness, reliability, workflow, or performance improvement. |
| **Publication** | A proposal to make an already-reviewed local candidate available through an authorized publication path. |

`Improve` and `Optimization` are legacy display or storage labels. On read, both
normalize to **Update**; new records must never emit either legacy label. This
normalization changes classification only and must not change the underlying
evidence, review history, or target.

## Local scopes and ownership

Local drafts and evidence use the narrowest applicable scope:

| Scope | Ownership and use |
| --- | --- |
| **Workspace** | Repository/workspace-local draft or evidence. Sharing follows repository controls; it is not automatically global. |
| **User** | Local to the signed-in OS/VS Code user on that machine. It is not team-shared. |
| **Tenant/organization** | Forbidden unless separately implemented with explicit organizational consent, isolation, and an authorized identity. |
| **Upstream/catalog** | Owned by the agent or skill repository and its maintainers. A local Evolution proposal has no authority over it. |

A proposal must record its target scope and may not cross scope implicitly.
Workspace-to-user, user-to-upstream, or local-to-organizational promotion
requires a separate explicit action. Proposal or evidence access never grants
authority to edit, activate, dispatch, publish, or install a capability.

Ownership remains split:

- **Aro Management** owns runtime routing, host evidence, and local controls. It
  may emit privacy-safe signals but does not own upstream publication.
- **Aro Evolution** owns proposal classification, review state, aggregate
  evidence, and candidate lineage.
- The **shared VS Code editor** owns only an explicit draft/update operation;
  saving a draft does not publish or activate it.
- **Agent and skill repositories** own accepted definitions and repository
  review.
- **VS Code, Copilot, Marketplace, GitHub, and external providers** own their
  confirmation, installation, identity, and publication boundaries.

The broader extension split and activation responsibilities remain defined by
the [Aro Evolution roadmap](self-improvement-roadmap.md).

## Privacy-safe capability fingerprint

### Transient request analysis

A raw user request may be inspected only transiently when producing a
capability signal. The analyzer must:

1. classify the requested capability and workflow characteristics in memory;
2. emit only the allowed categorical fingerprint below;
3. discard the raw request and all intermediate request-specific text;
4. retain aggregate counts and confidence only after the sanitizer accepts the
   fingerprint.

Raw requests, chat transcripts, prompts, responses, snippets, filenames, error
messages, and free-text sanitizer failures are not persisted. They are not
copied into logs, telemetry, proposals, preview text, backups, or crash reports.
If analysis fails or cannot be sanitized, the signal is discarded rather than
retaining an uncertain representation.

### Prohibited fingerprint content

A capability fingerprint must not contain:

- prompts, prompt fragments, responses, or other user-authored text;
- source code, configuration, diffs, file contents, or stack traces;
- filesystem, workspace, repository, URL, network, or resource paths;
- IP addresses, hostnames, or network/location details;
- exact values, thresholds, counts, parameters, versions, dates, or times
  derived from the request;
- personal, project, organization, model, tool, or capability names;
- credentials, tokens, secrets, keys, cookies, headers, or authorization data;
- user, customer, employee, account, issue, document, machine, or other
  identifiers;
- direct or paraphrased quotes, comments, examples, or messages.

Names and identifiers generated by Evolution for its own review records are
separate from request fingerprints. They must not be derived by transforming
request text. Existing catalog items may be referenced only through the
reviewed catalog relationship, not by embedding a raw request value.

### Common fingerprint fields

The allowed common structure is categorical and versioned:

- fingerprint schema version;
- agent or skill target class;
- high-level capability category;
- high-level workflow class;
- broad risk and reversibility class;
- categorized operation and domain classes;
- categorized tool families, never tool-specific names or arguments;
- broad failure class;
- broad outcome/quality class;
- source-event class, such as no-match, usage, or quality;
- coarse confidence band.

### Agent-specific fields

An agent fingerprint may additionally contain:

- requested role class;
- task/domain class;
- planning and judgment needs;
- read-only versus mutating intent class;
- concurrency or handoff class;
- expected specialist interaction class;
- missing-capability category;
- routing or selection failure category.

It must not contain an agent name, user role, project identity, exact routing
decision, model identity, request ID, or requested deliverable text.

### Skill-specific operational fields

A skill fingerprint may contain only these operational categories:

- **trigger** class: manual, command-like, file/event-like, workflow phase, or
  repeated-task trigger;
- **step types**: fixed ordered categories such as inspect, classify, transform,
  validate, review, or hand off; no step payloads;
- **categorized inputs**: broad data-shape and sensitivity categories, never
  values or schemas copied from the request;
- **categorized outputs**: broad artifact or result categories, never content;
- **tool categories**: filesystem, source control, search, browser, service,
  editor, test, build, or other approved coarse categories;
- **validation** class: none, deterministic check, test, review, or external
  confirmation;
- **failure classes**: precondition, input, authorization, dependency, tool,
  validation, timeout, or unknown;
- **repeat-workflow evidence**: whether a privacy-safe aggregate reaches the
  configured repeated-workflow threshold.

The repeated-workflow threshold is a configuration policy, not request content.
Counts remain aggregate. Evolution must not lower the threshold or include
exempt, single-request data to force a proposal.

## Aggregate evidence and confidence

Evidence is accumulated locally by a sanitized fingerprint bucket. A proposal
candidate may reference:

- aggregate occurrence count;
- distinct coarse workflow/session buckets where available;
- aggregate success, failure, and quality bands;
- evidence time range at the configured coarse resolution;
- source-class counts;
- confidence band and the rule version that produced it.

Aggregate evidence is descriptive, not proof. Confidence is derived from the
amount, diversity, recency, and consistency of sanitized signals. It must be
shown with its limitations and must not become permission to create, edit,
activate, or publish a candidate.

Deduplication or hashing must be one-way and non-reversible. A fingerprint hash
is an aggregate bucket key, not a safe place to preserve prohibited text.

## Normative lifecycle

```mermaid
flowchart TD
    Signal["Signal: no-match, repeated workflow, usage, or quality"]
    Analyze["Transient request analysis"]
    Sanitized{"Sanitizer accepted?"}
    Safe["Retain accepted fingerprint only"]
    DiscardRaw["Discard raw and intermediate context"]
    DiscardOnly["Discard entire signal"]
    Aggregate["Aggregate local privacy-safe evidence"]
    Threshold{"Proposal candidate threshold?"}
    Proposal["Create New, Update, or Publication proposal"]
    Review["Human review decision"]
    Draft["Open or update one shared VS Code Aro draft"]
    Evidence["Collect usage and quality evidence"]
    Candidate["Create Update or Publishing candidate"]
    Publish["Explicit external publication action"]

    Signal --> Analyze --> Sanitized
    Sanitized -->|No| DiscardOnly
    Sanitized -->|Yes| Safe --> DiscardRaw --> Aggregate
    Aggregate --> Threshold
    Threshold -->|No| Aggregate
    Threshold -->|Yes| Proposal
    Proposal --> Review
    Review -->|Defer or reject| Aggregate
    Review -->|Approve draft only| Draft
    Draft --> Evidence --> Candidate --> Review
    Candidate -->|No candidate or decline| Aggregate
    Publish -. "Never automatic" .-> Candidate
```

The lifecycle is:

1. **Signal.** A no-match request, repeated operation, usage observation, or
   quality outcome creates a bounded candidate signal.
2. **Sanitize and discard raw context.** Extract the capability fingerprint
   transiently; persist only the accepted categorical structure and discard
   raw context.
3. **Aggregate local evidence.** Merge accepted records by privacy-safe bucket
   under the active scope and consent.
4. **Proposal.** When a policy threshold is met, create a **New**, **Update**,
   or **Publication** proposal. Proposal creation is not approval.
5. **Review decision.** A human approves a draft, requests changes, defers,
   suppresses, or rejects the proposal. Review occurs in the review-only
   dashboard.
6. **VS Code draft/update.** Only an explicit approve-for-draft decision opens
   or focuses the shared Aro editor tab and creates or updates a local draft.
   It does not save, activate, install, or publish by itself.
7. **Usage and quality evidence.** A tested or used draft may produce new
   privacy-safe aggregate evidence under the same boundaries.
8. **Update or Publishing candidate.** Evidence can create an Update candidate
   for an existing item or a Publishing candidate for a reviewed local item.
9. **No automatic publication.** Evolution stops at a candidate or preview.
   Every external publication requires a separate, explicit, identity-aware
   user action through the authoritative repository/host flow. There is no
   automatic publish, commit, issue, pull request, marketplace, or release
   action.

Dashboard review does not itself grant approval to activate a runtime artifact.
Publication and activation remain separate lifecycle decisions.

## Review actions and decisions

The review-only dashboard may offer:

- approve a **local draft only**;
- request changes;
- defer;
- reject/dismiss;
- suppress the same aggregate bucket according to a bounded policy;
- open a safe evidence summary;
- open a publication preview when a Publishing candidate is eligible.

It must not offer direct source editing or one-click publication. A review
decision must bind to the exact proposal version, aggregate-evidence summary,
and target scope. A later evidence or definition change invalidates the prior
decision rather than silently reusing it.

In the shared editor tab, save, discard, and target-scope actions remain
explicit. Unsaved changes require confirmation before navigation or disposal.
Opening an external draft is also explicit and creates no external object until
the user completes the host's own submission flow.

## Storage, consent, and deletion

### Consent and defaults

Evolution collection is opt-in for any evidence beyond state needed to display
the immediately requested local control. The consent surface must identify:

- signal classes collected;
- local storage location and scope;
- retention window;
- whether aggregate evidence is synchronized (default: no);
- deletion and export controls;
- outbound publication boundary.

Enabling one signal class must not enable request retention, cloud
transmission, cross-workspace sharing, training, or publication.

### Storage boundaries

- Transient raw context exists only for the analysis call and is not a storage
  record.
- Sanitized aggregate evidence is local to the chosen workspace or user
  Evolution store.
- Aggregate evidence is excluded from Settings Sync, remote caches, chat
  attachments, and source-control files unless the user explicitly uses a
  separately authorized export feature.
- Proposal and review records contain no raw request context. They reference
  aggregate summaries and local candidate identity.
- Credentials and provider tokens are never stored by Evolution.
- Backups, exports, diagnostics, and crash reports apply the same allowlist and
  omission rules as normal storage.
- Any future cross-workspace or tenant sharing requires separate opt-in,
  identity, isolation, sanitization, provenance, and deletion contracts. It is
  not implied by local aggregation.

### Retention and delete controls

The user must be able to:

- stop further collection;
- delete all Evolution evidence for one scope;
- delete a selected proposal or draft;
- delete or reset an aggregate bucket;
- clear proposal/review history;
- revoke publication consent separately from collection consent;
- verify that deletion also clears local caches and derived fingerprints.

Deletion is bounded by local ownership. It cannot erase an externally submitted
issue, pull request, or published artifact; the UI must state that limitation.
Externally published values must not be ingested back as evidence unless they
again pass the same sanitizer and consent boundaries.

## Safety and acceptance invariants

An implementation conforms only if all of the following hold:

- the dashboard is review-only and uses Agents, Skills, and Publishing tabs;
- there is one shared Aro editor tab for both agents and skills;
- proposal types are New, Update, and Publication, with legacy Improve and
  Optimization normalized to Update;
- raw request context is transient and discarded after analysis;
- prohibited content never enters persistent evidence, proposals, diagnostics,
  previews, logs, or backups;
- aggregate evidence and confidence are visible but are not authority;
- agent and skill fingerprints are limited to the fields in this specification;
- review, VS Code drafting, usage/quality evidence, candidate creation, and
  publication are separate gates;
- no external publication happens automatically;
- scope, identity, consent, retention, ownership, and delete controls are
  explicit and testable.
