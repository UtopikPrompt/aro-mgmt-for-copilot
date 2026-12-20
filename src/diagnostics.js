const REQUIRED_EXTENSIONS = [
  "GitHub.copilot-chat",
];

function collectDiagnostics(vscode, runtime = {}) {
  const lines = [
    "Aro Management Diagnostics",
    `Generated: ${new Date().toISOString()}`,
    `VS Code: ${vscode.version}`,
    `App: ${vscode.env.appName}`,
    `Remote: ${vscode.env.remoteName ?? "local"}`,
  ];

  lines.push(
    "Phase 2 runtime dispatch:",
    `  Judge contexts: ${Array.isArray(runtime.judgeContexts) ? runtime.judgeContexts.length : 0}`,
    `  Judge verdict records: ${Array.isArray(runtime.judgeVerdicts) ? runtime.judgeVerdicts.length : 0}`,
    `  Routing outcome records: ${Array.isArray(runtime.routingOutcomes) ? runtime.routingOutcomes.length : 0}`,
  );

  const safetyEvidence = runtime.evolutionSafetyEvidence;
  if (safetyEvidence !== undefined) {
    const records = Array.isArray(safetyEvidence)
      ? safetyEvidence.filter((record) => record !== null
          && typeof record === "object" && !Array.isArray(record))
      : [];
    const byState = {};
    for (const record of records) {
      const knownStates = new Set([
        "blocked",
        "validated",
        "expansion_evidence_eligible",
        "scheduled",
      ]);
      const state = knownStates.has(record.state)
        ? record.state
        : "unknown";
      byState[state] = (byState[state] ?? 0) + 1;
    }
    lines.push(
      "Evolution operational safety evidence:",
      `  Evidence records: ${records.length}`,
      `  States: ${Object.entries(byState)
        .sort(([left], [right]) => left.localeCompare(right))
        .map(([state, count]) => `${state}=${count}`)
        .join(", ") || "none"}`,
    );
  }

  for (const extensionId of REQUIRED_EXTENSIONS) {
    const extension = vscode.extensions.getExtension(extensionId);
    if (!extension) {
      lines.push(`${extensionId}: missing`);
      continue;
    }

    lines.push(
      "Aro Agents native plugin: Unknown (native plugins are not discoverable as VS Code extensions)",
      "Aro Skills native plugin: Unknown (native plugins are not discoverable as VS Code extensions)",
    );

    const packageJson = extension.packageJSON ?? {};
    const agents = packageJson.contributes?.chatAgents?.length ?? 0;
    const skills = packageJson.contributes?.chatSkills?.length ?? 0;
    lines.push(
      `${extensionId}: installed; active=${extension.isActive}; version=${packageJson.version ?? "unknown"}; agents=${agents}; skills=${skills}`,
    );
  }

  const workspaceFolders = vscode.workspace.workspaceFolders ?? [];
  lines.push(`Workspace folders: ${workspaceFolders.length}`);
  for (const folder of workspaceFolders) {
    lines.push(`  - ${folder.name}: ${folder.uri.fsPath}`);
  }

  return `${lines.join("\n")}\n`;
}

module.exports = { collectDiagnostics };
