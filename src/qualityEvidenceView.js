// Routing Insights markup and message handling for local quality evidence:
// actual-model confirmation, optional rating, learning toggle and reset.

const {
  complexityTotal,
  confirmModel,
  revokeConfirmation,
  setRating,
} = require("./qualityEvidence");
const { renderAroProvenanceIcon } = require("./webviewTheme");

const VISIBLE_OBSERVATIONS = 20;
const QUALITY_MESSAGE_TYPES = Object.freeze([
  "qualityConfirm", "qualityRevoke", "qualityRating", "qualityLearning", "qualityReset",
]);
const CONFIRMATION_ERRORS = Object.freeze({
  "model-required": "Select the model you observed before confirming.",
  "model-not-in-live-inventory": "That model is not in the current live Chat model inventory.",
  "result-not-found": "That result no longer exists.",
  "evidence-read-only": "Quality evidence uses a newer format and is read-only.",
  "invalid-rating": "Rating must be between 1 and 5.",
});

function renderQualityEvidenceSection({ store, liveModels = [], escapeHtml }) {
  const readOnly = store.writable ? "" : " disabled";
  const rows = [...store.observations].reverse().slice(0, VISIBLE_OBSERVATIONS)
    .map((entry, index) => {
      const binding = `data-request="${escapeHtml(entry.requestId)}" data-hash="${escapeHtml(entry.workerResultHash)}" data-route="${escapeHtml(entry.routeFingerprint)}"`;
      const label = `${entry.domain} result recorded ${entry.createdAt}`;
      const confirmed = entry.confirmed
        ? `<strong>${escapeHtml(`${entry.confirmed.vendor}/${entry.confirmed.id}`)}</strong> ${renderAroProvenanceIcon("user-confirmed", { escapeHtml, detail: "Your attestation, not host proof" })}`
        : `<span class="muted">Unverified · does not affect ranking</span>`;
      const options = liveModels.map((model) =>
        `<option value="${escapeHtml(JSON.stringify({ vendor: model.vendor, id: model.id }))}">${escapeHtml(`${model.vendor}/${model.id}`)}</option>`).join("");
      const signals = [
        `Judge ${entry.judge ? entry.judge.quality : "unavailable"}`,
        `Specialist ${entry.specialist ? entry.specialist.quality : "unavailable"}`,
      ].join(" · ");
      const ratingOptions = [null, 1, 2, 3, 4, 5].map((value) =>
        `<option value="${value ?? ""}"${entry.rating === value ? " selected" : ""}>${value ?? "No rating"}</option>`).join("");
      const ratingSource = entry.ratingSource
        ? `<br><span class="muted">Low-quality signal: ${escapeHtml(entry.ratingSource)}</span>`
        : "";
      return `<tr>
        <td>${escapeHtml(entry.createdAt)}<br><span class="muted">${escapeHtml(entry.domain)} · complexity ${entry.complexity ? `${complexityTotal(entry.complexity)}/100 (confidence ${entry.complexity.confidence})` : "unavailable"}</span></td>
        <td>${entry.requested ? escapeHtml(`${entry.requested.vendor}/${entry.requested.id}`) : "Unavailable"}<br><span class="muted">Runtime-resolved: unavailable (not reported by host)</span></td>
        <td>${confirmed}</td>
        <td>${escapeHtml(signals)}<br><label>Rating <select data-quality-rating ${binding} aria-label="${escapeHtml(`Rating for ${label}`)}"${readOnly}>${ratingOptions}</select></label>${ratingSource}</td>
        <td>
          <select id="quality-model-${index}" aria-label="${escapeHtml(`Observed model for ${label}`)}" aria-describedby="quality-confirm-warning"${readOnly}><option value="" selected disabled>${liveModels.length ? "Select observed model" : "Live inventory unavailable"}</option>${options}</select>
          <button class="action" type="button" data-quality-confirm="quality-model-${index}" ${binding} aria-label="${escapeHtml(`Change model for ${label}`)}"${readOnly}>Change</button>
          ${entry.confirmed ? `<button class="action" type="button" data-quality-revoke ${binding} aria-label="${escapeHtml(`Remove confirmation for ${label}`)}"${readOnly}>Remove</button>` : ""}
        </td>
      </tr>`;
    }).join("");
  return `<section class="section" aria-labelledby="quality-evidence-title">
    <div class="section-head"><h2 id="quality-evidence-title">Quality evidence and model confirmation</h2>
      <div><label><input type="checkbox" id="quality-learning"${store.learningEnabled ? " checked" : ""}${readOnly}> Learn from local quality evidence</label>
      <button class="action" type="button" id="quality-reset"${readOnly}>Reset evidence…</button></div></div>
    <p class="notice" id="quality-confirm-warning">Confirm a model only if you observed it actually produce that result. The requested model is not proof of the model that ran. Ratings count only for confirmed results. Evidence is numeric and local to this machine; no prompts or responses are stored.</p>
    ${store.writable ? "" : '<p class="error" role="alert">Quality evidence uses a newer format and is read-only.</p>'}
    <div class="table-wrap"><table>
      <thead><tr><th scope="col">Result</th><th scope="col">Requested model</th><th scope="col">Actual model</th><th scope="col">Quality signals</th><th scope="col">Confirm observed model</th></tr></thead>
      <tbody>${rows || '<tr><td colspan="5">No execution results recorded yet.</td></tr>'}</tbody>
    </table></div>
    ${store.observations.length > VISIBLE_OBSERVATIONS ? `<p class="muted">Showing the newest ${VISIBLE_OBSERVATIONS} of ${store.observations.length} results.</p>` : ""}
  </section>`;
}

