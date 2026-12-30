import * as fs from "node:fs";
import * as path from "node:path";
import type { DashboardProposal } from "./agent-skills-proposals";
import { resolveModelPolicyDomain } from "./agent-manager";

export type EvolutionInstallationScope = "workspace" | "user";

export interface EvolutionDefinitionInstall {
  readonly filePath: string;
  readonly category: "Agent" | "Skill";
  readonly operation: "created" | "updated";
  readonly previousDefinition: string | null;
}

function definitionName(definition: string): string | null {
  const frontmatter = definition.match(/^---\r?\n([\s\S]*?)\r?\n---(?:\r?\n|$)/);
  if (!frontmatter?.[1]) return null;
  const match = frontmatter[1].match(/^(?:name|id):\s*["']?([^"'#\r\n]+?)["']?\s*$/mi);
  return match?.[1]?.trim() || null;
}

function safeWords(value: string): string[] {
  return value.normalize("NFKD")
    .replace(/[\u0300-\u036f]/g, "")
    .replace(/[^A-Za-z0-9]+/g, " ")
    .trim()
    .split(/\s+/)
    .filter(Boolean);
}

function agentFileId(value: string): string {
  const words = safeWords(value);
  const id = words.map((word) =>
    /^[A-Z0-9]+$/.test(word)
      ? word
      : `${word.charAt(0).toUpperCase()}${word.slice(1)}`,
  ).join("");
  if (!id || id === "." || id === "..") {
    throw new Error("The proposal does not contain a valid agent name for a definition file.");
  }
  return id;
}

function skillDirectoryId(value: string): string {
  const id = safeWords(value).join("-").toLowerCase();
  if (!id || id === "." || id === "..") {
    throw new Error("The proposal does not contain a valid skill name for a definition directory.");
  }
  return id;
}

function readDefinition(filePath: string): string | null {
  try {
    return fs.readFileSync(filePath, "utf8");
  } catch (error) {
    const code = isNodeError(error) ? error.code : null;
    if (code === "ENOENT" || code === "ENOTDIR") return null;
    throw error;
  }
}

function isNodeError(value: unknown): value is NodeJS.ErrnoException {
  return value instanceof Error && typeof (value as NodeJS.ErrnoException).code === "string";
}

function customizationRoot(root: string, scope: EvolutionInstallationScope): string {
  return scope === "workspace" ? path.join(root, ".github") : root;
}

function listAgentDefinitions(root: string, scope: EvolutionInstallationScope): string[] {
  const directory = path.join(customizationRoot(root, scope), "agents");
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (isNodeError(error) && ["ENOENT", "ENOTDIR"].includes(error.code ?? "")) return [];
    throw error;
  }
  return entries
    .filter((entry) =>
      (entry.isFile() || entry.isSymbolicLink())
      && /\.(?:agent\.)?md$/i.test(entry.name))
    .map((entry) => path.join(directory, entry.name));
}

function listSkillDefinitions(root: string, scope: EvolutionInstallationScope): string[] {
  const directory = path.join(customizationRoot(root, scope), "skills");
  let entries: fs.Dirent[];
  try {
    entries = fs.readdirSync(directory, { withFileTypes: true });
  } catch (error) {
    if (isNodeError(error) && ["ENOENT", "ENOTDIR"].includes(error.code ?? "")) return [];
    throw error;
  }
  return entries
    .filter((entry) => entry.isDirectory() && !entry.isSymbolicLink())
    .map((entry) => path.join(directory, entry.name, "SKILL.md"))
    .filter((filePath) => fs.existsSync(filePath));
}

function normalizedIdentity(value: string): string {
  return safeWords(value).join(" ").toLowerCase();
}

function matchingDefinition(
  proposal: DashboardProposal,
  roots: readonly string[],
  scope: EvolutionInstallationScope,
  proposedName: string,
): string | null {
  const candidates = roots.flatMap((root) =>
    proposal.category === "Agent"
      ? listAgentDefinitions(root, scope)
      : listSkillDefinitions(root, scope));
  const identities = new Set([
    normalizedIdentity(proposal.name),
    normalizedIdentity(proposedName),
  ]);
  const matches = candidates.filter((filePath) => {
    const source = readDefinition(filePath);
    if (source === null) return false;
    const parsedName = definitionName(source);
    if (parsedName && identities.has(normalizedIdentity(parsedName))) return true;
    return proposal.category === "Agent"
      ? identities.has(normalizedIdentity(
        path.basename(filePath).replace(/\.(?:agent\.)?md$/i, ""),
      ))
      : identities.has(normalizedIdentity(path.basename(path.dirname(filePath))));
  });
  if (matches.length > 1) {
    throw new Error(
      `Multiple workspace ${proposal.category.toLowerCase()} definitions match "${proposal.name}". ` +
      "Resolve the duplicate definitions before approving this update.",
    );
  }
  return matches[0] ?? null;
}

function assertRegularDestination(filePath: string): void {
  try {
    const stat = fs.lstatSync(filePath);
    if (stat.isSymbolicLink() || !stat.isFile()) {
      throw new Error(`The destination is not a regular definition file: ${filePath}`);
    }
  } catch (error) {
    if (isNodeError(error) && error.code === "ENOENT") return;
    throw error;
  }
}

