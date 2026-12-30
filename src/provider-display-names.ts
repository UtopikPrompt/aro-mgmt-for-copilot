const PROVIDER_DISPLAY_NAMES_KEY = "aro-mgmt.providerDisplayNames.v1";
const MAX_PROVIDER_DISPLAY_NAME_LENGTH = 80;
const DEFAULT_PROVIDER_DISPLAY_NAMES: Readonly<Record<string, string>> = {
  customendpoint: "Custom Endpoint",
};

function canonicalProviderId(value: unknown): string {
  return typeof value === "string" ? value.trim() : "";
}

type ProviderDisplayNameValidation =
  | { readonly valid: false; readonly reason: string }
  | { readonly valid: true; readonly displayName: string };

function validateProviderDisplayName(value: unknown): ProviderDisplayNameValidation {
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
  if (/[\\/]/.test(displayName)) {
    return { valid: false, reason: "Provider display name cannot contain path separators." };
  }
  return { valid: true, displayName };
}

function normalizeProviderDisplayNames(value: unknown): Record<string, string> {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const normalized: Record<string, string> = {};
  for (const [providerId, candidate] of Object.entries(value)) {
    const id = canonicalProviderId(providerId);
    const validation = validateProviderDisplayName(candidate);
    if (id && validation.valid) normalized[id] = validation.displayName;
  }
  return normalized;
}

function getProviderDisplayName(providerId: unknown, aliases: unknown): string {
  const id = canonicalProviderId(providerId);
  if (!id) return "Other / Unknown provider";
  const alias = normalizeProviderDisplayNames(aliases)[id];
  if (alias) return alias;
  return DEFAULT_PROVIDER_DISPLAY_NAMES[id.toLowerCase()] ?? id;
}

interface EditProviderDisplayNameOptions {
  readonly providerId: unknown;
  readonly globalState: import("vscode").Memento;
  readonly showInputBox: (options: import("vscode").InputBoxOptions) => Thenable<string | undefined>;
}

async function editProviderDisplayName({
  providerId,
  globalState,
  showInputBox,
}: EditProviderDisplayNameOptions): Promise<
  | { readonly error: Error }
  | { readonly cancelled: true }
  | { readonly updated: true; readonly displayName: string }
> {
  const id = canonicalProviderId(providerId);
  if (!id || !globalState || typeof globalState.get !== "function"
    || typeof globalState.update !== "function" || typeof showInputBox !== "function") {
    return { error: new Error("Cannot edit a provider display name without a provider ID.") };
  }
  if (id.toLowerCase() !== "customendpoint") {
    return { error: new Error("Only the customendpoint provider name can be edited.") };
  }
  const providerIdKey = "customendpoint";

  const aliases = normalizeProviderDisplayNames(
    globalState.get(PROVIDER_DISPLAY_NAMES_KEY, {}),
  );
  const currentName = getProviderDisplayName(providerIdKey, aliases);
  const value = await showInputBox({
    title: `Provider name · ${providerIdKey}`,
    prompt: "Set the customendpoint provider name used in Capabilities and agent model routing.",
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
    [providerIdKey]: validation.displayName,
  });
  return { updated: true, displayName: validation.displayName };
}

export { PROVIDER_DISPLAY_NAMES_KEY,
  validateProviderDisplayName,
  normalizeProviderDisplayNames,
  getProviderDisplayName,
  editProviderDisplayName, };