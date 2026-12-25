# Regression runner

- **Audience:** Maintainers and release reviewers.
- **Status:** production-safe status view plus a development-only Copilot Chat/Aro handoff.
- **Source catalog:** [Manual regression prompts](regression-prompts.md).

## Enablement

Executable regression contributions remain absent from production
`package.json`. Run `npm run dev:prepare`, then use F5. The disposable overlay
contributes the runner commands and the `aroCompleteRegressionAttempt`
Language Model tool; it links the development host to the live source tree and
does not enable an API proposal. `npm run dev:clean` removes the host.

Production contributes only **Regression status** under Operations and the
non-executable `aro-mgmt.openRegressionStatus` status command.

## Real Copilot Chat and Aro execution

Each run opens a new Copilot Chat using `workbench.action.chat.newChat` and
`workbench.action.chat.open` with mode `Aro` and the exact regression prompt.
The contributed Aro agent performs its normal orchestration and invokes real
runtime-exposed workers and tools. The extension does not issue its own model
request, recreate Aro's instructions, capture a Chat response, or infer a
result from opening the Chat.

Aro must invoke `aroCompleteRegressionAttempt` exactly once, only after all
required worker invocations have actually returned. The callback carries the
exact run, correlation, and request IDs. For completed work it carries
`reason: null` and exactly the seven catalog fields; when the scenario cannot
execute it carries `outcome: "not-executable"`, `result: null`, and a concise
actionable blocker reason. The extension validates the active ID tuple and
result schema, compares completed results to the catalog, and persists the
resulting PASS or FAIL. A missing or invalid callback never becomes a passing
result. A Chat command that fails before Aro is handed off is persisted as a
global NOT_EXECUTABLE blocker; once the request has been handed off, missing or
invalid callback data remains unscored and settles UNKNOWN at its deadline.

No global permission or auto-approval setting is changed. Regression scenarios
prohibit terminal, shell, command execution, and Python unless that exact
behavior is under test. Permission prompts are not waited on or auto-approved.

## Callback, expiry, and batch progression

Each attempt has a unique run, correlation, and request ID, one active
correlation globally, and a 30-minute callback deadline. While waiting, the
view says **Awaiting callback**, displays its expiry, and offers local cancel
and **Mark UNKNOWN** actions. These actions stop local tracking only; they do
not claim to cancel or capture the active Copilot Chat response. A callback
arriving after cancellation, expiry, reload, or another terminal decision is
rejected.

The compact view keeps overview and scenario outcomes visible, shows stored
blocker reasons for NOT_EXECUTABLE, and renders expected/observed field
comparisons only when a FAIL exists. It does not display chronological event
logs or batch JSON. An active EXECUTING attempt remains visibly in progress and
offers a status refresh action.

The initial batch has one confirmation. Each subsequent Chat opens only after
the preceding attempt reaches terminal PASS, FAIL, or scenario-local
NOT_EXECUTABLE through the callback. UNKNOWN, global blockers, cancellation,
reload, and expiry stop automation. The runner never advances on a presumed
Chat response or on a timeout.

State is written only under `aro-mgmt.regressionRuns.v3`. A malformed value is
preserved read-only until the user explicitly resets that one key. Accepted
completion writes are read back and validated. Exports contain no credentials,
prompts, transcripts, file contents, or user paths. The callback proves that
the extension received a tool invocation with valid structured data; it does
not claim independent observation of the full Chat transcript or model.

## Catalog and validation

The catalog is executable only when it contains `RP-01` through `RP-20` in
order, with the seven expected fields:

`route`, `mode`, `review_status`, `execution_evidence`,
`completion_ordering`, `worktree_preservation`, and `model_verification`.

`schemaValid: true` means only that the callback result matched the exact
seven-field enum schema; `FAIL` means the observed callback result differed
from the exact catalog expectation.
