// Test script to verify the new grouping structure
const { groupAgentsByProvider } = require('./src/agentManager.js');

// Test agents with different sources
const testAgents = [
  // Plugin agents
  { 
    id: "GeneralCodingSpecialist", 
    name: "General Coding Specialist", 
    provider: "Aro Agents for Copilot",
    sourceType: "Copilot plugin",
    plugin: "aro-agents",
    manageable: false
  },
  { 
    id: "ArchitectureExpert", 
    name: "Architecture Expert", 
    provider: "Aro Agents for Copilot",
    sourceType: "Copilot plugin",
    plugin: "aro-agents",
    manageable: false
  },
  // Extension agent
  { 
    id: "SomeExtensionAgent", 
    name: "Some Extension Agent", 
    provider: "My Extension Provider",
    sourceType: "Copilot extension"
  },
  // Workspace agent
  { 
    id: "WorkspaceAgent1", 
    name: "Workspace Agent 1", 
    provenance: "Workspace agent"
  },
  // User agent
  { 
    id: "UserAgent1", 
    name: "User Agent 1", 
    provenance: "User agent"
  }
];

console.log("Testing new grouping structure...\n");

const groups = groupAgentsByProvider(testAgents);

console.log("Groups found:");
groups.forEach((group, index) => {
  console.log(`\n${index + 1}. ${group.name} (${group.members.length} agents)`);
  console.log(`   Description: ${group.description || '(none)'}`);
  console.log("   Members:");
  group.members.forEach(member => {
    console.log(`     - ${member.name} (${member.id})`);
  });
});

console.log("\n✓ Grouping structure test completed successfully!");
