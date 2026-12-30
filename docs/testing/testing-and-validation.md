# Testing and validation

- **Audience:** Maintainers, contributors, and release reviewers.
- **Owner:** Aro Management maintainers.
- **Status:** Current baseline plus proposed extension-host coverage.
- **Source of truth:** `package.json`, `scripts/validate.mjs`, `.github/workflows/ci.yml`, and `.vscode/launch.json`.
- **Related links:** [Technical overview](../technical-overview.md), [System architecture](../architecture/system-architecture.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap testing plan](../self-improvement-roadmap.md#test-strategy).

**Current manual validation:** use the [manual regression prompt catalog](regression-prompts.md)
for reusable, human-assessed orchestration scenarios. It is not an executable
test suite or a substitute for observed implementation evidence.

**Current production status:** **Operations > Regression** always opens a
packaged, non-executable status view with the development setup instructions.
It can open the documentation and copy setup steps, but cannot run, finalize, or
export regression attempts.

**Current development-only execution:** the [regression runner](regression-runner.md)
is enabled only by the disposable development manifest overlay
(`npm run dev:prepare`) and is statically absent from production. It opens a
new real Copilot Chat in the contributed Aro mode with the exact regression
prompt. Aro's exact-once completion tool validates the callback; the extension
does not capture Chat responses or issue a private model request. The overlay
requires no API proposal. Reload, malformed storage, cancellation, and
terminal outcomes do not resume execution. No host permission settings or
auto-approval policy are changed.
Malformed regression storage remains read-only until the user confirms
**Reset regression state**, which replaces the v3 value with a fresh writable
store without touching unrelated workspace state.

The production manifest is the static release source. Executable regression
contributions exist only in `scripts/dev-host/regression-contributions.json`;
F5 prepares an atomic cache overlay with links to live source.
`npm run dev:clean` removes it. Explicit live regression uses
`npm run dev:prepare:live` to additionally expose sibling specialist workers. The
safe status command is present in both
production and development manifests; it is not used to detect or activate the
runner.

The prepared debugger also loads development-only Evolution samples. Approving
an Agent or Skill sample uses the production installation path: it asks for
Workspace or User scope and writes an actual VS Code customization file. Sample
review status remains ephemeral for the current session, while the file is
durable until the developer removes it. Publication samples remain review-only
and cannot create GitHub drafts.

## Current validation

**Current:** `npm test` runs
`node --test --test-concurrency=4 --test-timeout=30000 test/*.test.mjs`.
The checkout includes the regression runner test suite under
`test/*.test.mjs`; each run must report the concrete command and outcome.

The regression catalog test additionally requires self-contained `Evidence`
and an explicit supplied-evidence-only policy in every scenario. It rejects
repository paths, file-reading instructions, and terminal commands so normal
scenarios do not depend on permission-gated host tools. This validates the
catalog contract, not live Chat behavior.

**Current:** `npm run lint` executes `node scripts/validate.mjs`. It validates
extension contributions/registrations, agent definitions, and Extension Host
launch configuration as implemented by that script.

**Current:** the VS Code task **Aro Management: Test** invokes the package
test command. The **Debug Aro Management Extension** launch uses a normal
developer profile and disables the previous
`UtopikPrompt.agent-roster-for-copilot-chat` extension; F5 alone is not E2E
evidence.

## Current coverage intent

| Layer | Current runner | Scope |
| --- | --- | --- |
| Unit | Node test command | Pure modules exercised with concrete temporary state, exact Chat command/query arguments, and callback validation/progression |
| Integration/contracts | Node tests plus lint script | Manifest contributions, code registrations, agent definitions, launch setup |
| Manual/Extension Host | F5 | Interactive activation and UI diagnosis, not isolated evidence |

## Proposed extension-host strategy

**Proposed:** add `test/e2e/` scenarios that launch a real VS Code Extension
Development Host using isolated `profile/`, `extensions/`, `workspace/`,
`home/`, and `evidence/<run-id>/` roots. Windows runs locally; Linux CI runs
natively under Xvfb. Docker is not required.

**Proposed:** a scenario registry maps commands, language-model tools, chat
agents, and webview flows to deterministic assertions. Evidence records dirty
state, platform/tool versions, redacted logs, and denied
operations. A rerun with the same scenario inputs should reproduce the same
scenario outcomes.

**Proposed:** external mutation is denied by default. GitHub writes, browser
launches, marketplace installation, real settings state, credential access,
real model prompts, and child processes outside the chosen host/Xvfb tooling
are prohibited. External reads use approved local test resources.

## Proposed first slice

1. Launch an isolated host.
2. Assert contributed command and LM-tool registration matches `package.json`.
3. Resolve one routing policy and assert the exact `modelArgument`.
4. Record zero denied mutations and unmatched requests.
5. Emit `manifest.json` and `summary.md`.

## Acceptance for future E2E

**Proposed:** the first slice passes on Windows and Linux Xvfb, the normal
profile remains unchanged, every contribution maps to a scenario or a stated
not-applicable reason, evidence contains no secrets/raw prompts/absolute user
paths, and existing `npm test` and `npm run lint` commands remain passing.

Runner choice, dependencies, injectable network seams, CI job creation, and
scenario resources require separate implementation approval.

