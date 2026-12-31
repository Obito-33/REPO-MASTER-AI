const json = (data, status = 200) => new Response(JSON.stringify(data), { status, headers: { "content-type": "application/json; charset=utf-8", "cache-control": "no-store" } });
const cors = (request, env) => ({
  "access-control-allow-origin": env.ALLOWED_ORIGIN || new URL(request.url).origin,
  "access-control-allow-methods": "GET,POST,OPTIONS",
  "access-control-allow-headers": "content-type,authorization",
  "vary": "origin"
});
function reply(data, request, env, status = 200) {
  const response = json(data, status);
  const headers = new Headers(response.headers);
  for (const [key, value] of Object.entries(cors(request, env))) headers.set(key, value);
  return new Response(response.body, { status, headers });
}
async function github(path, env) {
  if (!env.GITHUB_TOKEN) throw new Error("Server GitHub token is not configured.");
  const response = await fetch(`https://api.github.com${path}`, { headers: {
    authorization: `Bearer ${env.GITHUB_TOKEN}`, accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28", "user-agent": "REPO-MASTER-AI"
  }});
  const body = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(body.message || `GitHub returned ${response.status}`);
  return body;
}
async function makePlan(repository, env) {
  if (!env.OPENROUTER_API_KEY) throw new Error("Server OpenRouter key is not configured.");
  const safeRepo = repository.replace(/[^a-zA-Z0-9_.\/-]/g, "");
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(safeRepo)) throw new Error("Invalid repository name.");
  const meta = await github(`/repos/${safeRepo}`, env);
  const tree = await github(`/repos/${safeRepo}/git/trees/${meta.default_branch}?recursive=1`, env);
  const paths = (tree.tree || []).filter(item => item.type === "blob").slice(0, 250).map(item => item.path);
  const prompt = [
    "You are a cautious senior software auditor. Analyze only the supplied repository metadata and file paths.",
    "Do not claim tests passed or features exist unless evidence is supplied. Return: project purpose hypothesis, detected stack, evidence, missing information, prioritized next steps, risks, and verification commands.",
    JSON.stringify({ repository: safeRepo, description: meta.description, language: meta.language, default_branch: meta.default_branch, paths })
  ].join("\n\n");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method: "POST",
    headers: { authorization: `Bearer ${env.OPENROUTER_API_KEY}`, "content-type": "application/json", "http-referer": env.APP_URL || "https://github.com/Obito-33/REPO-MASTER-AI", "x-title": "REPO-MASTER-AI" },
    body: JSON.stringify({ model: env.OPENROUTER_MODEL || "openrouter/auto", messages: [{ role: "user", content: prompt }], temperature: 0.2 })
  });
  const result = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(result.error?.message || `OpenRouter returned ${response.status}`);
  return result.choices?.[0]?.message?.content || "No audit plan returned.";
}
export default {
  async fetch(request, env) {
    if (request.method === "OPTIONS") return new Response(null, { status: 204, headers: cors(request, env) });
    const url = new URL(request.url);
    try {
      if (url.pathname === "/api/health" && request.method === "GET") return reply({ ok: true, service: "REPO-MASTER-AI", version: "0.1.0" }, request, env);
      if (url.pathname.startsWith("/api/") && url.pathname !== "/api/health") {
        if (!env.API_ACCESS_TOKEN) return reply({ error: "API access token is not configured on the server." }, request, env, 503);
        if (request.headers.get("authorization") !== `Bearer ${env.API_ACCESS_TOKEN}`) return reply({ error: "Unauthorized" }, request, env, 401);
      }
      if (url.pathname === "/api/repos" && request.method === "GET") {
        const owner = env.GITHUB_OWNER || "Obito-33";
        const repos = await github("/user/repos?per_page=100&sort=updated&visibility=all&affiliation=owner,collaborator,organization_member", env);
        return reply({ repositories: repos.filter(repo => repo.owner?.login?.toLowerCase() === owner.toLowerCase()).map(repo => ({ name: repo.name, description: repo.description, visibility: repo.private ? "private" : "public", html_url: repo.html_url, default_branch: repo.default_branch })) }, request, env);
      }
      if (url.pathname === "/api/scan" && request.method === "POST") {
        const body = await request.json().catch(() => ({}));
        if (typeof body.repository !== "string") return reply({ error: "repository is required" }, request, env, 400);
        const plan = await makePlan(body.repository, env);
        return reply({ repository: body.repository, plan, status: "plan_ready", execution: "not_started" }, request, env);
      }
      return reply({ error: "Not found" }, request, env, 404);
    } catch (error) {
      return reply({ error: error.message || "Internal error" }, request, env, 500);
    }
  }
};
