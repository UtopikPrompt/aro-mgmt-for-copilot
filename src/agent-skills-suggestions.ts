export interface AgentSkillsSuggestionState {
  activeTab: "Agents" | "Skills";
  selectedId: string | null;
  detailOpen: boolean;
  editor: null;
}

export function createAgentSkillsSuggestionState(): AgentSkillsSuggestionState {
  return {
    activeTab: "Agents",
    selectedId: null,
    detailOpen: false,
    editor: null,
  };
}
