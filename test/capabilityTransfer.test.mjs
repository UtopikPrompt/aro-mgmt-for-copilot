import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  capabilityExportFilename,
  createCapabilityDocument,
  validateCapabilityDocument,
  createCapabilityTransferHandlers,
  handleCapabilityTransferMessage,
} = require("../src/capabilityTransfer.js");

const provider = { id: "provider-a", name: "Provider A" };
const models = [
  { id: "model-1", vendor: provider.id, name: "Model One", enabled: true },
  { id: "model-2", vendor: provider.id, name: "Model Two", enabled: false },
  { id: "model-3", vendor: "provider-b", name: "Other Provider Model" },
];
const domains = ["Code", "Data"];
const capabilities = [
  { id: "model-1", vendor: provider.id, domain: "Code", difficulty: "standard" },
  { id: "model-1", vendor: provider.id, domain: "Code", difficulty: "complex" },
];

function documentForImport() {
  return {
    format: "aro-model-capabilities",
    version: 1,
    provider: { ...provider },
    domainTasks: [...domains],
    models: [
      {
        id: "model-1",
        name: "Model One",
        capabilities: [{
          domainTask: "Code",
          difficulties: ["Standard", "Complex"],
        }],
      },
      {
        id: "model-2",
        name: "Model Two",
        capabilities: [{
          domainTask: "Data",
          difficulties: ["Easy"],
        }],
      },
    ],
  };
}

test("export includes every model in the provider and all of its current declarations", () => {
  const document = createCapabilityDocument({
    provider,
    models,
    capabilities,
    domainTasks: domains,
  });

  assert.deepEqual(document, {
    format: "aro-model-capabilities",
    version: 1,
    provider,
    domainTasks: domains,
    models: [
      {
        id: "model-1",
        name: "Model One",
        capabilities: [{
          domainTask: "Code",
          difficulties: ["Standard", "Complex"],
        }],
      },
      { id: "model-2", name: "Model Two", capabilities: [] },
    ],
  });
});

test("capability imports reject noncanonical domain labels", () => {
  const document = documentForImport();
  document.domainTasks = ["Code", "Healthcare"];
  document.models[1].capabilities = [{
    domainTask: "Healthcare",
    difficulties: ["Easy"],
  }];
  const result = validateCapabilityDocument(document, {
    provider,
    models,
    domainTasks: ["Code", "Healthcare"],
    existingCapabilities: [],
  });
  assert.equal(result.valid, false);
  assert.match(result.reason, /canonical model-policy registry/);
});

test("provider display aliases are informational and stable vendor identity is the import key", () => {
  const aliasedProvider = { id: "customendpoint", name: "Mistral DC" };
  const aliasedModels = [
    { id: "model-a", vendor: "customendpoint", name: "Model A" },
  ];
  const document = createCapabilityDocument({
    provider: aliasedProvider,
    models: aliasedModels,
    capabilities: [],
    domainTasks: domains,
  });

  assert.deepEqual(document.provider, {
    id: "customendpoint",
    name: "Mistral DC",
  });
  assert.equal(document.models[0].id, "model-a");
  assert.equal(document.models[0].name, "Model A");

  const imported = validateCapabilityDocument(document, {
    provider: aliasedProvider,
    models: aliasedModels,
    domainTasks: domains,
    existingCapabilities: [],
  });
  assert.equal(imported.valid, true);
  assert.deepEqual(imported.importedCapabilities, []);

  const differentAlias = validateCapabilityDocument(document, {
    provider: { id: "customendpoint", name: "Custom Endpoint" },
    models: aliasedModels,
    domainTasks: domains,
    existingCapabilities: [],
  });
  assert.equal(differentAlias.valid, true);

  const wrongProvider = validateCapabilityDocument({
    ...document,
    provider: { ...document.provider, id: "another-provider" },
  }, {
    provider: { id: "customendpoint", name: "Custom Endpoint" },
    models: aliasedModels,
    domainTasks: domains,
    existingCapabilities: [],
  });
  assert.match(wrongProvider.reason, /provider ID/);

  for (const invalidName of ["", " \t ", null, 123]) {
    const invalidProviderName = validateCapabilityDocument({
      ...document,
      provider: { ...document.provider, name: invalidName },
    }, {
      provider: aliasedProvider,
      models: aliasedModels,
      domainTasks: domains,
      existingCapabilities: [],
    });
    assert.match(invalidProviderName.reason, /invalid name/);
  }
});

