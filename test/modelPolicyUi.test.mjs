import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import test from "node:test";
import { fileURLToPath } from "node:url";

const require = createRequire(import.meta.url);
const {
  matchesCapabilityCreditBounds,
  matchesCapabilityFacets,
  parseCapabilityCreditBounds,
  resolveModelCostProfile,
} = require("../src/agentManager.js");
const {
  describeDomainEvidence,
  summarizeModelEvidence,
} = require("../src/domainScore.js");

test("Routing Matrix navigation refreshes absent or stale inventory once and preserves cached inventory", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /refreshInventoryIfNeeded: async \(\) => \{/);
  assert.match(source, /if \(isLiveModelInventory\(inventory\)\) return false;/);
  assert.match(source, /if \(terminalModelInventoryGeneration\?\.state === "REJECTED"\) return false;/);
  assert.match(source, /else if \(requestedSection === "matrix"\) \{\s+await modelSettingsState\.refreshInventoryIfNeeded\?\.\(\);/);
  assert.match(source, /else if \(requestedSection === "matrix"\) \{\s+void modelSettingsState\.refreshInventoryIfNeeded\?\.\(\);/);
  assert.match(source, /if \(activeModelInventoryGeneration\) \{\s+return waitForModelPolicyInventory/);
  assert.doesNotMatch(source, /activationModelInventoryRefreshPromise\s*=\s*refreshModelInventorySnapshot\(\)/);
  assert.match(source, /let modelInventoryStatus = "idle"/);
  assert.match(source, /id="refresh-routing-models"/);
  assert.match(
    source,
    /message\.type === "refreshModels"[\s\S]*?refreshModelInventory\(\{ force: true, explicitRefresh: true \}\)/,
  );
});

test("Health view renders provider inventory warning as a compact responsive notice", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /\.inventory-notice \{ display: flex;/);
  assert.match(source, /\.inventory-notice \{[^}]*width: fit-content;/);
  assert.match(source, /@media \(max-width: 640px\) \{ \.inventory-notice \{ width: 100%;/);
  assert.match(source, /class="notice inventory-notice" role="status"/);
  assert.match(source, /class="notice inventory-notice error" role="alert"/);
  assert.match(source, /<strong>WARNING<\/strong> · Live provider inventory is still resolving/);
  assert.match(source, /<strong>REJECTED<\/strong> · Live provider inventory unavailable/);
  assert.match(source, /id="refresh-inventory"/);
  assert.match(source, /\$\{providerRefreshing \? "Refreshing…" : "Refresh inventory"\}/);
  assert.match(source, /<div class="health-grid" aria-label="Provider inventory assessment">/);
});

test("Model Policy UI does not render the Routing Matrix assignment conflict alert", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /conflictNotice/);
  assert.doesNotMatch(source, /live-policy conflict/);
  assert.doesNotMatch(source, /Open Routing Matrix<\/button>/);
});

test("Model Policy UI and routing metadata have no legacy order-choice flow", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.doesNotMatch(source, /orderChoiceRequired|pendingOrderConflict|chooseOrder/);
  assert.doesNotMatch(source, /Order choice required|Previous list|Use this order/);
  assert.doesNotMatch(source, /migrationSource/);
});

test("Model Policy UI removes stale in-memory prices when live inventory is not accepted", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(
    source,
    /hasAcceptedLiveCostBasis = modelInventoryStatus === "loaded"\s+\&\& modelInventorySource === "live"/,
  );
  assert.match(
    source,
    /\.\.\.\(hasAcceptedLiveCostBasis \? model : \{\s+id: model\.id,\s+vendor: model\.vendor,\s+\}\)/,
  );
});

test("Capability Runtime column uses accessible colored status dots and subtle loading", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /data-runtime-status="\$\{runtimeStatus\.code\}"/);
  assert.match(source, /role="img" aria-label="\$\{escapeHtml\(runtimeStatus\.label\)\}"/);
  assert.match(source, /runtime-live/);
  assert.match(source, /runtime-disabled/);
  assert.match(source, /runtime-pending/);
  assert.match(source, /runtime-degraded/);
  assert.match(source, /runtime-error/);
  assert.match(source, /loading-spinner/);
  assert.match(source, /prefers-reduced-motion:\s*reduce/);
  assert.match(source, /Checking model availability…/);
  assert.doesNotMatch(source, /PENDING · The all-provider Chat model inventory is still resolving/);
});

