# Aro Management Technical Overview

- **Audience:** Maintainers, extension contributors, and operators.
- **Owner:** Aro Management maintainers.
- **Status:** Current summary; focused documents own their topics.
- **Source of truth:** [Documentation hub](README.md).
- **Related links:** [Approved execution flow](approved-execution-flow.md), [Aro Evolution roadmap](self-improvement-roadmap.md), [Repository README](../README.md).

This page is the landing page for the current management extension. It does
not redefine the orchestration lifecycle. For planning, approval, exact route
invocation, completion, and Judge gates, use the
[Approved Aro execution flow](approved-execution-flow.md).

## Documentation status

| Area | Status | Authority |
| --- | --- | --- |
| Cross-page UX and provenance presentation | **Approved contract** | [Aro UX and provenance contract](architecture/aro-ux-contract.md) |
| Extension architecture and boundaries | **Current** | [System architecture](architecture/system-architecture.md) |
| State formats and runtime contracts | **Current / Contract** | [Runtime contracts and state](architecture/runtime-contracts-and-state.md) |
| Agent discovery and classification | **Current** | [Agent inventory and classification](agents/agent-inventory-and-classification.md) |
| Model selection and dispatch | **Current / Contract** | [Model routing](models/model-routing.md) and [Approved execution flow](approved-execution-flow.md#4-model-and-worker-routing) |
| Capability declarations and transfer | **Current** | [Model capabilities and domain evidence](models/model-capability-research.md) |
| Outcome evidence and feedback | **Current / Proposed** | [Routing observability and feedback](operations/routing-observability-and-feedback.md) |
| Diagnostics, health, and repair | **Current** | [Diagnostics and health](operations/diagnostics-and-health.md) and [Troubleshooting](operations/troubleshooting.md) |
| Missing-agent requests | **Current** | [Missing-agent requests](requests/missing-agent-requests.md) |
| Privacy and trust boundaries | **Current / Proposed** | [Privacy and security](security/privacy-and-security.md) |
| Testing | **Current / Proposed** | [Testing and validation](testing/testing-and-validation.md) |
| Evolution lifecycle, privacy, and UX | **Current / Contract** | [Aro Evolution specification](aro-evolution-scopes-and-ux.md) |
| Agent evolution, memory, MCP, and future ownership | **Proposed** | [Aro Evolution roadmap](self-improvement-roadmap.md) |

## Current implementation summary

**Current:** Aro Management is a VS Code extension with host-aware agent
discovery, inventory and classification controls, a Routing Matrix, model
capabilities, deterministic dispatch preparation, routing and
Judge evidence, privacy-bounded feedback and missing-agent requests, and
diagnostics. Contributed Aro, Preflight Judge, and Quality Judge agents live beside the extension; Aro Agents and Aro
Skills native plugins remain separate and optional.

**Contract:** Aro is a coordinator. Workers own bounded execution, only runtime-
exposed specialists may be dispatched, and a `ready` preparation immediately
leads to the exact worker or Judge invocation. Completion is recorded only
after that invocation returns.

**Current:** Aro dynamically ranks every eligible, non-disabled model for each
domain. Candidates order by user-confirmed local quality for similar task
complexity, then domain quality, then comparable benchmark evidence, then
credits. See [Model routing](models/model-routing.md). Dispatch
lifecycle records require exact plan approval and coordinator-attested
invocation returns; that attestation is not host-observed proof.

**Proposed:** extension-host end-to-end testing and the broader evolution
architecture are future work. Their status and authority are documented in the
[testing plan](testing/testing-and-validation.md) and
[Aro Evolution roadmap](self-improvement-roadmap.md).

The [Aro Evolution specification](aro-evolution-scopes-and-ux.md) defines the
current review-first dashboard, privacy-safe aggregate evidence, explicit
Workspace/User definition installation, New/Update/Publication lifecycle, and
no-auto-publish boundary. Real Agent and Skill approvals write definitions;
Publication approvals remain review-only. Features not yet evidenced by the
implementation remain contracts or gaps rather than current claims.

## Runtime and worktree boundaries

**Current:** disk catalog discovery is not runtime-exposure attestation.
Model inventory is identity-only, host-local, and freshness-limited.
Marketplace and native-plugin actions are user-gated, and the extension does
not infer a resolved model from a requested model.

**Contract:** unexpected staged, unstaged, untracked, or newly appearing edits
are not evidence of agent error. Workers re-inspect status and diffs, preserve
unrelated work, proceed only on a non-overlapping scope, and stop for the
smallest necessary decision on genuine conflict. This requirement is
normative in the [Approved execution flow](approved-execution-flow.md#1-scope-and-authorization).

## Extension surfaces

The Management view groups current features as Agents, Model Policy, and
Operations. Details and state keys are owned by the focused documents:

- [Agent inventory and classification](agents/agent-inventory-and-classification.md)
- [Model routing](models/model-routing.md)
- [Model capabilities and domain evidence](models/model-capability-research.md)
- [Routing observability and feedback](operations/routing-observability-and-feedback.md)
- [Diagnostics and health](operations/diagnostics-and-health.md)

## Missing-agent requests

**Current:** a confirmed `NO_RIGHT_FIT` can be stored as a bounded,
privacy-safe request, reviewed locally, and optionally used to prepare a GitHub
draft. Recording, review, edit, suppress, defer, marker search, and issue
linking are separate operations; no GitHub mutation or browser opening occurs
automatically.

The canonical request shape, lifecycle, repair behavior, and outbound gates are
documented in [Missing-agent requests](requests/missing-agent-requests.md).
Privacy constraints are in [Privacy and security](security/privacy-and-security.md).

## Canonical references

- [Approved execution flow](approved-execution-flow.md) — authoritative lifecycle, routing, and verdict contracts.
- [Canonical source](canonical-source.md) — canonical marketplace references.
- [Aro Evolution specification](aro-evolution-scopes-and-ux.md) — authoritative
  Evolution lifecycle, privacy, and UX contract.
- [Aro Evolution roadmap](self-improvement-roadmap.md) — authoritative proposed future architecture and implementation handoff.
- [Documentation hub](README.md) — audience-oriented documentation index.
