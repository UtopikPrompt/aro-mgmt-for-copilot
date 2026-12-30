export type EvolutionTab = "Agents" | "Skills" | "Publishing";
export type EvolutionStatus = "all" | "review" | "approved" | "dismissed";
export type EvolutionKind = "all" | "New" | "Update" | "Publication";

export interface EvolutionFilter {
  readonly tab: EvolutionTab;
  readonly search: string;
  readonly status: EvolutionStatus;
  readonly kind: EvolutionKind;
}

function proposalText(value: unknown): string {
  return String(value ?? "").toLowerCase();
}

export function filterEvolutionProposals(
  proposals: readonly Record<string, unknown>[],
  filter: EvolutionFilter,
): readonly Record<string, unknown>[] {
  const query = filter.search.trim().toLowerCase();
  return proposals.filter((proposal) => {
    if (filter.tab === "Agents"
      && (proposal.category !== "Agent" || proposal.type === "Publication")) return false;
    if (filter.tab === "Skills"
      && (proposal.category !== "Skill" || proposal.type === "Publication")) return false;
    if (filter.tab === "Publishing" && proposal.type !== "Publication") return false;
    if (filter.status !== "all" && proposal.status !== filter.status) return false;
    if (filter.kind !== "all" && proposal.type !== filter.kind) return false;
    return !query || [
      proposal.name,
      proposal.reason,
      proposal.source,
      proposal.evidence,
    ].some((value) => proposalText(value).includes(query));
  });
}
