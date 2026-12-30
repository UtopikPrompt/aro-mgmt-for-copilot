# Aro Evolution Roadmap

**Extension:** Aro Evolution for Copilot  
**Package:** `aro-evolution-for-copilot`

**Status:** Draft proposal  
**Scope:** Four-repository platform plus workspace-local integration  
**Implementation:** Not authorized by this document

> The [Aro Evolution lifecycle, privacy, and UX specification](aro-evolution-scopes-and-ux.md)
> is authoritative for proposal types, transient request analysis, capability
> fingerprints, aggregate evidence, the review-first dashboard, explicit local
> Agent/Skill installation, consent/deletion controls, and the explicit
> no-auto-publish boundary. This roadmap remains authoritative for future service
> ownership, extension split, releases, and activation/rollback.

## Implementation handoff

An implementation agent must treat this document as the authority for repository
boundaries and ownership.

- Implement runtime routing, Judges, agent/model management, and live activation
  in `aro-mgmt-for-copilot`.
- Implement proposals, approvals, evolution state, workspace memory, MCP
  activation, knowledge exchange, fine-tuning, signed releases, and rollback
  snapshots in `aro-evolution-for-copilot`.
- Keep specialist definitions in `aro-agents-for-copilot`.
- Keep reusable skill packages in `aro-skills-for-copilot`.
- Do not implement Aro Evolution functionality inside `aro-mgmt-for-copilot`.
- Do not implement routing or dispatch in `aro-evolution-for-copilot`.
- Do not require both extensions to be installed before existing Aro Management
  routing remains operational.
- Do not add automatic proposal promotion. A human approver and a signed Evolution
  release are mandatory for live activation.

## Purpose

Build a governed proposal-and-evolution platform for the Aro agent ecosystem:

> **Proposal-based, workspace-scoped evolution, human approval, and reversible releases.**

The roadmap covers the complete platform:

- Aro dispatch and routing.
- Preflight and Quality Judges.
- Specialist workers and reusable skills.
- MCP tool integration.
- Workspace memory.
- Sanitized cross-workspace knowledge.
- Controlled fine-tuning.
- Release, rollback, audit, and kill-switch operations.

These capabilities form one complete implementation scope. They must not become
an unsafe coupled implementation batch or enable automatic promotion.

## Planning meaning

This is a single complete implementation plan. It does not mean:

- Immediate production enablement of every capability.
- A bypass of Preflight or Quality gates.
- Automatic promotion of a proposal.
- Source, routing, memory, or model changes being applied directly.
- Coupling evolution directly to live agent behavior.

Delivery work may be parallelized across workstreams. Safety remains
coordinated through shared interfaces and the final promotion gates.

