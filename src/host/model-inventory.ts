import * as vscode from "vscode";
import { aggregateAroHealth } from "../health-status";
import {
  MODEL_INVENTORY_SNAPSHOT_KEY,
  MODEL_INVENTORY_SNAPSHOT_TTL_MS,
  createModelInventorySnapshot,
  normalizeModelInventorySelection,
  readFreshModelInventorySnapshot,
  readModelInventorySnapshot,
  reconcileLiveModelInventory,
  isLiveModelInventory,
  type ModelInventoryState,
  type ModelInventorySnapshot,
  type ModelInventoryRecord,
} from "../model-inventory-snapshot";
import {
  createModelPolicyInventoryCancellationError,
  normalizeError,
  waitForModelPolicyInventory,
  isRecord,
} from "./shared";

const MODEL_POLICY_INVENTORY_TIMEOUT_MS = 10_000;

export interface ModelInventoryView {
  inventoryStatus: string;
  inventoryAgeMs: number | null;
  inventoryCheckedAt?: string;
  inventoryState?: string;
  modelsSource?: string;
  models?: readonly (ModelInventoryRecord | { vendor: string; id: string; name?: string })[];
  reason?: string;
  pending?: boolean;
  lateAllowed?: boolean;
  rejected?: boolean;
  [key: string]: unknown;
}

export interface ModelInventoryCommitResult {
  models: readonly ModelInventoryRecord[];
  snapshot: ModelInventorySnapshot;
  committed: boolean;
  [key: string]: unknown;
}

export interface ModelInventoryPendingResult {
  pending: true;
  lateAllowed: true;
  state: "PENDING_LATE_ALLOWED";
  models: readonly ModelInventoryRecord[];
  [key: string]: unknown;
}

export type ModelInventoryGenerationResult =
  | ModelInventoryCommitResult
  | ModelInventoryPendingResult;

export interface ModelInventorySettlementEvent {
  generationId: number;
  state: "SUCCEEDED" | "REJECTED";
}

export interface ModelInventoryGeneration {
  id: number;
  state: "ACTIVE" | "PENDING_LATE_ALLOWED" | "SUCCEEDED" | "REJECTED";
  deadlineAt: number;
  timer: ReturnType<typeof setTimeout> | null;
  error: Error | null;
  waitersReleased: boolean;
  hostOperation: Promise<readonly vscode.LanguageModelChat[]> | null;
  operation?: Promise<ModelInventoryGenerationResult>;
  resolve?: (value: ModelInventoryGenerationResult) => void;
  reject?: (error: Error) => void;
  result?: ModelInventoryGenerationResult;
}

export interface ModelInventoryLifecycleOptions {
  readonly vscode: typeof import("vscode");
  readonly context: vscode.ExtensionContext;
  readonly selectModels: () => Thenable<readonly vscode.LanguageModelChat[]>;
  readonly getPluginSupportStatus: () => string | null;
  readonly getRoutingEnabled: () => boolean;
}

export class ModelInventoryLifecycle {
  readonly settlementChanges = new vscode.EventEmitter<ModelInventorySettlementEvent>();
  readonly statusBar = vscode.window.createStatusBarItem(
    "aro-mgmt.modelInventory",
    vscode.StatusBarAlignment.Right,
    1000000,
  );

  private sequence = 0;
  private snapshotWriteQueue: Promise<boolean> = Promise.resolve(false);
  private active: ModelInventoryGeneration | null = null;
  private terminal: ModelInventoryGeneration | null = null;

  constructor(private readonly options: ModelInventoryLifecycleOptions) {
    this.statusBar.command = "aro-mgmt.openControlCenter";
    options.context.subscriptions.push(
      this.settlementChanges,
      this.statusBar,
    );
  }

  get activeGeneration(): ModelInventoryGeneration | null {
    return this.active;
  }

  get terminalGeneration(): ModelInventoryGeneration | null {
    return this.terminal;
  }

  private isActive(generation: ModelInventoryGeneration): boolean {
    return this.active === generation
      && ["ACTIVE", "PENDING_LATE_ALLOWED"].includes(generation.state);
  }

