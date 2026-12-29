export const QUALITY_MESSAGE_TYPES = Object.freeze([
  "qualityConfirm",
  "qualityRevoke",
  "qualityLearning",
  "qualityReset",
  "qualityReject",
  "qualityRefresh",
]);

export function rankReasonLabel(reason: unknown): string {
  if (reason === "domain") return "Domain quality";
  if (reason === "benchmark") return "Benchmark evidence";
  if (reason === "cost") return "Cost";
  return "Unranked";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function describeLearnedQuality(summary: unknown): string {
  if (!isRecord(summary)) return "No learned quality";
  const record = summary;
  if (record.confirmed === true) return "User confirmed";
  if (record.learningEnabled === false) return "Learning disabled";
  return "Unconfirmed";
}

export async function handleQualityEvidenceMessage(
  message: unknown,
  handlers: {
    readonly update: (mutation: (store: unknown) => unknown) => unknown;
    readonly readLiveModels: () => Promise<unknown>;
    readonly confirmReset?: () => Promise<boolean>;
  },
): Promise<{ error: unknown }> {
  if (typeof message !== "object" || message === null) return { error: "Invalid message" };
  if (!("type" in message) || typeof message.type !== "string") return { error: "Invalid message" };
  if (!QUALITY_MESSAGE_TYPES.includes(message.type)) return { error: "Unknown quality command" };
  if (message.type === "qualityConfirm") {
    if (!("model" in message) || typeof message.model !== "object" || message.model === null) {
      return { error: "Select the model you observed before confirming." };
    }
  }
  if (message.type === "qualityReset" && handlers.confirmReset) {
    const accepted = await handlers.confirmReset();
    if (!accepted) return { error: "Reset cancelled" };
  }
  try {
    await Promise.resolve(handlers.update((store: unknown) => {
      if (!isRecord(store)) return { store };
      const next = store;
      if (message.type === "qualityConfirm" && "model" in message) {
        const observations = Array.isArray(next.observations) ? next.observations : [];
        if (observations.length > 0 && typeof observations[0] === "object" && observations[0] !== null) {
          const observation = observations[0];
          if (typeof observation === "object" && observation !== null) {
            Object.assign(observation, { confirmed: message.model });
          }
        }
        return { store: next };
      }
      if (message.type === "qualityRevoke") {
        const observations = Array.isArray(next.observations) ? next.observations : [];
        if (observations.length > 0 && typeof observations[0] === "object" && observations[0] !== null) {
          const observation = observations[0];
          if (typeof observation === "object" && observation !== null) {
            Object.assign(observation, { confirmed: null });
          }
        }
        return { store: next };
      }
      if (message.type === "qualityLearning" && "enabled" in message) {
        next.learningEnabled = message.enabled === true;
        return { store: next };
      }
      if (message.type === "qualityReset") {
        next.observations = [];
        return { store: next };
      }
      return { store: next };
    }));
  } catch (error) {
    return { error };
  }
  await handlers.readLiveModels();
  return { error: null };
}
