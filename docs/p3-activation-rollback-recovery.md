# P3 activation, rollback, and recovery

P3 execution is a disabled, in-process Management contract. It is not exposed by
the extension package, commands, views, runtime routing, or a public setting.
Callers must inject an adapter, an independent execution-approval trust registry,
and a verifier. With `enabled` omitted or false, every operation is blocked
before an adapter mutation.

## Independently trusted decisions

P2 structural identity is deliberately insufficient. Each approval binds:

- exact purpose (`activate`, `rollback`, or
  `recovery-to-verified-baseline`);
- exact Management actor role and authority;
- tenant, workspace, and environment scope;
- model, release, candidate payload (activation only), and checksums;
- immutable baseline snapshot and lineage checksums;
- verified health checksum;
- issue and expiry times, nonce, and idempotency key; and
- a signature key restricted to the exact actor, tenant, workspace, algorithm,
  trust window, and execution-approval purpose.

Approval digests and the verifier are injected; this repository contains no
real signer, identity provider, KMS, or HSM. Reuse is accepted only for an exact
idempotent envelope. A reused nonce or idempotency key with different content is
rejected as replay.

## Baseline and execution protocol

The baseline is a deeply frozen SHA-256 snapshot of exact scope, model, release,
generation, payload, lineage, and passing health evidence. Recovery and rollback
never accept a candidate or alternate payload.

The injected adapter contract performs fenced, compare-and-set generation
changes. Activation captures the baseline, records a prepared journal entry,
stages the approved candidate, atomically commits the active-generation
reference, and records evidence. Rollback and recovery restore only the approved
baseline and require exact post-restore health. The committed active generation
and journal/evidence are not separate fallible public references.

The test-only in-memory adapter supports deterministic interruptions before and
after baseline capture, after journal preparation, after staging, immediately
before and after commit, during restore, and after restore but before evidence.
It is not a production storage or network adapter.

## Kill switch and terminal recovery

The kill switch blocks forward activation and normal rollback. It does not grant
a general rollback bypass. Its only P3 execution exception is a separately
signed `recovery-to-verified-baseline` approval whose baseline identity,
checksum, lineage, and healthy evidence all match exactly. Recovery cannot
activate forward and cannot restore another candidate.

Recovery may be retried after an interruption. Exact repeated attempts are
idempotent and terminate only as `baseline_verified` or `explicit_blocked`.
Missing approval, verifier, trust evidence, health, or CAS identity fails
closed and leaves the approved baseline as the only permitted recovery target.

## Excluded scope

P3 adds no package or extension registration, public command, runtime import,
model/routing/application/Marketplace change, deployment path, MCP mutation,
storage/network implementation, memento, or identity-provider integration.
Production approval, activation, publication, and rollback remain separately
authorized operational actions.
