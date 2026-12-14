# Complete Aro setup

**Complete Aro setup** is a consent-based, environment-scoped guide for the
native Aro Agent Plugins. Aro Management does not install plugins, enable
`chat.plugins.enabled`, or modify settings.

## Native plugins

Install these source repositories separately:

- [Aro Agents for Copilot](https://github.com/UtopikPrompt/aro-agents-for-copilot)
- [Aro Skills for Copilot](https://github.com/UtopikPrompt/aro-skills-for-copilot)

They are Agent Plugins, not VS Code extensions or VSIX files. Run one of the
following supported commands for each source, as appropriate:

```text
/plugin install UtopikPrompt/aro-agents-for-copilot
/plugin install UtopikPrompt/aro-skills-for-copilot
```

Or use GitHub Copilot CLI:

```shell
copilot plugin install UtopikPrompt/aro-agents-for-copilot
copilot plugin install UtopikPrompt/aro-skills-for-copilot
```

The setup UI provides repository links and copy buttons. You decide whether to
open or run them.

## Attestation

The extension cannot reliably inspect native plugin installation. Every plugin
prerequisite therefore starts as **Unknown**. After you consent to the guided
flow, you can confirm each prerequisite yourself:

1. Native plugin support is enabled in this environment.
2. Aro Agents is installed.
3. Aro Skills is installed.

Confirmations are stored in VS Code `globalState` separately for the local
environment or current remote environment kind. The setup view reports the
scope so a local confirmation is not mistaken for remote completion.

**Retry / refresh** preserves existing confirmations. **Reset** asks for
confirmation and clears only the current environment's attestation; it does not
uninstall plugins or change settings. You can always mark an item Unknown.

## Status and walkthrough

The status bar opens the setup view and reports Complete, In progress, or
Unknown. The **Complete Aro setup** walkthrough provides the same guided path
from the VS Code Get Started area. In a Remote SSH, Dev Container, or similar
window, complete setup in that remote window.

## Diagnostics boundary

Diagnostics can detect real VS Code extensions such as GitHub Copilot Chat.
Native plugins are reported as Unknown because extension discovery is not
evidence of plugin installation. Setup attestation is user-provided state, not
a runtime proof of plugin exposure.
