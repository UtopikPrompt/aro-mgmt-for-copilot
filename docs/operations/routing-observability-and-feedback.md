# Routing observability and feedback

- **Audience:** Users, maintainers, and routing reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current observation model; observations never affect ranking.
- **Source of truth:** `src/agent-manager.js`, `src/extension.js`, and `package.json` tool contracts.
- **Related links:** [Technical overview](../technical-overview.md), [Model routing](../models/model-routing.md), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Evidence dimensions

**Current:** inventory, enablement, policy eligibility, and execution evidence
are separate dimensions. The UI must not collapse them into one generic
verification label.

- **Live inventory:** accepted/cached-fresh, pending, rejected, stale, missing, or malformed.
- **Policy:** model enabled/disabled and Global/Workspace setting outcome.
- **Eligibility:** exact pool, capability, exclusion, tool, and identity checks.
- **Execution:** whether history recorded a model identity and completed route.
- **Resolved identity:** known only with explicit runtime verification.

**Current:** “execution-proven” means an outcome recorded an identity during
execution. It does not mean the model is present in current inventory.

## Routing and Judge records

**Current:** Routing History, Judge Context, Judge Verdicts, and the dispatch
coordinator are distinct stores. Completion enriches them from the saved
preparation; callers cannot supply a model identity or fabricate worker
findings.

**Current:** Judge verdicts and defects expose bounded categories, severities,
confidence, phase, scope information, and timestamps. The relevant lifecycle
and return-gating rules are authoritative in the
[Approved execution flow](../approved-execution-flow.md).

## User feedback

**Current:** feedback is explicit, optional, and attributed by confirmed
model, domain, and difficulty fields. Unverified fields stay unknown.
Workspace history is bounded to a rolling 100 records. Prompt, response, and
free-text reasons are not stored. The feedback `difficulty` field is review
metadata only and does not route models.

**Contract:** feedback is user-reported context, not a model-quality verdict
and not proof of runtime resolution. The approved routing contract does not
allow it to affect model ranking.

## Ranking boundary

**Current:** routing history, Judge records, and feedback remain available for
observation and do not rank models by themselves. Ranking uses only the
separate local [quality evidence](../models/model-routing.md#learned-quality):
numeric Judge and specialist quality plus an optional rating, counted only for
results whose model you confirmed.

Persisted model-preference and availability-observation stores are not read by
the current UI or routing runtime. Phase 2 Stage 3 quarantines their exact
approved Global/Workspace keys before deleting them; dispatch, missing-agent,
and current canonical stores are outside the purge matrix.

Cleanup emits a deterministic activation observation containing the protocol,
lifecycle status, and exact target IDs. Quarantine data is local, bounded to
the seven target scopes, hash-verified, retained for 90 days, and never
displayed as routing evidence. A purge mismatch blocks activation instead of
falling back to a compatibility reader or automatically re-registering the
marketplace.

## Proposed evidence

**Proposed:** extension-host scenarios should emit deterministic, redacted
evidence for each run. The authority and acceptance plan are in
[Testing and validation](../testing/testing-and-validation.md).

