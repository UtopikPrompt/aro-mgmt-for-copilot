import assert from "node:assert/strict";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  getAgentId,
  getAgentDisplayName,
  getAgents,
  getDisabledContextKey,
  getAgentDomain,
  groupAgentsByDomain,
  groupAgentsByProvider,
  normalizeModelPolicy,
  resolveModelPolicy,
  normalizeBenchmarkSnapshot,
  benchmarkCandidates,
  benchmarkTaskTypeForDomain,
  benchmarkRecommendation,
  adaptiveModelRecommendation,
  getModelInputCost,
  DOMAIN_MODEL_ROUTING_MATRIX,
  resolveInitialModelAssignment,
  normalizeBenchmarkSourceConfig,
  normalizeValsLeaderboardHtml,
  BENCHMARK_SOURCES,
  parseAgentName,
  normalizeRoutingHistory,
  summarizeRoutingHistory,
} = require("../src/agentManager.js");

test("benchmark source config is normalized", () => {
  const config = normalizeBenchmarkSourceConfig({
    openrouter: { enabled: true, lastRefresh: "2026-12-06T00:00:00Z" },
    huggingface: { enabled: true },
    "swe-bench": { enabled: true },
  });
  assert.equal(config.openrouter.enabled, true);
  assert.equal(config.openrouter.authRequired, true);
  assert.equal(config["artificial-analysis"].authRequired, true);
  assert.equal(config.huggingface.enabled, false);
  assert.equal(config["swe-bench"].enabled, false);
  assert.equal(config.huggingface.authRequired, false);
});

test("reference sources do not displace refreshable benchmark sources", () => {
  const config = normalizeBenchmarkSourceConfig({
    "vals-ai": { enabled: true },
  });
  assert.equal(config.huggingface.enabled, false);
  assert.equal(config["vals-ai"].enabled, true);
  assert.equal(config.openrouter.enabled, false);
});

test("Vals AI refreshes public benchmark values and other sources remain references", () => {
  const vals = BENCHMARK_SOURCES.find((source) => source.id === "vals-ai");
  const arena = BENCHMARK_SOURCES.find((source) => source.id === "lmarena");
  const benchlm = BENCHMARK_SOURCES.find((source) => source.id === "benchlm");
  assert.equal(vals.refreshable, true);
  assert.equal(vals.docsUrl, "https://www.vals.ai/benchmarks");
  assert.equal(arena.refreshable, false);
  assert.equal(arena.docsUrl, "https://lmarena.ai/?leaderboard");
  assert.equal(benchlm.refreshable, false);
  assert.equal(benchlm.docsUrl, "https://benchlm.ai/");
});

test("Vals AI leaderboard HTML is normalized into ranked benchmark records", () => {
  const html = `
    <table>
      <tr><td>1</td><td class="model">Claude Fable 5.2</td><td class="num">70.06%</td></tr>
      <tr><td>2</td><td class="model">Claude Sonnet 5.5</td><td class="num">69.45%</td></tr>
    </table>
  `;
  const items = normalizeValsLeaderboardHtml(html, {
    id: "vals_index",
    domain: "General",
    taskType: "intelligence",
  });
  assert.equal(items.length, 2);
  assert.equal(items[0].name, "Claude Fable 5.2");
  assert.equal(items[0].rank, 1);
  assert.equal(items[0].score, 70.06);
  assert.equal(items[0].domain, "General");
  assert.equal(items[0].source, "Vals AI");
});

test("routing history is normalized and summarized", () => {
  const history = normalizeRoutingHistory([
    { difficulty: "standard", outcome: "approved", workerName: "Worker", resolvedModelVerified: true },
    { difficulty: "complex", outcome: "needs_revision", workerName: "Worker", resolvedModelVerified: false },
  ]);
  assert.equal(history.length, 2);
  const summary = summarizeRoutingHistory(history);
  assert.equal(summary.total, 2);
  assert.equal(summary.approved, 1);
  assert.equal(summary.needs_revision, 1);
  assert.equal(summary.resolvedModelVerified, 1);
});