See [Recursive Self-Improvement](ecosystem-services.md#recursive-self-improvement)
for the controlled stage split and non-mutation boundaries.

## Core architecture

The platform is divided into two authoritative domains:

- **Aro Management** is the runtime routing and governance domain.
- **Aro Evolution** is the proposal and release domain.

The domains communicate through versioned contracts but never share mutable
authority directly. One reversible proposal pipeline joins them:

```mermaid
flowchart TD
    Request["Workspace request"]
    Aro["Aro dispatch"]
    Workers["Specialists, skills, and MCP"]
    Judges["Preflight or quality gate"]
    Proposal["Proposal and evidence"]
    Validate["Automated validation"]
    Approval["Human approval"]
    Release["Immutable signed release"]
    Activate["Workspace activation"]
    Monitor["Audit and measurement"]
    Rollback["Rollback or kill switch"]

    Request --> Aro
    Aro --> Workers
    Aro --> Judges
    Workers --> Proposal
    Judges --> Proposal
    Proposal --> Validate
    Validate --> Approval
    Approval --> Release
    Release --> Activate
    Activate --> Monitor
    Monitor -->|Regression or isolation failure| Rollback
```

Neither extension may directly mutate the other extension's authoritative
state. Tenant and workspace identity is the shared boundary, but it is defined
and validated independently in both extensions.

Memory must not become executable behavior without proposal review. MCP
discovery must not imply authorization or availability. Judge approval must not
replace human approval for consequential promotion.

## Repository ownership

| Repository | Responsibility |
|---|---|
| `aro-agents-for-copilot` | Specialist definitions, manifests, worker contracts, validation |
| `aro-mgmt-for-copilot` | Runtime dispatch, Judges, agent/model management, live routing activation, routing observations, diagnostics |
| `aro-skills-for-copilot` | Independent skill packages and compatibility metadata |
| `aro-evolution-for-copilot` | Proposal, approval, signed release, evolution memory, knowledge, fine-tuning, snapshots, rollback state |
| External MCP providers | Capability providers behind explicit authenticated boundaries |

Agent Plugins, Skills, and MCP integrations remain separately actionable. A
marketplace or catalog entry must not activate or authorize a capability.

## Ownership matrix

| Capability | `aro-mgmt-for-copilot` | `aro-evolution-for-copilot` |
|---|---|---|
| Aro dispatch and routing | **Authoritative owner** | Must consume approved routing policies only |
| Preflight and Quality Judges | **Authoritative owner** | May submit evidence and consume verdicts |
| Agent and specialist inventory | **Authoritative owner** | Read-only consumer |
| Routing Matrix and model policy | **Authoritative owner** | May generate proposals; cannot activate them |
| Routing outcomes and Judge evidence | **Authoritative owner** | Receives a privacy-safe copy |
| Workspace and tenant identity | Validates runtime identity | **Authoritative owner for evolution state** |
| Proposal and evidence state | Read-only observer | **Authoritative owner** |
| Human approval state | Provides approver identity and role | **Authoritative owner of approval records** |
| Signed release state | Activation consumer | **Authoritative owner** |
| Workspace activation | **Authoritative owner** | Requests activation; does not apply it directly |
| Workspace memory | No owner; no direct access | **Authoritative owner** |
| MCP credentials and broker state | No owner; no direct access | **Authoritative owner** |
| Fine-tuning datasets and candidates | No owner; no direct access | **Authoritative owner** |
| Sanitized shared knowledge | No owner; no direct access | **Authoritative owner** |
| Rollback snapshot and restore | Performs or validates runtime rollback | **Authoritative owner of snapshot and restore state** |
| Kill switch | Enforces runtime activation stop | **Authoritative owner of evolution kill-switch state** |
| Audit | Records runtime routing and activation evidence | **Authoritative owner of proposal and release audit** |

This table is an implementation boundary, not a feature suggestion:

- Management must not create, approve, or apply proposals.
- Evolution must not dispatch specialists or change live routing.
- The future Evolution service must not bypass Management's explicit approval
  and supported customization-install boundary to write agent definitions or
  source files directly.
- Management must not store MCP credentials, fine-tuning datasets, or workspace memory.
- Only a signed release approved through Evolution may be presented to Management for activation.
- Only Management may activate or deactivate the live routing behavior in a workspace.
- Only Evolution may generate candidate release artifacts.
- Human approval is a required external authority and is not represented as an agent role.

## Extension split

The complete platform is split into two extensions:

### Aro Management for Copilot

Keep the existing runtime and management responsibilities:

- Aro dispatch and routing.
- Preflight and Quality Judges.
- Specialist and agent inventory.
- Agent enablement and catalog metadata.
- Routing Matrix and model policy.
- Model capabilities and capability transfer.
- Routing Health and Routing Insights.
- Optional user feedback.
- Missing-agent requests.
- Marketplace discovery and plugin/skill installation entry points.
- Diagnostics and health checks.

Aro Management owns routing decisions and governance evidence. It must not
directly create proposals, approve releases, apply evolution state, mutate
workspace memory, handle MCP credentials, or train models.

In this repository, implementing routing activation must occur only after a
signed Evolution release passes the shared contract. Existing routing
configuration, agent inventory, and model policy remain operational even when
the Evolution extension is disabled.

### Aro Evolution for Copilot

Create `aro-evolution-for-copilot` for the complete governed-evolution lifecycle:

- Workspace and tenant identity.
- Proposal state and evidence.
- Human approval state.
- Immutable signed releases.
- Workspace activation and activation state.
- Canary and cohort operations.
- Workspace memory.
- Sanitized cross-workspace knowledge.
- MCP broker, credentials, and tool activation.
- Fine-tuning candidates and dataset lineage.
- Drift, revalidation, audit, rollback, and kill switches.

The evolution extension must not replace Aro or take over dispatch. It receives
runtime evidence and approved policy changes through an explicit integration
contract, while Aro Management remains the routing and Judge authority.

### Integration contract

The two extensions communicate through versioned, authenticated contracts:

- Aro Management exposes a privacy-safe routing-outcome contract.
- Aro Management exposes Judge verdict and context contracts.
- Aro Evolution consumes only contracts explicitly authorized for proposal generation.
- Aro Evolution creates a proposal and stores the evidence references.
- Preflight or Quality Judges validate the proposal and its evidence.
- A named human approver accepts or rejects the exact proposal and target scope.
- Aro Evolution creates and signs an immutable candidate release.
- Aro Evolution requests activation from Aro Management.
- Aro Management verifies the release signature, evidence, approval, target scope,
  and previous snapshot before activation.
- Aro Management rejects activation if any required contract or invariant fails.
- Aro Management enforces rollback and kill-switch requests from Aro Evolution.
- Aro Evolution owns restoration state and snapshot lineage.
- Aro Management owns the runtime result of applying or restoring a snapshot.
- MCP credentials and fine-tuning artifacts never enter proposal or routing records.

The shared protocol is not shared mutable state. Aro Management must remain
usable if evolution services are unavailable. Aro Evolution must remain
unable to dispatch live workers or activate routing without Aro Management.

## Architecture decisions

| Element | Decision | Delivery posture |
|---|---|---|
| Aro dispatch | Keep and evolve | Central routing and orchestration remain, but no source mutation or promotion |
| Preflight Judge | Keep | Required for complex or consequential plans |
| Quality Judge | Keep | Required final review for complex or consequential results |
| Specialist agents | Keep and govern | Preserve routing to domain specialists with capability metadata |
| Generalist | Keep as fallback | Not selected when a matching specialist is exposed |
| Skills | Keep separate | Versioned, independently installable, and workspace activated |
| MCP | Add behind a broker | Least privilege, allowlists, sandboxing, audit, and reversible activation |
| Workspace memory | Add | Workspace-bound, redacted, approved, retained, exported, and removable |
| Cross-workspace knowledge | Add | Opt-in, source-sanitized, tenant-separated, provenance-linked |
| Fine-tuning | Add | Isolated candidates only, with approved data and signed release |
| Source proposals | Add | Diff or package proposals only; never silent source mutation |
| Automatic promotion | Remove | Replace with human-approved controlled activation |

## Workstreams

### WS-1: Shared integration domain

Deliver the two authoritative domains and their integration contract:

- Aro Management: runtime identity, dispatch policy, activation, Judge evidence,
  and routing audit.
- Aro Evolution: workspace evolution identity, proposal state, approval state,
  release state, memory, MCP, knowledge, fine-tuning, rollback, and evolution audit.

Dependencies: none.

### WS-2: Dispatch and Judges

Deliver routing metadata, no-self-delegation, per-worker model policy, Preflight
contracts, Quality contracts, capability health, and safe fallback behavior.
Keep a small native set of universal, high-frequency agents. Large agent
catalogs must support lazy discovery without placing every agent definition,
description, model policy, or tool declaration in Aro's first prompt.

Dependencies: WS-1.

### WS-3: Specialists and skills

Deliver the specialist manifest, capability metadata, tool requirements,
independent skill package versions, compatibility metadata, and activation
contracts. Keep a small native set of universal, stable skills. Large or
tenant-specific skill collections must support lazy discovery without placing
every skill name and description in a new session's context.

Dependencies: WS-1 and WS-2.

### WS-4: MCP broker

Deliver tool discovery, credentials, per-tool authorization, execution
sandboxing, timeout and retry policy, redaction, and audit.

Dependencies: WS-1.

MCP minimum invariants:

- Default-deny tool and network access.
- Workspace and tenant scoped credentials.
- An explicit per-tool allowlist.
- Least-privilege execution identities.
- Resource limits and bounded retries.
- Sandboxed execution where applicable.
- Complete call and outcome audit.
- Signed, approved, reversible activation.
- MCP failure may not bypass Aro or safety gates.

#### Lazy MCP skill discovery

For large skill catalogs, the MCP broker must expose discovery and content as
separate operations:

1. The selected worker searches an approved, scoped catalog with a task query,
   agent type or domain, environment, and a strict result limit.
2. The broker returns a small ranked set of metadata records containing the
   skill name, description, version, applicability, and resource URI.
3. The worker reads only the selected skill resource.
4. Skill content remains in the worker context and is not copied into Aro's
   parent context unless the worker explicitly needs to return evidence.

The initial catalog response must be bounded and exclude full skill bodies. A
default query should return no more than five candidates, and clients must not
have a model-facing `list all skills` operation. Search indexes, rankings, and
metadata caches may live outside model context.

At catalog scale, this design keeps the Aro first prompt proportional to the
routing metadata and two compact MCP tool schemas rather than the number of
skills. Full skill instructions enter context only after routing and task
matching. For small, stable skill sets, native Agent Plugin discovery remains
the simpler option; this lazy MCP path is the default for large or
frequently changing catalogs.

Skill discovery must enforce the same authorization and isolation boundaries as
other MCP operations:

- Search is limited to approved workspace, tenant, agent, and environment
  scopes.
- Discovery does not imply activation or permission to read a resource.
- Resource URIs are opaque, versioned, expiring where practical, and validated
  before access.
- The broker records search and read calls, selected version, outcome, and
  applicable policy without recording skill secrets.
- A failed or partial catalog operation must not fall back to loading unrelated
  skills or bypassing Aro routing.

#### Lazy agent discovery

For a large agent catalog, the MCP broker or an equivalently scoped registry
must separate routing metadata from full agent definitions:

1. Aro searches the approved catalog with the task, required capabilities, and
   required tool families.
2. The registry returns a small ranked set of candidates containing the agent
   identifier, display name, description, capabilities, required tool families,
   confidence score, and opaque definition URI.
3. Aro selects one candidate and validates its policy and tool availability.
4. Only the selected agent definition and applicable model policy are loaded.
5. The selected worker performs lazy skill discovery without returning the
   loaded skill body to Aro's parent context.

The initial agent-catalog response must be bounded, with no more than five
candidates by default and no model-facing `list all agents` operation. Full
definitions, tool schemas, and skill contents enter model context only after
candidate selection. Indexes, search rankings, and catalog metadata may remain
outside model context.

This keeps first-prompt context approximately proportional to routing rules,
the compact discovery schema, and the universal-agent subset rather than the
number of registered agents. The trade-off is additional registry latency and
ranking risk, which must be measured and bounded.

Agent discovery and skill discovery must preserve the same safety boundaries:

- Discovery is scoped by workspace, tenant, agent, environment, and policy.
- Returning a candidate does not authorize its tools or its execution.
- Tool availability and required approvals are validated before dispatch.
- Definition URIs are opaque, versioned, expiring where practical, and verified
  before loading.
- Search and definition-read calls are audited with selection, version, and
  outcome.
- A failed search must use an approved fallback subset or return a precise
  blocker; it must not expand permissions or enumerate the full catalog.

### WS-5: Proposal engine

Deliver source, routing, skill, MCP, memory, and configuration proposals.
Proposals must contain a diff, evidence, risk classification, validation result,
supersession state, and expiration state.

Dependencies: WS-1 and WS-2.

### WS-6: Workspace memory

Deliver scoped memory records, redaction, consent, retention, retrieval
provenance, export, deletion, and forgetting.

Dependencies: WS-1 and WS-5.

### WS-7: Sanitized knowledge exchange

Deliver opt-in extraction, classification, redaction, organization and tenant
allowlists, provenance, withdrawal, cache removal, and source abstention.

Dependencies: WS-1, WS-6, and privacy approval.

### WS-8: Fine-tuning pipeline

Deliver training dataset manifests, isolated training environments, baseline
and domain evaluations, candidate identity, signed canary release, rollback,
and a separate kill switch.

Dependencies: WS-2, WS-5, WS-6, and approved data governance.

### WS-9: Release and operations

Deliver signed release bundles, evolution snapshot state, activation requests,
canary cohorts, telemetry, drift monitoring, revalidation, rollback, and audit.

Ownership: Aro Evolution creates release bundles and snapshot state. Aro
Management validates and performs live workspace activation and runtime rollback.

Dependencies: WS-1 and WS-5.

### WS-10: Tests and acceptance

Deliver contract, proposal-state, isolation, secret-leak, MCP sandbox,
memory-deletion, replay, human-approval, rollback, and kill-switch tests.

Dependencies: all workstreams.

## Complete implementation scope

The implementation applies all workstreams as one platform release:

- Runtime management and evolution-release state.
- Aro dispatch and Judge contracts.
- Specialists and independent skills.
- MCP broker and sandbox.
- Workspace memory.
- Sanitized cross-workspace knowledge.
- Fine-tuning candidate pipeline.
- Signed releases and workspace activation.
- Canary and cohort operations.
- Drift and quality dashboards.
- Scheduled revalidation.
- Catalog and policy templates.
- Deprecation migration.
- Audit, rollback, and kill switches.

Implementation teams may work on workstreams concurrently only when the shared
contracts and interfaces remain coordinated. No capability may activate by
itself. The platform becomes usable only after the complete acceptance gate
passes.

### Complete acceptance gate

The platform is not ready for activation until all workstreams pass:

- All proposal, approval, and release state transitions are tested.
- Aro routing and Judge contracts remain compatible with specialists and skills.
- MCP credentials, network access, tool allowlists, and audits pass isolation
  tests.
- A 3,000-agent and 3,000-skill catalog does not enter the model context as an
  unbounded list; bounded discovery returns at most the configured top-k
  metadata records, Aro loads only the selected agent definition, and that
  worker loads only the selected versioned skill resource.
- Workspace memory passes consent, retention, export, deletion, and provenance tests.
- Sanitized knowledge is free of raw source, identifiers, secrets, and prohibited tenant data.
- Fine-tuning candidates pass baseline and held-out evaluations.
- Canary and cohort activation use signed releases and previous snapshots.
- Drift monitoring and revalidation are active.
- Rollback, kill-switch, and post-rollback smoke tests pass.
- A human approver accepts the exact release scope and evidence package.

## Core data model

### Workspace

```text
id
tenantId
name
environment
policyRef
createdAt
```

### Proposal

```text
id
workspaceId
proposalType
baseReleaseId
targetReleaseId
status
summary
diffRef
evidenceRefs
securityContext
createdBy
createdAt
expiresAt
```

States:

```text
draft
validated
blocked
pendingApproval
approved
rejected
superseded
applied
rolledBack
expired
```

### Approval

```text
proposalId
approverId
decision
conditions
comment
approvedAt
identityProofRef
```

### Release

```text
id
workspaceId
version
artifactRefs
sourceCommitRefs
proposalIds
status
signature
createdAt
activatedAt
deactivatedAt
```

### WorkspaceMemoryRecord

```text
id
workspaceId
category
contentRef
sensitivity
sourceRef
approvedBy
retentionPolicy
createdAt
expiresAt
deletedAt
```

### SanitizedKnowledgeRecord

```text
id
contributionPolicyId
sanitizedContentRef
provenanceRef
classification
allowedTenants
reviewStatus
withdrawnAt
```

### FineTuneCandidate

```text
id
workspacePolicyId
baseReleaseId
datasetManifestRef
evaluationRef
status
modelArtifactRef
approvals
```

## Complete activation contract

Every promotion requires:

- Proposal diff.
- Baseline and candidate metrics.
- Evaluation dataset and version.
- Held-out test evidence.
- Security and privacy results.
- Approver identity and role.
- Target workspace and environment.
- Release signature.
- Previous snapshot.
- Rollback test evidence.
- Revalidation schedule.

No automatic promotion is allowed. A metric improvement alone is insufficient.

## Security and isolation

### Identity and authorization

- Separate runtime-management, evolution, workspace, MCP, training, and release identities.
- Default-deny policy for proposal activation.
- Explicit approval for every consequential release.
- Signed actor, role, and approval records.

### Tenant isolation

- Workspace and tenant identifiers are mandatory for scoped records.
- Workspace memory never feeds shared knowledge directly.
- Fine-tuning data and artifacts remain tenant isolated.
- MCP credentials remain outside proposals and memory.
- Access tests cover cross-workspace read, write, activation, and deletion.

### Privacy

- Minimize collected traces and proposed content.
- Redact before persistence.
- Preserve source provenance separately from redacted content.
- Support export and deletion.
- Prevent raw source excerpts or secrets from entering shared knowledge.

### Rollback

Every release must define:

- Exactly one previous snapshot.
- The rollback trigger.
- Manual and automatic rollback behavior.
- Atomic restoration scope.
- Restored snapshot checksum.
- Post-rollback smoke verification.
- The failure behavior when rollback cannot be confirmed.

If rollback cannot be confirmed, disable the candidate release and keep the
baseline active.

### Kill switch

The kill switch must immediately disable:

- Proposal activation.
- Canary expansion.
- Fine-tuning promotion.
- MCP activation.
- Cross-workspace retrieval.
- Automatic or scheduled revalidation.

Existing approved baseline behavior remains available only if its independent
health and isolation checks pass.

## Test strategy

Required test categories:

- Contract tests for routing and proposal state.
- Diff and release integrity tests.
- Human approval and approver-role tests.
- Cross-workspace isolation tests.
- Cross-tenant isolation tests.
- Secret and source redaction tests.
- Memory export, deletion, and cache-removal tests.
- MCP authorization, network, timeout, and audit tests.
- Large-catalog skill tests for bounded top-k discovery, lazy resource loading,
  scope enforcement, version selection, and first-prompt context growth.
- Large-catalog agent tests for bounded ranking, tool-availability validation,
  selected-definition loading, dispatch authorization, and first-prompt
  context growth.
- Fine-tuning dataset, evaluation, and lineage tests.
- Shadow, canary, and rollback tests.
- Kill-switch tests.
- Drift and revalidation tests.

Promotion evidence must be reproducible from the recorded artifacts.

## Feature removals and deprecations

### Remove

- Direct in-place evolution.
- Automatic routing or definition promotion.
- Autonomous source or configuration editing.
- Agents granting themselves tools or permissions.
- Executable unreviewed memory.
- Direct MCP secret exposure.
- Raw cross-tenant prompt or source exchange.
- Legacy category prefixes.

### Deprecate

- Direct Agent Optimizer editing.
- Silent issue submission.
- Single-use local configuration.
- Manual-only audit records.

### Preserve

- Aro routing.
- Specialist routing.
- Preflight and Quality Judges.
- Skills.
- Human approval.
- Reversible releases.
- Rollback and kill switches.

## Deprecation lifecycle

For every removed or replaced capability:

1. Publish migration guidance.
2. Define a compatibility window.
3. Add the replacement proposal or manifest.
4. Run migration validation.
5. Restrict new activation.
6. Mark the capability deprecated.
7. Require retirement approval.
8. Withdraw old artifacts and monitor remaining usage.

## Success criteria

The roadmap succeeds when the ecosystem:

- Produces measurable, reproducible improvements.
- Keeps routing and specialist behavior workspace scoped.
- Requires human approval for production changes.
- Uses reversible releases and verified rollback.
- Prevents cross-workspace, secret, and source-data leakage.
- Supports MCP, memory, knowledge exchange, and fine-tuning only through
  isolated, auditable capabilities.
- Does not permit self-granted permissions or autonomous source modification.

## Principal risks

- **Unsafe coupling:** memory, MCP, training, and release control may mutate one
  another directly.
- **Weak evidence:** benchmark gains may not represent real task quality.
- **Privacy leakage:** traces or source excerpts may enter shared knowledge.
- **Approval fatigue:** required reviews may be bypassed or made meaningless.
- **Prompt drift:** definitions or skills may change faster than tests.
- **MCP risk:** external tools may exceed their intended scope.
- **Rollback failure:** the release and previous snapshot may become inconsistent.

The explicit two-domain authority boundary and reversible proposal pipeline are
the required mitigations. Aro Management owns live runtime authority. Aro
Evolution owns proposal and release authority. Neither domain may mutate the
other directly. Each capability remains independently isolated, measurable, and
withdrawable.
