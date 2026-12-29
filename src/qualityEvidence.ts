// Local, bounded quality-learning evidence. Only numbers, model identities,
// hashes and timestamps are stored: never prompts, responses or free text.
// Every function is pure; the extension serializes writes to globalState.

const QUALITY_EVIDENCE_KEY = "aro-mgmt.qualityEvidence.v1";
const QUALITY_EVIDENCE_SCHEMA_VERSION = 2;
const COMPLEXITY_FACTORS = Object.freeze([
  "scope", "dependencies", "uncertainty", "consequences", "verification",
 ] as const);
const NEUTRAL_COMPLEXITY = Object.freeze({
  scope: 10,
  dependencies: 10,
  uncertainty: 10,
  consequences: 10,
  verification: 10,
  confidence: 1,
});
const COMPLEXITY_FACTOR_MAX = 20;
const SIGNAL_WEIGHTS = Object.freeze({ judge: 0.5, specialist: 0.3, rating: 0.2 });
const FRESHNESS_DAYS = 180;
const MIN_OBSERVATIONS = 5;
const MIN_CONFIDENCE = 0.7;
const MAX_COMPLEXITY_DIFFERENCE = 4;
const LOW_QUALITY_THRESHOLD = 60;
const EXCLUSION_CONFIDENCE = 0.8;
const REINSTATE_RESULTS = 3;
const REINSTATE_QUALITY = 70;
const MAX_OBSERVATIONS = 500;
const MAX_EXCLUSIONS = 200;
const DAY_MS = 86_400_000;
const LOW_QUALITY_SIGNALS = Object.freeze([
  "aggressive",
  "impatience",
  "profanity",
  "all_caps",
] as const);
type LowQualitySignal = typeof LOW_QUALITY_SIGNALS[number];
const LOW_QUALITY_SIGNAL_NAMES: readonly string[] = LOW_QUALITY_SIGNALS;
function isLowQualitySignal(value: unknown): value is LowQualitySignal {
  return typeof value === "string"
    && LOW_QUALITY_SIGNAL_NAMES.includes(value);
}

export interface ModelIdentity {
  readonly vendor: string;
  readonly id: string;
}

export interface ComplexityProfile {
  readonly scope: number;
  readonly dependencies: number;
  readonly uncertainty: number;
  readonly consequences: number;
  readonly verification: number;
  readonly confidence: number;
}

export interface QualitySignal {
  readonly quality: number;
  readonly confidence: number;
}

export interface QualityObservation {
  readonly requestId: string;
  readonly workerResultHash: string;
  readonly routeFingerprint: string;
  readonly domain: string;
  readonly complexity: ComplexityProfile | null;
  readonly requested: ModelIdentity | null;
  readonly confirmed: (ModelIdentity & { readonly confirmedAt: string; readonly attestation: "user-confirmed" }) | null;
  readonly runtimeResolved: null;
  readonly judge: QualitySignal | null;
  readonly specialist: QualitySignal | null;
  readonly rating: number | null;
  readonly ratingSource: "aggressive" | "impatience" | "profanity" | "all_caps" | null;
  readonly createdAt: string;
}

export interface QualityEvidenceStore {
  readonly schemaVersion: number;
  readonly writable: boolean;
  readonly learningEnabled: boolean;
  readonly observations: readonly QualityObservation[];
  readonly exclusions: readonly unknown[];
}

const isObject = (value: unknown): value is Record<string, unknown> =>
  Boolean(value) && typeof value === "object" && !Array.isArray(value);
const text = (value: unknown): string | null =>
  typeof value === "string" && value.trim().length > 0 && value.length <= 300
    ? value.trim()
    : null;
const hash = (value: unknown): string | null =>
  typeof value === "string" && /^[a-f0-9]{64}$/i.test(value) ? value.toLowerCase() : null;
const score = (value: unknown): number | null =>
  typeof value === "number" && Number.isInteger(value) && value >= 0 && value <= 100
    ? value
    : null;
const unit = (value: unknown): number | null =>
  typeof value === "number" && value >= 0 && value <= 1 ? value : null;
const timestamp = (value: unknown): string | null =>
  typeof value === "string" && Number.isFinite(Date.parse(value)) ? value : null;
const identity = (value: unknown): ModelIdentity | null => {
  if (!isObject(value)) return null;
  const vendor = text(value?.vendor);
  const id = text(value?.id);
  return vendor && id ? { vendor, id } : null;
};
const sameModel = (left: unknown, right: unknown): boolean =>
  isObject(left) && isObject(right)
  && typeof left.vendor === "string"
  && typeof left.id === "string"
  && typeof right.vendor === "string"
  && typeof right.id === "string"
  && left.vendor === right.vendor && left.id === right.id;
