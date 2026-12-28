# Diagnostics and health

- **Audience:** Users, support staff, and maintainers.
- **Owner:** Aro Management maintainers.
- **Status:** Current.
- **Source of truth:** `src/diagnostics.js`, `src/extension.js`, and `package.json`.
- **Related links:** [Technical overview](../technical-overview.md), [Troubleshooting](troubleshooting.md), [System architecture](../architecture/system-architecture.md), [Approved execution flow](../approved-execution-flow.md), [Roadmap](../self-improvement-roadmap.md).

## Diagnostic commands

**Current:** Open Diagnostics, Run Health Check, and Copy Diagnostics are
Command Palette actions. They reset or reuse the extension output channel and
produce the same collected text.

The report contains:

- generation timestamp;
- VS Code version and app name;
- local or remote host name;
- presence, activity, version, and contributed agent/skill counts for
  `GitHub.copilot-chat`;
- workspace folder count, names, and filesystem paths;
- native Aro Agents/Aro Skills/Aro Agent Monitor plugin setup as Unknown because native plugins
  are not discoverable as VS Code extensions.

## Health decision

**Current:** Run Health Check passes only when the required Copilot Chat
extension is installed and active. Missing or inactive requirements produce a
warning. Native plugin attestation remains separate and may stay Unknown or be
explicitly Confirmed.

**Contract:** diagnostics are observational. They do not install, repair,
refresh, or activate external services automatically.

## Routing-specific health

**Current:** the Routing Health view keeps these dimensions separate:
model inventory state, model policy/enablement, candidate eligibility, and
historical execution evidence. An inventory rejection does not itself make an
otherwise eligible configured/capability fallback ineligible.

## Status bar aggregation

The VS Code status bar is an overall Aro health summary, not a model count.
Healthy requires active Copilot Chat, available plugin support, enabled routing,
and live model inventory. Checking covers an active or pending refresh. Setup
covers missing or inactive Copilot Chat and disabled plugin support. Degraded
covers disabled routing or stale, fallback, rejected, or unavailable inventory.
Unknown is used when evidence is not yet determinable. The tooltip retains
detailed inventory evidence and offers Aro Health, Control Center, and inventory
refresh actions.

## Privacy

**Current:** the diagnostic text includes workspace paths and local environment
metadata. It contains no credentials by design. Review and redact paths before
sharing externally. See [Privacy and security](../security/privacy-and-security.md).