test("Capability rows collapse unranked detail into a warning tooltip and keep ranked text", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const start = source.indexOf("const declarationSummary = declared.map(");
  const end = source.indexOf("const executionProven", start);
  assert.ok(start >= 0 && end > start);
  const render = new Function(
    "declared", "domainRankings", "model", "summarizeModelEvidence",
    "domainScoreRecords", "describeDomainEvidence", "escapeHtml",
    "resolveModelCostProfile", "modelInventoryStatus", "modelInventorySource",
    `${source.slice(start, end)}return declarationSummary;`,
  );
  const escapeHtml = (value) => String(value)
    .replaceAll("&", "&amp;").replaceAll("<", "&lt;").replaceAll('"', "&quot;");
  const model = { id: "model", vendor: "vendor" };
  const renderRow = (rankings) => render(
    [{ capability: { domain: "Code" } }], rankings, model, summarizeModelEvidence,
    [], describeDomainEvidence, escapeHtml,
    resolveModelCostProfile, "idle", "configured",
  );

  const unranked = renderRow(new Map());
  const detail = `Rank Not ranked · ${describeDomainEvidence(summarizeModelEvidence(model, "Code", []))}`;
  assert.match(detail, /Score unavailable \(evidence .+\) · confidence none · cost unavailable · latency unavailable/);
  assert.ok(unranked.includes(`class="fact-chip capability-rank-chip tone-none" title="${detail}"`));
  assert.ok(unranked.includes(`class="fact-chip capability-score-chip capability-rank-warning tone-none"`));
  assert.ok(unranked.includes(`class="fact-chip capability-confidence-chip tone-none"`));
  assert.ok(unranked.includes(`class="fact-chip capability-cost-chip tone-none"`));
  assert.doesNotMatch(unranked, /capability-latency-chip/);
  assert.equal(unranked.replace(/<[^>]*>/g, ""), `CodeNot ranked⚠◉$${detail}`);
  assert.doesNotMatch(unranked, /<button/);
  assert.match(source, /\.capability-rank-warning:focus-visible \{ outline: 1px solid var\(--accent\);/);
  assert.match(source, /\.capability-rank-tooltip \{ display: none;[^}]*color: var\(--vscode-foreground\); background: var\(--raised\); \}/);
  assert.match(source, /\.capability-rank-warning:focus-visible \+ \.capability-rank-tooltip \{ display: block; \}/);

  const entry = { ...model, rank: 1, rankOf: 2, qualityScore: null, evidenceState: '<"stale">' };
  const ranked = renderRow(new Map([["Code", [entry]]]));
  assert.ok(ranked.includes(`class="fact-chip capability-rank-chip tone-good" title="Rank #1 of 2"`));
  assert.ok(ranked.includes(`class="fact-chip capability-score-chip tone-none"`));
  assert.doesNotMatch(ranked, /capability-rank-warning|<"stale">/);
});