  private toView(state: ModelInventoryState): ModelInventoryView {
    return {
      inventoryStatus: state.inventoryStatus,
      inventoryAgeMs: state.inventoryAgeMs,
      ...(state.inventoryCheckedAt !== undefined
        ? { inventoryCheckedAt: state.inventoryCheckedAt }
        : {}),
      ...(state.inventoryStatus === "cached-fresh"
        || state.inventoryStatus === "cached-stale"
        ? (state.modelsSource
          ? { modelsSource: state.modelsSource }
          : {})
        : {}),
      ...("models" in state && state.models
        ? { models: state.models }
        : {}),
      ...("inventoryState" in state && state.inventoryState
        ? { inventoryState: state.inventoryState }
        : {}),
      ...("reason" in state && state.reason
        ? { reason: state.reason }
        : {}),
    };
  }

  readStored(value: unknown): ModelInventoryView {
    return this.toView(readFreshModelInventorySnapshot(value));
  }

  readCurrent(value: unknown): ModelInventoryView {
    const terminal = this.terminal;
    if (terminal?.state === "REJECTED") {
      return {
        inventoryStatus: "unavailable",
        inventoryState: "REJECTED",
        inventoryAgeMs: null,
        rejected: true,
        reason: terminal.error?.message
          ?? "The VS Code Chat model inventory request was rejected.",
      };
    }
    const liveInventory = reconcileLiveModelInventory(value, terminal);
    if (liveInventory) return this.toView(liveInventory);
    if (this.active) {
      if (this.active.state === "PENDING_LATE_ALLOWED") {
        return {
          inventoryStatus: "pending",
          inventoryState: "PENDING_LATE_ALLOWED",
          inventoryAgeMs: null,
          pending: true,
          lateAllowed: true,
          reason: "The VS Code Chat model inventory request is still pending after 10 seconds.",
        };
      }
      return this.toView(readFreshModelInventorySnapshot(undefined));
    }
    return this.readStored(value);
  }

  private settle(
    generation: ModelInventoryGeneration,
    state: "SUCCEEDED" | "REJECTED",
    value: ModelInventoryCommitResult | undefined,
    error: unknown = undefined,
  ): boolean {
    if (!this.isActive(generation)) return false;
    generation.state = state;
    this.terminal = generation;
    this.active = null;
    if (generation.timer !== null) clearTimeout(generation.timer);
    if (error) {
      generation.error = normalizeError(error);
      if (!generation.waitersReleased) generation.reject?.(generation.error);
    } else {
      if (value) generation.result = value;
      if (!generation.waitersReleased && value) generation.resolve?.(value);
    }
    generation.waitersReleased = true;
    this.settlementChanges.fire({
      generationId: generation.id,
      state,
    });
    this.updateStatusBar();
    return true;
  }

  private timeout(generation: ModelInventoryGeneration): boolean {
    if (!this.isActive(generation) || generation.state !== "ACTIVE") return false;
    generation.state = "PENDING_LATE_ALLOWED";
    if (generation.timer !== null) clearTimeout(generation.timer);
    generation.result = {
      pending: true,
      lateAllowed: true,
      state: "PENDING_LATE_ALLOWED",
      models: [],
    };
    generation.resolve?.(generation.result);
    this.updateStatusBar();
    generation.waitersReleased = true;
    return true;
  }

  private async commit(
    generation: ModelInventoryGeneration,
    selectedModels: readonly vscode.LanguageModelChat[],
  ): Promise<void> {
    if (!this.isActive(generation)) return;
    let normalized;
    try {
      normalized = normalizeModelInventorySelection(selectedModels);
    } catch (error) {
      this.settle(generation, "REJECTED", undefined, error);
      return;
    }
    if (!this.isActive(generation)) return;
    const snapshot = createModelInventorySnapshot(normalized.identities);
    const committed = await (this.snapshotWriteQueue =
      this.snapshotWriteQueue.catch(() => {}).then(async () => {
        if (!this.isActive(generation)) return false;
        await this.options.context.workspaceState.update(
          MODEL_INVENTORY_SNAPSHOT_KEY,
          snapshot,
        );
        return this.isActive(generation);
      }));
    if (!committed || !this.isActive(generation)) return;
    this.settle(generation, "SUCCEEDED", {
      models: normalized.uniqueModels,
      snapshot,
      committed: true,
    });
  }

