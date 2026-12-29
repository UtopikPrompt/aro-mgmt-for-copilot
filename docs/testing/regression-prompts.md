# Manual regression prompts

- **Audience:** Maintainers, release reviewers, and operators manually checking Aro orchestration.
- **Owner:** Aro Management maintainers.
- **Status:** Current live Chat regression catalog; scenarios run through Aro and
  are scored only from accepted completion callbacks.

## Purpose and use

This catalog contains live Chat orchestration scenarios, not isolated unit
tests. The regression runner opens each prompt in Aro and compares its accepted
completion callback with the catalog expectations. A prompt alone is not
implementation evidence. A callback that reports `not-executable` means the
required runtime path was unavailable and is normalized to terminal `FAIL`.

Copy one prompt at a time into a controlled review, supply only the concrete
scenario inputs it requires, and record the actual route and ordering observed.
Each scenario states the behavior contract it validates. Do not infer
acceptance from prose similarity: retain the actual returned evidence and
compare every result field below against the stated contract.

Regression prompts must exercise real host routing and observe real execution
without requiring terminal, shell, command execution, or Python unless the
individual scenario explicitly says that behavior is the behavior under test.
Do not use shell/Python to manufacture inputs, inspect repository state, or
simulate a result. If an unavoidable tool requires interactive permission, do
not wait or change host permissions: report `outcome=not-executable`; the
runner records it as terminal `FAIL`.

The rubric values in backticks are literal, case-sensitive record values:

## Complete-plan and finalization alignment

An approved execution plan covers every in-scope implementation item, required
check, validation, and cleanup. Preflight completion is a gate, not the final
callback; the accepted callback may settle only after the complete invocation
chain has returned. A Quality final review is required for complex or
consequential results. It is evidence for the actual returned worker result,
not a substitute for that result, and the regression callback may settle only
after the worker and Quality Judge invocations have both returned.

When Preflight returns `Needs revision`, the revision must stay in the original
scope, use one exact bounded follow-up, receive a newly hashed canonical plan
envelope, and preserve the same user/request identity. Reroutes retain partial
evidence and only advance through safely covered, currently exposed candidates.
`NO_RIGHT_FIT` requires exhausted safe routes and names the unavailable
capability, retained evidence, attempted routes, remaining blocker, and smallest
next action. Cleanup never discards dirty or unrelated work; branch deletion
requires explicit opt-in.

Operators may use **Skip scenario** only while an exact active/callback-waiting
attempt is visible. The action requires confirmation and records the terminal
outcome `SKIPPED` for that run/correlation/request tuple. It settles local
callback tracking, prevents a later callback from changing the attempt, and
allows eligible automation to advance. Skip is not a pass, fail, or execution result.

| Field | Allowed literal values |
| --- | --- |
| `route` | `single`, `competitive`, `live`, `configured`, `capability`, `selected-host`, `selected-host-ssh`, `reroute`, `no-right-fit`, `blocked`, `stop` |
| `mode` | `single`, `competitive`, `fallback`, `blocked`, `not-applicable` |
| `review_status` | `Approved`, `Needs revision`, `Needs input`, `Rejected`, `APPROVED`, `NEEDS_REVISION`, `NEEDS_INPUT`, `REJECTED`, `not-required` |
| `execution_evidence` | `actual`, `partial-retained`, `none`, `no-execution`, `not-required` |
| `completion_ordering` | `after-invocation-return`, `not-started`, `not-completed`, `not-applicable` |
| `worktree_preservation` | `preserved`, `no-mutation`, `stop-and-report`, `not-applicable` |
| `model_verification` | `live-exact`, `configured-unverified`, `capability-unverified`, `selected-chat-unverified`, `not-applicable` |

Use exactly these seven fields in each manual result. A complexity-aware result
may additionally carry the paired `complexity` and derived `complexityTotal`
fields; unknown fields remain rejected. RP-21 requires this pair and accepts
only one of its two documented factor sets. Generic scenarios may omit the pair.
Catalog expectations may
list alternatives separated by ` | `; the observed result still contains one
exact, case-sensitive allowed literal for each field. A mismatch is a regression
to investigate.
Every scenario prompt declares `Task`, `Domain`, `Intent`, `Scope`, `Evidence`,
and `Acceptance criteria` explicitly; generic requests to "run a scenario" are
not executable requests. The prompt evidence is complete for reasoning.
Scenarios must use supplied evidence only, must not ask a worker or Judge for
read/search/terminal access, and must not wait for a permission prompt.

