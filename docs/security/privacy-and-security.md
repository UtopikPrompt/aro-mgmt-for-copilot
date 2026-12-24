# Privacy and security

- **Audience:** Users, maintainers, security reviewers, and operators.
- **Owner:** Aro Management maintainers.
- **Status:** Current controls plus proposed future evolution boundaries.
- **Source of truth:** `src/agentManager.js`, `src/extension.js`, `src/diagnostics.js`, and the [Aro Evolution roadmap](../self-improvement-roadmap.md#security-and-isolation).
- **Related links:** [Technical overview](../technical-overview.md), [Missing-agent requests](../requests/missing-agent-requests.md), [Diagnostics and health](../operations/diagnostics-and-health.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Trust boundaries

**Current:** the extension trusts structured VS Code API and local extension
inputs only after validation. Disk agent metadata is identity/discovery
evidence, not runtime trust or exposure proof. Provider aliases and display
names do not change exact model identity.

**Current:** local Memento state, workspace files, external sources, GitHub,
Marketplace, model providers, and the active Copilot runtime are distinct
boundaries. Sensitive values and secrets are not used to infer provider names
or model identity.

## Data minimization

**Current:** model inventory snapshots contain only exact `vendor` and `id`.
Feedback omits prompts, responses, and free-text reasons. Missing-agent
records redact secret, person, path, and source/content patterns, retain a
redaction summary, and assert that raw sensitive values are excluded.

**Current:** research and preview prompts receive only their documented
allowlisted context. GitHub preview/search/link operations use bounded saved
fields and explicit user actions.

**Current:** development regression callbacks use no bearer secret. The visible
Chat handoff contains only non-secret run, correlation, and request IDs plus
instructions to call the Management-owned completion tool. The extension-owned
correlation registry requires the exact active typed tuple before a 30-minute
expiry and writes terminal state atomically, rejecting duplicate, late,
cancelled, expired, or mismatched callbacks.

**Known limitation:** VS Code language-model tool input is model-authored and
visible in Chat context, so no secure hidden challenge or one-time capability
can be passed through that API without exposing it. Callback evidence is
therefore explicitly `coordinator-attested`, not host-observed and not
caller-authenticated. A caller with the visible tuple can attempt a callback;
this contract authenticates only the active workflow linkage, not the caller.

## Outbound actions

**Contract:** GitHub mutations and automatic issue submission are not
implemented. GitHub marker search and explicit refresh are read-only.
Marketplace opens and plugin installation entry points require an explicit
action. A future filing route requires separate authorization.

**Current:** VS Code retains trust/confirmation for marketplace/plugin deep
links. The extension does not persist GitHub tokens or request OAuth scopes.
Authentication, rate-limit, offline, and not-found results preserve prior
local linkage and store only a sanitized error.

## Operational authorization

**Contract:** workers preserve unexpected worktree changes and scope. They must
not treat a shared or dirty checkout as evidence of agent error. Missing
authorization, contradictory requirements, unknown state, or destructive
operations stop with the smallest required input.

**Contract:** runtime fallback after failure is allowed only with typed
evidence that no worker tool ran. It is prohibited after tool-capable action
or an ambiguous failure.

## Future controls

**Proposed:** the [Aro Evolution roadmap](../self-improvement-roadmap.md#security-and-isolation)
owns future identity, tenant isolation, sanitized knowledge exchange,
fine-tuning controls, rollback, and kill switches. Proposed controls are not
claims about the current extension.

