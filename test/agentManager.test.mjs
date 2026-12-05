import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  parseAgentName,
} = require("../src/agentManager.js");

test("agent ids and names are derived from contributed agent files", () => {
  assert.equal(getAgentId("./agents/CodeGeneralist.agent.md"), "CodeGeneralist");
  assert.equal(
    parseAgentName("---\nname: \"Code Generalist\"\n---\nInstructions", "fallback"),
    "Code Generalist",
  );
  assert.equal(parseAgentName("No frontmatter", "fallback"), "fallback");
});

test("agents are grouped under their domain advisor with Aro kept separate", () => {
  const agent = (id, name, domain) => ({ id, name, domain, enabled: true });
  const groups = groupAgentsByDomain([
    agent("Aro", "Aro", "Orchestrator"),
    agent("CodeDomainAdvisor", "Code Advisor", "Code"),
    agent("CodeGeneralist", "Code Generalist", "Code"),
    agent("InfraDevOpsAdvisor", "Infra Advisor", "Infra"),
  ]);

  assert.deepEqual(groups.orchestrator.map((item) => item.id), ["Aro"]);
  const code = groups.domains.find((group) => group.name === "Code");
  assert.equal(code.advisor.id, "CodeDomainAdvisor");
  assert.deepEqual(code.members.map((item) => item.id), ["CodeGeneralist"]);
  assert.equal(groups.domains.some((group) => group.name === "Business"), false);
  assert.equal(getDisabledContextKey("Aro"), "aroMgmt.agentDisabled.Aro");
});

test("getAgents keeps Aro enabled and assigns domains", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-mgmt-"));
  try {
    fs.mkdirSync(path.join(dir, "agents"));
    fs.writeFileSync(path.join(dir, "agents", "Aro.agent.md"), "---\nname: Aro\n---\n");
    fs.writeFileSync(
      path.join(dir, "agents", "CodeGeneralist.agent.md"),
      "---\nname: Code Generalist\n---\n",
    );
    const vscode = {
      extensions: {
        getExtension: () => ({
          extensionPath: dir,
          packageJSON: {
            contributes: {
              chatAgents: [
                { path: "./agents/Aro.agent.md" },
                { path: "./agents/CodeGeneralist.agent.md" },
              ],
            },
          },
        }),
      },
    };

    const agents = getAgents(vscode, ["Aro", "CodeGeneralist"]);
    const aro = agents.find((agent) => agent.id === "Aro");
    const code = agents.find((agent) => agent.id === "CodeGeneralist");
    assert.equal(aro.enabled, true);
    assert.equal(aro.domain, "Orchestrator");
    assert.equal(code.enabled, false);
    assert.equal(code.domain, "Code");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
