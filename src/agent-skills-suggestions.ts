export interface AgentSkillsSuggestionState {
  activeTab: "Agents" | "Skills" | "Publishing";
  selectedId: string | null;
  detailOpen: boolean;
}

export function createAgentSkillsSuggestionState(): AgentSkillsSuggestionState {
  return {
    activeTab: "Agents",
    selectedId: null,
    detailOpen: false,
  };
}
