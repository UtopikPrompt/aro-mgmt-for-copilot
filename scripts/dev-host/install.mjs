import fs from "node:fs";
import { spawnSync } from "node:child_process";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const extensionId = "utopikprompt.aro-mgmt-for-copilot";

const commitPattern = /^[0-9a-f]{40}$/i;

export function extractServerCommits(text) {
  const commits = new Set();
  if (!text) return commits;

  const patterns = [
    /[\\/]\.vscode-server(?:-insiders)?[\\/](?:cli[\\/]servers[\\/])?(?:Stable|Private)[-/]([0-9a-f]{40})(?=[\\/\\s]|$)/gi,
    /[\\/]\.vscode-server(?:-insiders)?[\\/]bin[\\/]([0-9a-f]{40})(?=[\\/\\s]|$)/gi,
    /[\\/]\.vscode-server(?:-insiders)?[\\/]cli[\\/]servers[\\/]Private[\\/]([0-9a-f]{40})(?=[\\/\\s]|$)/gi,
  ];

  for (const pattern of patterns) {
    for (const match of text.matchAll(pattern)) commits.add(match[1].toLowerCase());
  }
  return commits;
}

export function discoverActiveServerCommit({
  env = process.env,
  ancestryArgs = [],
  psOutput = "",
  homedir = os.homedir(),
  accessSync = fs.accessSync,
} = {}) {
  for (const name of ["VSCODE_SERVER_COMMIT", "VSCODE_COMMIT", "VSCODE_CLI_COMMIT"]) {
    const commit = env[name]?.trim();
    if (commit) {
      if (!commitPattern.test(commit)) throw new Error(`Invalid ${name}: ${commit}`);
      const normalized = commit.toLowerCase();
      resolveActiveCli(normalized, { homedir, ancestryArgs: [], accessSync });
      return normalized;
    }
  }

  const activePsLines = psOutput
    .split(/\r?\n/)
    .filter((line) => line && !/\bcode-[0-9a-f]+(?:[-/\\]|\b)/i.test(line));
  const processSources = [...ancestryArgs, activePsLines.join("\n")].filter(Boolean);
  for (const text of processSources) {
    if (!text || /\bcode-[0-9a-f]+(?:[-/\\]|\b)/i.test(text)) continue;

    const commits = new Set();
    for (const commit of extractServerCommits(text)) {
      try {
        resolveActiveCli(commit, { homedir, ancestryArgs: [], accessSync });
        commits.add(commit);
      } catch (error) {
        if (/Ambiguous active remote-cli\/code executable/.test(error.message)) {
          throw error;
        }
      }
    }

    if (commits.size === 1) return [...commits][0];
    if (commits.size > 1) {
      throw new Error(
        `Ambiguous active VS Code Server commit: ${[...commits].sort().join(", ")}`,
      );
    }
  }
  throw new Error("Unable to discover the active VS Code Server commit.");
}

function readProcAncestryArgs() {
  if (process.platform !== "linux") return [];
  const args = [];
  let pid = process.pid;
  try {
    for (let depth = 0; depth < 30; depth += 1) {
      const status = fs.readFileSync(`/proc/${pid}/status`, "utf8");
      const parentMatch = status.match(/^PPid:\s*(\d+)/m);
      const command = fs.readFileSync(`/proc/${pid}/cmdline`, "utf8").replaceAll("\0", " ");
      args.push(command);
      if (!parentMatch) break;
      const parent = Number(parentMatch[1]);
      if (parent <= 0 || parent === pid) break;
      pid = parent;
    }
  } catch {
    // /proc ancestry is unavailable outside Linux or in restricted environments.
  }
  return args;
}

export function remoteCliCandidates(commit, homedir = os.homedir()) {
  const serverRoots = [
    path.join(homedir, ".vscode-server"),
    path.join(homedir, ".vscode-server-insiders"),
  ];
  const candidates = [];
  for (const root of serverRoots) {
    candidates.push(
      path.join(root, "cli", "servers", `Stable-${commit}`, "server", "bin", "remote-cli", "code"),
      path.join(root, "cli", "servers", `Private-${commit}`, "server", "bin", "remote-cli", "code"),
    );
  }
  return [...new Set(candidates)];
}

export function resolveActiveCli(commit, {
  homedir = os.homedir(),
  ancestryArgs = readProcAncestryArgs(),
  accessSync = fs.accessSync,
} = {}) {
  const candidates = remoteCliCandidates(commit, homedir);

  const available = [...new Set(candidates)].filter((candidate) => {
    try {
      accessSync(candidate, fs.constants.X_OK);
      return true;
    } catch {
      return false;
    }
  });
  if (available.length === 0) {
    throw new Error(
      `Unable to find an executable remote-cli/code for active VS Code Server commit ${commit}.`,
    );
  }
  if (available.length > 1) {
    throw new Error(
      `Ambiguous active remote-cli/code executable: ${available.join(", ")}`,
    );
  }
  return available[0];
}