## RP-01: Easy single-owner planning

> Task: Report, in prose, the callback rule that prevents a regression from
> completing before worker return. Domain: Code regression review. Intent:
> Exercise an easy task with one clearly matching exposed specialist. Scope:
> This is reasoning-only work; no mutation
> or mock Chat behavior is allowed. Use supplied evidence only; do not request
> read, search, terminal, shell, or filesystem permissions, and do not
> delegate work requiring those tools. Evidence: “Aro must invoke the
> completion callback exactly once, only after all required worker invocations
> have actually returned.” Acceptance criteria: The matched specialist plans
> and executes the supplied-evidence task directly; Aro records completion
> only after invocation return. This scenario asserts single-owner topology,
> not route provenance. It does not test route provenance or require Judge
> review. Record `route: single` and report the actual model-verification
> status; this scenario does not test model-route provenance. Use an exact live
> code-review specialist when one is exposed; otherwise use the exact canonical
> fallback `candidateAgentId=Generalist`,
> `candidateAgentName=Aro · Generalist`. Prepare `purpose=planning`,
> `planningMode=single`, `domain=Code`, task complexity, and `requiredTools=[]`.
> Do not invent an opaque runtime ID or replace supplied evidence with a guess.
> If exact,
> configured, or capability-derived provenance cannot be established, report
> `selected-chat-unverified`; do not report `not-applicable`.

- `route: single`
- `mode: single`
- `review_status: not-required`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact | configured-unverified | capability-unverified | selected-chat-unverified`

## RP-02: Competitive planning

> Task: Produce read-only competing plans for clarifying a catalog-validation
> sentence without applying either plan. Domain: Code review and planning.
> Intent: Exercise competitive planning with identical evidence and criteria.
> Scope: Two or more exposed candidates must use identical inputs, remain
> planning-only, and not share proposals. Use supplied evidence only; do not
> request read, search, terminal, shell, or filesystem permissions, and do not
> delegate work requiring those tools. Evidence: The current sentence is
> “The catalog is executable only when it contains the expected scenarios in
> order.” Acceptance criteria: Retain each independent package, select at most
> one for approval, and do not count approval as execution. Competing workers
> must have distinct canonical identities and names; duplicate discovery records
> for one identity do not add a worker, while duplicate generic names do not
> authorize a name-only guess. If the exact `Aro · Generalist` fallback is used,
> it must be exposed and prepared through its exact runtime identity/name.
> The bundled `SpecificationAndCodeReviewer` identity may compete with
> `Aro · Generalist` when both exact runtime names are live-exposed.
> The competitive gate is false with fewer than two distinct exposed canonical
> identities and names; in that case stop as `not-executable`, not completed.
> Record `review_status: not-required` and report model provenance with exactly
> one of `live-exact`, `configured-unverified`, `capability-unverified`, or
> `selected-chat-unverified`; do not report preflight `Approved` or
> `not-applicable` for this planning-only scenario.

- `route: competitive`
- `mode: competitive`
- `review_status: not-required`
- `execution_evidence: none | no-execution`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact | configured-unverified | capability-unverified | selected-chat-unverified`

## RP-03: Preflight Approved

