const FORMAT = "aro-model-capabilities";
const VERSION = 2;
import { MODEL_POLICY_DOMAINS } from "./agent-manager";

export interface CapabilityProvider {
  readonly id: string;
  readonly name: string;
}

export interface CapabilityModel {
  readonly vendor: string;
  readonly id: string;
  readonly name: string;
}

export interface ModelCapability {
  readonly vendor: string;
  readonly id: string;
  readonly domain: string;
}

export interface CapabilityDocumentModel {
  readonly id: string;
  readonly name: string;
  readonly domains: readonly string[];
}

export interface CapabilityDocument {
  readonly format: typeof FORMAT;
  readonly version: typeof VERSION;
  readonly provider: CapabilityProvider;
  readonly domainTasks: readonly string[];
  readonly models: readonly CapabilityDocumentModel[];
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value: unknown, keys: readonly string[]): value is Record<string, unknown> {
  return isRecord(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.hasOwn(value, key));
}

function canonicalProviderId(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

function capabilityExportFilename(provider: unknown, date = new Date()): string {
  const record = isRecord(provider) ? provider : {};
  const identity = canonicalProviderId(record.id)
    || canonicalProviderId(record.name)
    || "provider";
  const safeIdentity = identity
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g, "_")
    .replace(/\.{2,}/g, "_")
    .replace(/[. ]+$/g, "")
    .slice(0, 100)
    || "provider";
  return `aro-capabilities-${safeIdentity}-${date.toISOString().slice(0, 10)}.json`;
}

function capabilityKey(capability: ModelCapability): string {
  return `${capability.vendor}/${capability.id}|${capability.domain}`;
}

interface CreateCapabilityDocumentOptions {
  readonly provider: unknown;
  readonly models?: readonly CapabilityModel[];
  readonly capabilities?: readonly ModelCapability[];
  readonly domainTasks?: readonly string[];
}

function createCapabilityDocument({
  provider,
  models = [],
  capabilities = [],
  domainTasks = [],
}: CreateCapabilityDocumentOptions): CapabilityDocument {
  if (!isRecord(provider)) {
    throw new Error("Cannot export capabilities without an exact provider identity.");
  }
  const providerId = canonicalProviderId(provider.id);
  if (!providerId
    || typeof provider.name !== "string" || !provider.name) {
    throw new Error("Cannot export capabilities without an exact provider identity.");
  }
  if (!Array.isArray(models) || !Array.isArray(capabilities) || !Array.isArray(domainTasks)) {
    throw new Error("Cannot export capabilities from invalid current model data.");
  }

  const providerModels = models.filter((model) =>
    canonicalProviderId(model?.vendor) === providerId,
  );
  if (providerModels.length === 0) {
    throw new Error("No current models belong to this provider.");
  }
  const modelIds = new Set<string>();
  for (const model of providerModels) {
    if (typeof model.id !== "string" || !model.id
      || typeof model.name !== "string" || !model.name
      || modelIds.has(model.id)) {
      throw new Error("The current provider inventory has missing or duplicate model identities.");
    }
    modelIds.add(model.id);
  }
  const domainSet = new Set(domainTasks);
  if (domainSet.size !== domainTasks.length
    || domainTasks.some((domain) => !MODEL_POLICY_DOMAINS.includes(domain))) {
    throw new Error("The current capability-domain choices are invalid.");
  }

  const seenCapabilities = new Set<string>();
  const exportedModels = providerModels.map((model) => {
    const modelCapabilities = capabilities.filter((capability) =>
      capability?.vendor === model.vendor && capability?.id === model.id,
    );
    const domains: string[] = [];
    for (const capability of modelCapabilities) {
      if (typeof capability.domain !== "string" || !domainSet.has(capability.domain)) {
        throw new Error(
          `Cannot export ${model.name}: a capability uses a domain no longer available.`,
        );
      }
      const key = capabilityKey(capability);
      if (seenCapabilities.has(key)) {
        throw new Error(`Cannot export ${model.name}: duplicate domain capability assignments exist.`);
      }
      seenCapabilities.add(key);
      domains.push(capability.domain);
    }
    return {
      id: model.id,
      name: model.name,
      domains,
    };
  });

  return {
    format: FORMAT,
    version: VERSION,
    provider: { id: providerId, name: provider.name },
    domainTasks: [...domainTasks],
    models: exportedModels,
  };
}

function invalid(reason: string): { readonly valid: false; readonly reason: string } {
  return { valid: false, reason };
}

export interface CapabilityValidationSuccess {
  readonly valid: true;
  readonly document: unknown;
  readonly importedCapabilities: readonly ModelCapability[];
  readonly additions: readonly ModelCapability[];
  readonly alreadyPresent: readonly ModelCapability[];
}

interface ValidateCapabilityDocumentOptions {
  readonly provider?: unknown;
  readonly models?: readonly CapabilityModel[];
  readonly domainTasks?: readonly string[];
  readonly existingCapabilities?: readonly ModelCapability[];
}

