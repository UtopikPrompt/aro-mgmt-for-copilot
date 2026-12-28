import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { fileURLToPath } from "node:url";
import {
  discoverActiveServerCommit,
  extractServerCommits,
  packageCommandArgs,
  remoteCliCandidates,
  resolveActiveCli,
} from "../scripts/dev-host/install.mjs";

const commitA = "5333c1dd678257d8b3d71cbd683e0923ad2d3d0d";
const commitB = "04c0d99f4fb0d8afe6ce4f0c58e31e183ac3e4b1";
const staleCommit = "07f806c1d4b8c8a5e1d2f3b4c5d6e7f8091a2b3c";
const repositoryRoot = new URL("../", import.meta.url);

test("discovers live active commit and ignores stale code supervisor ancestry", () => {
  const ancestry = [
    `/home/user/.vscode-server/cli/servers/Stable-${commitA}/server/node`,
    `/home/user/.vscode-server/code-${staleCommit}/bin/remote-cli/code --compatibility`,
  ];
  assert.equal(discoverActiveServerCommit({
    env: {},
    ancestryArgs: ancestry,
    homedir: "/home/user",
    accessSync: (candidate) => {
      if (candidate !== `/home/user/.vscode-server/cli/servers/Stable-${commitA}/server/bin/remote-cli/code`) {
        throw new Error("ENOENT");
      }
    },
  }), commitA);
});

test("rejects ambiguous active VS Code Server commits", () => {
  const text = [
    `/home/user/.vscode-server/cli/servers/Stable-${commitA}/server/node`,
    `/home/user/.vscode-server/cli/servers/Stable-${commitB}/server/node`,
  ].join("\n");
  assert.throws(
    () => discoverActiveServerCommit({
      env: {},
      psOutput: text,
      homedir: "/home/user",
      accessSync: (candidate) => {
        const isCommitA = candidate === `/home/user/.vscode-server/cli/servers/Stable-${commitA}/server/bin/remote-cli/code`;
        const isCommitB = candidate === `/home/user/.vscode-server/cli/servers/Stable-${commitB}/server/bin/remote-cli/code`;
        if (!isCommitA && !isCommitB) {
          throw new Error("ENOENT");
        }
      },
    }),
    /Ambiguous active VS Code Server commit/,
  );
});

test("extracts stable and private VS Code Server commits", () => {
  const commits = extractServerCommits(
    `/tmp/.vscode-server/cli/servers/Private-${commitB}/server/node `
      + `/tmp/.vscode-server/bin/${commitA}/node`,
  );
  assert.deepEqual([...commits].sort(), [commitA, commitB].sort());
});

test("rejects an unavailable active remote CLI", () => {
  assert.throws(
    () => resolveActiveCli(commitA, {
      homedir: "/not-present",
      ancestryArgs: [],
      accessSync: () => {
        throw new Error("ENOENT");
      },
    }),
    /Unable to find an executable remote-cli\/code/,
  );
});

test("rejects ambiguous remote CLI executables", () => {
  assert.throws(
    () => resolveActiveCli(commitA, {
      homedir: "/virtual",
      ancestryArgs: [],
      accessSync: () => {},
    }),
    /Ambiguous active remote-cli\/code executable/,
  );
});

test("accepts one available private remote CLI executable", () => {
  const available = remoteCliCandidates(commitA, "/virtual").at(-1);
  const cli = resolveActiveCli(commitA, {
    homedir: "/virtual",
    ancestryArgs: [],
    accessSync: (candidate) => {
      if (candidate !== available) throw new Error("ENOENT");
    },
  });
  assert.equal(cli, available);
});

test("package scripts, tasks, and launch wiring preserve existing configuration", () => {
  const manifest = JSON.parse(
    readFileSync(fileURLToPath(new URL("package.json", repositoryRoot)), "utf8"),
  );
  assert.equal(manifest.scripts["dev:package"], "node scripts/dev-host/install.mjs --package-only");
  assert.equal(manifest.scripts["dev:install"], "node scripts/dev-host/install.mjs");
  assert.equal(manifest.scripts["dev:prepare:live"], "node scripts/dev-host/prepare.mjs --live-regression");
  assert.equal(manifest.scripts.package, "vsce package --skip-license");
  assert.deepEqual(
    packageCommandArgs("/virtual/extension.vsix"),
    ["run", "package", "--", "--out", "/virtual/extension.vsix"],
  );

  const tasks = JSON.parse(
    readFileSync(fileURLToPath(new URL(".vscode/tasks.json", repositoryRoot)), "utf8"),
  );
  assert.equal(tasks.tasks.some(({ label }) => label === "Aro Management: Test"), true);
  assert.ok(tasks.tasks.some(({ label, command }) =>
    label === "Aro Management: Package" && command === "npm run dev:package"));
  assert.ok(tasks.tasks.some(({ label, command }) =>
    label === "Aro Management: Install" && command === "npm run dev:install"));
  assert.ok(tasks.tasks.some(({ label, command }) =>
    label === "Aro Management: Prepare Live Regression Host" && command === "npm run dev:prepare:live"));
  const launch = JSON.parse(
    readFileSync(fileURLToPath(new URL(".vscode/launch.json", repositoryRoot)), "utf8"),
  );
  assert.equal(launch.configurations.length, 4);
  const install = launch.configurations.find(
    ({ name }) => name === "Install Aro Management Extension",
  );
  assert.equal(install?.type, "node");
  assert.equal(install?.request, "launch");
  assert.equal(install?.program, "${workspaceFolder}/scripts/dev-host/install.mjs");
  assert.equal(install?.cwd, "${workspaceFolder}");
  assert.deepEqual(
    launch.configurations
      .filter(({ type }) => type === "extensionHost")
      .map(({ name }) => name),
    [
      "Debug Aro Management Extension",
      "Debug Aro Management Extension (trace warnings)",
      "Debug Aro Management Extension (live regression)",
    ],
  );
  const liveLaunch = launch.configurations.find(
    ({ name }) => name === "Debug Aro Management Extension (live regression)",
  );
  assert.equal(liveLaunch?.preLaunchTask, "Aro Management: Prepare Live Regression Host");
  assert.ok(
    launch.configurations
      .filter(({ type }) => type === "extensionHost")
      .every(({ type }) => type === "extensionHost"),
  );
  for (const configuration of launch.configurations.filter(({ type }) => type === "extensionHost")) {
    assert.equal(configuration.args.filter((argument) => argument === "${workspaceFolder}").length, 1);
    assert.equal(configuration.args.at(-1), "${workspaceFolder}");
    assert.equal(
      configuration.args.some((argument) => argument.startsWith("--folder-uri")),
      false,
    );
    assert.equal(JSON.stringify(configuration).includes("dev-workspace"), false);
  }
  assert.equal(launch.configurations.some(({ command }) =>
    command === "npm run dev:install"), false);
});
