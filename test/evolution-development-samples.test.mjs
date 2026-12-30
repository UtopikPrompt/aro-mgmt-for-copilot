import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import test from "node:test";
import { createRequire } from "node:module";

const require = createRequire(import.meta.url);
const {
  loadDevelopmentEvolutionSamples,
  normalizeDevelopmentEvolutionSamples,
} = require("../dist/host/evolution-development-samples.cjs");
const {
  filterEvolutionProposals,
} = require("../dist/host/evolution-filtering.cjs");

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
  assert.equal(
    fixture.records.filter(({ category, type }) =>
      category === "Agent" && type !== "Publication").length,
    2,
  );
  assert.equal(
    fixture.records.filter(({ category, type }) =>
      category === "Skill" && type !== "Publication").length,
    2,
  );
  assert.equal(
    fixture.records.filter(({ type }) => type === "Publication").length,
    1,
  );
  for (const type of ["New", "Update", "Publication"]) {
    assert.ok(fixture.records.some((record) => record.type === type));
  }
  assert.deepEqual(
    [...new Set(fixture.metadata.map(({ status }) => status))].sort(),
    ["approved", "dismissed", "review"],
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
  assert.ok(normalized
    .filter(({ category }) => category === "Agent")
    .every(({ domain }) => ["Code", "Data"].includes(domain)));
  assert.ok(normalized.every((proposal) =>
    typeof proposal.purpose === "string"
    && typeof proposal.capabilitySummary === "string"
    && typeof proposal.intendedUse === "string"
    && typeof proposal.expectedOutcome === "string"));
  for (const proposal of normalized.filter(({ type }) => type === "Update")) {
    assert.match(proposal.changeSummary, /.+/);
    assert.match(proposal.currentDefinition, /name:/);
    assert.match(proposal.proposedDefinition, /name:/);
  }
  for (const proposal of normalized.filter(({ type }) => type === "New")) {
    assert.match(proposal.proposedDefinition, /name:/);
    assert.equal(proposal.currentDefinition, undefined);
  }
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
  const developmentFragment = JSON.parse(
    readFileSync("scripts/dev-host/regression-contributions.json", "utf8"),
  );
  assert.equal(
    developmentFragment.contributes.configuration
      .properties["aro-mgmt.evolution.developmentSamples"].default,
    true,
  );
  assert.equal(
    manifest.contributes.configuration
      .properties["aro-mgmt.evolution.developmentSamples"],
    undefined,
  );
  const hostSource = readFileSync("src/extension.ts", "utf8");
  assert.match(hostSource, /inspect<boolean>\("developmentSamples"\)/);
  assert.match(hostSource, /developmentSamplesSetting\?\.defaultValue === true/);
});

test("Agents, Skills, Publishing, and filters expose the intended sample subsets", () => {
  const proposals = normalizeDevelopmentEvolutionSamples(fixture);
  const filters = {
    search: "",
    status: "all",
    kind: "all",
  };
  assert.deepEqual(
    filterEvolutionProposals(proposals, { ...filters, tab: "Agents" })
      .map(({ name }) => name),
    [
      "Sample Dependency Change Reviewer",
      "Sample Migration Reviewer",
    ],
  );
  assert.deepEqual(
    filterEvolutionProposals(proposals, { ...filters, tab: "Skills" })
      .map(({ name }) => name),
    [
      "Sample Release Hygiene Skill",
      "Sample Incident Triage Skill",
    ],
  );
  assert.deepEqual(
    filterEvolutionProposals(proposals, { ...filters, tab: "Publishing" })
      .map(({ name }) => name),
    ["Sample Workspace Review Agent"],
  );
  assert.deepEqual(
    filterEvolutionProposals(proposals, {
      tab: "Agents",
      status: "approved",
      kind: "all",
      search: "",
    }),
    [],
  );
  assert.equal(
    filterEvolutionProposals(proposals, {
      tab: "Skills",
      status: "all",
      kind: "Update",
      search: "evidence",
    })[0]?.name,
    "Sample Incident Triage Skill",
  );
  assert.equal(
    filterEvolutionProposals(proposals, {
      tab: "Publishing",
      status: "review",
      kind: "Publication",
      search: "positive fixture reviews",
    }).length,
    1,
  );
});
