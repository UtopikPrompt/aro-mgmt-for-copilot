# Aro Preflight dispatch failure report

- **Audience:** Aro maintainers and VS Code host integrators
- **Status:** Investigation complete; implementation not started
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
  ([`src/extension.js`](../../src/extension.js#L2302));
- canonical identity resolution requires an exact host/catalog match and exact
    display-name match ([`src/agentManager.js`](../../src/agentManager.js#L260),
    [`src/extension.js`](../../src/extension.js#L2121)).

The current opaque-ID attestation response explicitly reports that no verified
live agent inventory API is available
([`src/extension.js`](../../src/extension.js#L2314)).
Synthetic tests prove that matching attestation can prepare an opaque
candidate, but they do not provide real host evidence
([`test/dispatchEvidence.test.mjs`](../../test/dispatchEvidence.test.mjs#L548)).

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
input ([`src/extension.js`](../../src/extension.js#L2328)).
This safety behavior is correct, but it should be accompanied by actionable
runtime diagnostics rather than a generic "could not expose" outcome.

## Required fix

### 1. Add a verified live-exposure bridge

Implement one host inventory adapter that returns exact, currently exposed
agent records. A record must contain:

- canonical agent ID;
- exact display name;
- opaque/runtime agent ID when the host provides one;
- tool declarations or a declared unknown state;
- exposure evidence source and timestamp.

Do not infer exposure from extension manifest membership, `package.json`,
catalog state, Memento state, or a previous successful dispatch.

### 2. Canonicalize once

Resolve `{candidateAgentId, candidateAgentName, runtimeAttestation}` through
one canonical resolver. Rejection classes must remain distinct:

- `candidate-not-found`;
- `candidate-name-mismatch`;
- `candidate-ambiguous`;
- `opaque-runtime-id-attestation-required`;
- `dispatch-key-conflict`.

Do not alias the Preflight Judge to Generalist or another agent.

### 3. Add live runtime identity evidence

For an opaque candidate, the host inventory must provide the exact matching
opaque ID and display name. For a canonical candidate, the host inventory must
match the canonical ID and display name.

`ready` must require:

- exactly one matching candidate;
- exact name match;
- exact ID namespace match;
- required-tool coverage;
- live exposure evidence or an explicitly supported, audited fallback.

### 4. Improve the blocked response

A blocked response should include a sanitized diagnostic:

- candidate canonical ID and name;
- host/runtime namespace;
- observed exposure count;
- exact mismatch or missing-inventory reason;
- extension activation state;
- smallest next action.

It must not include prompts, source content, diffs, credentials, personal data,
or absolute repository paths.

### 5. Preserve plan and dispatch integrity

Keep the plan ID, 64-character plan fingerprint, review phase, canonical
worker ID, display name, and route fingerprint linked in the same dispatch
record. A Preflight completion must match the approved Preflight record before
execution authorization is considered valid.

## Regression tests

Add focused tests to `test/dispatchEvidence.test.mjs`:

1. canonical `PreflightJudge` plus `Aro · Preflight Judge` is `ready` only
   when live exposure is verified;
2. matching opaque runtime ID plus matching attestation is `ready`;
3. missing opaque attestation is
   `opaque-runtime-id-attestation-required`;
4. mismatched opaque ID or name is
   `opaque-runtime-id-attestation-required`;
5. disk/catalog-only presence is `candidate-not-found` or an explicit
   not-exposed diagnostic, never `ready`;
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
