# Aro Management documentation

- **Audience:** Users, operators, reviewers, and contributors.
- **Owner:** Aro Management maintainers.
- **Status:** Current documentation index.
- **Source of truth:** Focused pages below; normative workflow links to [Approved Aro execution flow](approved-execution-flow.md).
- **Related links:** [Technical overview](technical-overview.md), [Repository README](../README.md), [Aro Evolution roadmap](self-improvement-roadmap.md).

Labels used by the documentation:

- **Current** — observed in the checked-in implementation.
- **Contract** — required behavior for consumers and orchestrators.
- **Implementation gap** — documented contract not yet fully enforced.
- **Proposed** — approved direction or plan, not implemented behavior.

## Start here

- [Technical overview](technical-overview.md) — concise status map and links.
- [Aro user controls](controls.md) — Control Center, Routing Matrix, settings,
  routing observability, evolution, judge metrics, and diagnostics.
- [Aro ecosystem services](ecosystem-services.md) — canonical service ownership,
  status, activation, publication, and sharing boundaries.
- [Approved Aro execution flow](approved-execution-flow.md) — authoritative lifecycle and verdict workflow.
- [Canonical source](canonical-source.md) — canonical marketplace source.

## Repository conventions

- Portable file and directory names use lowercase kebab-case. This applies to
  TypeScript modules, tests, documentation, configuration-adjacent folders,
  generated webview bundles, images, and archived records.
- TypeScript symbols remain idiomatic: camelCase for values/functions,
  PascalCase for types/classes, and UPPER_SNAKE_CASE for constants.
- Conventional root index names (`README.md`) and VS Code contributed custom
  agent documents (`Aro.agent.md`, `PreflightJudge.agent.md`, and peers) retain
  their established casing because those names are part of their contracts.
- Put extension host TypeScript under `src/host/`, shared contracts under
  `src/shared/`, Lit components under `src/webviews/components/`, page entries
  under `src/webviews/pages/`, and partial Sass files under
  `src/webviews/styles/`.
- Keep Node tests beside their subject area only conceptually: repository
  tests live in `test/` and use the `*.test.mjs` suffix. Fixtures live in
  `test/fixtures/`.
- Keep current documentation under `docs/`; move completed plans and resolved
  incident records to `docs/archive/`, not the repository root. Historical
  records are evidence, not current authority.
- `dist/` and local `.dev-package/`/VSIX output are ignored build artifacts.
  `media/*.js` and `media/aro-theme.css` are generated from
  `src/webviews/pages/` and `src/webviews/styles/`, but are tracked as extension
  runtime assets and must be refreshed by `npm run build:webviews`.
- `.github/workflows/` contains automation, `.vscode/` contains workspace
  development configuration, `agents/` contains extension-contributed agent
  documents, and `resources/` contains packaged static assets.

## Architecture and contracts

- [Aro UX and provenance contract](architecture/aro-ux-contract.md) — cross-page
  automatic behavior, provenance states, accessibility, and validation rules.
- [System architecture](architecture/system-architecture.md)
- [Runtime contracts and state](architecture/runtime-contracts-and-state.md)

## Agents and models

- [Agent inventory and classification](agents/agent-inventory-and-classification.md)
- [Model routing](models/model-routing.md)
- [Model capabilities and domain evidence](models/model-capability-research.md)

## Operations

- [Routing observability and feedback](operations/routing-observability-and-feedback.md)
- [Diagnostics and health](operations/diagnostics-and-health.md)
- [Troubleshooting](operations/troubleshooting.md)

## Evolution, trust, and validation

- [Aro Evolution lifecycle, privacy, and UX specification](aro-evolution-scopes-and-ux.md)
  — authoritative review-first dashboard, fingerprint privacy, proposal
  installation lifecycle, development samples, and no-auto-publish contract.
- [Aro Evolution proposal review view](aro-proposal-detail-view.md) — review
  panel and explicit-install companion to the authoritative specification.
- [Missing-agent requests](requests/missing-agent-requests.md)
- [Privacy and security](security/privacy-and-security.md)
- [Testing and validation](testing/testing-and-validation.md)
- [Regression status and runner](testing/regression-runner.md) — production-safe status and development-only executable workflow
- [Manual regression prompts](testing/regression-prompts.md)

## Future work

- [Aro Evolution roadmap](self-improvement-roadmap.md) is the authority for
  proposed extension splitting, governed evolution, memory, MCP, knowledge
  sharing, fine-tuning, and rollback. The [Evolution specification](aro-evolution-scopes-and-ux.md)
  is authoritative for lifecycle, privacy, and UX.

## Archive

- [Documentation archive](archive/README.md) — completed plans and resolved
  incident records, retained for history with links to their current sources.

