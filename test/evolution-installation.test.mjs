import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  installEvolutionDefinition,
} = require("../dist/host/evolution-installation.cjs");
const {
  getAgents,
  resolveAgentClassification,
} = require("../dist/host/agent-manager.cjs");

function proposal(overrides = {}) {
  return {
    id: "proposal",
    category: "Agent",
    type: "New",
    name: "Dependency Reviewer",
    purpose: "Review dependencies.",
    domain: "Code",
    proposedDefinition: [
      "---",
      "name: Dependency Reviewer",
      "description: Review dependencies.",
      "---",
      "Review dependency changes.",
      "",
    ].join("\n"),
    scope: "",
    existingCoverage: "",
    evidence: "",
    impact: "",
    currentBehavior: "",
    proposedBehavior: "",
    tools: [],
    sourceRequestId: null,
    createdAt: "2026-12-30T00:00:00.000Z",
    updatedAt: "2026-12-30T00:00:00.000Z",
    source: "test",
    reason: "test",
    status: "review",
    destination: "test",
    usage: null,
    successRate: null,
    positiveFeedback: null,
    ...overrides,
  };
}

function withRoot(callback) {
  const root = fs.mkdtempSync(path.join(process.cwd(), ".evolution-installation-test-"));
  try {
    callback(root);
  } finally {
    fs.rmSync(root, { recursive: true, force: true });
  }
}

test("New agent approval creates the workspace agent definition from the payload", () => {
  withRoot((root) => {
    const install = installEvolutionDefinition(proposal(), [root], "workspace");
    const expected = path.join(
      root,
      ".github",
      "agents",
      "DependencyReviewer.agent.md",
    );

    assert.equal(install.filePath, expected);
    assert.equal(install.operation, "created");
    const installedDefinition = fs.readFileSync(expected, "utf8");
    assert.match(installedDefinition, /^modelPolicyDomain: Code$/m);
    assert.equal(
      installedDefinition.replace(/^modelPolicyDomain: Code\n/m, ""),
      proposal().proposedDefinition,
    );

    const [discovered] = getAgents({
      extensions: { all: [], getExtension: () => undefined },
      workspace: { workspaceFolders: [{ uri: { fsPath: root } }] },
      lm: { tools: [] },
    }, path.join(root, ".copilot-user"));
    assert.equal(discovered.domain, "Code");
    assert.equal(
      resolveAgentClassification({ declaredDomain: discovered.domain }).domain,
      "Code",
    );
  });
});

test("New agent approval persists the domain for user definitions", () => {
  withRoot((root) => {
    const install = installEvolutionDefinition(
      proposal({ domain: "Infrastructure" }),
      [root],
      "user",
    );

    assert.equal(
      install.filePath,
      path.join(root, "agents", "DependencyReviewer.agent.md"),
    );
    assert.match(
      fs.readFileSync(install.filePath, "utf8"),
      /^modelPolicyDomain: Infrastructure$/m,
    );
  });
});

test("Update skill approval preserves location and replaces the user skill definition", () => {
  withRoot((root) => {
    const skillFile = path.join(root, "skills", "release-hygiene", "SKILL.md");
    fs.mkdirSync(path.dirname(skillFile), { recursive: true });
    const oldDefinition = "---\nname: release-hygiene\n---\nOld steps.\n";
    fs.writeFileSync(skillFile, oldDefinition);
    const candidate = proposal({
      category: "Skill",
      type: "Update",
      name: "Release Hygiene",
      proposedDefinition: "---\nname: release-hygiene\ndescription: Better steps.\n---\nNew steps.\n",
    });

    const install = installEvolutionDefinition(candidate, [root], "user");

    assert.equal(install.filePath, skillFile);
    assert.equal(install.operation, "updated");
    assert.equal(install.previousDefinition, oldDefinition);
    assert.equal(fs.readFileSync(skillFile, "utf8"), candidate.proposedDefinition);
    assert.doesNotMatch(fs.readFileSync(skillFile, "utf8"), /modelPolicyDomain/);
  });
});

test("development samples install definitions while publication proposals remain review-only", () => {
  withRoot((root) => {
    const sample = proposal({ developmentSample: true });
    const install = installEvolutionDefinition(sample, [root], "workspace");
    assert.match(
      fs.readFileSync(install.filePath, "utf8"),
      /^modelPolicyDomain: Code$/m,
    );
    assert.throws(
      () => installEvolutionDefinition(
        proposal({ type: "Publication" }),
        [root],
        "workspace",
      ),
      /Publication proposals are review-only/,
    );
    assert.equal(fs.existsSync(install.filePath), true);
  });

  test("Agent approval requires and persists its canonical proposal domain for New and Update", () => {
    withRoot((root) => {
      assert.throws(
        () => installEvolutionDefinition(
          proposal({ domain: undefined }),
          [root],
          "workspace",
        ),
        /no canonical task domain/,
      );

      const candidate = proposal({
        type: "Update",
        domain: "Security",
        proposedDefinition: [
          "---",
          "name: Dependency Reviewer",
          "modelPolicyDomain: Code",
          "description: Review dependencies securely.",
          "---",
          "Review dependency security.",
          "",
        ].join("\n"),
      });
      const existing = [
        "---",
        "name: Dependency Reviewer",
        "description: Old review.",
        "---",
        "Old instructions.",
        "",
      ].join("\n");
      const installedPath = path.join(
        root,
        ".github",
        "agents",
        "DependencyReviewer.agent.md",
      );
      fs.mkdirSync(path.dirname(installedPath), { recursive: true });
      fs.writeFileSync(installedPath, existing);

      const install = installEvolutionDefinition(candidate, [root], "workspace");

      assert.equal(install.operation, "updated");
      assert.equal(install.previousDefinition, existing);
      assert.equal(
        fs.readFileSync(installedPath, "utf8").match(/^modelPolicyDomain:.*$/gm)?.length,
        1,
      );
      assert.match(fs.readFileSync(installedPath, "utf8"), /^modelPolicyDomain: Security$/m);
    });
  });
});
