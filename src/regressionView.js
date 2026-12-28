const { ARO_OPERATIONS_CSS } = require("./webviewTheme");

const CANCELLED_EXECUTION_OUTCOMES = new Set([
  "CANCELLED",
  "CALLBACK_CANCELLED",
  "CALLBACK_ABORTED",
  "EXECUTION_ABORTED",
  "ABORTED",
]);

function isCancelledExecutionReport(report) {
  return Boolean(report)
    && (CANCELLED_EXECUTION_OUTCOMES.has(report.outcome)
      || report.settleReason === "cancelled"
      || report.settleReason === "aborted"
      || /(?:cancelled|cancellation|abort(?:ed|ion))/i.test(
        report.reason ?? "",
      ));
}

function escapeHtml(value) {
  return String(value)
    .replaceAll("&", "&amp;")
    .replaceAll("<", "&lt;")
    .replaceAll(">", "&gt;")
    .replaceAll('"', "&quot;");
}

function formatFailureValue(value) {
  if (typeof value === "string") return value;
  if (value === undefined) return "not recorded";
  if (value === null) return "null";
  if (Array.isArray(value)) {
    return value.length === 1 ? formatFailureValue(value[0]) : `[${value.map(formatFailureValue).join(", ")}]`;
  }
  if (typeof value === "object") {
    try {
      return JSON.stringify(value);
    } catch {
      return String(value);
    }
  }
  return String(value);
}

function formatFailureDiagnostic(scenarioRun, batchId, catalogTitle) {
  const attempt = scenarioRun?.attempts?.at(-1);
  const matchingEvent = [...(scenarioRun?.events ?? [])].reverse().find((candidate) =>
    candidate.correlationId === attempt?.correlationId
    && ["completion", "finalized-fail", "handoff-not-executable", "execution-not-executable", "scenario-not-executable"].includes(candidate.type))
    ?? [...(scenarioRun?.events ?? [])].reverse().find((candidate) =>
      ["completion", "finalized-fail", "handoff-not-executable", "execution-not-executable", "scenario-not-executable"].includes(candidate.type));
  const event = matchingEvent;
  const recordedOutcome = attempt?.terminalOutcome ?? event?.outcome ?? "UNKNOWN";
  const outcome = recordedOutcome === "NOT_EXECUTABLE" ? "FAIL" : recordedOutcome;
  const scope = attempt?.outcomeScope ?? event?.scope ?? "unknown";
  const recordedReason = event?.reason
    ?? attempt?.outcomeReason
    ?? attempt?.terminalReason
    ?? attempt?.latestReason
    ?? "No recorded failure reason.";
  const lines = [
    "Aro regression failure",
    `Scenario: ${scenarioRun?.catalogId ?? "unknown"}${catalogTitle ? ` — ${catalogTitle}` : scenarioRun?.title ? ` — ${scenarioRun.title}` : ""}`,
    `Run ID: ${scenarioRun?.id ?? "unknown"}`,
    `Batch ID: ${batchId ?? scenarioRun?.batchId ?? "unknown"}`,
    `Outcome: ${outcome}`,
  ];
  if (outcome === "FAIL") {
    const expected = event?.expectedResult;
    const observed = event?.result;
    const mismatches = event?.comparison?.mismatches ?? [];
    const mismatchFields = mismatches.length
      ? [...new Set(mismatches.map(({ field }) => field).filter(Boolean))]
      : [];
    lines.push(`Mismatch fields: ${mismatchFields.length ? mismatchFields.join(", ") : "none recorded"}`);
    lines.push("Expected vs observed:");
    if (mismatchFields.length) {
      for (const field of mismatchFields) {
        const mismatch = mismatches.find((candidate) => candidate.field === field);
        const expectedValue = mismatch?.expected ?? expected?.[field];
        const observedValue = mismatch?.observed ?? observed?.[field];
        lines.push(`- ${field}: expected=${formatFailureValue(expectedValue)}; observed=${formatFailureValue(observedValue)}`);
      }
    } else if (expected && observed) {
      const fields = [...new Set([...Object.keys(expected), ...Object.keys(observed)])];
      for (const field of fields) {
        lines.push(`- ${field}: expected=${formatFailureValue(expected[field])}; observed=${formatFailureValue(observed[field])}`);
      }
      lines.push("- No structured mismatch fields were recorded; the values above are not a confirmed mismatch.");
    } else {
      lines.push("- No comparable expected/observed payload was recorded.");
    }
  }
  const checks = event?.evidence?.checks ?? [];
  lines.push("Evidence/check outcomes:");
  if (checks.length) {
    for (const check of checks) {
      lines.push(`- ${check.name}: ${check.outcome}`);
    }
  } else if (scenarioRun?.preflight) {
    for (const [name, value] of Object.entries(scenarioRun.preflight)) {
      if (typeof value === "boolean" || typeof value === "string") {
        lines.push(`- preflight.${name}: ${value}`);
      }
    }
  } else {
    lines.push("- No additional structured checks were recorded.");
  }
  lines.push(`Recorded failure reason: ${recordedReason}`);
  return lines.join("\n");
}

