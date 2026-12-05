import fs from "node:fs";

const manifest = JSON.parse(fs.readFileSync("package.json", "utf8"));
const dependencies = manifest.extensionDependencies ?? [];

if (!dependencies.includes("UtopikPrompt.aro-agents-for-copilot")) {
  console.error("Missing aro-agents-for-copilot extension dependency.");
  process.exit(1);
}

console.log("Validated management extension dependencies.");
