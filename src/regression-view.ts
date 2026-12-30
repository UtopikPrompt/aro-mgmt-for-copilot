import * as path from "node:path";
import {
  replaceAroWorkbenchMessageListener,
  showAroWorkbench,
  switchAroWorkbenchPage,
} from "./host/panels";

export function createRegressionView(options: {
  readonly vscode: typeof import("vscode");
  readonly runner: {
    readonly list?: () => Promise<unknown>;
    readonly listBatches?: () => Promise<unknown>;
    readonly readCatalog?: () => unknown | Promise<unknown>;
    readonly createBatch?: (input: unknown) => Promise<unknown>;
    readonly startBatchAutomation?: (batchId: string, preflight: unknown, options: unknown) => Promise<unknown>;
    readonly continueBatchAutomation?: (batchId: string, preflight: unknown, options: unknown) => Promise<unknown>;
    readonly rerunBatchAutomation?: (batchId: string, preflight: unknown, options: unknown) => Promise<unknown>;
    readonly deleteBatch?: (batchId: string) => Promise<unknown>;
    readonly resetRegressionState?: () => Promise<unknown>;
    readonly [key: string]: unknown;
  };
}) {
  const vscode = options.vscode;
  const runner = options.runner;
  let panel: import("vscode").WebviewPanel | null = null;
  let catalog: unknown = null;

  async function render(): Promise<void> {
    if (!panel) return;
    const runnerRecord = typeof runner === "object" && runner !== null
      ? runner
      : {};
    let runs: unknown = null;
    let batches: unknown = null;
    if (typeof runnerRecord.list === "function") {
      runs = await Promise.resolve(runnerRecord.list());
    }
    if (typeof runnerRecord.listBatches === "function") {
      batches = await Promise.resolve(runnerRecord.listBatches());
    }
    if (typeof runnerRecord.readCatalog === "function") {
      try {
        catalog = await Promise.resolve(runnerRecord.readCatalog());
      } catch (error) {
        catalog = {
          error: error instanceof Error ? error.message : String(error),
        };
      }
    }
    await panel.webview.postMessage({
      type: "state",
      page: "regressionRunner",
      payload: { status: { runs, batches }, catalog },
    });
  }

  async function show(): Promise<void> {
    const extensionUri = vscode.Uri.file(path.join(__dirname, ".."));
    if (panel) {
      switchAroWorkbenchPage(panel, extensionUri, "regressionRunner", "Regression");
      panel.reveal(vscode.ViewColumn.Active);
      await render();
      return;
    }
    panel = showAroWorkbench({
      vscode,
      extensionUri,
      page: "regressionRunner",
      title: "Regression",
    });
    panel.onDidDispose(() => { panel = null; });
    replaceAroWorkbenchMessageListener(panel, async (message: unknown) => {
      if (typeof message !== "object" || message === null || !("type" in message)) return;
      const messageRecord = message as Record<string, unknown>;
      if (message.type === "refresh") {
        await render();
        return;
      }
      if (message.type === "startBatch"
        && Array.isArray(messageRecord.catalogIds)
        && typeof runner.createBatch === "function"
        && typeof runner.startBatchAutomation === "function") {
        if (!isExplicitRegressionPreflight(messageRecord.preflight)) {
          await vscode.window.showErrorMessage(
            "Execution preflight requires explicit confirmation for execution, worktree preservation, and profile isolation.",
          );
          return;
        }
        const confirmation = await vscode.window.showWarningMessage(
          "Start the selected regression scenarios while preserving the worktree and using the isolated development profile?",
          { modal: true },
          "Confirm and start",
        );
        if (confirmation !== "Confirm and start") return;
        const created = await runner.createBatch({
          catalogIds: messageRecord.catalogIds,
          onFailPolicy: messageRecord.onFailPolicy,
        });
        const record = created && typeof created === "object"
          ? created as Record<string, unknown>
          : {};
        const batch = record.batch && typeof record.batch === "object"
          ? record.batch as Record<string, unknown>
          : null;
        if (typeof batch?.id === "string") {
          await runner.startBatchAutomation(
            batch.id,
            {
              confirmed: true,
              worktree: "preserved",
              profileIsolation: "user-attested",
            },
            { onFailPolicy: messageRecord.onFailPolicy },
          );
        } else {
          const reason = typeof record.reason === "string"
            ? record.reason
            : "The regression batch could not be created.";
          void vscode.window.showErrorMessage(reason);
        }
        await render();
        return;
      }
      if ((message.type === "continueBatch" || message.type === "rerunBatch")
        && typeof messageRecord.batchId === "string") {
        const operation = message.type === "continueBatch"
          ? runner.continueBatchAutomation
          : runner.rerunBatchAutomation;
        if (typeof operation !== "function") return;
        if (!isExplicitRegressionPreflight(messageRecord.preflight)) {
          await vscode.window.showErrorMessage(
            "Execution preflight requires explicit confirmation for execution, worktree preservation, and profile isolation.",
          );
          return;
        }
        const confirmation = await vscode.window.showWarningMessage(
          `${message.type === "continueBatch" ? "Continue" : "Rerun"} this regression batch while preserving the worktree and using the isolated development profile?`,
          { modal: true },
          message.type === "continueBatch" ? "Confirm and continue" : "Confirm and rerun",
        );
        const expected = message.type === "continueBatch"
          ? "Confirm and continue"
          : "Confirm and rerun";
        if (confirmation !== expected) return;
        await operation.call(
          runner,
          messageRecord.batchId,
          {
            confirmed: true,
            worktree: "preserved",
            profileIsolation: "user-attested",
          },
          { onFailPolicy: messageRecord.onFailPolicy },
        );
        await render();
        return;
      }
      if (message.type === "deleteBatch"
        && typeof messageRecord.batchId === "string"
        && typeof runner.deleteBatch === "function") {
        const confirmation = await vscode.window.showWarningMessage(
          "Delete this regression run?",
          { modal: true },
          "Delete regression run",
        );
        if (confirmation !== "Delete regression run") return;
        await runner.deleteBatch(messageRecord.batchId);
        await render();
        return;
      }
      if (message.type === "resetState"
        && typeof runner.resetRegressionState === "function") {
        const confirmation = await vscode.window.showWarningMessage(
          "Reset local regression state?",
          { modal: true },
          "Reset regression state",
        );
        if (confirmation !== "Reset regression state") return;
        await runner.resetRegressionState();
        await render();
      }
    });
    await render();
  }

  return {
    show,
    refresh: render,
  };
}

function isExplicitRegressionPreflight(value: unknown): boolean {
  if (typeof value !== "object" || value === null) return false;
  const record = value as Record<string, unknown>;
  return record.confirmed === true
    && record.worktreePreserved === true
    && record.profileIsolated === true;
}