test("agent domain fallback uses no filename-prefix inference", () => {
  assert.equal(getAgentDomain("CodeNextJsSpecialist"), "Miscellaneous");
  assert.equal(getAgentDomain("InfraKubernetesEngineer"), "Miscellaneous");
  assert.equal(getAgentDomain("GovGithubAgent"), "Miscellaneous");
  assert.equal(getAgentDomain("BusinessKnowledgeExpert"), "Miscellaneous");
  assert.equal(getAgentDomain("Aro"), "Orchestrator");
  assert.equal(
    getAgentDomain("CustomAgent", "---\ndescription: Specialized Kubernetes infrastructure operations\n---"),
    "Miscellaneous",
  );
});

test("model policy resolves domain, workspace, and system defaults", () => {
  const policy = normalizeModelPolicy({
    system: {
      standard: { id: "system", vendor: "copilot", name: "System" },
    },
    workspaces: {
      "C:\\repo": {
        standard: { id: "workspace", vendor: "copilot", name: "Workspace" },
      },
    },
    domains: {
      Code: {
        standard: { id: "domain", vendor: "copilot", name: "Domain" },
      },
    },
  });

  assert.equal(resolveModelPolicy(policy, {
    domain: "Code",
    difficulty: "standard",
  }).source, "domain");
  assert.equal(resolveModelPolicy(policy, {
    domain: "Gov / Docs",
    workspaceId: "C:\\repo",
    difficulty: "standard",
  }).source, "workspace");
});

test("benchmark candidates only match eligible Copilot models", () => {
  const snapshot = normalizeBenchmarkSnapshot({
    fetchedAt: "2026-12-06T00:00:00Z",
    items: [
      { model_id: "copilot/gpt-strong", name: "GPT Strong", score: 95, rank: 1, task_type: "engineering" },
      { model_id: "copilot/cheap", name: "Cheap Model", score: 70, rank: 2, task_type: "engineering" },
    ],
  });
  const candidates = benchmarkCandidates(
    snapshot,
    [
      { id: "copilot/gpt-strong", name: "GPT Strong", vendor: "copilot" },
      { id: "copilot/other", name: "Other Model", vendor: "copilot" },
    ],
    "engineering",
  );
  assert.equal(candidates[0].id, "copilot/gpt-strong");
  assert.equal(candidates[0].score, 95);
  assert.equal(candidates[1].score, null);
});

test("benchmark candidates normalize common model-family aliases", () => {
  const snapshot = normalizeBenchmarkSnapshot({
    fetchedAt: "2026-12-06T00:00:00Z",
    items: [
      { model_id: "anthropic/claude-sonnet", name: "Claude Sonnet", score: 88, rank: 2, task_type: "engineering" },
      { model_id: "openai/gpt-5-codex", name: "GPT 5 Codex", score: 92, rank: 1, task_type: "engineering" },
    ],
  });
  const candidates = benchmarkCandidates(
    snapshot,
    [
      { id: "claude-fable-5.1", name: "Claude Fable 5.1", vendor: "copilot" },
      { id: "gpt-5.3-codex", name: "GPT-5.3-Codex", vendor: "copilot" },
      { id: "auto", name: "Auto", vendor: "copilot" },
    ],
    "engineering",
  );
  assert.equal(candidates.find((item) => item.id === "claude-fable-5.1").score, 88);
  assert.equal(candidates.find((item) => item.id === "gpt-5.3-codex").score, 92);
  assert.equal(candidates.find((item) => item.id === "auto").score, null);
});

test("Hugging Face cache entries without task metadata are labeled as mixed", () => {
  const snapshot = normalizeBenchmarkSnapshot({
    fetchedAt: "2026-12-06T00:00:00Z",
    items: [
      { model_id: "example/model", name: "Example Model", score: 90, rank: 1, source: "Hugging Face" },
    ],
  });
  assert.equal(snapshot.items[0].taskType, "mixed: SWE-bench / GSM8K");
});

test("benchmark snapshots preserve domain and private eval provenance", () => {
  const snapshot = normalizeBenchmarkSnapshot({
    fetchedAt: "2026-12-06T00:00:00Z",
    items: [
      {
        model_id: "gpt-private",
        name: "GPT Private",
        score: 97,
        domain: "Code",
        task_type: "engineering",
        benchmark_id: "private:Code:complex",
        source: "Private Eval",
      },
    ],
  });
  assert.equal(snapshot.items[0].domain, "Code");
  assert.equal(snapshot.items[0].benchmarkId, "private:Code:complex");
  assert.equal(snapshot.items[0].source, "Private Eval");
});

