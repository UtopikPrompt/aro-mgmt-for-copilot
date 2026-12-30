import fs from "node:fs/promises";
import { randomUUID } from "node:crypto";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const scriptPath = fileURLToPath(import.meta.url);
export const repositoryRoot = fileURLToPath(new URL("../../", import.meta.url));
export const overlayPath = path.join(
  os.homedir(),
  ".cache",
  "aro-mgmt-for-copilot",
  "dev-host",
);
export const developmentWorkspacePath = path.join(
  os.homedir(),
  ".cache",
  "aro-mgmt-for-copilot",
  "dev-workspace",
);
export const fragmentPath = path.join(
  repositoryRoot,
  "scripts",
  "dev-host",
  "regression-contributions.json",
);
export const evolutionSamplesPath = path.join(
  repositoryRoot,
  "scripts",
  "dev-host",
  "evolution-samples.json",
);

function clone(value) {
  return structuredClone(value);
}

function readAgentFrontmatterName(source, fallbackName) {
  const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1];
  const nameLine = frontmatter?.match(/^name:\s*(.*?)\s*$/m)?.[1];
  if (typeof nameLine !== "string") return fallbackName;
  const name = nameLine.trim().replace(/^["']|["']$/g, "").trim();
  return name || fallbackName;
}

function mergeUniqueArray(base = [], additions = [], identity, label) {
  const result = clone(base);
  const seen = new Set();
  for (const entry of result) {
    const id = identity(entry);
    if (seen.has(id)) throw new Error(`Duplicate ${label} in production manifest: ${id}`);
    seen.add(id);
  }
  for (const entry of additions) {
    const id = identity(entry);
    if (seen.has(id)) throw new Error(`Duplicate ${label} while merging dev overlay: ${id}`);
    seen.add(id);
    result.push(clone(entry));
  }
  return result;
}

export function mergeManifests(production, fragment) {
  const merged = clone(production);
  if (fragment.enabledApiProposals !== undefined) {
    if (!Array.isArray(fragment.enabledApiProposals)) {
      throw new Error("Development enabledApiProposals must be an array.");
    }
    merged.enabledApiProposals = mergeUniqueArray(
      production.enabledApiProposals ?? [],
      fragment.enabledApiProposals,
      (entry) => entry,
      "enabled API proposal",
    );
  }
  merged.activationEvents = mergeUniqueArray(
    production.activationEvents ?? [],
    fragment.activationEvents ?? [],
    (entry) => entry,
    "activation event",
  );

  merged.contributes = clone(production.contributes ?? {});
  const fragmentContributes = fragment.contributes ?? {};
  for (const [name, value] of Object.entries(fragmentContributes)) {
    if (name === "configuration") {
      const productionConfiguration = merged.contributes.configuration ?? {};
      const productionProperties = productionConfiguration.properties ?? {};
      const fragmentProperties = value.properties ?? {};
      for (const property of Object.keys(fragmentProperties)) {
        if (Object.hasOwn(productionProperties, property)) {
          throw new Error(`Duplicate configuration property while merging dev overlay: ${property}`);
        }
      }
      merged.contributes.configuration = {
        ...clone(productionConfiguration),
        ...clone(value),
        properties: {
          ...clone(productionProperties),
          ...clone(fragmentProperties),
        },
      };
    } else if (Array.isArray(value)) {
      const identity = name === "commands"
        ? (entry) => entry.command
        : name === "languageModelTools"
          ? (entry) => entry.name
          : (entry) => JSON.stringify(entry);
      merged.contributes[name] = mergeUniqueArray(
        merged.contributes[name] ?? [],
        value,
        identity,
        name,
      );
    } else {
      throw new Error(`Unsupported dev contribution shape: ${name}`);
    }
  }
  return merged;
}

async function pathExists(target) {
  try {
    await fs.lstat(target);
    return true;
  } catch (error) {
    if (error.code === "ENOENT") return false;
    throw error;
  }
}

async function atomicReplace(staged, destination) {
  const backup = `${destination}.previous-${process.pid}`;
  let previousMoved = false;
  let installed = false;
  try {
    await fs.rm(backup, { recursive: true, force: true });
    if (await pathExists(destination)) {
      await fs.rename(destination, backup);
      previousMoved = true;
    }
    await fs.rename(staged, destination);
    installed = true;
    if (previousMoved) await fs.rm(backup, { recursive: true, force: true });
  } catch (error) {
    if (installed) await fs.rm(destination, { recursive: true, force: true });
    if (previousMoved) await fs.rename(backup, destination);
    throw error;
  }
}

export async function prepareOverlay({ live = false } = {}) {
  const production = JSON.parse(
    await fs.readFile(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  const fragment = JSON.parse(await fs.readFile(fragmentPath, "utf8"));
  const merged = mergeManifests(production, fragment);
  const agentsRepositoryPath = path.resolve(repositoryRoot, "..", "aro-agents-for-copilot");
  const parent = path.dirname(overlayPath);
  const staged = `${overlayPath}.staged-${process.pid}-${randomUUID()}`;
  await fs.mkdir(parent, { recursive: true });
  if (await pathExists(developmentWorkspacePath)) {
    const workspaceStat = await fs.lstat(developmentWorkspacePath);
    if (!workspaceStat.isDirectory() || workspaceStat.isSymbolicLink()) {
      throw new Error(`Development workspace path is not a directory: ${developmentWorkspacePath}`);
    }
    if (await pathExists(path.join(developmentWorkspacePath, "package.json"))) {
      throw new Error(
        `Development workspace unexpectedly contains package.json: ${developmentWorkspacePath}`,
      );
    }
  } else {
    await fs.mkdir(developmentWorkspacePath);
  }
  await cleanDevelopmentWorkspaceAgents();
  if (live) await prepareDevelopmentWorkspaceAgents({ agentsRepositoryPath });
  const specialistContributions = live
    ? await collectDevelopmentChatAgentContributions(agentsRepositoryPath)
    : [];
  if (specialistContributions.length) {
    merged.contributes.chatAgents = [
      ...(merged.contributes.chatAgents ?? []),
      ...specialistContributions.map(({ path: agentPath }) => ({ path: agentPath })),
    ];
  }
  await fs.rm(staged, { recursive: true, force: true });
  try {
    await fs.mkdir(staged);
    await fs.writeFile(
      path.join(staged, "package.json"),
      `${JSON.stringify(merged, null, 2)}\n`,
    );
    for (const directory of ["src", "resources", "docs"]) {
      await fs.symlink(
        path.join(repositoryRoot, directory),
        path.join(staged, directory),
        process.platform === "win32" ? "junction" : "dir",
      );
    }
    await fs.cp(path.join(repositoryRoot, "dist"), path.join(staged, "dist"), {
      recursive: true,
    });
    await fs.cp(path.join(repositoryRoot, "media"), path.join(staged, "media"), {
      recursive: true,
    });
    await fs.mkdir(path.join(staged, "dev-data"));
    await fs.copyFile(
      evolutionSamplesPath,
      path.join(staged, "dev-data", "evolution-samples.json"),
    );
    await fs.mkdir(path.join(staged, "agents"));
    for (const directory of [path.join(repositoryRoot, "agents")]) {
      let entries;
      try {
        entries = await fs.readdir(directory, { withFileTypes: true });
      } catch {
        entries = [];
      }
      for (const entry of entries) {
        if (!entry.isFile() || !entry.name.endsWith(".agent.md")) continue;
        await fs.symlink(
          path.join(directory, entry.name),
          path.join(staged, "agents", entry.name),
        );
      }
    }
    if (specialistContributions.length) {
      await fs.mkdir(path.join(staged, "specialist-agents"));
      for (const contribution of specialistContributions) {
        await fs.symlink(
          contribution.source,
          path.join(staged, "specialist-agents", path.basename(contribution.path)),
        );
      }
    }
    await atomicReplace(staged, overlayPath);
  } catch (error) {
    await fs.rm(staged, { recursive: true, force: true });
    throw error;
  }
  return overlayPath;
}

export async function cleanOverlay() {
  await fs.rm(overlayPath, { recursive: true, force: true });
  return overlayPath;
}

export async function collectDevelopmentChatAgentContributions(
  agentsRepositoryPath = path.resolve(repositoryRoot, "..", "aro-agents-for-copilot"),
) {
  const sourceDirectory = path.join(agentsRepositoryPath, "com.github.copilot", "agents");
  let entries;
  try {
    entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return [];
    return [];
  }
  const readable = [];
  for (const entry of entries) {
    if (!(entry.isFile() || entry.isSymbolicLink())
      || !entry.name.endsWith(".agent.md")) continue;
    const source = path.join(sourceDirectory, entry.name);
    try {
      await fs.readFile(source, "utf8");
      readable.push({
        path: `./specialist-agents/${entry.name}`,
        source,
      });
    } catch {
      continue;
    }
  }
  return readable;
}

export async function prepareDevelopmentWorkspaceAgents({
  workspacePath = developmentWorkspacePath,
  agentsRepositoryPath = path.resolve(repositoryRoot, "..", "aro-agents-for-copilot"),
} = {}) {
  const sourceDirectory = path.join(agentsRepositoryPath, "com.github.copilot", "agents");
  try {
    await fs.access(sourceDirectory);
  } catch {
    return { prepared: false, linked: [], identities: [] };
  }
  const targetDirectory = path.join(workspacePath, ".github", "agents");
  await fs.mkdir(targetDirectory, { recursive: true });
  let entries;
  try {
    entries = await fs.readdir(sourceDirectory, { withFileTypes: true });
  } catch {
    return { prepared: false, linked: [], identities: [] };
  }
  const linked = [];
  const identities = new Map();
  for (const entry of entries) {
    if (!(entry.isFile() || entry.isSymbolicLink())
      || !entry.name.endsWith(".agent.md")) continue;
    const source = path.join(sourceDirectory, entry.name);
    const target = path.join(targetDirectory, entry.name);
    const canonicalId = entry.name
      .replace(/\.agent\.md$/i, "")
      .replace(/\.md$/i, "");
    let sourceText;
    try {
      sourceText = await fs.readFile(source, "utf8");
    } catch {
      continue;
    }
    const canonicalName = readAgentFrontmatterName(sourceText, canonicalId);
    if (!identities.has(canonicalId)) {
      identities.set(canonicalId, {
        canonicalId,
        canonicalName,
        filename: entry.name,
      });
    }
    let existing;
    try {
      existing = await fs.lstat(target);
    } catch (error) {
      if (error.code !== "ENOENT") continue;
    }
    if (existing && (!existing.isSymbolicLink())) continue;
    if (existing?.isSymbolicLink()) await fs.unlink(target);
    await fs.symlink(source, target);
    linked.push(entry.name);
  }
  return {
    prepared: true,
    linked,
    identities: [...identities.values()],
  };
}

export async function cleanDevelopmentWorkspaceAgents({
  workspacePath = developmentWorkspacePath,
} = {}) {
  const targetDirectory = path.join(workspacePath, ".github", "agents");
  let entries;
  try {
    entries = await fs.readdir(targetDirectory, { withFileTypes: true });
  } catch (error) {
    if (error.code === "ENOENT" || error.code === "ENOTDIR") return { removed: [] };
    return { removed: [] };
  }
  const removed = [];
  for (const entry of entries) {
    if (!entry.isSymbolicLink()) continue;
    const target = path.join(targetDirectory, entry.name);
    let linkTarget;
    try {
      linkTarget = path.resolve(targetDirectory, await fs.readlink(target));
    } catch {
      continue;
    }
    if (!isSiblingAgentSourcePath(path.dirname(linkTarget))) continue;
    await fs.unlink(target);
    removed.push(entry.name);
  }
  return { removed };
}

function isSiblingAgentSourcePath(directory) {
  return directory.endsWith(path.join(path.sep, "com.github.copilot", "agents"));
}

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  if (process.argv.includes("--clean")) {
    await cleanDevelopmentWorkspaceAgents();
    const target = await cleanOverlay();
    console.log(`Removed dev overlay: ${target}`);
  } else {
    const live = process.argv.includes("--live-regression");
    const target = await prepareOverlay({ live });
    console.log(`Prepared ${live ? "live regression " : ""}dev overlay: ${target}`);
  }
}