const mean = (values: readonly number[]): number => values.reduce((sum, value) => sum + value, 0) / values.length;
const round = (value: number): number => Math.round(value * 100) / 100;

// Exactly the five factors (integers 0-20) and a separate 0-1 confidence. The
// total is derived; a supplied total is rejected rather than trusted.
function normalizeComplexity(value: unknown): ComplexityProfile | null {
  if (!isObject(value)) return null;
  const allowed: readonly string[] = [...COMPLEXITY_FACTORS, "confidence"];
  if (Object.keys(value).some((key) => !allowed.includes(key))) return null;
  if (COMPLEXITY_FACTORS.some((factor) => {
    const factorValue = value[factor];
    return typeof factorValue !== "number"
      || !Number.isInteger(factorValue)
      || factorValue < 0
      || factorValue > COMPLEXITY_FACTOR_MAX;
  })) return null;
  const confidence = unit(value.confidence);
  if (confidence === null) return null;
  return {
    scope: typeof value.scope === "number" ? value.scope : 0,
    dependencies: typeof value.dependencies === "number" ? value.dependencies : 0,
    uncertainty: typeof value.uncertainty === "number" ? value.uncertainty : 0,
    consequences: typeof value.consequences === "number" ? value.consequences : 0,
    verification: typeof value.verification === "number" ? value.verification : 0,
    confidence,
  };
}

function complexityTotal(complexity: ComplexityProfile): number {
  return COMPLEXITY_FACTORS.reduce((sum, factor) => sum + complexity[factor], 0);
}

// A score and its confidence are only meaningful together.
function normalizeSignal(quality: unknown, confidence: unknown): QualitySignal | null {
  const normalizedQuality = score(quality);
  const normalizedConfidence = unit(confidence);
  return normalizedQuality === null || normalizedConfidence === null
    ? null
    : { quality: normalizedQuality, confidence: normalizedConfidence };
}

function normalizeObservation(value: unknown): QualityObservation | null {
  if (!isObject(value)) return null;
  const requestId = text(value.requestId);
  const workerResultHash = hash(value.workerResultHash);
  const routeFingerprint = hash(value.routeFingerprint);
  const domain = text(value.domain);
  const createdAt = timestamp(value.createdAt);
  if (!requestId || !workerResultHash || !routeFingerprint || !domain || !createdAt) {
    return null;
  }
  const confirmed = identity(value.confirmed);
  const confirmedAt = isObject(value.confirmed)
    ? timestamp(value.confirmed.confirmedAt)
    : null;
  const judge = isObject(value.judge)
    ? normalizeSignal(value.judge.quality, value.judge.confidence)
    : null;
  const specialist = isObject(value.specialist)
    ? normalizeSignal(value.specialist.quality, value.specialist.confidence)
    : null;
  const rating = typeof value.rating === "number"
    && Number.isInteger(value.rating)
    && value.rating >= 1
    && value.rating <= 5
    ? value.rating
    : null;
  const ratingSource = isLowQualitySignal(value.ratingSource)
      ? value.ratingSource
      : null;
  return {
    requestId,
    workerResultHash,
    routeFingerprint,
    domain,
    complexity: normalizeComplexity(value.complexity),
    requested: identity(value.requested),
    confirmed: confirmed && confirmedAt
      ? {
        ...confirmed,
        confirmedAt,
        attestation: "user-confirmed",
      }
      : null,
    // No host API reports the model that actually ran.
    runtimeResolved: null,
    judge,
    specialist,
    rating,
    ratingSource,
    createdAt,
  };
}

function normalizeEvidenceStore(value: unknown): QualityEvidenceStore {
  const empty: QualityEvidenceStore = {
    schemaVersion: QUALITY_EVIDENCE_SCHEMA_VERSION,
    writable: true,
    learningEnabled: true,
    observations: [],
    exclusions: [],
  };
  if (value === undefined || value === null) return empty;
  if (!isObject(value)) {
    return { ...empty, writable: false, learningEnabled: false };
  }
  if (value.schemaVersion !== QUALITY_EVIDENCE_SCHEMA_VERSION) {
    return { ...empty, writable: false, learningEnabled: false };
  }
  return {
    ...empty,
    learningEnabled: value.learningEnabled !== false,
    observations: (Array.isArray(value.observations) ? value.observations : [])
      .map(normalizeObservation).filter((observation): observation is QualityObservation => observation !== null).slice(-MAX_OBSERVATIONS),
    exclusions: [],
  };
}