function createRegressionView({ vscode, context, runner, runCommandId }) {
  let panel = null;
  let selectedBatchId = null;
  let expandedBatchId = null;
  let callbackRefreshTimer = null;
  let resetCompletedState = false;

  function renderLoading() {
    if (!panel) return;
    panel.webview.html = `<!doctype html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            ${ARO_OPERATIONS_CSS}
            body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
            main { padding: 24px; max-width: 900px; margin: auto; }
            h1 { margin: 0 0 12px; font-size: 22px; }
            p { color: var(--vscode-descriptionForeground); }
            @media (max-width: 560px) { main { padding: 16px; } }
          </style>
        </head>
        <body>
          <main>
            <h1>Regression</h1>
            <p role="status" aria-live="polite">Loading regression runs… You can start a new run once setup is ready.</p>
          </main>
        </body>
      </html>`;
  }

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
    const normalized = outcome === "NOT_EXECUTABLE" ? "FAIL" : outcome;
    return ["PASS", "FAIL", "SKIPPED", "UNKNOWN", "BLOCKED", "CANCELLED"]
      .includes(normalized) ? normalized.toLowerCase() : "pending";
  }

  function outcomeLabel(outcome) {
    const normalized = outcome === "NOT_EXECUTABLE" ? "FAIL" : outcome;
    return {
      PASS: "Passed",
      FAIL: "Failed",
      SKIPPED: "Skipped",
      UNKNOWN: "Unknown",
      BLOCKED: "Action needed",
      CANCELLED: "Cancelled",
      NOT_STARTED: "Not run",
      COMPLETE: "Complete",
      AWAITING_CALLBACK: "Waiting for result",
      EXECUTION_FAILED: "Run failed",
    }[normalized] ?? "Waiting";
  }

  function stateLabel(state) {
    const normalized = state === "NOT_EXECUTABLE" ? "FAIL" : state;
    return {
      PREFLIGHT: "Checking setup",
      EXECUTING: "Running",
      CANCELLING: "Cancelling",
      CANCELLED: "Cancelled",
      PASS: "Complete",
      FAIL: "Complete",
      SKIPPED: "Skipped",
      UNKNOWN: "Unknown",
      BLOCKED: "Action needed",
      NOT_STARTED: "Not run",
      COMPLETE: "Complete",
      RUNNING: "Running",
    }[normalized] ?? (normalized ? "Waiting" : "Not run");
  }

  async function render(selection = null) {
    if (!panel) return;
    await runner.initialized;
    if (!panel) return;
    if (typeof runner.settleExpiredExecutions === "function"
      && runner.health().writable) {
      await runner.settleExpiredExecutions();
    }
    const catalog = currentCatalog();
    const health = runner.health();
    const automationStatus = resetCompletedState
      ? null
      : runner.automationStatus?.()
        ?? health.automation
        ?? null;
    const executionReport = resetCompletedState
      ? null
      : runner.lastExecutionResult?.() ?? null;
    const [batches, runs] = resetCompletedState
      ? [[], []]
      : health.writable
        ? await Promise.all([runner.listBatches(), runner.list()])
        : [[], []];
    if (selection?.selectedBatchId
      && batches.some((batch) =>
        batch.id === selection.selectedBatchId)) {
      selectedBatchId = selection.selectedBatchId;
    }
    if (selection
      && Object.hasOwn(selection, "expandedBatchId")) {
      expandedBatchId = batches.some((batch) =>
        batch.id === selection.expandedBatchId)
        ? selection.expandedBatchId
        : null;
    }
    const selected = batches.find((batch) => batch.id === selectedBatchId)
      ?? batches[0] ?? null;
    if (selected) {
      selectedBatchId = selected.id;
    } else {
      selectedBatchId = null;
    }
    if (!batches.some((batch) => batch.id === expandedBatchId)) {
      expandedBatchId = null;
    }
    const activeAttempts = runs.flatMap((run) =>
      run.attempts
        .filter((attempt) => [
          "PREFLIGHT", "EXECUTING", "CANCELLING",
        ].includes(attempt.state))
        .map((attempt) => ({ run, attempt })));
    const executionEligibility = selected?.progress.executionEligibility;
    const canExecute = Boolean(
      executionEligibility?.eligible
      && executionEligibility.activeCorrelationIds.length === 0
      && selected?.progress.nextCatalogId
      && health.writable
      && catalog.executable,
    );
    const runningAttempt = automationStatus?.cancellable
      ? activeAttempts.find(({ attempt }) =>
        attempt.correlationId === automationStatus.correlationId) ?? null
      : null;
    const isRunning = Boolean(runningAttempt || automationStatus?.active);
    const visibleActiveAttempt = activeAttempts.find(({ attempt }) =>
      attempt.correlationId === automationStatus?.correlationId)
      ?? activeAttempts[0]
      ?? null;
    const activeProgressMessage = runningAttempt
      ? `Waiting for Aro to finish in Copilot Chat. Refresh or stop tracking by ${runningAttempt.attempt.expiresAt ?? "the execution deadline"}.`
      : visibleActiveAttempt?.attempt.state === "EXECUTING"
        ? `Aro is running ${visibleActiveAttempt.run.title ?? visibleActiveAttempt.run.catalogId} in Copilot Chat. Waiting for the result.`
        : visibleActiveAttempt
          ? `Aro is ${stateLabel(visibleActiveAttempt.attempt.state).toLowerCase()}. Use Refresh to check progress.`
          : "Starting the regression in Copilot Chat.";
    const selectedOutcomes = selected?.progress.outcomes ?? [];
    const completed = selected?.progress.completed ?? 0;
    const total = catalog.entries.length;
    const counts = {
      pass: selectedOutcomes.filter((item) => item.outcome === "PASS").length,
      fail: selectedOutcomes.filter((item) =>
        item.outcome === "FAIL" || item.outcome === "NOT_EXECUTABLE").length,
    };
    const retryableCancellation = executionEligibility?.eligible
      && ["AWAITING_CALLBACK", "CANCELLED"].includes(executionReport?.outcome);
    const cancelledExecution = isCancelledExecutionReport(executionReport);
    const cancelledSelection = Boolean(selected
      && (selected.state === "CANCELLED"
        || selected.progress?.outcomes?.some(({ outcome }) =>
          outcome === "CANCELLED" || outcome === "CANCELLING")));
    const executionFailure = !isRunning
      && !cancelledExecution
      && !retryableCancellation
      && executionReport
      && (executionReport.accepted === false
        || (executionReport.outcome === "NOT_EXECUTABLE"
          && executionReport.scope === "global"))
      ? executionReport.reason
      : null;
    function outcomeDetails(scenarioRun, outcome) {
      const attempt = scenarioRun?.attempts.at(-1);
      const event = [...(scenarioRun?.events ?? [])].reverse().find((candidate) =>
        candidate.correlationId === attempt?.correlationId
        && (candidate.type === "completion"
          || ["finalized-fail", "handoff-not-executable", "execution-not-executable", "scenario-not-executable"].includes(candidate.type)));
      const normalizedOutcome = outcome === "NOT_EXECUTABLE" ? "FAIL" : outcome;
      if (normalizedOutcome !== "FAIL") return "";
      const expected = event?.expectedResult;
      const observed = event?.result;
      const mismatches = event?.comparison?.mismatches ?? [];
      const mismatchFields = new Set(mismatches.map(({ field }) => field));
      const formatValue = (value) => typeof value === "string"
        ? value
        : Array.isArray(value)
          ? value.length === 1
            ? value[0]
            : `one of: ${value.join(", ")}`
          : JSON.stringify(value);
      const comparisonRows = expected && observed
        ? Object.keys(expected).map((field) => `
            <tr class="${mismatchFields.has(field) ? "mismatch" : ""}">
              <th scope="row">${escapeHtml(field)}</th>
              <td>${escapeHtml(formatValue(expected[field]))}</td>
              <td>${escapeHtml(formatValue(observed[field]))}</td>
            </tr>`).join("")
        : "";
      const evidence = event?.evidence?.checks?.length
        ? event.evidence.checks
          .map((check) => `${check.name}: ${check.outcome}`).join("; ")
        : "No additional structured checks were recorded.";
      const failureReason = mismatches.length
        ? `Observed values differ from the catalog expectation in ${mismatches.length} field${mismatches.length === 1 ? "" : "s"}.`
        : event?.reason
          ? `The attempt failed: ${event.reason}.`
          : "The persisted failure has no comparable mismatch details.";
      return `
        <details class="failure-details">
          <summary>Failure details</summary>
          <p><strong>Reason:</strong> ${escapeHtml(failureReason)}</p>
          ${mismatches.length
            ? `<p><strong>Mismatched fields:</strong> ${mismatches
              .map(({ field }) => `<code>${escapeHtml(field)}</code>`).join(", ")}</p>`
            : ""}
          ${comparisonRows
            ? `<div class="table-wrap"><table>
                <thead><tr><th>Field</th><th>Expected</th><th>Observed</th></tr></thead>
                <tbody>${comparisonRows}</tbody>
              </table></div>`
            : '<p class="muted">No comparable expected/observed payload was recorded.</p>'}
          <p class="muted">Evidence: ${escapeHtml(evidence)} The callback records Aro’s structured result, not the Chat transcript.</p>
          <button class="action secondary" type="button"
            data-action="copy-failure"
            data-run="${escapeHtml(scenarioRun?.id ?? "")}"
            data-batch="${escapeHtml(scenarioRun?.batchId ?? "")}">Copy failure details</button>
        </details>`;
    }

    function scenarioTable(batch) {
      const batchRuns = runs.filter((run) => run.batchId === batch.id);
      const rows = batch.progress.outcomes.map((item) => {
        const entry = catalog.entries.find((candidate) =>
          candidate.id === item.catalogId);
        const scenarioRun = batchRuns.find((run) =>
          run.catalogId === item.catalogId);
        const attempt = scenarioRun?.attempts.findLast((candidate) => [
          "PREFLIGHT", "EXECUTING", "CANCELLING",
        ].includes(candidate.state)) ?? scenarioRun?.attempts.at(-1);
        const outcome = item.outcome === "NOT_EXECUTABLE" ? "FAIL" : item.outcome;
        const controllable = attempt && [
          "PREFLIGHT", "EXECUTING", "CANCELLING",
        ].includes(attempt.state);
        const retryable = Boolean(attempt
          && ["UNKNOWN", "CANCELLED", "FAIL", "NOT_EXECUTABLE"]
            .includes(attempt.terminalOutcome)
          && !(attempt.outcomeScope === "global"
            && ["FAIL", "NOT_EXECUTABLE"].includes(attempt.terminalOutcome)));
        let reason = null;
        if (outcome === "FAIL") {
          const rawReason = attempt?.outcomeReason
            ?? attempt?.terminalReason
            ?? attempt?.latestReason
            ?? [...(scenarioRun?.events ?? [])].reverse().find((event) =>
              typeof event.reason === "string")?.reason;
          const conciseReason = rawReason && ![
            "scenario-not-executable",
            "aro-reported-not-executable",
          ].includes(rawReason)
            ? String(rawReason).replace(/\s+/g, " ").trim()
            : "No actionable reason recorded.";
          reason = conciseReason.length > 180
            ? `${conciseReason.slice(0, 177)}…`
            : conciseReason;
        }
        return `
          <tr>
            <td>${escapeHtml(entry?.title ?? scenarioRun?.title ?? item.catalogId)}
              <small class="muted">${escapeHtml(item.catalogId)}</small>
              ${reason ? `<small class="scenario-reason">${escapeHtml(reason)}</small>` : ""}
            </td>
            <td><span class="outcome ${outcomeClass(outcome)}">${escapeHtml(
              outcomeLabel(outcome),
            )}</span>${outcome === "FAIL"
              ? outcomeDetails(scenarioRun, outcome)
              : ""}</td>
            <td>${escapeHtml(stateLabel(attempt?.state ?? "NOT_STARTED"))}</td>
            <td>${controllable ? `<span class="muted">Waiting for Aro to finish. Refresh by ${escapeHtml(attempt.expiresAt ?? "the execution deadline")}.</span>
                <br><button class="action secondary" type="button" data-control="cancel"
                  data-run="${escapeHtml(scenarioRun.id)}"
                  data-correlation="${escapeHtml(attempt.correlationId)}">Stop tracking</button>
                <button class="action secondary" type="button" data-control="unknown"
                  data-run="${escapeHtml(scenarioRun.id)}"
                  data-correlation="${escapeHtml(attempt.correlationId)}">Mark result failed</button>
                ${attempt.requestId ? `<button class="action secondary" type="button" data-control="skip"
                  data-run="${escapeHtml(scenarioRun.id)}"
                  data-correlation="${escapeHtml(attempt.correlationId)}"
                  data-request="${escapeHtml(attempt.requestId)}">Skip scenario</button>` : ""}`
              : retryable ? `<button class="action secondary" type="button" data-action="rerun-scenario"
                  data-run="${escapeHtml(scenarioRun.id)}"
                  data-catalog="${escapeHtml(item.catalogId)}"
                  data-batch="${escapeHtml(batch.id)}"><span class="play-icon" aria-hidden="true">▶</span>Start again</button>`
              : attempt ? "Complete; no more updates are expected"
                : `<button class="action secondary" type="button" data-control="mark-failed-before-start"
                   data-catalog="${escapeHtml(item.catalogId)}"
                   data-batch="${escapeHtml(batch.id)}">Mark as failed</button>`}</td>
          </tr>`;
      }).join("");
      return `
        <div class="table-wrap"><table>
          <thead><tr><th>Scenario</th><th>Outcome</th><th>State</th><th>Controls</th></tr></thead>
          <tbody>${rows || '<tr><td colspan="4">No scenarios in this run.</td></tr>'}</tbody>
        </table></div>`;
    }
    const blockingReason = resetCompletedState
      ? null
      : !isRunning
        ? !health.writable
          ? health.readOnlyReason
          : !catalog.executable
            ? catalog.errors.join(" ")
            : executionFailure
                && (executionReport.scope === "global"
                  || executionReport.accepted === false)
                ? executionFailure
                : cancelledExecution || cancelledSelection || retryableCancellation
                  ? null
                  : selected && completed < selected.progress.total && !canExecute
                    ? executionEligibility?.reason ?? "Automation stopped before completion."
                : null
        : null;
    const statusMessage = blockingReason ?? executionFailure;
    const canStartNewBatch = Boolean(
      health.writable
      && catalog.executable
      && catalog.entries.length > 0,
    );
    const primaryCanRun = Boolean(
      !isRunning && !blockingReason && canStartNewBatch,
    );
    const catalogRows = catalog.entries.map((entry) => `
      <tr>
        <td><input type="checkbox" class="scenario" data-scenario="${escapeHtml(entry.id)}" checked></td>
        <td><code>${escapeHtml(entry.id)}</code><br>${escapeHtml(entry.title)}</td>
        <td>${Object.entries(entry.expected).map(([key, value]) =>
          `<div><code>${escapeHtml(key)}</code>: ${escapeHtml(
            Array.isArray(value)
              ? value.length === 1
                ? value[0]
                : `one of: ${value.join(", ")}`
              : value,
          )}</div>`).join("")}</td>
      </tr>`).join("");
    const batchRows = batches.map((batch) => {
      const batchRuns = runs.filter((run) => run.batchId === batch.id);
      const deleteBlocked = Boolean(automationStatus?.batchId === batch.id
        || batchRuns.some((run) => run.attempts.some((attempt) =>
          ["PREFLIGHT", "EXECUTING", "CANCELLING"].includes(attempt.state))));
      const progress = batch.progress ?? {};
      const outcomes = progress.outcomes ?? [];
      const terminalOutcomePresent = outcomes.some(({ outcome }) =>
        ["PASS", "FAIL", "SKIPPED", "UNKNOWN"].includes(outcome));
      const activeCorrelationIds = progress.executionEligibility?.activeCorrelationIds ?? [];
      const nextOutcome = progress.nextCatalogId
        ? outcomes.find(({ catalogId }) => catalogId === progress.nextCatalogId)
        : null;
      const globalBlocked = outcomes.some((item) =>
        item.scope === "global" && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome));
      const cancelled = batch.state === "CANCELLED"
        || batch.state === "CANCELLING"
        || outcomes.some(({ outcome }) => outcome === "CANCELLED");
      const batchComplete = !progress.nextCatalogId;
      const fallbackContinueEligible = progress.executionEligibility?.eligible
        && progress.nextCatalogId
        && (!nextOutcome || nextOutcome.outcome === "NOT_STARTED")
        && terminalOutcomePresent
        && activeCorrelationIds.length === 0
        && !globalBlocked
        && !cancelled
        && !batchComplete
        && !["CANCELLING", "BLOCKED"].includes(batch.state);
      const continueEligible = progress.canContinue !== undefined
        ? Boolean(progress.canContinue)
          && progress.continueCatalogId
          && activeCorrelationIds.length === 0
          && !automationStatus?.active
          && !globalBlocked
          && !cancelled
          && !batchComplete
          && !["CANCELLING", "BLOCKED"].includes(batch.state)
          && health.writable
          && catalog.executable
        : Boolean(fallbackContinueEligible)
          && !automationStatus?.active
          && health.writable
          && catalog.executable;
      return `
      <article class="batch-card ${batch.id === selectedBatchId ? "selected" : ""}">
        <button class="batch-row" type="button"
          aria-expanded="${batch.id === expandedBatchId}"
          ${batch.id === expandedBatchId
            ? `aria-controls="run-results-${escapeHtml(batch.id)}"`
            : ""}
          data-batch="${escapeHtml(batch.id)}">
          <span><strong>${escapeHtml(batch.updatedAt ?? "Timestamp unavailable")}</strong>
            <small>${escapeHtml(stateLabel(batch.state))}</small></span>
          <span class="run-progress">${batch.progress.completed}/${batch.progress.total} complete</span>
          <span aria-hidden="true">${batch.id === expandedBatchId ? "−" : "+"}</span>
        </button>
        <div class="toolbar">
          ${continueEligible
          ? `<button class="action secondary" type="button"
              data-action="continue-batch"
              data-batch="${escapeHtml(batch.id)}"
              data-catalog="${escapeHtml(progress.continueCatalogId ?? progress.nextCatalogId)}"><span class="play-icon" aria-hidden="true">▶</span>Continue</button>`
          : ""}
          ${batch.progress.executionEligibility?.eligible
          && batch.progress.outcomes.some(({ outcome, scope }) =>
            outcome === "CANCELLED"
            || outcome === "UNKNOWN"
            || (outcome === "FAIL" && scope !== "global")
            || outcome === "NOT_EXECUTABLE")
          ? `<button class="action secondary" type="button"
              data-action="rerun-batch"
              data-batch="${escapeHtml(batch.id)}"><span class="play-icon" aria-hidden="true">▶</span>Start again</button>`
          : ""}
          <button class="action secondary" type="button" data-action="delete-batch"
            data-batch="${escapeHtml(batch.id)}"
            ${deleteBlocked ? 'disabled title="Stop or settle active automation before deleting this run."' : ""}>Delete run</button>
        </div>
        ${batch.id === expandedBatchId
          ? `<div id="run-results-${escapeHtml(batch.id)}" class="run-results">${scenarioTable(batch)}</div>`
          : ""}
      </article>`;
    }).join("");
    panel.webview.html = `<!doctype html>
      <html>
        <head>
          <meta name="viewport" content="width=device-width, initial-scale=1.0">
          <style>
            ${ARO_OPERATIONS_CSS}
            :root { color-scheme: light dark; --border: var(--vscode-panel-border); --muted: var(--vscode-descriptionForeground); --raised: var(--vscode-editorWidget-background); }
            * { box-sizing: border-box; }
            body { margin: 0; color: var(--vscode-foreground); background: var(--vscode-editor-background); font: 13px/1.45 var(--vscode-font-family); }
            main { padding: 24px; max-width: 900px; margin: auto; }
            h1, h2 { margin: 0; } h1 { font-size: 22px; } h2 { font-size: 15px; }
            .summary { display: flex; align-items: center; justify-content: space-between; gap: 16px; }
            .warning { border-left: 4px solid var(--vscode-inputValidation-warningBorder); padding: 10px 12px; margin: 14px 0; background: var(--raised); }
            .warning strong { display: block; margin-bottom: 2px; }
            .muted { color: var(--muted); }
            .table-wrap { overflow-x: auto; border: 1px solid var(--border); }
            table { width: 100%; border-collapse: collapse; } th, td { padding: 9px; border-bottom: 1px solid var(--border); vertical-align: top; text-align: left; }
            th { color: var(--muted); font-size: 11px; white-space: nowrap; } code, pre { overflow-wrap: anywhere; white-space: pre-wrap; }
            .action {
              display: inline-flex;
              align-items: center;
              justify-content: center;
              min-height: 32px;
              padding: 7px 12px;
              border: 1px solid var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-background)));
              border-radius: 4px;
              cursor: pointer;
              color: var(--vscode-button-foreground);
              background: var(--vscode-button-background);
            }
            .action.secondary {
              color: var(--vscode-button-secondaryForeground);
              background: var(--vscode-button-secondaryBackground);
              border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
              margin: 2px;
            }
            .action:hover:not(:disabled) { background: var(--vscode-button-hoverBackground, var(--vscode-button-background)); }
            .action.secondary:hover:not(:disabled) { background: var(--vscode-button-secondaryHoverBackground, var(--vscode-button-secondaryBackground)); }
            .action:active:not(:disabled) { border-color: var(--vscode-focusBorder); }
            .action:disabled {
              cursor: not-allowed;
              color: var(--vscode-disabledForeground, var(--vscode-button-secondaryForeground));
              background: var(--vscode-button-secondaryBackground);
              border-color: var(--vscode-button-border, var(--vscode-contrastBorder, var(--vscode-button-secondaryBackground)));
              opacity: .55;
            }
            .stats { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: 8px; margin: 18px 0 8px; }
            .stat { padding: 10px; border: 1px solid var(--border); background: var(--raised); }
            .stat strong { display: block; font-size: 20px; }
            .progress-row { display: grid; grid-template-columns: auto 1fr; align-items: center; gap: 10px; margin: 10px 0 18px; }
            .progress-row progress { min-width: 100px; width: 100%; }
            .outcomes { list-style: none; margin: 0; padding: 0; border-top: 1px solid var(--border); }
            .outcomes li { display: flex; justify-content: space-between; align-items: center; gap: 12px; min-height: 38px; padding: 7px 2px; border-bottom: 1px solid var(--border); }
            .outcomes li > span:first-child { min-width: 0; }
            .scenario-reason { display: block; margin-top: 2px; color: var(--muted); }
            .outcome { flex: 0 0 auto; display: inline-block; padding: 2px 6px; border-radius: 3px; background: var(--raised); white-space: nowrap; }
            .pass { color: var(--vscode-testing-iconPassed); } .fail, .blocked, .cancelled { color: var(--vscode-testing-iconFailed); }
            .unknown, .pending, .not_run { color: var(--vscode-testing-iconQueued); }
            .play-icon { display: inline-block; margin-right: 5px; font-size: 11px; line-height: 1; }
            .recovery { display: flex; gap: 7px; flex-wrap: wrap; margin-top: 8px; }
            details { margin-top: 22px; border-top: 1px solid var(--border); padding-top: 12px; }
            summary { cursor: pointer; color: var(--vscode-textLink-foreground); }
            .new-run-actions, .tab-content { margin-top: 18px; }
            .tab-list { display: flex; gap: 2px; margin: 18px 0 0; border-bottom: 1px solid var(--border); }
            .tab { padding: 8px 12px; border: 0; border-bottom: 2px solid transparent; color: var(--muted); background: transparent; cursor: pointer; }
            .tab[aria-selected="true"] { color: var(--vscode-foreground); border-bottom-color: var(--vscode-focusBorder); }
            .tab:focus-visible, .batch-row:focus-visible, .action:focus-visible, summary:focus-visible { outline: 2px solid var(--vscode-focusBorder); outline-offset: 2px; }
            .tab-panel[hidden] { display: none; }
            .tab-panel > h2 { margin-bottom: 10px; }
            .batch-list { display: grid; gap: 7px; margin: 12px 0 20px; }
            .batch-card { border: 1px solid var(--border); background: var(--raised); }
            .batch-card.selected { outline: 1px solid var(--vscode-focusBorder); }
            .batch-row { display: flex; align-items: center; justify-content: space-between; gap: 12px; width: 100%; border: 0; padding: 10px 12px; text-align: left; color: inherit; background: transparent; cursor: pointer; }
            .batch-row > span:first-child { min-width: 0; }
            .batch-row strong, .batch-row small { display: block; }
            .batch-row small, .run-progress { color: var(--muted); }
            .run-progress { white-space: nowrap; }
            .run-results { padding: 0 10px 10px; }
            .scenario-reason { display: block; margin-top: 3px; }
            .failure-details { margin: 8px 0 2px; padding: 0; border: 0; }
            .failure-details > summary { font-size: 12px; }
            .failure-details .mismatch { color: var(--vscode-testing-iconFailed); font-weight: 600; }
            .toolbar { display: flex; gap: 7px; flex-wrap: wrap; align-items: center; }
            .execution-status[hidden] { display: none; }
            .failure-card { margin: 12px 0; padding: 12px; border: 1px solid var(--border); background: var(--raised); }
            .failure-card h3 { margin: 0 0 8px; font-size: 14px; }
            .failure-card .mismatch { color: var(--vscode-testing-iconFailed); font-weight: 600; }
            .running-status { display: flex; align-items: center; flex-wrap: wrap; gap: 8px; margin: 12px 0; padding: 10px; border-left: 3px solid var(--vscode-progressBar-background); background: var(--raised); }
            @media (max-width: 560px) {
              main { padding: 16px; }
              .summary { align-items: stretch; flex-direction: column; }
              .summary .action { width: 100%; }
              .stats { grid-template-columns: repeat(3, 1fr); gap: 5px; }
              .stat { padding: 8px 6px; }
              .batch-row { align-items: flex-start; flex-wrap: wrap; }
              .run-progress { margin-right: auto; }
            }
          </style>
        </head>
        <body>
          <main>
            <section id="overview" aria-labelledby="overview-title">
            <div class="summary">
              <h1 id="overview-title">Regression</h1>
            </div>
            <div class="warning execution-status" id="execution-status" role="alert"
              aria-live="assertive"
              ${statusMessage ? "" : "hidden"}>
              <strong>${blockingReason ? "Action needed" : "Latest result"}</strong>
              ${escapeHtml(statusMessage ?? "")}
              <div class="recovery">
                <button class="action secondary" type="button" data-action="open-new-run">Adjust setup and start again</button>
                <button class="action secondary" type="button" data-action="reset">Reset local regression state</button>
              </div>
            </div>
            ${isRunning ? `
              <div class="running-status" role="status" aria-live="polite">
                <span>${escapeHtml(activeProgressMessage)}</span>
                <button class="action secondary" type="button" data-control="refresh">Refresh</button>
                ${runningAttempt ? `<button class="action secondary" type="button" data-control="cancel"
                  data-run="${escapeHtml(runningAttempt.run.id)}"
                  data-correlation="${escapeHtml(runningAttempt.attempt.id)}">Stop tracking</button>
                  <button class="action secondary" type="button" data-control="unknown"
                  data-run="${escapeHtml(runningAttempt.run.id)}"
                  data-correlation="${escapeHtml(runningAttempt.attempt.id)}">Mark result failed</button>` : ""}
              </div>
            ` : ""}
            <div class="tab-list" role="tablist" aria-label="Regression views">
              <button class="tab" id="tab-new-run" type="button" role="tab"
                aria-selected="true" aria-controls="new-run-panel"
                tabindex="0" data-tab="new-run">New run</button>
              <button class="tab" id="tab-runs" type="button" role="tab"
                aria-selected="false" aria-controls="runs-panel"
                tabindex="-1" data-tab="runs">Runs</button>
            </div>
            <section class="tab-panel" id="new-run-panel" role="tabpanel"
              aria-labelledby="tab-new-run" data-tab-panel="new-run">
              <h2>New run</h2>
              <p class="muted">Choose scenarios, then run them in Copilot Chat with Aro. This page waits for Aro's result and does not copy Chat transcripts.</p>
              <details id="catalog-expectations">
                <summary>Catalog expectations and scenario selection</summary>
                <div class="muted">Fingerprint: <code>${escapeHtml(catalog.fingerprint ?? "unavailable")}</code></div>
                <div class="toolbar">
                  <button class="action secondary" type="button" id="selectAll">Select all</button>
                  <button class="action secondary" type="button" id="selectNone">Select none</button>
                </div>
                <div class="table-wrap"><table>
                  <thead><tr><th>Selected</th><th>ID / scenario</th><th>Expectation</th></tr></thead>
                  <tbody>${catalogRows || '<tr><td colspan="3" role="status">No scenarios are available. Restore the regression catalog, then refresh this page.</td></tr>'}</tbody>
                </table></div>
              </details>
              <div class="new-run-actions">
                <label for="stopAfterThreeFails">
                  <input type="checkbox" id="stopAfterThreeFails" checked>
                  Stop after 3 fails
                </label>
                <button class="action" type="button" id="startRegression"
                  data-enabled="${primaryCanRun}"
                  ${primaryCanRun ? "" : "disabled"}>
                  <span class="play-icon" aria-hidden="true">▶</span>Start run
                </button>
              </div>
            </section>
            <section class="tab-panel" id="runs-panel" role="tabpanel"
              aria-labelledby="tab-runs" data-tab-panel="runs" hidden>
              <div class="stats" aria-label="Selected regression summary">
                <div class="stat"><strong>${counts.pass}</strong><span>Passed</span></div>
                <div class="stat"><strong>${counts.fail}</strong><span>Failed</span></div>
              </div>
              <div class="progress-row">
                <span class="muted">${completed}/${total} complete</span>
                <progress value="${completed}" max="${Math.max(total, 1)}"></progress>
              </div>
              <h2 id="runs-title">Runs</h2>
              <div class="batch-list">${batchRows || '<span class="muted" role="status">No regression runs yet. Choose scenarios in New run, then start a run.</span>'}</div>
              <div class="toolbar">
                <button class="action secondary" type="button" data-action="reset">Reset local regression state</button>
              </div>
            </section>
            </section>
          </main>
          <script>
            const vscode = acquireVsCodeApi();
            const renderedSelection = {
              selectedBatchId: ${JSON.stringify(selectedBatchId)},
              expandedBatchId: ${JSON.stringify(expandedBatchId)},
            };
            const savedState = vscode.getState() ?? {};
            const updateState = (update) => vscode.setState({
              ...(vscode.getState() ?? {}),
              ...update,
            });
            const catalogExpectations = document.getElementById("catalog-expectations");
            if (typeof savedState.catalogExpectationsOpen === "boolean"
              && catalogExpectations) {
              catalogExpectations.open = savedState.catalogExpectationsOpen;
            }
            const tabButtons = [...document.querySelectorAll("[data-tab]")];
            const tabPanels = [...document.querySelectorAll("[data-tab-panel]")];
            const activateTab = (tab, { focus = false, persist = true } = {}) => {
              const selectedTab = ["new-run", "runs"].includes(tab) ? tab : "new-run";
              tabButtons.forEach((button) => {
                const selected = button.dataset.tab === selectedTab;
                button.setAttribute("aria-selected", String(selected));
                button.tabIndex = selected ? 0 : -1;
                if (selected && focus) button.focus();
              });
              tabPanels.forEach((panel) => {
                panel.hidden = panel.dataset.tabPanel !== selectedTab;
              });
              if (persist) updateState({ activeTab: selectedTab });
              return selectedTab;
            };
            activateTab(savedState.activeTab, { persist: false });
            tabButtons.forEach((button, index) => {
              button.addEventListener("click", () => {
                activateTab(button.dataset.tab);
              });
              button.addEventListener("keydown", (event) => {
                if (!["ArrowLeft", "ArrowRight", "Home", "End"].includes(event.key)) return;
                event.preventDefault();
                const nextIndex = event.key === "Home" ? 0
                  : event.key === "End" ? tabButtons.length - 1
                    : event.key === "ArrowRight"
                      ? (index + 1) % tabButtons.length
                      : (index - 1 + tabButtons.length) % tabButtons.length;
                activateTab(tabButtons[nextIndex].dataset.tab, { focus: true });
              });
            });
            if (savedState.selectedBatchId
              && (savedState.selectedBatchId !== renderedSelection.selectedBatchId
                || savedState.expandedBatchId !== renderedSelection.expandedBatchId)) {
              vscode.postMessage({ type: "restoreSelection", ...savedState });
            } else {
              updateState(renderedSelection);
            }
            catalogExpectations?.addEventListener("toggle", () => {
              updateState({ catalogExpectationsOpen: catalogExpectations.open });
            });
            let scrollFrame = 0;
            window.addEventListener("scroll", () => {
              if (scrollFrame) return;
              scrollFrame = requestAnimationFrame(() => {
                scrollFrame = 0;
                updateState({ scrollY: window.scrollY });
              });
            });
            if (Number.isFinite(savedState.scrollY)) {
              requestAnimationFrame(() => window.scrollTo(0, savedState.scrollY));
            }
            document.getElementById("selectAll")?.addEventListener("click", () => {
              document.querySelectorAll(".scenario").forEach((input) => { input.checked = true; });
              updateStartAvailability();
            });
            document.getElementById("selectNone")?.addEventListener("click", () => {
              document.querySelectorAll(".scenario").forEach((input) => { input.checked = false; });
              updateStartAvailability();
            });
            const updateStartAvailability = () => {
              const start = document.getElementById("startRegression");
              if (!start) return;
              start.disabled = start.dataset.enabled !== "true"
                || ![...document.querySelectorAll(".scenario")].some(
                  (input) => input.checked,
                );
            };
            document.querySelectorAll(".scenario").forEach((input) => {
              input.addEventListener("change", updateStartAvailability);
            });
            updateStartAvailability();
            document.getElementById("startRegression")?.addEventListener("click", () => {
              vscode.postMessage({
                type: "startBatch",
                catalogIds: [...document.querySelectorAll(".scenario:checked")].map(
                  (input) => input.dataset.scenario,
                ),
                stopAfterThreeFails: document.getElementById("stopAfterThreeFails")?.checked !== false,
              });
            });
            document.querySelectorAll(".batch-row[data-batch]").forEach((button) => button.addEventListener("click", () => {
              const expandedBatchId = button.dataset.batch === renderedSelection.expandedBatchId
                ? null
                : button.dataset.batch;
              updateState({
                selectedBatchId: button.dataset.batch,
                expandedBatchId,
                scrollY: window.scrollY,
              });
              vscode.postMessage({
                type: "toggleRun",
                batchId: button.dataset.batch,
                expandedBatchId,
              });
            }));
            document.querySelectorAll("[data-control]").forEach((button) => button.addEventListener("click", () => {
              if (button.dataset.control === "refresh") {
                vscode.postMessage({ type: "refreshStatus" });
                return;
              }
              vscode.postMessage({
                type: "control",
                action: button.dataset.control,
                runId: button.dataset.run,
                correlationId: button.dataset.correlation,
                catalogId: button.dataset.catalog,
                batchId: button.dataset.batch,
              });
            }));
            document.querySelectorAll("[data-action='rerun-batch']").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({
                type: "startBatch",
                batchId: button.dataset.batch,
              });
            }));
            document.querySelectorAll("[data-action='continue-batch']").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({
                type: "continueBatch",
                batchId: button.dataset.batch,
                catalogId: button.dataset.catalog,
              });
            }));
            document.querySelectorAll("[data-action='rerun-scenario']").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({
                type: "rerunScenario",
                runId: button.dataset.run,
                catalogId: button.dataset.catalog,
                batchId: button.dataset.batch,
              });
            }));
            document.querySelectorAll("[data-action='delete-batch']").forEach((button) => button.addEventListener("click", () => {
              if (button.disabled) return;
              vscode.postMessage({
                type: "deleteBatch",
                batchId: button.dataset.batch,
              });
            }));
            document.querySelectorAll("[data-action='copy-failure']").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({
                type: "copyFailure",
                runId: button.dataset.run,
                batchId: button.dataset.batch,
              });
            }));
            document.querySelectorAll("[data-action='reset']").forEach((button) => button.addEventListener("click", () => {
              vscode.postMessage({ type: "resetState" });
            }));
            document.querySelectorAll("[data-action='open-new-run']").forEach((button) => button.addEventListener("click", () => {
              activateTab("new-run");
              const catalogExpectations = document.getElementById("catalog-expectations");
              if (catalogExpectations) {
                catalogExpectations.open = true;
                catalogExpectations.scrollIntoView({ behavior: "smooth", block: "start" });
              }
            }));
            function renderRecoveryStatus(status, heading, message) {
              if (typeof status.replaceChildren === "function") {
                status.replaceChildren();
                const headingNode = document.createElement("strong");
                headingNode.textContent = heading;
                const messageNode = document.createElement("span");
                messageNode.textContent = message;
                const recovery = document.createElement("div");
                recovery.className = "recovery";
                const openRun = document.createElement("button");
                openRun.type = "button";
                openRun.className = "action secondary";
                openRun.dataset.action = "open-new-run";
                openRun.textContent = "Adjust setup and start again";
                openRun.addEventListener("click", () => activateTab("new-run"));
                const reset = document.createElement("button");
                reset.type = "button";
                reset.className = "action secondary";
                reset.dataset.action = "reset";
                reset.textContent = "Reset local regression state";
                reset.addEventListener("click", () => vscode.postMessage({ type: "resetState" }));
                recovery.append(openRun, reset);
                status.append(headingNode, messageNode, recovery);
                return;
              }
              status.textContent = heading + ": " + message;
              status.innerHTML = "";
            }
            window.addEventListener("message", ({ data }) => {
              if (data?.type === "selectionState") {
                updateState({
                  selectedBatchId: data.selectedBatchId ?? null,
                  expandedBatchId: data.expandedBatchId ?? null,
                });
                return;
              }
              if (data?.type === "executionCancelled") {
                const status = document.getElementById("execution-status");
                if (status) {
                  status.hidden = true;
                  if (typeof status.replaceChildren === "function") {
                    status.replaceChildren();
                  } else {
                    status.textContent = "";
                    status.innerHTML = "";
                  }
                }
                document.querySelectorAll(".running-status").forEach((node) => {
                  node.hidden = true;
                  if (typeof node.remove === "function") node.remove();
                });
                const start = document.getElementById("startRegression");
                if (start) {
                  start.dataset.enabled = "true";
                  updateStartAvailability();
                }
                return;
              }
              if (data?.type === "executionProgress") {
                if (data.activeTab === "runs") {
                  updateState({
                    activeTab: "runs",
                    selectedBatchId: data.selectedBatchId ?? null,
                    expandedBatchId: data.expandedBatchId ?? null,
                  });
                  activateTab("runs");
                }
                const status = document.getElementById("execution-status");
                const start = document.getElementById("startRegression");
                if (start) {
                  start.disabled = true;
                  start.innerHTML = '<span class="play-icon" aria-hidden="true">▶</span>Start run';
                }
                if (status) {
                  status.hidden = false;
                  renderRecoveryStatus(status, "Waiting for the result", data.message);
                }
                return;
              }
              if (data?.type === "resetResult"
                && (data.accepted === true || data.outcome === "RESET_COMPLETED")) {
                updateState({
                  selectedBatchId: null,
                  expandedBatchId: null,
                });
                const start = document.getElementById("startRegression");
                if (start) {
                  start.dataset.enabled = "true";
                  updateStartAvailability();
                }
                const status = document.getElementById("execution-status");
                if (status) {
                  status.hidden = true;
                  if (typeof status.replaceChildren === "function") {
                    status.replaceChildren();
                  } else {
                    status.textContent = "";
                    status.innerHTML = "";
                  }
                }
                document.querySelectorAll(".running-status").forEach((node) => {
                  node.hidden = true;
                  if (typeof node.remove === "function") node.remove();
                });
                document.querySelectorAll(".batch-card").forEach((node) => {
                  if (typeof node.remove === "function") node.remove();
                });
                return;
              }
              if (!["executionError", "resetResult", "deleteResult"].includes(data?.type)) return;
              const status = document.getElementById("execution-status");
              const cancelledExecution = [
                "CANCELLED",
                "CALLBACK_CANCELLED",
                "CALLBACK_ABORTED",
                "EXECUTION_ABORTED",
                "ABORTED",
              ].includes(data?.outcome)
                || data?.settleReason === "cancelled"
                || data?.settleReason === "aborted"
                || /(?:cancelled|cancellation|abort(?:ed|ion))/i.test(
                  data?.message ?? "",
                );
              if (cancelledExecution) {
                if (status) {
                  status.hidden = true;
                  if (typeof status.replaceChildren === "function") {
                    status.replaceChildren();
                  } else {
                    status.textContent = "";
                    status.innerHTML = "";
                  }
                }
                document.querySelectorAll(".running-status").forEach((node) => {
                  node.hidden = true;
                  if (typeof node.remove === "function") node.remove();
                });
                const start = document.getElementById("startRegression");
                if (start) {
                  start.dataset.enabled = "true";
                  updateStartAvailability();
                }
                return;
              }
              if (!status) return;
              status.hidden = false;
                const outcomeLabels = {
                  PASS: "Passed",
                  FAIL: "Failed",
                  UNKNOWN: "Unknown",
                  BLOCKED: "Action needed",
                  CANCELLED: "Cancelled",
                  AWAITING_CALLBACK: "Waiting for result",
                  RESET_COMPLETED: "State reset",
                  RESET_RESULT: "State reset",
                  RESET_FAILED: "Could not reset state",
                  DELETE_COMPLETED: "Run deleted",
                  DELETE_BLOCKED: "Deletion blocked",
                  DELETE_FAILED: "Could not delete run",
                  EXECUTION_FAILED: "Run failed",
                };
                const heading = data.type === "resetResult"
                  ? "Regression state"
                  : data.type === "deleteResult"
                    ? "Regression run"
                    : "Latest result";
                const message = (outcomeLabels[data.outcome] || "Update") + ": " + data.message;
                renderRecoveryStatus(status, heading, message);
            });
          </script>
        </body>
      </html>`;
    await panel.webview.postMessage({
      type: "selectionState",
      selectedBatchId,
      expandedBatchId,
    });
  }

  async function continueBatch(batchId) {
    if (!runCommandId) {
      throw new Error("Regression run command is unavailable in this extension host.");
    }
    if (runner.automationStatus?.()?.active) {
      await render();
      return;
    }
    const batch = await runner.getBatch(batchId);
    const progress = batch?.progress ?? {};
    const outcomes = progress.outcomes ?? [];
    const nextOutcome = progress.nextCatalogId
      ? outcomes.find(({ catalogId }) => catalogId === progress.nextCatalogId)
      : null;
    const fallbackContinueEligible = Boolean(
      progress.executionEligibility?.eligible
      && progress.nextCatalogId
      && (!nextOutcome || nextOutcome.outcome === "NOT_STARTED")
      && outcomes.some(({ outcome }) =>
        ["PASS", "FAIL", "SKIPPED", "UNKNOWN"].includes(outcome))
      && progress.executionEligibility.activeCorrelationIds.length === 0
      && !outcomes.some((item) =>
        item.scope === "global" && ["FAIL", "NOT_EXECUTABLE"].includes(item.outcome))
      && !outcomes.some(({ outcome }) => outcome === "CANCELLED")
      && !["CANCELLED", "CANCELLING", "BLOCKED"].includes(batch.state),
    );
    if (!batch
      || !progress.nextCatalogId
      || ["CANCELLED", "CANCELLING", "BLOCKED"].includes(batch.state)
      || (!progress.canContinue && !fallbackContinueEligible)) {
      await render();
      return;
    }
    resetCompletedState = false;
    selectedBatchId = batchId;
    expandedBatchId = batchId;
    await panel?.webview.postMessage({
      type: "executionProgress",
      label: "Continuing regression…",
      message: "Opening the next NOT_STARTED scenario in Copilot Chat.",
      activeTab: "runs",
      selectedBatchId: batchId,
      expandedBatchId: batchId,
    });
    await render({
      selectedBatchId: batchId,
      expandedBatchId: batchId,
    });
    const execution = vscode.commands.executeCommand(runCommandId, {
      action: "continueBatchAutomation",
      batchId,
      preflight: preflight(),
    });
    let renderInProgress = false;
    const progressTimer = setInterval(() => {
      if (renderInProgress) return;
      renderInProgress = true;
      void render().finally(() => {
        renderInProgress = false;
      });
    }, 750);
    let result;
    try {
      result = await execution;
    } finally {
      clearInterval(progressTimer);
    }
    if (result?.accepted === false) {
      void vscode.window.showErrorMessage(
        `Regression Continue was blocked: ${result.reason || result.errors?.join(" ") || "The batch could not continue."}`,
      );
      await render();
      return;
    }
    if (result?.accepted !== true
      || !["AWAITING_CALLBACK", "PASS", "FAIL", "SKIPPED"].includes(result.outcome)) {
      void vscode.window.showErrorMessage(
        "Regression Chat handoff did not start or return a valid terminal result.",
      );
      await render();
      return;
    }
    if (result.outcome === "AWAITING_CALLBACK") {
      if (callbackRefreshTimer) clearInterval(callbackRefreshTimer);
      let refreshing = false;
      callbackRefreshTimer = setInterval(() => {
        if (refreshing) return;
        refreshing = true;
        void render().finally(() => {
          refreshing = false;
          if (!runner.automationStatus?.()?.active) {
            clearInterval(callbackRefreshTimer);
            callbackRefreshTimer = null;
          }
        });
      }, 750);
    }
    await render();
  }

  async function confirmAndStart({ batchId, catalogIds, stopAfterThreeFails }) {
    const selected = batchId ? await runner.getBatch(batchId) : null;
    const effectiveStopAfterThreeFails = selected?.stopAfterThreeFails
      ?? (stopAfterThreeFails !== false);
    const scenarioCount = selected?.progress.total ?? catalogIds?.length ?? 0;
    const confirmation = await vscode.window.showWarningMessage(
      `Open Copilot Chat in Aro mode for ${scenarioCount} regression scenario${scenarioCount === 1 ? "" : "s"}? Complete any setup first. Use an isolated development profile so unrelated work is preserved. An unavailable scenario is recorded as FAIL.`,
      { modal: true },
      "Start automated regression",
    );
    if (confirmation !== "Start automated regression") return;
    resetCompletedState = false;
    try {
      await panel?.webview.postMessage({
        type: "executionProgress",
        label: "Opening Aro Chat…",
        message: "Opening Copilot Chat in Aro mode and waiting for the result.",
      });
      let batch = selected;
      if (!batch) {
        const created = await runner.createBatch({
          catalogIds,
          stopAfterThreeFails: effectiveStopAfterThreeFails,
        });
        if (created.outcome === "NOT_EXECUTABLE" || created.outcome === "FAIL") {
          throw new Error(created.errors.join(" "));
        }
        batch = await runner.getBatch(created.id);
      }
      selectedBatchId = batch.id;
      expandedBatchId = batch.id;
      const executionProgress = {
        type: "executionProgress",
        label: "Opening Aro Chat…",
        message: "Opening Copilot Chat in Aro mode and waiting for the result.",
        activeTab: "runs",
        selectedBatchId: batch.id,
        expandedBatchId: batch.id,
      };
      await panel?.webview.postMessage(executionProgress);
      await render({
        selectedBatchId: batch.id,
        expandedBatchId: batch.id,
      });
      await panel?.webview.postMessage(executionProgress);
      if (!runCommandId) {
        throw new Error("Regression run command is unavailable in this extension host.");
      }
      const execution = vscode.commands.executeCommand(runCommandId, {
        action: "startBatchAutomation",
        batchId: batch.id,
        preflight: preflight(),
        stopAfterThreeFails: effectiveStopAfterThreeFails,
      });
      let renderInProgress = false;
      const progressTimer = setInterval(() => {
        if (renderInProgress) return;
        renderInProgress = true;
        void render().finally(() => {
          renderInProgress = false;
        });
      }, 750);
      let result;
      try {
        result = await execution;
      } finally {
        clearInterval(progressTimer);
      }
      if (result?.accepted === false) {
        const error = new Error(result.reason || result.errors?.join(" ") || "Regression execution failed.");
        Object.assign(error, result);
        throw error;
      }
      if (result?.accepted !== true
        || !["AWAITING_CALLBACK", "PASS", "FAIL", "SKIPPED"].includes(result.outcome)) {
        throw new Error("Regression Chat handoff did not start or return a valid terminal result.");
      }
      if (result.outcome === "AWAITING_CALLBACK") {
        if (callbackRefreshTimer) clearInterval(callbackRefreshTimer);
        let refreshing = false;
        callbackRefreshTimer = setInterval(() => {
          if (refreshing) return;
          refreshing = true;
          void render().finally(() => {
            refreshing = false;
            if (!runner.automationStatus?.()?.active) {
              clearInterval(callbackRefreshTimer);
              callbackRefreshTimer = null;
            }
          });
        }, 750);
      }
    } catch (error) {
      const cancelledExecution = isCancelledExecutionReport({
        outcome: error?.outcome,
        settleReason: error?.settleReason,
        reason: error?.reason || error?.message,
      });
      if (cancelledExecution) {
        if (callbackRefreshTimer) clearInterval(callbackRefreshTimer);
        callbackRefreshTimer = null;
        await panel?.webview.postMessage({
          type: "executionCancelled",
          message: "Local callback tracking was cancelled; no callback result was claimed.",
          outcome: "CALLBACK_CANCELLED",
          activeCorrelationIds: [],
        });
        await render();
        return;
      }
      void vscode.window.showErrorMessage(
        `Automated regression did not start: ${error?.message || "Regression execution failed."}`,
      );
      await panel?.webview.postMessage({
        type: "executionError",
        message: error?.message || "Regression execution failed.",
        outcome: error?.outcome || "EXECUTION_FAILED",
        activeCorrelationIds: error?.activeCorrelationIds ?? [],
      });
      return;
    }
    await render();
  }

  function showHydrationError(error) {
    if (!panel) return;
    panel.webview.html = `<!doctype html>
      <html><head><style>${ARO_OPERATIONS_CSS}</style></head><body><main>
        <h1>Regression</h1>
        <p role="alert">Regression details could not be loaded: ${escapeHtml(error?.message || "Unknown error.")}</p>
      </main></body></html>`;
  }

  function hydrate() {
    void new Promise((resolve) => setImmediate(resolve))
      .then(() => render())
      .catch(showHydrationError);
  }

  function show() {
    if (panel) {
      panel.reveal(vscode.ViewColumn.Active);
      hydrate();
      return;
    }
    panel = vscode.window.createWebviewPanel(
      "aro-mgmt.regressionRunner",
      "Regression",
      vscode.ViewColumn.Active,
      { enableScripts: true, retainContextWhenHidden: true },
    );
    panel.onDidDispose(() => {
      panel = null;
      if (callbackRefreshTimer) clearInterval(callbackRefreshTimer);
      callbackRefreshTimer = null;
    });
    renderLoading();
    panel.webview.onDidReceiveMessage(async (message) => {
      if (message.type === "restoreSelection") {
        if (resetCompletedState) {
          await panel?.webview.postMessage({
            type: "selectionState",
            selectedBatchId: null,
            expandedBatchId: null,
          });
          return;
        }
        await render({
          selectedBatchId: message.selectedBatchId,
          expandedBatchId: message.expandedBatchId,
        });
        return;
      }
      if (message.type === "refreshStatus") {
        await render();
        return;
      }
      if (message.type === "startBatch") {
        if (!message.catalogIds?.length && !message.batchId) return;
        await confirmAndStart({
          batchId: message.batchId ?? null,
          catalogIds: message.catalogIds ?? [],
          stopAfterThreeFails: message.stopAfterThreeFails,
        });
        return;
      }
      if (message.type === "continueBatch") {
        if (!message.batchId) return;
        await continueBatch(message.batchId);
        return;
      }
      if (message.type === "rerunScenario") {
        if (!message.runId || !message.catalogId || !message.batchId) return;
        const confirmation = await vscode.window.showWarningMessage(
          "Rerun this regression scenario? A new attempt will be appended to the existing run.",
          { modal: true },
          "Start scenario again",
        );
        if (confirmation !== "Start scenario again") return;
        resetCompletedState = false;
        if (!runCommandId) {
          throw new Error("Regression run command is unavailable in this extension host.");
        }
        await vscode.commands.executeCommand(runCommandId, {
          catalogId: message.catalogId,
          runId: message.runId,
          batchId: message.batchId,
          preflight: preflight(),
          explicitConfirmation: true,
        });
        await render();
        return;
      }
      if (message.type === "toggleRun") {
        if (resetCompletedState) {
          await panel?.webview.postMessage({
            type: "selectionState",
            selectedBatchId: null,
            expandedBatchId: null,
          });
          return;
        }
        await render({
          selectedBatchId: message.batchId,
          expandedBatchId: message.expandedBatchId,
        });
        return;
      }
      if (message.type === "copyFailure") {
        if (!message.runId) return;
        try {
          let scenarioRun = typeof runner.get === "function"
            ? await runner.get(message.runId)
            : null;
          if (!scenarioRun) {
            scenarioRun = (await runner.list()).find((run) => run.id === message.runId) ?? null;
          }
          if (!scenarioRun) {
            void vscode.window.showErrorMessage("The persisted scenario run could not be found.");
            return;
          }
          const catalogEntry = currentCatalog().entries.find((entry) =>
            entry.id === scenarioRun.catalogId);
          const diagnostic = formatFailureDiagnostic(
            scenarioRun,
            message.batchId,
            catalogEntry?.title ?? scenarioRun.title,
          );
          await vscode.env.clipboard.writeText(diagnostic);
          void vscode.window.showInformationMessage(
            "Failure details copied to the clipboard for Aro Chat.",
          );
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Could not copy regression failure details: ${error?.message || "unknown reason"}`,
          );
        }
        return;
      }
      if (message.type === "deleteBatch") {
        if (!message.batchId) return;
        const batch = await runner.getBatch?.(message.batchId);
        const confirmation = await vscode.window.showWarningMessage(
          `Delete this persisted regression run${batch ? ` (${batch.progress.completed}/${batch.progress.total} complete)` : ""}? Its batch and scenario results will be removed while unrelated workspace state is preserved.`,
          { modal: true },
          "Delete regression run",
        );
        if (confirmation !== "Delete regression run") return;
        try {
          const result = await runner.deleteBatch(message.batchId);
          if (result.accepted) {
            if (selectedBatchId === message.batchId) selectedBatchId = null;
            if (expandedBatchId === message.batchId) expandedBatchId = null;
            void vscode.window.showInformationMessage(
              "Regression run deleted. Unrelated workspace state was preserved.",
            );
          } else {
            void vscode.window.showErrorMessage(
              result.reason || "The regression run could not be deleted.",
            );
          }
          await panel?.webview.postMessage({
            type: "deleteResult",
            message: result.reason,
            outcome: result.outcome,
            activeCorrelationIds: result.activeCorrelationIds ?? [],
          });
        } catch (error) {
          void vscode.window.showErrorMessage(
            `Regression run deletion failed: ${error?.message || "unknown reason"}`,
          );
          await panel?.webview.postMessage({
            type: "deleteResult",
            message: error?.message || "Regression run deletion failed.",
            outcome: "DELETE_FAILED",
            activeCorrelationIds: [],
          });
        }
        await render();
        return;
      }
      if (message.type === "resetState") {
        const confirmation = await vscode.window.showWarningMessage(
          "Reset local regression state? This starts a fresh regression record while stopping pending automation tracking and preserving unrelated workspace state. An open Copilot Chat request may continue, but later updates will be ignored.",
          { modal: true },
          "Reset regression state",
        );
        if (confirmation !== "Reset regression state") return;
        try {
          const result = await runner.resetRegressionState();
          const resetCompleted = result?.outcome === "RESET_COMPLETED"
            || result?.accepted === true;
          if (resetCompleted) {
            resetCompletedState = true;
            selectedBatchId = null;
            expandedBatchId = null;
            if (callbackRefreshTimer) clearInterval(callbackRefreshTimer);
            callbackRefreshTimer = null;
          }
          await panel?.webview.postMessage({
            type: "resetResult",
            message: result?.reason || "Regression state reset.",
            outcome: result?.outcome,
            activeCorrelationIds: result?.activeCorrelationIds ?? [],
            accepted: result?.accepted === true,
          });
          if (resetCompleted) {
            await panel?.webview.postMessage({
              type: "selectionState",
              selectedBatchId: null,
              expandedBatchId: null,
            });
            void vscode.window.showInformationMessage(
              "Regression state reset. Unrelated workspace state was preserved.",
            );
          } else {
            void vscode.window.showErrorMessage(result?.reason);
          }
        } catch (error) {
          await panel?.webview.postMessage({
            type: "resetResult",
            message: error?.message || "Regression state reset failed.",
            outcome: "RESET_FAILED",
            activeCorrelationIds: [],
          });
          void vscode.window.showErrorMessage(
            `Regression state reset failed: ${error?.message || "unknown reason"}`,
          );
        }
        await render();
        return;
      }
      if (message.type === "control") {
        const labels = {
          cancel: "Stop tracking",
          unknown: "Mark result failed",
          skip: "Skip scenario",
          "mark-failed-before-start": "Mark as failed",
        };
        const confirmation = await vscode.window.showWarningMessage(
          message.action === "cancel"
            ? "Stop tracking this regression locally? This does not stop Copilot Chat. Any later result will be ignored."
            : message.action === "unknown"
              ? "Mark this result as unknown because no completion was received? Copilot Chat may continue, but later updates will be ignored."
            : message.action === "skip"
              ? "Skip this active callback-waiting regression scenario? It will be recorded as SKIPPED, settled locally, and automation will advance if eligible."
            : `${labels[message.action]}?`,
          { modal: true },
          labels[message.action],
        );
        if (confirmation !== labels[message.action]) return;
        if (message.action === "cancel") {
          await runner.cancel(message.runId, message.correlationId);
        } else if (message.action === "unknown") {
          await runner.finalizeUnknown(message.runId, message.correlationId);
        } else if (message.action === "skip") {
          await runner.skip(message.runId, message.correlationId, message.requestId);
        } else if (message.action === "mark-failed-before-start") {
          await (runner.markScenarioFailed ?? runner.markScenarioNotExecutable)(
            message.batchId,
            message.catalogId,
          );
        }
        await render();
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
          Buffer.from(`${JSON.stringify(await runner.exportAll(), null, 2)}\n`, "utf8"),
        );
        void vscode.window.showInformationMessage(
          "Regression evidence exported; no credentials or raw transcripts are included.",
        );
      }
    });
    hydrate();
  }

  return { show, refresh: render };
}

module.exports = { createRegressionView };
