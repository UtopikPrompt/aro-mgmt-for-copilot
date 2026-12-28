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

**Current:** quality-learning evidence is kept in extension `globalState` on
this machine and is not registered for Settings Sync. It holds at most 500
results with only domain, numeric complexity and quality values, model
identities, request IDs, hashes, and timestamps: no prompts, responses, or free
text. Routing Insights can turn learning off or reset the evidence after a
confirmation. Model confirmations are user attestations, not host proof.

**Current:** model inventory snapshots contain only exact `vendor` and `id`.
Feedback omits prompts, responses, and free-text reasons. Missing-agent
records redact secret, person, path, and source/content patterns, retain a
redaction summary, and assert that raw sensitive values are excluded.

**Current:** preview prompts receive only their documented
allowlisted context. GitHub preview/search/link operations use bounded saved
fields and explicit user actions.

**Current:** development regression opens real Copilot Chat in the contributed
Aro mode. Aro's callback tool is available only in the disposable development
overlay. The extension validates the exact attempt IDs and structured result;
it does not capture Chat responses or claim transcript-level observation.
Correlation state is one-active-correlation and time-bounded; terminal writes
are atomic. Raw prompts, transcripts, credentials, file content, and absolute
paths are not retained.

**Known limitation:** receiving a valid completion-tool invocation confirms
only that the callback reached the extension. It is not independent
verification of the Chat transcript, model identity, or truthfulness of Aro's
result; the prompt requires the callback only after actual completion, and a
missing callback remains UNKNOWN rather than being inferred from Chat state.

## Outbound actions

**Contract:** GitHub mutations and automatic issue submission are not
implemented. GitHub marker search and explicit refresh are read-only.
Marketplace opens and plugin installation entry points require an explicit
action. A future filing route requires separate authorization.

**Current:** Evolution proposals are stored only in workspace state. Their
upstream issue preview is built locally, and a GitHub draft opens only after a
confirmed user action.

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

