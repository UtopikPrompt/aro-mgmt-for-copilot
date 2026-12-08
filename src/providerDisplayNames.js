const PROVIDER_DISPLAY_NAMES_KEY = "aro-mgmt.providerDisplayNames.v1";
const MAX_PROVIDER_DISPLAY_NAME_LENGTH = 80;
const DEFAULT_PROVIDER_DISPLAY_NAMES = {
  customendpoint: "Custom Endpoint",
};

function canonicalProviderId(value) {
  return typeof value === "string" ? value.trim() : "";
}

function validateProviderDisplayName(value) {
  if (typeof value !== "string") {
    return { valid: false, reason: "Enter a provider display name." };
  }
  const displayName = value.trim();
  if (!displayName) {
    return { valid: false, reason: "Provider display name cannot be empty." };
  }
  if (displayName.length > MAX_PROVIDER_DISPLAY_NAME_LENGTH) {
    return {
      valid: false,
      reason: `Provider display name must be ${MAX_PROVIDER_DISPLAY_NAME_LENGTH} characters or fewer.`,
    };
  }
  if (/[\u0000-\u001f\u007f]/.test(displayName)) {
    return { valid: false, reason: "Provider display name cannot contain control characters." };
  }
  return { valid: true, displayName };
}

function normalizeProviderDisplayNames(value) {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  return Object.fromEntries(Object.entries(value).flatMap(([providerId, candidate]) => {
    const id = canonicalProviderId(providerId);
    const validation = validateProviderDisplayName(candidate);
    return id && validation.valid ? [[id, validation.displayName]] : [];
  }));
}

function getProviderDisplayName(providerId, aliases) {
  const id = canonicalProviderId(providerId);
  if (!id) return "Other / Unknown provider";
  const alias = normalizeProviderDisplayNames(aliases)[id];
  if (alias) return alias;
  return DEFAULT_PROVIDER_DISPLAY_NAMES[id.toLowerCase()] ?? id;
}

async function editProviderDisplayName({ providerId, globalState, showInputBox }) {
  const id = canonicalProviderId(providerId);
  if (!id || !globalState || typeof globalState.get !== "function"
    || typeof globalState.update !== "function" || typeof showInputBox !== "function") {
    return { error: new Error("Cannot edit a provider display name without a provider ID.") };
  }

  const aliases = normalizeProviderDisplayNames(
    globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
  );
  const currentName = getProviderDisplayName(id, aliases);
  const value = await showInputBox({
    title: `Provider display name · ${id}`,
    prompt: "Set a friendly name for this provider. This changes only its display label.",
    value: currentName,
    validateInput: (candidate) => {
      const validation = validateProviderDisplayName(candidate);
      return validation.valid ? undefined : validation.reason;
    },
  });
  if (value === undefined) return { cancelled: true };

  const validation = validateProviderDisplayName(value);
  if (!validation.valid) return { error: new Error(validation.reason) };

  await globalState.update(PROVIDER_DISPLAY_NAMES_KEY, {
    ...aliases,
    [id]: validation.displayName,
  });
  return { updated: true, displayName: validation.displayName };
}

module.exports = {
  PROVIDER_DISPLAY_NAMES_KEY,
  validateProviderDisplayName,
  normalizeProviderDisplayNames,
  getProviderDisplayName,
  editProviderDisplayName,
};
