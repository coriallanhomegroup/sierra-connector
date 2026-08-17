#!/usr/bin/env node
/**
 * Sierra Interactive MCP Connector
 *
 * A private MCP server exposing Sierra Interactive's lead/task/note API as tools
 * a Claude account can call as a custom connector.
 *
 * Deploy this somewhere always-on (Render, Fly.io, a small VPS, etc.) with:
 *   SIERRA_API_KEY   - your Sierra-ApiKey (Gear Icon > Integrations > Sierra Interactive)
 *   SIERRA_BASE_URL  - defaults to https://api.sierrainteractivedev.com
 *   PORT             - defaults to 3000
 *
 * Then add the deployed URL as a custom connector in Claude's connector settings.
 */
const express = require("express");
const fetch = require("node-fetch");
const { McpServer } = require("@modelcontextprotocol/sdk/server/mcp.js");
const { StreamableHTTPServerTransport } = require("@modelcontextprotocol/sdk/server/streamableHttp.js");
const { z } = require("zod");

const SIERRA_BASE_URL = process.env.SIERRA_BASE_URL || "https://api.sierrainteractivedev.com";
const SIERRA_API_KEY = process.env.SIERRA_API_KEY;

if (!SIERRA_API_KEY) {
  console.error("Missing SIERRA_API_KEY environment variable.");
  process.exit(1);
}

async function sierraRequest(method, path, { query, body } = {}) {
  const url = new URL(SIERRA_BASE_URL + path);
  if (query) {
    for (const [k, v] of Object.entries(query)) {
      if (v === undefined || v === null) continue;
      if (Array.isArray(v)) v.forEach((item) => url.searchParams.append(k, item));
      else url.searchParams.append(k, v);
    }
  }
  const res = await fetch(url.toString(), {
    method,
    headers: {
      "Sierra-ApiKey": SIERRA_API_KEY,
      "Content-Type": "application/json",
    },
    body: body ? JSON.stringify(body) : undefined,
  });
  const text = await res.text();
  let json;
  try {
    json = JSON.parse(text);
  } catch {
    json = { success: false, raw: text, httpStatus: res.status };
  }
  if (!res.ok) {
    json.httpStatus = res.status;
  }
  return json;
}

function buildServer() {
  const server = new McpServer({ name: "sierra-interactive", version: "1.0.0" });

  server.registerTool(
    "sierra_find_leads",
    {
      title: "Find Sierra leads",
      description: "Search Sierra Interactive leads by name, email, phone, status, tags, agent, or date range.",
      inputSchema: {
        name: z.string().optional(),
        email: z.string().optional(),
        phone: z.string().optional(),
        leadStatus: z.string().optional().describe("New, Qualify, Active, Prime, Pending, Closed, Archived, Junk, DoNotContact, Watch, Blocked, AllActive, AllExceptDeleted"),
        agentEmail: z.string().optional(),
        leadCreationDateFrom: z.string().optional().describe("mm/dd/yyyy"),
        leadUpdateDateFrom: z.string().optional().describe("ISO date-time"),
        pageSize: z.number().min(1).max(100).optional(),
        pageNumber: z.number().min(1).optional(),
      },
    },
    async (args) => {
      const data = await sierraRequest("GET", "/leads/find", { query: args });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_get_lead",
    {
      title: "Get Sierra lead details",
      description: "Retrieve full details for a single lead by ID, email, or phone.",
      inputSchema: {
        leadIdOrEmail: z.string(),
        includeSavedSearches: z.boolean().optional(),
        includeTags: z.boolean().optional(),
        includeActionPlans: z.boolean().optional(),
      },
    },
    async ({ leadIdOrEmail, ...rest }) => {
      const data = await sierraRequest("GET", `/leads/get/${encodeURIComponent(leadIdOrEmail)}`, { query: rest });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_add_note",
    {
      title: "Add note to a Sierra lead",
      description: "Add a note to a lead's record, optionally notifying the assigned agent.",
      inputSchema: {
        leadIdOrEmail: z.string(),
        message: z.string(),
        shouldNotify: z.boolean().optional(),
      },
    },
    async ({ leadIdOrEmail, ...body }) => {
      const data = await sierraRequest("POST", `/leads/${encodeURIComponent(leadIdOrEmail)}/note`, { body });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_get_notes",
    {
      title: "Get notes for a Sierra lead",
      description: "Retrieve all notes logged against a lead.",
      inputSchema: {
        leadIdOrEmail: z.string(),
        pageSize: z.number().optional(),
        pageNumber: z.number().optional(),
        sortOrder: z.enum(["asc", "desc"]).optional(),
      },
    },
    async ({ leadIdOrEmail, ...query }) => {
      const data = await sierraRequest("GET", `/notes/${encodeURIComponent(leadIdOrEmail)}`, { query });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_add_task",
    {
      title: "Add a task to a Sierra lead",
      description: "Create a follow-up task assigned to an agent for a specific lead.",
      inputSchema: {
        leadIdOrEmail: z.string(),
        toUserId: z.number().describe("Sierra admin user ID the task is assigned to"),
        dueOn: z.string().describe("ISO date-time, e.g. 2026-08-25T00:00:00.000Z"),
        taskType: z.enum(["Other", "Email", "PhoneCall", "TextMessage", "OnSiteMessage"]).optional(),
        contents: z.string().optional().describe("Required when taskType is Other"),
        isFavorite: z.boolean().optional(),
      },
    },
    async ({ leadIdOrEmail, ...body }) => {
      const data = await sierraRequest("POST", `/leads/${encodeURIComponent(leadIdOrEmail)}/task`, { body });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_find_tasks",
    {
      title: "Find Sierra lead tasks",
      description: "Search tasks by lead, assignee, creator, due-date range, or type.",
      inputSchema: {
        leadId: z.number().optional(),
        toUserId: z.number().optional(),
        byUserId: z.number().optional(),
        minDueOn: z.string().optional(),
        maxDueOn: z.string().optional(),
        taskType: z.string().optional(),
        pageSize: z.number().optional(),
        pageNumber: z.number().optional(),
      },
    },
    async (args) => {
      const data = await sierraRequest("GET", "/lead-task", { query: args });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  server.registerTool(
    "sierra_find_agents",
    {
      title: "Find Sierra agents/users",
      description: "Look up agents on the account by name, email, office, or status.",
      inputSchema: {
        name: z.string().optional(),
        email: z.string().optional(),
        status: z.string().optional(),
        pageSize: z.number().optional(),
        pageNumber: z.number().optional(),
      },
    },
    async (args) => {
      const data = await sierraRequest("GET", "/agents/find", { query: args });
      return { content: [{ type: "text", text: JSON.stringify(data, null, 2) }] };
    }
  );

  return server;
}

const app = express();
app.use(express.json());

app.post("/mcp", async (req, res) => {
  const server = buildServer();
  const transport = new StreamableHTTPServerTransport({ sessionIdGenerator: undefined });
  res.on("close", () => {
    transport.close();
    server.close();
  });
  await server.connect(transport);
  await transport.handleRequest(req, res, req.body);
});

app.get("/healthz", (req, res) => res.json({ ok: true }));

const port = process.env.PORT || 3000;
app.listen(port, () => {
  console.log(`Sierra Interactive MCP connector listening on :${port}`);
});