// Runs inside the webview, which has already acquired `vscode`.
const QUALITY_EVIDENCE_SCRIPT = `
  const qualityBinding = (element) => ({
    requestId: element.dataset.request,
    workerResultHash: element.dataset.hash,
    routeFingerprint: element.dataset.route,
  });
  document.querySelectorAll("[data-quality-confirm]").forEach((button) =>
    button.addEventListener("click", () => {
      const value = document.getElementById(button.dataset.qualityConfirm).value;
      vscode.postMessage({ type: "qualityConfirm", ...qualityBinding(button), model: value ? JSON.parse(value) : null });
    }));
  document.querySelectorAll("[data-quality-revoke]").forEach((button) =>
    button.addEventListener("click", () =>
      vscode.postMessage({ type: "qualityRevoke", ...qualityBinding(button) })));
  document.querySelectorAll("[data-quality-rating]").forEach((select) =>
    select.addEventListener("change", () =>
      vscode.postMessage({ type: "qualityRating", ...qualityBinding(select), rating: select.value ? Number(select.value) : null })));
  document.getElementById("quality-learning")?.addEventListener("change", (event) =>
    vscode.postMessage({ type: "qualityLearning", enabled: event.target.checked }));
  document.getElementById("quality-reset")?.addEventListener("click", () =>
    vscode.postMessage({ type: "qualityReset" }));
`;

// Returns { error } with a user-facing message when the change is rejected.
async function handleQualityEvidenceMessage(message, {
  update,
  readLiveModels,
  confirmReset,
}) {
  const binding = {
    requestId: message.requestId,
    workerResultHash: message.workerResultHash,
    routeFingerprint: message.routeFingerprint,
  };
  let mutation;
  if (message.type === "qualityConfirm") {
    const liveModels = await readLiveModels();
    mutation = (store) => confirmModel(store, binding, message.model, liveModels);
  } else if (message.type === "qualityRevoke") {
    mutation = (store) => revokeConfirmation(store, binding);
  } else if (message.type === "qualityRating") {
    mutation = (store) => setRating(store, binding, message.rating);
  } else if (message.type === "qualityLearning") {
    if (typeof message.enabled !== "boolean") return {};
    mutation = (store) => ({ store: { ...store, learningEnabled: message.enabled } });
  } else if (message.type === "qualityReset") {
    if (!await confirmReset()) return {};
    mutation = (store) => ({ store: { ...store, observations: [], exclusions: [] } });
  } else {
    return {};
  }
  const result = await update(mutation);
  return result?.error
    ? { error: CONFIRMATION_ERRORS[result.error] ?? "Quality evidence was not updated." }
    : {};
}

const RANK_REASON_LABELS = Object.freeze({
  "learned-complexity": "Learned quality for similar complexity",
  "learned-domain": "Learned domain quality",
  evidence: "Benchmark evidence",
  configured: "Configured candidate order",
  credits: "Credits (lowest first)",
});

const rankReasonLabel = (reason) => RANK_REASON_LABELS[reason] ?? "Unranked";

function describeLearnedQuality(summary) {
  return [
    summary.support
      ? `Quality ${summary.quality}/100`
      : "Score unavailable",
    `confidence ${summary.confidence ?? "none"}`,
    `${summary.freshSamples} fresh / ${summary.staleSamples} stale confirmed results`,
    `newest ${summary.newestAgeDays === null ? "n/a" : `${summary.newestAgeDays}d ago`}`,
    `${summary.complexityProfiles} with complexity (matched per task)`,
  ].join(" · ");
}

module.exports = {
  describeLearnedQuality,
  rankReasonLabel,
  QUALITY_EVIDENCE_SCRIPT,
  QUALITY_MESSAGE_TYPES,
  handleQualityEvidenceMessage,
  renderQualityEvidenceSection,
};
