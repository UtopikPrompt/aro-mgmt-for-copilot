function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function createRegressionView({ vscode, context, runner, runCommandId }) {
  let panel = null;
  let selectedBatchId = null;

  function currentCatalog() {
    try {
      return runner.readCatalog();
    } catch (error) {
      return {
        executable: false,
        errors: [error?.message ?? "Catalog could not be read."],
        entries: [],
      };
    }
  }

  function preflight() {
    return {
      confirmed: true,
      profileIsolation: "user-attested",
      worktree: "preserved",
    };
  }

  function outcomeClass(outcome) {
    return ["PASS", "FAIL", "UNKNOWN", "BLOCKED", "CANCELLED", "NOT_EXECUTABLE"]
      .includes(outcome) ? outcome.toLowerCase() : "pending";
  }

  function render() {
    if (!panel) return;
    const catalog = currentCatalog();
    const health = runner.health();
    const batches = runner.listBatches();
    const selected = batches.find((batch) => batch.id === selectedBatchId)
      ?? batches[0] ?? null;
    if (selected) selectedBatchId = selected.id;
    const runs = runner.list();
    const selectedRuns = selected
      ? runs.filter((run) => run.batchId === selected.id)
      : [];
    const handoffEligibility = selected?.progress.handoffEligibility;
    const canHandoff = Boolean(
      handoffEligibility?.eligible
      && handoffEligibility.canContinue
      && handoffEligibility.activeCorrelationIds.length === 0
      && selected?.progress.nextCatalogId
      && health.writable
      && catalog.executable,
    );
    const catalogRows = catalog.entries.map((entry) => `
      <tr>
        <td><input type="checkbox" class="scenario" data-scenario="${escapeHtml(entry.id)}" checked></td>
        <td><strong>${escapeHtml(entry.id)}</strong><br>${escapeHtml(entry.title)}</td>
        <td>${Object.entries(entry.expected).map(([key, value]) =>
          `<div><code>${escapeHtml(key)}</code>: ${escapeHtml(value)}</div>`).join("")}</td>
      </tr>`).join("");
    const batchRows = batches.map((batch) => `
      <button class="batch-row ${batch.id === selectedBatchId ? "selected" : ""}" data-batch="${escapeHtml(batch.id)}">
        <strong>${batch.progress.completed}/${batch.progress.total}</strong>
        <span>${escapeHtml(batch.state)}</span>
        <small>${escapeHtml(batch.updatedAt)}</small>
      </button>`).join("");
    const progressRows = selected?.progress.outcomes.map((item) => {
      const run = selectedRuns.find((candidate) => candidate.catalogId === item.catalogId);
      const attempt = run?.attempts.at(-1);
      const controllable = attempt && [
        "PREFLIGHT", "HANDOFF_ACCEPTED", "AWAITING_CALLBACK", "CANCELLING",
      ].includes(attempt.state);
      return `
        <tr>
          <td>${escapeHtml(item.catalogId)}</td>
          <td><span class="outcome ${outcomeClass(item.outcome)}">${escapeHtml(item.outcome)}</span></td>
          <td>${escapeHtml(attempt?.state ?? "NOT_STARTED")}</td>
          <td>${controllable ? `
            <button class="action secondary" data-control="cancel" data-run="${escapeHtml(run.id)}" data-correlation="${escapeHtml(attempt.id)}">Cancel local tracking</button>
            <button class="action secondary" data-control="unknown" data-run="${escapeHtml(run.id)}" data-correlation="${escapeHtml(attempt.id)}">Finalize UNKNOWN</button>
            <button class="action secondary" data-control="blocked" data-run="${escapeHtml(run.id)}" data-correlation="${escapeHtml(attempt.id)}">Block</button>
            <button class="action secondary" data-control="not-executable" data-run="${escapeHtml(run.id)}" data-correlation="${escapeHtml(attempt.id)}">Scenario NOT_EXECUTABLE</button>`
            : attempt ? "Terminal; callbacks rejected"
              : `<button class="action secondary" data-control="not-executable-before-start"
                 data-catalog="${escapeHtml(item.catalogId)}"
                 data-batch="${escapeHtml(selected.id)}">Mark scenario NOT_EXECUTABLE</button>`}</td>
        </tr>`;
    }).join("") ?? "";
    const report = selected ? JSON.stringify({
      batch: selected,
      runs: selectedRuns,
      continuation: selected.progress.canContinue,
      nextCatalogId: selected.progress.nextCatalogId,
      handoffEligibility: selected.progress.handoffEligibility,
    }, null, 2) : "Create a batch to generate a report.";

    panel.webview.html = `<!doctype html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
            * { box-sizing: border-box; }
            body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
            header { padding: 14px 20px; border-bottom: 1px solid var(--border); color: var(--muted); }
            main { padding: 20px; max-width: 1400px; margin: auto; }
            h1, h2 { margin: 0 0 8px; } h1 { font-size: 21px; } h2 { font-size: 15px; }
            .warning { border: 1px solid var(--vscode-inputValidation-warningBorder); border-left-width: 4px; padding: 12px; margin: 12px 0; background: var(--raised); }
            .muted { color: var(--muted); } .grid { display: grid; grid-template-columns: 280px minmax(0, 1fr); gap: 18px; margin-top: 18px; }
            .table-wrap { overflow-x: auto; border: 1px solid var(--border); }
            table { width: 100%; border-collapse: collapse; } th, td { padding: 9px; border-bottom: 1px solid var(--border); vertical-align: top; text-align: left; }
            th { color: var(--muted); font-size: 11px; white-space: nowrap; } code, pre { overflow-wrap: anywhere; white-space: pre-wrap; }
            .action { padding: 7px 10px; border: 0; border-radius: 3px; cursor: pointer; color: var(--vscode-button-foreground); background: var(--vscode-button-background); }
            .action.secondary { color: var(--vscode-button-secondaryForeground); background: var(--vscode-button-secondaryBackground); margin: 2px; }
            .action:disabled { cursor: not-allowed; opacity: .55; }
            .batch-list { display: grid; gap: 5px; } .batch-row { width: 100%; border: 1px solid var(--border); padding: 9px; text-align: left; color: inherit; background: var(--raised); cursor: pointer; }
            .batch-row span, .batch-row small { display: block; } .batch-row.selected { outline: 1px solid var(--vscode-focusBorder); }
            .section { margin-top: 22px; } label { display: block; margin: 8px 0; } .toolbar { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
            .outcome { display: inline-block; padding: 2px 6px; border-radius: 3px; background: var(--raised); }
            .pass { color: var(--vscode-testing-iconPassed); } .fail, .blocked, .cancelled, .not_executable { color: var(--vscode-testing-iconFailed); }
            .unknown { color: var(--vscode-testing-iconQueued); }
            .handoff-status[hidden] { display: none; }
            progress { width: 100%; }
            @media (max-width: 800px) { .grid { grid-template-columns: 1fr; } }
          </style>
        </head>
        <body>
          <header>Aro Management / Operations / Regression</header>
          <main>
            <h1>Regression Batch Runner</h1>
            <p class="muted">Reload is render-only. Opening this view or reloading the extension never starts or opens Chat.</p>
            <div class="warning">
              <strong>Explicit handoff boundary:</strong> only a confirmed user action opens Chat. Each next Chat requires a separate confirmation. Handoff acceptance is not execution proof, a PASS, or a terminal outcome.
            </div>
            <div class="warning">
              <strong>Preflight:</strong> use an isolated development profile and preserve unrelated worktree state. No callback is host-observed or bearer-authenticated.
              <label><input id="profile" type="checkbox"> I attest that this is an isolated development profile.</label>
              <label><input id="worktree" type="checkbox"> I attest that the worktree has been inspected and unrelated work will be preserved.</label>
            </div>
            ${health.writable
              ? catalog.executable
                ? `<div class="muted">v3 writable store · 20 scenarios · catalog fingerprint <code>${escapeHtml(catalog.fingerprint)}</code></div>`
                : `<div class="warning"><strong>Global NOT_EXECUTABLE.</strong><br>${catalog.errors.map(escapeHtml).join("<br>")}</div>`
              : `<div class="warning"><strong>READ ONLY / NOT_EXECUTABLE.</strong> Raw state was preserved; nothing will be discarded.<br>${escapeHtml(health.readOnlyReason)}</div>`}
            <section class="section">
              <div class="toolbar"><h2 style="margin-right:auto">Catalog selection</h2>
                <button class="action secondary" id="selectAll">Select all</button>
                <button class="action secondary" id="selectNone">Clear selection</button>
                <button class="action" id="createBatch" ${health.writable && catalog.executable ? "" : "disabled"}>Create immutable batch plan</button>
              </div>
              <div class="table-wrap"><table>
                <thead><tr><th>Selected</th><th>Scenario</th><th>Exact expectation</th></tr></thead>
                <tbody>${catalogRows || '<tr><td colspan="3">Catalog unavailable.</td></tr>'}</tbody>
              </table></div>
            </section>
            <div class="grid">
              <aside>
                <h2>Batch plans</h2>
                <div class="batch-list">${batchRows || '<span class="muted">No batch plans.</span>'}</div>
                <div class="toolbar section"><button class="action secondary" id="export">Export privacy-safe evidence</button></div>
              </aside>
              <section>
                ${selected ? `
                  <div class="toolbar">
                    <h2 style="margin-right:auto">${escapeHtml(selected.id)}</h2>
                    <button class="action" id="next"
                      ${canHandoff ? "" : "disabled"}>
                      Explicitly confirm next Chat${selected.progress.nextCatalogId
                        ? `: ${escapeHtml(selected.progress.nextCatalogId)}` : ""}
                    </button>
                  </div>
                  <div class="warning handoff-status" id="handoff-status" role="alert"
                    ${canHandoff ? "hidden" : ""}>
                    <strong>Handoff blocked.</strong>
                    ${escapeHtml(handoffEligibility?.reason
                      ?? "Handoff eligibility is unavailable.")}
                  </div>
                  <progress value="${selected.progress.completed}" max="${selected.progress.total}"></progress>
                  <p class="muted">${selected.progress.completed}/${selected.progress.total} terminal ·
                    ${canHandoff ? "continuation eligible" : "continuation blocked"}</p>
                  <div class="table-wrap"><table>
                    <thead><tr><th>Scenario</th><th>Outcome</th><th>State</th><th>Controls</th></tr></thead>
                    <tbody>${progressRows || '<tr><td colspan="4">No scenarios.</td></tr>'}</tbody>
                  </table></div>
                  <h2 class="section">Report</h2>
                  <div class="table-wrap"><pre style="padding:12px;margin:0">${escapeHtml(report)}</pre></div>
                ` : '<p class="muted">Select scenarios and create a batch. No run is resumed automatically.</p>'}
              </section>
            </div>
          </main>
          <script>
            const vscode = acquireVsCodeApi();
            const checkedPreflight = () =>
              document.getElementById("profile")?.checked && document.getElementById("worktree")?.checked;
            document.getElementById("selectAll")?.addEventListener("click", () => {
              document.querySelectorAll(".scenario").forEach((input) => { input.checked = true; });
            });
            document.getElementById("selectNone")?.addEventListener("click", () => {
              document.querySelectorAll(".scenario").forEach((input) => { input.checked = false; });
            });
            document.getElementById("createBatch")?.addEventListener("click", () => {
              const catalogIds = [...document.querySelectorAll(".scenario:checked")].map((input) => input.dataset.scenario);
              vscode.postMessage({ type: "createBatch", catalogIds });
            });
            document.querySelectorAll("[data-batch]").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({ type: "selectBatch", batchId: button.dataset.batch });
            }));
            document.getElementById("next")?.addEventListener("click", () => {
              if (!checkedPreflight()) {
                vscode.postMessage({ type: "missingPreflight" });
                return;
              }
              vscode.postMessage({ type: "next" });
            });
            document.querySelectorAll("[data-control]").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({
                type: "control",
                action: button.dataset.control,
                runId: button.dataset.run,
                correlationId: button.dataset.correlation,
                catalogId: button.dataset.catalog,
                batchId: button.dataset.batch,
              });
            }));
            document.getElementById("export")?.addEventListener("click", () => vscode.postMessage({ type: "export" }));
            window.addEventListener("message", ({ data }) => {
              if (data?.type !== "handoffError") return;
              const status = document.getElementById("handoff-status");
              if (!status) return;
              status.hidden = false;
              status.textContent = "Handoff failed. " + data.message;
            });
          </script>
        </body>
      </html>`;
  }

  async function confirmNext(batch, catalogId) {
    const confirmation = await vscode.window.showWarningMessage(
      `Open a new real Chat for ${catalogId}? Every next Chat requires this explicit confirmation.`,
      { modal: true },
      "Handoff to Chat",
    );
    if (confirmation !== "Handoff to Chat") return;
    try {
      const result = await vscode.commands.executeCommand(runCommandId, {
        batchId: batch.id,
        catalogId,
        preflight: preflight(),
        explicitConfirmation: true,
      });
      if (result?.accepted === false) {
        throw new Error(result.reason || result.errors?.join(" ") || "Chat handoff failed.");
      }
      if (result !== "HANDOFF_ACCEPTED" && result?.outcome !== "HANDOFF_ACCEPTED") {
        throw new Error("Chat handoff did not return an accepted result.");
      }
    } catch (error) {
      await panel?.webview.postMessage({
        type: "handoffError",
        message: error?.message || "Chat handoff failed.",
      });
      return;
    }
    render();
  }

  async function show() {
    await runner.initialized;
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      render();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.regressionRunner",
      "Regression",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    panel.onDidDispose(() => { panel = null; });
    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "missingPreflight") {
        void vscode.window.showWarningMessage(
          "Both development-profile and worktree attestations are required before confirmation.",
        );
        return;
      }
      if (message.type === "createBatch") {
        const batch = await runner.createBatch({ catalogIds: message.catalogIds });
        if (batch.outcome === "NOT_EXECUTABLE") {
          void vscode.window.showErrorMessage(batch.errors.join(" "));
          return;
        }
        selectedBatchId = batch.id;
        render();
        return;
      }
      if (message.type === "selectBatch") {
        selectedBatchId = message.batchId;
        render();
        return;
      }
      if (message.type === "next") {
        const batch = runner.getBatch(selectedBatchId);
        const eligibility = batch?.progress.handoffEligibility;
        if (eligibility?.eligible && eligibility.canContinue
          && eligibility.activeCorrelationIds.length === 0
          && batch.progress.nextCatalogId) {
          await confirmNext(batch, batch.progress.nextCatalogId);
        } else {
          await panel?.webview.postMessage({
            type: "handoffError",
            message: eligibility?.reason || "Handoff eligibility is unavailable.",
          });
        }
        return;
      }
      if (message.type === "control") {
        const labels = {
          cancel: "Cancel local tracking",
          unknown: "Finalize UNKNOWN",
          blocked: "Block batch",
          "not-executable": "Mark scenario NOT_EXECUTABLE",
          "not-executable-before-start": "Mark scenario NOT_EXECUTABLE",
        };
        const confirmation = await vscode.window.showWarningMessage(
          `${labels[message.action]}? Cancellation never stops or observes Chat; late callbacks are rejected.`,
          { modal: true },
          labels[message.action],
        );
        if (confirmation !== labels[message.action]) return;
        if (message.action === "cancel") {
          await runner.cancel(message.runId, message.correlationId);
        } else if (message.action === "unknown") {
          await runner.finalizeUnknown(message.runId, message.correlationId);
        } else if (message.action === "blocked") {
          await runner.block(message.runId, message.correlationId);
        } else if (message.action === "not-executable-before-start") {
          await runner.markScenarioNotExecutable(message.batchId, message.catalogId);
        } else {
          await runner.notExecutable(message.runId, message.correlationId, "scenario");
        }
        render();
        return;
      }
      if (message.type === "export") {
        const destination = await vscode.window.showSaveDialog({
          defaultUri: context.globalStorageUri
            ? vscode.Uri.joinPath(context.globalStorageUri, "regression-evidence.json")
            : undefined,
          filters: { JSON: ["json"] },
          saveLabel: "Export privacy-safe evidence",
        });
        if (!destination) return;
        await vscode.workspace.fs.writeFile(
          destination,
          Buffer.from(`${JSON.stringify(runner.exportAll(), null, 2)}\n`, "utf8"),
        );
        void vscode.window.showInformationMessage(
          "Regression evidence exported; no credentials or raw transcripts are included.",
        );
      }
    });
    render();
  }

  return { show, refresh: render };
}

module.exports = { createRegressionView };
