import * as childProcess from "node:child_process";
import * as fs from "node:fs";
import * as path from "node:path";

export interface WorktreeSessionRecord {
  readonly sessionId: string;
  readonly repoRoot: string;
  readonly worktreePath: string;
  readonly branch: string;
  readonly base: string;
  readonly createdAt: string;
}

function runGit(repoRoot: string, args: readonly string[]): string {
  return childProcess.execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
    stdio: ["ignore", "pipe", "pipe"],
  }).trim();
}

function normalizeSessionId(sessionId: unknown): string {
  const normalized = String(sessionId ?? "").trim();
  if (!/^[A-Za-z0-9][A-Za-z0-9._-]{0,79}$/.test(normalized)) {
    throw new Error("sessionId must be 1-80 characters using letters, numbers, dots, underscores, or hyphens.");
  }
  return normalized;
}

function getCommonGitDir(repoRoot: string): string {
  const gitDir = runGit(repoRoot, ["rev-parse", "--git-common-dir"]);
  return path.resolve(repoRoot, gitDir);
}

function getRegistryDirectory(repoRoot: string): string {
  return path.join(getCommonGitDir(repoRoot), "aro-worktree-sessions");
}

function getRegistryPath(repoRoot: string, sessionId: string): string {
  return path.join(getRegistryDirectory(repoRoot), `${normalizeSessionId(sessionId)}.json`);
}

function isWorktreeSessionRecord(value: unknown): value is WorktreeSessionRecord {
  if (!value || typeof value !== "object" || Array.isArray(value)) return false;
  if (!("sessionId" in value) || typeof value.sessionId !== "string") return false;
  if (!("repoRoot" in value) || typeof value.repoRoot !== "string") return false;
  if (!("worktreePath" in value) || typeof value.worktreePath !== "string") return false;
  if (!("branch" in value) || typeof value.branch !== "string") return false;
  if (!("base" in value) || typeof value.base !== "string") return false;
  if (!("createdAt" in value) || typeof value.createdAt !== "string") return false;
  return true;
}

function readRegistry(repoRoot: string, sessionId: string): WorktreeSessionRecord | null {
  const registryPath = getRegistryPath(repoRoot, sessionId);
  try {
    const parsed: unknown = JSON.parse(fs.readFileSync(registryPath, "utf8"));
    return isWorktreeSessionRecord(parsed) ? parsed : null;
  } catch (error: unknown) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return null;
    throw error;
  }
}

function writeRegistry(repoRoot: string, record: WorktreeSessionRecord): void {
  const registryDirectory = getRegistryDirectory(repoRoot);
  fs.mkdirSync(registryDirectory, { recursive: true });
  fs.writeFileSync(
    getRegistryPath(repoRoot, record.sessionId),
    `${JSON.stringify(record, null, 2)}\n`,
    "utf8",
  );
}

function listRegisteredSessions(repoRoot: string): WorktreeSessionRecord[] {
  const registryDirectory = getRegistryDirectory(repoRoot);
  if (!fs.existsSync(registryDirectory)) return [];
  return fs.readdirSync(registryDirectory)
    .filter((name) => name.endsWith(".json"))
    .map((name) => {
      try {
        const parsed: unknown = JSON.parse(fs.readFileSync(path.join(registryDirectory, name), "utf8"));
        return isWorktreeSessionRecord(parsed) ? parsed : null;
      } catch {
        return null;
      }
    })
    .filter((record): record is WorktreeSessionRecord => record !== null)
    .sort((left, right) => left.sessionId.localeCompare(right.sessionId));
}

function isRegisteredWorktree(repoRoot: string, worktreePath: string): boolean {
  const resolved = path.resolve(worktreePath);
  try {
    const output = runGit(repoRoot, ["worktree", "list", "--porcelain"]);
    return output.split("\n\n").some((entry) => {
      const match = /^worktree (.+)$/m.exec(entry);
      return Boolean(match?.[1] && path.resolve(match[1]) === resolved);
    });
  } catch {
    return false;
  }
}

function getWorktreeStatus(worktreePath: string): string {
  return runGit(worktreePath, ["status", "--porcelain", "--untracked-files=all"]);
}

export interface CreateSessionWorktreeOptions {
  readonly repoRoot: string;
  readonly sessionId: string;
  readonly branch: string;
  readonly worktreePath: string;
  readonly base?: string;
}

function createSessionWorktree({
  repoRoot,
  sessionId,
  branch,
  base = "HEAD",
  worktreePath,
}: CreateSessionWorktreeOptions): WorktreeSessionRecord {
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

export interface CleanupSessionWorktreeOptions {
  readonly repoRoot: string;
  readonly sessionId: string;
  readonly deleteMergedBranch?: boolean;
}

export type CleanupSessionWorktreeResult =
  | { readonly cleaned: false; readonly reason: "not-registered" | "worktree-already-absent" | "dirty-worktree"; readonly sessionId: string; readonly worktreePath?: string; readonly status?: string }
  | { readonly cleaned: true; readonly sessionId: string; readonly worktreePath: string; readonly branch: string; readonly deletedBranch: boolean };

function cleanupSessionWorktree({
  repoRoot,
  sessionId,
  deleteMergedBranch = false,
}: CleanupSessionWorktreeOptions): CleanupSessionWorktreeResult {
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

export { cleanupSessionWorktree,
  createSessionWorktree,
  getRegistryDirectory,
  listRegisteredSessions,
  normalizeSessionId, };