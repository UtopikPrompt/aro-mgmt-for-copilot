# Aro ecosystem services

- **Audience:** Users, operators, reviewers, and contributors.
- **Owner:** Aro Management maintainers.
- **Status:** Current service map; future boundaries are explicitly labeled.
- **Source of truth:** Checked-in implementation, focused Aro Management
  documentation, and the external repositories named below.
- **Related links:** [Documentation hub](README.md), [Technical overview](technical-overview.md),
  [Approved Aro execution flow](approved-execution-flow.md), [Aro Evolution roadmap](self-improvement-roadmap.md).

This page identifies the canonical Aro ecosystem services and keeps ownership,
distribution, runtime activation, publication, and data sharing separate. It
does not promote a catalog entry, repository, or proposed architecture into an
implemented or authorized capability.

## Status terms

- **Implemented** — current behavior or a package target is evidenced by the
  checked-in implementation. Package contents may still be owned by an
  external repository.
- **Partial** — a current implementation exists for part of the named
  responsibility, but the complete service or independent boundary does not.
- **Proposed** — an approved direction or architecture is documented, but no
  current activation or release is claimed.
- **External** — the authority is owned outside Aro Management, such as a host
  platform, marketplace, provider, or named human approver.

## Canonical service map

| Service | Status | Responsibility | Activation boundary |
| --- | --- | --- | --- |
| **Aro Management** | **Implemented** | Coordinates Aro dispatch, worker and model policy, Judges, local evidence, requests, diagnostics, and marketplace entry points. | Extension activation does not prove an agent or model is live. Only a currently runtime-exposed worker and exact route may be prepared or dispatched. |
| **Aro Learning** | **Partial** | Supplies the local, bounded quality-evidence loop used for model ranking. No separate Aro Learning package or service is evidenced in this repository. Broader memory, knowledge exchange, and training responsibilities are not implemented here. | Learning starts and stops through the local evidence setting. It does not activate a worker, model, memory service, or cross-workspace exchange. |
| **Aro Evolution** | **Partial** | The current Management UI reviews proposals and explicitly installs Agent/Skill definitions. The separately proposed service owns human approval records, signed releases, workspace memory, MCP activation, sanitized knowledge exchange, fine-tuning, snapshots, rollback, and evolution audit. | Local definition installation does not activate a worker or publish a release. The future Evolution service may request, but not directly apply, live activation; only Management may activate a verified signed release. |
| **Aro Agents** | **Implemented** | Provides independently installable specialist worker definitions for the Copilot runtime. It is distinct from the Aro, Generalist, Preflight Judge, and Quality Judge agents contributed directly by Aro Management. | Installation, disk discovery, and catalog metadata do not establish runtime exposure or routing authorization. Aro dispatches only an exact candidate supplied by the active runtime. |
| **Aro Skills** | **Implemented** | Provides independently installable reusable workflow skills. Skills do not own runtime dispatch or model policy. | Marketplace installation is not skill authorization or activation. The active Copilot host and applicable policy determine runtime use. |
| **Aro Agent Monitor** | **Implemented** | Provides the live Copilot session-monitoring canvas. | Monitoring is observational and does not route, approve, install, or activate workers. Aro Management exposes install and update entry points but cannot attest native plugin runtime exposure from VS Code extension metadata. |
| **Aro Marketplace** | **External** | Supplies the canonical discovery and installation source for Aro Agents, Aro Skills, and Aro Agent Monitor. | Registering the marketplace only makes its entries discoverable. Opening an install path is an explicit, host-confirmed operation; neither action activates or authorizes a capability. |
| **External providers and platforms** | **External** | VS Code and GitHub Copilot own the active extension, agent, tool, and model surfaces. GitHub and model or MCP providers own their services, authentication, and availability. | Provider or host inventory is boundary evidence, not permission for a desired action. Current Management integrations do not store provider credentials. Proposed MCP use remains default-deny and Evolution-owned until separately implemented. |
| **Human governance** | **External** | Users, operators, repository maintainers, and named approvers own confirmations, policy choices, release approval, privacy decisions, and consequential consent. | No agent, Judge, marketplace entry, or automated proposal may replace required human approval. Current actions such as marketplace installation and GitHub drafts remain explicit user actions. |

## Service evidence

### Aro Management

**Evidence locations:**

- `package.json` — extension identity, activation events, commands, tools, and
  contributed agents.
- `src/extension.js` and `src/agent-manager.js` — host integration, catalog,
  policy, preparation, and dispatch coordination.
