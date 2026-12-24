# Missing-agent requests

- **Audience:** Users, maintainers, and reviewers of `NO_RIGHT_FIT` outcomes.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/agentManager.js` and the Requests UI in `src/extension.js`.
- **Related links:** [Technical overview](../technical-overview.md#missing-agent-requests), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md#7-reroutes-and-reporting), [Roadmap](../self-improvement-roadmap.md).

## Creation

**Current:** a confirmed `NO_RIGHT_FIT` can be recorded after Aro exhausts safe
exposed candidates and the Generalist fallback. Users can also choose
**Create a local request**. Both create only local review state.

**Current:** records use canonical camel-case fields, the event
`NO_RIGHT_FIT`, and target repository
`UtopikPrompt/aro-agents-for-copilot`. A deduplication key is derived from the
bounded task/role/reason content. Recording and opening/refocusing the panel
are reported separately.

## Store contract

**Current:** `aro-mgmt.missingAgentRequests.v1` contains schema 2:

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

## Repair

**Current:** malformed state is read-only. Repair is an explicit modal action
inside the same transaction queue. It rereads and compares the rendered
snapshot, preserves the raw value under the canonical or collision-safe
quarantine key, then writes an empty schema-2 envelope. Backup-before-reset is
required; stale or failed writes leave the live store intact. No records are
salvaged, and the failed request is not replayed.