test("transfer accepts canonical provider IDs but rejects blank IDs without changing model identities", () => {
  const paddedProviderModel = {
    id: "padded-model",
    vendor: " provider-a ",
    name: "Padded Provider Model",
  };
  const paddedCapability = {
    id: paddedProviderModel.id,
    vendor: paddedProviderModel.vendor,
    domain: "Code",
    difficulty: "standard",
  };
  const exported = createCapabilityDocument({
    provider: { ...provider, id: " provider-a " },
    models: [paddedProviderModel],
    capabilities: [paddedCapability],
    domainTasks: domains,
  });
  assert.equal(exported.provider.id, provider.id);
  assert.deepEqual(exported.models, [{
    id: paddedProviderModel.id,
    name: paddedProviderModel.name,
    capabilities: [{ domainTask: "Code", difficulties: ["Standard"] }],
  }]);

  const imported = validateCapabilityDocument({
    ...exported,
    provider: { ...exported.provider, id: " provider-a " },
  }, {
    provider,
    models: [paddedProviderModel],
    domainTasks: domains,
    existingCapabilities: [],
  });
  assert.equal(imported.valid, true);
  assert.deepEqual(imported.importedCapabilities, [{
    id: paddedProviderModel.id,
    vendor: provider.id,
    domain: "Code",
    difficulty: "standard",
  }]);

  assert.throws(() => createCapabilityDocument({
    provider: { id: " \t ", name: "Other / Unknown provider" },
    models: [{ id: "unknown-model", vendor: " \t ", name: "Unknown Model" }],
    capabilities: [],
    domainTasks: domains,
  }), /exact provider identity/);
  assert.equal(validateCapabilityDocument(documentForImport(), {
    provider: { id: " \t ", name: "Other / Unknown provider" },
    models: [],
    domainTasks: domains,
  }).valid, false);
});

test("import validation rejects unsupported, mismatched, invalid and duplicate data", () => {
  const base = documentForImport();
  const validate = (document) => validateCapabilityDocument(document, {
    provider,
    models,
    domainTasks: domains,
    existingCapabilities: capabilities,
  });

  assert.equal(validate(base).valid, true);

  const unsupportedVersion = structuredClone(base);
  unsupportedVersion.version = 2;
  assert.match(validate(unsupportedVersion).reason, /format or version/);

  const wrongProvider = structuredClone(base);
  wrongProvider.provider.id = "provider-b";
  assert.match(validate(wrongProvider).reason, /provider/);

  const wrongModelName = structuredClone(base);
  wrongModelName.models[0].name = "Renamed";
  assert.match(validate(wrongModelName).reason, /exactly match/);

  const unknownDomain = structuredClone(base);
  unknownDomain.domainTasks.push("Unknown");
  assert.match(validate(unknownDomain).reason, /invalid or duplicate entry|canonical model-policy registry/);

  const invalidDifficulty = structuredClone(base);
  invalidDifficulty.models[0].capabilities[0].difficulties[0] = "expert";
  assert.match(validate(invalidDifficulty).reason, /difficulty/);

  const duplicateDifficulty = structuredClone(base);
  duplicateDifficulty.models[0].capabilities[0].difficulties.push("Standard");
  assert.match(validate(duplicateDifficulty).reason, /duplicate difficulty/);

  const duplicateModel = structuredClone(base);
  duplicateModel.models.push(structuredClone(duplicateModel.models[0]));
  assert.match(validate(duplicateModel).reason, /Duplicate model ID/);

  const duplicateDomain = structuredClone(base);
  duplicateDomain.domainTasks.push("Code");
  assert.match(validate(duplicateDomain).reason, /duplicate entry/);

  const extraField = { ...base, remove: true };
  assert.match(validate(extraField).reason, /schema/);
});

