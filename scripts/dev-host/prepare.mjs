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

function clone(value) {
  return structuredClone(value);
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

export async function prepareOverlay() {
  const production = JSON.parse(
    await fs.readFile(path.join(repositoryRoot, "package.json"), "utf8"),
  );
  const fragment = JSON.parse(await fs.readFile(fragmentPath, "utf8"));
  const merged = mergeManifests(production, fragment);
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
  await fs.rm(staged, { recursive: true, force: true });
  try {
    await fs.mkdir(staged);
    await fs.writeFile(
      path.join(staged, "package.json"),
      `${JSON.stringify(merged, null, 2)}\n`,
    );
    for (const directory of ["src", "agents", "resources", "docs"]) {
      await fs.symlink(
        path.join(repositoryRoot, directory),
        path.join(staged, directory),
        process.platform === "win32" ? "junction" : "dir",
      );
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

if (process.argv[1] && path.resolve(process.argv[1]) === scriptPath) {
  const target = process.argv.includes("--clean")
    ? await cleanOverlay()
    : await prepareOverlay();
  console.log(`${process.argv.includes("--clean") ? "Removed" : "Prepared"} dev overlay: ${target}`);
}
