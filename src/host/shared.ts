import type * as vscode from "vscode";

export type JsonRecord = Record<string, unknown>;

export function createModelPolicyInventoryCancellationError(): Error {
  const error = new Error("Model inventory request was cancelled.");
  error.name = "CancellationError";
  return error;
}

export function normalizeError(error: unknown): Error {
  return error instanceof Error ? error : new Error(String(error));
}

export function escapeHtml(value: unknown): string {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

export function isRecord(value: unknown): value is JsonRecord {
  return Boolean(value) && typeof value === "object" && !Array.isArray(value);
}

export function recordString(
  record: JsonRecord,
  key: string,
  fallback = "",
): string {
  const value = record[key];
  return typeof value === "string" ? value : fallback;
}

export async function waitForModelPolicyInventory<T>(
  operation: Promise<T>,
  token?: vscode.CancellationToken,
): Promise<T> {
  if (token?.isCancellationRequested) {
    return Promise.reject(createModelPolicyInventoryCancellationError());
  }
  if (!token) return operation;
  return new Promise<T>((resolve, reject) => {
    let cancellationListener: vscode.Disposable | undefined;
    cancellationListener = token.onCancellationRequested?.(() => {
      cancellationListener?.dispose?.();
      reject(createModelPolicyInventoryCancellationError());
    });
    operation.then(
      (value) => {
        cancellationListener?.dispose?.();
        resolve(value);
      },
      (error) => {
        cancellationListener?.dispose?.();
        reject(error);
      },
    );
  });
}

export function readToolResultValue(
  result: vscode.LanguageModelToolResult,
): JsonRecord {
  const firstPart: unknown = Array.isArray(result.content)
    ? result.content[0]
    : null;
  const value = isRecord(firstPart) && typeof firstPart.value === "string"
    ? firstPart.value
    : null;
  if (typeof value !== "string") {
    throw new Error("The internal tool result was unavailable.");
  }
  const parsed: unknown = JSON.parse(value);
  if (!isRecord(parsed)) {
    throw new Error("The internal tool result was not a JSON object.");
  }
  return parsed;
}