test("Capability page renders visible domain chips below Search on initial load", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-search"/);
  assert.match(source, /class="capability-search-row"/);
  assert.match(source, /id="capability-filter-provider"/);
  assert.match(source, /id="capability-filter-min-credits"/);
  assert.match(source, /id="capability-filter-max-credits"/);
  assert.match(source, /class="capability-search-row"[\s\S]*?id="capability-filter-provider"[\s\S]*?id="capability-filter-min-credits"[\s\S]*?id="capability-filter-max-credits"[\s\S]*?<\/div>\s*<details class="capability-filter-details"/);
  assert.match(source, /grid-template-columns:\s*minmax\(180px,\s*1fr\).*auto\s+112px\s+112px/);
  assert.match(source, /@media \(max-width: 760px\)[\s\S]*?\.capability-search-row \{ grid-template-columns: repeat\(2/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.capability-search-row/);
  assert.match(source, /id="capability-filter-domain"/);
  assert.match(source, /<fieldset class="capability-chip-filter"><legend>Task domain<\/legend>/);
  assert.match(source, /data-domain-chip=""[^>]*>All</);
  assert.doesNotMatch(source, /capability-filter-difficulty|data-difficulty-chip|<legend>Difficulty<\/legend>/);
  assert.match(source, /aria-pressed=/);
  assert.match(source, /document\.querySelectorAll\("\[data-domain-chip\]"\)/);
  assert.match(source, /<select hidden multiple id="capability-filter-domain"/);
  assert.match(source, /option\.selected = !option\.selected/);
  assert.match(source, /id="clear-capability-filters"/);
  assert.match(source, /id="active-filter-chips"/);
  assert.match(source, /id="capability-result-count"/);
  assert.match(source, /id="active-filter-count"/);
  assert.match(source, /<details class="capability-filter-details"/);
  assert.match(source, /@media \(max-width: 760px\)/);
  assert.match(source, /data-clear-filter="search"/);
  assert.match(source, /clearCapabilityFilter/);
  assert.match(source, /matchesDomain && matchesProvider\s+&& matchesSearch && matchesCredits/);
});

test("Capability search filtering keeps the input mounted and preserves state without rerender", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-search"/);
  assert.match(source, /document\.getElementById\("capability-filter-search"\)\?\.addEventListener\("input"/);
  assert.match(source, /applyCapabilityFilters\(\);[\s\S]*?window\.setTimeout\(persistCapabilityFilters, 250\)/);
  const filterMessageStart = source.indexOf('if (message.type === "setCapabilityFilter"');
  const filterMessageBlock = source.slice(filterMessageStart, source.indexOf('if (message.type === "select")', filterMessageStart));
  assert.ok(filterMessageStart >= 0);
  assert.doesNotMatch(filterMessageBlock, /\brender\(\)/);
});

test("Routing Matrix renders an accessible visible filter bar and incremental controls", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /class="capability-filter-toolbar matrix-filter-toolbar" role="search" aria-label="Filter routing matrix candidates"/);
  assert.match(source, /id="matrix-filter-search"/);
  assert.match(source, /id="matrix-filter-provider"/);
  assert.match(source, /data-matrix-domain-chip=""/);
  assert.doesNotMatch(source, /data-matrix-difficulty-chip/);
  assert.match(source, /id="clear-matrix-filters"/);
  assert.match(source, /id="matrix-active-filter-count"/);
  assert.match(source, /id="matrix-result-count" role="status" aria-live="polite"/);
  assert.match(source, /id="matrix-active-filter-chips"/);
  assert.match(source, /document\.getElementById\("matrix-filter-search"\)\?\.addEventListener\("input"/);
  assert.match(source, /document\.querySelectorAll\('input\[name="matrix-credit-basis"\]'\)/);
  assert.match(source, /restoreMatrixFilters\(\)/);
});

test("Routing Matrix keeps cumulative domain chips without the duplicate domain dropdown", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /aria-label="Routing matrix task domain choices"/);
  assert.match(source, /data-matrix-domain-chip=""/);
  assert.match(source, /id="matrix-filter-domain"/);
  assert.doesNotMatch(source, /<select id="domain">/);
  assert.doesNotMatch(source, /selectedDomainId/);
  assert.doesNotMatch(source, /type: "selectDomain"/);
  assert.match(source, /id="target-type" aria-label="Model policy scope"/);
  assert.match(source, /class="matrix-domain-heading"><span class="matrix-domain-disclosure-icon"[\s\S]*?<h2>\$\{escapeHtml\(domain\)\}<\/h2><\/summary>/);
});

test("Routing Matrix renders one responsive candidate pool under each domain", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /sortedPolicyDomains\.map\(\(domain\) => \{[\s\S]*?const domainCard = /);
  assert.match(source, /<section class="domain-pool" data-domain="\$\{escapeHtml\(domain\)\}">/);
  assert.match(
    source,
    /<details class="matrix-domain-group" data-domain-group="\$\{escapeHtml\(domain\)\}">/,
  );
  assert.match(source, /<summary class="matrix-domain-heading">/);
  assert.match(source, /\.domain-pool \{ min-width: 0;/);
  assert.doesNotMatch(source, /difficulty-card|difficulty-stack|\["easy", "standard", "complex"\]\.map/);
  assert.match(source, /@media \(max-width: 440px\)[\s\S]*?\.candidate-add \{ grid-template-columns: 1fr; \}/);
});

test("Routing Matrix domain groups start folded and use persisted native disclosures", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /<details class="matrix-domain-group" data-domain-group=/);
  assert.doesNotMatch(source, /<details class="matrix-domain-group"[^\n]*open/);
  assert.match(source, /expandedRoutingMatrixDomains = new Set/);
  assert.match(source, /details\.open = expandedRoutingMatrixDomains\.has\(domain\)/);
  assert.match(source, /details\.addEventListener\("toggle"/);
  assert.match(source, /expandedRoutingMatrixDomains: \[\.\.\.expandedRoutingMatrixDomains\]/);
  assert.doesNotMatch(source, /details\.open = true/);
});

