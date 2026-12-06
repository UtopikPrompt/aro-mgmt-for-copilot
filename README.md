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
- **Aro Management: Open Model Settings** - Opens the unified group/model page for System and Domain policies. Each group has a horizontal tab, a child-agent list, and Easy/Standard/Complex model controls.

The **Agents** view in the **Aro Management** Activity Bar container lists agents contributed by the Aro extension plus external agents found in workspace `.github/agents` folders and the user's `~/.copilot/agents` folder. Agents use the `aro.group` frontmatter field owned by each agent definition. Domain and display grouping no longer depend on filename prefixes. External agents are read-only in the panel and cannot be disabled by Aro Management. Domain headers have model settings for Easy, Standard, and Complex tasks. Resolution is Domain default, then System default. **Aro** is listed under **Orchestrator** and cannot be disabled.
