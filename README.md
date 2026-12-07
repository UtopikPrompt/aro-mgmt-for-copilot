# Aro Management for Copilot

A VS Code extension and repository for managing Aro agent and skills deployments.

## Structure

- `src/` - Extension runtime and management features.
- `scripts/` - Validation and maintenance scripts.
- `test/` - Management extension tests.
- `docs/` - Management workflows.

## Dependencies

The management extension depends on [Aro Agents for Copilot](https://github.com/UtopikPrompt/aro-agents-for-copilot).

## Debugging

Open this repository in VS Code and use **Debug: Start Debugging** with
**Debug Aro Management Extension**. The Extension Development Host exposes
these commands from the Command Palette:

- **Aro Management: Open Diagnostics** - Shows the Aro runtime and workspace diagnostic report.
- **Aro Management: Run Health Check** - Checks required Aro and Copilot extensions.
- **Aro Management: Copy Diagnostics** - Copies the diagnostic report to the clipboard.
- **Aro Management: Open Model Settings** - Opens the unified System, Workspace, and Domain policy page with Easy/Standard/Complex model assignments.
- **Aro Management: Open Model Learning** - Shows verified routing outcomes grouped by model, domain, and difficulty and allows resetting the workspace scorecard.
- **Aro Management: Configure OpenRouter Benchmark API Key** - Stores an OpenRouter key in VS Code SecretStorage for cached benchmark refresh.
- **Aro Management: Refresh Benchmark Cache** - Downloads and caches benchmark rankings; failures leave existing policy behavior unchanged.
- **Aro Management: Configure Benchmark Source** - Enables/disables a source and stores or clears its API key.
- **Aro Management: Add Benchmark Source** - Adds a custom named endpoint with optional API-key authentication.
- **Aro Management: Remove Benchmark Source** - Removes a custom source and its secret.

The **Agents** view in the **Aro Management** Activity Bar container lists agents contributed by the Aro extension plus external agents found in workspace `.github/agents` folders and the user's `~/.copilot/agents` folder. Groups are discovered from catalog data rather than hardcoded filename prefixes. Agent routing uses Copilot `description`, tools, and available subagent state. External agents are read-only in the panel and cannot be disabled by Aro Management. System, workspace, and domain policies provide Easy, Standard, and Complex model settings. Resolution is Domain, then Workspace, then System default. **Aro** is listed under **Orchestrator** and cannot be disabled.

Agent rows distinguish **Aro extension / configured** entries from **workspace/user discovered** entries. The panel does not claim that a discovered agent is currently active in Copilot or that a configured model is resolved at runtime. Model settings are policy preferences; runtime availability and resolution must be verified by Copilot.
