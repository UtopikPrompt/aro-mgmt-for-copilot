import assert from "node:assert/strict";
import { lstatSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  cleanDevelopmentWorkspaceAgents,
  collectDevelopmentChatAgentContributions,
  mergeManifests,
  prepareDevelopmentWorkspaceAgents,
} from "../scripts/dev-host/prepare.mjs";

const repositoryRoot = new URL("../", import.meta.url);
const productionManifest = JSON.parse(
  readFileSync(fileURLToPath(new URL("package.json", repositoryRoot)), "utf8"),
);
const developmentFragment = JSON.parse(
  readFileSync(
    fileURLToPath(
      new URL("scripts/dev-host/regression-contributions.json", repositoryRoot),
    ),
    "utf8",
  ),
);

test("regression callback is development-only and requires no API proposal", () => {
  assert.equal(Object.hasOwn(productionManifest, "enabledApiProposals"), false);
  assert.equal(Object.hasOwn(developmentFragment, "enabledApiProposals"), false);
  assert.ok(
    !productionManifest.contributes.chatAgents.some(
      ({ path: agentPath }) =>
        /SpecificationAndCodeReviewer\.agent\.md$/i.test(agentPath ?? ""),
    ),
    "production manifest must not retain a deleted specialist contribution",
  );
  const developmentManifest = mergeManifests(productionManifest, developmentFragment);
  assert.equal(Object.hasOwn(developmentManifest, "enabledApiProposals"), false);
  assert.equal(Object.hasOwn(productionManifest, "enabledApiProposals"), false);
  assert.equal(
    productionManifest.contributes.languageModelTools.some(
      ({ name }) => name === "aroCompleteRegressionAttempt",
    ),
    false,
  );
  assert.ok(
    developmentManifest.contributes.languageModelTools.some(
      ({ name }) => name === "aroCompleteRegressionAttempt",
    ),
  );
  const callback = developmentManifest.contributes.languageModelTools.find(
    ({ name }) => name === "aroCompleteRegressionAttempt",
  );
  assert.deepEqual(callback.inputSchema.required, [
    "runId", "correlationId", "requestId", "outcome", "result", "reason",
  ]);
  assert.deepEqual(callback.inputSchema.properties.reason.type, ["string", "null"]);
  assert.equal(callback.inputSchema.properties.reason.maxLength, 500);
});

