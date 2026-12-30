# System architecture

- **Audience:** Maintainers and extension contributors.
- **Owner:** Aro Management maintainers.
- **Status:** Current architecture summary.
- **Source of truth:** `package.json`, `src/extension.ts`, and `src/agent-manager.ts`.
- **Related links:** [Technical overview](../technical-overview.md), [Runtime contracts and state](runtime-contracts-and-state.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Current boundaries

**Current:** Aro Management owns VS Code configuration UI, agent catalog
discovery, model policy, capability declarations and transfer, dispatch coordination, local
evidence stores, missing-agent review, marketplace entry points, diagnostics,
and contributed Aro/Judge agents.

**Current:** Copilot Chat provides the active model inventory and runtime agent
surface. Aro Agents, Aro Skills, and Aro Agent Monitor are independently
installed native Agent Plugins; this extension cannot reliably inventory their
runtime exposure from disk.

**Current:** `src/agent-manager.ts` contains normalization, policy, discovery,
classification, request, and dispatch-domain contracts. `src/extension.ts`
integrates VS Code activation, commands, views, Memento state, and host APIs.
Focused modules own inventory snapshot validation, capability transfer,
marketplace detection/notification, display aliases, and diagnostics.

## Component boundaries

| Boundary | Owns | Must not infer |
| --- | --- | --- |
| Discovery/catalog | Disk and contribution metadata, aliases, classifications | Current Copilot runtime exposure |
| Model inventory | Identity-only `{vendor,id}` snapshot from the active host | A resolved model after dispatch |
| Policy/preparation | Candidate filtering, tool coverage, exact `modelArgument` | Worker selection or runtime exposure |
| Observability | Outcomes, Judge context/verdicts, and feedback | Model quality merely from unverified feedback |
| Requests | Sanitized local records and click-gated GitHub reads/drafts | Automatic issue creation or mutation |
| Diagnostics | Extension, app, remote, workspace, and plugin-attestation status | Native-plugin installation from VS Code extension metadata |

## Host model

**Current:** discovery and inventory use the active extension host. In a remote
window, the extension derives home, workspace, and global-storage paths from
that host and does not probe a local UI host. Selected-Chat fallback is therefore
host-local.

**Contract:** exact runtime worker exposure remains Aro's responsibility. The
catalog is evidence for identity and declarations, never authorization to
route to a disk record.

## Lifecycle

The extension prepares and records dispatches but does not own the normative
orchestration sequence. Follow the
[Approved execution flow](../approved-execution-flow.md) for planning, Judge
approval, ready invocation, execution, return-gated completion, and reroutes.

## Proposed separation

**Proposed:** the [Aro Evolution roadmap](../self-improvement-roadmap.md) owns
future repository splitting, shared integration domain, memory, MCP,
sanitized knowledge exchange, fine-tuning, and rollback.

