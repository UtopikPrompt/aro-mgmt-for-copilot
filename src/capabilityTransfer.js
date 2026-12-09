const FORMAT = "aro-model-capabilities";
const VERSION = 1;
const { MODEL_POLICY_DOMAINS } = require("./agentManager");
const DIFFICULTIES = ["easy", "standard", "complex"];
const DIFFICULTY_LABELS = {
  easy: "Easy",
  standard: "Standard",
  complex: "Complex",
};
const LABEL_DIFFICULTIES = Object.fromEntries(
  Object.entries(DIFFICULTY_LABELS).map(([difficulty, label]) => [label, difficulty]),
);

function isRecord(value) {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function hasExactKeys(value, keys) {
  return isRecord(value)
    && Object.keys(value).length === keys.length
    && keys.every((key) => Object.hasOwn(value, key));
}

function canonicalProviderId(value) {
  return typeof value === "string" ? value.trim() : "";
}

function capabilityExportFilename(provider, date = new Date()) {
  const identity = canonicalProviderId(provider?.id)
    || canonicalProviderId(provider?.name)
    || "provider";
  const safeIdentity = identity
    .replace(/[<>:"/\\|?*\u0000-\u001f\u007f]+/g, "_")
    .replace(/\.{2,}/g, "_")
    .replace(/[. ]+$/g, "")
    .slice(0, 100)
    || "provider";
  return `aro-capabilities-${safeIdentity}-${date.toISOString().slice(0, 10)}.json`;
}

function capabilityKey(capability) {
  return `${capability.vendor}/${capability.id}|${capability.domain}|${capability.difficulty}`;
}

function capabilityToDocumentLabel(difficulty) {
  return DIFFICULTY_LABELS[difficulty];
}

function createCapabilityDocument({
  provider,
  models = [],
  capabilities = [],
  domainTasks = [],
}) {
  const providerId = canonicalProviderId(provider?.id);
  if (!isRecord(provider)
    || !providerId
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
  const modelIds = new Set();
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

  const seenCapabilities = new Set();
  const exportedModels = providerModels.map((model) => {
    const modelCapabilities = capabilities.filter((capability) =>
      capability?.vendor === model.vendor && capability?.id === model.id,
    );
    const grouped = new Map();
    for (const capability of modelCapabilities) {
      if (typeof capability.domain !== "string"
        || !domainSet.has(capability.domain)
        || !DIFFICULTIES.includes(capability.difficulty)) {
        throw new Error(
          `Cannot export ${model.name}: a capability uses a domain or difficulty no longer available.`,
        );
      }
      const key = capabilityKey(capability);
      if (seenCapabilities.has(key)) {
        throw new Error(`Cannot export ${model.name}: duplicate capability declarations exist.`);
      }
      seenCapabilities.add(key);
      if (!grouped.has(capability.domain)) grouped.set(capability.domain, []);
      grouped.get(capability.domain).push(capabilityToDocumentLabel(capability.difficulty));
    }
    return {
      id: model.id,
      name: model.name,
      capabilities: [...grouped.entries()].map(([domainTask, difficulties]) => ({
        domainTask,
        difficulties,
      })),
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

function invalid(reason) {
  return { valid: false, reason };
}

function validateCapabilityDocument(document, {
  provider,
  models = [],
  domainTasks = [],
  existingCapabilities = [],
} = {}) {
  const providerId = canonicalProviderId(provider?.id);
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
  const importedDomains = new Set();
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
  const modelsById = new Map();
  for (const model of providerModels) {
    if (typeof model?.id !== "string" || typeof model?.name !== "string"
      || modelsById.has(model.id)) {
      return invalid("The current provider inventory has ambiguous model identities.");
    }
    modelsById.set(model.id, model);
  }
  const seenModels = new Set();
  const importedCapabilities = [];
  for (const entry of document.models) {
    if (!hasExactKeys(entry, ["id", "name", "capabilities"])
      || typeof entry.id !== "string" || !entry.id
      || typeof entry.name !== "string" || !entry.name
      || !Array.isArray(entry.capabilities)) {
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

    const seenDomains = new Set();
    for (const declaration of entry.capabilities) {
      if (!hasExactKeys(declaration, ["domainTask", "difficulties"])
        || typeof declaration.domainTask !== "string"
        || !Array.isArray(declaration.difficulties)) {
        return invalid(`Invalid capability declaration for model ${entry.id}.`);
      }
      if (seenDomains.has(declaration.domainTask)) {
        return invalid(`Duplicate domainTask declaration for model ${entry.id}.`);
      }
      seenDomains.add(declaration.domainTask);
      if (!importedDomains.has(declaration.domainTask)
        || !currentDomains.has(declaration.domainTask)) {
        return invalid(`Capability domainTask is missing from domainTasks or is unavailable: ${declaration.domainTask}`);
      }
      if (declaration.difficulties.length === 0) {
        return invalid(`Capability domainTask has no difficulties for model ${entry.id}.`);
      }
      const seenDifficulties = new Set();
      for (const label of declaration.difficulties) {
        const difficulty = LABEL_DIFFICULTIES[label];
        if (!difficulty || seenDifficulties.has(difficulty)) {
          return invalid(`Invalid or duplicate difficulty for model ${entry.id}: ${label}`);
        }
        seenDifficulties.add(difficulty);
        importedCapabilities.push({
          id: entry.id,
          vendor: providerId,
          domain: declaration.domainTask,
          difficulty,
        });
      }
    }
  }

  const existing = new Set(existingCapabilities.map((capability) =>
    capabilityKey(capability),
  ));
  const seenImportedCapabilities = new Set();
  const additions = [];
  const alreadyPresent = [];
  for (const capability of importedCapabilities) {
    const key = capabilityKey(capability);
    if (seenImportedCapabilities.has(key)) {
      return invalid(`Duplicate capability declaration: ${capability.id} · ${capability.domain} · ${capability.difficulty}`);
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

function sameCapabilities(left, right) {
  return JSON.stringify(left) === JSON.stringify(right);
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
}) {
  async function reportError(error) {
    try {
      await showErrorMessage(error?.message ?? String(error));
    } catch {
      // A notification failure must not change capability state.
    }
  }

  async function exportProvider(provider) {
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

  async function importProvider(provider) {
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
          "Capabilities changed while the preview was open. Reopen the import to review the current changes.",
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

async function handleCapabilityTransferMessage(message, providers, handlers) {
  if (!message || !["exportCapabilities", "importCapabilities"].includes(message.type)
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

module.exports = {
  capabilityExportFilename,
  createCapabilityDocument,
  validateCapabilityDocument,
  createCapabilityTransferHandlers,
  handleCapabilityTransferMessage,
};
