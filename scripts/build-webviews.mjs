import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

fs.mkdirSync("media", { recursive: true });

for (const entry of fs.readdirSync("src/webviews/pages").filter((name) => name.endsWith(".ts") && name !== "shared.ts")) {
  const base = path.basename(entry, ".ts");
  await build({
    entryPoints: [path.join("src/webviews/pages", entry)],
    outfile: path.join("media", `${pageBundleName(base)}.js`),
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    sourcemap: false,
  });
}

function pageBundleName(name) {
  return name === "controlCenter" ? "control-center"
    : name === "agentCatalog" ? "agent-catalog"
    : name === "regressionStatus" ? "regression-status"
    : name === "regressionRunner" ? "regression-runner"
    : name === "routingHealth" ? "routing-health"
    : name === "routingInsights" ? "routing-insights"
    : name === "judgeMetrics" ? "judge-metrics"
    : name === "capabilityImport" ? "capability-import"
    : name === "routingMatrix" ? "routing-matrix"
    : name === "diagnostics" ? "diagnostics"
    : name === "evolution" ? "evolution"
    : name;
}