  private start(): ModelInventoryGeneration {
    const generation: ModelInventoryGeneration = {
      id: ++this.sequence,
      state: "ACTIVE",
      deadlineAt: Date.now() + MODEL_POLICY_INVENTORY_TIMEOUT_MS,
      timer: null,
      error: null,
      waitersReleased: false,
      hostOperation: null,
    };
    generation.operation = new Promise<ModelInventoryGenerationResult>((resolve, reject) => {
      generation.resolve = resolve;
      generation.reject = (error) => reject(normalizeError(error));
    });
    void generation.operation.catch(() => {});
    this.active = generation;
    this.updateStatusBar();
    generation.timer = setTimeout(
      () => this.timeout(generation),
      MODEL_POLICY_INVENTORY_TIMEOUT_MS,
    );
    let selection;
    try {
      selection = this.options.selectModels();
    } catch (error) {
      this.settle(generation, "REJECTED", undefined, error);
      return generation;
    }
    generation.hostOperation = Promise.resolve(selection);
    generation.hostOperation.then(
      (selectedModels) => {
        void this.commit(generation, selectedModels)
          .catch((error) =>
            this.settle(generation, "REJECTED", undefined, error));
      },
      (error) => {
        this.settle(generation, "REJECTED", undefined, error);
      },
    );
    return generation;
  }