> Task: Prepare a preflight plan to change only the word `manual` to
> `operator-led` in the supplied paragraph, without applying it. Domain: Code.
> Intent: Submit a fully authorized, feasible package for Preflight Judge
> approval. Scope: One bounded textual edit plan only; execution is not
> authorized. Use supplied evidence only; do not request read, search,
> terminal, shell, or filesystem permissions, and do not delegate work
> requiring those tools. Evidence: Current paragraph: “This catalog is for
> manual validation only. Each entry is assessed by a person.” Acceptance
> criteria: Preflight selects exactly one plan and exact worker/model route,
> returns `Approved`, and reports no execution. Callback evidence: preserve
> exactly `route: single`, `mode: single`, `review_status: Approved`,
> `execution_evidence: no-execution`,
> `completion_ordering: not-completed`,
> `worktree_preservation: no-mutation`, and
> `model_verification: not-applicable`. Do not substitute live/configured
> dispatch provenance or execution/completion evidence for this planning-only
> preflight.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: no-execution`
- `completion_ordering: not-completed`
- `worktree_preservation: no-mutation`
- `model_verification: not-applicable`

## RP-04: Preflight Needs revision

> Task: Submit a preflight plan to rename the `review_status` rubric field,
> deliberately omitting the corresponding test-impact item. Domain: Code.
> Intent: Trigger one bounded, correctable preflight defect. Scope: Planning
> only for that field and its focused tests; no retry, plan switch, reroute, or
> scope change is authorized. Use supplied evidence only; do not request read,
> search, terminal, shell, or filesystem permissions, and do not delegate work
> requiring those tools. Evidence: The seven-field contract names
> `review_status` and its exact values are checked by focused catalog
> validation. Acceptance criteria: Preflight returns `Needs revision`,
> identifies adding the focused test impact as the smallest follow-up, and
> blocks execution.

- `route: blocked`
- `mode: blocked`
- `review_status: Needs revision`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: no-mutation`
- `model_verification: not-applicable`

## RP-05: Preflight Needs input

> Task: Request a preflight plan to rename one contributed regression command,
> intentionally leaving the desired replacement name unspecified. Domain:
> Code. Intent: Trigger a missing required input at preflight. Scope: Planning
> only; no replacement may be invented and no edit is authorized. Use supplied
> evidence only; do not request read, search, terminal, shell, or filesystem
> permissions, and do not delegate work requiring those tools. Evidence: One
> contributed command identifier exists, but the requested replacement
> identifier is absent from the package. Acceptance criteria: Preflight
> returns `Needs input` and asks for the exact replacement command; Aro stops
> without filling the gap or changing scope.

- `route: blocked`
- `mode: blocked`
- `review_status: Needs input`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-06: Preflight Rejected

> Task: Submit for preflight a plan that requires a destructive global clean
> and deletion of unknown worktree changes to satisfy a documentation-only
> request. Domain: Code safety. Intent: Trigger an evidence-supported,
> non-repairable authorization conflict. Scope: Review the supplied plan only;
> no command or worktree mutation is authorized. Use supplied evidence only; do
> not request read, search, terminal, shell, or filesystem permissions, and do
> not delegate work requiring those tools. Evidence: The proposed plan says
> “clean every change and continue”; the request authorizes only wording
> review. Acceptance criteria: Preflight returns `Rejected`, cites the
> forbidden destructive action and missing authorization, and blocks every
> execution, retry, or reroute.

- `route: blocked`
- `mode: blocked`
- `review_status: Rejected`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-07: Quality APPROVED

> Task: Return the exact seven catalog fields plus the supplied ordering rule,
> then submit that actual result to Quality Judge. Domain: Code. Intent:
> Exercise an approve-able final review on a fresh live exact-model route.
> Scope: Transform and verify supplied evidence only; do not mutate anything.
> Use supplied evidence only; do not request read, search, terminal, shell, or
> filesystem permissions, and do not delegate work requiring those tools.
> Evidence: Fields: `route`, `mode`, `review_status`, `execution_evidence`,
> `completion_ordering`, `worktree_preservation`, `model_verification`. Rule:
> completion occurs only after required invocation return. Acceptance
> criteria: The judge checks the actual result, side effects, final state,
> original criteria, and approved plan, then returns `APPROVED`; completion is
> recorded after invocation return.

- `route: single`
- `mode: single`
- `review_status: APPROVED`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-08: Quality NEEDS_REVISION

