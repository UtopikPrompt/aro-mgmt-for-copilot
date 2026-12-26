const { getAroProvenanceIcon } = require("./webviewTheme");

const REQUIRED_EXTENSIONS = [
  "GitHub.copilot-chat",
];

function collectDiagnostics(vscode) {
  const liveDetectedIcon = getAroProvenanceIcon("live-detected");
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
      `${liveDetectedIcon} Aro Agents native plugin: Unknown (native plugins are not discoverable as VS Code extensions)`,
      `${liveDetectedIcon} Aro Skills native plugin: Unknown (native plugins are not discoverable as VS Code extensions)`,
      `${liveDetectedIcon} Aro Agent Monitor native plugin: Unknown (native plugins are not discoverable as VS Code extensions)`,
    );

    const packageJson = extension.packageJSON ?? {};
    const agents = packageJson.contributes?.chatAgents?.length ?? 0;
    const skills = packageJson.contributes?.chatSkills?.length ?? 0;
    lines.push(
      `${liveDetectedIcon} ${extensionId}: detected; active=${extension.isActive}; version=${packageJson.version ?? "unknown"}; agents=${agents}; skills=${skills}`,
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
