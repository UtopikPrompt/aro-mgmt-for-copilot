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