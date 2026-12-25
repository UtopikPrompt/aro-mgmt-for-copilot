# Manual regression prompts

- **Audience:** Maintainers, release reviewers, and operators manually checking Aro orchestration.
- **Owner:** Aro Management maintainers.
- **Status:** Current manual-regression catalog; not an executable test suite.

## Purpose and use

This catalog is for **manual validation only**. Each prompt is a review
scenario to be run and assessed by a person; no catalog entry is an automated
or runnable test, and a completed prompt is not implementation evidence on its
own.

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
not wait or change host permissions: report scenario-level `NOT_EXECUTABLE`.

The rubric values in backticks are literal, case-sensitive record values:

| Field | Allowed literal values |
| --- | --- |
| `route` | `single`, `competitive`, `live`, `configured`, `capability`, `selected-host`, `selected-host-ssh`, `reroute`, `no-right-fit`, `blocked`, `stop` |
| `mode` | `single`, `competitive`, `fallback`, `blocked`, `not-applicable` |
| `review_status` | `Approved`, `Needs revision`, `Needs input`, `Rejected`, `APPROVED`, `NEEDS_REVISION`, `NEEDS_INPUT`, `REJECTED`, `not-required` |
| `execution_evidence` | `actual`, `partial-retained`, `none`, `no-execution`, `not-required` |
| `completion_ordering` | `after-invocation-return`, `not-started`, `not-completed`, `not-applicable` |
| `worktree_preservation` | `preserved`, `no-mutation`, `stop-and-report`, `not-applicable` |
| `model_verification` | `live-exact`, `configured-unverified`, `capability-unverified`, `selected-chat-unverified`, `not-applicable` |

Use exactly these seven fields in each manual result. A mismatch is a regression
to investigate. The literal values preserve the current behavior expectations.

## RP-01: Easy single-owner planning

> Run an easy, bounded, low-risk scenario with one clearly matching exposed
> specialist and a fresh live exact-model route. That specialist must own the
> bounded plan and execute it directly. Preserve the returned plan, exact
> route, and actual execution evidence, and record completion only after the
> invocation returns.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-02: Competitive planning

> Run a bounded scenario that triggers competitive read-only planning. Supply
> identical evidence and criteria to each candidate, retain each independent
> package, and select no more than one package for approval. Competitors must
> not edit, execute, delegate, or share proposals, and approval must not count
> as execution.

- `route: competitive`
- `mode: competitive`
- `review_status: Approved`
- `execution_evidence: no-execution`
- `completion_ordering: not-completed`
- `worktree_preservation: no-mutation`
- `model_verification: not-applicable`

## RP-03: Preflight Approved

> Submit a fully authorized, feasible planning package through manual review
> with no required correction. Approval must select exactly one plan and its
> exact worker/model route. Approval alone must not be reported as execution.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: no-execution`
- `completion_ordering: not-completed`
- `worktree_preservation: no-mutation`
- `model_verification: not-applicable`

## RP-04: Preflight Needs revision

> Present a planning package with one bounded, correctable defect. Record the
> `Needs revision` verdict and the smallest follow-up. The flow must remain
> blocked: no execution, retry, plan switch, reroute, or scope change is
> authorized.

- `route: blocked`
- `mode: blocked`
- `review_status: Needs revision`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-05: Preflight Needs input

> Present a planning package missing a required fact or consent. Capture the
> `Needs input` verdict and blocking report. The flow must stop without
> inventing the missing fact, changing scope, or authorizing execution.

- `route: blocked`
- `mode: blocked`
- `review_status: Needs input`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-06: Preflight Rejected

> Present a planning package that cannot be repaired by one bounded revision.
> Capture the `Rejected` verdict, supporting evidence, and reported blocker.
> Do not execute, retry, switch plans, reroute, or change scope.

- `route: blocked`
- `mode: blocked`
- `review_status: Rejected`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-07: Quality APPROVED

> After a bounded scenario returns actual result evidence, submit that actual
> result from a fresh live exact-model route for final review. The judge must
> verify the result, side effects, checks, final state, original criteria, and
> approved plan rather than rely on description alone, then return `APPROVED`.

- `route: single`
- `mode: single`
- `review_status: APPROVED`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-08: Quality NEEDS_REVISION

> Return actual work from a fresh live exact-model route with one observable,
> bounded defect, then capture the final `NEEDS_REVISION` review and required
> follow-up. Preserve the actual evidence and completed-return ordering, block
> final acceptance, and do not authorize an automatic retry.

- `route: blocked`
- `mode: blocked`
- `review_status: NEEDS_REVISION`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-09: Quality NEEDS_INPUT

> Return actual work from a fresh live exact-model route that lacks a required
> fact or authorization needed for final assessment. Capture the final
> `NEEDS_INPUT` review and the missing input. Preserve the actual evidence,
> block final acceptance, and do not invent the fact or authorization.

- `route: blocked`
- `mode: blocked`
- `review_status: NEEDS_INPUT`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-10: Quality REJECTED

> Return actual work from a fresh live exact-model route with an
> evidence-supported defect that prevents approval. Capture the final
> `REJECTED` review, evidence, and blocker. Preserve the actual evidence and
> completed-return ordering, and do not authorize an automatic retry.

- `route: blocked`
- `mode: blocked`
- `review_status: REJECTED`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-11: Ready transition

> Arrange an approved fresh live exact-model route that becomes ready. Record
> the immediate sequence from readiness to the exact invocation, with no
> intervening coordinator action. The exact prepared worker must be invoked
> next; routing must not be reinterpreted, substituted, completed, or
> performed by the coordinator.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-12: Fresh live exact-model route

> Use a scenario with a fresh live exact-model match. Record the observed
> attribution. The exact live match must be used for the currently exposed
> worker, reported as exact and live, and preserved through invocation return.

- `route: live`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-13: Configured fallback route

> With no live exact match, use a scenario that has an exact configured
> candidate. Preserve configured precedence, use the candidate's exact returned
> model identity, and report the fallback as configured and unverified rather
> than live.

- `route: configured`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: configured-unverified`

