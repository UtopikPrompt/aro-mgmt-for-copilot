# Missing-agent requests

- **Audience:** Users, maintainers, and reviewers of `NO_RIGHT_FIT` outcomes.
- **Owner:** Aro Management maintainers.
- **Status:** Current request-store description; target Evolution behavior is
  marked separately below.
- **Source of truth:** `src/agent-manager.js` for the current request store and
  the [Aro Evolution specification](../aro-evolution-scopes-and-ux.md) for
  Evolution lifecycle and privacy behavior.
- **Related links:** [Technical overview](../technical-overview.md#missing-agent-requests), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md#7-reroutes-and-reporting), [Roadmap](../self-improvement-roadmap.md).

## Creation

**Current implementation gap:** a confirmed `NO_RIGHT_FIT` can be recorded after Aro exhausts safe
exposed candidates and the Generalist fallback. Users can also choose
**Create a local request**. Both create only local review state.

The persistent task/reason fields in the current schema predate the agreed
Evolution model. They remain a description of the checked-in request workflow,
not an allowed Evolution fingerprint. New Evolution analysis must not copy
these fields into aggregate evidence or proposals.

**Current implementation gap:** records use canonical camel-case fields, the event
`NO_RIGHT_FIT`, and target repository
`UtopikPrompt/aro-agents-for-copilot`. A deduplication key is derived from the
bounded task/role/reason content. Identical normalized task/role/reason retries
reuse the existing record and merge newer evidence and timestamps instead of
creating an additional record. Unrelated requests that share a coarse key remain
separate. Recording and opening/refocusing the panel are reported separately.

## Store contract

**Current implementation gap:** `aro-mgmt.missingAgentEvolution.v1` contains schema 2:

```json
{
  "schemaVersion": 2,
  "records": [],
  "quarantine": []
}
```

`quarantine` may be omitted on an empty/current store. Records are bounded,
sanitized, and retain unknown fields only after normalization. Legacy bare
arrays, missing versions, invalid records, and future schemas are not
silently migrated or overwritten.

## Lifecycle

**Current:** states are `review`, `edited`, `reviewed`, `deferred`,
`suppressed`, `routed`, `duplicate`, and `dismissed`. Local review and edits
can invalidate cached previews/searches. Unsaved form changes require explicit
discard confirmation.

**Current:** concurrency is controlled by one extension-scoped transaction
queue. The state is reread inside the transaction, so competing records cannot
overwrite the store or record the same dedup key.
Normalized store reads and writes collapse already-existing duplicate records
into one canonical record. Terminal review states and a correctly correlated
GitHub issue are preserved; a retry never restores a dismissed, deferred,
suppressed, reviewed, routed, or linked record to an active review state.

## Outbound boundaries

**Contract:** recording never opens, creates, comments on, labels, or closes
an issue. Generate preview sends only a strict saved-field allowlist to the
selected Chat model. Opening a GitHub draft launches a bounded browser URL;
it is click-gated and does not use the GitHub write API.

**Current:** marker search performs a read-only exact search for the opaque
request marker in the configured target repository. It may reuse an active
GitHub login without requesting OAuth scopes. Search candidates must contain
the exact marker. A pasted canonical issue URL can be fetched with a direct
GET.

**Current:** linked issues are refreshed only on explicit user action. There is
no polling, webhook, background refresh, or GitHub write mutation.

## Evolution proposals

**Current:** the implementation lists saved missing-agent request records
read-only on the Evolution Agents tab. Current proposal creation and editing
behaviors are implementation state, not the authority for the target lifecycle.

**Contract:** the authoritative Evolution model does not persist or copy a raw
request into a proposal. A request may be inspected transiently to produce a
privacy-safe capability fingerprint, after which raw request content and
intermediate text are discarded. A proposal contains the accepted categorical
fingerprint and aggregate evidence only.

**Current:** the Evolution dashboard has Agents, Skills, and Publishing tabs.
Approving a New or Update Agent or Skill asks for Workspace or User scope and
writes the proposed definition. Agent install requires a reliable canonical
task domain and persists it in frontmatter; Skills have no task domain.
Publication does not install or publish. Current request-store fields may not
be used to bypass fingerprint sanitization.

**Current:** proposals live in workspace state under
`aro-mgmt.agent-skills-proposals.v1` (schema 1), separate from request records.
Agent and skill proposals support create, read, update, and delete. Names are
unique per category, ignoring case and extra spaces. Delete requires modal
confirmation. Unknown, future, or malformed stores are read-only and are never
overwritten. Text that looks like a credential is rejected before it is saved.

**Contract:** proposal types are New, Update, and Publication. Legacy Improve
and Optimization values normalize to Update. They are not retained as
separate types.

**Contract:** the Evolution page never creates a GitHub issue, pull request,
release, or marketplace publication. **Open GitHub draft** asks for
confirmation, then opens a prefilled URL in the browser; the user still
submits it there. There is no automatic publication action.

## Repair

**Current:** malformed state is read-only. Repair is an explicit modal action
inside the same transaction queue. It rereads and compares the rendered
snapshot, preserves the raw value under the canonical or collision-safe
quarantine key, then writes an empty schema-2 envelope. Backup-before-reset is
required; stale or failed writes leave the live store intact. No records are
salvaged, and the failed request is not replayed.

