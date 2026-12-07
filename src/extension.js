const vscode = require("vscode");
const fs = require("node:fs");
const { collectDiagnostics } = require("./diagnostics");
const {
  AGENT_EXTENSION_ID,
  MANAGEMENT_EXTENSION_ID,
  migrateAgentIds,
  migrateAgentCatalog,
  DISABLED_AGENTS_KEY,
  getAgentId,
  getAgents,
  getDisabledContextKey,
  groupAgentsByDomain,
  groupAgentsByProvider,
  isAlwaysEnabled,
  MODEL_POLICY_KEY,
  WORKSPACE_MODEL_POLICY_KEY,
  AGENT_CATALOG_KEY,
  AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
  AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
  BENCHMARK_CACHE_KEY,
  OPENROUTER_API_KEY_SECRET,
  HUGGINGFACE_API_KEY_SECRET,
  ARTIFICIAL_ANALYSIS_API_KEY_SECRET,
  BENCHMARK_SOURCE_CONFIG_KEY,
  ROUTING_HISTORY_KEY,
  PRIVATE_EVAL_KEY,
  BENCHMARK_SOURCES,
  normalizeModelPolicy,
  normalizeDifficultyMap,
  resolveModelPolicy,
  benchmarkCandidates,
  normalizeValsLeaderboardHtml,
  normalizeBenchmarkSnapshot,
  benchmarkTaskTypeForDomain,
  benchmarkRecommendation: recommendBenchmarkModel,
  adaptiveModelRecommendation,
  getModelInputCost,
  DOMAIN_MODEL_ROUTING_MATRIX,
  resolveInitialModelAssignment,
  normalizeBenchmarkSourceConfig,
  summarizeRoutingHistory,
  normalizeRoutingHistory,
  normalizeRoutingRecord,
} = require("./agentManager");