test("Routing Matrix filters domains cumulatively and ignores task difficulty", () => {
  assert.equal(
    matchesCapabilityFacets([{ domain: "Code" }], ["Code", "Debug"]),
    true,
  );
  assert.equal(
    matchesCapabilityFacets([{ domain: "Code", difficulty: "easy" }], ["Code"]),
    true,
  );
  assert.equal(
    matchesCapabilityFacets([{ domain: "Standard / Work" }], ["Code", "Debug"]),
    false,
  );
});

test("Routing Matrix credit filters use only the selected live price dimension", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(2, 100, bounds, "input"), true);
  assert.equal(matchesCapabilityCreditBounds(5.01, 3, bounds, "input"), false);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "input"), false);
  assert.equal(matchesCapabilityCreditBounds(100, 5, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(3, 1.99, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, null, bounds, "output"), false);
});

test("Routing Matrix candidate rows display live Input and Output credits with unavailable values neutral", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /function formatModelCredit\(value\)/);
  assert.match(source, /<span class="candidate-pricing"/);
  assert.match(source, /<b>Input<\/b>/);
  assert.match(source, /<b>Output<\/b>/);
  assert.match(source, /\/ 1M/);
  assert.match(source, /role="img" aria-label="Input credits unavailable"/);
  assert.match(source, /role="img" aria-label="Output credits unavailable"/);
  assert.match(source, /modelInventoryStatus === "loaded"\s+\&\& modelInventorySource === "live"/);
  assert.doesNotMatch(source, /matrixInputLabel === null[\s\S]*?matrixInputCredit\s*\?\s*0/);
  assert.match(source, /costProfile\.comparisonEntries\.input/);
  assert.match(source, /costProfile\.comparisonEntries\.output/);
});

test("Routing Matrix filtering only hides rows and preserves original ranks and state isolation", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );
  const filterStart = source.indexOf("function applyMatrixFilters()");
  const filterEnd = source.indexOf("function persistMatrixFilters()", filterStart);
  const filterBlock = source.slice(filterStart, filterEnd);

  assert.ok(filterStart >= 0 && filterEnd > filterStart);
  assert.match(filterBlock, /row\.hidden = !matches/);
  assert.match(filterBlock, /card\.hidden = activeCount > 0 && !cardVisible/);
  assert.doesNotMatch(
    filterBlock,
    /updateCandidatePool|postMessage|priority-list|\.sort\(|\brender\(/,
  );
  assert.match(source, /data-original-rank="\$\{isRanked \? eligibleRank : ""\}"/);
  assert.match(source, /matrixFilterDomains:/);
  assert.match(source, /capabilityFilterDomains:/);
  assert.doesNotMatch(source, /matrixFilterDomains: domains,\s+capabilityFilterDomains: domains/);
  assert.match(source, /group\.hidden = activeCount > 0 && !groupVisible/);
  assert.match(source, /querySelectorAll\("\.matrix-assignment"\)/);
  assert.match(source, /querySelectorAll\("\.candidate-remove"\)/);
  assert.match(source, /querySelectorAll\("\.candidate-move"\)/);
  assert.match(source, /draggable="\$\{manualPool \? "true" : "false"\}"/);
});

test("Capability domain chips support cumulative selection and grouped reset", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /Task domain: \$\{escapeHtml\(selectedCapabilityDomainFilter\.join\(", "\)\)\}/);
  assert.match(source, /"Task domain: " \+ selectedDomains\.join\(", "\)/);
  assert.match(source, /setMultiSelectValues\(document\.getElementById\("capability-filter-domain"\), \[\]\)/);
  assert.match(source, /document\.getElementById\("clear-capability-filters"\).*clear-capability-filters/s);
  assert.match(source, /selectedDomains\.length,\s+hasMinCreditFilter,\s+hasMaxCreditFilter/);
  assert.doesNotMatch(source, /selectedCapabilityDifficultyFilter|selectedDifficulties/);
});

test("Capability domain filters combine multiple domains", () => {
  const capabilities = [{ domain: "Code" }, { domain: "Standard / Work" }];

  assert.equal(matchesCapabilityFacets(capabilities, ["Code", "Standard / Work"]), true);
  assert.equal(matchesCapabilityFacets(capabilities, []), true);
  assert.equal(matchesCapabilityFacets(capabilities, ["Debug"]), false);
});

