# Testing and validation

- **Audience:** Maintainers, contributors, and release reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current baseline plus proposed extension-host coverage.
- **Source of truth:** `package.json`, `scripts/validate.mjs`, `.github/workflows/ci.yml`, and `.vscode/launch.json`.
- **Related links:** [Technical overview](../technical-overview.md), [System architecture](../architecture/system-architecture.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap testing plan](../self-improvement-roadmap.md#test-strategy).

## Current validation

**Current:** `npm test` runs
`node --test --test-concurrency=4 --test-timeout=30000 test/*.test.mjs`.
The repository currently contains test fixtures but no matching
`test/*.test.mjs` files in this checkout; a real test run therefore depends on
the final worktree contents and must be reported exactly rather than inferred.

**Current:** `npm run lint` executes `node scripts/validate.mjs`. It validates
extension contributions/registrations, agent definitions, and Extension Host
launch configuration as implemented by that script.

**Current:** the VS Code task **Aro Management: Test** invokes the package
test command. The **Debug Aro Management Extension** launch uses a normal
developer profile and disables the legacy
`UtopikPrompt.agent-roster-for-copilot-chat` extension; F5 alone is not E2E
evidence.

## Current coverage intent

| Layer | Current runner | Scope |
| --- | --- | --- |
| Unit | Node test command | Pure modules and handlers with mocked VS Code API, if tests are present |
| Integration/contracts | Node tests plus lint script | Manifest contributions, code registrations, agent definitions, launch setup |
| Manual/Extension Host | F5 | Interactive activation and UI diagnosis, not isolated evidence |

## Proposed extension-host strategy

**Proposed:** add `test/e2e/` scenarios that launch a real VS Code Extension
Development Host using isolated `profile/`, `extensions/`, `workspace/`,
`home/`, and `evidence/<run-id>/` roots. Windows runs locally; Linux CI runs
natively under Xvfb. Docker is not required.

**Proposed:** a scenario registry maps commands, language-model tools, chat
agents, and webview flows to deterministic assertions. Evidence records dirty
state, platform/tool versions, mock counts, redacted logs, and denied
operations. A rerun with the same fixtures should reproduce the same
scenario outcomes.

**Proposed:** external mutation is denied by default. GitHub writes, browser
launches, marketplace installation, real settings state, credential access,
real model prompts, and child processes outside the chosen host/Xvfb tooling
are prohibited. External reads use sanitized local mocks.

## Proposed first slice

1. Launch an isolated host.
2. Assert contributed command and LM-tool registration matches `package.json`.
3. Resolve one fixture routing policy and assert the exact `modelArgument`.
4. Record zero denied mutations and unmatched requests.
5. Emit `manifest.json` and `summary.md`.

## Acceptance for future E2E

**Proposed:** the first slice passes on Windows and Linux Xvfb, the normal
profile remains unchanged, every contribution maps to a scenario or a stated
not-applicable reason, evidence contains no secrets/raw prompts/absolute user
paths, and existing `npm test` and `npm run lint` commands remain passing.

Runner choice, dependencies, injectible network seams, CI job creation, and
fixtures require separate implementation approval.

