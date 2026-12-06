import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  getAgentId,
  getAgentDisplayName,
  getAgents,
  getDisabledContextKey,
  getAgentDomain,
  groupAgentsByDomain,
  normalizeModelPolicy,
  resolveModelPolicy,
  parseAgentName,
  parseAgentGroup,
} = require("../src/agentManager.js");

test("agent frontmatter supplies grouping instead of filename prefixes", () => {
  assert.equal(
    getAgentDomain("CodeNextJsSpecialist", "---\naro.group: Frontend\nname: CodeNextJsSpecialist\n---"),
    "Frontend",
  );
  assert.equal(
    getAgentDomain("InfraKubernetesEngineer", "---\naro.group: Platform\nname: InfraKubernetesEngineer\n---"),
    "Platform",
  );
  assert.equal(getAgentDomain("Aro", "---\naro.group: Orchestrator\nname: Aro\n---"), "Orchestrator");
  assert.equal(parseAgentGroup("---\naro.group: \"Code\"\nname: Test\n---"), "Code");
});

test("model policy resolves domain and system defaults", () => {
  const policy = normalizeModelPolicy({
    system: {
      standard: { id: "system", vendor: "copilot", name: "System" },
    },
    domains: {
      Code: {
        standard: { id: "domain", vendor: "copilot", name: "Domain" },
      },
    },
  });

  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "standard",
  }).source, "domain");
  assert.equal(resolveModelPolicy(policy, {
    domain: "Gov / Docs",
    difficulty: "standard",
  }).source, "system");
});

test("agent ids and names are derived from contributed agent files", () => {
  assert.equal(getAgentId("./agents/CodeGeneralist.agent.md"), "CodeGeneralist");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.agent.md"), "test");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.md"), "test");
  assert.equal(getAgentDisplayName("CodeGeneralist", "CodeGeneralist"), "Generalist");
  assert.equal(getAgentDisplayName("Code Next.js Specialist", "CodeNextJsSpecialist"), "Next.js Specialist");
  assert.equal(getAgentDisplayName("Aro", "Aro"), "Aro");
  assert.equal(
    parseAgentName("---\nname: \"Code Generalist\"\n---\nInstructions", "fallback"),
    "Code Generalist",
  );
  assert.equal(parseAgentName("No frontmatter", "fallback"), "fallback");
});

test("agents are grouped by domain with Aro kept separate", () => {
  const agent = (id, name, domain) => ({ id, name, domain, enabled: true });
  const groups = groupAgentsByDomain([
    agent("Aro", "Aro", "Orchestrator"),
    agent("CodeGeneralist", "Code Generalist", "Code"),
    agent("InfraKubernetesEngineer", "Kubernetes Engineer", "Infra"),
  ]);

  assert.deepEqual(groups.orchestrator.map((item) => item.id), ["Aro"]);
  const code = groups.domains.find((group) => group.name === "Code");
  assert.deepEqual(code.members.map((item) => item.id), ["CodeGeneralist"]);
  assert.equal(groups.domains.some((group) => group.name === "Business"), false);
  assert.equal(getDisabledContextKey("Aro"), "aroMgmt.agentDisabled.Aro");
});

test("getAgents keeps Aro enabled and assigns domains", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-mgmt-"));
  try {
    fs.mkdirSync(path.join(dir, "agents"));
    fs.writeFileSync(path.join(dir, "agents", "Aro.agent.md"), "---\naro.group: Orchestrator\nname: Aro\n---\n");
    fs.writeFileSync(
      path.join(dir, "agents", "CodeGeneralist.agent.md"),
      "---\naro.group: Custom Code\nname: Code Generalist\n---\n",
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
    assert.equal(code.domain, "Custom Code");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
