# Sierra Interactive MCP Connector

A private MCP server that exposes Sierra Interactive's lead/task/note API as tools Claude can call.

## What it does

Provides 6 tools: `sierra_find_leads`, `sierra_get_lead`, `sierra_add_note`, `sierra_get_notes`,
`sierra_add_task`, `sierra_find_tasks`, `sierra_find_agents` — built directly from Sierra's
public API docs (base URL `https://api.sierrainteractivedev.com`, auth via the `Sierra-ApiKey` header).

## Why this needs to be deployed somewhere

MCP connectors are servers that stay running and reachable over HTTPS — a Claude account connects
to a URL, not to a file. This code can't run inside a Claude chat session (those are temporary);
it needs a small always-on host.

## Deploy (Render.com — free tier works for this)

1. Push this folder to a GitHub repo (or use Render's "deploy from local" option).
2. In Render: New → Web Service → connect the repo.
3. Build command: `npm install`. Start command: `npm start`.
4. Add environment variables:
   - `SIERRA_API_KEY` — your key from Sierra: Gear Icon → Integrations → Sierra Interactive
   - `SIERRA_BASE_URL` — `https://api.sierrainteractivedev.com` (default, can omit)
5. Deploy. Render gives you a URL like `https://sierra-connector.onrender.com`.
6. Your MCP endpoint is `https://sierra-connector.onrender.com/mcp`.

Any other Node host works the same way (Fly.io, Railway, a VPS with a process manager, etc.) —
the only requirements are: runs `npm start`, has the `SIERRA_API_KEY` env var set, and is reachable
over HTTPS.

## Connect it to Claude

In Claude's connector settings, add a custom connector and point it at your deployed `/mcp` URL.
Once added, the `sierra_*` tools become available in chat.

## Local test (won't work from most sandboxed environments — needs real network egress)

```bash
npm install
SIERRA_API_KEY=your-key npm start
# in another terminal:
curl -X POST http://localhost:3000/mcp -H "Content-Type: application/json" \
  -d '{"jsonrpc":"2.0","id":1,"method":"tools/list"}'
```

## Security notes

- Treat `SIERRA_API_KEY` like a password — anyone with it can read/write your leads. Only set it
  as an environment variable, never commit it to source control.
- If the key ever leaks, regenerate it in Sierra by disabling/re-enabling the integration
  (Gear Icon → Integrations → Sierra Interactive) — this invalidates the old key everywhere.
- This server has no auth of its own in front of `/mcp`. If you deploy it publicly, anyone who
  finds the URL could call it. Consider adding a shared-secret header check, or restricting network
  access, before using this beyond a quick test.
