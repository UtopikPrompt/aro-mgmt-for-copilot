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
- **Evolution** — Open an optional, read-only provider page under Operations.
- **Requests** — Review privacy-safe `NO_RIGHT_FIT` and missing-agent requests. GitHub actions are click-gated, and nothing is created, submitted, or commented on automatically. See [Missing-agent requests](docs/technical-overview.md#missing-agent-requests).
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
- [Aro Evolution release validation contract](docs/aro-evolution-release-contract.md) — candidate-only signed release, trust, snapshot, activation, rollback, and kill-switch validation.
- [Phase 7 controlled NO-GO readiness](docs/phase-7-readiness-package.md) — static standalone/paired compatibility and an independently signed, zero-mutation rehearsal. P7 is **NO-GO**; promotion, activation, publication, deployment, and runtime integration remain unauthorized.
- [P2 command boundary](docs/p2-command-boundary.md) — exact, default-disabled,
  structural-identity-only Management metadata/client contract for the four
  Evolution validation commands. It is not auto-called or wired into live
  routing, and unavailable, incompatible, or stale metadata preserves baseline.
- [Evolution optional integration](docs/technical-overview.md#evolution-optional-integration) —
  explicit provider discovery, compatibility negotiation, and read-only proposal
  summaries. Evolution remains independently installable and optional.