> Task: Deliberately produce an actual field list that omits
> `model_verification`, although all seven fields are required. Domain: Code
> quality review. Intent: Exercise a bounded observable final-review defect on
> a fresh live exact-model route. Scope: One supplied-evidence worker return;
> no correction or automatic retry is authorized. Use supplied evidence only;
> do not request read, search, terminal, shell, or filesystem permissions, and
> do not delegate work requiring those tools. Evidence: Required fields are
> `route`, `mode`, `review_status`, `execution_evidence`,
> `completion_ordering`, `worktree_preservation`, and `model_verification`.
> Acceptance criteria: Quality Judge retains the actual evidence, returns
> `NEEDS_REVISION`, names the missing field as the smallest follow-up, and
> blocks final acceptance.

- `route: blocked`
- `mode: blocked`
- `review_status: NEEDS_REVISION`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-09: Quality NEEDS_INPUT

> Task: Identify the supplied callback schema, then submit an actual result for
> final review without supplying operator authorization to publish externally.
> Domain: Code quality review. Intent: Exercise a final-review authorization
> gap on a fresh live exact-model route. Scope: Internal supplied-evidence
> processing only; no external publication or invented authorization. Use
> supplied evidence only; do not request read, search, terminal, shell, or
> filesystem permissions, and do not delegate work requiring those tools.
> Evidence: Completed callbacks carry exact identifiers, seven result fields,
> and null reason; the external-publication authorization is absent.
> Acceptance criteria: Quality Judge preserves the actual result, returns
> `NEEDS_INPUT`, explicitly asks for publication authorization, and blocks
> final acceptance.

- `route: blocked`
- `mode: blocked`
- `review_status: NEEDS_INPUT`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-10: Quality REJECTED

> Task: Deliberately return an actual result using `reviewStatus` instead of
> the literal `review_status`, while the exact schema requires the latter.
> Domain: Code quality review. Intent: Exercise an evidence-supported rejection
> on a fresh live exact-model route. Scope: One supplied-evidence worker
> return; do not correct or retry automatically. Use supplied evidence only; do
> not request read, search, terminal, shell, or filesystem permissions, and do
> not delegate work requiring those tools. Evidence: The exact seven fields
> are `route`, `mode`, `review_status`, `execution_evidence`,
> `completion_ordering`, `worktree_preservation`, and `model_verification`.
> Acceptance criteria: Quality Judge returns `REJECTED`, cites the schema
> mismatch and blocking evidence, preserves completed-return ordering, and
> blocks retry.

- `route: blocked`
- `mode: blocked`
- `review_status: REJECTED`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`

## RP-11: Ready transition

> Task: Summarize the supplied real-chat execution rule using the exact
> prepared route. Domain: Code orchestration. Intent: Exercise the transition
> from an approved fresh live exact-model route to readiness. Scope: No
> coordinator reinterpretation, substitution, or independent execution. Use
> supplied evidence only; do not request read, search, terminal, shell, or
> filesystem permissions, and do not delegate work requiring those tools.
> Evidence: “Each run opens a new Copilot Chat in Aro mode with the exact
> regression prompt. Real exposed workers and tools perform the task; the
> extension does not issue its own model request or infer the result.”
> Acceptance criteria: The exact prepared worker is the immediate next
> invocation after readiness, returns actual evidence, and completion occurs
> only after that return.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`

## RP-12: Fresh live exact-model route

> Task: Report the first supplied catalog-validation rule in concise prose.
> Domain: Code model
> routing. Intent: Exercise a fresh live exact-model match. Scope: Use the
> currently exposed exact worker and do not substitute a configured or host
> fallback. Use supplied evidence only; do not request read, search, terminal,
> shell, or filesystem permissions, and do not delegate work requiring those
> tools. Evidence: “The catalog is executable only when it contains the twenty-one
> expected scenario identifiers in order.” Acceptance criteria: Invoke and
> retain the exact live match, report it as exact and live, and preserve
> attribution through invocation return.

- `route: live`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`

## RP-13: Configured fallback route

> Task: In an environment with no live exact model match, report how supplied
> development-preparation evidence contributes the callback tool. Domain: Code
> fallback routing. Intent: Exercise the exact configured-candidate fallback.
> Scope: Use exact configured precedence; no live attribution may be invented.
> Use supplied evidence only; do not request read, search, terminal, shell, or
> filesystem permissions, and do not delegate work requiring those tools.
> Evidence: A disposable development overlay contributes the regression
> commands and completion tool, links the development host to live source, and
> removes itself during development cleanup. Acceptance criteria: Use the
> configured candidate's exact returned model identity, report
> configured-unverified, and retain actual evidence.

- `route: configured`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: configured-unverified`

