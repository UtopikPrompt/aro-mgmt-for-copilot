import * as path from "node:path";
import { createRegressionStatusView } from "../regression-status-view";
import { isRecord, normalizeError } from "./shared";

export interface RegressionOrchestrationOptions {
  readonly vscode: typeof import("vscode");
  readonly context: import("vscode").ExtensionContext;
  readonly output: import("vscode").OutputChannel;
  readonly createLanguageModelToolResult: (
    value: JsonRecord,
  ) => import("vscode").LanguageModelToolResult;
  readonly timingEnabled: boolean;
}

type JsonRecord = Record<string, unknown>;

export async function createRegressionOrchestration(
  options: RegressionOrchestrationOptions,
) {
  const { vscode, context, output } = options;
  const statusView = createRegressionStatusView({ vscode });
  const contributionIds = {
    openCommand: ["aro-mgmt", "openRegressionRunner"].join("."),
    runCommand: ["aro-mgmt", "runRegression"].join("."),
  };
  const loadedManifest = context.extension?.packageJSON ?? {};
  const loadedCommands = isRecord(loadedManifest)
    && isRecord(loadedManifest.contributes)
    && Array.isArray(loadedManifest.contributes.commands)
    ? loadedManifest.contributes.commands
    : [];
  const loadedActivationEvents = isRecord(loadedManifest)
    && Array.isArray(loadedManifest.activationEvents)
    ? loadedManifest.activationEvents
    : [];
  const contributionsLoaded = options.timingEnabled
    && loadedCommands.some((entry: unknown) =>
      isRecord(entry) && entry.command === contributionIds.runCommand)
    && loadedActivationEvents.includes(`onCommand:${contributionIds.runCommand}`);

  let runner: any = null;
  let view: { show: () => Promise<void>; refresh: () => Promise<void> } | null = null;

  if (contributionsLoaded) {
    const { createRegressionRunner } = await import("../regression-runner");
    const { createRegressionChatHandoff } = await import("../regression-chat-handoff");
    const { createRegressionView } = await import("../regression-view");
    const openRegressionChat = createRegressionChatHandoff(vscode);
    runner = createRegressionRunner({
      stateStore: context.workspaceState,
      catalogPath: path.join(context.extensionPath, "docs", "testing", "regression-prompts.md"),
      execute: async (request: unknown) => {
        if (!isRegressionExecutionRequest(request)) {
          throw new Error("Invalid local regression execution request.");
        }
        const {
          query,
          scenarioPrompt,
          runId,
          correlationId,
          requestId,
          callback,
          signal,
          onHandoff,
        } = request;
        if (signal.aborted) {
          throw new Error("The local regression handoff was cancelled.");
        }
        const abort = new Promise((_, reject) => {
          signal.addEventListener("abort", () => {
            reject(new Error("The local regression handoff was cancelled or expired."));
          }, { once: true });
        });
        return Promise.race([
          openRegressionChat({
            query,
            scenarioPrompt,
            runId,
            correlationId,
            requestId,
            callback,
            onHandoff,
          }),
          abort,
        ]);
      },
    });
    context.subscriptions.push(vscode.lm.registerTool("aroCompleteRegressionAttempt", {
      async invoke({ input }: { input: unknown }) {
        if (!runner) throw new Error("The local regression runner is unavailable.");
        return options.createLanguageModelToolResult(
          await runner.complete(input),
        );
      },
    }));
    view = createRegressionView({ vscode, runner });
  }

  async function collectActiveCorrelationIds(): Promise<string[]> {
    if (!runner) return [];
    const listed: unknown = await runner.list();
    if (!Array.isArray(listed)) return [];
    const ids: string[] = [];
    for (const run of listed) {
      if (!isRecord(run) || !Array.isArray(run.attempts)) continue;
      for (const attempt of run.attempts) {
        if (!isRecord(attempt)
          || typeof attempt.state !== "string"
          || typeof attempt.correlationId !== "string"
          || !["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state)) continue;
        ids.push(attempt.correlationId);
      }
    }
    return ids;
  }

  async function execute(optionsInput: unknown): Promise<unknown> {
    if (!runner) {
      return {
        accepted: false,
        outcome: "EXECUTION_FAILED",
        reason: "The local regression runner is unavailable.",
      };
    }
    const input = isRecord(optionsInput) ? optionsInput : {};
    try {
      const runnerResult = ["rerunBatchAutomation", "rerunBatch"].includes(
        typeof input.action === "string" ? input.action : "",
      )
        ? await runner.rerunBatchAutomation(
          input.batchId,
          input.preflight,
          {
            onFailPolicy: input.onFailPolicy ?? input.onFail,
            stopAfterThreeFails: input.stopAfterThreeFails,
          },
        )
        : input.action === "startBatchAutomation"
          ? await runner.startBatchAutomation(
            input.batchId,
            input.preflight,
            {
              onFailPolicy: input.onFailPolicy ?? input.onFail,
              stopAfterThreeFails: input.stopAfterThreeFails,
            },
          )
          : ["continueBatchAutomation", "continueBatch"].includes(
            typeof input.action === "string" ? input.action : "",
          )
            ? await runner.continueBatchAutomation(
              input.batchId,
              input.preflight,
              {
                onFailPolicy: input.onFailPolicy ?? input.onFail,
                stopAfterThreeFails: input.stopAfterThreeFails,
              },
            )
            : await runner.begin({
              catalogId: input.catalogId,
              runId: input.runId,
              batchId: input.batchId,
              preflight: input.preflight,
              explicitConfirmation: input.explicitConfirmation,
            });
      const resultRecord = isRecord(runnerResult) ? runnerResult : null;
      if (!resultRecord) {
        throw new Error("Regression runner did not return a result object.");
      }
      if (!["AWAITING_CALLBACK", "PASS", "FAIL", "SKIPPED"]
        .includes(typeof resultRecord.outcome === "string" ? resultRecord.outcome : "")) {
        const reason = Array.isArray(resultRecord.errors)
          ? resultRecord.errors
            .filter((entry): entry is string => typeof entry === "string")
            .join(" ")
          : "Regression execution did not complete.";
        output.appendLine(
          `[Aro Management regression] ERROR execution incomplete: ${String(resultRecord.outcome)}: ${reason}`,
        );
        await view?.refresh();
        return {
          accepted: false,
          outcome: typeof resultRecord.outcome === "string"
            ? resultRecord.outcome
            : "EXECUTION_FAILED",
          reason,
          activeCorrelationIds: await collectActiveCorrelationIds(),
          runId: typeof resultRecord.runId === "string" ? resultRecord.runId : undefined,
          correlationId: typeof resultRecord.correlationId === "string"
            ? resultRecord.correlationId
            : undefined,
          requestId: typeof resultRecord.requestId === "string"
            ? resultRecord.requestId
            : undefined,
        };
      }
      await view?.refresh();
      return {
        accepted: true,
        outcome: typeof resultRecord.outcome === "string" ? resultRecord.outcome : "UNKNOWN",
        runId: typeof resultRecord.runId === "string" ? resultRecord.runId : undefined,
        correlationId: typeof resultRecord.correlationId === "string"
          ? resultRecord.correlationId
          : undefined,
        requestId: typeof resultRecord.requestId === "string"
          ? resultRecord.requestId
          : undefined,
      };
    } catch (error) {
      const caught = normalizeError(error);
      const caughtRecord = isRecord(error) ? error : null;
      output.appendLine(
        `[Aro Management regression] ERROR execution failed: ${caught.message
          || "runner did not return an accepted result."}`,
      );
      await view?.refresh();
      return {
        accepted: false,
        outcome: "EXECUTION_FAILED",
        reason: caught.message || "Regression Language Model execution failed.",
        activeCorrelationIds: await collectActiveCorrelationIds(),
        runId: typeof caughtRecord?.runId === "string" ? caughtRecord.runId : undefined,
        correlationId: typeof caughtRecord?.correlationId === "string"
          ? caughtRecord.correlationId
          : undefined,
        requestId: typeof caughtRecord?.requestId === "string"
          ? caughtRecord.requestId
          : undefined,
      };
    }
  }

  return {
    runner,
    view,
    statusView,
    contributionIds,
    collectActiveCorrelationIds,
    execute,
  };
}

function isRegressionExecutionRequest(value: unknown): value is {
  query: string;
  scenarioPrompt: string;
  runId: string;
  correlationId: string;
  requestId: string;
  callback: Promise<unknown>;
  signal: AbortSignal;
  onHandoff: () => void;
} {
  if (!isRecord(value)) return false;
  return typeof value.query === "string"
    && typeof value.scenarioPrompt === "string"
    && typeof value.runId === "string"
    && typeof value.correlationId === "string"
    && typeof value.requestId === "string"
    && value.callback instanceof Promise
    && value.signal instanceof AbortSignal
    && typeof value.onHandoff === "function";
}