test("import accepts a different provider display alias and updates only capabilities after Apply", async () => {
  const document = documentForImport();
  const selectedProvider = { ...provider, name: "Local Provider Alias" };
  const initial = [
    { id: "legacy", vendor: "provider-b", domain: "Data", difficulty: "easy" },
    ...capabilities,
  ];
  let state = initial;
  let previewValue;
  let updated = false;
  const handlers = createCapabilityTransferHandlers({
    showOpenDialog: async () => [{ fsPath: "import.json" }],
    showSaveDialog: async () => undefined,
    createDefaultUri: (filename) => ({ fsPath: filename }),
    readTextFile: async () => JSON.stringify(document),
    writeTextFile: async () => assert.fail("Import must not write an export file."),
    showErrorMessage: async (message) => assert.fail(message),
    showPreview: async (preview) => {
      previewValue = preview;
      assert.deepEqual(state, initial);
      return true;
    },
    getModels: () => models,
    getDomainTasks: () => domains,
    getCapabilities: () => state,
    updateCapabilities: async (next) => {
      updated = true;
      state = next;
    },
  });

  const result = await handlers.importProvider(selectedProvider);
  assert.equal(result.applied, true);
  assert.equal(result.added, 1);
  assert.equal(result.alreadyPresent, 2);
  assert.deepEqual(previewValue.additions, [
    { id: "model-2", vendor: provider.id, domain: "Data", difficulty: "easy" },
  ]);
  assert.deepEqual(state, [
    ...initial,
    { id: "model-2", vendor: provider.id, domain: "Data", difficulty: "easy" },
  ]);
  assert.equal(updated, true);
});

test("file dialog cancellation, preview cancellation and file errors do not update state", async () => {
  let state = [...capabilities];
  let updates = 0;
  const notifications = [];
  let openResult = [];
  let dialogFailure = false;
  let readFailure = false;
  let invalidFile = false;
  let applyPreview = false;
  const handlers = createCapabilityTransferHandlers({
    showOpenDialog: async () => {
      if (dialogFailure) throw new Error("dialog failed");
      return openResult;
    },
    showSaveDialog: async () => undefined,
    createDefaultUri: (filename) => ({ fsPath: filename }),
    readTextFile: async () => {
      if (readFailure) throw new Error("read failed");
      if (invalidFile) return "{";
      return JSON.stringify(documentForImport());
    },
    writeTextFile: async () => assert.fail("No export was requested."),
    showErrorMessage: async (message) => notifications.push(message),
    showPreview: async () => applyPreview,
    getModels: () => models,
    getDomainTasks: () => domains,
    getCapabilities: () => state,
    updateCapabilities: async (next) => {
      updates++;
      state = next;
    },
  });

  assert.equal((await handlers.importProvider(provider)).cancelled, true);
  openResult = [{ fsPath: "import.json" }];
  assert.equal((await handlers.importProvider(provider)).cancelled, true);
  assert.equal(updates, 0);

  dialogFailure = true;
  assert.equal((await handlers.importProvider(provider)).error.message, "dialog failed");
  assert.equal(notifications.at(-1), "dialog failed");
  assert.equal(updates, 0);
  dialogFailure = false;

  readFailure = true;
  assert.equal((await handlers.importProvider(provider)).error.message, "read failed");
  assert.equal(notifications.at(-1), "read failed");
  assert.equal(updates, 0);

  readFailure = false;
  invalidFile = true;
  assert.match((await handlers.importProvider(provider)).error.message, /not valid JSON/);
  assert.match(notifications.at(-1), /not valid JSON/);
  assert.equal(updates, 0);
  invalidFile = false;

  const before = structuredClone(state);
  await handlers.importProvider(provider);
  assert.deepEqual(state, before);
  assert.equal(updates, 0);
});