function serializeEvidenceStore(store: QualityEvidenceStore): {
  readonly schemaVersion: number;
  readonly learningEnabled: boolean;
  readonly observations: readonly QualityObservation[];
  readonly exclusions: readonly unknown[];
} {
  const { schemaVersion, learningEnabled, observations, exclusions } = store;
  return { schemaVersion, learningEnabled, observations, exclusions };
}

function sameBinding(observation: QualityObservation, binding: unknown): boolean {
  if (!isObject(binding)) return false;
  return observation.requestId === binding?.requestId
    && observation.workerResultHash === hash(binding?.workerResultHash)
    && observation.routeFingerprint === hash(binding?.routeFingerprint);
}

function updateObservation(
  store: QualityEvidenceStore,
  binding: unknown,
  update: (observation: QualityObservation) => unknown,
): { readonly error: "evidence-read-only" | "result-not-found" | "invalid-observation" } | { readonly store: QualityEvidenceStore } {
  if (!store.writable) return { error: "evidence-read-only" };
  const index = store.observations.findIndex((entry) => sameBinding(entry, binding));
  if (index < 0) return { error: "result-not-found" };
  const observations = [...store.observations];
  const current = observations[index];
  if (!current) return { error: "result-not-found" };
  const observation = normalizeObservation(update(current));
  if (!observation) return { error: "invalid-observation" };
  observations[index] = observation;
  return { store: { ...store, observations } };
}

// One observation per worker result; nothing is collected while learning is off.
function recordExecution(store: QualityEvidenceStore, input: unknown, now = new Date()): QualityEvidenceStore | null {
  if (!store.writable || !store.learningEnabled) return null;
  if (!isObject(input)) return null;
  const observation = normalizeObservation({
    ...input,
    confirmed: null,
    rating: null,
    judge: null,
    createdAt: now.toISOString(),
  });
  if (!observation
    || store.observations.some((entry) => entry.requestId === observation.requestId)) {
    return null;
  }
  return {
    ...store,
    observations: [...store.observations, observation].slice(-MAX_OBSERVATIONS),
  };
}

function recordJudge(store: QualityEvidenceStore, binding: unknown, judge: unknown): QualityEvidenceStore | null {
  if (!store.learningEnabled || !isObject(judge)
    || !normalizeSignal(judge.quality, judge.confidence)) {
    return null;
  }
  const result = updateObservation(store, binding, (entry) => ({ ...entry, judge: normalizeSignal(judge.quality, judge.confidence) }));
  return "store" in result ? result.store : null;
}

// The user attests which model they observed. This is never host proof.
function confirmModel(
  store: QualityEvidenceStore,
  binding: unknown,
  model: unknown,
  liveModels: unknown,
  now = new Date(),
): { readonly error: "model-required" | "model-not-in-live-inventory" | "evidence-read-only" | "result-not-found" | "invalid-observation" } | { readonly store: QualityEvidenceStore } {
  const chosen = identity(model);
  if (!chosen) return { error: "model-required" };
  if (!Array.isArray(liveModels)
    || !liveModels.some((entry) => sameModel(entry, chosen))) {
    return { error: "model-not-in-live-inventory" };
  }
  return updateObservation(store, binding, (entry) => ({
    ...entry,
    confirmed: { ...chosen, confirmedAt: now.toISOString() },
  }));
}

function revokeConfirmation(store: QualityEvidenceStore, binding: unknown): { readonly error: string } | { readonly store: QualityEvidenceStore } {
  return updateObservation(store, binding, (entry) => ({ ...entry, confirmed: null }));
}

function setRating(store: QualityEvidenceStore, binding: unknown, rating: unknown): { readonly error: "invalid-rating" | "evidence-read-only" | "result-not-found" | "invalid-observation" } | { readonly store: QualityEvidenceStore } {
  if (rating !== null
    && (typeof rating !== "number"
      || !Number.isInteger(rating)
      || rating < 1
      || rating > 5)) {
    return { error: "invalid-rating" };
  }
  return updateObservation(store, binding, (entry) => ({
    ...entry,
    rating,
    ratingSource: null,
  }));
}

