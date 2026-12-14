const REQUIRED_EXTENSIONS = [
  "GitHub.copilot-chat",
];

function collectDiagnostics(vscode) {
  const lines = [
    "Aro Management Diagnostics",
    `Generated: ${new Date().toISOString()}`,
    `VS Code: ${vscode.version}`,
    `App: ${vscode.env.appName}`,
    `Remote: ${vscode.env.remoteName ?? "local"}`,
  ];

  for (const extensionId of REQUIRED_EXTENSIONS) {
    const extension = vscode.extensions.getExtension(extensionId);
    if (!extension) {
      lines.push(`${extensionId}: missing`);
      continue;
    }

    lines.push(
      "Aro Agents native plugin: Unknown (native plugins are not discoverable as VS Code extensions)",
      "Aro Skills native plugin: Unknown (use Complete Aro setup for an environment-scoped attestation)",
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
