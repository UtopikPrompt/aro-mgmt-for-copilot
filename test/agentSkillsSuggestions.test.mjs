import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const { createAgentSkillsSuggestionState } = require("../dist/host/agentSkillsSuggestions.cjs");

test("initial Evolution state opens Agents with no selection", () => {
  assert.deepEqual(createAgentSkillsSuggestionState(), {
    activeTab: "Agents",
    selectedId: null,
    detailOpen: false,
    editor: null,
  });
});
