# Agent inventory and classification

- **Audience:** Maintainers and users managing agent visibility and policy domains.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/agentManager.js`, `src/extension.js`, `package.json`, and contributed `agents/*.agent.md`.
- **Related links:** [Technical overview](../technical-overview.md), [System architecture](../architecture/system-architecture.md), [Model routing](../models/model-routing.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Discovery

**Current:** inventory merges extension-contributed agents, workspace
`.github/agents`, user `~/.copilot/agents`, Copilot prompts/sync locations, and
`~/.copilot/installed-plugins` content. Copilot Agent Plugin entries are
labeled with marketplace, plugin, `sourceType`, provider display, and
provenance where available.

**Current:** remote discovery is host-local. It does not guess desktop profile
paths or probe a local UI host.

**Contract:** disk artifacts, aliases, canonical IDs, and extension
registration do not prove live runtime exposure. Aro independently supplies a
currently exposed candidate for preparation. Opaque `vscode-agent-*` IDs remain
blocked without verified unique attestation.

## Identity and lookup

**Current:** catalog and identity resolution remains internal to the management
UI and dispatch coordinator. Exact lookup does not establish live runtime
exposure; current disk-only discovery gaps are informational only.

## Classification

**Current:** canonical `modelPolicyDomain` values are `General`, `Code`,
`Infrastructure`, `Data`, `Security`, `Business`, `Architecture`, `Research`,
`Content`, `AI`, and `Orchestrator`. A human-readable display domain is
separate.

**Current:** classification records use schema 2 and statuses `unknown`,
`ambiguous`, `declared-verified`, `human-verified`, and `auto-verified`.
Declared frontmatter is accepted as declared evidence; a user assignment has
highest precedence until removed.

**UI contract:** Agent Classification lists Agent, Domain, Set last by,
Evidence, and Actions. Change assigns or changes the domain. Remove restores
Aro automatic classification. Refresh re-runs classification for the agent
using current evidence.

**Current:** automatic classification requires strict JSON, exactly one
canonical domain, confidence at least `0.85`, and margin at least `0.15`.
Source and classifier fingerprints suppress redundant retries. A successful
inventory refresh can retry eligible uncertain records.

## Routing use

**Contract:** candidate classification and candidate-domain mismatch are
diagnostic. The canonical task `domain` supplied by Aro controls policy and
never falls back to `General`.

## Visibility

**Current:** workspace and user agents are read-only inventory records.
Individual and provider-group visibility preferences are separate. Restoring a
group reveals agents according to saved individual settings. Aro remains
enabled, and hiding Aro only hides its inventory entry.

