import assert from "node:assert/strict";
import childProcess from "node:child_process";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  cleanupSessionWorktree,
  createSessionWorktree,
  listRegisteredSessions,
  normalizeSessionId,
} = require("../dist/host/worktree-session.cjs");

function git(repoRoot, ...args) {
  return childProcess.execFileSync("git", ["-C", repoRoot, ...args], {
    encoding: "utf8",
  }).trim();
}

function createRepository() {
  const root = fs.mkdtempSync(path.join(os.tmpdir(), "aro-worktree-test-"));
  git(root, "init", "-q");
  git(root, "config", "user.email", "aro-test@example.invalid");
  git(root, "config", "user.name", "Aro Test");
  fs.writeFileSync(path.join(root, "README.md"), "initial\n", "utf8");
  git(root, "add", "README.md");
  git(root, "commit", "-qm", "initial");
  return root;
}

test("normalizes session identifiers", () => {
  assert.equal(normalizeSessionId("session-123"), "session-123");
  assert.throws(() => normalizeSessionId("../escape"), /sessionId/);
});

test("creates and cleans a registered worktree", () => {
  const repo = createRepository();
  const worktree = path.join(path.dirname(repo), `${path.basename(repo)}-session-a`);
  try {
    const record = createSessionWorktree({
      repoRoot: repo,
      sessionId: "session-a",
      branch: "aro/session/session-a",
      worktreePath: worktree,
      base: "HEAD",
    });
    assert.equal(record.sessionId, "session-a");
    assert.equal(listRegisteredSessions(repo).length, 1);
    assert.equal(git(worktree, "branch", "--show-current"), "aro/session/session-a");

    const result = cleanupSessionWorktree({
      repoRoot: repo,
      sessionId: "session-a",
    });
    assert.equal(result.cleaned, true);
    assert.equal(result.deletedBranch, false);
    assert.equal(listRegisteredSessions(repo).length, 0);
  } finally {
    if (fs.existsSync(worktree)) {
      git(repo, "worktree", "remove", "--force", worktree);
    }
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("dirty worktree cleanup is blocked and preserves work", () => {
  const repo = createRepository();
  const worktree = path.join(path.dirname(repo), `${path.basename(repo)}-session-b`);
  try {
    createSessionWorktree({
      repoRoot: repo,
      sessionId: "session-b",
      branch: "aro/session/session-b",
      worktreePath: worktree,
      base: "HEAD",
    });
    fs.writeFileSync(path.join(worktree, "README.md"), "dirty\n", "utf8");

    const result = cleanupSessionWorktree({
      repoRoot: repo,
      sessionId: "session-b",
    });
    assert.equal(result.cleaned, false);
    assert.equal(result.reason, "dirty-worktree");
    assert.equal(fs.readFileSync(path.join(worktree, "README.md"), "utf8"), "dirty\n");
    assert.equal(listRegisteredSessions(repo).length, 1);
  } finally {
    if (fs.existsSync(worktree)) {
      git(repo, "worktree", "remove", "--force", worktree);
    }
    fs.rmSync(repo, { recursive: true, force: true });
  }
});

test("worktree cleanup preserves the session branch by default", () => {
  const repo = createRepository();
  const worktree = path.join(path.dirname(repo), `${path.basename(repo)}-session-c`);
  try {
    createSessionWorktree({
      repoRoot: repo,
      sessionId: "session-c",
      branch: "aro/session/session-c",
      worktreePath: worktree,
      base: "HEAD",
    });

    const result = cleanupSessionWorktree({
      repoRoot: repo,
      sessionId: "session-c",
    });
    assert.equal(result.cleaned, true);
    assert.equal(result.deletedBranch, false);
    assert.match(git(repo, "branch", "--list", "aro/session/session-c"), /aro\/session\/session-c/);
  } finally {
    if (fs.existsSync(worktree)) {
      git(repo, "worktree", "remove", "--force", worktree);
    }
    git(repo, "branch", "-D", "aro/session/session-c");
    fs.rmSync(repo, { recursive: true, force: true });
  }
});
