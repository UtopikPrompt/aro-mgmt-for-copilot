import * as fs from "node:fs";
import * as path from "node:path";
import {
  buildDashboardProposals,
  normalizeProposalStore,
  type DashboardProposal,
  type ProposalStatus,
} from "./agent-skills-proposals";

const DEVELOPMENT_SAMPLES_PATH = path.join("dev-data", "evolution-samples.json");
const SAMPLE_ID_PREFIX = "sample:";
const FINGERPRINT_PATTERN = /^sha256:[a-f0-9]{64}$/;

export interface DevelopmentEvolutionProposal extends DashboardProposal {
  readonly developmentSample: true;
  readonly capabilityFingerprint: string;
  readonly evidencePrivacy: string;
}

export interface DevelopmentEvolutionSamples {
  readonly enabled: boolean;
  readonly proposals: readonly DevelopmentEvolutionProposal[];
  readonly reason: string | null;
}

interface SampleMetadata {
  readonly id: string;
  readonly status: ProposalStatus;
  readonly capabilityFingerprint: string;
  readonly evidencePrivacy: string;
  readonly usage: number | null;
  readonly successRate: number | null;
  readonly positiveFeedback: number | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function readSampleMetadata(value: unknown): SampleMetadata | null {
  if (!isRecord(value)
    || typeof value.id !== "string"
    || !value.id.startsWith(SAMPLE_ID_PREFIX)
    || typeof value.status !== "string"
    || !["review", "approved", "dismissed"].includes(value.status)
    || typeof value.capabilityFingerprint !== "string"
    || !FINGERPRINT_PATTERN.test(value.capabilityFingerprint)
    || typeof value.evidencePrivacy !== "string"
    || !value.evidencePrivacy.trim()) return null;
  const numeric = (entry: unknown) =>
    typeof entry === "number" && Number.isFinite(entry) ? entry : null;
  const usage = numeric(value.usage);
  const successRate = numeric(value.successRate);
  const positiveFeedback = numeric(value.positiveFeedback);
  if (usage !== null && (!Number.isInteger(usage) || usage < 0)) return null;
  if (successRate !== null && (successRate < 0 || successRate > 1)) return null;
  if (positiveFeedback !== null && (!Number.isInteger(positiveFeedback) || positiveFeedback < 0)) {
    return null;
  }
  return {
    id: value.id,
    status: value.status as ProposalStatus,
    capabilityFingerprint: value.capabilityFingerprint,
    evidencePrivacy: value.evidencePrivacy.trim(),
    usage,
    successRate,
    positiveFeedback,
  };
}

export function normalizeDevelopmentEvolutionSamples(
  value: unknown,
): readonly DevelopmentEvolutionProposal[] | null {
  if (!isRecord(value)
    || value.schemaVersion !== 1
    || value.developmentOnly !== true
    || !Array.isArray(value.records)
    || !Array.isArray(value.metadata)) return null;
  const metadata = value.metadata.map(readSampleMetadata);
  if (metadata.some((entry) => entry === null)) return null;
  const store = normalizeProposalStore({
    schemaVersion: value.schemaVersion,
    records: value.records,
  });
  if (store.readOnly
    || store.records.length !== (metadata as SampleMetadata[]).length
    || store.records.some((record) => !record.id.startsWith(SAMPLE_ID_PREFIX))) return null;
  const metadataById = new Map(
    (metadata as SampleMetadata[]).map((entry) => [entry.id, entry]),
  );
  if (metadataById.size !== store.records.length
    || store.records.some((record) => !metadataById.has(record.id))) return null;
  return buildDashboardProposals(store.records, [], {
    routing: [],
    judges: [],
    observations: [],
  }).map((proposal) => {
    const sample = metadataById.get(proposal.id);
    if (!sample) throw new Error("Sample proposal metadata disappeared during validation.");
    return {
      ...proposal,
      source: "Aro Evolution development fixture",
      reason: `${proposal.reason} Development-only sample.`,
      status: sample.status,
      usage: sample.usage,
      successRate: sample.successRate,
      positiveFeedback: sample.positiveFeedback,
      developmentSample: true as const,
      capabilityFingerprint: sample.capabilityFingerprint,
      evidencePrivacy: sample.evidencePrivacy,
    };
  });
}

export function loadDevelopmentEvolutionSamples({
  extensionPath,
  development,
  readFile = fs.readFileSync,
}: {
  readonly extensionPath: string;
  readonly development: boolean;
  readonly readFile?: typeof fs.readFileSync;
}): DevelopmentEvolutionSamples {
  if (!development) return { enabled: false, proposals: [], reason: null };
  try {
    const source = readFile(path.join(extensionPath, DEVELOPMENT_SAMPLES_PATH), "utf8");
    const proposals = normalizeDevelopmentEvolutionSamples(JSON.parse(source));
    return proposals
      ? { enabled: true, proposals, reason: null }
      : {
        enabled: true,
        proposals: [],
        reason: "Development Evolution samples were present but failed validation.",
      };
  } catch (error) {
    const code = isRecord(error) && typeof error.code === "string" ? error.code : "";
    return {
      enabled: true,
      proposals: [],
      reason: code === "ENOENT"
        ? "No development Evolution sample fixture is installed."
        : "Development Evolution samples could not be loaded.",
    };
  }
}

export { DEVELOPMENT_SAMPLES_PATH };
