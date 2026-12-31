const $ = (selector) => document.querySelector(selector);
const state = { repos: [], apiUrl: localStorage.getItem("repoMasterApiUrl") || window.location.origin, accessToken: localStorage.getItem("repoMasterAccessToken") || "", activity: [] };

function log(message, kind = "info") {
  state.activity.unshift({ message, kind, time: new Date().toLocaleTimeString() });
  state.activity = state.activity.slice(0, 8);
  $("#activity").innerHTML = state.activity.map(item => `<div class="activity-row"><span class="activity-dot ${item.kind}"></span><span>${escapeHtml(item.message)}</span><time>${item.time}</time></div>`).join("");
}
function escapeHtml(value) {
  return String(value).replace(/[&<>"']/g, char => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[char]);
}
function api(path, options = {}) {
  if (!state.apiUrl) throw new Error("Set the Railway backend URL in Settings first.");
  return fetch(new URL(path, state.apiUrl.endsWith("/") ? state.apiUrl : state.apiUrl + "/"), {
    ...options, headers: { "content-type": "application/json", ...(state.accessToken ? { authorization: `Bearer ${state.accessToken}` } : {}), ...(options.headers || {}) }
  }).then(async response => {
    const data = await response.json().catch(() => ({}));
    if (!response.ok) throw new Error(data.error || `Request failed (${response.status})`);
    return data;
  });
}
function renderRepos() {
  $("#repoCount").textContent = state.repos.length;
  $("#pendingCount").textContent = state.repos.filter(repo => !repo.audit).length;
  $("#repoList").innerHTML = state.repos.length ? state.repos.map(repo => {
    const name = escapeHtml(repo.name);
    const description = escapeHtml(repo.description || "No repository description provided.");
    const status = repo.audit ? "Audit available" : "Not audited";
    return `<article class="repo-card"><div class="repo-card-top"><div class="repo-avatar">⌘</div><span class="status">${status}</span></div><h3>${name}</h3><p>${description}</p><div class="repo-meta"><span>◉ ${escapeHtml(repo.visibility || "repository")}</span><a href="${escapeHtml(repo.html_url || "#")}" target="_blank" rel="noreferrer">Open GitHub ↗</a></div><button class="secondary scan-button" data-repo="${name}">Analyze project</button><pre class="audit-result" hidden></pre></article>`;
  }).join("") : `<div class="empty-state"><div class="empty-icon">⌘</div><h3>No repositories found</h3><p>Check your Worker configuration and GitHub access.</p></div>`;
  $("#auditedCount").textContent = state.repos.filter(repo => repo.audit).length;
}
async function loadRepos() {
  $("#connectionState").textContent = "Connecting…";
  $("#notice").textContent = "Loading repositories from GitHub…";
  try {
    const data = await api("/api/repos");
    state.repos = Array.isArray(data.repositories) ? data.repositories : [];
    $("#connectionState").textContent = "Connected";
    $("#notice").textContent = `Loaded ${state.repos.length} repositories from GitHub.`;
    renderRepos(); log(`Loaded ${state.repos.length} repositories.`, "success");
  } catch (error) {
    $("#connectionState").textContent = "Connection failed";
    $("#notice").textContent = error.message; log(error.message, "error");
  }
}
async function scanRepo(name, button) {
  const card = button.closest(".repo-card");
  const output = card.querySelector(".audit-result");
  button.disabled = true; button.textContent = "Analyzing…";
  try {
    const data = await api("/api/scan", { method: "POST", body: JSON.stringify({ repository: `Obito-33/${name}` }) });
    output.hidden = false; output.textContent = data.plan || JSON.stringify(data, null, 2);
    log(`AI audit completed for ${name}.`, "success");
  } catch (error) {
    output.hidden = false; output.textContent = error.message;
    log(`Audit failed for ${name}: ${error.message}`, "error");
  } finally { button.disabled = false; button.textContent = "Analyze project"; }
}
$("#connectButton").addEventListener("click", loadRepos);
$("#refreshButton").addEventListener("click", loadRepos);
$("#repoList").addEventListener("click", event => {
  const button = event.target.closest(".scan-button");
  if (button) scanRepo(button.dataset.repo, button);
});
$("#settingsButton").addEventListener("click", () => {
  $("#apiUrl").value = state.apiUrl; $("#accessToken").value = state.accessToken; $("#settingsDialog").showModal();
});
$("#settingsForm").addEventListener("submit", event => {
  if (event.submitter?.id !== "saveSettings") return;
  event.preventDefault();
  state.apiUrl = $("#apiUrl").value.trim().replace(/\/$/, "");
  state.accessToken = $("#accessToken").value.trim();
  localStorage.setItem("repoMasterApiUrl", state.apiUrl);
  localStorage.setItem("repoMasterAccessToken", state.accessToken);
  $("#settingsDialog").close(); $("#notice").textContent = "Settings saved. Connect to load your repositories.";
});
if ("serviceWorker" in navigator) window.addEventListener("load", () => navigator.serviceWorker.register("./sw.js").catch(() => {}));
