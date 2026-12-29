# Aro Management documentation

- **Audience:** Users, operators, reviewers, and contributors.
- **Owner:** Aro Management maintainers.
- **Status:** Current documentation index.
- **Source of truth:** Focused pages below; normative workflow links to [Approved Aro execution flow](approved-execution-flow.md).
- **Related links:** [Technical overview](technical-overview.md), [Repository README](../README.md), [Aro Evolution roadmap](self-improvement-roadmap.md).

Labels used by the documentation:

- **Current** — observed in the checked-in implementation.
- **Contract** — required behavior for consumers and orchestrators.
- **Implementation gap** — documented contract not yet fully enforced.
- **Proposed** — approved direction or plan, not implemented behavior.

## Start here

- [Technical overview](technical-overview.md) — concise status map and links.
- [Aro user controls](controls.md) — Control Center, Routing Matrix, settings,
  routing observability, evolution, judge metrics, and diagnostics.
- [Aro ecosystem services](ecosystem-services.md) — canonical service ownership,
  status, activation, publication, and sharing boundaries.
- [Approved Aro execution flow](approved-execution-flow.md) — authoritative lifecycle and verdict workflow.
- [Canonical source](canonical-source.md) — canonical marketplace source.

## Architecture and contracts

- [Full TypeScript and Lit migration plan](architecture/typescript-lit-migration-plan.md) — proposed gate for complete extension and webview conversion
- [Aro UX and provenance contract](architecture/aro-ux-contract.md) — cross-page
  automatic behavior, provenance states, accessibility, and validation rules.
- [System architecture](architecture/system-architecture.md)
- [Runtime contracts and state](architecture/runtime-contracts-and-state.md)

## Agents and models

- [Agent inventory and classification](agents/agent-inventory-and-classification.md)
- [Model routing](models/model-routing.md)
- [Model capabilities and domain evidence](models/model-capability-research.md)

## Operations

- [Routing observability and feedback](operations/routing-observability-and-feedback.md)
- [Diagnostics and health](operations/diagnostics-and-health.md)
- [Troubleshooting](operations/troubleshooting.md)

## Evolution, trust, and validation

- [Missing-agent requests](requests/missing-agent-requests.md)
- [Privacy and security](security/privacy-and-security.md)
- [Testing and validation](testing/testing-and-validation.md)
- [Regression status and runner](testing/regression-runner.md) — production-safe status and development-only executable workflow
- [Manual regression prompts](testing/regression-prompts.md)

## Future work

- [Aro Evolution roadmap](self-improvement-roadmap.md) is the authority for
  proposed extension splitting, governed evolution, memory, MCP, knowledge
  sharing, fine-tuning, and rollback.