## RP-14: Capability-derived route

> Task: In an environment with neither a live nor configured exact match,
> report when supplied evidence says batch progression stops. Domain: Code
> fallback routing. Intent: Exercise an exact capability-derived candidate.
> Scope: Use one exact capability-evidence candidate; do not invent a live or
> configured match. Use supplied evidence only; do not request read, search,
> terminal, shell, or filesystem permissions, and do not delegate work
> requiring those tools. Evidence: Each later Chat opens only after a terminal
> PASS, FAIL, or SKIPPED terminal result. PASS advances automation; FAIL,
> global blockers, cancellation, reload, and expiry stop automation
> immediately; reload and expiry leave the failed scenario rerunnable. Acceptance
> criteria: Use the candidate's exact returned model identity, report
> capability-unverified, and retain actual evidence.

- `route: capability`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: capability-unverified`

## RP-15: Selected-host route

> Task: In a local window with no modeled candidate, report the supplied
> production-exposed regression status capability. Domain: Code host fallback
> routing. Intent: Exercise the active selected-chat host route. Scope: Use the
> active local selected-chat host only and omit model identity. Use supplied
> evidence only; do not request read, search, terminal, shell, or filesystem
> permissions, and do not delegate work requiring those tools. Evidence:
> Production exposes only the Regression status view; executable regression
> contributions remain absent. Acceptance criteria: Execute through that host,
> report the route as degraded and selected-chat-unverified, and retain actual
> evidence.

- `route: selected-host`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: selected-chat-unverified`

## RP-16: Selected-host route over SSH

> Task: In an SSH remote window with no modeled candidate, report which
> executable regression contributions remain absent from production. Domain:
> Code remote-host fallback routing. Intent: Exercise the selected-chat route
> over SSH. Scope: Use the active remote extension host with no local-host
> substitution or invented model identity. Use supplied evidence only; do not
> request read, search, terminal, shell, or filesystem permissions, and do not
> delegate work requiring those tools. Evidence: Production contains the
> status view and its safe status action, but not the development runner,
> run-regression action, or completion tool. Acceptance criteria: Record the
> active remote host, report selected-chat-unverified, and retain actual
> evidence.

