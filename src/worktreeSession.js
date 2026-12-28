const childProcess = require("node:child_process");
const fs = require("node:fs");
const path = require("node:path");

function runGit(repoRoot, args) {
  return childProcess.execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function normalizeSessionId(sessionId) {
  const normalized = String(sessionId ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(normalized)) {
    throw new Error("sessionId must be 1-80 characters using letters, numbers, dots, underscores, or hyphens.");
  }
  return normalized;
}

function getCommonGitDir(repoRoot) {
  const gitDir = runGit(repoRoot, ["rev-parse", "--git-common-dir"]);
  return path.resolve(repoRoot, gitDir);
}

function getRegistryDirectory(repoRoot) {
  return path.join(getCommonGitDir(repoRoot), "aro-worktree-sessions");
}

function getRegistryPath(repoRoot, sessionId) {
  return path.join(getRegistryDirectory(repoRoot), `${normalizeSessionId(sessionId)}.json`);
}

function readRegistry(repoRoot, sessionId) {
  const registryPath = getRegistryPath(repoRoot, sessionId);
  try {
    return JSON.parse(fs.readFileSync(registryPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return null;
    throw error;
  }
}

function writeRegistry(repoRoot, record) {
  const registryDirectory = getRegistryDirectory(repoRoot);
  fs.mkdirSync(registryDirectory, { recursive: true });
  fs.writeFileSync(
    getRegistryPath(repoRoot, record.sessionId),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
}

function listRegisteredSessions(repoRoot) {
  const registryDirectory = getRegistryDirectory(repoRoot);
  if (!fs.existsSync(registryDirectory)) return [];
  return fs.readdirSync(registryDirectory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      try {
        return JSON.parse(fs.readFileSync(path.join(registryDirectory, name), "utf8"));
      } catch {
        return null;
      }
    })
    .filter(Boolean)
    .sort((left, right) => left.sessionId.localeCompare(right.sessionId));
}

function isRegisteredWorktree(repoRoot, worktreePath) {
  const resolved = path.resolve(worktreePath);
  try {
    const output = runGit(repoRoot, ["worktree", "list", "--porcelain"]);
    return output.split("\n\n").some((entry) => {
      const match = /^worktree (.+)$/m.exec(entry);
      return match && path.resolve(match[1]) === resolved;
    });
  } catch {
    return false;
  }
}

function getWorktreeStatus(worktreePath) {
  return runGit(worktreePath, ["status", "--porcelain", "--untracked-files=all"]);
}

function createSessionWorktree({
  repoRoot,
  sessionId,
  branch,
  base = "HEAD",
  worktreePath,
} = {}) {
  const normalizedSessionId = normalizeSessionId(sessionId);
  const resolvedRepo = path.resolve(repoRoot);
  const resolvedPath = path.resolve(worktreePath);
  runGit(resolvedRepo, ["rev-parse", "--is-inside-work-tree"]);

  if (!branch || typeof branch !== "string") {
    throw new Error("branch is required.");
  }
  if (branch !== `aro/session/${normalizedSessionId}`) {
    throw new Error(`branch must be aro/session/${normalizedSessionId}.`);
  }
  if (resolvedPath === resolvedRepo || resolvedPath.startsWith(`${resolvedRepo}${path.sep}`)) {
    throw new Error("worktreePath must be outside the repository worktree.");
  }
  if (readRegistry(resolvedRepo, normalizedSessionId)) {
    throw new Error(`session ${normalizedSessionId} is already registered.`);
  }
  if (isRegisteredWorktree(resolvedRepo, resolvedPath)) {
    throw new Error(`worktree path is already registered: ${resolvedPath}`);
  }

  fs.mkdirSync(path.dirname(resolvedPath), { recursive: true });
  runGit(resolvedRepo, ["worktree", "add", "-b", branch, resolvedPath, base]);

  const record = {
    sessionId: normalizedSessionId,
    repoRoot: resolvedRepo,
    worktreePath: resolvedPath,
    branch,
    base,
    createdAt: new Date().toISOString(),
  };
  writeRegistry(resolvedRepo, record);
  return record;
}

function cleanupSessionWorktree({
  repoRoot,
  sessionId,
  deleteMergedBranch = false,
} = {}) {
  const normalizedSessionId = normalizeSessionId(sessionId);
  const resolvedRepo = path.resolve(repoRoot);
  const record = readRegistry(resolvedRepo, normalizedSessionId);
  if (!record) {
    return { cleaned: false, reason: "not-registered", sessionId: normalizedSessionId };
  }

  if (!isRegisteredWorktree(resolvedRepo, record.worktreePath)) {
    fs.unlinkSync(getRegistryPath(resolvedRepo, normalizedSessionId));
    return { cleaned: false, reason: "worktree-already-absent", sessionId: normalizedSessionId };
  }

  const status = getWorktreeStatus(record.worktreePath);
  if (status) {
    return {
      cleaned: false,
      reason: "dirty-worktree",
      sessionId: normalizedSessionId,
      worktreePath: record.worktreePath,
      status,
    };
  }

  runGit(resolvedRepo, ["worktree", "remove", record.worktreePath]);

  let deletedBranch = false;
  if (deleteMergedBranch) {
    try {
      const merged = runGit(resolvedRepo, ["branch", "--merged", record.base])
        .split("\n")
        .map((name) => name.replace(/^\*\s*/, "").trim());
      if (merged.includes(record.branch)) {
        runGit(resolvedRepo, ["branch", "-d", record.branch]);
        deletedBranch = true;
      }
    } catch (error) {
      deletedBranch = false;
    }
  }

  fs.unlinkSync(getRegistryPath(resolvedRepo, normalizedSessionId));
  return {
    cleaned: true,
    sessionId: normalizedSessionId,
    worktreePath: record.worktreePath,
    branch: record.branch,
    deletedBranch,
  };
}

module.exports = {
  cleanupSessionWorktree,
  createSessionWorktree,
  getRegistryDirectory,
  listRegisteredSessions,
  normalizeSessionId,
};