// Heuristic only: the original text is never retained. The caller supplies
// the categorical signal, and it becomes the existing low user-rating signal.
function detectLowQualityUserSignal(value: unknown): typeof LOW_QUALITY_SIGNALS[number] | null {
  if (typeof value !== "string" || !value.trim()) return null;
  const textValue = value.normalize("NFKC").trim();
  const lower = textValue.toLowerCase();
  const letters = textValue.match(/[A-Za-z]/g) ?? [];
  const upper = textValue.match(/[A-Z]/g) ?? [];
  if (letters.length >= 4 && upper.length / letters.length >= 0.8) {
    return "all_caps";
  }
  const profanity = /\b(?:fuck(?:ing|ed)?|shit(?:ty)?|bullshit|bastard|bitch|asshole|damn(?:it)?|pissed)\b/i;
  if (profanity.test(lower)) return "profanity";
  const aggressive = /\b(?:useless|ridiculous|incompetent|garbage|pathetic|fix it (?:now|immediately)|do it (?:now|properly)|stop wasting)\b/i;
  if (aggressive.test(lower)) return "aggressive";
  const impatience = /\b(?:for the (?:last|nth) time|how many times|i(?:'|’)ve had enough|this is (?:taking|too) (?:forever|long)|i(?:'|’)m not waiting|immediately)\b/i;
  if (impatience.test(lower)) return "impatience";
  return null;
}

function recordLowQualitySignal(store: QualityEvidenceStore, binding: unknown, signal: unknown): { readonly error: "invalid-low-quality-signal" | "evidence-read-only" | "result-not-found" | "invalid-observation" } | { readonly store: QualityEvidenceStore } | null {
  if (!isLowQualitySignal(signal)) return { error: "invalid-low-quality-signal" };
  return updateObservation(store, binding, (entry) => ({
    ...entry,
    rating: 1,
    ratingSource: signal,
  }));
}

// The latest observation is the immediately preceding assistant/worker answer
// in the bounded local evidence list. It is deliberately not keyed by text.
function recordLatestLowQualitySignal(store: QualityEvidenceStore, signal: unknown): { readonly error: string } | { readonly store: QualityEvidenceStore } {
  if (!isLowQualitySignal(signal)) return { error: "invalid-low-quality-signal" };
  if (!store?.writable || !store.learningEnabled) return { error: "evidence-read-only" };
  if (!store.observations.length) return { error: "result-not-found" };
  const latest = store.observations[store.observations.length - 1];
  if (!latest) return { error: "result-not-found" };
  const observations = [...store.observations];
  const latestObservation = normalizeObservation({
    ...latest,
    rating: 1,
    ratingSource: signal,
  });
  if (!latestObservation) return { error: "invalid-observation" };
  observations[observations.length - 1] = latestObservation;
  return { store: { ...store, observations } };
}


// Judge 50%, validated specialist outcome 30%, user rating 20%, renormalized
// over the signals present so that a missing rating is neutral.
function observationQuality(observation: QualityObservation): QualitySignal | null {
  const signals: Array<{ readonly weight: number; readonly quality: number; readonly confidence: number }> = [];
  if (observation.judge) {
    signals.push({ weight: SIGNAL_WEIGHTS.judge, quality: observation.judge.quality, confidence: observation.judge.confidence });
  }
  if (observation.specialist) {
    signals.push({ weight: SIGNAL_WEIGHTS.specialist, quality: observation.specialist.quality, confidence: observation.specialist.confidence });
  }
  if (observation.rating !== null) {
    signals.push({
      weight: SIGNAL_WEIGHTS.rating,
      quality: (observation.rating - 1) * 25,
      confidence: 1,
    });
  }
  if (!signals.length) return null;
  const weight = signals.reduce((sum, signal) => sum + signal.weight, 0);
  return {
    quality: signals.reduce((sum, signal) => sum + signal.weight * signal.quality, 0) / weight,
    confidence: signals.reduce((sum, signal) => sum + signal.weight * signal.confidence, 0)
      / weight,
  };
}

// Only user-confirmed attribution counts, once per distinct worker result.
export interface ModelObservationEntry extends QualitySignal {
  readonly ageDays: number;
  readonly observation: QualityObservation;
}

function modelObservations(
  store: QualityEvidenceStore,
  model: unknown,
  domain: unknown,
  now: Date,
): ModelObservationEntry[] {
  const seen = new Set<string>();
  return store.observations.flatMap((observation) => {
    if (observation.domain !== domain || !sameModel(observation.confirmed, model)
      || seen.has(observation.workerResultHash)) return [];
    const result = observationQuality(observation);
    if (!result) return [];
    seen.add(observation.workerResultHash);
    const ageDays = Math.floor((now.getTime() - Date.parse(observation.createdAt)) / DAY_MS);
    return [{ ...result, ageDays, observation }];
  }).sort((left, right) =>
    left.observation.createdAt.localeCompare(right.observation.createdAt));
}

