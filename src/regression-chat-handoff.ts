const CHAT_MODE = "Aro";
const ARO_CHAT_MODE = CHAT_MODE;

function exactIdLine(query: unknown, label: string, value: unknown): boolean {
  if (typeof query !== "string") return false;
  return typeof value === "string"
    && Boolean(value.trim())
    && query.split(/\r?\n/).includes(`${label}: ${value}`);
}

export interface RegressionChatHandoffOptions {
  readonly query?: unknown;
  readonly prompt?: unknown;
  readonly scenarioPrompt?: unknown;
  readonly runId?: unknown;
  readonly correlationId?: unknown;
  readonly requestId?: unknown;
  readonly callback: Promise<unknown>;
  readonly onHandoff?: () => void;
}

function createRegressionChatHandoff(vscode: typeof import("vscode")) {
  return async function openRegressionChat({
    query,
    prompt,
    scenarioPrompt,
    runId,
    correlationId,
    requestId,
    callback,
    onHandoff,
  }: RegressionChatHandoffOptions): Promise<unknown> {
    let resolvedQuery = typeof query === "string" ? query : "";
    if (!resolvedQuery.trim()) {
      const suppliedPrompt = typeof scenarioPrompt === "string"
        ? scenarioPrompt
        : typeof prompt === "string"
          ? prompt
          : "";
      if (typeof runId !== "string" || !runId.trim()
        || typeof correlationId !== "string" || !correlationId.trim()
        || typeof requestId !== "string" || !requestId.trim()
        || typeof suppliedPrompt !== "string" || !suppliedPrompt.trim()) {
        throw new TypeError("A regression Chat query or exact regression identifiers and scenario prompt are required.");
      }
      resolvedQuery = [
        `Run ID: ${runId}`,
        `Correlation ID: ${correlationId}`,
        `Request ID: ${requestId}`,
        suppliedPrompt,
      ].join("\n");
    }
    if (runId && !exactIdLine(resolvedQuery, "Run ID", runId)
      || correlationId && !exactIdLine(resolvedQuery, "Correlation ID", correlationId)
      || requestId && !exactIdLine(resolvedQuery, "Request ID", requestId)) {
      throw new TypeError("The regression Chat query does not contain the exact run identifiers.");
    }
    if (typeof scenarioPrompt === "string"
      && scenarioPrompt.trim()
      && !resolvedQuery.includes(scenarioPrompt)) {
      throw new TypeError("The regression Chat query does not contain the supplied scenario prompt.");
    }
    if (!callback || typeof callback.then !== "function") {
      throw new TypeError("A regression completion callback promise is required.");
    }
    await vscode.commands.executeCommand("workbench.action.chat.newChat");
    await vscode.commands.executeCommand("workbench.action.chat.open", {
      mode: CHAT_MODE,
      query: resolvedQuery,
      isPartialQuery: false,
    });
    onHandoff?.();
    return callback;
  };
}

export { ARO_CHAT_MODE,
  CHAT_MODE,
  createRegressionChatHandoff, };