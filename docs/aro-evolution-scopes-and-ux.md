# Aro Evolution lifecycle, privacy, and UX specification

- **Audience:** Aro users, maintainers, reviewers, extension implementers, and
  privacy/security reviewers.
- **Owner:** Aro Evolution maintainers.
- **Status:** Authoritative current lifecycle, privacy, and UX contract for the
  implemented local proposal-install flow; future services remain proposed.
- **Related links:** [Documentation hub](README.md), [Aro Evolution roadmap](self-improvement-roadmap.md),
  [Proposal review view](aro-proposal-detail-view.md), [Missing-agent requests](requests/missing-agent-requests.md),
  [Privacy and security](security/privacy-and-security.md), [Aro user controls](controls.md).

This specification reconciles earlier documents that described Evolution as an
auto-mutating editor, a status-only approval flow, or one shared draft editor,
and documents `Improve` and `Optimization` only as legacy proposal types.
Where an older document or current implementation differs, this document owns
the lifecycle and privacy behavior described here.

## Product model

Aro Evolution is a governed, local-evidence-to-proposal system. It discovers
capability needs and quality patterns, presents aggregate evidence, and lets a
reviewer explicitly install an Agent or Skill definition. It is not a background
source editor, an automatic publisher, or a substitute for human approval.

### Evolution dashboard

The Evolution dashboard is review-first. It displays proposals, aggregate
evidence, confidence, status, scope, and available review decisions. It does
not mutate definitions until the reviewer explicitly approves a New or Update
proposal and completes the scope choice. Dismissal only changes review state.

The dashboard has three tabs:

| Tab | Purpose |
| --- | --- |
| **Agents** | Review agent New and Update proposals and their aggregate evidence. |
| **Skills** | Review skill New and Update proposals, including operational fingerprints. |
| **Publishing** | Review approved local candidates and publication proposals without publishing them. |

Approving an Agent or Skill asks the reviewer to choose **Workspace** or
**User** every time, with Workspace selected by default. Canceling leaves both
the definition and review state unchanged.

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

Local definitions and evidence use the narrowest applicable scope:

| Scope | Ownership and use |
| --- | --- |
| **Workspace** | Repository/workspace-local definition or evidence. Sharing follows repository controls; it is not automatically global. |
| **User** | Local to the signed-in OS/VS Code user on that machine. It is not team-shared. |
| **Tenant/organization** | Forbidden unless separately implemented with explicit organizational consent, isolation, and an authorized identity. |
| **Upstream/catalog** | Owned by the agent or skill repository and its maintainers. A local Evolution proposal has no authority over it. |

The scope picker determines the installation root on each approval:

- Workspace Agents: `.github/agents/`
- Workspace Skills: `.github/skills/`
- User Agents: `~/.copilot/agents/`
- User Skills: `~/.copilot/skills/`

A proposal may not cross scope implicitly. Workspace-to-user, user-to-upstream,
or local-to-organizational promotion requires a separate explicit action.
Proposal or evidence access never grants authority to activate or dispatch a
capability.

Ownership remains split:

- **Aro Management** owns runtime routing, host evidence, and local controls. It
  may emit privacy-safe signals but does not own upstream publication.
- **Aro Evolution** owns proposal classification, review state, aggregate
  evidence, and candidate lineage.
- **Aro Management's explicit approval flow** writes the proposed Agent or
  Skill definition at a supported customization location. Writing does not
  publish or prove runtime activation.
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
    Install["Choose scope and write proposed definition"]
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
    Review -->|Approve Agent or Skill| Install
    Install --> Evidence --> Candidate --> Review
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
5. **Review decision.** A human approves, dismisses, defers, or restores the
   proposal in the review-first dashboard. Publication approval records a
   publication-review decision only.
6. **Explicit definition install.** Agent or Skill approval asks for Workspace
   or User scope every time. New creates a definition; Update replaces the
   matching definition. The approved review state is persisted only after the
   definition is successfully written. If review persistence fails, the
   definition change is rolled back. A successful write does not activate or
   publish the capability.
7. **Usage and quality evidence.** A tested or used definition may produce new
   privacy-safe aggregate evidence under the same boundaries.
8. **Update or Publishing candidate.** Evidence can create an Update candidate
   for an existing item or a Publishing candidate for a reviewed local item.
9. **No automatic publication.** Publication remains review-only and requires a
   manual preview followed, if desired, by the upstream repository's submission
   flow. Preview does not submit, commit, create an issue or pull request, or
   publish a marketplace release.

Dashboard review does not itself grant approval to activate a runtime artifact.
Publication and activation remain separate lifecycle decisions.

## Review actions and decisions

The review-first dashboard may offer:

- approve a New or Update and choose its Workspace or User install scope;
- request changes;
- defer;
- reject/dismiss;
- suppress the same aggregate bucket according to a bounded policy;
- open a safe evidence summary;
- approve a Publication for review and manually open its preview.

Approval must not activate a runtime capability or submit a publication. A real
New or Update review decision must bind to the exact proposal version,
aggregate-evidence summary, destination scope, and installed definition. A
later evidence or definition change invalidates the prior decision rather than
silently reusing it.

For Agent proposals, the proposal's canonical task `domain` is authoritative:
approval writes it as `modelPolicyDomain` in the installed definition's
frontmatter, replacing any previous domain line. A missing or unreliable
canonical domain blocks Agent installation; there is no automatic fallback and
no requirement for a post-install manual assignment. Skill proposals have no
task domain and receive no `modelPolicyDomain`.

In the disposable prepared debugger, development samples use this same Agent
or Skill installation path and write actual files. Their review status is
ephemeral for the current session. Publication samples remain review-only and
cannot create GitHub drafts.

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
- delete a selected proposal;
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

- the dashboard uses Agents, Skills, and Publishing tabs and only writes on an
  explicit Agent or Skill approval;
- proposal types are New, Update, and Publication, with legacy Improve and
  Optimization normalized to Update;
- raw request context is transient and discarded after analysis;
- prohibited content never enters persistent evidence, proposals, diagnostics,
  previews, logs, or backups;
- aggregate evidence and confidence are visible but are not authority;
- agent and skill fingerprints are limited to the fields in this specification;
- review, definition installation, usage/quality evidence, candidate creation,
  and publication are separate gates;
- no external publication happens automatically;
- scope, identity, consent, retention, ownership, and delete controls are
  explicit and testable.
