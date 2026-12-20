# Aro Management Phase 5 Evidence

**Status:** Candidate-only Management Phase 5 validation complete.

Management rejects knowledge-exchange and fine-tuning candidate evidence that
cannot prove exact scope, privacy minimization, correlated identity, isolated
lineage, or passing evaluation. It does not execute training, publish or sign
candidates, change live routing, activate MCP/memory, or mutate runtime state.

## Production-readiness coverage

- Sanitized knowledge records require correlated exact scope, audit
  source/provenance/content/allowlist references, redaction, raw-source
  exclusion, and withdrawal/cache lifecycle state.
- Fine-tuning candidate records require exact tenant/workspace isolation,
  tenant allowlisting, SHA-256 dataset/checksum lineage, consent,
  baseline/held-out pass evidence, and explicit candidate-only flags.
- Candidate kill switch, promotion, execution, live-mutation, and activation
  controls fail closed unless they are explicitly non-mutating.
- Nested Phase 5 records must correlate to the combined `requestId`.
- Combined evidence rejects cross-scope records, live mutation, activation,
  secret-bearing fields/text, failed held-out evidence, and missing arrays.
- Strict schemas reject extra training/publish fields and empty evidence.
- Aggregate evidence requires `knowledgeId === recordId` and rejects duplicate
  knowledge IDs and duplicate candidate IDs.
- Withdrawn knowledge is rejected unless `cacheInvalidated: true`,
  `withdrawalRef` is an audit reference, and `state`, `withdrawn`, and cache
  lifecycle fields agree.
- Management retains routing and activation authority; Evolution remains
  unable to promote or activate from Phase 5 evidence.

## Focused validation

```text
node --test --test-name-pattern='Phase 5' test/evolutionReleaseContracts.test.mjs
npm run lint
```
