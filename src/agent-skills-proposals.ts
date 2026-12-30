import { resolveModelPolicyDomain } from "./agent-manager";

const PROPOSAL_STORE_KEY = "aro-mgmt.agentSkillsProposals.v1";
const PROPOSAL_SCHEMA_VERSION = 1;
const PROPOSAL_CATEGORIES = Object.freeze(["Agent", "Skill"]);
const PROPOSAL_TYPES = Object.freeze(["New", "Update", "Publication"] as const);
const UPSTREAM_REPOSITORIES = Object.freeze({
  Agent: "UtopikPrompt/aro-agents-for-copilot",
  Skill: "UtopikPrompt/aro-skills-for-copilot",
});
const PROPOSAL_ID_PATTERN = /^[A-Za-z0-9][A-Za-z0-9._:/-]{0,239}$/;
const CONTROL_CHARACTERS = /[\u0000-\u0008\u000B\u000C\u000E-\u001F\u007F]/g;

export type ProposalCategory = "Agent" | "Skill";
export type ProposalType = typeof PROPOSAL_TYPES[number];
export type ProposalStatus = "review" | "approved" | "dismissed";

export interface ProposalRecord {
  readonly id: string;
  readonly category: ProposalCategory;
  readonly type: ProposalType;
  readonly name: string;
  readonly purpose: string;
  readonly domain?: string;
  readonly capabilitySummary?: string;
  readonly intendedUse?: string;
  readonly expectedOutcome?: string;
  readonly changeSummary?: string;
  readonly currentDefinition?: string;
  readonly proposedDefinition?: string;
  readonly scope: string;
  readonly existingCoverage: string;
  readonly evidence: string;
  readonly impact: string;
  readonly currentBehavior: string;
  readonly proposedBehavior: string;
  readonly tools: readonly string[];
  readonly sourceRequestId: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface DashboardProposal extends ProposalRecord {
  readonly source: string;
  readonly reason: string;
  readonly status: ProposalStatus;
  readonly destination: string;
  readonly usage: number | null;
  readonly successRate: number | null;
  readonly positiveFeedback: number | null;
}

export interface ProposalStore {
  readonly records: readonly ProposalRecord[];
  readonly readOnly: boolean;
  readonly reason: string | null;
  readonly action: string | null;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return value !== null && typeof value === "object" && !Array.isArray(value);
}

function cleanText(value: unknown, max = 2000): string | null {
  if (typeof value !== "string") return null;
  const cleaned = value.replace(CONTROL_CHARACTERS, "").trim();
  return cleaned.length <= max ? cleaned : null;
}

function normalizeTimestamp(value: unknown): string | null {
  return typeof value === "string" && Number.isFinite(Date.parse(value))
    ? new Date(value).toISOString()
    : null;
}

function normalizeTools(value: unknown): string[] | null {
  if (!Array.isArray(value)) return null;
  const tools: string[] = [];
  for (const entry of value) {
    const tool = cleanText(entry, 60);
    if (tool === null || !tool) return null;
    if (!tools.includes(tool)) tools.push(tool);
  }
  return tools.length <= 20 ? tools : null;
}

function normalizeProposalType(value: unknown): ProposalType | null {
  if (value === "Improve" || value === "Optimization") return "Update";
  return PROPOSAL_TYPES.find((type) => type === value) ?? null;
}

function normalizeProposalRecord(value: unknown): ProposalRecord | null {
  if (!isRecord(value)
    || typeof value.id !== "string"
    || !PROPOSAL_ID_PATTERN.test(value.id)
    || !PROPOSAL_CATEGORIES.includes(value.category as ProposalCategory)) return null;
  const type = normalizeProposalType(value.type);
  if (!type) return null;
  const domain = resolveModelPolicyDomain(value.domain);
  if (value.category === "Agent" && value.domain !== undefined
    && value.domain !== null && !domain) return null;
  const tools = normalizeTools(value.tools);
  const createdAt = normalizeTimestamp(value.createdAt);
  const updatedAt = normalizeTimestamp(value.updatedAt);
  if (!tools || !createdAt || !updatedAt) return null;
  const fields = [
    "name", "purpose", "scope", "existingCoverage", "evidence",
    "impact", "currentBehavior", "proposedBehavior",
  ] as const;
  const text: Partial<Record<typeof fields[number], string>> = {};
  for (const field of fields) {
    const normalized = cleanText(value[field], field === "name" ? 120 : 2000);
    if (normalized === null || (field === "name" && !normalized)) return null;
    text[field] = normalized;
  }
  const optionalFields = [
    "capabilitySummary",
    "intendedUse",
    "expectedOutcome",
    "changeSummary",
    "currentDefinition",
    "proposedDefinition",
  ] as const;
  const optionalText: Partial<Record<typeof optionalFields[number], string>> = {};
  for (const field of optionalFields) {
    if (value[field] === undefined || value[field] === null || value[field] === "") continue;
    const max = field === "currentDefinition" || field === "proposedDefinition" ? 50000 : 2000;
    const normalized = cleanText(value[field], max);
    if (normalized === null) return null;
    optionalText[field] = normalized;
  }
  const sourceRequestId = value.sourceRequestId ?? null;
  if (sourceRequestId !== null && (typeof sourceRequestId !== "string"
    || !sourceRequestId || sourceRequestId.length > 200)) return null;
  return {
    id: value.id,
    category: value.category as ProposalCategory,
    type,
    name: text.name ?? "",
    purpose: text.purpose ?? "",
    ...(value.category === "Agent" && domain ? { domain } : {}),
    scope: text.scope ?? "",
    existingCoverage: text.existingCoverage ?? "",
    evidence: text.evidence ?? "",
    impact: text.impact ?? "",
    currentBehavior: text.currentBehavior ?? "",
    proposedBehavior: text.proposedBehavior ?? "",
    ...optionalText,
    tools,
    sourceRequestId: typeof sourceRequestId === "string" ? sourceRequestId : null,
    createdAt,
    updatedAt,
  };
}

function unreadableStore(reason: string): ProposalStore {
  return {
    records: [],
    readOnly: true,
    reason,
    action: "Repair the stored proposal state before those persisted proposals can be shown.",
  };
}

function normalizeProposalStore(value: unknown): ProposalStore {
  if (value === undefined || value === null) {
    return { records: [], readOnly: false, reason: null, action: null };
  }
  if (!isRecord(value) || value.schemaVersion !== PROPOSAL_SCHEMA_VERSION
    || !Array.isArray(value.records)) {
    return unreadableStore("Proposal store has an unsupported or malformed schema.");
  }
  const records = value.records.map(normalizeProposalRecord);
  if (records.some((record) => record === null)) {
    return unreadableStore("Proposal store contains an invalid proposal.");
  }
  return {
    records: records as ProposalRecord[],
    readOnly: false,
    reason: null,
    action: null,
  };
}

function serializeProposalStore(records: readonly unknown[]) {
  const normalized = records.map(normalizeProposalRecord);
  if (normalized.some((record) => record === null)) return null;
  return {
    schemaVersion: PROPOSAL_SCHEMA_VERSION,
    records: normalized as ProposalRecord[],
  };
}

function destinationFor(category: ProposalCategory): string {
  return UPSTREAM_REPOSITORIES[category];
}

function dashboardProposal(
  record: ProposalRecord,
  source = "Aro proposal store",
  evidence?: UsageEvidence,
): DashboardProposal {
  const domain = record.domain
    ?? (record.category === "Agent" && evidence
      ? inferProposalDomain(record, evidence.routing)
      : null);
  return {
    ...record,
    ...(domain ? { domain } : {}),
    source,
    reason: record.purpose,
    status: "review",
    destination: destinationFor(record.category),
    usage: null,
    successRate: null,
    positiveFeedback: null,
  };
}

function buildRequestProposal(request: Record<string, unknown>): DashboardProposal | null {
  if (typeof request.id !== "string") return null;
  const now = typeof request.createdAt === "string" ? request.createdAt : new Date(0).toISOString();
  const name = cleanText(request.suggestedRole, 120)
    || cleanText(request.requestedTask, 120)
    || "Requested capability";
  const requestedTask = cleanText(request.requestedTask) ?? "";
  const reason = cleanText(request.reason) ?? "";
  const evidence = cleanText(request.evidence) ?? "";
  return {
    id: `request:${request.id}`,
    category: "Agent",
    type: "New",
    name,
    purpose: requestedTask,
    ...(resolveModelPolicyDomain(request.domain)
      ? { domain: resolveModelPolicyDomain(request.domain) as string }
      : {}),
    capabilitySummary: requestedTask,
    intendedUse: reason ? `When ${reason.charAt(0).toLowerCase()}${reason.slice(1)}` : requestedTask,
    expectedOutcome: String(request.acceptanceCriteria ?? ""),
    scope: String(request.acceptanceCriteria ?? ""),
    existingCoverage: [
      Array.isArray(request.attemptedSpecialists) ? `Attempted: ${request.attemptedSpecialists.join(", ")}` : "",
      Array.isArray(request.searchedSpecialists) ? `Searched: ${request.searchedSpecialists.join(", ")}` : "",
    ].filter(Boolean).join("\n"),
    evidence: [reason, evidence].filter(Boolean).join("\n\n"),
    impact: "Adds a specialist for a capability Aro could not route.",
    currentBehavior: "No matching specialist was available.",
    proposedBehavior: "Provide a new specialist matching the requested task.",
    tools: Array.isArray(request.requiredTools)
      ? request.requiredTools.filter((tool): tool is string => typeof tool === "string")
      : [],
    sourceRequestId: request.id,
    source: "Aro routing request",
    reason,
    status: "review",
    destination: UPSTREAM_REPOSITORIES.Agent,
    usage: null,
    successRate: null,
    positiveFeedback: null,
    createdAt: now,
    updatedAt: typeof request.updatedAt === "string" ? request.updatedAt : now,
  };
}

interface UsageEvidence {
  readonly routing: readonly Record<string, unknown>[];
  readonly judges: readonly Record<string, unknown>[];
  readonly observations: readonly {
    readonly requestId: string;
    readonly rating: number | null;
  }[];
}

function inferProposalDomain(
  proposal: Pick<ProposalRecord, "name">,
  routing: readonly Record<string, unknown>[],
): string | null {
  const identity = (value: unknown): string =>
    typeof value === "string" ? value.toLowerCase().replace(/[^a-z0-9]/g, "") : "";
  const expected = identity(proposal.name);
  const counts = new Map<string, number>();
  for (const route of routing) {
    const agentId = typeof route.agentId === "string" ? route.agentId : "";
    const workerName = typeof route.workerName === "string" ? route.workerName : "";
    if (identity(agentId) !== expected && identity(workerName) !== expected) continue;
    const domain = resolveModelPolicyDomain(route.domain);
    if (domain) counts.set(domain, (counts.get(domain) ?? 0) + 1);
  }
  return [...counts.entries()]
    .sort(([leftDomain, leftCount], [rightDomain, rightCount]) =>
      rightCount - leftCount || leftDomain.localeCompare(rightDomain))[0]?.[0]
    ?? null;
}

function buildUsageProposals(
  { routing, judges, observations }: UsageEvidence,
): DashboardProposal[] {
  const routesByAgent = new Map<string, Record<string, unknown>[]>();
  for (const route of routing) {
    const agentId = typeof route.agentId === "string" ? route.agentId : "";
    if (!agentId) continue;
    routesByAgent.set(agentId, [...(routesByAgent.get(agentId) ?? []), route]);
  }
  const proposals: DashboardProposal[] = [];
  for (const [agentId, routes] of routesByAgent) {
    if (routes.length < 5) continue;
    const successful = routes.filter((route) => route.outcome === "approved").length;
    const successRate = successful / routes.length;
    const requestIds = new Set(routes.map((route) => route.requestId));
    const positiveJudge = judges.filter((judge) =>
      judge.judgedAgentId === agentId && judge.verdict === "approved").length;
    const positiveUser = observations.filter((observation) =>
      requestIds.has(observation.requestId)
      && typeof observation.rating === "number"
      && observation.rating >= 4).length;
    const positiveFeedback = positiveJudge + positiveUser;
    const agentName = typeof routes.at(-1)?.workerName === "string"
      ? String(routes.at(-1)?.workerName)
      : agentId;
    const updatedAt = routes
      .map((route) => typeof route.timestamp === "string" ? route.timestamp : "")
      .sort().at(-1) || new Date(0).toISOString();
    const evidence = [
      `${routes.length} routed uses`,
      `${successful} successful outcomes (${Math.round(successRate * 100)}%)`,
      `${positiveJudge} approved judge reviews`,
      `${positiveUser} positive user ratings`,
    ].join("; ");
    if (successRate >= 0.8 && positiveFeedback > 0) {
      proposals.push({
        id: `publication:agent:${agentId}`,
        category: "Agent",
        type: "Publication",
        name: agentName,
        purpose: `Publish the proven ${agentName} agent to the Aro Marketplace.`,
        ...(inferProposalDomain({ name: agentName }, routes)
          ? { domain: inferProposalDomain({ name: agentName }, routes) as string }
          : {}),
        capabilitySummary: `${agentName} has completed ${routes.length} reviewed workspace uses with strong aggregate results.`,
        intendedUse: "When a reviewed agent is a candidate for separate Marketplace publication.",
        expectedOutcome: "A human decision on whether to prepare an external publication draft.",
        scope: "Marketplace publication review; no publication occurs automatically.",
        existingCoverage: `Used in this workspace ${routes.length} times.`,
        evidence,
        impact: "Makes a frequently successful workspace agent available to other Aro users.",
        currentBehavior: `${agentName} is available only in the current agent inventory.`,
        proposedBehavior: "After review, prepare a marketplace publication contribution.",
        tools: [],
        sourceRequestId: null,
        source: "Aro usage and feedback",
        reason: "Frequently used with strong results and positive user or judge feedback.",
        status: "review",
        destination: UPSTREAM_REPOSITORIES.Agent,
        usage: routes.length,
        successRate,
        positiveFeedback,
        createdAt: updatedAt,
        updatedAt,
      });
    } else if (successRate < 0.8) {
      proposals.push({
        id: `update:agent:${agentId}`,
        category: "Agent",
        type: "Update",
        name: agentName,
        purpose: `Update ${agentName} based on repeated workspace usage.`,
        ...(inferProposalDomain({ name: agentName }, routes)
          ? { domain: inferProposalDomain({ name: agentName }, routes) as string }
          : {}),
        capabilitySummary: `${agentName} completes its existing workspace task through the current agent workflow.`,
        intendedUse: "When repeated workspace routing needs this existing agent.",
        expectedOutcome: "Improve successful routed outcomes and reduce repeated revisions.",
        changeSummary: "Refine the existing agent using recorded outcomes and feedback.",
        scope: "Review routing prompts, instructions, and tool selection.",
        existingCoverage: `Current success rate: ${Math.round(successRate * 100)}%.`,
        evidence,
        impact: "Reduce repeated revisions and failed routes.",
        currentBehavior: `${successful} of ${routes.length} routed uses completed with an approved outcome.`,
        proposedBehavior: "Refine the existing agent using the recorded outcome and feedback evidence.",
        tools: [],
        sourceRequestId: null,
        source: "Aro usage outcomes",
        reason: "Repeated usage shows room to improve successful outcomes.",
        status: "review",
        destination: UPSTREAM_REPOSITORIES.Agent,
        usage: routes.length,
        successRate,
        positiveFeedback,
        createdAt: updatedAt,
        updatedAt,
      });
    }
  }
  return proposals;
}

function buildDashboardProposals(
  stored: readonly ProposalRecord[],
  requests: readonly Record<string, unknown>[],
  evidence: UsageEvidence,
): DashboardProposal[] {
  const linkedRequests = new Set(
    stored.flatMap((proposal) =>
      proposal.sourceRequestId ? [proposal.sourceRequestId] : []),
  );
  return [
    ...stored.map((proposal) => dashboardProposal(proposal, undefined, evidence)),
    ...requests.filter((request) =>
      typeof request.id !== "string" || !linkedRequests.has(request.id))
      .flatMap((request) => {
        const proposal = buildRequestProposal(request);
        return proposal ? [proposal] : [];
      }),
    ...buildUsageProposals(evidence),
  ];
}

function buildUpstreamIssuePreview(proposal: unknown) {
  if (!isRecord(proposal)
    || (proposal.category !== "Agent" && proposal.category !== "Skill")
    || typeof proposal.name !== "string"
    || typeof proposal.purpose !== "string"
    || typeof proposal.evidence !== "string") return null;
  const type = normalizeProposalType(proposal.type);
  if (!type) return null;
  const repository = UPSTREAM_REPOSITORIES[proposal.category];
  const title = `${type}: ${proposal.name}`;
  const value = (key: string) => typeof proposal[key] === "string" && proposal[key]
    ? String(proposal[key])
    : "Not provided.";
  const body = [
    "## Aro proposal",
    `- Type: ${type}`,
    `- Category: ${proposal.category}`,
    `- Status: ${typeof proposal.status === "string" ? proposal.status : "review"}`,
    ...(proposal.category === "Agent" && typeof proposal.domain === "string"
      ? [`- Task domain: ${proposal.domain}`]
      : []),
    `### Reason\n\n${value("reason")}`,
    `### Source\n\n${value("source")}`,
    `### Evidence\n\n${value("evidence")}`,
    `### Purpose\n\n${value("purpose")}`,
    `### Current behavior\n\n${value("currentBehavior")}`,
    `### Proposed behavior\n\n${value("proposedBehavior")}`,
    `### Scope\n\n${value("scope")}`,
    `### Impact\n\n${value("impact")}`,
  ].join("\n\n");
  const url = new URL(`https://github.com/${repository}/issues/new`);
  url.searchParams.set("title", title);
  url.searchParams.set("body", body);
  return { repository, title, body, url: url.toString() };
}

export {
  PROPOSAL_STORE_KEY,
  PROPOSAL_CATEGORIES,
  PROPOSAL_TYPES,
  normalizeProposalStore,
  serializeProposalStore,
  buildDashboardProposals,
  buildUsageProposals,
  buildUpstreamIssuePreview,
};
