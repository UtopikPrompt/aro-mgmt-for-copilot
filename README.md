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

## Screenshots

### Routing matrix

The matrix is on by default. Change its Global default or set a Workspace
on/off override; **Inherit Global** removes the override. When off, workers
use the selected Chat model and existing matrix settings are retained.

<img src="resources/routing-matrix.png" alt="Routing Matrix showing model candidate pools by difficulty" width="800">

## Get started

1. Install **Aro Management for Copilot**, **Aro Agents for Copilot**, and **Aro Skills for Copilot**.
2. Open **Aro Management** from the VS Code Activity Bar.

Requires VS Code 1.111 or later.

## How Aro works

Aro dispatches requests to available specialist agents; the specialists perform
the domain work. AroJudge provides independent review when additional review is
needed.

## Documentation

- [Technical overview](docs/technical-overview.md) — routing, model policy, capability research, and runtime boundaries.
- [Aro execution flow](docs/approved-execution-flow.md) — request classes, approval gates, and review process.

## Development

Open the repository in VS Code and start **Debug Aro Management Extension** using **Debug: Start Debugging**. Run `npm test` and `npm run lint` to validate changes.
