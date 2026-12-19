# Aro Management for Copilot

Manage your Aro agent ecosystem in VS Code: configure agents, shape model
routing, research model capabilities, and review routing outcomes.

![Aro Management for Copilot banner](resources/banner.jpg)

> **🛠️ Aro Marketplace** 📦
> Discover and install agents and skills from the official repository.
> 🔗 <a href="https://github.com/UtopikPrompt/aro-marketplace">Explore the Aro Marketplace ↗</a>

## How Aro works

Aro coordinates specialist agents to execute tasks efficiently. It selects the right routing and model policy for each request, breaks work into bounded tasks, and reconciles results. For high-stakes or complex tasks, Aro invokes the phase-specific **Aro · Preflight Judge** before execution and **Aro · Quality Judge** after execution.

Execution never treats an unexpected file/worktree change as proof of agent
error. Aro requires workers to re-inspect status and diffs, reassess scope, and
preserve unrelated or newly appearing work; a genuine overlap stops with a
focused request for the smallest needed decision.

## What you can do

- **Agent inventory** — Browse configured and discovered agents, review their capabilities, and manage supported visibility settings.
- **Model routing** — Organize model candidates for different kinds of work.
- **Model capabilities** — Declare model strengths or research all providers or one selected provider with the Model Capability Researcher.
- **Routing Insights** — Review routing outcomes and optional user feedback under Operations.
- **Requests** — Review privacy-safe `NO_RIGHT_FIT` and missing-agent requests with click-gated AI local draft previews, click-gated read-only GET search for the exact `ARO-REQUEST` marker in the configured repository, explicit candidate confirmation, and one canonical selected-issue object containing URL, number, title, and creator. The only valid store is the strict `{ schemaVersion: 2, records: [] }` envelope; legacy or malformed state is not migrated or interpreted. Recording transactions are serialized, and blocked malformed stores open an explicit repair panel. Repair requires confirmation, preserves the raw state under a separate quarantine key, replaces it with an empty schema-v2 store, and never replays the failed request. The tool reports that the panel opened and refreshed with focus requested, without claiming an acknowledged DOM focus. Requests never automatically link, create, submit, comment on, or refresh an issue.
- **Built-in diagnostics** — Check extension setup and quickly share diagnostic information.
- **Marketplace** — Install Aro plugins directly from the Agents view. The "Install Aro plugins" action installs both Aro agents and Aro skills sequentially from the repository `UtopikPrompt/aro-marketplace`. For backward compatibility, the legacy alias `UtopikPrompt/aro-marketplace` is also supported.

## Screenshots

### Routing matrix

The matrix is on by default. Change its Global default or set a Workspace
on/off override; **Inherit Global** removes the override. When off, workers
use the selected Chat model and existing matrix settings are retained.

<img src="resources/routing-matrix.png" alt="Routing Matrix showing model candidate pools by difficulty" width="800">

## Documentation

- [Technical overview](docs/technical-overview.md) — routing, model policy, capability research, and runtime boundaries.
- [Aro execution flow](docs/approved-execution-flow.md) — request classes, approval gates, and review process.
- [Aro Evolution roadmap](docs/self-improvement-roadmap.md) — complete implementation plan for governed agent evolution, memory, MCP, knowledge sharing, fine-tuning, and rollback.