test("benchmark recommendations vary by difficulty and domain task type", () => {
  assert.equal(benchmarkTaskTypeForDomain("Code"), "engineering");
  assert.equal(benchmarkTaskTypeForDomain("Business"), "strategy-and-ops");
  const snapshot = normalizeBenchmarkSnapshot({
    fetchedAt: "2026-12-06T00:00:00Z",
    items: [
      { model_id: "gpt-small", name: "GPT Small", score: 70, rank: 3, task_type: "engineering" },
      { model_id: "gpt-medium", name: "GPT Medium", score: 85, rank: 2, task_type: "engineering" },
      { model_id: "gpt-large", name: "GPT Large", score: 95, rank: 1, task_type: "engineering" },
      { model_id: "finance-model", name: "Finance Model", score: 80, rank: 1, task_type: "strategy-and-ops" },
    ],
  });
  const models = [
    { id: "gpt-small", name: "GPT Small", vendor: "copilot" },
    { id: "gpt-medium", name: "GPT Medium", vendor: "copilot" },
    { id: "gpt-large", name: "GPT Large", vendor: "copilot" },
  ];
  assert.equal(benchmarkRecommendation(snapshot, models, "Code", "easy").id, "gpt-small");
  assert.equal(benchmarkRecommendation(snapshot, models, "Code", "standard").id, "gpt-medium");
  assert.equal(benchmarkRecommendation(snapshot, models, "Code", "complex").id, "gpt-large");
});

test("adaptive recommendations require verified exact context before overriding benchmarks", () => {
  const models = [
    { id: "gpt-small", name: "GPT Small", vendor: "copilot" },
    { id: "gpt-large", name: "GPT Large", vendor: "copilot" },
  ];
  const insufficient = adaptiveModelRecommendation({
    history: [
      { domain: "Code", difficulty: "complex", requestedModelId: "gpt-small", outcome: "approved" },
    ],
    eligibleModels: models,
    domain: "Code",
    difficulty: "complex",
    benchmarkFallback: models[1],
  });
  assert.equal(insufficient.mode, "benchmark");
  assert.equal(insufficient.recommended.id, "gpt-large");

  const learned = adaptiveModelRecommendation({
    history: [
      { domain: "Code", difficulty: "complex", requestedModelId: "gpt-small", requestedModelVerifiedId: "gpt-small", outcome: "approved" },
      { domain: "Code", difficulty: "complex", requestedModelId: "gpt-small", requestedModelVerifiedId: "gpt-small", outcome: "approved" },
      { domain: "Code", difficulty: "complex", requestedModelId: "gpt-large", requestedModelVerifiedId: "gpt-large", outcome: "rejected" },
    ],
    eligibleModels: models,
    domain: "Code",
    difficulty: "complex",
    benchmarkFallback: models[1],
  });
  assert.equal(learned.mode, "learned");
  assert.equal(learned.recommended.id, "gpt-small");
  assert.equal(learned.exactSamples, 2);
});

test("equivalent verified quality prefers lower input cost", () => {
  const models = [
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", vendor: "copilot" },
    { id: "mai-code-2", name: "MAI Code 2", vendor: "copilot" },
  ];
  const history = [
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "claude-opus-5-5", outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "claude-opus-5-5", outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "mai-code-2", outcome: "approved" },
    { domain: "Code", difficulty: "standard", requestedModelVerifiedId: "mai-code-2", outcome: "approved" },
  ];
  const result = adaptiveModelRecommendation({
    history,
    eligibleModels: models,
    domain: "Code",
    difficulty: "standard",
    benchmarkFallback: null,
  });
  assert.equal(result.mode, "learned");
  assert.equal(result.recommended.id, "mai-code-2");
  assert.equal(getModelInputCost(models[0]), 4);
  assert.equal(getModelInputCost(models[1]), 0.5);
});

test("domain routing matrix supplies all complexity tiers", () => {
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX.Code.easy, "MAI Code 2 Flash");
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX.Code.standard, "MAI Code 2");
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX.Code.complex, "Claude Opus 5.5");
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX.Finance.easy, "MAI Code 2 Flash");
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX.Legal.complex, "Gemini 4 Neon");
  assert.equal(DOMAIN_MODEL_ROUTING_MATRIX["Customer Support"].standard, "Claude Haiku 5.5");
  const models = [
    { id: "mai-code-2-flash", name: "MAI Code 2 Flash", vendor: "copilot" },
    { id: "mai-code-2", name: "MAI Code 2", vendor: "copilot" },
    { id: "claude-opus-5-5", name: "Claude Opus 5.5", vendor: "copilot" },
  ];
  assert.equal(resolveInitialModelAssignment("Code", "easy", models).id, "mai-code-2-flash");
  assert.equal(resolveInitialModelAssignment("Code", "standard", models).id, "mai-code-2");
  assert.equal(resolveInitialModelAssignment("Code", "complex", models).id, "claude-opus-5-5");
});