function supportedQuality(entries: readonly QualitySignal[]): QualitySignal | null {
  if (entries.length < MIN_OBSERVATIONS) return null;
  const confidence = mean(entries.map((entry) => entry.confidence));
  return confidence + 1e-9 >= MIN_CONFIDENCE
    ? { quality: round(mean(entries.map((entry) => entry.quality))), confidence: round(confidence) }
    : null;
}

function complexityDistance(left: ComplexityProfile, right: ComplexityProfile): number {
  return mean(COMPLEXITY_FACTORS.map((factor) => Math.abs(left[factor] - right[factor])));
}

// Derived from fresh evidence, so exclusions lapse as evidence ages out.
function exclusionState(
  _store: QualityEvidenceStore,
  _model: unknown,
  _domain: unknown,
  fresh: readonly QualitySignal[],
): "auto" | "none" {
  let excluded = false;
  let low: QualitySignal[] = [];
  let later: QualitySignal[] = [];
  for (const entry of fresh) {
    if (!excluded) {
      if (entry.quality >= LOW_QUALITY_THRESHOLD) continue;
      low.push(entry);
      if (low.length >= MIN_OBSERVATIONS
        && mean(low.map((item) => item.confidence)) + 1e-9 >= EXCLUSION_CONFIDENCE) {
        excluded = true;
        later = [];
      }
      continue;
    }
    later.push(entry);
    const recent = later.slice(-REINSTATE_RESULTS);
    if (recent.length === REINSTATE_RESULTS
      && mean(recent.map((item) => item.quality)) >= REINSTATE_QUALITY
      && mean(recent.map((item) => item.confidence)) + 1e-9 >= EXCLUSION_CONFIDENCE) {
      excluded = false;
      low = [];
    }
  }
  return excluded ? "auto" : "none";
}

function summarizeModelQuality(storeValue: unknown, model: unknown, domain: unknown, complexity: unknown = null, now = new Date()) {
  const store = normalizeEvidenceStore(storeValue);
  const all = store.learningEnabled ? modelObservations(store, model, domain, now) : [];
  const fresh = all.filter((entry) => entry.ageDays <= FRESHNESS_DAYS);
  const taskComplexity = normalizeComplexity(complexity) ?? NEUTRAL_COMPLEXITY;
  const similar = fresh.filter((entry) => entry.observation.complexity
    && complexityDistance(entry.observation.complexity, taskComplexity)
      <= MAX_COMPLEXITY_DIFFERENCE);
  const byComplexity = supportedQuality(similar);
  const byDomain = supportedQuality(fresh);
  const supported = byComplexity ?? byDomain;
  return {
    samples: all.length,
    freshSamples: fresh.length,
    staleSamples: all.length - fresh.length,
    complexitySamples: similar.length,
    complexityProfiles: fresh.filter((entry) => entry.observation.complexity).length,
    newestAgeDays: fresh.length ? Math.min(...fresh.map((entry) => entry.ageDays)) : null,
    support: byComplexity ? "complexity" : byDomain ? "domain" : null,
    quality: supported?.quality ?? null,
    confidence: supported?.confidence
      ?? (fresh.length ? round(mean(fresh.map((entry) => entry.confidence))) : null),
    exclusion: store.writable
      ? exclusionState(store, model, domain, fresh)
      : "none",
  };
}

export { COMPLEXITY_FACTORS,
  FRESHNESS_DAYS,
  LOW_QUALITY_SIGNALS,
  MAX_OBSERVATIONS,
  NEUTRAL_COMPLEXITY,
  QUALITY_EVIDENCE_KEY,
  QUALITY_EVIDENCE_SCHEMA_VERSION,
  complexityTotal,
  confirmModel,
  detectLowQualityUserSignal,
  detectLowQualityUserSignal as detectNegativeUserFeedback,
  normalizeComplexity,
  normalizeEvidenceStore,
  normalizeSignal,
  observationQuality,
  recordExecution,
  recordJudge,
  recordLowQualitySignal,
  recordLatestLowQualitySignal,
  revokeConfirmation,
  serializeEvidenceStore,
  setRating,
  summarizeModelQuality, };