export function resolveCliEnvironment() {
  let ipcSocket = null;
  if (process.env.VSCODE_IPC_HOOK_CLI
    && fs.existsSync(process.env.VSCODE_IPC_HOOK_CLI)) {
    ipcSocket = process.env.VSCODE_IPC_HOOK_CLI;
  }
  if (!ipcSocket) {
    try {
      for (const pid of fs.readdirSync("/proc")) {
        if (!/^\d+$/.test(pid)) continue;
        let command;
        try {
          command = fs.readFileSync(`/proc/${pid}/cmdline`).toString("utf8");
        } catch {
          continue;
        }
        if (!command.includes("--type=extensionHost")) continue;
        let environment;
        try {
          environment = fs.readFileSync(`/proc/${pid}/environ`);
        } catch {
          continue;
        }
        const match = environment
          .toString("utf8")
          .split("\0")
          .find((entry) => entry.startsWith("VSCODE_IPC_HOOK_CLI="));
        if (!match) continue;
        const socket = match.slice("VSCODE_IPC_HOOK_CLI=".length);
        if (socket && fs.existsSync(socket)) {
          ipcSocket = socket;
          break;
        }
      }
    } catch {
      ipcSocket = null;
    }
  }
  if (!ipcSocket) {
    try {
      for (const pid of fs.readdirSync("/proc")) {
        if (!/^\d+$/.test(pid)) continue;
        let environment;
        try {
          environment = fs.readFileSync(`/proc/${pid}/environ`);
        } catch {
          continue;
        }
        const match = environment
          .toString("utf8")
          .split("\0")
          .find((entry) => entry.startsWith("VSCODE_IPC_HOOK_CLI="));
        if (!match) continue;
        const socket = match.slice("VSCODE_IPC_HOOK_CLI=".length);
        if (socket && fs.existsSync(socket)) {
          ipcSocket = socket;
          break;
        }
      }
    } catch {
      ipcSocket = null;
    }
  }
  const socketDirectory = `/run/user/${typeof process.getuid === "function"
    ? process.getuid()
    : "1000"}`;
  return ipcSocket
    ? {
      ...process.env,
      TERM_PROGRAM: "vscode",
      VSCODE_IPC_HOOK_CLI: path.isAbsolute(ipcSocket)
        ? ipcSocket
        : path.join(socketDirectory, ipcSocket),
    }
    : process.env;
}

export function runCommand(command, args, options = {}) {
  const result = spawnSync(command, args, {
    cwd: repositoryRoot,
    stdio: "inherit",
    env: resolveCliEnvironment(),
    ...options,
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`${command} exited with status ${result.status ?? "unknown"}`);
  }
  return result;
}

export function readPackageManifest(repository = repositoryRoot) {
  return JSON.parse(fs.readFileSync(path.join(repository, "package.json"), "utf8"));
}

export function packageCommandArgs(vsixPath) {
  return ["run", "package", "--", "--out", vsixPath];
}

export function packageLiveWorktree() {
  const manifest = readPackageManifest();
  const outputDirectory = path.join(repositoryRoot, ".dev-package");
  fs.mkdirSync(outputDirectory, { recursive: true });
  const vsixPath = path.join(
    outputDirectory,
    `${manifest.name}-${manifest.version}.vsix`,
  );
  fs.rmSync(vsixPath, { force: true });
  runCommand("npm", packageCommandArgs(vsixPath));
  if (!fs.existsSync(vsixPath)) {
    throw new Error(`npm package did not create the expected VSIX: ${vsixPath}`);
  }
  return vsixPath;
}

export function installAndVerify(vsixPath) {
  const commit = discoverActiveServerCommit({ ancestryArgs: readProcAncestryArgs() });
  const cli = resolveActiveCli(commit);
  const manifest = readPackageManifest();
  const installedId = `${extensionId}@${manifest.version}`;

  runCommand(cli, ["--install-extension", vsixPath, "--force"]);
  const result = spawnSync(cli, ["--list-extensions", "--show-versions"], {
    cwd: repositoryRoot,
    encoding: "utf8",
    env: resolveCliEnvironment(),
  });
  if (result.error) throw result.error;
  if (result.status !== 0) {
    throw new Error(`Active CLI verification exited with status ${result.status ?? "unknown"}`);
  }
  const lines = (result.stdout ?? "").split(/\r?\n/).map((line) => line.trim());
  if (!lines.includes(installedId)) {
    throw new Error(
      `Installed extension verification failed: expected ${installedId}, got:\n${result.stdout ?? ""}`,
    );
  }
  console.log(`Installed and verified ${installedId}`);
  return { cli, commit, vsixPath, installedId };
}

export async function main() {
  const vsixPath = packageLiveWorktree();
  return installAndVerify(vsixPath);
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  if (process.argv.includes("--package-only")) {
    const vsixPath = packageLiveWorktree();
    console.log(`Packaged live worktree: ${vsixPath}`);
  } else {
    await main();
  }
}