function validateCapabilityDocument(document: unknown, {
  provider,
  models = [],
  domainTasks = [],
  existingCapabilities = [],
}: ValidateCapabilityDocumentOptions = {}): { readonly valid: false; readonly reason: string } | CapabilityValidationSuccess {
  const providerId = isRecord(provider) ? canonicalProviderId(provider.id) : "";
  if (!providerId) {
    return invalid("The selected provider has no known provider ID.");
  }
  if (!hasExactKeys(document, ["format", "version", "provider", "domainTasks", "models"])) {
    return invalid("The JSON document does not match the supported capability schema.");
  }
  if (document.format !== FORMAT || document.version !== VERSION) {
    return invalid("Unsupported capability JSON format or version.");
  }
  if (!isRecord(provider)
    || document.provider === null
    || !hasExactKeys(document.provider, ["id", "name"])
    || canonicalProviderId(document.provider.id) !== providerId
    || typeof document.provider.name !== "string"
    || !document.provider.name.trim()) {
    return invalid("The file provider does not match the selected provider ID or has an invalid name.");
  }
  if (!Array.isArray(models) || !Array.isArray(domainTasks)
    || !Array.isArray(existingCapabilities)) {
    return invalid("Current provider models or capability domains are unavailable.");
  }
  if (!Array.isArray(document.domainTasks)) {
    return invalid("domainTasks must be a list.");
  }
  const currentDomains = new Set(domainTasks);
  if ([...currentDomains].some((domain) => !MODEL_POLICY_DOMAINS.includes(domain))) {
    return invalid("Current capability domains must use the canonical model-policy registry.");
  }
  const importedDomains = new Set<string>();
  for (const domain of document.domainTasks) {
    if (!MODEL_POLICY_DOMAINS.includes(domain) || importedDomains.has(domain)) {
      return invalid("domainTasks contains an invalid or duplicate entry.");
    }
    if (!currentDomains.has(domain)) {
      return invalid(`Unknown capability domain task: ${domain}`);
    }
    importedDomains.add(domain);
  }
  if (!Array.isArray(document.models)) {
    return invalid("models must be a list.");
  }

  const providerModels = models.filter((model) =>
    canonicalProviderId(model?.vendor) === providerId,
  );
  const modelsById = new Map<string, CapabilityModel>();
  for (const model of providerModels) {
    if (typeof model?.id !== "string" || typeof model?.name !== "string"
      || modelsById.has(model.id)) {
      return invalid("The current provider inventory has ambiguous model identities.");
    }
    modelsById.set(model.id, model);
  }
  const seenModels = new Set<string>();
  const importedCapabilities: ModelCapability[] = [];
  for (const entry of document.models) {
    if (!hasExactKeys(entry, ["id", "name", "domains"])
      || typeof entry.id !== "string" || !entry.id
      || typeof entry.name !== "string" || !entry.name
      || !Array.isArray(entry.domains)) {
      return invalid("A model entry has an invalid schema.");
    }
    if (seenModels.has(entry.id)) {
      return invalid(`Duplicate model ID in file: ${entry.id}`);
    }
    seenModels.add(entry.id);
    const currentModel = modelsById.get(entry.id);
    if (!currentModel || currentModel.name !== entry.name) {
      return invalid(`Model ID/name does not exactly match the current provider inventory: ${entry.id}`);
    }

    const seenDomains = new Set<string>();
    for (const domain of entry.domains) {
      if (seenDomains.has(domain)) {
        return invalid(`Duplicate domain assignment for model ${entry.id}.`);
      }
      seenDomains.add(domain);
      if (!importedDomains.has(domain) || !currentDomains.has(domain)) {
        return invalid(`Capability domain is missing from domainTasks or is unavailable: ${domain}`);
      }
      importedCapabilities.push({ id: entry.id, vendor: providerId, domain });
    }
  }

  const existing = new Set(existingCapabilities.map((capability) =>
    capabilityKey(capability),
  ));
  const seenImportedCapabilities = new Set<string>();
  const additions: ModelCapability[] = [];
  const alreadyPresent: ModelCapability[] = [];
  for (const capability of importedCapabilities) {
    const key = capabilityKey(capability);
    if (seenImportedCapabilities.has(key)) {
      return invalid(`Duplicate domain capability assignment: ${capability.id} · ${capability.domain}`);
    }
    seenImportedCapabilities.add(key);
    (existing.has(key) ? alreadyPresent : additions).push(capability);
  }

  return {
    valid: true,
    document,
    importedCapabilities,
    additions,
    alreadyPresent,
  };
}

function sameCapabilities(left: readonly ModelCapability[], right: readonly ModelCapability[]): boolean {
  return JSON.stringify(left) === JSON.stringify(right);
}

