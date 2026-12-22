"use strict";

const PLUS_EXTENSION_ID = "UtopikPrompt.aro-plus-for-copilot";
const PLUS_SUPPORTED_MAJOR = 1;
const PLUS_PROPOSAL_LIMIT = 5;
const PLUS_DOCS_URL =
  "https://github.com/UtopikPrompt/aro-plus-for-copilot";
const PLUS_STATES = Object.freeze({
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

function classifyPlusExtension(extension) {
  return extension == null
    ? PLUS_STATES.NOT_INSTALLED
    : null;
}

function classifyProviderCompatibility(provider) {
  if (!provider || typeof provider !== "object" || Array.isArray(provider)) {
    return PLUS_STATES.UNAVAILABLE;
  }
  const major = parseMajor(provider.apiVersion);
  if (major !== null && major !== PLUS_SUPPORTED_MAJOR) {
    return PLUS_STATES.INCOMPATIBLE;
  }
  if (typeof provider.getProviderInfo !== "function"
    || typeof provider.listProposals !== "function") {
    return PLUS_STATES.UNAVAILABLE;
  }
  if (major === null || !Array.isArray(provider.supportedMajorVersions)) {
    return PLUS_STATES.UNAVAILABLE;
  }
  if (!provider.supportedMajorVersions.every(
    (value) => Number.isInteger(value) && value > 0,
  )) {
    return PLUS_STATES.UNAVAILABLE;
  }
  if (!provider.supportedMajorVersions.includes(PLUS_SUPPORTED_MAJOR)) {
    return PLUS_STATES.INCOMPATIBLE;
  }
  return null;
}

function classifyProviderInfo(info) {
  if (!info || typeof info !== "object" || Array.isArray(info)) {
    return PLUS_STATES.UNAVAILABLE;
  }
  const major = parseMajor(info.apiVersion);
  if (major !== null && major !== PLUS_SUPPORTED_MAJOR) {
    return PLUS_STATES.INCOMPATIBLE;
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
    return PLUS_STATES.UNAVAILABLE;
  }
  if (!info.supportedMajorVersions.includes(PLUS_SUPPORTED_MAJOR)) {
    return PLUS_STATES.INCOMPATIBLE;
  }
  return null;
}

function classifyPlusFailure(error) {
  const text = error?.message ?? error?.name ?? "";
  return typeof text === "string" && /\bdisabled\b/i.test(text)
    ? PLUS_STATES.DISABLED
    : PLUS_STATES.UNAVAILABLE;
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

function classifyPlusPayload(info, payload) {
  const infoState = classifyProviderInfo(info);
  if (infoState) return { state: infoState };
  if (!payload || typeof payload !== "object" || Array.isArray(payload)
    || !["NO_DATA", "READY"].includes(payload.status)
    || !Array.isArray(payload.proposals)
    || payload.proposals.length > PLUS_PROPOSAL_LIMIT) {
    return { state: PLUS_STATES.UNAVAILABLE };
  }
  const proposals = payload.proposals.map(normalizeProposal);
  if (proposals.some((proposal) => proposal === null)
    || (payload.status === "NO_DATA" && proposals.length !== 0)) {
    return { state: PLUS_STATES.UNAVAILABLE };
  }
  return cloneAndFreeze({
    state: PLUS_STATES.READY,
    dataStatus: payload.status,
    provider: {
      name: info.name,
      apiVersion: info.apiVersion,
    },
    proposals,
  });
}

function normalizeShellStatus(provider) {
  let shellState = null;
  let shellAudit = null;
  try {
    if (typeof provider.getShellState === "function") {
      shellState = provider.getShellState();
    }
    if (typeof provider.getShellAudit === "function") {
      shellAudit = provider.getShellAudit();
    }
  } catch {
    return null;
  }
  if (!shellState || typeof shellState !== "object"
    || typeof shellAudit !== "object"
    || typeof shellState.operationalState !== "string"
    || shellState.operationalState.length === 0
    || shellState.operationalState.trim() !== shellState.operationalState
    || typeof shellState.operationalActivation !== "boolean"
    || typeof shellState.startupActivated !== "boolean"
    || typeof shellAudit.proposalMutation !== "boolean"
    || typeof shellAudit.persistence !== "string"
    || shellAudit.persistence.length === 0
    || shellAudit.persistence.trim() !== shellAudit.persistence) {
    return null;
  }
  return cloneAndFreeze({
    operationalState: shellState.operationalState,
    operationalActivation: shellState.operationalActivation,
    startupActivated: shellState.startupActivated,
    proposalMutation: shellAudit.proposalMutation,
    persistence: shellAudit.persistence,
  });
}

function createPlusSnapshot(state, details = {}) {
  return cloneAndFreeze({ state, ...details });
}

async function readPlusIntegration(vscodeApi) {
  let extension;
  try {
    extension = vscodeApi?.extensions?.getExtension(PLUS_EXTENSION_ID);
  } catch {
    return createPlusSnapshot(PLUS_STATES.UNAVAILABLE);
  }
  const presence = classifyPlusExtension(extension);
  if (presence) return createPlusSnapshot(presence);

  let provider;
  try {
    provider = extension.isActive ? extension.exports : await extension.activate();
  } catch (error) {
    return createPlusSnapshot(classifyPlusFailure(error));
  }

  const compatibility = classifyProviderCompatibility(provider);
  if (compatibility) return createPlusSnapshot(compatibility);

  try {
    const info = provider.getProviderInfo();
    const payload = provider.listProposals([]);
    const result = classifyPlusPayload(info, payload);
    if (result.state === PLUS_STATES.READY) {
      const shellStatus = normalizeShellStatus(provider);
      if (shellStatus) return cloneAndFreeze({ ...result, shellStatus });
    }
    return cloneAndFreeze(result);
  } catch {
    return createPlusSnapshot(PLUS_STATES.UNAVAILABLE);
  }
}

module.exports = {
  PLUS_EXTENSION_ID,
  PLUS_SUPPORTED_MAJOR,
  PLUS_PROPOSAL_LIMIT,
  PLUS_DOCS_URL,
  PLUS_STATES,
  classifyPlusExtension,
  classifyProviderCompatibility,
  classifyProviderInfo,
  classifyPlusFailure,
  classifyPlusPayload,
  normalizeShellStatus,
  normalizeProposal,
  createPlusSnapshot,
  readPlusIntegration,
  cloneAndFreeze,
};
