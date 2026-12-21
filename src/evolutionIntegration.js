"use strict";

const EVOLUTION_EXTENSION_ID = "UtopikPrompt.aro-evolution-for-copilot";
const EVOLUTION_SUPPORTED_MAJOR = 1;
const EVOLUTION_PROPOSAL_LIMIT = 5;
const EVOLUTION_DOCS_URL =
  "https://github.com/UtopikPrompt/aro-evolution-for-copilot";
const EVOLUTION_STATES = Object.freeze({
  LOADING: "LOADING",
  NOT_INSTALLED: "NOT_INSTALLED",
  DISABLED: "DISABLED",
  INCOMPATIBLE: "INCOMPATIBLE",
  UNAVAILABLE: "UNAVAILABLE",
  READY: "READY",
});

function cloneAndFreeze(value) {
  if (Array.isArray(value)) {
    return Object.freeze(value.map(cloneAndFreeze));
  }
  if (value !== null && typeof value === "object") {
    return Object.freeze(Object.fromEntries(
      Object.entries(value).map(([key, entry]) => [key, cloneAndFreeze(entry)]),
    ));
  }
  return value;
}

function parseMajor(version) {
  if (typeof version !== "string" || !/^\d+\.\d+\.\d+$/.test(version)) return null;
  return Number(version.split(".", 1)[0]);
}

function classifyEvolutionExtension(extension) {
  return extension == null
    ? EVOLUTION_STATES.NOT_INSTALLED
    : null;
}

function classifyProviderCompatibility(provider) {
  if (!provider || typeof provider !== "object" || Array.isArray(provider)) {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  const major = parseMajor(provider.apiVersion);
  if (major !== null && major !== EVOLUTION_SUPPORTED_MAJOR) {
    return EVOLUTION_STATES.INCOMPATIBLE;
  }
  if (typeof provider.getProviderInfo !== "function"
    || typeof provider.listProposals !== "function") {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  if (major === null || !Array.isArray(provider.supportedMajorVersions)) {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  if (!provider.supportedMajorVersions.every(
    (value) => Number.isInteger(value) && value > 0,
  )) {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  if (!provider.supportedMajorVersions.includes(EVOLUTION_SUPPORTED_MAJOR)) {
    return EVOLUTION_STATES.INCOMPATIBLE;
  }
  return null;
}

function classifyProviderInfo(info) {
  if (!info || typeof info !== "object" || Array.isArray(info)) {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  const major = parseMajor(info.apiVersion);
  if (major !== null && major !== EVOLUTION_SUPPORTED_MAJOR) {
    return EVOLUTION_STATES.INCOMPATIBLE;
  }
  if (
    major === null
    || typeof info.name !== "string"
    || info.name.trim() !== info.name
    || info.name.length === 0
    || !Array.isArray(info.supportedMajorVersions)
    || !info.supportedMajorVersions.every(
      (value) => Number.isInteger(value) && value > 0,
    )
  ) {
    return EVOLUTION_STATES.UNAVAILABLE;
  }
  if (!info.supportedMajorVersions.includes(EVOLUTION_SUPPORTED_MAJOR)) {
    return EVOLUTION_STATES.INCOMPATIBLE;
  }
  return null;
}

function classifyEvolutionFailure(error) {
  const text = error?.message ?? error?.name ?? "";
  return typeof text === "string" && /\bdisabled\b/i.test(text)
    ? EVOLUTION_STATES.DISABLED
    : EVOLUTION_STATES.UNAVAILABLE;
}

function normalizeProposal(candidate) {
  if (!candidate || typeof candidate !== "object" || Array.isArray(candidate)) {
    return null;
  }
  for (const field of ["id", "state", "risk"]) {
    if (typeof candidate[field] !== "string"
      || candidate[field].length === 0
      || candidate[field].trim() !== candidate[field]) {
      return null;
    }
  }
  return {
    id: candidate.id,
    state: candidate.state,
    risk: candidate.risk,
  };
}

function classifyEvolutionPayload(info, payload) {
  const infoState = classifyProviderInfo(info);
  if (infoState) return { state: infoState };
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
    || !["NO_DATA", "READY"].includes(payload.status)
    || !Array.isArray(payload.proposals)
    || payload.proposals.length > EVOLUTION_PROPOSAL_LIMIT) {
    return { state: EVOLUTION_STATES.UNAVAILABLE };
  }
  const proposals = payload.proposals.map(normalizeProposal);
  if (proposals.some((proposal) => proposal === null)
    || (payload.status === "NO_DATA" && proposals.length !== 0)) {
    return { state: EVOLUTION_STATES.UNAVAILABLE };
  }
  return cloneAndFreeze({
    state: EVOLUTION_STATES.READY,
    dataStatus: payload.status,
    provider: {
      name: info.name,
      apiVersion: info.apiVersion,
    },
    proposals,
  });
}

function createEvolutionSnapshot(state, details = {}) {
  return cloneAndFreeze({ state, ...details });
}

async function readEvolutionIntegration(vscodeApi) {
  let extension;
  try {
    extension = vscodeApi?.extensions?.getExtension(EVOLUTION_EXTENSION_ID);
  } catch {
    return createEvolutionSnapshot(EVOLUTION_STATES.UNAVAILABLE);
  }
  const presence = classifyEvolutionExtension(extension);
  if (presence) return createEvolutionSnapshot(presence);

  let provider;
  try {
    provider = extension.isActive ? extension.exports : await extension.activate();
  } catch (error) {
    return createEvolutionSnapshot(classifyEvolutionFailure(error));
  }

  const compatibility = classifyProviderCompatibility(provider);
  if (compatibility) return createEvolutionSnapshot(compatibility);

  try {
    const info = provider.getProviderInfo();
    const payload = provider.listProposals([]);
    const result = classifyEvolutionPayload(info, payload);
    return cloneAndFreeze(result);
  } catch {
    return createEvolutionSnapshot(EVOLUTION_STATES.UNAVAILABLE);
  }
}

module.exports = {
  EVOLUTION_EXTENSION_ID,
  EVOLUTION_SUPPORTED_MAJOR,
  EVOLUTION_PROPOSAL_LIMIT,
  EVOLUTION_DOCS_URL,
  EVOLUTION_STATES,
  classifyEvolutionExtension,
  classifyProviderCompatibility,
  classifyProviderInfo,
  classifyEvolutionFailure,
  classifyEvolutionPayload,
  normalizeProposal,
  createEvolutionSnapshot,
  readEvolutionIntegration,
  cloneAndFreeze,
};