test("Capability credit bounds default to the input dimension only", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(2, 5, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(5, 2, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(3, 5.01, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(3, undefined, bounds), true);
  assert.equal(matchesCapabilityCreditBounds("3", 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(Number.NaN, 3, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(null, undefined, parseCapabilityCreditBounds("", "")), true);
});

test("Capability credit filters apply max-only and min-only bounds independently", () => {
  const maxOnly = parseCapabilityCreditBounds("", "5");
  assert.equal(maxOnly.active, true);
  assert.equal(matchesCapabilityCreditBounds(5, 5, maxOnly), true);
  assert.equal(matchesCapabilityCreditBounds(5.01, 5, maxOnly), false);
  assert.equal(matchesCapabilityCreditBounds(5, 5.01, maxOnly), true);
  assert.equal(matchesCapabilityCreditBounds(null, 5, maxOnly), false);

  const minOnly = parseCapabilityCreditBounds("2", "");
  assert.equal(minOnly.active, true);
  assert.equal(matchesCapabilityCreditBounds(2, 2, minOnly), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 2, minOnly), false);
  assert.equal(matchesCapabilityCreditBounds(2, 1.99, minOnly), true);
  assert.equal(matchesCapabilityCreditBounds(2, null, minOnly), true);
});

test("Capability credit filters combine bounds and require inclusive equality", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");
  assert.equal(matchesCapabilityCreditBounds(2, 5, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(5, 2, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(1.99, 5, bounds), false);
  assert.equal(matchesCapabilityCreditBounds(2, 5.01, bounds), true);
  assert.equal(matchesCapabilityCreditBounds(2, undefined, bounds), true);
});

test("Capability credit bounds apply exclusively to the selected output dimension", () => {
  const bounds = parseCapabilityCreditBounds("2", "5");

  assert.equal(matchesCapabilityCreditBounds(100, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(null, 3, bounds, "output"), true);
  assert.equal(matchesCapabilityCreditBounds(3, 1.99, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, 5.01, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, null, bounds, "output"), false);
  assert.equal(matchesCapabilityCreditBounds(3, undefined, bounds, "output"), false);
});

test("Capability credit input parsing clears whitespace and independent bad input", () => {
  assert.deepEqual(parseCapabilityCreditBounds("  ", ""), {
    active: false,
    min: null,
    max: null,
    error: "",
  });
  assert.equal(parseCapabilityCreditBounds("", " ").active, false);
  assert.equal(parseCapabilityCreditBounds("", "", { maxBadInput: true }).error,
    "Enter a valid non-negative Max credits value.");
});

test("Capability credit filters report invalid ranges without coercing them", () => {
  assert.deepEqual(parseCapabilityCreditBounds("5", "2"), {
    active: true,
    min: 5,
    max: 2,
    error: "Min credits must be less than or equal to Max credits.",
  });
  assert.equal(
    parseCapabilityCreditBounds("2x", "").error,
    "Enter a valid non-negative Min credits value.",
  );
  assert.equal(
    parseCapabilityCreditBounds("", "", { minBadInput: true }).error,
    "Enter a valid non-negative Min credits value.",
  );
  assert.equal(parseCapabilityCreditBounds("-1", "").active, true);
  assert.match(
    parseCapabilityCreditBounds("-1", "").error,
    /valid non-negative Min/,
  );
  assert.equal(
    matchesCapabilityCreditBounds(null, null, parseCapabilityCreditBounds("5", "2")),
    false,
  );
  assert.equal(
    matchesCapabilityCreditBounds(3, 3, parseCapabilityCreditBounds("5", "2")),
    false,
  );
});

test("Capability credit controls expose exclusive basis, validation, and default reset", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /id="capability-filter-min-credits"/);
  assert.match(source, /id="capability-filter-max-credits"/);
  assert.match(source, /id="capability-credit-filter-error" role="alert"/);
  assert.match(source, /Min credits: \$\{escapeHtml\(selectedCapabilityMinCreditsFilter\)\}/);
  assert.match(source, /Max credits: \$\{escapeHtml\(selectedCapabilityMaxCreditsFilter\)\}/);
  assert.match(source, /if \(filter === "minCredits"\).*capability-filter-min-credits/);
  assert.match(source, /if \(filter === "maxCredits"\).*capability-filter-max-credits/);
  assert.match(source, /capability-filter-min-credits"\)\.value = "";\s+document\.getElementById\("capability-filter-max-credits"\)\.value = ""/);
  assert.match(source, /data-credit-input|data-credit-output/);
  assert.match(source, /aria-invalid/,);
  assert.match(source, /name="capability-credit-basis" data-credit-basis="input"/);
  assert.match(source, /name="capability-credit-basis" data-credit-basis="output"/);
  assert.match(source, /capability-credit-basis-options/);
  assert.match(source, /selectedCapabilityCreditBasisFilter === "input" \? "checked" : ""/);
  assert.match(source, /function setCapabilityCreditBasis/);
  assert.match(source, /radio\.checked = radio\.value === basis/);
  assert.match(source, /setCapabilityCreditBasis\("input"\);\s+applyCapabilityFilters\(\)/);
  assert.match(source, /Minimum " \+ creditBasis \+ " credits/);
  assert.match(source, /Maximum " \+ creditBasis \+ " credits/);
  assert.match(source, /matchesCapabilityCreditBounds\(\s+inputCredit,\s+outputCredit,\s+creditBounds,\s+creditBasis,/);
});

test("Capability cards preserve accessible stable sorting and model controls", () => {
  const source = readFileSync(
    fileURLToPath(new URL("../src/extension.js", import.meta.url)),
    "utf8",
  );

  assert.match(source, /<div class="capability-card-grid" role="list" aria-label="Models from \$\{escapeHtml\(providerDisplayName\)\}">\$\{models\}<\/div>/);
  assert.match(source, /<article class="capability-model-card" role="listitem" data-provider-model/);
  assert.doesNotMatch(source, /<div class="capability-model-list" id="\$\{modelListId\}"><table>/);
  assert.match(source, /<h3 class="model-name">\$\{escapeHtml\(model\.name\)\}<\/h3>/);
  assert.match(source, /data-enabled-model data-model-id="\$\{escapeHtml\(model\.id\)\}"/);
  assert.match(source, /class="capability-card-metrics"/);
  assert.match(source, /data-runtime-status="\$\{runtimeStatus\.code\}"/);
  assert.match(source, /class="runtime-status-label">\$\{escapeHtml\(runtimeStatus\.label\)\}/);
  assert.match(source, /const declarationChips = declared\.length[\s\S]*?<div class="capability-card-chips">\$\{declarationSummary\}/);
  assert.match(source, /\.capability-card-chips \{ display: flex; flex-flow: row wrap;/);
  assert.match(source, /\.fact-chip \{ display: inline-grid;/);
  assert.match(source, /capability-rank-chip/);
  assert.match(source, /capability-confidence-chip/);
  assert.match(source, /capability-cost-chip/);
  assert.match(source, /capability-latency-chip/);
  assert.match(source, /\.fact-chip\.tone-good \.fact-chip-dot \{ background: var\(--vscode-charts-green\); \}/);
  assert.match(source, /\.fact-chip\.tone-medium \.fact-chip-dot/);
  assert.match(source, /\.fact-chip\.tone-low \.fact-chip-dot/);
  assert.match(source, /refreshedCostLabel/);
  assert.match(source, /<span aria-hidden="true">✎<\/span> Edit declarations/);
  assert.match(source, /providerCount = .*enabledCount.*group\.members\.length/);
  assert.match(source, /<span aria-hidden="true">⇧<\/span> Export/);
  assert.match(source, /<span aria-hidden="true">⇩<\/span> Import/);
  assert.match(source, /id="capability-sort" aria-label="Sort models within each provider"/);
  assert.match(source, /id="capability-sort-direction" type="button" aria-label="Sort direction"/);
  assert.match(source, /id="capability-sort-status" role="status" aria-live="polite"/);
  assert.match(source, /\.capability-card-grid \{ display: grid; grid-template-columns: repeat\(auto-fit, minmax\(min\(100%, 320px\), 1fr\)\)/);
  assert.match(source, /\.capability-model-card\[hidden\] \{ display: none; \}/);
  assert.match(source, /let capabilitySortState = \{ column: "", direction: "ascending" \}/);
  assert.match(source, /capabilitySortSelect\?\.addEventListener\("change"/);
  assert.match(source, /capabilitySortDirection\?\.addEventListener\("click"/);
  assert.match(source, /Number\(left\.dataset\.originalIndex\) - Number\(right\.dataset\.originalIndex\)/);
  assert.match(source, /leftValue\.localeCompare\(rightValue/);
  assert.match(source, /leftNumber - rightNumber/);
  assert.match(source, /leftNumber === null && rightNumber !== null/);
});
