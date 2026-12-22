import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";

const launchConfig = JSON.parse(
  readFileSync(new URL("../.vscode/launch.json", import.meta.url), "utf8"),
);

test("extension host launch configurations keep only the targeted extension disabled", () => {
  const extensionHostConfigurations = launchConfig.configurations.filter(
    (configuration) => configuration.type === "extensionHost",
  );

  assert.ok(extensionHostConfigurations.length > 0);
  for (const configuration of extensionHostConfigurations) {
    assert.ok(
      configuration.args.includes(
        "--disable-extension=UtopikPrompt.agent-roster-for-copilot-chat",
      ),
      `${configuration.name} must disable the roster extension`,
    );
    assert.ok(
      !configuration.args.includes("--disable-extensions"),
      `${configuration.name} must not disable every extension`,
    );
  }
});
