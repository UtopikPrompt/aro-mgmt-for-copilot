# Aro Management Phase 4 Evidence

**Status:** Candidate-only Management Phase 4 evidence validation complete.

Management owns routing and activation authority only. It does not create MCP
servers, persist memory, activate MCP, promote memory, or execute network calls.

## Production-readiness coverage

- MCP credential references are opaque or secret-ref bound, exact-scope,
  allowlist-referenced, secret-free, and non-activating.
- Workspace-memory lifecycle records require consent/provenance, retention,
  exact scope, persistence-disabled policy, and non-mutating state.
- MCP call audit is correlated, exact-scope, bounded, and secret-free.
- Combined Phase 4 evidence fails closed for missing arrays, cross-scope
  records, live mutation, activation intent, or secret-bearing audit fields.
- Explicit `liveMutation: false` and `activation: false` are mandatory.
- Nested Phase 4 records must correlate to the combined `requestId`.
- Memory TTL fields and ISO/numeric expiration windows are rejected above
  30 days.
- Secret-bearing field names and secret text patterns are rejected from MCP,
  memory, and audit evidence.
- MCP `secret-ref` scope binding uses an exact canonical
  `secret-ref:<tenant>.<workspace>.` prefix; mixed-scope crafted strings are
  rejected.
- Kill-switch MCP activation and cross-workspace retrieval blocking remains
  authoritative and unchanged.

## Focused validation

```text
node --test test/aro-evolution-contract.test.mjs test/evolutionReleaseContracts.test.mjs
npm run lint
```

**Revision result:** The Phase 4 regression test passed once re-run with
`node --test --test-name-pattern='Phase 4' test/evolutionReleaseContracts.test.mjs`
(1/1). The strict canonical secret-ref regression used the matching
`tenant-a`/`workspace-a` envelope with the mixed-scope
`secret-ref:tenant-a.workspace-b.workspace-a.x` reference and passed. Management lint passed
(`Validated management extension dependencies and 21 commands`). No activation
or external side effects occurred.
