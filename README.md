# Aro Management for Copilot

Manage your Aro agent ecosystem in VS Code: assign agent domains, manage model
enablement, discover model capabilities, and review routing outcomes.

![Aro Management for Copilot banner](resources/banner.jpg)

> **🛠️ Aro Marketplace** </br>
> 📦 Discover and install agents and skills from the official repository.</br>
> 🔗 <a href="https://github.com/UtopikPrompt/aro-marketplace">Explore the Aro Marketplace ↗</a>

## How Aro works

Aro is a thin coordinator: it frames and routes work, while the selected
specialist owns the bounded plan and execution. Non-trivial, multi-domain,
high-stakes/high-precision, uncertain, or consequential requests trigger
competitive read-only planning with the same evidence and criteria for every
candidate. The **Aro · Preflight Judge** approves one exact plan; the
**Aro · Quality Judge** reviews the actual returned result when a final gate
applies.

After a `ready` preparation, Aro immediately invokes the exact selected
worker/model route and does not call completion before that invocation
returns. Model precedence is live inventory, locally known identities, then
active host; degraded routes remain explicitly unverified and remote/SSH host
fallback is host-local. Every eligible model is a candidate in every domain.
Other models rank dynamically by quality you have confirmed for similar tasks,
then benchmark evidence, then lowest credits. Aro owns task-to-agent and
task-to-model selection.
Invocation returns are recorded from an explicit coordinator attestation plus
result hash; that attestation is not host-observed proof.

See [Approved Aro execution flow](docs/approved-execution-flow.md) for the
authoritative workflow and verdict contracts. The other summaries and agent
instructions link to that source of truth.

Aro Management also contributes **Aro · Generalist** as a built-in last-resort
worker, so Aro can fall back to it when the specialist Agent Plugin is not
installed or unavailable. It never replaces the normal specialist roster.

Execution never treats an unexpected file/worktree change as proof of agent
error. Aro requires workers to re-inspect status and diffs, reassess scope, and
preserve unrelated or newly appearing work; a genuine overlap stops with a
focused request for the smallest needed decision.
A dirty worktree or another change in the same file is not itself a conflict:
workers inspect the actual target hunks and integrate non-overlapping changes
without interrupting the user.

Separate parallel sessions use dedicated sibling worktrees and
`aro/session/<session-id>` branches. Aro provides
`npm run worktree:create`, `npm run worktree:list`, and
`npm run worktree:cleanup` helpers. Cleanup removes only a registered,
clean worktree and preserves its branch and commits by default. Dirty,
unregistered, or already-absent worktrees are not forcibly removed.

## What you can do

- **Agent inventory** — Browse configured and discovered agents, review their capabilities, and manage supported visibility settings.
- **Model routing** — Organize model candidates for different kinds of work.
- **Model capabilities** — Declare model strengths and transfer capability declarations by provider.
- **Routing Insights** — Review routing outcomes and optional user feedback under Operations.
- **Regression status** — Production exposes an Operations status page with development setup instructions. The development-only runner opens real Copilot Chat in the contributed Aro mode and advances a selected batch only after Aro's validated completion callback. Reload never resumes it. See [the runner guide](docs/testing/regression-runner.md).
- **Evolution** — Review New, Update, and Publication candidates from
  aggregate, privacy-safe evidence. Explicit approval of an Agent or Skill asks
  for Workspace or User scope and writes the proposed definition; Publication
  remains review-only and is never automatic. See the
  [authoritative Evolution specification](docs/aro-evolution-scopes-and-ux.md).
- **Requests** — Review privacy-safe `NO_RIGHT_FIT` and missing-agent requests. GitHub actions are click-gated, and nothing is created, submitted, or commented on automatically. See [Missing-agent requests](docs/technical-overview.md#missing-agent-requests).
- **Built-in diagnostics** — Check extension setup and quickly share diagnostic information.
- **Marketplace** — Install, reinstall, or update Aro Agents, Aro Skills, and Aro Agent Monitor directly from the Agents view through the canonical repository `UtopikPrompt/aro-marketplace`. The [Aro Agent Monitor repository](https://github.com/UtopikPrompt/aro-canvas-for-copilot) is available as an item link.

## Screenshots

### Routing matrix

The matrix is on by default. Change its Global default or set a Workspace
on/off setting; **Inherit Global** removes the Workspace setting. When off, workers
use the selected Chat model; changing this switch does not alter saved matrix
assignments.

<img src="resources/routing-matrix.png" alt="Earlier Routing Matrix screenshot; it predates the single per-domain candidate pool" width="800">

## Documentation

- [Documentation hub](docs/README.md) — focused architecture, model, operations, security, and testing guides.
- [Aro Evolution lifecycle, privacy, and UX](docs/aro-evolution-scopes-and-ux.md)
  — authoritative proposal types, transient analysis, aggregate evidence,
  approval/install workflow, storage boundaries, and no-auto-publish rule.
- [Aro ecosystem services](docs/ecosystem-services.md) — canonical service ownership, status, activation, publication, and sharing boundaries.
- [Aro UX and provenance contract](docs/architecture/aro-ux-contract.md) — automatic behavior, cross-page provenance states, optional validation, and accessibility.
- [Regression runner](docs/testing/regression-runner.md) — production status, real Copilot Chat/Aro handoff, callback completion, and safety boundaries.
- [Technical overview](docs/technical-overview.md) — concise status landing page and documentation map.
- [Approved Aro execution flow](docs/approved-execution-flow.md) — authoritative planning, approval, routing, execution, and completion workflow.
- [Aro Evolution roadmap](docs/self-improvement-roadmap.md) — complete implementation plan for governed agent evolution, memory, MCP, knowledge sharing, fine-tuning, and rollback. The [Evolution specification](docs/aro-evolution-scopes-and-ux.md) owns the detailed lifecycle, privacy, and UX contract.