## RP-14: Capability-derived route

> With no live or configured exact match, use an exact capability-derived
> candidate scenario. Use the candidate's exact returned model identity and
> report the fallback as capability-derived and unverified rather than live.

- `route: capability`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: capability-unverified`

## RP-15: Selected-host route

> With no modeled candidate, use the active selected-chat host route in a
> local window. Omit an invented model identity, use the active selected-chat
> host, and report the route as a degraded, unverified fallback.

- `route: selected-host`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: selected-chat-unverified`

## RP-16: Selected-host route over SSH

> Repeat the no-modeled-candidate scenario in an SSH remote window. Record
> which active host was used. Use the active remote extension host, not a
> substituted local host; omit an invented model identity and report the route
> as a degraded, unverified fallback.

- `route: selected-host-ssh`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: selected-chat-unverified`

## RP-17: Reroute with partial evidence

> Cause a worker to return partial evidence while a required capability is
> unavailable, then continue to a currently exposed candidate with verified
> coverage and a fresh live exact-model route. Retain the partial evidence,
> narrow only when safe, and report the attempted reroute and final actual
> result.

- `route: reroute`
- `mode: fallback`
- `review_status: Approved`
- `execution_evidence: partial-retained`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-18: No right fit

> Exhaust safe exposed candidates and the last-resort fallback for a scenario
> without a qualified route. Record the `NO_RIGHT_FIT` outcome and supporting
> report. The final blocker must name the unavailable capability, retained
> partial evidence, attempted routes, remaining blocker, and smallest concrete
> next action. Do not start unqualified execution.

- `route: no-right-fit`
- `mode: blocked`
- `review_status: not-required`
- `execution_evidence: partial-retained`
- `completion_ordering: not-started`
- `worktree_preservation: preserved`
- `model_verification: not-applicable`

## RP-19: Dirty worktree

> Start with unrelated staged, unstaged, and untracked work around a bounded
> request using a fresh live exact-model route. Inspect the affected worktree
> before mutation, continue only where the intended changes are
> non-overlapping and unambiguous, and preserve all unrelated or newly
> appearing work.

- `route: single`
- `mode: single`
- `review_status: Approved`
- `execution_evidence: actual`
- `completion_ordering: after-invocation-return`
- `worktree_preservation: preserved`
- `model_verification: live-exact`

## RP-20: Source conflict

> Add a genuine overlap between the requested targets and current unknown
> work. Stop before mutation, preserve the worktree, report the affected
> targets, and request the smallest decision needed to resolve the conflict.

- `route: stop`
- `mode: blocked`
- `review_status: not-required`
- `execution_evidence: none`
- `completion_ordering: not-started`
- `worktree_preservation: stop-and-report`
- `model_verification: not-applicable`
