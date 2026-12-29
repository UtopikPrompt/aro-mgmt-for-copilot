# Regression runner

- **Audience:** Maintainers and release reviewers.
- **Status:** production-safe status view plus a development-only Copilot Chat/Aro handoff.
- **Source catalog:** [Manual regression prompts](regression-prompts.md).

## Enablement

Executable regression contributions remain absent from production
`package.json`. Run `npm run dev:prepare`, then use F5. The disposable overlay
contributes the runner commands and the `aroCompleteRegressionAttempt`
Language Model tool; it links the development host to the live source tree and
does not enable an API proposal. Normal preparation exposes only this
repository's production chat agents (Aro, Generalist, PreflightJudge, and
QualityJudge). It creates no sibling specialist-agents overlay and removes stale
`.github/agents` symlinks that point at the sibling Aro Agents repository.
`npm run dev:clean` removes the host.

Live regression is explicit opt-in. Run `npm run dev:prepare:live` (or the
**Aro Management: Prepare Live Regression Host** task, or the
**Debug Aro Management Extension (live regression)** launch configuration), which
passes `--live-regression`. That mode also links the sibling Aro Agents plugin
workers into the isolated development workspace and contributes them as
`./specialist-agents/*.agent.md` chat agents when that repository is present.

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
required worker invocations and applicable Judge invocations have actually
returned. Consequential or correctness-sensitive work must include the
Preflight and Quality Judge chain when the scenario requires it: planning
completion, Preflight approval, execution completion, actual-result handoff,
Quality final review, and only then the regression callback. Trivially bounded
read-only scenarios may omit Preflight and Quality when the catalog explicitly
marks final review as not required.

The callback carries the
exact run, correlation, and request IDs. For completed work it carries
`reason: null`, the seven catalog fields, and optionally the paired complexity
fields for complexity-aware scenarios; when the scenario cannot execute it
carries `outcome: "not-executable"`, `result: null`, and a concise
actionable blocker reason. The extension validates the active ID tuple and
result schema, compares completed results to the catalog, and persists the
resulting PASS or FAIL. A missing or invalid callback never becomes a passing
result. A legacy `NOT_EXECUTABLE` callback or handoff is normalized immediately
to terminal FAIL. A Chat command that fails before Aro is handed off is
persisted as a global FAIL; once the request has been handed off, missing or
invalid callback data fails the started attempt at its deadline; it settles as
FAIL with the execution-window-expired reason.

No global permission or auto-approval setting is changed. Every executable
scenario embeds the evidence needed for its task and explicitly limits Aro,
workers, and Judges to that supplied evidence. They do not request filesystem
reads/searches, terminal, shell, command execution, Python, or permission
approval, and they do not delegate prerequisites that require those tools.
Regression execution also forbids host memory, preference, and voting tools;
it never reads or changes persistent user or repository memories. Permission
prompts are not waited on or auto-approved.

Strategy 1 therefore removes permission gates from the catalog: the dirty
worktree scenario validates routing and safety reasoning against a supplied
state snapshot, not a real workspace edit. It does not provide live evidence
that an extension can edit a dirty repository without prompting. A separate
live test of real repository reading/mutation would need an explicitly
controlled, isolated regression profile; that profile is not configured or
implicitly enabled by this runner. Real worker/model routing and callback
results remain live evidence, subject to the selected Chat host and inventory.

## Callback, expiry, and batch progression

Each attempt has a unique run, correlation, and request ID, one active
correlation globally, and a 30-minute callback deadline. While waiting, the
view says **Awaiting callback**, displays its expiry, and offers local cancel
and **Mark result failed** actions. Marking the result failed records a terminal
FAIL for an incomplete started attempt; it does not claim to capture the active
Copilot Chat response. Local cancellation remains terminal CANCELLED. A callback
arriving after cancellation, expiry, reload, or another terminal decision is rejected.

The compact view keeps overview and scenario outcomes visible, shows stored
failure reasons, and renders expected/observed field comparisons only for FAIL.
It does not display chronological event logs or batch JSON. An active EXECUTING attempt remains visibly in progress and
offers a status refresh action.

The initial batch has one confirmation; any manual setup must be completed
before this point. Each batch persists an **On fail** policy selected from
**Stop**, **Stop after 3**, or **Continue**; the default is **Stop after 3**.
**Stop** pauses after the first consecutive FAIL, **Stop after 3** pauses after
the third consecutive FAIL, and **Continue** allows automation to proceed past
FAIL outcomes. PASS and non-blocking SKIPPED outcomes do not trigger these
FAIL-policy stops. Scenario FAIL leaves the failed scenario retryable. Explicit
CANCELLED remains an automation blocker. Global FAIL and global
NOT_EXECUTABLE remain policy blockers. Reload and expiry settle the started
scenario as FAIL and leave it rerunnable. Handoff failures and manual failed
settlements are terminal FAIL. The runner never advances on a
presumed Chat response or on a timeout.

The view also exposes **Continue** for a paused or otherwise eligible batch
after at least one scenario has reached a terminal result. Continue is blocked
while an active callback is pending and starts only the first later
`NOT_STARTED` scenario; it does not rerun or reset terminal scenarios. It is
hidden and unavailable when the batch is complete, cancelled, or globally
blocked. **Rerun batch** is separate: it creates a fresh batch attempt using
the original selected catalog IDs and starts at the first selected catalog ID,
rather than using the batch's later `NOT_STARTED` continuation point.
Individual scenario **Rerun** appends an attempt to that existing scenario run
and remains independent of batch Continue/rerun behavior.

Batches expose PASS, FAIL, SKIPPED, and CANCELLED as terminal public outcomes;
EXECUTING or PREFLIGHT is retained while work remains eligible to continue.

State is written only under `aro-mgmt.regressionRuns.v3`. A malformed value is
preserved read-only until the user explicitly resets that one key. Accepted
completion writes are read back and validated. Exports contain no credentials,
prompts, transcripts, file contents, or user paths. The callback proves that
the extension received a tool invocation with valid structured data; it does
not claim independent observation of the full Chat transcript or model.

## Catalog and validation

The catalog is executable only when it contains `RP-01` through `RP-21` in
order, with the seven expected fields:

`route`, `mode`, `review_status`, `execution_evidence`,
`completion_ordering`, `worktree_preservation`, and `model_verification`.

`schemaValid: true` means only that the callback result matched the exact
seven-field enum schema, with `complexity` and `complexityTotal` permitted only
as a paired, validated extension; each observed enum field remains one exact
string and unknown fields are rejected. `complexity` contains exactly the five
0-20 integer factors and separate 0-1 confidence; `complexityTotal` must equal
their derived 0-100 sum.
Expected catalog fields may list multiple permitted enum values separated by
` | `; a single value remains an exact expectation. `FAIL` means an observed
value is not among that field's expected alternatives. Historical stored
results are not rewritten or rescored when catalog expectations change.
Catalog validation also rejects missing
`Task`, `Domain`, `Intent`, `Scope`, `Evidence`, or `Acceptance criteria`,
missing supplied-evidence tool policy, repository paths, file-reading
instructions, and terminal commands. This is static automation evidence; it
does not claim that a live Chat route or model inventory was observed.
