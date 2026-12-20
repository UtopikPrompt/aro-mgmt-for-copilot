# Phase 7 Complete Candidate Readiness Package

**Status:** Candidate-ready; production activation **NO-GO**.

This package is a controlled Phase 7 acceptance and handoff record. It does not
authorize activation, publication, deployment, signing, external MCP use,
memory promotion, fine-tuning execution, production rollback, commit, or push.

## Combined acceptance

| Roadmap item | Evidence status | Production implication |
|---|---|---|
| Proposal, approval, and release state transitions | PASS in candidate tests | No live application |
| Routing and Judge compatibility | PASS in targeted tests | Existing routing remains usable |
| MCP isolation, credentials, allowlists, and audits | PASS in candidate tests | No MCP activation |
| 3,000-agent and 3,000-skill catalog bounds | PASS; top-k=5, lazy selected load; legacy 6-10 warned/clamped | No catalog activation |
| Workspace-memory consent, retention, export, deletion, and provenance | PASS in candidate tests | No memory promotion |
| Sanitized knowledge source/redaction/withdrawal/cache controls | PASS in candidate tests | No knowledge promotion |
| Fine-tuning baseline, held-out, lineage, isolation, and no-promotion controls | PASS in candidate tests | No training or promotion |
| Signed cohort/canary and previous-snapshot foundations | Candidate-foundation PASS | Live signing and activation remain blocked |
| Drift and manual revalidation | Candidate-foundation PASS | No live monitoring activation |
| Rollback, kill-switch, and smoke rehearsal | Candidate-foundation PASS; safe simulation only | No production rollback |
| Named human release attestation | ACCEPTED — `@SteeveGL`, conversation-attributed | Candidate readiness only; live activation remains separately unauthorized |

## Migration and retirement map

| Removed or replaced behavior | Migration | Compatibility window | New activation | Retirement |
|---|---|---|---|---|
| Automatic proposal promotion | Remove direct promotion; require human approval and signed release | None | Restricted | Retirement approval required |
| Direct proposal mutation | Evolution proposes; Management validates and humans authorize | None | Restricted | Retirement approval required |
| Full catalog context | Lazy top-k=5 metadata and exact selected resource load | Current supported contract | Discovery-only | Legacy withdrawal requires approval |
| Live MCP activation | Default-deny broker, allowlist, sandbox, audit | None | Blocked | Retirement approval required |
| Live memory promotion | Consent-scoped transient memory and proposal review | None | Blocked | Retirement approval required |
| Live fine-tuning promotion | Isolated candidate, held-out evidence, signed release | None | Blocked | Retirement approval required |
| Live rollback execution | Management-owned separate authority and checksum smoke | None | Blocked | Retirement approval required |

Retirement lifecycle: publish guidance; retain no automatic/direct behavior;
add replacement metadata; validate migration; restrict new activation; mark
deprecated; obtain retirement approval; withdraw old artifacts; and monitor usage.

## Named roles and ownership

| Named role | Repository/owner | Authority | Live effect |
|---|---|---|---|
| Aro Evolution Release Producer | `aro-evolution-for-copilot` | Release, snapshot, lineage, and candidate evidence | Not authorized |
| Aro Management Activation Authority | `aro-mgmt-for-copilot` | Validate and present activation/rollback authority | Separate approval required |
| Safety Operator | Named operator required | Signed kill-switch state and stop paths | No live effect during rehearsal |
| Human Release Approver | `@SteeveGL` | Phase 1-7 candidate production-readiness release package attestation | Activation approval false; identity not independently verified |
| Agent Catalog Owner | `aro-agents-for-copilot` | Specialists, manifests, catalog migration | Discovery-only |
| Skill Catalog Owner | `aro-skills-for-copilot` | Reusable skills and migration metadata | Discovery-only |
| Evidence Steward | Four-repository maintainers | Test/lint/diff/evidence integrity | No external effect |

## Explicit human release attestation

```json
{
  "actorId": "@SteeveGL",
  "actorRole": "named-human-release-approver",
  "scope": "Phase 1-7 candidate production-readiness release package only",
  "identityProofRef": null,
  "identityProofStatus": "conversation-attributed",
  "identityIndependentlyVerified": false,
  "implementationApproval": true,
  "releaseReadinessAttestation": true,
  "activationApproval": false,
  "liveActivationApproval": false,
  "repeatedApproval": true,
  "timestamp": "2026-12-20T16:06:33.161Z"
}
```

This is conversation-attributed release attestation, not independently verified
identity proof. It makes candidate readiness GO without activating anything.

## Release evidence and provenance

Permanent evidence is in the four repositories' `docs/phase-*-evidence.md`
files and this package. Candidate integrity uses SHA-256 canonical package
digests, immutable fixture references, source-commit references, and existing
release/snapshot checksums. Live signing, live key use, trust rotation, secret
retrieval, and external verification are not performed.

## Rollback and kill-switch rehearsal

The rehearsal is a pure, in-memory simulation:

1. Verify the checksum-bound baseline snapshot.
2. Verify candidate/snapshot release correlation.
3. Record candidate disablement only.
4. Simulate baseline restoration.
5. Run ordered post-rollback smoke checks.
6. Leave all execution and live-mutation flags false.

The simulation activates every named kill-switch stop path in state only:
proposal activation, canary expansion, fine-tuning promotion, MCP activation,
cross-workspace retrieval, automatic revalidation, scheduled revalidation, and
rollback. It invokes no process or external service.

## Controlled handoff

Handoff state: `candidate-ready-production-blocked`.

The named `@SteeveGL` attestation accepts the candidate scope exactly. Before
any future live activation, a separate exact live activation approval and
command must be recorded. Activation approval, live signing, canary operation,
revalidation ownership, and rollback execution approval must
remain separate decisions. The next handoff owner must record approval identities
and scope in audit references; no proof or authority is inferred here.

No live activation, deploy, publication, signing, external call, MCP activation,
memory promotion, fine-tuning execution, production rollback, commit/push,
secret access, or other external effect is permitted by this Phase 7 package.