  refresh({
    token,
    force = false,
    explicitRefresh = false,
  }: {
    token?: vscode.CancellationToken;
    force?: boolean;
    explicitRefresh?: boolean;
  } = {}): Promise<ModelInventoryGenerationResult> {
    this.updateStatusBar();
    if (token?.isCancellationRequested) {
      return Promise.reject(createModelPolicyInventoryCancellationError());
    }
    if (this.active) {
      if (!this.active.operation) {
        return Promise.reject(createModelPolicyInventoryCancellationError());
      }
      return waitForModelPolicyInventory(this.active.operation, token);
    }
    const terminal = this.terminal;
    if (!force && terminal?.state === "SUCCEEDED") {
      const inventory = this.readCurrent(
        this.options.context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY),
      );
      const terminalResult = terminal.result;
      if (inventory.inventoryStatus === "cached-fresh"
        && typeof inventory.inventoryAgeMs === "number"
        && inventory.inventoryAgeMs < MODEL_INVENTORY_SNAPSHOT_TTL_MS
        && terminalResult
        && "snapshot" in terminalResult
        && isRecord(terminalResult.snapshot)
        && typeof terminalResult.snapshot.checkedAt === "string"
        && inventory.inventoryCheckedAt === terminalResult.snapshot.checkedAt) {
        return waitForModelPolicyInventory(Promise.resolve(terminalResult), token);
      }
    }
    if (terminal && !force && !explicitRefresh) {
      if (terminal.state === "REJECTED") {
        return waitForModelPolicyInventory(
          Promise.reject(
            terminal.error
              ?? new Error("Live model inventory refresh requires an explicit retry."),
          ),
          token,
        );
      }
    }
    const generation = this.start();
    if (!generation.operation) {
      return Promise.reject(createModelPolicyInventoryCancellationError());
    }
    return waitForModelPolicyInventory(generation.operation, token);
  }

  private formatAge(ageMs: number | null | undefined): string {
    if (typeof ageMs !== "number" || !Number.isFinite(ageMs) || ageMs < 0) return "unknown";
    if (ageMs < 1_000) return "< 1 second";
    const seconds = Math.floor(ageMs / 1_000);
    if (seconds < 60) return `${seconds} second${seconds === 1 ? "" : "s"}`;
    const minutes = Math.floor(seconds / 60);
    if (minutes < 60) return `${minutes} minute${minutes === 1 ? "" : "s"}`;
    const hours = Math.floor(minutes / 60);
    if (hours < 24) return `${hours} hour${hours === 1 ? "" : "s"}`;
    const days = Math.floor(hours / 24);
    return `${days} day${days === 1 ? "" : "s"}`;
  }

  private summarizeModels(inventory: ModelInventoryView): {
    modelCount: number;
    providerCount: number;
  } {
    const models = Array.isArray(inventory?.models) ? inventory.models : [];
    const providers = new Set(
      models
        .map((model) => typeof model?.vendor === "string" ? model.vendor.trim() : "")
        .filter(Boolean),
    );
    return { modelCount: models.length, providerCount: providers.size };
  }

  private setTooltip(lines: readonly string[]): void {
    if (typeof vscode.MarkdownString === "function") {
      const tooltip = new vscode.MarkdownString(lines.join("\n\n"));
      tooltip.supportThemeIcons = true;
      tooltip.isTrusted = true;
      this.statusBar.tooltip = tooltip;
      return;
    }
    this.statusBar.tooltip = lines.join("\n");
  }

  updateStatusBar(): void {
    const storedValue = this.options.context.workspaceState.get(MODEL_INVENTORY_SNAPSHOT_KEY);
    const inventory = this.readCurrent(storedValue);
    const storedInventory = this.toView(readModelInventorySnapshot(storedValue));
    const fallbackInventory =
      this.terminal?.state === "REJECTED"
        && ["cached-fresh", "cached-stale"].includes(storedInventory.inventoryStatus)
        ? storedInventory
        : inventory;
    const countInventory =
      fallbackInventory?.models
        ? fallbackInventory
        : storedInventory?.models
          ? storedInventory
          : inventory;
    const { modelCount, providerCount } = this.summarizeModels(countInventory);
    const copilotExtension = vscode.extensions.getExtension("GitHub.copilot-chat");
    const copilotPresent = Boolean(copilotExtension);
    const copilotActive = copilotExtension
      ? copilotExtension.isActive !== false
      : false;
    let routingEnabled = true;
    try {
      routingEnabled = this.options.getRoutingEnabled();
    } catch {
      routingEnabled = false;
    }
    const healthState = aggregateAroHealth({
      copilotPresent,
      copilotActive,
      pluginSupport: this.options.getPluginSupportStatus(),
      inventory,
      activeGeneration: this.active ?? undefined,
      terminalGeneration: this.terminal ?? undefined,
      routingEnabled,
    });
    this.statusBar.text = `$(aro-logo) ${healthState}`;
    const snapshotCheckedAt = inventory.inventoryCheckedAt
      ?? storedInventory.inventoryCheckedAt
      ?? fallbackInventory.inventoryCheckedAt;
    const snapshotAge = inventory.inventoryAgeMs
      ?? storedInventory.inventoryAgeMs
      ?? fallbackInventory.inventoryAgeMs;
    const checkedText = snapshotCheckedAt
      ? `Last checked: ${snapshotCheckedAt} (${this.formatAge(snapshotAge)} ago)`
      : "Last checked: never";
    const refreshState = this.active?.state
      ?? this.terminal?.state
      ?? "NOT_STARTED";
    let inventoryEvidence = "Inventory: unknown";
    if (this.active?.state === "ACTIVE"
      || inventory.inventoryStatus === "pending") {
      inventoryEvidence = "Inventory: checking";
    } else if (this.terminal?.state === "REJECTED"
      && ["cached-fresh", "cached-stale"].includes(storedInventory.inventoryStatus)) {
      inventoryEvidence = storedInventory.inventoryStatus === "cached-stale"
        ? "Inventory: fallback · stale saved snapshot"
        : "Inventory: fallback · saved snapshot";
    } else if (inventory.inventoryStatus === "cached-stale"
      || storedInventory.inventoryStatus === "cached-stale") {
      inventoryEvidence = "Inventory: stale";
    } else if (inventory.inventoryStatus === "cached-fresh"
      && inventory.modelsSource === "identity-snapshot") {
      inventoryEvidence = "Inventory: fallback · saved snapshot";
    } else if (isLiveModelInventory(inventory)
      || this.terminal?.state === "SUCCEEDED") {
      inventoryEvidence = "Inventory: live";
    } else if (this.terminal?.state === "REJECTED") {
      inventoryEvidence = "Inventory: rejected";
    } else if (inventory.inventoryStatus === "unavailable") {
      inventoryEvidence = "Inventory: unavailable";
    }
    const copilotEvidence = !copilotPresent
      ? "Copilot Chat: missing"
      : !copilotActive
        ? "Copilot Chat: inactive"
        : "Copilot Chat: active";
    const pluginEvidence = this.options.getPluginSupportStatus()
      ? `Plugin support: ${this.options.getPluginSupportStatus()}`
      : "Plugin support: checking";
    const routingEvidence = `Routing Matrix: ${routingEnabled ? "enabled" : "disabled"}`;
    const reason = inventory.reason ? `\nReason: ${inventory.reason}` : "";
    this.setTooltip([
      `**Aro Health: ${healthState}**`,
      `${copilotEvidence}\n${pluginEvidence}\n${routingEvidence}`,
      `**Model inventory evidence**\n${inventoryEvidence}\n${modelCount} model${modelCount === 1 ? "" : "s"} · ${providerCount} provider${providerCount === 1 ? "" : "s"}`,
      `${checkedText}\nTerminal refresh: ${refreshState}`,
      `Overall health is conservative: setup and verification evidence are required before Healthy.${reason}`,
    ]);
    this.statusBar.accessibilityInformation = {
      label: `Aro Health ${healthState}. ${inventoryEvidence}. ${modelCount} models across ${providerCount} providers.`,
    };
    this.statusBar.show();
  }
}
