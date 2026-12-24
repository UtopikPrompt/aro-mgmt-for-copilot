# Troubleshooting

- **Audience:** Users, support staff, and maintainers.
- **Owner:** Aro Management maintainers.
- **Status:** Current operator guidance.
- **Source of truth:** `src/diagnostics.js`, `src/extension.js`, and the focused contract documents.
- **Related links:** [Technical overview](../technical-overview.md), [Diagnostics and health](diagnostics-and-health.md), [Missing-agent requests](../requests/missing-agent-requests.md), [Privacy and security](../security/privacy-and-security.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Start safely

1. Preserve the current workspace. Do not reset Memento state or user settings.
2. Run **Aro Management: Open Diagnostics** and **Run Health Check**.
3. Note whether the active window is local or remote; do not compare it with a
   different host's profile.
4. Use the narrowest relevant view: Agents, Model Policy, Routing Health,
   Routing Insights, or Requests.

## Common symptoms

| Symptom | Interpretation | Current action |
| --- | --- | --- |
| Copilot agent exists on disk but is not routable | Catalog membership is not runtime exposure | Confirm runtime exposure independently; inspect exact identity and tool declaration |
| Model is listed but inventory is pending/rejected | Inventory state is degraded | Review the reported host state; eligible configured/capability fallback may remain explicit and unverified |
| Candidate is not eligible | Check enabled/disabled, pool, exact capability, quarantine, exclusions, and tool coverage separately | Correct the smallest setting; do not infer General or a live match |
| Requested model differs from resolved identity | Requested argument is not proof of resolution | Record only verified resolution evidence; do not synthesize identity |
| Health check fails | Copilot Chat is missing or inactive | Install/activate the required extension, then rerun |
| Native Aro plugin says Unknown | Native Agent Plugins cannot be inventoried through VS Code extension metadata | Follow the plugin's own confirmed state; Unknown is not proof of absence |
| Requests page is read-only for future schema | Store is newer than this extension supports | Use a compatible extension or inspect state without mutation |
| Requests page reports malformed state | Current schema is unavailable or malformed | Use **Repair requests** only after confirming preservation; the original is quarantined before reset |
| Marketplace registration is uncertain | Detection reads settings and explicit global confirmation | Use the click-gated Marketplace action; no installation occurs from detection |

## No-data-loss rules

**Contract:** do not delete `globalState` or `workspaceState` wholesale.
Missing-agent repair writes or reuses a quarantine backup before replacing the
live store, and a stale or failed write leaves the live store unchanged.

**Contract:** unexpected worktree edits are not agent errors. Re-inspect status
and diffs and preserve unrelated work before continuing.

## Escalation evidence

Include a redacted diagnostic report, exact operation, host type, store
validation status, and the smallest reproducible input. Exclude credentials,
raw prompts/responses, source content, and personal absolute paths unless
strictly necessary.

