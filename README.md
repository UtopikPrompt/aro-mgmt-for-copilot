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

The **Agents** view in the **Aro Management** Activity Bar container lists agents grouped by domain. Each domain is represented by its advisor agent, whose checkbox enables or disables that advisor. The domain's other agents are listed beneath it with their own checkboxes. Disabled agents are hidden from Copilot Chat, and the selection is saved globally. **Aro** is listed at the top without a checkbox because it is the orchestrator that the other agents depend on.