- [Approved Aro execution flow](approved-execution-flow.md) — authoritative
  coordination lifecycle and return-gated completion.
- [System architecture](architecture/system-architecture.md) — current
  discovery, policy, observability, request, and host boundaries.

The Management service owns live routing authority and governance evidence. It
must remain usable without Aro Evolution.

### Aro Learning

**Evidence locations:**

- `src/quality-evidence.js` — bounded, local quality observations used in model
  ranking.
- `src/quality-evidenceView.js` — learning toggle, model confirmation, ratings,
  and reset controls.
- [Privacy and security](security/privacy-and-security.md) — current data
  minimization and the local-only learning boundary.
- [Aro Evolution roadmap](self-improvement-roadmap.md#workstreams) — proposed
  workspace memory, sanitized knowledge exchange, and fine-tuning scope.

Current learning stores no prompts, responses, or free text, is capped in
`globalState`, and is not registered for Settings Sync. The current mechanism
is a Management-owned ranking input; it is not a standalone training,
cross-workspace, or shared-knowledge service.

### Aro Evolution

**Evidence location:**

- [Aro Evolution lifecycle, privacy, and UX specification](aro-evolution-scopes-and-ux.md)
  — authoritative current local dashboard, capability fingerprints, aggregate
  evidence, explicit definition installation, proposal types, consent,
  deletion, and no-auto-publish boundary.
- [Aro Evolution roadmap](self-improvement-roadmap.md) — the authoritative
  proposed ownership split, workstreams, release process, acceptance gate, and
  rollback contract.

The roadmap is a proposal and says that implementation is not authorized by the
document itself. Evolution must not dispatch workers, alter live routing, or
write agent definitions directly. Management validates and performs live
activation and runtime rollback; Evolution owns proposal, approval, release,
snapshot, and restoration state.

The lifecycle specification adds a stricter UI and privacy boundary: the
dashboard is review-first, Agent or Skill definitions change only after explicit
approval and a per-attempt scope choice, request text is transient and
discarded, evidence is aggregate, and publication never runs automatically.
This bounded local installation flow does not authorize the future Evolution
service to mutate source or activate runtime behavior.

### Aro Agents, Aro Skills, and Aro Agent Monitor

**Evidence locations:**

- `src/marketplace-catalog.js` — canonical package names, versions, repository
  references, and install paths exposed by Aro Management.
- `src/marketplace-notification.js` and `src/extension.js` — explicit
  marketplace, install, refresh, and update entry points.
- [Agent inventory and classification](agents/agent-inventory-and-classification.md) —
  disk discovery and runtime-exposure boundaries.
- [Diagnostics and health](operations/diagnostics-and-health.md) — why native
  plugin installation and runtime exposure may remain Unknown.
- [Aro Agents repository](https://github.com/UtopikPrompt/aro-agents-for-copilot)
- [Aro Skills repository](https://github.com/UtopikPrompt/aro-skills-for-copilot)
- [Aro Agent Monitor repository](https://github.com/UtopikPrompt/aro-canvas-for-copilot)

Their package repositories own the package contents. Management owns only the
local catalog integration, discovery evidence, and explicit host handoffs.

### Aro Marketplace and external boundaries

**Evidence locations:**

- `src/marketplace-detection.js` — exact canonical marketplace reference and
  registration behavior.
- `src/marketplace-catalog.js` and `src/marketplace-notification.js` — discoverable
  items and host installation links.
- [Canonical source](canonical-source.md) — canonical marketplace reference.
- [Privacy and security](security/privacy-and-security.md) — outbound-action
  and provider trust boundaries.
- [Aro Marketplace repository](https://github.com/UtopikPrompt/aro-marketplace)

Marketplace registration, GitHub, model providers, MCP providers, VS Code,
and Copilot Chat are separate external boundaries. A successful link or catalog
operation must not be interpreted as provider authentication, package
activation, runtime exposure, or a completed external side effect.

### Human governance

**Evidence locations:**

- [Approved Aro execution flow](approved-execution-flow.md) — authorization,
  read-only planning, Judge verdicts, and worktree preservation.
- [Aro Evolution roadmap](self-improvement-roadmap.md#ownership-matrix) —
  external human approval, signed releases, and activation ownership.
- [Missing-agent requests](requests/missing-agent-requests.md) — local review
  and click-gated GitHub actions.
- [Privacy and security](security/privacy-and-security.md) — explicit
  marketplace actions and user-controlled learning.

Human governance is not an agent role or an installable plugin. It remains an
external authority applied at the action's relevant approval boundary.

## Lifecycle boundaries

The lifecycle terms below are deliberately separate:

| Stage | Meaning | Boundary |
| --- | --- | --- |
| **Discovery** | Find an available repository, marketplace entry, disk artifact, contributed definition, or live host identity. | Discovery is evidence only. It does not install, expose, authorize, or activate the discovered item. |
| **Installation** | Place a host-supported extension, plugin, skill package, or other artifact into the user's environment. | Installation is explicit and performed through the active host. It remains separate from runtime authorization and does not prove that the host currently exposes the artifact. |
| **Activation** | Make an installed or contributed capability eligible for a bounded live use. | Runtime exposure and policy are required. Proposed evolution releases additionally require exact signed evidence, target scope, prior state, and human approval before Management can activate them. |
| **Publication** | Make a package, definition, marketplace entry, or signed release available for another lifecycle stage. | Package publication is owned by the relevant external publisher. Evolution publication is proposed and requires immutable signed release state; quality observations are not published artifacts. |
| **Sharing** | Move evidence, knowledge, or an artifact across a local, workspace, tenant, or organizational boundary. | Marketplace installation is distribution, not knowledge sharing. Current learning evidence is local and not synchronized; cross-workspace knowledge sharing is proposed, opt-in, sanitized, provenance-linked, and Evolution-owned. |

For activation decisions, the strict order is:

1. Discover identity and provenance.
2. Verify that installation exists when installation is required.
3. Verify current runtime exposure and applicable policy.
4. Obtain human authorization when the operation is consequential.
5. Prepare an exact bounded route or approved release.
6. Activate only through the authoritative service, then record observable
   evidence.

No stage may be skipped or inferred from completion of an earlier stage.

## Recursive Self-Improvement

**Status:** **Proposed**

Controlled Recursive Self-Improvement (RSI) is a proposal and measurement
pipeline, not an authority to change the running system. Automatic work ends
at a notification; every promotion step remains separate and human-gated. It
follows the route, approval, and completion boundaries in the
[Approved Aro execution flow](approved-execution-flow.md#5-ready-transition-and-exact-invocation)
and must satisfy the roadmap's
[Complete activation contract](self-improvement-roadmap.md#complete-activation-contract)
before any future activation.

### Controlled stages

Automatic stages:

| Stage | Permitted result |
| --- | --- |
| **Observe** | Record bounded, non-secret quality and operational signals. |
| **Learn** | Aggregate permitted measurements without retaining restricted input. |
| **Detect** | Identify a potential improvement, regression, or confidence gap. |
| **Propose** | Produce a non-executable, reviewable candidate recommendation. |
| **Evaluate** | Check the recommendation against approved criteria and held-out evidence. |
| **Notify** | Present the evidence and required decision to a human reviewer. |

Separate human-gated stages:

| Stage | Required boundary |
| --- | --- |
| **Approve** | A human explicitly accepts the exact proposal scope and evidence. |
| **Release** | An authorized release is produced with the required signatures and rollback evidence. |
| **Activate** | The authoritative Management service activates only that exact approved release. |
| **Re-measure** | A human-authorized check compares post-activation behavior with the baseline. |
| **Rollback** | A human-authorized operation restores the previous snapshot when rollback criteria are met. |

```mermaid
flowchart LR
    subgraph Automatic["Automatic: proposal and notification only"]
        Observe --> Learn --> Detect --> Propose --> Evaluate --> Notify
    end

    subgraph Human["Separate human-gated promotion"]
        Approve --> Release --> Activate --> Remeasure["Re-measure"]
        Remeasure -->|Rollback criteria met| Rollback
        Remeasure -->|Accepted| Continue["Continue approved release"]
    end

    Notify -->|Explicit human decision required| Approve
```

The Mermaid flowchart syntax has been reviewed only; rendering is unverified.

### Non-negotiable restrictions

- RSI must not store prompts, diffs, or secrets.
- RSI must not replace a live route or provide another route outside the
  authoritative routing service.
- The active worker and model route is immutable for that dispatch; RSI
  observations may affect only a separately authorized future dispatch or
  release.
- RSI must not mutate source code, agent definitions, skills, models, settings,
  or temperature.
- RSI must not mutate GitHub repositories, issues, pull requests, releases, or
  package publications.
- RSI must never activate a proposal automatically. No metric improvement,
  completed evaluation, or prior stage is activation authority.
