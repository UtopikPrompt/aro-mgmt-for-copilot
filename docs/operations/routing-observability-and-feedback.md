# Routing observability and feedback

- **Audience:** Users, maintainers, and routing reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current observation model; capability-only ranking remains a contract gap.
- **Source of truth:** `src/agentManager.js`, `src/extension.js`, and `package.json` tool contracts.
- **Related links:** [Technical overview](../technical-overview.md), [Model routing](../models/model-routing.md), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Evidence dimensions

**Current:** inventory, enablement, policy eligibility, execution evidence,
and availability quarantine are separate dimensions. The UI must not collapse
them into one generic verification label.

- **Live inventory:** accepted/cached-fresh, pending, rejected, stale, missing, or malformed.
- **Policy:** model enabled/disabled and Global/Workspace setting outcome.
- **Eligibility:** exact pool, capability, exclusion, tool, quarantine, and identity checks.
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
free-text reasons are not retained.

**Contract:** feedback is user-reported context, not a model-quality verdict
and not proof of runtime resolution. The approved routing contract does not
allow it to affect model ranking.

## Ranking discrepancy

**Implementation gap:** current code can let historical routing/Judge outcomes,
cost, and user preferences influence ranking despite the approved
capability-only rule. Observability continues to retain the records for
review; their removal from the rank path is a source implementation change,
not documentation.

## Proposed evidence

**Proposed:** extension-host scenarios should emit deterministic, redacted
evidence for each run. The authority and acceptance plan are in
[Testing and validation](../testing/testing-and-validation.md).