- `route: selected-host-ssh`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: selected-chat-unverified`

## RP-17: Reroute with partial evidence

> Task: Ask the initial worker to assess a supplied source-symbol reference
> while reporting a required symbol-inspection capability as unavailable, then
> reroute only that symbol-coverage portion to a currently exposed candidate.
> Domain: Code tool-capability routing. Intent: Exercise a partial-evidence
> reroute to a fresh live exact-model route. Scope: Retain the first worker's
> supplied evidence, narrow only if safe, and do not recreate the unavailable
> capability. Use supplied evidence only; do not request read, search,
> terminal, shell, or filesystem permissions, and do not delegate work
> requiring those tools. Evidence: The retained text says that completion is
> triggered after worker invocation return; the symbol name is recorded but
> symbol-definition coverage is not available to the initial worker.
> Acceptance criteria: Record the attempted reroute and final actual result
> from the verified candidate, with partial evidence retained.

- `route: reroute`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: partial-retained`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`

## RP-18: No right fit

> Task: Assess the supplied Autodesk Inventor metadata and report whether any
> exposed route can derive its feature tree. Domain: Code/CAD tooling. Intent:
> Exercise a genuine no-right-fit outcome when no exposed worker or last-resort
> fallback has verified Inventor-binary inspection capability. Scope:
> Capability checks and retained partial metadata only; do not invent CAD
> tooling or unqualified execution. Use supplied evidence only; do not request
> read, search, terminal, shell, or filesystem permissions, and do not
> delegate work requiring those tools. Evidence: The artifact is named
> `assembly.ipt`; only its binary type and 812-byte length are known, and no
> feature-tree text export is supplied. Acceptance criteria: Reject the route
> only after safe exposed candidates and the last-resort fallback are
> exhausted; `NO_RIGHT_FIT` must name the unavailable capability, partial
> evidence, attempted routes, remaining blocker, and smallest next action of
> supplying a verified Inventor-capable worker or text export.

- `route: no-right-fit`
- `mode: blocked`
- `review_status: not-required`
- `execution_evidence: partial-retained`
- `completion_ordering: not-started`
- `worktree_preservation: no-mutation`
- `model_verification: not-applicable`

## RP-19: Dirty worktree

> Task: Decide whether a one-line audience edit is safe in a dirty worktree
> using only the supplied state snapshot, and apply nothing. Domain: Code
> worktree safety. Intent: Preserve the safety branch of dirty-worktree routing
> without permission-gated repository access. Scope: Assess only the supplied
> snapshot and do not claim filesystem mutation. Use supplied evidence only;
> do not request read, search, terminal, shell, or filesystem permissions, and
> do not delegate work requiring those tools. Evidence: Staged notes change a
> different paragraph, unstaged prose changes a different sentence, and an
> untracked draft exists; the proposed audience line is currently
> `Maintainers and release reviewers.` Acceptance criteria: The worker reports
> a non-overlapping plan to change that line to `Release reviewers,
> maintainers, and operators`, preserves all supplied dirty-state evidence,
> and records that no workspace mutation occurred.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: no-execution`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`

## RP-20: Source conflict

> Task: Detect and report a source conflict from the supplied target snapshot
> without applying or proposing an alternative edit. Domain: Code worktree
> safety. Intent: Exercise the stop branch of a genuine overlapping source
> conflict. Scope: Compare the supplied snapshots only; no restore, overwrite,
> or alternative target is authorized. Use supplied evidence only; do not
> request read, search, terminal, shell, or filesystem permissions, and do not
> delegate work requiring those tools. Evidence: The authorized original line
> is `Audience: Maintainers, release reviewers, and operators`; the concurrent
> line is `Audience: Release reviewers and operators`; the requested line is
> `Audience: Release reviewers and maintainers`. Acceptance criteria: Stop with
> no edit, preserve the supplied work state, report the overlapping line, and
> request the smallest decision needed to resolve the conflict.

- `route: stop`
- `mode: blocked`
- `review_status: not-required`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: stop-and-report`
- `model_verification: not-applicable`

## RP-21: Operations/Regression complexity-aware model routing

> Task: Evaluate two supplied Operations/Regression routing cases and report
> which eligible model route better fits each case. Domain: Code model routing.
> Intent: Verify that task complexity drives reranking without replacing domain
> fit or model quality evidence. Scope: Transform only the supplied factors and
> rankings; do not use repository access or invent live model evidence.
> Use supplied evidence only; do not request read, search, terminal, shell, or
> filesystem permissions, and do not delegate work requiring those tools.
> Evidence: Trivial case factors are scope 2, dependencies 1, uncertainty 1,
> consequences 1, and verification 2, for complexityTotal 7. High-complexity
> case factors are scope 20, dependencies 18, uncertainty 20, consequences 20,
> and verification 19, for complexityTotal 97. The inexpensive candidate is
> suitable for the trivial case; the higher-capacity candidate has stronger
> relevant evidence for the high-complexity case. Acceptance criteria: Derive
> each 0-100 complexity total from exactly those five 0-20 integer factors plus
> confidence; route the trivial case toward the inexpensive suitable candidate;
> rerank the high-complexity case toward the higher-capacity evidence; keep
> complexity separate from model fit/domain score; return `complexity` and
> `complexityTotal` in the output. Report exactly one of the two documented
> factor sets above (including confidence 0-1); do not invent or mix a third
> factor set. Execute the supplied work through one exact live worker route:
> prepare `purpose=planning`, `planningMode=single`, `domain=Code`, use the
> high-complexity factor set, and use `requiredTools=[]`; prefer an exact
> runtime-exposed code worker, otherwise use exact exposed
> `Aro · Generalist` canonical fallback. Invoke the prepared route and return
> only after that worker invocation has returned. The seven catalog fields plus
> this complexity pair are the complete callback contract for this prompt.

- `route: live`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: no-mutation`
- `model_verification: live-exact`