async function activate(context) {
  const output = vscode.window.createOutputChannel("Aro Management");
  const treeChanges = new vscode.EventEmitter();
  let modelSettingsState = null;
  let agentCatalogState = null;
  let benchmarkCacheState = null;
  let modelLearningState = null;
  const benchmarkApiKeyStatus = {
    openrouter: false,
    "artificial-analysis": false,
    huggingface: false,
    "swe-bench": true,
  };
  const agentExtension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  const managementExtension = vscode.extensions.getExtension(MANAGEMENT_EXTENSION_ID);
  const storedDisabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
  const disabledAgents = migrateAgentIds(storedDisabledAgents);
  if (JSON.stringify(disabledAgents) !== JSON.stringify(storedDisabledAgents)) {
    await context.globalState.update(DISABLED_AGENTS_KEY, disabledAgents);
  }
  const storedAgentCatalog = context.globalState.get(AGENT_CATALOG_KEY, {});
  const migratedAgentCatalog = migrateAgentCatalog(storedAgentCatalog);
  if (migratedAgentCatalog !== storedAgentCatalog) {
    await context.globalState.update(AGENT_CATALOG_KEY, migratedAgentCatalog);
  }

  if (agentExtension) {
    let agents = [];
    try {
      agents = applyAgentCatalog(getAgents(vscode, disabledAgents));
    } catch {
      agents = [
        ...(managementExtension?.packageJSON?.contributes?.chatAgents ?? []),
        ...(agentExtension?.packageJSON?.contributes?.chatAgents ?? []),
      ].map((agent) => ({
        id: getAgentId(agent.path),
      }));
    }
    for (const agent of agents) {
      if (agent.manageable === false) continue;
      await vscode.commands.executeCommand(
        "setContext",
        getDisabledContextKey(agent.id),
        !isAlwaysEnabled(agent.id) && disabledAgents.includes(agent.id),
      );
    }
  }

  benchmarkApiKeyStatus.openrouter = Boolean(
    await context.secrets.get(OPENROUTER_API_KEY_SECRET),
  );
  benchmarkApiKeyStatus.huggingface = Boolean(
    await context.secrets.get(HUGGINGFACE_API_KEY_SECRET),
  );
  benchmarkApiKeyStatus["artificial-analysis"] = Boolean(
    await context.secrets.get(ARTIFICIAL_ANALYSIS_API_KEY_SECRET),
  );
  const sourceConfig = getBenchmarkSourceConfig();
  for (const sourceId of ["openrouter", "artificial-analysis"]) {
    if (!benchmarkApiKeyStatus[sourceId] && sourceConfig[sourceId]?.enabled) {
      sourceConfig[sourceId].enabled = false;
    }
  }
  await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, sourceConfig);

  function refreshDiagnostics(showOutput = true) {
    const text = collectDiagnostics(vscode);
    output.clear();
    output.append(text);
    if (showOutput) {
      output.show(true);
    }
    return text;
  }

  async function setAgentEnabled(agentId, enabled) {
    const disabled = new Set(context.globalState.get(DISABLED_AGENTS_KEY, []));
    if (enabled) {
      disabled.delete(agentId);
    } else {
      disabled.add(agentId);
    }
    await context.globalState.update(DISABLED_AGENTS_KEY, [...disabled].sort());
    await vscode.commands.executeCommand(
      "setContext",
      getDisabledContextKey(agentId),
      !enabled,
    );
    treeChanges.fire();
  }

  function getModelPolicy() {
    const globalPolicy = normalizeModelPolicy(
      context.globalState.get(MODEL_POLICY_KEY),
    );
    const workspaceKey = getWorkspaceKey();
    const workspacePolicies = context.workspaceState.get(
      WORKSPACE_MODEL_POLICY_KEY,
      {},
    );
    const workspacePolicy = normalizeDifficultyMap(
      workspacePolicies?.[workspaceKey],
    );
    return {
      system: globalPolicy.system,
      domains: globalPolicy.domains,
      workspaces: workspacePolicy
        ? { [workspaceKey]: workspacePolicy }
        : {},
    };
  }

  function getAgentCatalog() {
    const catalog = context.globalState.get(AGENT_CATALOG_KEY, {});
    return catalog && typeof catalog === "object" ? catalog : {};
  }

  async function classifyAgentsWithLanguageModel(agentTargets, modelId, customPrompt = "") {
    if (!Array.isArray(agentTargets) || agentTargets.length === 0) {
      throw new Error("No agents selected for classification.");
    }
    const models = await vscode.lm.selectChatModels();
    const model = models.find((item) => item.id === modelId) ?? models[0];
    if (!model) {
      throw new Error("No language model is available.");
    }

    const inventory = agentTargets.map((agent) => ({
      id: agent.id,
      name: agent.name,
      domain: agent.domain,
      description: readAgentSourceDescription(agent.source),
      provenance: agent.provenance,
    }));
    const catalog = getAgentCatalog();
    const defaultInstructions = [
      "Classify these VS Code agents into concise human-readable domains.",
      "Use stable domains such as Orchestrator, Code, Infra, Gov, Business, General, or a specific domain only when clearly justified.",
      "Return a JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Domain","description":"Short evidence summary","source":"Aro"}]}',
      "Do not include markdown, comments, or agents not in the inventory.",
      "Preserve the agent id exactly.",
    ].join("\n");
    const prompt = [
      typeof customPrompt === "string" && customPrompt.trim()
        ? customPrompt.trim()
        : defaultInstructions,
      "Output requirements: return only a valid JSON object with exactly this shape:",
      '{"entries":[{"id":"agent-id","domain":"Domain","description":"Short evidence summary","source":"Aro"}]}',
      "Preserve each agent id exactly and do not include agents outside the inventory.",
      JSON.stringify({ inventory, existingCatalog: catalog }, null, 2),
    ].join("\n\n");

    const cancellation = new vscode.CancellationTokenSource();
    let text = "";
    try {
      const response = await model.sendRequest(
        [vscode.LanguageModelChatMessage.User(prompt)],
        {},
        cancellation.token,
      );
      for await (const chunk of response.text) {
        text += typeof chunk === "string" ? chunk : chunk.value ?? "";
      }
    } finally {
      cancellation.dispose();
    }
    const jsonStart = text.indexOf("{");
    const jsonEnd = text.lastIndexOf("}");
    if (jsonStart < 0 || jsonEnd < jsonStart) {
      throw new Error("Classifier returned no JSON result.");
    }
    const parsed = JSON.parse(text.slice(jsonStart, jsonEnd + 1));
    if (!parsed || !Array.isArray(parsed.entries)) {
      throw new Error("Classifier returned an invalid response.");
    }
    const allowedIds = new Set(inventory.map((agent) => agent.id));
    return parsed.entries
      .filter((entry) =>
        entry
        && typeof entry.id === "string"
        && allowedIds.has(entry.id)
        && typeof entry.domain === "string"
        && entry.domain.trim(),
      )
      .map((entry) => ({
        id: entry.id,
        domain: entry.domain.trim(),
        description: typeof entry.description === "string" ? entry.description : "",
        source: "Aro",
      }));
  }

  function readAgentSourceDescription(source) {
    if (typeof source !== "string") return "";
    const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
    return frontmatter
      .match(/^description:\s*(.*)$/m)?.[1]
      ?.replace(/^["']|["']$/g, "")
      .trim() ?? "";
  }

  function getBenchmarkCache() {
    const snapshot = context.globalState.get(BENCHMARK_CACHE_KEY, {
      fetchedAt: null,
      items: [],
    });
    const normalized = normalizeBenchmarkSnapshot(snapshot);
    const privateEval = context.globalState.get(PRIVATE_EVAL_KEY, []);
    const privateEvalCount = Array.isArray(privateEval) ? privateEval.length : 0;
    if (Array.isArray(privateEval)) {
      normalized.items.push(...privateEval
        .filter((entry) => entry && typeof entry.modelId === "string")
        .map((entry) => ({
          modelId: entry.modelId,
          name: entry.name || entry.modelId,
          score: Number.isFinite(Number(entry.score)) ? Number(entry.score) : null,
          rank: null,
          taskType: typeof entry.taskType === "string" ? entry.taskType : "",
          domain: typeof entry.domain === "string" ? entry.domain : "",
          benchmarkId: typeof entry.benchmarkId === "string" ? entry.benchmarkId : "",
          source: "Private Eval",
        })),
      );
    }
    return normalized;
  }

  function getBenchmarkSourceConfig() {
    return normalizeBenchmarkSourceConfig(
      context.globalState.get(BENCHMARK_SOURCE_CONFIG_KEY, {}),
    );
  }

  async function configureBenchmarkSource(sourceId) {
    if (typeof sourceId === "object" && sourceId) {
      sourceId = sourceId.benchmarkSourceId
        ?? sourceId.label?.toString().toLowerCase();
    }
    if (sourceId === "hugging face") sourceId = "huggingface";
    const sourceConfig = getBenchmarkSourceConfig();
    const builtIn = BENCHMARK_SOURCES.find((item) => item.id === sourceId);
    const source = builtIn ? { ...builtIn, ...sourceConfig[sourceId] } : null;
    if (!source) throw new Error("Unknown benchmark source.");
    if (source.auth === "none") {
      const picked = await vscode.window.showQuickPick([
        ...(source.docsUrl
          ? [{ label: "Open source documentation", description: source.docsUrl, value: "open-docs" }]
          : []),
        { label: "Close", value: "close" },
      ], { placeHolder: `${source.name} information` });
      if (picked?.value === "open-docs") {
        await vscode.env.openExternal(vscode.Uri.parse(source.docsUrl));
      }
      return;
    }
    const secretKey = source.id === "openrouter"
      ? OPENROUTER_API_KEY_SECRET
      : source.id === "artificial-analysis"
        ? ARTIFICIAL_ANALYSIS_API_KEY_SECRET
        : HUGGINGFACE_API_KEY_SECRET;
    const existingKey = await context.secrets.get(secretKey);
    const picked = await vscode.window.showQuickPick([
      ...(source.keyUrl
        ? [{
          label: "Get or manage API key",
          description: source.keyUrl,
          value: "open-key-page",
        }]
        : []),
      {
        label: "Configure API key",
        value: "configure-key",
      },
      ...(existingKey ? [{ label: "Clear API key", value: "clear-key" }] : []),
    ], { placeHolder: `${source.name} API key` });
    if (!picked) return;
    if (picked.value === "open-key-page") {
      await vscode.env.openExternal(vscode.Uri.parse(source.keyUrl));
      const configure = await vscode.window.showQuickPick(
        [{ label: "Configure API key", value: "configure-key" }],
        { placeHolder: `${source.name} API key` },
      );
      if (configure?.value !== "configure-key") return;
    } else if (picked.value !== "configure-key" && picked.value !== "clear-key") {
      return;
    }
    if (picked.value === "clear-key") {
      await context.secrets.delete(secretKey);
      benchmarkApiKeyStatus[sourceId] = false;
      if (sourceId === "openrouter" || sourceId === "artificial-analysis") {
        const updatedConfig = getBenchmarkSourceConfig();
        updatedConfig[sourceId].enabled = false;
        await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, updatedConfig);
      }
      treeChanges.fire();
      void vscode.window.showInformationMessage(`${source.name} API key cleared.`);
      return;
    }
    const apiKey = await vscode.window.showInputBox({
      prompt: `Enter the ${source.name} API key`,
      password: true,
    });
    if (apiKey === undefined) return;
    if (!apiKey.trim()) {
      await context.secrets.delete(secretKey);
      benchmarkApiKeyStatus[sourceId] = false;
      if (sourceId === "openrouter" || sourceId === "artificial-analysis") {
        const updatedConfig = getBenchmarkSourceConfig();
        updatedConfig[sourceId].enabled = false;
        await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, updatedConfig);
      }
    } else {
      await context.secrets.store(secretKey, apiKey.trim());
      benchmarkApiKeyStatus[sourceId] = true;
    }
    treeChanges.fire();
    void vscode.window.showInformationMessage(`${source.name} API key saved.`);
  }

  async function toggleBenchmarkSource(sourceId, enabled) {
    const sourceDefinition = BENCHMARK_SOURCES.find((source) => source.id === sourceId);
    if (!sourceDefinition || sourceDefinition.refreshable === false) return;
    if (["openrouter", "artificial-analysis"].includes(sourceId) && enabled) {
      const secretKey = sourceId === "openrouter"
        ? OPENROUTER_API_KEY_SECRET
        : ARTIFICIAL_ANALYSIS_API_KEY_SECRET;
      const apiKey = await context.secrets.get(secretKey);
      if (!apiKey) {
        benchmarkApiKeyStatus[sourceId] = false;
        const sourceName = BENCHMARK_SOURCES.find((source) => source.id === sourceId)?.name;
        void vscode.window.showWarningMessage(
          `Configure an ${sourceName} API key before enabling this source.`,
        );
        return;
      }
      benchmarkApiKeyStatus[sourceId] = true;
    }
    const config = getBenchmarkSourceConfig();
    for (const source of BENCHMARK_SOURCES) {
      config[source.id].enabled = source.id === sourceId && enabled;
    }
    await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, config);
    treeChanges.fire();
  }

  async function refreshOpenRouterBenchmarks() {
    const sourceConfig = getBenchmarkSourceConfig();
    const enabledSources = BENCHMARK_SOURCES.filter(
      (source) => source.refreshable && sourceConfig[source.id]?.enabled,
    );
    if (enabledSources.length === 0) {
      return {
        ok: false,
        reason: "no-enabled-source",
        message: "Enable at least one benchmark source.",
      };
    }

    const fetchedAt = new Date().toISOString();
    const normalizedItems = [];
    const sourceResults = {};

    for (const source of enabledSources) {
      try {
        let items = [];
        if (source.id === "openrouter") {
          const apiKey = await context.secrets.get(OPENROUTER_API_KEY_SECRET);
          if (!apiKey) throw new Error("OpenRouter API key is not configured.");
          const response = await fetch("https://openrouter.ai/api/v1/benchmarks", {
            headers: { Authorization: `Bearer ${apiKey}`, Accept: "application/json" },
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
          const body = await response.json();
          items = (Array.isArray(body?.items) ? body.items : body?.data ?? [])
            .map((item) => ({
              ...item,
              source: "OpenRouter",
            }));
        } else if (source.id === "artificial-analysis") {
          const apiKey = await context.secrets.get(ARTIFICIAL_ANALYSIS_API_KEY_SECRET);
          if (!apiKey) throw new Error("Artificial Analysis API key is not configured.");
          const response = await fetch("https://artificialanalysis.ai/api/v2/language/models", {
            headers: { "x-api-key": apiKey, Accept: "application/json" },
          });
          if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
          const body = await response.json();
          const models = Array.isArray(body?.data) ? body.data : body?.models ?? [];
          const domainFields = [
            ["engineering_index", "engineering", "Engineering"],
            ["finance_and_accounting_index", "finance-and-accounting", "Finance and Accounting"],
            ["strategy_and_ops_index", "strategy-and-ops", "Strategy and Operations"],
            ["legal_index", "legal", "Legal"],
            ["healthcare_index", "healthcare-and-medical", "Healthcare"],
            ["economics_index", "economics", "Economics"],
            ["cyber_index", "cyber", "Cyber"],
            ["coding_index", "engineering", "Engineering"],
            ["intelligence_index", "intelligence", "Intelligence"],
          ];
          for (const item of models) {
            const modelId = item.slug ?? item.id ?? item.model_id;
            const name = item.name ?? item.model_name ?? item.slug;
            const overallScore = Number(item.score ?? item.overall_index);
            for (const [field, taskType, domain] of domainFields) {
              const score = Number(item[field]);
              if (!Number.isFinite(score)) continue;
              items.push({
                model_id: modelId,
                name,
                score,
                rank: item.rank,
                task_type: taskType,
                domain,
                benchmark_id: item.slug ?? item.id ?? modelId,
                source: "Artificial Analysis",
              });
            }
            if (items.filter((record) => record.model_id === modelId).length === 0
              && (Number.isFinite(overallScore) || Number.isFinite(Number(item.rank)))) {
              items.push({
                model_id: modelId,
                name,
                score: overallScore,
                rank: item.rank,
                task_type: "intelligence",
                domain: "General",
                benchmark_id: modelId,
                source: "Artificial Analysis",
              });
            }
          }
        } else if (source.id === "vals-ai") {
          const benchmarkPages = [
            { id: "vals_index", domain: "General", taskType: "intelligence" },
            { id: "vals_index_v2", domain: "General", taskType: "intelligence" },
            { id: "finance_index", domain: "Finance", taskType: "finance-and-accounting" },
            { id: "legal_index", domain: "Legal", taskType: "legal" },
            { id: "science_index", domain: "Economics", taskType: "economics" },
            { id: "medcode", domain: "Healthcare", taskType: "healthcare-and-medical" },
            { id: "medscribe", domain: "Healthcare", taskType: "healthcare-and-medical" },
            { id: "legal_bench", domain: "Legal", taskType: "legal" },
            { id: "fabv2-1", domain: "Finance", taskType: "finance-and-accounting" },
            { id: "terminal-bench-4", domain: "Engineering", taskType: "engineering" },
            { id: "programbench", domain: "Engineering", taskType: "engineering" },
          ];
          for (const benchmark of benchmarkPages) {
            const response = await fetch(
              `https://www.vals.ai/benchmarks/${benchmark.id}`,
              { headers: { Accept: "text/html" } },
            );
            if (!response.ok) continue;
            const html = await response.text();
            items.push(...normalizeValsLeaderboardHtml(html, benchmark));
          }
        } else if (source.id === "huggingface") {
          const apiKey = await context.secrets.get(HUGGINGFACE_API_KEY_SECRET);
          const datasetIds = [
            "SWE-bench/SWE-bench_Verified",
            "openai/gsm8k",
          ];
          for (const datasetId of datasetIds) {
            const response = await fetch(
              `https://huggingface.co/api/datasets/${datasetId}/leaderboard`,
              {
                headers: apiKey
                  ? { Authorization: `Bearer ${apiKey}`, Accept: "application/json" }
                  : { Accept: "application/json" },
              },
            );
            if (!response.ok) continue;
            const body = await response.json();
            const rows = Array.isArray(body) ? body : body?.leaderboard ?? body?.rows ?? body?.data ?? [];
            items.push(...rows.map((item) => ({
              model_id: item.model_id ?? item.modelId ?? item.model,
              name: item.model_name ?? item.name ?? item.model_id ?? item.model,
              score: item.value ?? item.score ?? item.value,
              rank: item.rank,
              task_type: datasetId === "SWE-bench/SWE-bench_Verified"
                ? "engineering"
                : datasetId === "openai/gsm8k"
                  ? "intelligence"
                  : "uncategorized",
              source: "Hugging Face",
            })));
          }
        } else if (source.id === "swe-bench") {
          const response = await fetch(
            "https://raw.githubusercontent.com/SWE-bench/swe-bench.github.io/master/data/leaderboards.json",
            { headers: { Accept: "application/json" } },
          );
          if (!response.ok) throw new Error(`HTTP ${response.status}: ${await response.text()}`);
          const body = await response.json();
          const boards = Array.isArray(body) ? body : Object.values(body);
          for (const board of boards) {
            const rows = Array.isArray(board)
              ? board
              : board?.leaderboard ?? board?.models ?? board?.data ?? [];
            if (!Array.isArray(rows)) continue;
            items.push(...rows.map((item) => ({
              model_id: item.model_id ?? item.modelId ?? item.model ?? item.name,
              name: item.model_name ?? item.model ?? item.name,
              score: item.score ?? item.resolved ?? item.value,
              rank: item.rank,
              task_type: "engineering",
              source: "SWE-bench",
            })));
          }
        }

        sourceResults[source.id] = { ok: true, count: items.length };
        sourceConfig[source.id].lastRefresh = fetchedAt;
        sourceConfig[source.id].lastError = null;
        normalizedItems.push(...items);
      } catch (error) {
        const message = error instanceof Error ? error.message : String(error);
        sourceResults[source.id] = { ok: false, count: 0, message };
        sourceConfig[source.id].lastError = message;
      }
    }

    await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, sourceConfig);
    const snapshot = {
      fetchedAt,
      items: normalizedItems,
    };
    await context.globalState.update(BENCHMARK_CACHE_KEY, snapshot);
    treeChanges.fire();
    const successful = Object.values(sourceResults).filter((result) => result.ok).length;
    return {
      ok: successful > 0,
      count: normalizedItems.length,
      sourceResults,
      snapshot,
      reason: successful === 0 ? "all-sources-failed" : undefined,
    };
  }

  function registerBenchmarkTools() {
    return [
      vscode.lm.registerTool("aroGetModelRecommendation", {
        async invoke({ input }) {
          const taskType = typeof input.taskType === "string"
            ? input.taskType
            : "";
          const eligibleModels = await vscode.lm.selectChatModels();
          const limited = Array.isArray(input.eligibleModelIds)
            ? eligibleModels.filter((model) =>
              input.eligibleModelIds.includes(model.id),
            )
            : eligibleModels;
          const candidates = benchmarkCandidates(
            getBenchmarkCache(),
            limited,
            taskType,
          );
          const cache = getBenchmarkCache();
          return {
            difficulty: input.difficulty ?? "standard",
            taskType,
            cacheTimestamp: cache.fetchedAt,
            cacheItemCount: Array.isArray(cache.items) ? cache.items.length : 0,
            candidates,
            status: cache.fetchedAt
              ? "cached-benchmark-data"
              : "benchmark-cache-empty",
          };
        },
      }),
      vscode.lm.registerTool("aroRefreshBenchmarkData", {
        async invoke() {
          return refreshOpenRouterBenchmarks();
        },
      }),
    ];
  }

  function registerRoutingTools() {
    return vscode.lm.registerTool("aroRecordRoutingOutcome", {
      async invoke({ input }) {
        const record = normalizeRoutingRecord({
          ...input,
          timestamp: new Date().toISOString(),
        });
        if (!record) throw new Error("Invalid routing outcome.");
        const current = normalizeRoutingHistory(
          context.workspaceState.get(ROUTING_HISTORY_KEY, []),
        );
        const next = [...current, record].slice(-100);
        await context.workspaceState.update(ROUTING_HISTORY_KEY, next);
        treeChanges.fire();
        return { recorded: true, total: next.length };
      },
    });
  }

  function applyAgentCatalog(agents) {
    const catalog = getAgentCatalog();
    return agents.map((agent) => {
      const entry = catalog[agent.id];
      const provider = agent.manageable === false
        ? (agent.provenance === "Workspace agent" ? "Workspace" : "User")
        : agent.provider || "Other";
      if (!entry || typeof entry.domain !== "string" || !entry.domain.trim()) {
        return {
          ...agent,
          provider,
          domain: agent.domain || "Miscellaneous",
        };
      }
      return {
        ...agent,
        domain: entry.domain.trim(),
        provider,
      };
    });
  }

  function registerAgentCatalogTools() {
    return [
      vscode.lm.registerTool("aroGetAgentCatalog", {
        async invoke() {
          const agents = applyAgentCatalog(
            getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
          );
          const catalog = getAgentCatalog();
          return {
            agents: applyAgentCatalog(agents).map((agent) => ({
              id: agent.id,
              name: agent.name,
              domain: agent.domain,
              description: agent.source?.match(/^---[\s\S]*?description:\s*(.+)$/m)?.[1]?.trim() ?? "",
              catalogEntry: catalog[agent.id] ?? null,
            })),
          };
        },
      }),
      vscode.lm.registerTool("aroUpdateAgentCatalog", {
        async invoke({ input }) {
          if (!Array.isArray(input.entries)) throw new Error("Invalid catalog entries.");
          const next = { ...getAgentCatalog() };
          for (const entry of input.entries) {
            if (!entry || typeof entry.id !== "string" || !entry.id) continue;
            if (typeof entry.domain !== "string" || !entry.domain.trim()) continue;
            next[entry.id] = {
              domain: entry.domain.trim(),
              description: typeof entry.description === "string" ? entry.description : "",
              source: typeof entry.source === "string" ? entry.source : "Aro",
            };
          }
          await context.globalState.update(AGENT_CATALOG_KEY, next);
          treeChanges.fire();
          return { updated: Object.keys(next).length };
        },
      }),
    ];
  }

  function getWorkspaceKey() {
    const folders = vscode.workspace.workspaceFolders ?? [];
    if (folders.length === 1) return folders[0].uri.fsPath;
    if (folders.length > 1) {
      return folders.map((folder) => folder.uri.fsPath).sort().join("|");
    }
    return "single-workspace";
  }

  function registerModelPolicyTool() {
    return vscode.lm.registerTool("aroGetModelPolicy", {
      prepareInvocation({ input }) {
        return {
          invocationMessage: `Reading model policy for ${input.domain ?? "system"} / ${input.difficulty}`,
        };
      },
      async invoke({ input }) {
        if (!["easy", "standard", "complex"].includes(input.difficulty)) {
          throw new Error("Invalid difficulty.");
        }
        let resolved = resolveModelPolicy(getModelPolicy(), {
          ...input,
          workspaceId: getWorkspaceKey(),
        });
        let available = [];
        try {
          available = await vscode.lm.selectChatModels();
        } catch {
          available = [];
        }
        const adaptive = adaptiveModelRecommendation({
          history: normalizeRoutingHistory(
            context.workspaceState.get(ROUTING_HISTORY_KEY, []),
          ),
          snapshot: getBenchmarkCache(),
          eligibleModels: available,
          domain: typeof input.domain === "string" ? input.domain : "General",
          difficulty: input.difficulty,
          benchmarkFallback: null,
        });
        if (adaptive.mode === "learned" && adaptive.recommended) {
          resolved = {
            source: "adaptive",
            difficulty: input.difficulty,
            id: adaptive.recommended.id,
            vendor: adaptive.recommended.vendor,
            name: adaptive.recommended.name,
            configured: true,
          };
        }
        if (!resolved || resolved.source === "none") {
          return {
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
            learningMode: adaptive.mode,
            exactSamples: adaptive.exactSamples,
            pooledSamples: adaptive.pooledSamples,
          };
        }
        const match = available.find((model) =>
          model.id === resolved.id && model.vendor === resolved.vendor,
        );
        return {
          difficulty: input.difficulty,
          source: resolved.source,
          configured: true,
          eligible: Boolean(match),
          modelId: resolved.id,
          vendor: resolved.vendor,
          modelName: resolved.name,
          modelArgument: match
            ? `${resolved.vendor}/${resolved.id}`
            : undefined,
          learningMode: adaptive.mode,
          exactSamples: adaptive.exactSamples,
          pooledSamples: adaptive.pooledSamples,
          learningScore: adaptive.score,
        };
      },
    });
  }

  function escapeHtml(value) {
    return String(value)
      .replaceAll("&", "&amp;")
      .replaceAll("<", "&lt;")
      .replaceAll(">", "&gt;")
      .replaceAll('"', "&quot;");
  }

  async function openBenchmarkCache() {
    if (benchmarkCacheState?.panel) {
      benchmarkCacheState.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.benchmarkCache",
      "Aro Benchmark Cache",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let availableModels = [];
    const filters = {
      search: "",
      source: "all",
      taskType: "all",
      domain: "all",
      availability: "all",
    };

    function canonicalModelName(value) {
      return String(value ?? "")
        .toLowerCase()
        .replace(/[_./]/g, "-")
        .replace(/[^a-z0-9]+/g, "-")
        .replace(/^-|-$/g, "");
    }

    function isAvailableInHarness(item) {
      const benchmarkNames = [
        canonicalModelName(item.modelId),
        canonicalModelName(item.name),
      ].filter(Boolean);
      const benchmarkFamilies = benchmarkNames.flatMap((name) => {
        const families = [];
        if (name.includes("claude")) families.push("claude");
        if (name.includes("gpt") || name.includes("codex")) families.push("gpt", "codex");
        if (name.includes("llama")) families.push("llama");
        if (name.includes("deepseek")) families.push("deepseek");
        if (name.includes("qwen")) families.push("qwen");
        if (name.includes("mistral")) families.push("mistral");
        if (name.includes("gemini")) families.push("gemini");
        if (name.includes("mai")) families.push("mai");
        return families;
      });
      return availableModels.some((model) => {
        const modelNames = [
          canonicalModelName(model.id),
          canonicalModelName(model.name),
        ].filter(Boolean);
        const modelFamilies = modelNames.flatMap((name) => {
          const families = [];
          if (name.includes("claude")) families.push("claude");
          if (name.includes("gpt") || name.includes("codex")) families.push("gpt", "codex");
          if (name.includes("llama")) families.push("llama");
          if (name.includes("deepseek")) families.push("deepseek");
          if (name.includes("qwen")) families.push("qwen");
          if (name.includes("mistral")) families.push("mistral");
          if (name.includes("gemini")) families.push("gemini");
          if (name.includes("mai")) families.push("mai");
          return families;
        });
        return benchmarkNames.some((benchmarkName) =>
          modelNames.some((modelName) =>
            benchmarkName === modelName
            || benchmarkName.includes(modelName)
            || modelName.includes(benchmarkName),
          ),
        ) || benchmarkFamilies.some((family) => modelFamilies.includes(family));
      });
    }

    function render() {
      const cache = normalizeBenchmarkSnapshot(getBenchmarkCache());
      const sourceCounts = {};
      const taskCounts = {};
      const domainCounts = {};
      for (const item of cache.items) {
        const source = item.source || "Unknown";
        const taskType = item.taskType || "Unknown";
        const domain = item.domain || "General";
        sourceCounts[source] = (sourceCounts[source] ?? 0) + 1;
        taskCounts[taskType] = (taskCounts[taskType] ?? 0) + 1;
        domainCounts[domain] = (domainCounts[domain] ?? 0) + 1;
      }
      const visibleItems = cache.items.filter((item) => {
        const search = filters.search.trim().toLowerCase();
        if (search) {
          const haystack = [
            item.name,
            item.modelId,
            item.source,
            item.taskType,
          ].filter(Boolean).join(" ").toLowerCase();
          if (!haystack.includes(search)) return false;
        }
        if (filters.source !== "all" && (item.source || "Unknown") !== filters.source) return false;
        if (filters.taskType !== "all" && (item.taskType || "Unknown") !== filters.taskType) return false;
        if (filters.domain !== "all" && (item.domain || "General") !== filters.domain) return false;
        if (filters.availability !== "all") {
          const available = isAvailableInHarness(item);
          if (filters.availability === "available" && !available) return false;
          if (filters.availability === "unavailable" && available) return false;
        }
        return true;
      });
      const availableCount = cache.items.filter(isAvailableInHarness).length;
      const sourceOptions = [...new Set(cache.items.map((item) => item.source || "Unknown"))]
        .sort((left, right) => left.localeCompare(right))
        .map((source) =>
          `<option value="${escapeHtml(source)}" ${filters.source === source ? "selected" : ""}>${escapeHtml(source)}</option>`,
        )
        .join("");
      const taskOptions = [...new Set(cache.items.map((item) => item.taskType || "Unknown"))]
        .sort((left, right) => left.localeCompare(right))
        .map((taskType) =>
          `<option value="${escapeHtml(taskType)}" ${filters.taskType === taskType ? "selected" : ""}>${escapeHtml(taskType)}</option>`,
        )
        .join("");
      const domainOptions = [...new Set(cache.items.map((item) => item.domain || "General"))]
        .sort((left, right) => left.localeCompare(right))
        .map((domain) =>
          `<option value="${escapeHtml(domain)}" ${filters.domain === domain ? "selected" : ""}>${escapeHtml(domain)}</option>`,
        )
        .join("");
      const privateEval = context.globalState.get(PRIVATE_EVAL_KEY, []);
      const privateEvalCount = Array.isArray(privateEval) ? privateEval.length : 0;
      const modelOptions = availableModels
        .slice()
        .sort((left, right) => `${left.name ?? left.id}`.localeCompare(right.name ?? right.id))
        .map((model) =>
          `<option value="${escapeHtml(model.id)}">${escapeHtml(model.name ?? model.id)} (${escapeHtml(model.vendor)})</option>`,
        )
        .join("");
      const rows = visibleItems
        .slice()
        .sort((left, right) =>
          (right.score ?? -1) - (left.score ?? -1)
          || (left.rank ?? Number.MAX_SAFE_INTEGER)
          - (right.rank ?? Number.MAX_SAFE_INTEGER)
          || (left.name || left.modelId).localeCompare(right.name || right.modelId),
        )
        .map((item) => `
          <tr
            data-search="${escapeHtml([item.name, item.modelId, item.source, item.taskType, item.domain].filter(Boolean).join(" ").toLowerCase())}"
            data-source="${escapeHtml(item.source || "Unknown")}"
            data-task="${escapeHtml(item.taskType || "Unknown")}"
            data-domain="${escapeHtml(item.domain || "General")}"
            data-available="${isAvailableInHarness(item) ? "true" : "false"}">
            <td><strong>${escapeHtml(item.name || item.modelId || "Unknown")}</strong><div class="cache-id">${escapeHtml(item.modelId)}</div></td>
            <td>${item.rank !== null ? escapeHtml(String(item.rank)) : "N/A"}</td>
            <td>${item.score !== null ? escapeHtml(String(item.score)) : "N/A"}</td>
            <td>${escapeHtml(item.taskType || "Unknown")}</td>
            <td>${escapeHtml(item.domain || "General")}</td>
            <td>${escapeHtml(item.source || "Unknown")}</td>
            <td>${isAvailableInHarness(item) ? "Available" : "Not in harness"}</td>
          </tr>`,
        )
        .join("");

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 1080px; margin: 0 auto; }
              .page-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 16px;
              }
              .page-header-actions {
                display: flex;
                align-items: center;
                gap: 8px;
              }
              .page-header h1 { margin: 0 0 4px; }
              .page-header p { margin: 0; color: var(--vscode-descriptionForeground); }
              .summary {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 10px;
                margin-bottom: 14px;
              }
              .summary-card {
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
                padding: 10px 12px;
              }
              .summary-card span {
                display: block;
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
              }
              .summary-card strong { display: block; margin-top: 4px; }
              .filters {
                display: grid;
                grid-template-columns: minmax(180px, 1.5fr) repeat(3, minmax(150px, 1fr));
                gap: 10px;
                margin-bottom: 12px;
              }
              .filters label {
                display: grid;
                gap: 5px;
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .filters input,
              .filters select {
                box-sizing: border-box;
                width: 100%;
                min-height: 30px;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 5px 8px;
              }
              table { width: 100%; border-collapse: collapse; }
              th, td {
                text-align: left;
                padding: 8px 10px;
                border-bottom: 1px solid var(--vscode-widget-border);
                vertical-align: top;
              }
              th { color: var(--vscode-descriptionForeground); }
              .cache-id {
                color: var(--vscode-descriptionForeground);
                font-size: 11px;
                margin-top: 2px;
              }
              .actions { display: flex; justify-content: flex-end; margin-top: 12px; }
              .private-eval {
                display: grid;
                grid-template-columns: repeat(5, minmax(120px, 1fr)) auto;
                gap: 8px;
                align-items: end;
                margin-top: 14px;
                padding: 10px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
              }
              .private-eval label {
                display: grid;
                gap: 5px;
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .private-eval input,
              .private-eval select {
                box-sizing: border-box;
                width: 100%;
                min-height: 30px;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 5px 8px;
              }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
              }
              @media (max-width: 760px) {
                .summary { grid-template-columns: 1fr; }
                .filters { grid-template-columns: 1fr; }
                .private-eval { grid-template-columns: 1fr; }
                th:nth-child(2), td:nth-child(2),
                th:nth-child(4), td:nth-child(4) { display: none; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <div>
                  <h1>Benchmark Cache</h1>
                  <p>${cache.fetchedAt ? escapeHtml(cache.fetchedAt) : "Cache empty"}</p>
                </div>
                <div class="page-header-actions">
                  <button class="action" id="refresh">Refresh cache</button>
                </div>
              </header>
              <section class="summary">
                <div class="summary-card">
                  <span>Items</span>
                  <strong>${visibleItems.length} / ${cache.items.length}</strong>
                  <span>${availableModels.length} exposed · ${availableCount} benchmark matches · ${privateEvalCount} private evals</span>
                </div>
                <div class="summary-card">
                  <span>Sources</span>
                  <strong>${Object.keys(sourceCounts).length}</strong>
                  <span>${escapeHtml(Object.entries(sourceCounts).map(([name, count]) => `${name}: ${count}`).join(" · ") || "None")}</span>
                </div>
                <div class="summary-card">
                  <span>Task types</span>
                  <strong>${Object.keys(taskCounts).length}</strong>
                  <span>${escapeHtml(Object.entries(taskCounts).map(([name, count]) => `${name}: ${count}`).join(" · ") || "None")}</span>
                </div>
              </section>
              <section class="filters">
                <label>
                  Search
                  <input id="cache-search" type="search" value="${escapeHtml(filters.search)}" placeholder="Model, source, task type">
                </label>
                <label>
                  Source
                  <select id="cache-source">
                    <option value="all" ${filters.source === "all" ? "selected" : ""}>All sources</option>
                    ${sourceOptions}
                  </select>
                </label>
                <label>
                  Task type
                  <select id="cache-task">
                    <option value="all" ${filters.taskType === "all" ? "selected" : ""}>All task types</option>
                    ${taskOptions}
                  </select>
                </label>
                <label>
                  Domain
                  <select id="cache-domain">
                    <option value="all" ${filters.domain === "all" ? "selected" : ""}>All domains</option>
                    ${domainOptions}
                  </select>
                </label>
                <label>
                  Copilot harness
                  <select id="cache-availability">
                    <option value="all" ${filters.availability === "all" ? "selected" : ""}>All models</option>
                    <option value="available" ${filters.availability === "available" ? "selected" : ""}>Available only</option>
                    <option value="unavailable" ${filters.availability === "unavailable" ? "selected" : ""}>Not available</option>
                  </select>
                </label>
              </section>
              <section class="private-eval">
                <label>
                  Copilot model
                  <select id="private-model">${modelOptions || '<option value="">No harness models available</option>'}</select>
                </label>
                <label>
                  Domain
                  <input id="private-domain" type="text" value="Code" list="private-domains">
                </label>
                <label>
                  Task type
                  <input id="private-task" type="text" value="engineering" list="private-task-types">
                </label>
                <label>
                  Difficulty
                  <select id="private-difficulty">
                    <option value="easy">Easy</option>
                    <option value="standard" selected>Standard</option>
                    <option value="complex">Complex</option>
                  </select>
                </label>
                <label>
                  Eval score
                  <input id="private-score" type="number" min="0" max="100" step="0.01" value="50">
                </label>
                <button class="action" id="save-private-eval" ${availableModels.length ? "" : "disabled"}>Save private eval</button>
                <datalist id="private-domains">
                  ${domainOptions}
                </datalist>
                <datalist id="private-task-types">
                  ${taskOptions}
                </datalist>
              </section>
              <table>
                <thead>
                  <tr>
                    <th>Model</th>
                    <th>Rank</th>
                    <th>Score</th>
                    <th>Task type</th>
                    <th>Domain</th>
                    <th>Source</th>
                    <th>Copilot harness</th>
                  </tr>
                </thead>
                <tbody>${rows || '<tr><td colspan="7">No benchmark items match the filters.</td></tr>'}</tbody>
              </table>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              const applyFilters = () => {
                const search = document.getElementById("cache-search").value.trim().toLowerCase();
                const source = document.getElementById("cache-source").value;
                const taskType = document.getElementById("cache-task").value;
                const domain = document.getElementById("cache-domain").value;
                const availability = document.getElementById("cache-availability").value;
                const rows = [...document.querySelectorAll("tbody tr[data-search]")];
                let visible = 0;
                for (const row of rows) {
                  const matches =
                    (!search || row.dataset.search.includes(search))
                    && (source === "all" || row.dataset.source === source)
                    && (taskType === "all" || row.dataset.task === taskType)
                    && (domain === "all" || row.dataset.domain === domain)
                    && (availability === "all"
                      || (availability === "available" && row.dataset.available === "true")
                      || (availability === "unavailable" && row.dataset.available === "false"));
                  row.hidden = !matches;
                  if (matches) visible++;
                }
                const itemCount = document.querySelector(".summary-card strong");
                if (itemCount) itemCount.textContent = String(visible) + " / " + String(rows.length);
              };
              document.getElementById("cache-search").addEventListener("input", applyFilters);
              document.getElementById("cache-source").addEventListener("change", applyFilters);
              document.getElementById("cache-task").addEventListener("change", applyFilters);
              document.getElementById("cache-domain").addEventListener("change", applyFilters);
              document.getElementById("cache-availability").addEventListener("change", applyFilters);
              document.getElementById("save-private-eval").addEventListener("click", () => {
                vscode.postMessage({
                  type: "savePrivateEval",
                  modelId: document.getElementById("private-model").value,
                  domain: document.getElementById("private-domain").value,
                  taskType: document.getElementById("private-task").value,
                  difficulty: document.getElementById("private-difficulty").value,
                  score: document.getElementById("private-score").value,
                });
              });
              document.getElementById("refresh").addEventListener("click", () => {
                vscode.postMessage({ type: "refresh" });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "savePrivateEval") {
        const model = availableModels.find((item) => item.id === message.modelId);
        const score = Number(message.score);
        const domain = typeof message.domain === "string" ? message.domain.trim() : "";
        if (!model || !domain || !Number.isFinite(score)) {
          void vscode.window.showWarningMessage("Select a model and enter a valid private eval score.");
          return;
        }
        const privateEval = context.globalState.get(PRIVATE_EVAL_KEY, []);
        const next = Array.isArray(privateEval) ? privateEval.filter((entry) =>
          !(entry.modelId === model.id
            && entry.domain === domain
            && entry.difficulty === message.difficulty),
        ) : [];
        next.push({
          modelId: model.id,
          name: model.name ?? model.id,
          domain,
          taskType: typeof message.taskType === "string" ? message.taskType.trim() : "",
          difficulty: typeof message.difficulty === "string" ? message.difficulty : "standard",
          benchmarkId: `private:${domain}:${message.difficulty}`,
          score,
          fetchedAt: new Date().toISOString(),
        });
        await context.globalState.update(PRIVATE_EVAL_KEY, next);
        treeChanges.fire();
        render();
        void vscode.window.showInformationMessage(
          `Saved private eval: ${model.name ?? model.id} · ${domain} · ${score}`,
        );
        return;
      }
      if (message.type === "setFilters") {
        filters.search = typeof message.search === "string" ? message.search : "";
        filters.source = typeof message.source === "string" ? message.source : "all";
        filters.taskType = typeof message.taskType === "string" ? message.taskType : "all";
        filters.domain = typeof message.domain === "string" ? message.domain : "all";
        filters.availability = typeof message.availability === "string" ? message.availability : "all";
        return;
      }
      if (message.type !== "refresh") return;
      const result = await refreshOpenRouterBenchmarks();
      treeChanges.fire();
      render();
      if (result.ok) {
        void vscode.window.showInformationMessage(
          `Benchmark cache refreshed with ${result.count} items.`,
        );
      } else {
        void vscode.window.showWarningMessage(
          `Benchmark refresh unavailable: ${result.message ?? result.reason}`,
        );
      }
    });

    benchmarkCacheState = { panel };
    panel.onDidDispose(() => {
      if (benchmarkCacheState?.panel === panel) benchmarkCacheState = null;
    });
    render();
    void (async () => {
      try {
        availableModels = await vscode.lm.selectChatModels();
      } catch {
        availableModels = [];
      }
      if (benchmarkCacheState?.panel === panel) render();
    })();
  }

  async function openAgentCatalog() {
    if (agentCatalogState?.panel) {
      agentCatalogState.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.agentCatalog",
      "Aro Agent Catalog Settings",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let availableModels = [];
    let classifierModelId = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_MODEL_KEY,
      "",
    );
    const defaultClassifierPrompt = [
      "Classify these VS Code agents into concise human-readable domains.",
      "Use stable domains such as Orchestrator, Code, Infra, Gov, Business, General, or a specific domain only when clearly justified.",
      "Use agent names, descriptions, tools, and provenance as evidence.",
    ].join("\n");
    let classifierPrompt = context.globalState.get(
      AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
      defaultClassifierPrompt,
    );

    function render() {
      if (!classifierModelId && availableModels.length > 0) {
        classifierModelId = availableModels[0].id;
      }
      const modelOptions = availableModels
        .slice()
        .sort((left, right) => `${left.name ?? left.id}`.localeCompare(right.name ?? right.id))
        .map((model) =>
          `<option value="${escapeHtml(model.id)}" ${model.id === classifierModelId ? "selected" : ""}>${escapeHtml(model.name ?? model.id)} (${escapeHtml(model.vendor)})</option>`,
        )
        .join("");

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 980px; margin: 0 auto; }
              .page-header { margin-bottom: 16px; }
              .page-header h1 { margin: 0 0 4px; }
              .page-header p { margin: 0; color: var(--vscode-descriptionForeground); }
              .settings {
                display: grid;
                grid-template-columns: 1fr;
                gap: 10px;
                padding: 12px;
                border: 1px solid var(--vscode-widget-border);
                border-radius: 6px;
                margin-bottom: 16px;
              }
              label { display: grid; gap: 5px; color: var(--vscode-descriptionForeground); font-size: 12px; font-weight: 600; }
              select, textarea {
                box-sizing: border-box;
                width: 100%;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 5px 8px;
              }
              select { min-height: 30px; }
              textarea { min-height: 260px; resize: vertical; font-family: var(--vscode-editor-font-family); line-height: 1.45; }
              select { background: var(--vscode-dropdown-background); color: var(--vscode-dropdown-foreground); }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
              .action.primary { background: var(--vscode-button-background); color: var(--vscode-button-foreground); }
              .catalog-actions { display: flex; gap: 8px; margin-top: 14px; }
              @media (max-width: 760px) {
                .settings { grid-template-columns: 1fr; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <h1>Agent Catalog Settings</h1>
                <p>Configure the model and instructions used to classify agent domains.</p>
              </header>
              <section class="settings">
                <label>
                  Classifier model
                  <select id="classifier-model">
                    ${modelOptions || '<option value="">No chat models available</option>'}
                  </select>
                </label>
                <label>
                  Classification prompt
                  <textarea id="classifier-prompt">${escapeHtml(classifierPrompt)}</textarea>
                </label>
              </section>
              <div class="catalog-actions">
                <button class="action primary" id="save-settings">Save settings</button>
                <button class="action" id="reset-prompt">Reset prompt</button>
                <button class="action" id="classify" ${availableModels.length ? "" : "disabled"}>Classify catalog</button>
              </div>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              const saveSettings = () => vscode.postMessage({
                type: "saveSettings",
                modelId: document.getElementById("classifier-model").value,
                prompt: document.getElementById("classifier-prompt").value,
              });
              document.getElementById("save-settings").addEventListener("click", saveSettings);
              document.getElementById("classify").addEventListener("click", () => {
                vscode.postMessage({
                  type: "classify",
                  modelId: document.getElementById("classifier-model").value,
                  prompt: document.getElementById("classifier-prompt").value,
                });
              });
              document.getElementById("reset-prompt").addEventListener("click", () => {
                vscode.postMessage({ type: "resetPrompt" });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "saveSettings") {
        classifierModelId = typeof message.modelId === "string" ? message.modelId : "";
        classifierPrompt = typeof message.prompt === "string" ? message.prompt : "";
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, classifierModelId);
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, classifierPrompt);
        render();
        void vscode.window.showInformationMessage("Saved Agent Catalog settings.");
        return;
      }
      if (message.type === "resetPrompt") {
        classifierPrompt = defaultClassifierPrompt;
        await context.globalState.update(AGENT_CATALOG_CLASSIFIER_PROMPT_KEY, classifierPrompt);
        render();
        return;
      }
      if (message.type === "classify") {
        let targets;
        try {
          targets = applyAgentCatalog(
            getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
          );
        } catch {
          targets = [];
        }
        if (targets.length === 0) {
          void vscode.window.showWarningMessage("No agents are available for classification.");
          return;
        }
        try {
          const entries = await vscode.window.withProgress(
            { location: vscode.ProgressLocation.Notification, title: "Classifying agent domains", cancellable: false },
            () => classifyAgentsWithLanguageModel(
              targets,
              message.modelId,
              typeof message.prompt === "string" ? message.prompt : classifierPrompt,
            ),
          );
          if (entries.length === 0) throw new Error("The classifier returned no valid entries.");
          const catalog = getAgentCatalog();
          for (const entry of entries) {
            const existing = catalog[entry.id];
            catalog[entry.id] = {
              domain: entry.domain,
              description: entry.description,
              source: typeof existing?.source === "string" && existing.source.trim() ? existing.source.trim() : "Aro",
            };
          }
          await context.globalState.update(AGENT_CATALOG_KEY, catalog);
          await context.globalState.update(AGENT_CATALOG_CLASSIFIER_MODEL_KEY, message.modelId);
          await context.globalState.update(
            AGENT_CATALOG_CLASSIFIER_PROMPT_KEY,
            typeof message.prompt === "string" ? message.prompt : classifierPrompt,
          );
          classifierModelId = message.modelId;
          classifierPrompt = typeof message.prompt === "string" ? message.prompt : classifierPrompt;
          treeChanges.fire();
          render();
          void vscode.window.showInformationMessage(`Classified ${entries.length} agent${entries.length === 1 ? "" : "s"}.`);
        } catch (error) {
          void vscode.window.showErrorMessage(`Could not classify the agent catalog: ${error.message}`);
        }
        return;
      }
    });

    render();
    void (async () => {
      try {
        availableModels = await vscode.lm.selectChatModels();
        if (!classifierModelId && availableModels.length > 0) {
          classifierModelId = availableModels[0].id;
        }
      } catch {
        availableModels = [];
      }
      render();
    })();
    agentCatalogState = { panel };
    panel.onDidDispose(() => {
      if (agentCatalogState?.panel === panel) agentCatalogState = null;
    });
  }

  async function openModelLearning() {
    if (modelLearningState?.panel) {
      modelLearningState.panel.reveal(vscode.ViewColumn.Active);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.modelLearning",
      "Aro Model Learning",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );

    function render() {
      const history = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const modelGroups = new Map();
      for (const record of history) {
        const modelId = record.requestedModelVerifiedId
          || record.requestedModelId
          || "Unknown";
        const key = `${modelId}|${record.domain}|${record.difficulty}`;
        if (!modelGroups.has(key)) {
          modelGroups.set(key, {
            modelId,
            domain: record.domain,
            difficulty: record.difficulty,
            approved: 0,
            rejected: 0,
            revision: 0,
            needsInput: 0,
            total: 0,
            inputCost: getModelInputCost({ id: modelId }),
          });
        }
        const row = modelGroups.get(key);
        row.total++;
        if (record.outcome === "approved") row.approved++;
        if (record.outcome === "rejected") row.rejected++;
        if (record.outcome === "needs_revision") row.revision++;
        if (record.outcome === "needs_input") row.needsInput++;
      }
      const rows = [...modelGroups.values()]
        .sort((left, right) =>
          left.domain.localeCompare(right.domain)
          || left.difficulty.localeCompare(right.difficulty)
          || right.approved - left.approved
          || left.modelId.localeCompare(right.modelId),
        )
        .map((row) => `
          <tr>
            <td><strong>${escapeHtml(row.modelId)}</strong></td>
            <td>${escapeHtml(row.domain)}</td>
            <td>${escapeHtml(row.difficulty)}</td>
            <td>${row.total}</td>
            <td>${row.approved}</td>
            <td>${row.rejected}</td>
            <td>${row.revision}</td>
            <td>${row.needsInput}</td>
            <td>${row.inputCost === null ? "Unknown" : `$${row.inputCost.toFixed(row.inputCost < 1 ? 2 : 2)} / 1M input`}</td>
          </tr>`)
        .join("");

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                margin: 0;
                padding: 20px;
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                font-size: 13px;
              }
              .page { max-width: 980px; margin: 0 auto; }
              .header { display: flex; align-items: center; justify-content: space-between; margin-bottom: 14px; }
              .header h1 { margin: 0; }
              table { width: 100%; border-collapse: collapse; }
              th, td { text-align: left; padding: 8px 10px; border-bottom: 1px solid var(--vscode-widget-border); }
              th { color: var(--vscode-descriptionForeground); }
              .action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
            </style>
          </head>
          <body>
            <main class="page">
              <div class="header">
                <h1>Model Learning</h1>
                <button class="action" id="reset">Reset learning records</button>
              </div>
              <table>
                <thead>
                  <tr>
                    <th>Verified model</th>
                    <th>Domain</th>
                    <th>Difficulty</th>
                    <th>Total</th>
                    <th>Approved</th>
                    <th>Rejected</th>
                    <th>Revision</th>
                    <th>Needs input</th>
                    <th>Input cost</th>
                  </tr>
                </thead>
                <tbody>${rows || '<tr><td colspan="9">No verified routing outcomes recorded.</td></tr>'}</tbody>
              </table>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.getElementById("reset").addEventListener("click", () => {
                vscode.postMessage({ type: "resetLearning" });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type !== "resetLearning") return;
      const confirmation = await vscode.window.showWarningMessage(
        "Reset all routing and model-learning records?",
        { modal: true },
        "Reset",
      );
      if (confirmation !== "Reset") return;
      await context.workspaceState.update(ROUTING_HISTORY_KEY, []);
      treeChanges.fire();
      render();
      void vscode.window.showInformationMessage("Reset model-learning records.");
    });

    modelLearningState = { panel };
    panel.onDidDispose(() => {
      if (modelLearningState?.panel === panel) modelLearningState = null;
    });
    render();
  }

  async function openModelSettings(selection) {
    if (modelSettingsState?.panel) {
      modelSettingsState.panel.reveal(vscode.ViewColumn.Active);
      if (selection) modelSettingsState.select(selection);
      return;
    }
    const panel = vscode.window.createWebviewPanel(
      "aro-mgmt.modelSettings",
      "Aro Model Settings",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    let available = [];
    const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);
    let agents;
    try {
      agents = applyAgentCatalog(getAgents(vscode, disabledAgents));
    } catch {
      agents = [];
    }
    let groups = groupAgentsByDomain(agents);
    let policy = getModelPolicy();
    let activeTargetType = ["system", "workspace"].includes(selection?.targetType)
      ? selection.targetType
      : "domain";
    let activeTargetId = selection?.targetId
      || (activeTargetType === "system"
        ? "system"
        : activeTargetType === "workspace"
          ? getWorkspaceKey()
          : "Code");

    let modelOptions = [];
    function refreshModelOptions() {
      modelOptions = available
        .slice()
        .sort((left, right) =>
          `${left.name ?? left.id}`.localeCompare(right.name ?? right.id),
        )
        .map((model) => ({
          id: model.id,
          vendor: model.vendor,
          name: model.name ?? model.id,
        }));
    }
    refreshModelOptions();

    let tabs = [
      { label: "System", targetType: "system", targetId: "system" },
      { label: "Workspace", targetType: "workspace", targetId: getWorkspaceKey() },
      ...groups.domains.map((group) => ({
        label: group.name,
        targetType: "domain",
        targetId: group.name,
      })),
    ];

    let agentsByDomain = {};
    for (const group of groups.domains) {
      agentsByDomain[group.name] = group.members.map((agent) => ({
        id: agent.id,
        name: agent.name,
        enabled: agent.enabled,
        filePath: agent.filePath,
        provenance: agent.provenance,
        runtimeStatus: agent.runtimeStatus,
        domain: agent.domain,
      }));
    }
    let agentsById = new Map();
    for (const agent of agents) {
      agentsById.set(agent.id, agent);
    }
    let selectedAgent = null;

    function applySelection(selection) {
      if (selection?.agentId) {
        const agent = agentsById.get(selection.agentId);
        if (agent) {
          activeTargetType = "domain";
          activeTargetId = agent.domain;
          selectedAgent = agent;
        }
      } else if (selection?.targetType === "system") {
        activeTargetType = "system";
        activeTargetId = "system";
        selectedAgent = null;
      } else if (selection?.targetType === "workspace") {
        activeTargetType = "workspace";
        activeTargetId = getWorkspaceKey();
        selectedAgent = null;
      } else if (selection?.targetId) {
        activeTargetType = "domain";
        activeTargetId = selection.targetId;
        selectedAgent = null;
      }
      render();
    }

    if (selection?.agentId) {
      applySelection(selection);
    } else if (selection?.targetType === "system") {
      applySelection(selection);
    } else if (selection?.targetId) {
      applySelection(selection);
    }

    function currentMap() {
      if (activeTargetType === "system") return policy.system;
      if (activeTargetType === "workspace") {
        return policy.workspaces?.[getWorkspaceKey()] ?? {};
      }
      return policy.domains[activeTargetId] ?? {};
    }

    function readAgentDetails(agent) {
      let source = "";
      try {
        source = fs.readFileSync(agent.filePath, "utf8");
      } catch {
        source = "";
      }
      const frontmatter = source.match(/^---\s*\r?\n([\s\S]*?)\r?\n---(?:\s*\r?\n|$)/)?.[1] ?? "";
      const readFrontmatter = (key) =>
        frontmatter.match(new RegExp(`^${key}:\\s*(.*?)\\s*$`, "m"))?.[1]
          ?.replace(/^["']|["']$/g, "")
        ?? "";
      return {
        id: agent.id,
        name: agent.name,
        domain: agent.domain,
        enabled: agent.enabled,
        description: readFrontmatter("description"),
        model: readFrontmatter("model"),
        tools: readFrontmatter("tools"),
        provenance: agent.provenance,
        runtimeStatus: agent.runtimeStatus,
        source,
      };
    }

    function render() {
      refreshModelOptions();
      const map = currentMap();
      const benchmarkCache = getBenchmarkCache();
      const recommendationDomain = activeTargetType === "domain"
        ? activeTargetId
        : "General";
      const routingHistory = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const learningRecords = routingHistory.filter((record) =>
        record.requestedModelId
        && record.domain === recommendationDomain
        && record.difficulty,
      );
      const adaptiveRecommendations = {};
      function adaptiveRecommendationForDifficulty(difficulty) {
        if (!adaptiveRecommendations[difficulty]) {
          const routingHistory = normalizeRoutingHistory(
            context.workspaceState.get(ROUTING_HISTORY_KEY, []),
          );
          adaptiveRecommendations[difficulty] = adaptiveModelRecommendation({
            history: routingHistory,
            snapshot: benchmarkCache,
            eligibleModels: modelOptions,
            domain: recommendationDomain,
            difficulty,
            benchmarkFallback: null,
          });
        }
        return adaptiveRecommendations[difficulty];
      }
      const learningSummaryRows = ["easy", "standard", "complex"].map((difficulty) => {
        const adaptive = adaptiveRecommendationForDifficulty(difficulty);
        const exactRecords = learningRecords.filter((record) =>
          record.difficulty === difficulty,
        );
        const approved = exactRecords.filter((record) => record.outcome === "approved").length;
        const rejected = exactRecords.filter((record) => record.outcome === "rejected").length;
        return `
          <tr>
            <td>${escapeHtml(difficulty)}</td>
            <td>${escapeHtml(adaptive?.mode ?? "benchmark")}</td>
            <td>${approved + rejected}</td>
            <td>${approved}</td>
            <td>${rejected}</td>
            <td>${escapeHtml(adaptive?.recommended?.name ?? adaptive?.recommended?.id ?? "None")}</td>
          </tr>`;
      }).join("");
      const tabButtons = tabs.map((tab) => {
        const active = tab.targetType === activeTargetType
          && tab.targetId === activeTargetId;
        return `<button class="tab ${active ? "active" : ""}" data-target-type="${escapeHtml(tab.targetType)}" data-target-id="${escapeHtml(tab.targetId)}">${escapeHtml(tab.label)}</button>`;
      }).join("");
      const difficultyRows = ["easy", "standard", "complex"].map((difficulty) => {
        const selected = map[difficulty];
        const initialDomain = activeTargetType === "domain"
          ? activeTargetId
          : activeTargetType === "workspace"
            ? "General"
            : "General";
        const initialRecommendation = resolveInitialModelAssignment(
          initialDomain,
          difficulty,
          modelOptions,
        );
        const resolved = resolveModelPolicy(policy, {
          domain: activeTargetType === "domain" ? activeTargetId : undefined,
          difficulty,
          workspaceId: getWorkspaceKey(),
        });
        const configuredModel = selected
          ?? (resolved.source !== "none" ? resolved : null);
        const effective = selected?.id
          ? selected
          : configuredModel?.id
            ? configuredModel
            : initialRecommendation;
        const initialInputCost = Number.isFinite(initialRecommendation?.inputCost)
          ? initialRecommendation.inputCost
          : null;
        const options = modelOptions.map((model) => {
          const isSelected = effective?.id === model.id
            && effective?.vendor === model.vendor;
          return `<option value="${escapeHtml(`${model.vendor}/${model.id}`)}" ${isSelected ? "selected" : ""}>${escapeHtml(model.name)} (${escapeHtml(model.vendor)})</option>`;
        }).join("");
        const adaptive = adaptiveRecommendationForDifficulty(difficulty);
        const adaptiveRecords = learningRecords.filter((record) =>
          record.difficulty === difficulty,
        );
        const approved = adaptiveRecords.filter((record) => record.outcome === "approved").length;
        const rejected = adaptiveRecords.filter((record) => record.outcome === "rejected").length;
        const needsRevision = adaptiveRecords.filter((record) => record.outcome === "needs_revision").length;
        const inheritance = activeTargetType === "domain"
          ? "Inherit workspace/system default"
          : activeTargetType === "workspace"
            ? "Inherit system default"
            : "Not configured";
        const recommended = adaptive.recommended;
        const recommendationHint = adaptive.mode === "learned"
          ? `Learned · ${adaptive.exactSamples} exact outcomes`
          : "No learned override";
        const policySource = selected
          ? (activeTargetType === "domain"
            ? "Domain assignment"
            : activeTargetType === "workspace"
              ? "Workspace assignment"
              : "System assignment")
          : resolved.source === "domain"
            ? "Inherited domain assignment"
            : resolved.source === "workspace"
              ? "Inherited workspace assignment"
              : resolved.source === "system"
                ? "Inherited system assignment"
                : "Not configured";
        return `
          <label class="difficulty">
            <span>${difficulty[0].toUpperCase() + difficulty.slice(1)} · ${escapeHtml(recommendationHint)}</span>
            <div class="difficulty-summary">
              <strong>Policy</strong>
              <span>${escapeHtml(policySource)}</span>
              <strong>Configured model</strong>
              <span>${escapeHtml(configuredModel?.name ?? configuredModel?.id ?? "Not configured")}</span>
            </div>
            <select data-difficulty="${difficulty}">
              <option value="">${inheritance}</option>
              ${options}
            </select>
            ${initialRecommendation
            ? `<div class="difficulty-detail"><strong>Initial recommendation</strong><span>${escapeHtml(initialRecommendation.name ?? initialRecommendation.id)}</span><span>Input cost: ${escapeHtml(initialInputCost === null ? "Unknown" : `$${initialInputCost.toFixed(2)} / 1M`)}</span></div>`
            : ""}
            ${adaptive.mode === "learned" && recommended
            ? `<div class="difficulty-detail learned"><strong>Adaptive override</strong><span>${escapeHtml(recommended.name ?? recommended.id)}</span><span>${adaptive.exactSamples} exact · ${adaptive.pooledSamples} pooled · score ${Number.isFinite(adaptive.score) ? adaptive.score.toFixed(3) : "N/A"}</span></div>`
            : `<div class="difficulty-detail"><strong>Learning evidence</strong><span>${approved} approved · ${rejected} rejected · ${needsRevision} needs revision</span><span>No adaptive override until sufficient exact outcomes</span></div>`}
          </label>`;
      }).join("");

      const activeLabel = activeTargetType === "system"
        ? "System"
        : activeTargetType === "workspace"
          ? "Workspace"
          : activeTargetId;
      const policyResolutionText = activeTargetType === "domain"
        ? `Resolution: ${activeTargetId} domain override, then workspace default, then system default`
        : activeTargetType === "workspace"
          ? "Resolution: workspace default, then system default"
          : "Resolution: system default";

      panel.webview.html = `<!doctype html>
        <html>
          <head>
            <style>
              :root { color-scheme: light dark; }
              body {
                font-family: var(--vscode-font-family);
                color: var(--vscode-foreground);
                background: var(--vscode-editor-background);
                margin: 0;
                padding: 20px;
                font-size: 13px;
              }
              .page {
                max-width: 920px;
                margin: 0 auto;
              }
              .page-header {
                display: flex;
                align-items: baseline;
                justify-content: space-between;
                margin-bottom: 14px;
              }
              .page-header h1 {
                margin: 0;
                font-size: 20px;
                font-weight: 600;
              }
              .page-header p {
                margin: 4px 0 0;
                color: var(--vscode-descriptionForeground);
              }
              .tabs {
                display: flex;
                flex-wrap: wrap;
                gap: 4px;
                border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                margin-bottom: 14px;
              }
              .tab {
                position: relative;
                border: 0;
                background: transparent;
                color: var(--vscode-descriptionForeground);
                border-radius: 5px 5px 0 0;
                padding: 9px 12px 10px;
                white-space: nowrap;
                cursor: pointer;
              }
              .tab:hover {
                color: var(--vscode-foreground);
                background: var(--vscode-toolbar-hoverBackground);
              }
              .tab.active {
                color: var(--vscode-foreground);
                background: var(--vscode-tab-activeBackground);
                font-weight: 600;
              }
              .tab.active::after {
                content: "";
                position: absolute;
                left: 8px;
                right: 8px;
                bottom: -1px;
                height: 2px;
                border-radius: 2px 2px 0 0;
                background: var(--vscode-focusBorder);
              }
              .settings {
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                padding: 14px 16px 16px;
                margin-bottom: 18px;
                background: var(--vscode-editorWidget-background);
                box-shadow: 0 1px 2px color-mix(in srgb, var(--vscode-widget-shadow) 35%, transparent);
              }
              .settings-header,
              .agents-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
              }
              .settings-header h2,
              .agents-header h2 {
                margin: 0;
                font-size: 14px;
                font-weight: 600;
              }
              .policy-status {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                text-align: right;
              }
              .benchmark-rationale {
                margin-top: 12px;
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                overflow: hidden;
              }
              .benchmark-rationale-header {
                display: flex;
                justify-content: space-between;
                gap: 12px;
                padding: 10px 12px;
                background: var(--vscode-editorWidget-background);
              }
              .benchmark-rationale-header h3 {
                margin: 0;
                font-size: 13px;
              }
              .benchmark-rationale-header span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
              }
              .benchmark-rationale table {
                width: 100%;
                border-collapse: collapse;
                font-size: 12px;
              }
              .benchmark-rationale select {
                width: 100%;
                min-width: 180px;
                box-sizing: border-box;
                min-height: 30px;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-dropdown-background);
                color: var(--vscode-dropdown-foreground);
              }
              .benchmark-rationale th,
              .benchmark-rationale td {
                padding: 8px 12px;
                text-align: left;
                border-top: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                vertical-align: top;
              }
              .benchmark-rationale th {
                color: var(--vscode-descriptionForeground);
                font-weight: 600;
              }
              .rationale-id {
                color: var(--vscode-descriptionForeground);
                margin-top: 2px;
                font-size: 11px;
              }
              .difficulty-grid {
                display: grid;
                grid-template-columns: repeat(3, minmax(0, 1fr));
                gap: 10px;
                margin-top: 12px;
              }
              .difficulty {
                display: grid;
                gap: 6px;
                min-width: 0;
                margin: 0;
                padding: 10px;
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                background: var(--vscode-editorWidget-background);
              }
              .difficulty span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .difficulty-summary,
              .difficulty-detail {
                display: grid;
                gap: 3px;
                padding: 8px;
                border-radius: 5px;
                background: var(--vscode-editor-background);
              }
              .difficulty-summary strong,
              .difficulty-detail strong {
                color: var(--vscode-foreground);
                font-size: 12px;
              }
              .difficulty-summary span,
              .difficulty-detail span {
                font-size: 11px;
                font-weight: 400;
              }
              .difficulty-detail.learned {
                border-left: 3px solid var(--vscode-charts-green);
              }
              select {
                width: 100%;
                min-height: 32px;
                padding: 5px 8px;
                background: var(--vscode-dropdown-background);
                color: var(--vscode-dropdown-foreground);
                border: 1px solid var(--vscode-dropdown-border);
                border-radius: 4px;
                outline: none;
              }
              select:focus {
                border-color: var(--vscode-focusBorder);
              }
              .actions {
                display: flex;
                gap: 8px;
                margin-top: 14px;
              }
              .actions.wide,
              .form-grid .actions.wide {
                grid-column: 1 / -1;
              }
              .agents {
                list-style: none;
                margin: 8px 0 0;
                padding: 0;
                max-height: 260px;
                overflow-y: auto;
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
              }
              .agents li {
                display: grid;
                grid-template-columns: 8px minmax(0, 1fr) auto;
                align-items: center;
                gap: 10px;
                min-height: 38px;
                padding: 6px 10px;
                border-bottom: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
              }
              .agents li:last-child {
                border-bottom: 0;
              }
              .agents li:hover {
                background: var(--vscode-list-hoverBackground);
              }
              .agents li.empty {
                display: block;
                color: var(--vscode-descriptionForeground);
                padding: 12px;
              }
              .status {
                width: 7px;
                height: 7px;
                border-radius: 50%;
                box-shadow: 0 0 0 2px var(--vscode-editor-background);
              }
              .status.enabled { background: var(--vscode-testing-iconPassed, #2ea043); }
              .status.disabled { background: var(--vscode-descriptionForeground); opacity: 0.65; }
              .agent-id {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
              }
              .agent-row {
                cursor: pointer;
                outline: none;
              }
              .agent-row:focus,
              .agent-row:hover {
                background: var(--vscode-list-hoverBackground);
                box-shadow: inset 2px 0 0 var(--vscode-focusBorder);
              }
              .agent-row.selected {
                background: var(--vscode-list-activeSelectionBackground);
                color: var(--vscode-list-activeSelectionForeground);
              }
              .inline-form-grid label {
                display: grid;
                gap: 4px;
                min-width: 0;
              }
              .inline-form-grid label.wide {
                grid-column: 1 / -1;
              }
              .inline-form-grid label > span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .inline-form-grid input,
              .inline-form-grid textarea {
                width: 100%;
                box-sizing: border-box;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 7px 8px;
                font-family: var(--vscode-font-family);
                resize: vertical;
              }
              .inline-form-grid textarea.source {
                font-family: var(--vscode-editor-font-family);
                font-size: var(--vscode-editor-font-size);
                line-height: 1.45;
              }
              .agent-detail {
                border: 1px solid var(--vscode-widget-border, var(--vscode-panel-border));
                border-radius: 8px;
                margin-top: 8px;
                padding: 14px;
                background: var(--vscode-editorWidget-background);
              }
              .detail-header {
                display: flex;
                align-items: center;
                justify-content: space-between;
                gap: 12px;
                margin-bottom: 12px;
              }
              .detail-state {
                border-radius: 999px;
                padding: 3px 8px;
                font-size: 12px;
                background: var(--vscode-badge-background);
                color: var(--vscode-badge-foreground);
              }
              .form-grid {
                display: grid;
                grid-template-columns: repeat(2, minmax(0, 1fr));
                gap: 10px;
              }
              .form-grid label {
                display: grid;
                gap: 5px;
                min-width: 0;
              }
              .form-grid label.wide {
                grid-column: 1 / -1;
              }
              .form-grid label > span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
              }
              .form-grid input,
              .form-grid textarea {
                width: 100%;
                box-sizing: border-box;
                border: 1px solid var(--vscode-input-border, var(--vscode-widget-border));
                border-radius: 4px;
                background: var(--vscode-input-background);
                color: var(--vscode-input-foreground);
                padding: 7px 8px;
                font-family: var(--vscode-font-family);
                resize: vertical;
              }
              .form-grid textarea.source {
                font-family: var(--vscode-editor-font-family);
                font-size: var(--vscode-editor-font-size);
                line-height: 1.45;
              }
              button.action {
                border: 0;
                border-radius: 5px;
                min-height: 30px;
                padding: 6px 12px;
                cursor: pointer;
                background: var(--vscode-button-secondaryBackground);
                color: var(--vscode-button-secondaryForeground);
              }
              button.action:hover {
                filter: brightness(1.05);
              }
              button.action.primary {
                background: var(--vscode-button-background);
                color: var(--vscode-button-foreground);
              }
              @media (max-width: 640px) {
                body { padding: 12px; }
                .difficulty-grid { grid-template-columns: 1fr; }
                .agent-id { display: none; }
                .form-grid { grid-template-columns: 1fr; }
                .form-grid label.wide { grid-column: 1; }
              }
            </style>
          </head>
          <body>
            <main class="page">
              <header class="page-header">
                <div>
                  <h1>Model settings</h1>
                  <p>Choose models for each task difficulty.</p>
                </div>
              </header>
              <nav class="tabs">${tabButtons}</nav>
              <section class="settings">
                <div class="settings-header">
                  <h2>${escapeHtml(activeLabel)} models</h2>
                  <span class="policy-status">${escapeHtml(policyResolutionText)} · Runtime resolution not verified</span>
                </div>
                <div class="difficulty-grid">
                  ${difficultyRows}
                </div>
                <div class="benchmark-rationale">
                  <div class="benchmark-rationale-header">
                    <h3>Adaptive learning</h3>
                    <span>${escapeHtml(recommendationDomain)} · verified routing outcomes</span>
                  </div>
                  <table>
                    <thead>
                      <tr>
                        <th>Difficulty</th>
                        <th>Mode</th>
                        <th>Outcomes</th>
                        <th>Approved</th>
                        <th>Rejected</th>
                        <th>Recommended model</th>
                      </tr>
                    </thead>
                    <tbody>${learningSummaryRows}</tbody>
                  </table>
                </div>
                <div class="actions">
                  <button class="action primary" id="save">Save</button>
                  <button class="action" id="reset">${activeTargetType === "domain" ? "Reset to workspace/system default" : activeTargetType === "workspace" ? "Reset to system default" : "Reset"}</button>
                </div>
              </section>
            </main>
            <script>
              const vscode = acquireVsCodeApi();
              document.querySelectorAll(".tab").forEach((button) => {
                button.addEventListener("click", () => {
                  vscode.postMessage({
                    type: "select",
                    targetType: button.dataset.targetType,
                    targetId: button.dataset.targetId,
                  });
                });
              });
              document.getElementById("save").addEventListener("click", () => {
                const models = {};
                for (const select of document.querySelectorAll("[data-difficulty]")) {
                  if (!select.value) continue;
                  const slash = select.value.indexOf("/");
                  const vendor = select.value.slice(0, slash);
                  const id = select.value.slice(slash + 1);
                  const label = select.options[select.selectedIndex].text;
                  models[select.dataset.difficulty] = { id, vendor, name: label };
                }
                vscode.postMessage({
                  type: "save",
                  targetType: ${JSON.stringify(activeTargetType)},
                  targetId: ${JSON.stringify(activeTargetId)},
                  models,
                });
              });
              document.getElementById("reset").addEventListener("click", () => {
                vscode.postMessage({
                  type: "reset",
                  targetType: ${JSON.stringify(activeTargetType)},
                  targetId: ${JSON.stringify(activeTargetId)},
                });
              });
            </script>
          </body>
        </html>`;
    }

    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "select") {
        activeTargetType = ["system", "workspace"].includes(message.targetType)
          ? message.targetType
          : "domain";
        activeTargetId = activeTargetType === "system"
          ? "system"
          : activeTargetType === "workspace"
            ? getWorkspaceKey()
            : message.targetId;
        selectedAgent = null;
        render();
        return;
      }
      if (message.type === "save") {
        if (message.targetType === "system") {
          const stored = normalizeModelPolicy(
            context.globalState.get(MODEL_POLICY_KEY),
          );
          stored.system = normalizeDifficultyMap(message.models);
          await context.globalState.update(MODEL_POLICY_KEY, stored);
        } else if (message.targetType === "workspace") {
          const workspaceKey = getWorkspaceKey();
          const stored = context.workspaceState.get(
            WORKSPACE_MODEL_POLICY_KEY,
            {},
          );
          stored[workspaceKey] = normalizeDifficultyMap(message.models);
          await context.workspaceState.update(WORKSPACE_MODEL_POLICY_KEY, stored);
        } else {
          const stored = normalizeModelPolicy(
            context.globalState.get(MODEL_POLICY_KEY),
          );
          stored.domains[message.targetId] = normalizeDifficultyMap(message.models);
          await context.globalState.update(MODEL_POLICY_KEY, stored);
        }
        policy = getModelPolicy();
        render();
        treeChanges.fire();
        void vscode.window.showInformationMessage("Saved model settings.");
      }
      if (message.type === "reset") {
        if (message.targetType === "system") {
          const stored = normalizeModelPolicy(
            context.globalState.get(MODEL_POLICY_KEY),
          );
          stored.system = {};
          await context.globalState.update(MODEL_POLICY_KEY, stored);
        } else if (message.targetType === "workspace") {
          const stored = context.workspaceState.get(
            WORKSPACE_MODEL_POLICY_KEY,
            {},
          );
          delete stored[getWorkspaceKey()];
          await context.workspaceState.update(WORKSPACE_MODEL_POLICY_KEY, stored);
        } else {
          const stored = normalizeModelPolicy(
            context.globalState.get(MODEL_POLICY_KEY),
          );
          delete stored.domains[message.targetId];
          await context.globalState.update(MODEL_POLICY_KEY, stored);
        }
        policy = getModelPolicy();
        render();
        treeChanges.fire();
        void vscode.window.showInformationMessage("Reset model settings.");
      }
    });

    render();
    void (async () => {
      try {
        available = await vscode.lm.selectChatModels();
      } catch {
        available = [];
      }
      if (modelSettingsState?.panel === panel) {
        refreshModelOptions();
        render();
      }
    })();
    modelSettingsState = {
      panel,
      select: applySelection,
    };
    panel.onDidDispose(() => {
      if (modelSettingsState?.panel === panel) {
        modelSettingsState = null;
      }
    });
  }

  function toAgentNode(agent, { checkable = true, description } = {}) {
    const node = new vscode.TreeItem(agent.name, vscode.TreeItemCollapsibleState.None);
    node.id = `aro-mgmt.agent.${agent.id}`;
    node.agent = agent;
    node.contextValue = "agent";
    node.description = description;
    node.command = {
      command: "aro-mgmt.openModelSettings",
      title: `Show ${agent.name} in Model Settings`,
      arguments: [{
        agentId: agent.id,
        targetType: "domain",
        targetId: agent.domain,
      }],
    };
    if (checkable && agent.manageable !== false) {
      node.checkboxState = agent.enabled
        ? vscode.TreeItemCheckboxState.Checked
        : vscode.TreeItemCheckboxState.Unchecked;
    } else {
      node.iconPath = new vscode.ThemeIcon("lock");
    }
    return node;
  }

  const agentManagerTree = {
    onDidChangeTreeData: treeChanges.event,
    getTreeItem: (element) => element,
    getChildren(element) {
      if (element?.children) {
        return element.children;
      }
      if (element?.modelMembers) {
        return element.modelMembers;
      }
      if (element?.members) {
        return element.members.map((agent) => toAgentNode(agent, {
          checkable: agent.manageable !== false,
          description: agent.manageable === false ? "External agent" : "",
        }));
      }
      if (element) {
        return [];
      }

      let agents;
      try {
        agents = applyAgentCatalog(
          getAgents(vscode, context.globalState.get(DISABLED_AGENTS_KEY, [])),
        );
      } catch (error) {
        const unavailable = new vscode.TreeItem(
          "Agents unavailable",
          vscode.TreeItemCollapsibleState.None,
        );
        unavailable.description = error.message;
        unavailable.iconPath = new vscode.ThemeIcon("warning");
        return [unavailable];
      }
      const routingHistory = normalizeRoutingHistory(
        context.workspaceState.get(ROUTING_HISTORY_KEY, []),
      );
      const health = summarizeRoutingHistory(routingHistory);
      const benchmarkCache = getBenchmarkCache();
      const policy = getModelPolicy();
      const workspaceKey = getWorkspaceKey();
      const workspacePolicy = policy.workspaces?.[workspaceKey] ?? {};
      const ownedAgents = agents.filter((agent) => agent.manageable !== false);
      const externalAgents = agents.filter((agent) => agent.manageable === false);

      const statusNode = (label, description, icon) => {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.None);
        item.description = description;
        if (icon) {
          item.iconPath = new vscode.ThemeIcon(icon);
        }
        return item;
      };
      const sectionNode = (label, icon, children) => {
        const item = new vscode.TreeItem(label, vscode.TreeItemCollapsibleState.Collapsed);
        item.iconPath = new vscode.ThemeIcon(icon);
        item.children = children;
        return item;
      };

      const overview = sectionNode("Overview", "dashboard", [
        statusNode("Aro", "Dispatcher, always enabled", "robot"),
        statusNode("Workspace", vscode.workspace.name ?? workspaceKey, "folder"),
        statusNode("Agents", `${ownedAgents.length} managed · ${externalAgents.length} external`, "organization"),
        statusNode(
          "Routing health",
          `${health.approved}/${health.total} approved · ${health.needs_revision} revisions · ${health.rejected} rejected`,
          health.total === 0 ? "circle-outline" : health.rejected > 0 ? "warning" : "pass",
        ),
      ]);

      const recentRouting = routingHistory.slice(-8).reverse().map((record) => {
        const item = new vscode.TreeItem(
          record.workerName || record.agentId || "Unknown worker",
          vscode.TreeItemCollapsibleState.None,
        );
        item.description = `${record.outcome} · ${record.difficulty} · ${record.domain}`;
        item.tooltip = [
          `Judge: ${record.judgeVerdict || "not recorded"}`,
          `Requested model: ${record.requestedModelId || "not recorded"}`,
          `Resolved model verified: ${record.resolvedModelVerified ? "yes" : "no"}`,
          `Time: ${record.timestamp}`,
        ].join("\n");
        item.iconPath = new vscode.ThemeIcon(
          record.outcome === "approved"
            ? "pass"
            : record.outcome === "rejected"
              ? "error"
              : record.outcome === "needs_revision"
                ? "warning"
                : "circle-outline",
        );
        return item;
      });
      const routingHealth = sectionNode("Routing Health", "pulse", [
        statusNode("Total outcomes", String(health.total), "list-unordered"),
        statusNode("Approved", String(health.approved), "pass"),
        statusNode("Needs revision", String(health.needs_revision), "warning"),
        statusNode("Rejected", String(health.rejected), "error"),
        statusNode("Needs input", String(health.needs_input), "question"),
        statusNode("Verified model resolution", String(health.resolvedModelVerified), "verified"),
        (() => {
          const learning = statusNode(
            "Model Learning",
            `${routingHistory.filter((record) => record.requestedModelId).length} model outcomes`,
            "graph",
          );
          learning.command = {
            command: "aro-mgmt.openModelLearning",
            title: "Open Model Learning",
          };
          return learning;
        })(),
        ...recentRouting,
      ]);

      const modelPolicy = statusNode(
        "Model Policy",
        "",
        "settings-gear",
      );
      modelPolicy.command = {
        command: "aro-mgmt.openModelSettings",
        title: "Open Model Settings",
      };

      const catalogDomains = new Set(
        agents.map((agent) => agent.domain || "Miscellaneous"),
      );
      const agentCatalog = sectionNode(
        "Agent Catalog",
        "organization",
        [
          (() => {
            const settings = statusNode(
              "Settings",
              "",
              "gear",
            );
            settings.command = {
              command: "aro-mgmt.openAgentCatalog",
              title: "Open Agent Catalog Settings",
            };
            return settings;
          })(),
          modelPolicy,
          ...groupAgentsByProvider(agents).map((provider) => {
            const providerIcon = provider.name === "Workspace"
              ? "folder"
              : provider.name === "User"
                ? "account"
                : "extensions";
            const providerNode = sectionNode(
              provider.name,
              providerIcon,
              provider.members.map((agent) => toAgentNode(agent, {
                checkable: agent.manageable !== false,
                description: agent.manageable === false
                  ? "External · discovered"
                  : agent.domain || "Miscellaneous",
              })),
            );
            providerNode.description = String(provider.members.length);
            return providerNode;
          }),
        ],
      );
      agentCatalog.contextValue = "agentCatalog";

      return [overview, agentCatalog, routingHealth];
    },
  };

  const agentTreeView = vscode.window.createTreeView("aro-mgmt.agentManagement", {
    treeDataProvider: agentManagerTree,
  });
  agentTreeView.onDidChangeCheckboxState(async (event) => {
    let benchmarkSourceChange = null;
    for (const [element, state] of event.items) {
      if (element.benchmarkSource) {
        const enabled = state === vscode.TreeItemCheckboxState.Checked;
        benchmarkSourceChange = {
          sourceId: element.benchmarkSource.id,
          enabled,
        };
        continue;
      }
      if (!element.agent
        || element.agent.manageable === false
        || isAlwaysEnabled(element.agent.id)) {
        continue;
      }
      const enabled = state === vscode.TreeItemCheckboxState.Checked;
      try {
        await setAgentEnabled(element.agent.id, enabled);
      } catch (error) {
        vscode.window.showErrorMessage(
          `Could not update ${element.agent.name}: ${error.message}`,
        );
        treeChanges.fire();
      }
    }
    if (benchmarkSourceChange) {
      try {
        await toggleBenchmarkSource(
          benchmarkSourceChange.sourceId,
          benchmarkSourceChange.enabled,
        );
      } catch (error) {
        vscode.window.showErrorMessage(
          `Could not update benchmark source: ${error.message}`,
        );
        treeChanges.fire();
      }
    }
  });

  context.subscriptions.push(
    output,
    treeChanges,
    agentTreeView,
    registerModelPolicyTool(),
    registerRoutingTools(),
    ...registerAgentCatalogTools(),
    ...registerBenchmarkTools(),
    vscode.commands.registerCommand("aro-mgmt.openModelSettings", openModelSettings),
    vscode.commands.registerCommand("aro-mgmt.openAgentCatalog", openAgentCatalog),
    vscode.commands.registerCommand("aro-mgmt.openBenchmarkCache", openBenchmarkCache),
    vscode.commands.registerCommand("aro-mgmt.openModelLearning", openModelLearning),
    vscode.commands.registerCommand("aro-mgmt.configureOpenRouterApiKey", async () => {
      const apiKey = await vscode.window.showInputBox({
        prompt: "Enter an OpenRouter API key for benchmark refresh",
        password: true,
      });
      if (apiKey === undefined) return;
      if (!apiKey.trim()) {
        await context.secrets.delete(OPENROUTER_API_KEY_SECRET);
        benchmarkApiKeyStatus.openrouter = false;
        const sourceConfig = getBenchmarkSourceConfig();
        sourceConfig.openrouter.enabled = false;
        await context.globalState.update(BENCHMARK_SOURCE_CONFIG_KEY, sourceConfig);
        treeChanges.fire();
        void vscode.window.showInformationMessage("OpenRouter benchmark API key cleared.");
        return;
      }
      await context.secrets.store(OPENROUTER_API_KEY_SECRET, apiKey.trim());
      benchmarkApiKeyStatus.openrouter = true;
      treeChanges.fire();
      void vscode.window.showInformationMessage("OpenRouter benchmark API key saved.");
    }),
    vscode.commands.registerCommand("aro-mgmt.refreshBenchmarks", async () => {
      const result = await refreshOpenRouterBenchmarks();
      treeChanges.fire();
      if (result.ok) {
        void vscode.window.showInformationMessage(
          `Benchmark cache refreshed with ${result.count} items.`,
        );
      } else {
        void vscode.window.showWarningMessage(
          `Benchmark refresh unavailable: ${result.message ?? result.reason}`,
        );
      }
      return result;
    }),
    vscode.commands.registerCommand("aro-mgmt.configureBenchmarkSource", async (sourceId) => {
      await configureBenchmarkSource(sourceId);
    }),
    vscode.commands.registerCommand("aro-mgmt.openDiagnostics", () => {
      refreshDiagnostics(true);
    }),
    vscode.commands.registerCommand("aro-mgmt.runHealthCheck", async () => {
      const text = refreshDiagnostics(true);
      const requiredExtensions = [
        "UtopikPrompt.aro-agents-for-copilot",
        "UtopikPrompt.aro-skills-for-copilot",
        "GitHub.copilot-chat",
      ];
      const missing = requiredExtensions.filter(
        (extensionId) => !vscode.extensions.getExtension(extensionId),
      );
      const inactive = requiredExtensions.filter((extensionId) => {
        const extension = vscode.extensions.getExtension(extensionId);
        return extension?.isActive === false;
      });

      if (missing.length === 0 && inactive.length === 0) {
        vscode.window.showInformationMessage("Aro Management: health check passed.");
      } else {
        const issues = [];
        if (missing.length > 0) {
          issues.push(`missing ${missing.length}`);
        }
        if (inactive.length > 0) {
          issues.push(`inactive ${inactive.length}`);
        }
        vscode.window.showWarningMessage(
          `Aro Management: health check found ${issues.join(" and ")} required extension(s).`,
        );
      }
      return text;
    }),
    vscode.commands.registerCommand("aro-mgmt.showAgentContent", async (item) => {
      const document = await vscode.workspace.openTextDocument(
        vscode.Uri.file(item.agent.filePath),
      );
      await vscode.window.showTextDocument(document, { preview: true });
    }),
    vscode.commands.registerCommand("aro-mgmt.copyDiagnostics", async () => {
      const text = refreshDiagnostics(false);
      await vscode.env.clipboard.writeText(text);
      vscode.window.showInformationMessage("Aro Management diagnostics copied.");
    }),
  );
}

function deactivate() { }

module.exports = { activate, deactivate };
