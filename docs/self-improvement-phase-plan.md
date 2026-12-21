# Aro Evolution Phase Plan: P7 Controlled Independent NO-GO

**Generated purpose:** Planning and handoff record for the P0-P7 Evolution
delivery sequence, with explicit implementation boundaries and safety gates.
**Status:** **P7 CONTROLLED INDEPENDENT NO-GO REHEARSAL** — P0-P6 evidence
remains bounded, while P7 is now represented only by a static standalone/paired
compatibility check and a zero-mutation NO-GO rehearsal. It is not activation,
publication, or deployment authorization.
**Sources:** [Aro Evolution Roadmap](self-improvement-roadmap.md) and
[Aro Evolution Implementation Plan](self-improvement-implementation-plan.md)
**Operational state:** No later phase is implemented or runtime-validated by
this document.

## P0 — Complete

P0 is **COMPLETE**, with final Quality Judge verdict **APPROVED**. Its scope is
limited to:

- lifecycle and governance foundations;
- a maximum of five selected resources, including migration of legacy values
  6-10 to the current bounded behavior;
- exact model and scope identity;
- a forward-only version and deprecation lifecycle.

The unrelated baseline `Model Capability Researcher` test failure is recorded
separately and is not part of the P0 failure scope or this approval.

## P1 — Next: packageable Evolution extension shell

P1 delivers a packageable but **non-operational** Evolution extension shell.
It establishes installable structure and read-only inspection only; it does not
enable Evolution behavior.

### In scope

- extension package metadata;
- extension and runtime entrypoints;
- versioned state and audit interfaces;
- health and status commands or views;
- proposal inspection without mutation;
- focused tests for package, lifecycle, interface, and safety boundaries.

### Excluded

- live activation or activation preparation that changes runtime behavior;
- MCP execution;
- durable memory;
- model or knowledge training;
- Marketplace publication or deployment;
- direct routing mutation or Management authority mutation.

### Acceptance

- The Evolution extension package activates independently as an extension;
  this is package/runtime activation, not Evolution operational activation.
- Aro Management remains fully operational without Evolution installed or
  active.
- The shell exposes zero operational mutation commands.
- Restart coverage proves a safe, repeatable inactive startup state.
- Schema-version conflict coverage fails closed.
- Quarantine coverage isolates incompatible or unsafe state without
  operational fallback.

## P2-P7 milestone sequence

| Phase | Milestone | Exit condition |
|---|---|---|
| **P2** | Authenticated Management ↔ Evolution boundary | Versioned identity, authorization, audit, failure, and compatibility contracts pass contract tests before either side performs operational integration. |
| **P3** | Activation, rollback, and recovery | Separate authorities and approvals govern reversible activation; rollback and recovery remain rehearsable and do not bypass the baseline fallback. |
| **P4** | Controls and monitoring | Permission controls, health, drift, audit, kill switches, and safety observability are available without automatic promotion. |
| **P5** | Sandboxed MCP | MCP execution is limited to authenticated, allowlisted, audited sandboxes with bounded credentials and explicit activation. |
| **P6** | Persistence, knowledge, and training | Durable state, privacy-safe knowledge exchange, and candidate-only training interfaces satisfy consent, lineage, retention, and promotion controls. |
| **P7** | Distribution and rehearsal | Packaging, release verification, compatibility rehearsal, rollback rehearsal, and controlled handoff are proven; publication and deployment remain separately authorized from activation. |

The P7 implementation is intentionally fail-closed: structural boundary
identity is false, fixture and approval are independently signed, the executor
is disabled with zero P3 adapter calls and zero mutation, every P4 capability
is blocked, P5/P6 are unavailable, and the terminal result is blocked/NO-GO
with no promotion or activation. Static manifests are checked standalone and
paired without `extensionDependencies`, package dependencies, runtime
import/call, VSIX, or extension runtime registration.

### P5 sandbox evidence contract

The Management P5 lane validates evidence only. It accepts exact
tenant/workspace/environment, actor, and request correlation; opaque credential
and provider references; immutable `audit://` allowlist, policy, resource,
cleanup, termination, argument, and audit references; and categorical completed
cleanup/termination states. Unknown fields and raw secrets, errors, arguments,
outputs, or secret-bearing text fail closed.

P5 evidence must state `realFilesystemIsolation: false`,
`realProcessIsolation: false`, `realNetworkIsolation: false`, and
`productionSecretProvider: false`. It must also retain
`secretValueExcluded: true`, `secretReleased: true`,
`rawSecretExcluded: true`, `executionRequested: false`,
`liveMutation: false`, and `activation: false`. Nested sandbox, secret-resolution,
and call-audit records must match the aggregate scope, actor, and request.

These Management validators are pure. Management does not import or invoke
Evolution, execute a sandbox, resolve a production secret, register extension
settings/commands/packages, access the network, or add filesystem/process
dependencies. Live sandbox activation remains outside this contract.

## Dependencies and parallel work

- P1 establishes the package and interface baseline. No operational phase may
  depend on an unversioned P1 interface.
- P2 is the integration dependency for P3-P7. Later contract drafts may proceed
  in parallel, but implementation cannot cross the boundary until P2 is
  approved.
- P3 and P4 may be designed in parallel after P2 contracts stabilize, but
  monitoring and recovery controls must be exercised before P5-P7 exit.
- P5 and P6 may use parallel implementation tracks, provided MCP, memory,
  knowledge, and training remain isolated from routing and proposal authority.
- P7 depends on the evidence and release artifacts from P3-P6.
- Every phase requires its own preflight and final Quality gate plus explicit
  scope evidence. Judge approval does not replace human approval.

## Safety model

- Proposal approval and activation approval are separate decisions with
  separate audit records and authorities.
- The existing Management baseline remains the fallback. Evolution absence,
  incompatibility, conflict, restart failure, or quarantine must not disable
  baseline routing.
- Preflight gates validate scope, identity, schema, dependencies, and excluded
  effects before implementation; final gates validate evidence, tests, diff
  scope, and rollback readiness before exit.
- Proposal generation, release readiness, and judge approval never perform
  automatic promotion.
- Publication, Marketplace availability, and deployment do not equal
  activation. Operational activation requires a distinct exact approval and
  command after the applicable release and safety gates.

## Next action

After creation of this document, begin **P1 read-only planning and preflight**.
That work must define the package shell, entrypoints, interface versions, and
focused acceptance tests without implementing runtime behavior, mutation, live
activation, publication, or deployment.
