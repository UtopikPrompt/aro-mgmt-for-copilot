import assert from "node:assert/strict";
import fs from "node:fs";
import test from "node:test";

test("all host sources are TypeScript and webviews are Lit TypeScript entries", () => {
  const srcFiles = walk("src");
  const jsHostFiles = srcFiles.filter((file) => file.endsWith(".js"));
  assert.deepEqual(jsHostFiles, []);

  const pageEntries = [
    "agent-catalog", "capability-import", "control-center", "diagnostics", "evolution",
    "judge-metrics", "regression-runner", "regression-status", "routing-health",
    "routing-insights", "routing-matrix",
  ];
  for (const page of pageEntries) {
    assert.ok(fs.existsSync(`src/webviews/pages/${page}.ts`), `missing Lit entry ${page}`);
  }

  const realPageEntries = fs.readdirSync("src/webviews/pages")
    .filter((file) => file.endsWith(".ts") && file !== "shared.ts")
    .map((file) => file.slice(0, -3))
    .sort();
  assert.deepEqual([...pageEntries].sort(), realPageEntries);
});

test("capability import Lit entry has a compiled webview bundle", () => {
  const buildSource = fs.readFileSync("scripts/build-webviews.mjs", "utf8");
  const pageSource = fs.readFileSync("src/webviews/pages/capability-import.ts", "utf8");
  assert.match(buildSource, /outfile: path\.join\("media", `\$\{base\}\.js`\)/);
  assert.match(pageSource, /Capability Import/);
  assert.match(pageSource, /exportCapabilities/);
  assert.match(pageSource, /importCapabilities/);
  assert.match(pageSource, /applyCapabilityImport/);
  assert.match(pageSource, /cancelCapabilityImport/);
});

test("legacy HTML renderers and theme adapters are absent", () => {
  const srcFiles = walk("src");
  for (const file of srcFiles.filter((entry) => entry.endsWith(".ts"))) {
    if (file === "src/host/panels.ts") continue;
    const source = fs.readFileSync(file, "utf8");
    assert.doesNotMatch(source, /panel\.webview\.html\s*=/);
  }
  assert.equal(fs.existsSync("src/webviewTheme.ts"), false);
  assert.equal(fs.existsSync("src/webviewTheme.js"), false);
});

test("webview CSP permits external and Lit shadow styles", () => {
  const panelsSource = fs.readFileSync("src/host/panels.ts", "utf8");
  assert.match(panelsSource, /style-src \$\{panel\.webview\.cspSource\} 'unsafe-inline'/);
  assert.doesNotMatch(panelsSource, /style-src[^"]*\$\{styleUri\}/);
  assert.match(panelsSource, /script-src \$\{panel\.webview\.cspSource\} 'nonce-\$\{nonce\}'/);
  assert.doesNotMatch(panelsSource, /script-src[^"]*unsafe-inline/);
});

test("shared workbench disposal uses the captured webview", () => {
  const panelsSource = fs.readFileSync("src/host/panels.ts", "utf8");
  assert.match(panelsSource, /const createdWebview = createdPanel\.webview/);
  assert.match(panelsSource, /workbenchMessageListeners\.get\(createdWebview\)/);
  assert.doesNotMatch(
    panelsSource,
    /onDidDispose\(\(\) => \{[\s\S]*workbenchPanel\.webview/,
  );
});

test("all Lit pages restore the shared Aro layout inside shadow roots", () => {
  const sharedSource = fs.readFileSync("src/webviews/pages/shared.ts", "utf8");
  assert.match(sharedSource, /export const pageStyles = css`/);
  assert.match(sharedSource, /class="aro-topbar"/);
  assert.match(sharedSource, /class="page-header"/);
  assert.match(sharedSource, /@media \(max-width: 760px\)/);

  const overridePages = [
    "agent-catalog", "diagnostics", "evolution", "judge-metrics",
    "regression-runner", "routing-matrix",
  ];
  for (const page of overridePages) {
    const source = fs.readFileSync(`src/webviews/pages/${page}.ts`, "utf8");
    assert.match(source, /static override styles = \[pageStyles, css`/, `${page} loses shared layout styles`);
  }
});

test("generated media contains one complete bundle for every Lit page", () => {
  const bundles = [
    "agent-catalog", "capability-import", "control-center", "diagnostics",
    "evolution", "judge-metrics", "regression-runner", "regression-status",
    "routing-health", "routing-insights", "routing-matrix",
  ];
  for (const bundle of bundles) {
    const source = fs.readFileSync(`media/${bundle}.js`, "utf8");
    assert.match(source, /data-aro-page|aro-topbar/, `${bundle} has no page shell contract`);
  }
  const theme = fs.readFileSync("media/aro-theme.css", "utf8");
  assert.match(theme, /--aro-content-width/);
  assert.match(theme, /aro-page/);
});

test("package uses strict typecheck and compiled extension entry", () => {
  const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.equal(manifest.main, "./dist/extension.js");
  assert.ok(manifest.scripts.typecheck);
  assert.ok(manifest.scripts.build);
  assert.ok(manifest.scripts.test);
  assert.ok(manifest.scripts.lint);
  assert.ok(manifest.scripts.package);
});

test("development overlay includes compiled host and webview assets", () => {
  const prepareSource = fs.readFileSync("scripts/dev-host/prepare.mjs", "utf8");
  const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
  assert.match(prepareSource, /await fs\.cp\(path\.join\(repositoryRoot, "dist"/);
  assert.match(prepareSource, /await fs\.cp\(path\.join\(repositoryRoot, "media"/);
  assert.match(manifest.scripts["dev:prepare"], /npm run build/);
  assert.match(manifest.scripts["dev:prepare:live"], /npm run build/);
});

function walk(directory) {
  return fs.readdirSync(directory, { withFileTypes: true }).flatMap((entry) => {
    const file = `${directory}/${entry.name}`;
    return entry.isDirectory() ? walk(file) : [file];
  });
}
