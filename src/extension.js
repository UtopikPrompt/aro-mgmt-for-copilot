const vscode = require("vscode");
const fs = require("node:fs");
const { collectDiagnostics } = require("./diagnostics");
const {
  AGENT_EXTENSION_ID,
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
  BENCHMARK_SOURCES,
  normalizeModelPolicy,
  normalizeDifficultyMap,
  resolveModelPolicy,
  benchmarkCandidates,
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
  const benchmarkApiKeyStatus = {
    openrouter: false,
    "artificial-analysis": false,
    huggingface: false,
    "swe-bench": true,
  };
  const agentExtension = vscode.extensions.getExtension(AGENT_EXTENSION_ID);
  const disabledAgents = context.globalState.get(DISABLED_AGENTS_KEY, []);

  if (agentExtension) {
    let agents = [];
    try {
      agents = applyAgentCatalog(getAgents(vscode, disabledAgents));
    } catch {
      agents = (agentExtension.packageJSON?.contributes?.chatAgents ?? []).map((agent) => ({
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
    return context.globalState.get(BENCHMARK_CACHE_KEY, {
      fetchedAt: null,
      items: [],
    });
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
    const secretKey = source.id === "openrouter"
      ? OPENROUTER_API_KEY_SECRET
      : source.id === "artificial-analysis"
        ? ARTIFICIAL_ANALYSIS_API_KEY_SECRET
        : HUGGINGFACE_API_KEY_SECRET;
    if (source.auth === "none") {
      void vscode.window.showInformationMessage(`${source.name} is public and does not require an API key.`);
      return;
    }
    const existingKey = await context.secrets.get(secretKey);
    const picked = await vscode.window.showQuickPick([
      { label: "Configure API key", value: "configure-key" },
      ...(existingKey ? [{ label: "Clear API key", value: "clear-key" }] : []),
    ], { placeHolder: `${source.name} API key` });
    if (!picked) return;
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
    if (!BENCHMARK_SOURCES.some((source) => source.id === sourceId)) return;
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
      (source) => sourceConfig[source.id]?.enabled,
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
          items = (Array.isArray(body?.data) ? body.data : body?.models ?? [])
            .map((item) => ({
              model_id: item.slug ?? item.id ?? item.model_id,
              name: item.name ?? item.model_name ?? item.slug,
              intelligence_index: item.intelligence_index,
              coding_index: item.coding_index,
              score: item.score,
              rank: item.rank,
              task_type: "engineering",
              source: "Artificial Analysis",
            }));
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
              task_type: datasetId.includes("livecode") ? "engineering" : "intelligence",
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
        : (typeof entry?.source === "string" && entry.source.trim()
          ? entry.source.trim()
          : "Aro");
      if (!entry || typeof entry.domain !== "string" || !entry.domain.trim()) {
        return {
          ...agent,
          domain: agent.domain || "Miscellaneous",
          provider,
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
        const resolved = resolveModelPolicy(getModelPolicy(), {
          ...input,
          workspaceId: getWorkspaceKey(),
        });
        if (resolved.source === "none") {
          return {
            difficulty: input.difficulty,
            configured: false,
            eligible: false,
          };
        }
        let available = [];
        try {
          available = await vscode.lm.selectChatModels();
        } catch {
          available = [];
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

    const modelOptions = available
      .slice()
      .sort((left, right) =>
        `${left.name ?? left.id}`.localeCompare(right.name ?? right.id),
      )
      .map((model) => ({
        id: model.id,
        vendor: model.vendor,
        name: model.name ?? model.id,
      }));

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
      const map = currentMap();
      const benchmarkCache = getBenchmarkCache();
      const benchmarkStatus = benchmarkCache.fetchedAt
        ? `Benchmarks cached ${benchmarkCache.fetchedAt}`
        : "Benchmark cache empty";
      const tabButtons = tabs.map((tab) => {
        const active = tab.targetType === activeTargetType
          && tab.targetId === activeTargetId;
        return `<button class="tab ${active ? "active" : ""}" data-target-type="${escapeHtml(tab.targetType)}" data-target-id="${escapeHtml(tab.targetId)}">${escapeHtml(tab.label)}</button>`;
      }).join("");

      const childAgents = activeTargetType === "domain"
        ? (agentsByDomain[activeTargetId] ?? [])
        : (groups.orchestrator ?? []).map((agent) => ({
            id: agent.id,
            name: agent.name,
            enabled: agent.enabled,
            filePath: agent.filePath,
            domain: agent.domain,
            provenance: agent.provenance,
            runtimeStatus: agent.runtimeStatus,
          }));

      const agentRows = childAgents.length > 0
        ? childAgents.map((agent) => `
            <li class="agent-row ${selectedAgent?.id === agent.id ? "selected" : ""}" data-agent-id="${escapeHtml(agent.id)}" tabindex="0" role="button" aria-expanded="${selectedAgent?.id === agent.id}">
              <span class="status ${agent.enabled ? "enabled" : "disabled"}"></span>
              <span>${escapeHtml(agent.name)}</span>
              <span class="agent-id">${escapeHtml(agent.provenance || agent.id)}</span>
            </li>`).join("")
        : '<li class="empty">No agents in this group.</li>';

      const difficultyRows = ["easy", "standard", "complex"].map((difficulty) => {
        const selected = map[difficulty];
        const options = modelOptions.map((model) => {
          const isSelected = selected?.id === model.id
            && selected?.vendor === model.vendor;
          return `<option value="${escapeHtml(`${model.vendor}/${model.id}`)}" ${isSelected ? "selected" : ""}>${escapeHtml(model.name)} (${escapeHtml(model.vendor)})</option>`;
        }).join("");
        const label = difficulty[0].toUpperCase() + difficulty.slice(1);
        const inheritance = activeTargetType === "domain"
          ? "Inherit workspace/system default"
          : activeTargetType === "workspace"
            ? "Inherit system default"
            : "Not configured";
        return `
          <label class="difficulty">
            <span>${label}</span>
            <select data-difficulty="${difficulty}">
              <option value="">${inheritance}</option>
              ${options}
            </select>
          </label>`;
      }).join("");

      const activeLabel = activeTargetType === "system"
        ? "System"
        : activeTargetType === "workspace"
          ? "Workspace"
          : activeTargetId;

      const detailHtml = selectedAgent
        ? (() => {
            const details = readAgentDetails(selectedAgent);
            return `
              <section class="agent-detail">
                <div class="detail-header">
                  <h3>${escapeHtml(details.name)}</h3>
                  <span class="detail-state ${details.enabled ? "enabled" : "disabled"}">${details.enabled ? "Enabled" : "Disabled"}</span>
                </div>
                <div class="form-grid">
                  <label>
                    <span>Name</span>
                    <input type="text" value="${escapeHtml(details.name)}" readonly>
                  </label>
                  <label>
                    <span>Agent ID</span>
                    <input type="text" value="${escapeHtml(details.id)}" readonly>
                  </label>
                  <label>
                    <span>Domain</span>
                    <input type="text" value="${escapeHtml(details.domain)}" readonly>
                  </label>
                  <label>
                    <span>Model</span>
                    <input type="text" value="${escapeHtml(details.model || "Inherited / harness default")}" readonly>
                  </label>
                  <label>
                    <span>Source</span>
                    <input type="text" value="${escapeHtml(details.provenance || "Unknown")}" readonly>
                  </label>
                  <label>
                    <span>Runtime status</span>
                    <input type="text" value="${escapeHtml(details.runtimeStatus || "Not verified")}" readonly>
                  </label>
                  <label class="wide">
                    <span>Description</span>
                    <textarea rows="3" readonly>${escapeHtml(details.description)}</textarea>
                  </label>
                  <label class="wide">
                    <span>Tools</span>
                    <input type="text" value="${escapeHtml(details.tools)}" readonly>
                  </label>
                  <label class="wide">
                    <span>Agent definition</span>
                    <textarea class="source" rows="32" readonly>${escapeHtml(details.source)}</textarea>
                  </label>
                </div>
              </section>`;
          })()
        : "";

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
              }
              .difficulty span {
                color: var(--vscode-descriptionForeground);
                font-size: 12px;
                font-weight: 600;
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
                  <span class="policy-status">${escapeHtml(benchmarkStatus)} · Configured policy · Runtime resolution not verified</span>
                </div>
                <div class="difficulty-grid">
                  ${difficultyRows}
                </div>
                <div class="actions">
                  <button class="action primary" id="save">Save</button>
                  <button class="action" id="reset">${activeTargetType === "domain" ? "Reset to workspace/system default" : activeTargetType === "workspace" ? "Reset to system default" : "Reset"}</button>
                </div>
              </section>
              <header class="agents-header">
                <h2>${escapeHtml(activeLabel)} agents</h2>
              </header>
              <ul class="agents">${agentRows}</ul>
              ${detailHtml}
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
              document.querySelectorAll(".agent-row").forEach((row) => {
                const openAgent = () => {
                  vscode.postMessage({
                    type: "openAgent",
                    agentId: row.dataset.agentId,
                  });
                };
                row.addEventListener("click", openAgent);
                row.addEventListener("keydown", (event) => {
                  if (event.key === "Enter" || event.key === " ") {
                    event.preventDefault();
                    openAgent();
                  }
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
      if (message.type === "openAgent") {
        selectedAgent = selectedAgent?.id === message.agentId
          ? null
          : agentsById.get(message.agentId) ?? null;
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
        statusNode(
          "Benchmarks",
          benchmarkCache.fetchedAt
            ? `${benchmarkCache.items.length} cached · ${benchmarkCache.fetchedAt}`
            : "Cache empty",
          benchmarkCache.fetchedAt ? "database" : "circle-outline",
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
        ...recentRouting,
      ]);

      const modelPolicy = sectionNode("Model Policy", "settings-gear", [
        statusNode("System defaults", `${Object.keys(policy.system).length} difficulty levels`, "globe"),
        statusNode("Workspace defaults", `${Object.keys(workspacePolicy).length} difficulty levels`, "folder"),
        statusNode("Domain defaults", `${Object.keys(policy.domains).length} domains`, "library"),
        statusNode("Configured policy", "Domain → Workspace → System", "arrow-both"),
      ]);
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
              `${ownedAgents.length} managed · ${externalAgents.length} external · ${catalogDomains.size} domains`,
              "gear",
            );
            settings.command = {
              command: "aro-mgmt.openAgentCatalog",
              title: "Open Agent Catalog Settings",
            };
            return settings;
          })(),
          ...groupAgentsByProvider(agents).map((provider) => {
            const providerIcon = provider.name === "Aro"
              ? "extensions"
              : provider.name === "Workspace"
                ? "folder"
                : provider.name === "User"
                  ? "account"
                  : "plug";
            return sectionNode(
              provider.name,
              providerIcon,
              provider.members.map((agent) => toAgentNode(agent, {
                checkable: agent.manageable !== false,
                description: agent.manageable === false
                  ? "External · discovered"
                  : agent.domain || "Miscellaneous",
              })),
            );
          }),
        ],
      );
      agentCatalog.contextValue = "agentCatalog";

      const benchmarks = sectionNode("Benchmarks", "database", [
        statusNode(
          "Cache",
          benchmarkCache.fetchedAt
            ? `${benchmarkCache.items.length} items · ${benchmarkCache.fetchedAt}`
            : "Empty",
          benchmarkCache.fetchedAt ? "database" : "circle-outline",
        ),
        (() => {
          const sourceConfig = getBenchmarkSourceConfig();
          const sources = sectionNode("Sources", "cloud", BENCHMARK_SOURCES.map((sourceDefinition) => {
            const sourceId = sourceDefinition.id;
            const source = BENCHMARK_SOURCES.find((item) => item.id === sourceId);
            const config = sourceConfig[sourceId];
            const sourceNode = statusNode(
              source.name,
              config.enabled ? "Enabled" : "Disabled",
              null,
            );
            sourceNode.benchmarkSource = {
              id: sourceId,
              enabled: config.enabled,
            };
            sourceNode.contextValue = "benchmarkSource";
            sourceNode.benchmarkSourceId = sourceId;
            sourceNode.checkboxState = config.enabled
              ? vscode.TreeItemCheckboxState.Checked
              : vscode.TreeItemCheckboxState.Unchecked;
            sourceNode.description = [
              config.enabled ? "Enabled" : "Disabled",
              benchmarkApiKeyStatus[sourceId]
                ? "Key configured"
                : source.auth === "secret"
                  ? "Key required"
                  : "Key optional",
            ].join(" · ");
            return sourceNode;
          }));
          return sources;
        })(),
      ]);
      benchmarks.contextValue = "benchmarks";

      return [overview, routingHealth, modelPolicy, agentCatalog, benchmarks];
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

function deactivate() {}

module.exports = { activate, deactivate };
