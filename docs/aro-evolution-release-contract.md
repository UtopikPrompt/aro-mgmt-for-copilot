# Aro Evolution Release Validation Contract

**Contract status:** Candidate-only Management validation; no activation or
rollback execution.  
**Schema version:** `1.0.0`

Aro Evolution owns immutable release, snapshot-lineage, canary, telemetry,
drift, revalidation, and kill-switch state plus their fixture records. Aro
Management owns activation-request and rollback-contract production authority,
strict validation, cryptographic signature verification, activation-decision
validation, and runtime authority. Management does not create release bundles,
and Evolution does not expose activation-request or rollback producers.

## Cryptographic signature and trust

Verification is a synchronous pure contract. The runtime injects:

- a trust registry containing versioned key identifiers, purposes, exact
  subjects/scopes, algorithms, validity windows, rotation boundaries,
  successor identifiers, and revocation state;
- a verifier function receiving the opaque signature, canonical payload digest,
  algorithm, selected registry key, and release record; and
- a deterministic current time for tests and policy evaluation.

The contract performs no network lookup and contains no private key. Unknown,
revoked, expired, or post-rotation signing keys fail closed. The signature must
bind the canonical payload digest and the immutable bundle checksum. A trust
registry or verifier failure rejects the candidate without live mutation.

The immutable release signature also covers a complete activation authorization
object. A separate cryptographic human-approval signature is verified over the
exact activation ID, target, evidence, approver identity, snapshot, rollback
contract, and revalidation schedule. The approval-signing key must have
`human-approval` purpose and cannot be reused as a release-signing key.

The signed release also binds the selected previous snapshot's content and
lineage checksums plus its exact Evolution producer identity. Other Evolution
state records are accepted only when bound to an identically scoped signed
release. Telemetry accepts only the explicit aggregate metric allowlist and
rejects arbitrary, nested, credential, or raw-memory content.

## Complete activation evidence

Every request must contain non-empty, concrete values for the proposal diff,
baseline and candidate metrics, dataset version and manifest reference, passing
held-out evidence, passing security/privacy references, named MFA approver
identity proof and exact scope, matching release signature evidence, exactly one
checksum-bound previous snapshot, rollback evidence, a non-empty ordered smoke
plan, and a 30-day revalidation reference.

Tenant, workspace, release, target, signature, snapshot, kill-switch, and
rollback scopes must agree exactly. Audit references must use immutable
`audit://` evidence. Invalid or empty content is rejected; missing evidence is
never inferred.

## State, replay, and idempotency

Candidate activation states are limited to `pending`, `validated`, and
`rejected`. Pure Management transitions permit only `pending -> validated`,
`pending -> rejected`, and `validated -> rejected`. `executed` and `rolled_back`
are intentionally unavailable in this phase because they require a separately
authorized runtime execution gate.

An activation decision is keyed by immutable request ID and canonical request,
release, and snapshot fingerprint. Replaying the same key and fingerprint
returns the stored immutable prior decision without re-evaluating changed
current policy state. A reuse of the ID with different content is rejected.
Pending-to-validated transitions require a fresh complete activation
validation; a scoped request alone cannot self-certify.
Produced decisions are deep-frozen and carry an integrity checksum over every
decision field; replay requires both the same fingerprint and intact immutable
decision envelope.

Release revocation or supersession preserves the original signed evidence
under explicit original-evidence fields and removes any claim that the terminal
state itself is covered by that signature.

## Rollback and kill switch

Rollback contracts require the exact previous snapshot and checksum, trigger,
manual/automatic behavior, atomic scope, immutable test evidence, ordered smoke
steps, timeout, restoration owner, and `disable_candidate_keep_baseline_active`
failure behavior. They carry `executionRequested: false` and
`liveMutation: false`.

A current, exactly scoped Safety Operator kill-switch record is mandatory; its
absence fails closed. A valid kill-switch state blocks proposal activation, canary
expansion, fine-tuning promotion, MCP activation, cross-workspace retrieval,
automatic and scheduled revalidation, and rollback. A mismatched or malformed
kill-switch state fails closed.

## P5 sandbox evidence

P5 release validation may accept only pure sandbox, secret-resolution, and MCP
call-audit evidence. Sandbox and secret-resolution records use strict schemas,
exact correlated scope/actor/request identity, opaque credential/provider
references, immutable audit references, and completed cleanup/termination
categories. Call audit argument references are mandatory immutable references;
unknown fields and raw arguments are rejected.

The aggregate explicitly records no real filesystem, process, or network
isolation and no production secret provider. Secret-value, release, and raw-secret
exclusions must all be true. Every P5 record and aggregate remains
`executionRequested: false`, `liveMutation: false`, and `activation: false`.
Raw secret, error, output, credential payload, and secret-bearing text are not
part of the accepted schema.

Management validators do not import or call Evolution and do not execute
sandboxes, resolve secrets, register commands/settings/packages, access network
or filesystem/process facilities, or mutate dependencies. They establish
candidate evidence only; sandbox or MCP activation requires separate authority.

## P6 persistence, knowledge, and training evidence

Management P6 validation is pure and candidate-only. Memory adapter evidence
requires explicit `realAdapter: false` and `durableStorage: false` controls plus
unavailable persist, restore, and sync operations. Lifecycle tombstones require
exact scope, consent, classification, retention, provenance, redaction, export,
deletion, expiry, and invalidation references and cannot carry memory content.

Knowledge evidence must remain same-scope and in-process. Live, cross-tenant,
and shared-service policies fail closed. Raw content, URLs, transports,
endpoints, callbacks, and providers are outside the strict schema. Withdrawal
requires immutable withdrawal and invalidation evidence with completed
cache removal.

Fine-tuning evidence may contain governance, evaluation, and artifact lineage
only. Manifest, baseline, held-out, evaluation, and artifact checksums and audit
references must be exact. Compute, job, model-provider, storage, upload,
training, and promotion capabilities must all be explicitly false; callbacks
and external providers are rejected.

`validateP6Evidence` combines these strict records and rejects unknown fields,
raw or secret-bearing data, scope drift, missing groups, and omitted candidate
controls. It performs no imports into or calls against Evolution, no package or
runtime changes, and no network, filesystem, database, storage, upload, training,
or provider operation.

## Separate runtime execution gate

These exports are validators and pure state/decision producers. They do not
activate, restore, publish, deploy, sign with a key, modify extension runtime
state, or call an external service. Any future live wiring must be separately
scoped and approved with execution identity, transactional controls, audit, and
rollback recovery. No retro-compatibility, legacy shim, commit, push, or
publication is included.