test("export file-dialog cancellation does not write, and export writes JSON when chosen", async () => {
  let saveResult;
  const saveOptions = [];
  const writes = [];
  const handlers = createCapabilityTransferHandlers({
    showOpenDialog: async () => [],
    showSaveDialog: async (options) => {
      saveOptions.push(options);
      return saveResult;
    },
    createDefaultUri: (filename) => ({ fsPath: filename }),
    readTextFile: async () => "",
    writeTextFile: async (uri, text) => writes.push({ uri, text }),
    showErrorMessage: async (message) => assert.fail(message),
    showPreview: async () => false,
    getModels: () => models,
    getDomainTasks: () => domains,
    getCapabilities: () => capabilities,
    updateCapabilities: async () => assert.fail("Export must not update capabilities."),
  });

  assert.equal((await handlers.exportProvider(provider)).cancelled, true);
  assert.equal(writes.length, 0);
  assert.match(saveOptions[0].defaultUri.fsPath,
    /^aro-capabilities-provider-a-\d{4}-\d{2}-\d{2}\.json$/);
  assert.deepEqual(saveOptions[0].filters, { JSON: ["json"] });
  saveResult = { fsPath: "export.json" };
  assert.deepEqual(await handlers.exportProvider(provider), { exported: true });
  assert.equal(writes.length, 1);
  assert.equal(writes[0].uri.fsPath, "export.json");
  const exported = JSON.parse(writes[0].text);
  assert.equal(exported.models.length, 2);
  assert.deepEqual(exported.models[1].capabilities, []);
});

test("export filename sanitizes provider IDs and uses a fallback for a blank ID", async () => {
  const unsafeProvider = { id: "../provider\\:a*?", name: "Unsafe Provider" };
  const saveOptions = [];
  const handlers = createCapabilityTransferHandlers({
    showOpenDialog: async () => [],
    showSaveDialog: async (options) => {
      saveOptions.push(options);
      return undefined;
    },
    createDefaultUri: (filename) => ({ fsPath: filename }),
    readTextFile: async () => "",
    writeTextFile: async () => assert.fail("Cancelled export must not write."),
    showErrorMessage: async (message) => assert.fail(message),
    showPreview: async () => false,
    getModels: () => [{
      id: "unsafe-model",
      vendor: unsafeProvider.id,
      name: "Unsafe Model",
    }],
    getDomainTasks: () => domains,
    getCapabilities: () => [],
    updateCapabilities: async () => assert.fail("Export must not update capabilities."),
  });

  await handlers.exportProvider(unsafeProvider);
  const unsafeName = saveOptions[0].defaultUri.fsPath;
  assert.match(unsafeName, /^aro-capabilities-.*-\d{4}-\d{2}-\d{2}\.json$/);
  assert.equal(/[\\/<>:"|?*\u0000-\u001f\u007f]/.test(unsafeName), false);
  assert.equal(unsafeName.includes(".."), false);

  const date = new Date("2026-12-08T12:00:00.000Z");
  assert.equal(
    capabilityExportFilename({ id: "", name: "Friendly Provider" }, date),
    "aro-capabilities-Friendly Provider-2026-12-08.json",
  );
  assert.equal(
    capabilityExportFilename({ id: "", name: "" }, date),
    "aro-capabilities-provider-2026-12-08.json",
  );
});

test("webview transfer messages dispatch only to a known canonical provider", async () => {
  const calls = [];
  const handlers = {
    exportProvider: async (selected) => calls.push(["export", selected]),
    importProvider: async (selected) => calls.push(["import", selected]),
  };

  assert.equal(await handleCapabilityTransferMessage(
    { type: "exportCapabilities", provider: provider.id },
    [provider],
    handlers,
  ), true);
  assert.equal(await handleCapabilityTransferMessage(
    { type: "importCapabilities", provider: provider.id },
    [provider],
    handlers,
  ), true);
  assert.equal(await handleCapabilityTransferMessage(
    { type: "importCapabilities", provider: "unknown" },
    [provider],
    handlers,
  ), false);
  assert.equal(await handleCapabilityTransferMessage(
    { type: "exportCapabilities", provider: " \t " },
    [{ id: " \t ", name: "Other / Unknown provider" }],
    handlers,
  ), false);
  assert.equal(await handleCapabilityTransferMessage(
    { type: "importCapabilities", provider: " \t " },
    [provider, { id: " \t ", name: "Other / Unknown provider" }],
    handlers,
  ), false);
  assert.equal(await handleCapabilityTransferMessage(
    { type: "importCapabilities", provider: " provider-a " },
    [provider],
    handlers,
  ), true);
  assert.deepEqual(calls, [
    ["export", provider],
    ["import", provider],
    ["import", provider],
  ]);
});