test("development workspace links sibling specialist agents for live discovery", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-dev-host-"));
  const workspace = join(tempRoot, "workspace");
  const agentsRepository = join(tempRoot, "aro-agents-for-copilot");
  const sourceDirectory = join(
    agentsRepository,
    "com.github.copilot",
    "agents",
  );
  mkdirSync(sourceDirectory, { recursive: true });
  writeFileSync(
    join(sourceDirectory, "SpecificationAndCodeReviewer.agent.md"),
    "---\nname: \"Specification and Code Reviewer\"\n---\n",
  );
  writeFileSync(
    join(sourceDirectory, "GeneralCodingSpecialist.agent.md"),
    "---\nname: \"General Coding Specialist\"\n---\n",
  );
  try {
    const result = await prepareDevelopmentWorkspaceAgents({
      workspacePath: workspace,
      agentsRepositoryPath: agentsRepository,
    });
    assert.equal(result.prepared, true);
    assert.deepEqual(result.linked.sort(), [
      "GeneralCodingSpecialist.agent.md",
      "SpecificationAndCodeReviewer.agent.md",
    ]);
    assert.equal(
      readFileSync(join(workspace, ".github", "agents", "SpecificationAndCodeReviewer.agent.md"), "utf8"),
      "---\nname: \"Specification and Code Reviewer\"\n---\n",
    );
    assert.deepEqual(result.identities.sort((left, right) =>
      left.canonicalId.localeCompare(right.canonicalId)), [
      {
        canonicalId: "GeneralCodingSpecialist",
        canonicalName: "General Coding Specialist",
        filename: "GeneralCodingSpecialist.agent.md",
      },
      {
        canonicalId: "SpecificationAndCodeReviewer",
        canonicalName: "Specification and Code Reviewer",
        filename: "SpecificationAndCodeReviewer.agent.md",
      },
    ]);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("development overlay collects sibling specialist chat-agent contributions", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-overlay-workers-"));
  const agentsRepository = join(tempRoot, "aro-agents-for-copilot");
  const sourceDirectory = join(
    agentsRepository,
    "com.github.copilot",
    "agents",
  );
  mkdirSync(sourceDirectory, { recursive: true });
  writeFileSync(
    join(sourceDirectory, "SpecificationAndCodeReviewer.agent.md"),
    "---\nname: \"Specification and Code Reviewer\"\n---\n",
  );
  writeFileSync(
    join(sourceDirectory, "GeneralCodingSpecialist.agent.md"),
    "---\nname: \"General Coding Specialist\"\n---\n",
  );
  try {
    const contributions = await collectDevelopmentChatAgentContributions(
      agentsRepository,
    );
    assert.deepEqual(
      contributions.map(({ path: agentPath }) => agentPath).sort(),
      [
        "./specialist-agents/GeneralCodingSpecialist.agent.md",
        "./specialist-agents/SpecificationAndCodeReviewer.agent.md",
      ],
    );
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("development overlay ignores dangling specialist catalog entries", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-overlay-dangling-"));
  const agentsRepository = join(tempRoot, "aro-agents-for-copilot");
  const sourceDirectory = join(
    agentsRepository,
    "com.github.copilot",
    "agents",
  );
  mkdirSync(sourceDirectory, { recursive: true });
  writeFileSync(
    join(sourceDirectory, "Live.agent.md"),
    "---\nname: Live\n---\n",
  );
  symlinkSync(
    join(tempRoot, "removed-specialists", "Gone.agent.md"),
    join(sourceDirectory, "Gone.agent.md"),
  );
  try {
    const contributions = await collectDevelopmentChatAgentContributions(
      agentsRepository,
    );
    assert.deepEqual(
      contributions.map(({ path: agentPath }) => agentPath),
      ["./specialist-agents/Live.agent.md"],
    );
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});

test("normal preparation removes stale sibling workspace agent symlinks only", async () => {
  const tempRoot = mkdtempSync(join(tmpdir(), "aro-dev-host-stale-"));
  const workspace = join(tempRoot, "workspace");
  const targetDirectory = join(workspace, ".github", "agents");
  const siblingSource = join(tempRoot, "aro-agents-for-copilot", "com.github.copilot", "agents");
  const unrelated = join(tempRoot, "other");
  mkdirSync(siblingSource, { recursive: true });
  mkdirSync(targetDirectory, { recursive: true });
  mkdirSync(unrelated, { recursive: true });
  writeFileSync(join(siblingSource, "Live.agent.md"), "---\nname: Live\n---\n");
  writeFileSync(join(unrelated, "Own.agent.md"), "---\nname: Own\n---\n");
  writeFileSync(join(targetDirectory, "Regular.agent.md"), "user file\n");
  symlinkSync(join(siblingSource, "Live.agent.md"), join(targetDirectory, "Live.agent.md"));
  symlinkSync(
    join(tempRoot, "removed-sibling", "com.github.copilot", "agents", "Gone.agent.md"),
    join(targetDirectory, "Gone.agent.md"),
  );
  symlinkSync(join(unrelated, "Own.agent.md"), join(targetDirectory, "Own.agent.md"));
  try {
    const result = await cleanDevelopmentWorkspaceAgents({ workspacePath: workspace });
    assert.deepEqual(result.removed.sort(), ["Gone.agent.md", "Live.agent.md"]);
    assert.equal(readFileSync(join(targetDirectory, "Regular.agent.md"), "utf8"), "user file\n");
    assert.equal(lstatSync(join(targetDirectory, "Own.agent.md")).isSymbolicLink(), true);
  } finally {
    rmSync(tempRoot, { recursive: true, force: true });
  }
});
