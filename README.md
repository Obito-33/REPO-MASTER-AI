# REPO-MASTER-AI

Mobile-first AI workspace for auditing and improving the repositories in your GitHub account.

## What this starter includes
- Installable, responsive PWA dashboard.
- Project inventory, scan status, progress fields, and activity feed.
- Backend API boundary for GitHub repository discovery and OpenRouter planning.
- Secret-safe configuration: credentials are supplied as server environment variables, never committed.
- Basic validation and GitHub Actions CI.

## Architecture
- `public/`: browser app (static PWA).
- `worker/`: Cloudflare Worker API.
- GitHub access is performed server-side using `GITHUB_TOKEN`.
- OpenRouter requests are performed server-side using `OPENROUTER_API_KEY`.

## Setup
1. Deploy the Worker in `worker/` to Cloudflare.
2. Set Worker secrets:
   - `GITHUB_TOKEN`: GitHub token with the minimum required repository read/write permissions. Start with read-only until you explicitly enable write operations.
   - `OPENROUTER_API_KEY`: your OpenRouter key.\n   - `API_ACCESS_TOKEN`: a separate long random secret used by the app to protect API calls.
3. Set Worker variable `GITHUB_OWNER=Obito-33`.
4. Set `ALLOWED_ORIGIN` to the exact deployed frontend origin (for example, your GitHub Pages URL).\n5. In the app Settings, enter the Worker URL and the same `API_ACCESS_TOKEN` value.

Do not paste API keys into source files or commit them. Use Cloudflare secrets.

## Current limitations
This is the first foundation commit, not a completed autonomous coding agent. Safe repository analysis and AI task planning are the first milestones. Executing untrusted project code requires an isolated build runner; this Worker must not execute arbitrary repository code. Automated commits/pushes should be added only with explicit approval and per-repository controls.

## Local preview
Serve the repository root with any static HTTP server. The frontend files are under `public/`.

## API
- `GET /api/health`
- `GET /api/repos` — lists public and private repositories owned by the configured GitHub account (token permissions permitting).
- `POST /api/scan` — creates a structured repository audit plan using OpenRouter. Body: `{ "repository": "Obito-33/name" }`.