interface CapabilityTransferHandlersOptions {
  readonly showOpenDialog: (options: import("vscode").OpenDialogOptions) => Thenable<readonly import("vscode").Uri[] | undefined>;
  readonly showSaveDialog: (options: import("vscode").SaveDialogOptions) => Thenable<import("vscode").Uri | undefined>;
  readonly createDefaultUri: (filename: string) => import("vscode").Uri;
  readonly readTextFile: (uri: import("vscode").Uri) => Promise<string>;
  readonly writeTextFile: (uri: import("vscode").Uri, text: string) => Promise<void>;
  readonly showErrorMessage: (message: string) => Thenable<unknown>;
  readonly showPreview: (preview: CapabilityValidationSuccess) => Promise<boolean>;
  readonly getModels: () => readonly CapabilityModel[];
  readonly getDomainTasks: () => readonly string[];
  readonly getCapabilities: () => readonly ModelCapability[];
  readonly updateCapabilities: (capabilities: readonly ModelCapability[]) => Promise<void>;
}

function createCapabilityTransferHandlers({
  showOpenDialog,
  showSaveDialog,
  createDefaultUri,
  readTextFile,
  writeTextFile,
  showErrorMessage,
  showPreview,
  getModels,
  getDomainTasks,
  getCapabilities,
  updateCapabilities,
}: CapabilityTransferHandlersOptions) {
  async function reportError(error: unknown): Promise<void> {
    try {
      await showErrorMessage(error instanceof Error ? error.message : String(error));
    } catch {
      // A notification failure must not change capability state.
    }
  }

  async function exportProvider(provider: unknown) {
    try {
      const document = createCapabilityDocument({
        provider,
        models: getModels(),
        capabilities: getCapabilities(),
        domainTasks: getDomainTasks(),
      });
      const uri = await showSaveDialog({
        defaultUri: createDefaultUri(capabilityExportFilename(provider)),
        filters: { JSON: ["json"] },
        saveLabel: "Export Model Capabilities",
      });
      if (!uri) return { cancelled: true };
      await writeTextFile(uri, `${JSON.stringify(document, null, 2)}\n`);
      return { exported: true };
    } catch (error) {
      await reportError(error);
      return { error };
    }
  }

  async function importProvider(provider: unknown) {
    try {
      const files = await showOpenDialog({
        canSelectMany: false,
        canSelectFiles: true,
        canSelectFolders: false,
        filters: { JSON: ["json"] },
        openLabel: "Preview Model Capabilities",
      });
      if (!Array.isArray(files) || files.length === 0) return { cancelled: true };
      const text = await readTextFile(files[0]);
      let document;
      try {
        document = JSON.parse(text);
      } catch {
        throw new Error("The selected file is not valid JSON.");
      }
      const validationOptions = () => ({
        provider,
        models: getModels(),
        domainTasks: getDomainTasks(),
        existingCapabilities: getCapabilities(),
      });
      const preview = validateCapabilityDocument(document, validationOptions());
      if (!preview.valid) throw new Error(preview.reason);

      const apply = await showPreview(preview);
      if (apply !== true) return { cancelled: true, preview };

      const latest = validateCapabilityDocument(document, validationOptions());
      if (!latest.valid) {
        throw new Error(`Import was not applied: ${latest.reason}`);
      }
      if (!sameCapabilities(preview.additions, latest.additions)) {
        throw new Error(
          "Capabilities changed while the preview was open. Reopen the import to apply the current changes.",
        );
      }
      if (latest.additions.length > 0) {
        const current = getCapabilities();
        await updateCapabilities([...current, ...latest.additions]);
      }
      return { applied: true, added: latest.additions.length, alreadyPresent: latest.alreadyPresent.length };
    } catch (error) {
      await reportError(error);
      return { error };
    }
  }

  return { exportProvider, importProvider };
}

export interface CapabilityTransferMessage {
  readonly type?: "exportCapabilities" | "importCapabilities";
  readonly provider?: unknown;
}

async function handleCapabilityTransferMessage(
  message: unknown,
  providers: readonly CapabilityProvider[],
  handlers: {
    readonly exportProvider: (provider: CapabilityProvider) => Promise<unknown>;
    readonly importProvider: (provider: CapabilityProvider) => Promise<unknown>;
  },
): Promise<boolean> {
  if (!isRecord(message)
    || (message.type !== "exportCapabilities" && message.type !== "importCapabilities")
    || !canonicalProviderId(message.provider)
    || !Array.isArray(providers)) return false;
  const messageProviderId = canonicalProviderId(message.provider);
  const candidate = providers.find((provider) =>
    canonicalProviderId(provider?.id) === messageProviderId,
  );
  if (!candidate) return false;
  const provider = { ...candidate, id: messageProviderId };
  const handler = message.type === "exportCapabilities"
    ? handlers.exportProvider
    : handlers.importProvider;
  if (typeof handler !== "function") return false;
  await handler(provider);
  return true;
}

export { capabilityExportFilename,
  createCapabilityDocument,
  validateCapabilityDocument,
  createCapabilityTransferHandlers,
  handleCapabilityTransferMessage, };