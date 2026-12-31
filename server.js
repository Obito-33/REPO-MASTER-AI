import http from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, resolve, sep } from "node:path";

const root = process.cwd();
const mime = { ".html":"text/html; charset=utf-8", ".css":"text/css; charset=utf-8", ".js":"text/javascript; charset=utf-8", ".json":"application/json; charset=utf-8", ".webmanifest":"application/manifest+json; charset=utf-8", ".svg":"image/svg+xml", ".png":"image/png", ".ico":"image/x-icon" };

function send(res, status, data) {
  res.writeHead(status, { "content-type":"application/json; charset=utf-8", "cache-control":"no-store" });
  res.end(JSON.stringify(data));
}
async function readBody(req) {
  let raw = "";
  for await (const chunk of req) {
    raw += chunk;
    if (raw.length > 100_000) throw new Error("Request body too large");
  }
  return raw ? JSON.parse(raw) : {};
}
async function github(path) {
  if (!process.env.GITHUB_TOKEN) throw new Error("GITHUB_TOKEN is missing in Railway Variables.");
  const response = await fetch("https://api.github.com" + path, { headers: {
    authorization: "Bearer " + process.env.GITHUB_TOKEN,
    accept: "application/vnd.github+json",
    "x-github-api-version": "2022-11-28",
    "user-agent": "REPO-MASTER-AI"
  }});
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.message || "GitHub API error " + response.status);
  return data;
}
async function makePlan(repository) {
  if (!process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is missing in Railway Variables.");
  const safeRepo = String(repository || "").replace(/[^a-zA-Z0-9_.\/-]/g, "");
  if (!/^[a-zA-Z0-9_.-]+\/[a-zA-Z0-9_.-]+$/.test(safeRepo)) throw new Error("Invalid repository name.");
  const meta = await github("/repos/" + safeRepo);
  const tree = await github("/repos/" + safeRepo + "/git/trees/" + encodeURIComponent(meta.default_branch) + "?recursive=1");
  const paths = (tree.tree || []).filter(item => item.type === "blob").slice(0, 250).map(item => item.path);
  const prompt = [
    "You are a cautious senior software auditor. Analyze only the supplied repository metadata and file paths.",
    "Do not claim tests passed or features exist unless evidence is supplied. Return project purpose hypothesis, detected stack, evidence, missing information, prioritized next steps, risks, and verification commands.",
    JSON.stringify({ repository:safeRepo, description:meta.description, language:meta.language, default_branch:meta.default_branch, paths })
  ].join("\n\n");
  const response = await fetch("https://openrouter.ai/api/v1/chat/completions", {
    method:"POST",
    headers:{ authorization:"Bearer " + process.env.OPENROUTER_API_KEY, "content-type":"application/json", "http-referer":process.env.APP_URL || "https://repo-master-ai-production.up.railway.app", "x-title":"REPO-MASTER-AI" },
    body:JSON.stringify({ model:process.env.OPENROUTER_MODEL || "openrouter/auto", messages:[{role:"user",content:prompt}], temperature:0.2 })
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok) throw new Error(data.error?.message || "OpenRouter API error " + response.status);
  return data.choices?.[0]?.message?.content || "No audit plan returned.";
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url || "/", "http://localhost");
  try {
    if (url.pathname === "/health" || url.pathname === "/api/health") {
      send(res, 200, { ok:true, service:"REPO-MASTER-AI", version:"0.2.0" }); return;
    }
    if (url.pathname.startsWith("/api/")) {
      if (!process.env.API_ACCESS_TOKEN) { send(res, 503, { error:"API_ACCESS_TOKEN is not configured in Railway Variables." }); return; }
      if (req.headers.authorization !== "Bearer " + process.env.API_ACCESS_TOKEN) { send(res, 401, { error:"Unauthorized. Add the workspace access token in Settings." }); return; }
      if (url.pathname === "/api/repos" && req.method === "GET") {
        const owner = (process.env.GITHUB_OWNER || "Obito-33").toLowerCase();
        const repos = await github("/user/repos?per_page=100&sort=updated&visibility=all&affiliation=owner,collaborator,organization_member");
        send(res, 200, { repositories:repos.filter(repo => repo.owner?.login?.toLowerCase() === owner).map(repo => ({ name:repo.name, description:repo.description, visibility:repo.private ? "private" : "public", html_url:repo.html_url, default_branch:repo.default_branch })) }); return;
      }
      if (url.pathname === "/api/scan" && req.method === "POST") {
        const body = await readBody(req);
        if (typeof body.repository !== "string") { send(res, 400, { error:"repository is required" }); return; }
        const plan = await makePlan(body.repository);
        send(res, 200, { repository:body.repository, plan, status:"plan_ready", execution:"not_started" }); return;
      }
      send(res, 404, { error:"Not found" }); return;
    }
    const relative = url.pathname === "/" ? "index.html" : decodeURIComponent(url.pathname).replace(/^\/+/, "");
    const file = resolve(root, relative);
    if (file !== root && !file.startsWith(root + sep)) { res.writeHead(403); res.end("Forbidden"); return; }
    try {
      if (!statSync(file).isFile()) throw new Error("Not a file");
      res.writeHead(200, { "content-type":mime[extname(file)] || "application/octet-stream", "x-content-type-options":"nosniff" });
      createReadStream(file).pipe(res);
    } catch { res.writeHead(404, { "content-type":"text/plain; charset=utf-8" }); res.end("Not found"); }
  } catch (error) {
    send(res, 500, { error:error.message || "Internal server error" });
  }
});

const port = Number(process.env.PORT || 3000);
server.listen(port, "0.0.0.0", () => console.log("REPO-MASTER-AI listening on " + port));
