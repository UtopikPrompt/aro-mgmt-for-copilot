import fs from "node:fs";
import path from "node:path";
import { build } from "esbuild";

fs.mkdirSync("media", { recursive: true });

for (const entry of fs.readdirSync("src/webviews/pages").filter((name) => name.endsWith(".ts") && name !== "shared.ts")) {
  const base = path.basename(entry, ".ts");
  await build({
    entryPoints: [path.join("src/webviews/pages", entry)],
    outfile: path.join("media", `${base}.js`),
    bundle: true,
    platform: "browser",
    format: "esm",
    target: "es2022",
    sourcemap: false,
  });
}
