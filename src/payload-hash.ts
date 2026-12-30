import * as crypto from "node:crypto";

function hashUtf8Payload(payload: string): string {
  if (typeof payload !== "string") {
    throw new TypeError("Payload must be a string.");
  }
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

interface PayloadHashResult {
  readonly status: "blocked";
  readonly reason: "invalid-payload";
}

interface PayloadHashSuccess {
  readonly algorithm: "SHA-256";
  readonly sha256: string;
}

interface PayloadHashToolInput {
  readonly input?: {
    readonly payload?: unknown;
  };
}

function registerPayloadHashTool(
  vscode: typeof import("vscode"),
  createResult: (payload: PayloadHashResult | PayloadHashSuccess) => import("vscode").LanguageModelToolResult,
) {
  return vscode.lm.registerTool("aroHashPayload", {
    async invoke({ input }: PayloadHashToolInput = {}): Promise<import("vscode").LanguageModelToolResult> {
      if (typeof input?.payload !== "string") {
        return createResult({ status: "blocked", reason: "invalid-payload" });
      }
      return createResult({
        algorithm: "SHA-256",
        sha256: hashUtf8Payload(input.payload),
      });
    },
  });
}

export { hashUtf8Payload, registerPayloadHashTool };