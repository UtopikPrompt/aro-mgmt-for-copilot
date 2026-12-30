import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  cleanupSessionWorktree,
  createSessionWorktree,
  listRegisteredSessions,
} = require("../dist/host/worktree-session.cjs");

function readArgument(name) {
  const index = process.argv.indexOf(name);
  return index >= 0 ? process.argv[index + 1] : undefined;
}

const action = process.argv[2];
const repoRoot = readArgument("--repo") ?? process.cwd();
const sessionId = readArgument("--session");

try {
  if (action === "create") {
    console.log(JSON.stringify(createSessionWorktree({
      repoRoot,
      sessionId,
      branch: readArgument("--branch"),
      base: readArgument("--base") ?? "HEAD",
      worktreePath: readArgument("--path"),
    }), null, 2));
  } else if (action === "cleanup") {
    console.log(JSON.stringify(cleanupSessionWorktree({
      repoRoot,
      sessionId,
      deleteMergedBranch: process.argv.includes("--delete-merged-branch"),
    }), null, 2));
  } else if (action === "list") {
    console.log(JSON.stringify(listRegisteredSessions(repoRoot), null, 2));
  } else {
    console.error("Usage: worktree-session.mjs <create|cleanup|list> --repo <path> [options]");
    process.exitCode = 2;
  }
} catch (error) {
  console.error(error instanceof Error ? error.message : String(error));
  process.exitCode = 1;
}
