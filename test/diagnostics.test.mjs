import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { collectDiagnostics } = require("../src/diagnostics.js");

test("diagnostics report required extensions and workspace folders", () => {
  const vscode = {
    version: "1.111.0",
    env: { appName: "Visual Studio Code", remoteName: undefined },
    extensions: {
      getExtension(id) {
        if (id === "GitHub.copilot-chat") return undefined;
        return {
          isActive: true,
          packageJSON: {
            version: "1.2.3",
            contributes: id.endsWith("aro-agents-for-copilot")
              ? { chatAgents: [{ path: "./agents/Aro.agent.md" }] }
              : { chatSkills: [{ path: "./skills/test" }] },
          },
        };
      },
    },
    workspace: {
      workspaceFolders: [
        { name: "aro-mgmt", uri: { fsPath: "C:\\repo\\aro-mgmt" } },
      ],
    },
  };

  const report = collectDiagnostics(vscode);
  assert.match(report, /Aro Management Diagnostics/);
  assert.match(report, /VS Code: 1\.111\.0/);
  assert.match(report, /UtopikPrompt\.aro-agents-for-copilot: installed/);
  assert.match(report, /UtopikPrompt\.aro-skills-for-copilot: installed/);
  assert.match(report, /GitHub\.copilot-chat: missing/);
  assert.match(report, /Workspace folders: 1/);
});