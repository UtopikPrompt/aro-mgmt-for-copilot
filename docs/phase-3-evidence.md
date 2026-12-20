# Phase 3 Governed Specialist, Skill, and Proposal Evidence

**Status:** GO for Phase 3 evidence; no activation or later-phase work.

## Authorization and scope

- Implementation repositories: `/home/user/sources/github.com/UtopikPrompt/aro-mgmt-for-copilot`,
  `/home/user/sources/github.com/UtopikPrompt/aro-evolution-for-copilot`,
  `/home/user/sources/github.com/UtopikPrompt/aro-agents-for-copilot`, and
  `/home/user/sources/github.com/UtopikPrompt/aro-skills-for-copilot`.
- Evolution owns proposal approval-state records/transitions; human approval remains external.
- Management owns separately validated live application and restore evidence.
- Discovery returns metadata only and does not grant tools or execution permission.
- No proposal application, activation, publication, commit/push, MCP activation,
  memory promotion, fine-tuning execution, or rollback execution occurred.

## Production-readiness changes

- Management exposes bounded `aroGetCatalogResources` discovery for `specialist`
  and `skill` resource types, with new/default top-K capped at 5. Legacy 6-10
  values are warned and clamped.
- Discovery loads only the exact selected versioned resource and cannot expose
  a catalog resource definition body through the discovery result.
- Agent and skill catalogs declare `discovery-only` activation and removed
  automatic/direct proposal-application migration metadata.
- Evolution exposes proposal approval-request and external-approval-hook
  functions that permit implementation approval only and explicitly reject
  activation approval or application.
- 3,000-agent and 3,000-skill synthetic scale evidence remains bounded to top
  5 and verifies exact selected-resource loading; legacy 6-10 is warned/clamped.

## Validation

- `node --test test/governanceContracts.test.mjs test/evolutionReleaseContracts.test.mjs test/aro-evolution-contract.test.mjs test/aroAgent.test.mjs`
  - 53 P0 checks passed; 1 unrelated existing `Model Capability Researcher` frontmatter failure remained.
- `node --test --test-name-pattern='bounded discovery keeps|model policy tool enforces|governed plugin catalog discovery' test/agentManager.test.mjs`
  - PASS: 3 tests, 0 failures.
- `npm run lint`
  - PASS: `Validated management extension dependencies and 21 commands.`
- `node --test --test-force-exit test/*.test.mjs`
  - 367 passed, 1 unrelated existing `Model Capability Researcher` frontmatter failure.

## Repository state

P0 files remain modified or untracked, unstaged, and uncommitted. The ignored
`.task-temp/ui-test/aro-mgmt.vsix` artifact remains untouched. No commit, push,
activation, proposal application, or MCP activation was performed.