test("agent ids and names are derived from contributed agent files", () => {
  assert.equal(getAgentId("./agents/CodeGeneralist.agent.md"), "CodeGeneralist");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.agent.md"), "test");
  assert.equal(getAgentId("C:\\Users\\Steeve\\.copilot\\agents\\test.md"), "test");
  assert.equal(getAgentDisplayName("CodeGeneralist", "CodeGeneralist"), "CodeGeneralist");
  assert.equal(getAgentDisplayName("Code Next.js Specialist", "CodeNextJsSpecialist"), "Code Next.js Specialist");
  assert.equal(getAgentDisplayName("Aro", "Aro"), "Aro");
  assert.equal(
    parseAgentName("---\nname: \"Code Generalist\"\n---\nInstructions", "fallback"),
    "Code Generalist",
  );
  assert.equal(parseAgentName("No frontmatter", "fallback"), "fallback");
});

test("agents are grouped by domain with Aro kept separate", () => {
  const agent = (id, name, domain) => ({ id, name, domain, enabled: true });
  const groups = groupAgentsByDomain([
    agent("Aro", "Aro", "Orchestrator"),
    agent("CodeGeneralist", "Code Generalist", "Code"),
    agent("InfraKubernetesEngineer", "Kubernetes Engineer", "Infra"),
  ]);

  assert.deepEqual(groups.orchestrator.map((item) => item.id), ["Aro"]);
  const code = groups.domains.find((group) => group.name === "Code");
  const infra = groups.domains.find((group) => group.name === "Infra");
  assert.deepEqual(code.members.map((item) => item.id), ["CodeGeneralist"]);
  assert.deepEqual(infra.members.map((item) => item.id), ["InfraKubernetesEngineer"]);
  assert.equal(groups.domains.some((group) => group.name === "Business"), false);
  assert.equal(getDisabledContextKey("Aro"), "aroMgmt.agentDisabled.Aro");
});

test("agents are grouped by provider with stable provider names", () => {
  const groups = groupAgentsByProvider([
    { id: "Aro", name: "Aro", provider: "Aro" },
    { id: "CodeGeneralist", name: "Code Generalist", provider: "Aro" },
    { id: "WorkspaceAgent", name: "Workspace Agent", provenance: "Workspace agent" },
    { id: "UserAgent", name: "User Agent", provenance: "User agent" },
  ]);

  assert.deepEqual(groups.map((group) => group.name), ["Aro", "User", "Workspace"]);
  assert.deepEqual(groups[0].members.map((item) => item.id), ["Aro", "CodeGeneralist"]);
  assert.deepEqual(groups[1].members.map((item) => item.id), ["UserAgent"]);
  assert.deepEqual(groups[2].members.map((item) => item.id), ["WorkspaceAgent"]);
});

test("getAgents keeps Aro enabled and assigns domains", () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), "aro-mgmt-"));
  try {
    fs.mkdirSync(path.join(dir, "agents"));
    fs.writeFileSync(path.join(dir, "agents", "Aro.agent.md"), "---\nname: Aro\n---\n");
    fs.writeFileSync(
      path.join(dir, "agents", "CodeGeneralist.agent.md"),
      "---\nname: Code Generalist\n---\n",
    );
    const vscode = {
      extensions: {
        getExtension: () => ({
          extensionPath: dir,
          packageJSON: {
            contributes: {
              chatAgents: [
                { path: "./agents/Aro.agent.md" },
                { path: "./agents/CodeGeneralist.agent.md" },
              ],
            },
          },
        }),
      },
    };

    const agents = getAgents(vscode, ["Aro", "CodeGeneralist"]);
    const aro = agents.find((agent) => agent.id === "Aro");
    const code = agents.find((agent) => agent.id === "CodeGeneralist");
    assert.equal(aro.enabled, true);
    assert.equal(aro.domain, "Orchestrator");
    assert.equal(code.enabled, false);
    assert.equal(code.domain, "Miscellaneous");
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
