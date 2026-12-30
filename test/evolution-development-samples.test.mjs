import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  loadDevelopmentEvolutionSamples,
  normalizeDevelopmentEvolutionSamples,
} = require("../dist/host/evolution-development-samples.cjs");

const fixture = JSON.parse(
  readFileSync("scripts/dev-host/evolution-samples.json", "utf8"),
);

test("Evolution development fixture covers representative categories, types, and states", () => {
  assert.equal(fixture.developmentOnly, true);
  assert.equal(fixture.records.length, 5);
  assert.deepEqual(
    [...new Set(fixture.records.map(({ category }) => category))].sort(),
    ["Agent", "Skill"],
  );
  for (const type of ["New", "Update", "Publication"]) {
    assert.ok(fixture.records.some((record) => record.type === type));
  }
  assert.deepEqual(
    [...new Set(fixture.metadata.map(({ status }) => status))].sort(),
    ["approved", "dismissed", "review"],
  );
  assert.equal(
    fixture.records.filter(({ type }) => type === "Publication").length,
    1,
  );
});

test("Evolution samples carry only synthetic privacy-safe capability evidence", () => {
  const normalized = normalizeDevelopmentEvolutionSamples(fixture);
  assert.equal(normalized.length, fixture.records.length);
  assert.ok(normalized.every((proposal) =>
    proposal.id.startsWith("sample:")
    && proposal.developmentSample === true
    && /^sha256:[a-f0-9]{64}$/.test(proposal.capabilityFingerprint)
    && /synthetic aggregate only/i.test(proposal.evidencePrivacy)));
  assert.doesNotMatch(JSON.stringify(fixture), /sourceRequestId"\s*:\s*"[^"]/i);
  assert.doesNotMatch(
    JSON.stringify(fixture),
    /[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}|https?:\/\/[^/]*\/[^"]|\/home\//i,
  );
});

test("Evolution samples are disabled outside development mode", () => {
  const result = loadDevelopmentEvolutionSamples({
    extensionPath: process.cwd(),
    development: false,
  });
  assert.deepEqual(result, {
    enabled: false,
    proposals: [],
    reason: null,
  });
});

test("production packaging excludes development fixture source and overlay data", () => {
  const ignore = readFileSync(".vscodeignore", "utf8");
  const manifest = JSON.parse(readFileSync("package.json", "utf8"));
  assert.match(ignore, /^scripts\/\*\*$/m);
  assert.doesNotMatch(JSON.stringify(manifest), /evolution-samples|dev-data/);
  assert.doesNotMatch(
    readFileSync("scripts/dev-host/prepare.mjs", "utf8"),
    /workspaceState|PROPOSAL_STORE_KEY|MISSING_AGENT_REQUESTS_KEY/,
  );
});
