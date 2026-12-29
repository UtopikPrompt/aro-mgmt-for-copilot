import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

fs.mkdirSync("dist", { recursive: true });
fs.mkdirSync("dist/host", { recursive: true });

await build({
  entryPoints: ["src/extension.ts"],
  outfile: "dist/extension.js",
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node18",
  external: ["vscode"],
  sourcemap: false,
});

for (const name of fs.readdirSync("src").filter((entry) => entry.endsWith(".ts") && entry !== "extension.ts")) {
  const entry = path.join("src", name);
  await build({
    entryPoints: [entry],
    outfile: path.join("dist", "host", `${path.basename(name, ".ts")}.cjs`),
    bundle: true,
    platform: "node",
    format: "cjs",
    target: "node18",
    external: ["vscode"],
    sourcemap: false,
  });
}
