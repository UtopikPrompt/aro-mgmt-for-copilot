import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";

const require = createRequire(import.meta.url);
const { hashUtf8Payload, registerPayloadHashTool } = require("../src/payloadHash.js");
const manifest = JSON.parse(readFileSync(new URL("../package.json", import.meta.url), "utf8"));
const extensionSource = readFileSync(new URL("../src/extension.js", import.meta.url), "utf8");
const aroAgent = readFileSync(new URL("../agents/Aro.agent.md", import.meta.url), "utf8");
const executionFlow = readFileSync(
  new URL("../docs/approved-execution-flow.md", import.meta.url),
  "utf8",
);

test("SHA-256 hashes exact UTF-8 payload text", () => {
  assert.equal(
    hashUtf8Payload("abc"),
    "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
  );
  assert.equal(
    hashUtf8Payload(" hello\n"),
    "77cf7aed39921ddd7fece3a0c8a95b57ba1d2f33d1a127f6f24c9dca12f66375",
  );
  assert.equal(
    hashUtf8Payload("Aro 🔒"),
    "01751a58aa3822227dc1cad78dec1242cf0b40bf3a47ceb7d4f7075b7e2e4005",
  );
  assert.notEqual(hashUtf8Payload("abc"), hashUtf8Payload("abc\n"));
  assert.throws(() => hashUtf8Payload(null), TypeError);
});

test("registered Language Model tool hashes only its supplied payload", async () => {
  let registeredName;
  let registeredProvider;
  const disposable = { dispose() {} };
  const vscode = {
    lm: {
      registerTool(name, provider) {
        registeredName = name;
        registeredProvider = provider;
        return disposable;
      },
    },
  };
  const createResult = (value) => value;

  assert.equal(registerPayloadHashTool(vscode, createResult), disposable);
  assert.equal(registeredName, "aroHashPayload");
  assert.deepEqual(
    await registeredProvider.invoke({ input: { payload: "abc" } }),
    {
      algorithm: "SHA-256",
      sha256: "ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad",
    },
  );
  assert.deepEqual(
    await registeredProvider.invoke({ input: { payload: 42 } }),
    { status: "blocked", reason: "invalid-payload" },
  );
});

test("hash tool is activated, contributed, allowlisted, and documented", () => {
  const tool = manifest.contributes.languageModelTools.find(
    ({ name }) => name === "aroHashPayload",
  );
  assert.ok(tool);
  assert.equal(tool.toolReferenceName, "aroHashPayload");
  assert.equal(tool.canBeReferencedInPrompt, true);
  assert.deepEqual(tool.inputSchema.required, ["payload"]);
  assert.equal(tool.inputSchema.properties.payload.type, "string");
  assert.equal(tool.inputSchema.additionalProperties, false);
  assert.ok(manifest.activationEvents.includes("onLanguageModelTool:aroHashPayload"));
  assert.match(extensionSource, /require\("\.\/payloadHash"\)/);
  assert.match(
    extensionSource,
    /registerPayloadHashTool\(vscode, createLanguageModelToolResult\)/,
  );
  assert.match(aroAgent, /strict-tools-list:\s*true/);
  assert.match(
    aroAgent,
    /"UtopikPrompt\.aro-mgmt-for-copilot\/aroHashPayload"/,
  );
  assert.match(aroAgent, /For `workerResultHash`/);
  assert.match(executionFlow, /For a\s+`planFingerprint`/);
  assert.match(tool.modelDescription, /does not prove an invocation occurred/);
});
