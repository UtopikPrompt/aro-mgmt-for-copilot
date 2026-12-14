# Aro Management for Copilot

Manage your Aro agent ecosystem in VS Code: configure agents, shape model
routing, research model capabilities, and review routing outcomes.

![Aro Management for Copilot banner](resources/banner.jpg)

## What you can do

- **Agent inventory** — Browse configured and discovered agents, review their capabilities, and manage supported visibility settings.
- **Model routing** — Organize model candidates for different kinds of work.
- **Model capabilities** — Declare model strengths or research all providers or one selected provider with the Model Capability Researcher.
- **Routing Insights** — Review routing outcomes and optional user feedback under Operations.
- **Built-in diagnostics** — Check extension setup and quickly share diagnostic information.
- **Guided setup** — Complete environment-scoped attestations for the native Aro Agents and Aro Skills plugins without automatic installation or settings changes.

## Screenshots

### Routing matrix

The matrix is on by default. Change its Global default or set a Workspace
on/off override; **Inherit Global** removes the override. When off, workers
use the selected Chat model and existing matrix settings are retained.

<img src="resources/routing-matrix.png" alt="Routing Matrix showing model candidate pools by difficulty" width="800">

## Get started

1. Install **Aro Management for Copilot**.
2. Run **Aro Management: Complete Aro Setup** and follow the links or copyable
   commands to install the separate native Aro Agents and Aro Skills plugins.
3. Confirm each prerequisite only after you complete it. States begin as
   **Unknown** and are saved for the local or remote environment.
4. Open **Aro Management** from the VS Code Activity Bar.

Requires VS Code 1.111 or later.

The setup guide never installs plugins or changes `chat.plugins.enabled`.
Remote and local windows maintain separate attestations.

## How Aro works

Aro dispatches requests to available specialist agents; the specialists perform
the domain work. AroJudge provides independent review when additional review is
needed.

## Documentation

- [Technical overview](docs/technical-overview.md) — routing, model policy, capability research, and runtime boundaries.
- [Complete Aro setup](docs/complete-setup.md) — native plugin installation, attestation, retry, reset, and remote boundaries.
- [Aro execution flow](docs/approved-execution-flow.md) — request classes, approval gates, and review process.

## Development

Open the repository in VS Code and start **Debug Aro Management Extension** using **Debug: Start Debugging**. Run `npm test` and `npm run lint` to validate changes.