function atomicWrite(filePath: string, definition: string): void {
  fs.mkdirSync(path.dirname(filePath), { recursive: true });
  assertRegularDestination(filePath);
  const temporaryPath = path.join(
    path.dirname(filePath),
    `.${path.basename(filePath)}.${process.pid}.${Date.now()}.new`,
  );
  try {
    fs.writeFileSync(temporaryPath, definition, { encoding: "utf8", flag: "wx" });
    fs.renameSync(temporaryPath, filePath);
  } catch (error) {
    try {
      fs.unlinkSync(temporaryPath);
    } catch {
      // The temporary file may not have been created.
    }
    throw error;
  }
}

function definitionWithAgentDomain(definition: string, domain: string): string {
  const frontmatter = definition.match(
    /^(---\r?\n)([\s\S]*?)(\r?\n---(?:\r?\n|$))/,
  );
  if (!frontmatter) {
    throw new Error(
      "The agent proposal definition must contain YAML frontmatter before its task domain can be persisted.",
    );
  }
  const opening = frontmatter[1];
  const frontmatterBody = frontmatter[2];
  if (opening === undefined || frontmatterBody === undefined) {
    throw new Error("The agent proposal definition frontmatter could not be parsed.");
  }
  const newline = opening.includes("\r\n") ? "\r\n" : "\n";
  const lines = frontmatterBody.split(/\r?\n/);
  const domainLine = `modelPolicyDomain: ${domain}`;
  const domainIndexes = lines.flatMap((line, index) =>
    /^modelPolicyDomain:\s*.*$/i.test(line) ? [index] : []);
  const body = domainIndexes.length > 0
    ? lines.flatMap((line, index) =>
      index === domainIndexes[0]
        ? [domainLine]
        : domainIndexes.includes(index)
          ? []
          : [line]).join(newline)
    : [...lines, domainLine].join(newline);
  return `${frontmatter[1]}${body}${frontmatter[3]}${definition.slice(frontmatter[0].length)}`;
}

export function installEvolutionDefinition(
  proposal: DashboardProposal,
  roots: readonly string[],
  scope: EvolutionInstallationScope = "workspace",
): EvolutionDefinitionInstall {
  if (proposal.type === "Publication"
    || (proposal.type !== "New" && proposal.type !== "Update")) {
    throw new Error("Publication proposals are review-only and cannot install a definition.");
  }
  if (roots.length === 0) {
    throw new Error(
      scope === "workspace"
        ? "Open a workspace folder before approving an agent or skill proposal."
        : "The user customization location is unavailable.",
    );
  }
  const proposedDefinition = proposal.proposedDefinition;
  if (typeof proposedDefinition !== "string" || !proposedDefinition.trim()) {
    throw new Error(
      `Approve failed: this ${proposal.category.toLowerCase()} proposal has no proposed definition to install.`,
    );
  }
  const domain = proposal.category === "Agent"
    ? resolveModelPolicyDomain(proposal.domain)
    : null;
  if (proposal.category === "Agent" && !domain) {
    throw new Error(
      `Approve failed: the agent proposal "${proposal.name}" has no canonical task domain.`,
    );
  }
  const definition = domain
    ? definitionWithAgentDomain(proposedDefinition, domain)
    : proposedDefinition;
  const proposedName = definitionName(definition) ?? proposal.name;
  const match = matchingDefinition(proposal, roots, scope, proposedName);
  let filePath = match;
  if (!filePath) {
    const root = roots[0];
    if (!root) throw new Error("The selected customization location is unavailable.");
    const targetRoot = customizationRoot(root, scope);
    filePath = proposal.category === "Agent"
      ? path.join(targetRoot, "agents", `${agentFileId(proposedName)}.agent.md`)
      : path.join(targetRoot, "skills", skillDirectoryId(proposedName), "SKILL.md");
  }
  assertRegularDestination(filePath);
  const previousDefinition = readDefinition(filePath);
  if (proposal.type === "New" && previousDefinition !== null) {
    throw new Error(
      `A ${proposal.category.toLowerCase()} definition already exists at ${filePath}. ` +
      "No definition was changed.",
    );
  }
  if (proposal.type === "Update"
    && previousDefinition !== null
    && typeof proposal.currentDefinition === "string"
    && proposal.currentDefinition
    && proposal.currentDefinition !== previousDefinition) {
    throw new Error(
      `The existing ${proposal.category.toLowerCase()} definition at ${filePath} changed ` +
      "after this proposal was created. Refresh the proposal before approving it.",
    );
  }
  atomicWrite(filePath, definition);
  return {
    filePath,
    category: proposal.category,
    operation: previousDefinition === null ? "created" : "updated",
    previousDefinition,
  };
}

export function rollbackEvolutionDefinition(
  install: EvolutionDefinitionInstall,
): void {
  if (install.previousDefinition === null) {
    fs.unlinkSync(install.filePath);
    return;
  }
  atomicWrite(install.filePath, install.previousDefinition);
}

export function evolutionDefinitionRelativePath(
  install: EvolutionDefinitionInstall,
  roots: readonly string[],
): string {
  for (const root of roots) {
    const relative = path.relative(root, install.filePath);
    if (relative && !relative.startsWith(`..${path.sep}`) && relative !== ".."
      && !path.isAbsolute(relative)) {
      return relative.split(path.sep).join("/");
    }
  }
  return install.filePath;
}
