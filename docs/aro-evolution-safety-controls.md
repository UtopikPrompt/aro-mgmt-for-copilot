# Aro Evolution Operational Safety Controls

**Contract status:** Disabled and unwired, in-process P4 Management helpers

Operational safety is implemented in `src/evolutionSafetyControls.js`. The
existing release validators and P3 activation executor accept optional injected
safety interfaces. Neither `extension.js`, package commands, nor the live
runtime imports or enables them.

An exact-scope adapter refreshes the signed kill-switch record before
enforcement. A missing response, incompatible contract, failed signature,
scope mismatch, revision mismatch, unavailable verifier, or state older than
300 seconds blocks. No cached or broad-scope value is substituted.

Telemetry is required for an enabled safety operation and must bind an
immutable exact-scope policy by checksum. The policy explicitly supplies the
evidence age, minimum sample count, maximum candidate error delta and error
rate, minimum candidate pass delta and pass rate, maximum latency, and maximum
drift. Production threshold values are never embedded in the helper. Missing,
stale, tampered, or threshold-breaching evidence blocks.

Canary evidence must span the full existing 24-hour cohort, and revalidation
must retain the existing explicit 30-day schedule. Any unresolved drift blocks.
An eligible canary produces only `expansion_evidence_eligible`; this is
non-mutating evidence and never promotes, self-promotes, expands, or changes
routing automatically.

The sole exception remains `recovery-to-verified-baseline`. It is accepted only
with the independently verified exact baseline, exact recovery approval, exact
healthy evidence, and an active exact-scope kill switch. It cannot restore a
candidate or alternate. Normal forward and rollback paths remain subject to
the current kill switch and signed evidence.

Diagnostics may summarize bounded injected safety evidence states. It does not
render evidence payloads and does not install a scheduler, signer, store,
network adapter, or live execution path.
