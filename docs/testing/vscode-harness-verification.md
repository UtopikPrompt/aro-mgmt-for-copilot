# VS Code harness verification

VS Code Copilot behavior must be established by isolated-host evidence before
this project documents it as guaranteed:

- model array ordering and fallback;
- exact resolved model attribution;
- `tools` inheritance and strict tool filtering;
- subagent exposure and nested-delegation prevention;
- lazy skill discovery and skill-body loading;
- instruction and `applyTo` attachment boundaries.

Verification record fields:

- VS Code and extension versions;
- host scope (`local` or `ssh`);
- exact agent runtime ID and display name;
- exact model route or omission reason;
- exact declared and observed tool surface;
- selected skill name, version, and loaded body evidence;
- observed result and terminal outcome.

Do not represent a manifest, catalog entry, or callback attestation as proof of
host-observed invocation, resolved model identity, skill loading, or tool
inheritance.
