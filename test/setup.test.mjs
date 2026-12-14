import assert from "node:assert/strict";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  SETUP_ATTESTATION_VERSION,
  environmentId,
  getEnvironmentAttestation,
  updateEnvironmentAttestation,
  resetEnvironmentAttestation,
  isSetupComplete,
  renderSetupHtml,
} = require("../src/setup.js");

test("setup attestation is scoped by environment and starts Unknown", () => {
  assert.equal(environmentId({ env: {} }), "local");
  assert.equal(environmentId({ env: { remoteName: "ssh-remote" } }), "remote:ssh-remote");

  const state = getEnvironmentAttestation(undefined, "local");
  assert.equal(state.consentedAt, null);
  assert.equal(state.pluginSupport, "unknown");
  assert.equal(state.agents, "unknown");
  assert.equal(state.skills, "unknown");
  assert.equal(isSetupComplete(state), false);
});

test("attestation completion requires consent and every explicit confirmation", () => {
  let stored = updateEnvironmentAttestation(
    undefined,
    "local",
    { pluginSupport: "confirmed" },
    () => "2026-01-03T00:00:00.000Z",
  );
  assert.equal(
    isSetupComplete(getEnvironmentAttestation(stored, "local")),
    false,
  );
  stored = updateEnvironmentAttestation(stored, "local", {
    consentedAt: "2026-01-01T00:00:00.000Z",
    agents: "confirmed",
    skills: "confirmed",
  }, () => "2026-01-03T00:00:00.000Z");

  assert.equal(stored.version, SETUP_ATTESTATION_VERSION);
  const complete = getEnvironmentAttestation(stored, "local");
  assert.equal(isSetupComplete(complete), true);
  assert.equal(complete.completedAt, "2026-01-03T00:00:00.000Z");
  assert.equal(
    getEnvironmentAttestation(stored, "remote:ssh-remote").pluginSupport,
    "unknown",
  );
});

test("retry updates are idempotent and reset affects only one environment", () => {
  const id = "remote:dev-container";
  let stored = updateEnvironmentAttestation(undefined, id, {
    consentedAt: "consent",
    pluginSupport: "confirmed",
    agents: "confirmed",
    skills: "confirmed",
  }, () => "completed");
  stored = updateEnvironmentAttestation(stored, id, {
    agents: "confirmed",
  }, () => "should-not-replace");
  assert.equal(getEnvironmentAttestation(stored, id).completedAt, "completed");

  stored = updateEnvironmentAttestation(stored, "local", {
    consentedAt: "local-consent",
  });
  stored = resetEnvironmentAttestation(stored, id);
  assert.equal(getEnvironmentAttestation(stored, id).consentedAt, null);
  assert.equal(getEnvironmentAttestation(stored, "local").consentedAt, "local-consent");
});

test("setup UI is consent-first, environment-aware, and includes copyable commands", () => {
  const unknown = getEnvironmentAttestation(undefined, "remote:ssh-remote");
  const html = renderSetupHtml(unknown, "remote:ssh-remote", true);
  assert.match(html, /Begin guided setup/);
  assert.match(html, /remote environment/);
  assert.doesNotMatch(html, /I installed Aro Agents/);
  assert.match(html, /does not install native plugins/);

  const consented = { ...unknown, consentedAt: "now" };
  const guided = renderSetupHtml(consented, "remote:ssh-remote", true);
  assert.match(guided, /\/plugin install UtopikPrompt\/aro-agents-for-copilot/);
  assert.match(guided, /copilot plugin install UtopikPrompt\/aro-skills-for-copilot/);
  assert.match(guided, /Unknown/);
});
