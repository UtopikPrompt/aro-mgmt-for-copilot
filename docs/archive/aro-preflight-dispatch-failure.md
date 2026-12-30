# Aro Preflight dispatch failure report

> **Archived incident report.** This records a resolved failure and the fix
> that followed. **Superseded by:** the
> [Approved Aro execution flow](../approved-execution-flow.md) and
> [Runtime contracts and state](../architecture/runtime-contracts-and-state.md).

- **Audience:** Aro maintainers and VS Code host integrators
- **Status:** Fixed; opaque host selection is normalized mechanically
- **Symptom:** An approved Preflight dispatch for
  `Aro · Preflight Judge` cannot transition to `ready`, so execution is blocked
  before repository mutation.

## Incident evidence

The incident prepared two representations of the same intended candidate:

1. opaque runtime ID `vscode-agent-1ca03300e62ef1e46a76cc272dd4a6e284b1328f`
   with display name `Aro · Preflight Judge`;
2. VS Code canonical candidate ID `VS Code Synced Data:PreflightJudge`
   with the same display name.

Both used the same:

- dispatch key prefix:
  `preflight-codefactory-thinktanks-update-2026-12-27`;
- plan ID:
  `codefactory-thinktanks-update-plan`;
- plan fingerprint:
  `57c00b4dfbed9a6faf349af10c13f936629aee817e15f1c3d04eeec8c7e2c028`;
- purpose: `preflight`;
- review phase: `preflight`.

The transcript proves that the runtime did not expose a verified matching
Preflight Judge. It does not prove why host exposure was absent. Possible
causes include agent registration not reaching this window, name/ID mismatch,
opaque/runtime identity loss, or an unavailable live agent inventory API. Those
possibilities must be distinguished by diagnostics.

## Root cause

The dispatch coordinator intentionally fails closed. Disk/package membership,
catalog metadata, or an agent name is not considered proof of runtime exposure.

The implementation has two relevant blocking paths:

- opaque IDs require a matching `runtimeAttestation` containing the exact
  runtime ID, runtime name, `exposed: true`, and a source
  ([`src/extension.ts`](../../src/extension.ts#L2302));
- canonical identity resolution requires an exact host/catalog match and exact
    display-name match ([`src/agent-manager.ts`](../../src/agent-manager.ts#L260),
    [`src/extension.ts`](../../src/extension.ts#L2121)).

The extension host cannot enumerate opaque `vscode-agent-*` IDs through a
stable public extension API. Those IDs are exposed to Aro in the live host
agent picker. The previous coordinator and instructions failed to persist that
exact host selection as `runtimeAttestation`, so a registered candidate was
incorrectly reported as unavailable.

The Preflight Judge is declared in the extension manifest and has the canonical
frontmatter name
([`package.json`](../../package.json#L70),
[`agents/PreflightJudge.agent.md`](../../agents/PreflightJudge.agent.md#L3)).
That declaration is necessary, but it is not sufficient: the runtime must
confirm that the exact agent is currently invocable.

## Why an existing plan stayed blocked

The incident correctly did not mutate a repository. `aroPrepareDispatch`
reported an exposure problem rather than fabricating a ready route. The
coordinator also prevents reusing a dispatch key for different normalized
input ([`src/extension.ts`](../../src/extension.ts#L2328)).
This safety behavior is correct, but it should be accompanied by actionable
runtime diagnostics rather than a generic "could not expose" outcome.

## Implemented fix

### 1. Record verified live exposure

When the host provides an opaque candidate, Aro records its exact ID and display
name in `runtimeAttestation`. Active `chatAgents` extension contributions are
separately recorded as live canonical IDs. The extension may additionally merge
opaque records when the running API exposes an agent tool schema, but absence of
that optional API does not invalidate host-picker attestation. Each record
contains:

- canonical agent ID;
- exact display name;
- opaque/runtime agent ID when the host provides one;
- tool declarations or a declared unknown state;
- exposure evidence source and timestamp.

Do not infer exposure from extension manifest membership alone, `package.json`
file presence, catalog state, Memento state, or a previous successful dispatch.
Active extension contributions are accepted only while the extension reports
`isActive: true`; inactive or disk-only contributions remain unverified.

### 2. Canonicalize once

Resolve `{candidateAgentId, candidateAgentName, runtimeAttestation}` through
one canonical resolver. Rejection classes remain distinct:

- `candidate-not-found`;
- `candidate-name-mismatch`;
- `candidate-ambiguous`;
- `opaque-runtime-attestation-required`;
- `candidate-runtime-id-not-found`;
- `candidate-runtime-attestation-invalid`;
- `dispatch-key-conflict`.

Do not alias the Preflight Judge to Generalist or another agent.

### 3. Require host runtime identity evidence

For an opaque candidate, Aro must provide the exact ID and display name exposed
by the current host agent picker. The coordinator mechanically derives the
redundant attestation from that pair. If caller attestation is present, every
field must match exactly. Catalog-derived IDs or inferred names are never
accepted. For a canonical candidate, an active extension contribution must
match the canonical ID and display name.

`ready` must require:

- exactly one matching candidate;
- exact name match;
- exact ID namespace match;
- required-tool coverage;
- live exposure evidence or an active extension contribution.

### 4. Improve the blocked response

A blocked response should include a sanitized diagnostic:

- candidate canonical ID and name;
- host/runtime namespace;
- measured observed exposure count;
- exact mismatch or missing-inventory reason;
- inventory source, availability, and check timestamp;
- smallest next action.

It must not include prompts, source content, diffs, credentials, personal data,
or absolute repository paths.

### 5. Preserve plan and dispatch integrity

Keep the plan ID, 64-character plan fingerprint, review phase, canonical
worker ID, display name, and route fingerprint linked in the same dispatch
record. A Preflight completion must match the approved Preflight record before
execution authorization is considered valid.

## Regression tests

Focused tests in `test/dispatch-evidence.test.mjs` cover:

1. active canonical `Generalist` plus `Aro · Generalist` is `ready`;
2. matching opaque runtime ID and exact display name is `ready`, with the
   redundant attestation derived by the coordinator;
3. omitted opaque host-picker attestation is
   `opaque-runtime-attestation-required`;
4. mismatched caller attestation is
   `candidate-runtime-attestation-invalid`;
5. disk/catalog-only presence is explicitly unverified, never `ready`;
6. Preflight and Quality Judge name/ID combinations cannot cross-match;
7. ambiguous display names are `candidate-ambiguous`;
8. exact repeated dispatch input remains idempotent;
9. changed input under the same dispatch key returns
   `dispatch-key-conflict`;
10. Preflight completion cannot conflict with the prepared plan fingerprint,
    worker identity, or route fingerprint.

Add host integration tests that distinguish "manifest contributed", "agent
process exposed", "agent process invocable", and "no verified inventory".

## Acceptance criteria

- An approved Preflight route can reach `ready` only through verified exposure
  of exactly `Aro · Preflight Judge`.
- An opaque runtime ID is never invented or accepted without exact matching
  live evidence.
- Canonical disk identity and live runtime identity remain separate.
- Execution cannot proceed after a missing, ambiguous, mismatched, or
  unattributed Preflight route.
- An exposure failure returns useful evidence and the smallest concrete repair;
  it does not imply that a different specialist performed Preflight.
- Reusing the same dispatch key for a different plan or route remains blocked.
- Focused tests, full tests, and lint pass in both the management and catalog
  repositories.
