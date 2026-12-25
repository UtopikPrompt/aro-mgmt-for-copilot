const crypto = require("node:crypto");

function hashUtf8Payload(payload) {
  if (typeof payload !== "string") {
    throw new TypeError("Payload must be a string.");
  }
  return crypto.createHash("sha256").update(payload, "utf8").digest("hex");
}

function registerPayloadHashTool(vscode, createResult) {
  return vscode.lm.registerTool("aroHashPayload", {
    async invoke({ input } = {}) {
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

module.exports = { hashUtf8Payload, registerPayloadHashTool };
