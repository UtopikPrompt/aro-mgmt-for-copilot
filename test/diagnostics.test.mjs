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
        return {
          isActive: true,
          packageJSON: {
            version: "1.2.3",
            contributes: {},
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
  assert.match(report, /GitHub\.copilot-chat: installed/);
  assert.match(report, /Aro Agents native plugin: Unknown/);
  assert.match(report, /Aro Skills native plugin: Unknown/);
  assert.match(report, /Workspace folders: 1/);
});

test("diagnostics include bounded Phase 2 runtime counts", () => {
  const vscode = {
    version: "1.111.0",
    env: { appName: "Visual Studio Code", remoteName: "local" },
    extensions: { getExtension() { return undefined; } },
    workspace: { workspaceFolders: [] },
  };

  const report = collectDiagnostics(vscode, {
    judgeContexts: [{ requestId: "req-1" }],
    judgeVerdicts: [{ requestId: "req-1", verdict: "approved" }],
    routingOutcomes: [{ outcome: "approved" }],
  });

  assert.match(report, /Phase 2 runtime dispatch:/);
  assert.match(report, /Judge contexts: 1/);
  assert.match(report, /Judge verdict records: 1/);
  assert.match(report, /Routing outcome records: 1/);
  assert.doesNotMatch(report, /req-1|approved/);
});

test("diagnostics safely summarize injected evolution safety evidence", () => {
  const vscode = {
    version: "1.111.0",
    env: { appName: "Visual Studio Code", remoteName: "local" },
    extensions: { getExtension() { return undefined; } },
    workspace: { workspaceFolders: [] },
  };
  const report = collectDiagnostics(vscode, {
    evolutionSafetyEvidence: [
      { state: "blocked", secret: "must-not-render" },
      { state: "expansion_evidence_eligible" },
      "invalid",
    ],
  });

  assert.match(report, /Evolution operational safety evidence:/);
  assert.match(report, /Evidence records: 2/);
  assert.match(report, /blocked=1, expansion_evidence_eligible=1/);
  assert.doesNotMatch(report, /must-not-render/);
});