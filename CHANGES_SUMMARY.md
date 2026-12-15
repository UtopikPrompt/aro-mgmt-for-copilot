# Agent Inventory Provider/Provenance Enhancement

## Summary
Enhanced Agent Inventory provider/provenance to clearly distinguish native Copilot plugin agents from other agent sources, with proper marketplace and plugin grouping.

## Changes Made

### 1. Core Implementation (`src/agentManager.js`)

#### Modified `discoverCopilotPluginAgents()` function:
- Added new fields to agent objects:
  - `sourceType`: Always set to `"Copilot plugin"` for plugin agents
  - `marketplace`: The marketplace name (e.g., `"aro-plugins"`)
  - `plugin`: The plugin name from plugin.json manifest
  - `providerDisplay`: Formatted string like `"aro-plugins · aro-agents"`
- Updated provenance format:
  - Old: `"aro-agents Copilot plugin"`
  - New: `"Copilot plugin (<marketplace>)"` (e.g., `"Copilot plugin (aro-plugins)"`)
- Special handling for `_direct` marketplace:
  - Format: `"_direct · <plugin>"`

#### Modified `groupAgentsByProvider()` function:
- Updated to use `providerDisplay` field for plugin agents
- Maintains backward compatibility for workspace/user agents

#### Exports:
- Added `discoverCopilotPluginAgents` to module exports for testing

### 2. Test Updates (`test/agentManager.test.mjs`)

#### Updated existing test:
- Modified "getAgents discovers Copilot Native plugin agents" test to verify new fields:
  - `provenance`: `"Copilot plugin (aro-plugins)"`
  - `sourceType`: `"Copilot plugin"`
  - `marketplace`: `"aro-plugins"`
  - `plugin`: `"aro-agents"`
  - `providerDisplay`: `"aro-plugins · aro-agents"`

#### Added new test:
- "discoverCopilotPluginAgents handles _direct marketplace"
  - Tests agents from `_direct` marketplace
  - Verifies correct formatting: `"_direct · my-custom-plugin"`

### 3. Documentation Updates (`docs/technical-overview.md`)

#### Updated "Agent inventory and classification" section:
- Added clear explanation of new provenance model
- Documented new fields: `sourceType`, `marketplace`, `plugin`, `providerDisplay`
- Provided examples of formatted strings
- Explained `_direct` marketplace special case

## Provider String Format Examples

### Standard Marketplace (aro-plugins):
```
provider: "aro-agents"
provenance: "Copilot plugin (aro-plugins)"
sourceType: "Copilot plugin"
marketplace: "aro-plugins"
plugin: "aro-agents"
providerDisplay: "aro-plugins · aro-agents"
```

### Direct Marketplace (_direct):
```
provider: "my-custom-plugin"
provenance: "Copilot plugin (_direct)"
sourceType: "Copilot plugin"
marketplace: "_direct"
plugin: "my-custom-plugin"
providerDisplay: "_direct · my-custom-plugin"
```

### Workspace/User Agents (unchanged):
```
provenance: "Workspace agent" or "User agent"
provider: undefined
```

## Backward Compatibility

- ✅ All existing tests pass (173/173)
- ✅ No changes to local/VSIX/workspace/user agent groups
- ✅ Existing agent discovery logic unchanged
- ✅ Only plugin agents get new provenance model
- ✅ Provider grouping works correctly with new format

## Validation

- ✅ All tests pass: `npm test`
- ✅ Lint passes: `npm run lint`
- ✅ No breaking changes to existing functionality
- ✅ Clear separation between plugin and non-plugin agents

## Files Modified

1. `src/agentManager.js` - Core implementation
2. `test/agentManager.test.mjs` - Test updates
3. `docs/technical-overview.md` - Documentation

## No Changes Required

- Local agent discovery (`.github/agents`, `~/.copilot/agents`)
- VSIX agent discovery
- User agent discovery
- Extension-based agent discovery
- Provider display names system
- Marketplace detection logic
