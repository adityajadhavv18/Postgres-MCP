import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";
import express from "express";
import cors from "cors";
import { tools, handleTool } from "./tools.js";
import { runAgentTurn } from "./llm.js";
import { log } from "./logger.js";

const PORT = process.env.PORT ?? 3001;

// ── Session store ─────────────────────────────────────────────────────────────
const sessions = new Map(); // sessionId → Array<{role, content}>

function getHistory(sessionId) {
  if (!sessions.has(sessionId)) {
    sessions.set(sessionId, []);
    log.info(`New session created: ${sessionId}`);
  }
  return sessions.get(sessionId);
}

// ── MCP Server ────────────────────────────────────────────────────────────────
const mcp = new McpServer({ name: "postgres-mcp", version: "1.0.0" });

mcp.tool(
  "query_database",
  "Run a read-only SQL SELECT query",
  { sql: z.string() },
  async ({ sql }) => {
    log.info(`[MCP] query_database called`);
    const result = await handleTool("query_database", { sql });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

mcp.tool("list_tables", "List all tables in the database", {}, async () => {
  log.info(`[MCP] list_tables called`);
  const result = await handleTool("list_tables", {});
  return { content: [{ type: "text", text: JSON.stringify(result, null, 2) }] };
});

mcp.tool(
  "describe_table",
  "Describe columns of a table",
  { table_name: z.string() },
  async ({ table_name }) => {
    log.info(`[MCP] describe_table called: ${table_name}`);
    const result = await handleTool("describe_table", { table_name });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

mcp.tool(
  "create_patient",
  "Create a new patient record. Provide at least a name.",
  {
    name: z.string().min(1),
    date_of_birth: z.string().optional(),
    gender: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    diagnosis: z.string().optional(),
    notes: z.string().optional(),
  },
  async (args) => {
    log.info(`[MCP] create_patient called`);
    const result = await handleTool("create_patient", args);
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

mcp.tool(
  "update_patient",
  "Update an existing patient record by ID.",
  {
    patient_id: z.number().int().positive(),
    name: z.string().optional(),
    date_of_birth: z.string().optional(),
    gender: z.string().optional(),
    phone: z.string().optional(),
    email: z.string().optional(),
    address: z.string().optional(),
    diagnosis: z.string().optional(),
    notes: z.string().optional(),
  },
  async (args) => {
    log.info(`[MCP] update_patient called: id=${args.patient_id}`);
    const result = await handleTool("update_patient", args);
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

mcp.tool(
  "delete_patient",
  "Permanently delete a patient record by ID.",
  { patient_id: z.number().int().positive() },
  async ({ patient_id }) => {
    log.info(`[MCP] delete_patient called: id=${patient_id}`);
    const result = await handleTool("delete_patient", { patient_id });
    return {
      content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
    };
  },
);

// ── HTTP middleware ───────────────────────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static("ui"));

// Request logger middleware
app.use((req, _res, next) => {
  log.request(req.method, req.path, req.body);
  next();
});

// ── Routes ────────────────────────────────────────────────────────────────────
app.get("/tools", (_req, res) => {
  log.response(200, `Returned ${tools.length} tool definitions`);
  res.json(tools);
});

app.post("/tool", async (req, res) => {
  const { name, args } = req.body;
  log.info(`Direct tool invocation: ${name}`);
  try {
    const result = await handleTool(name, args ?? {});
    log.response(200, `Tool ${name} OK`);
    res.json(result);
  } catch (err) {
    log.error(`POST /tool → ${name}`, err);
    res.status(500).json({ error: err.message });
  }
});

app.post("/chat/reset", (req, res) => {
  const sessionId = req.headers["x-session-id"] ?? "default";
  const had = sessions.has(sessionId);
  sessions.delete(sessionId);
  log.info(`Session reset: ${sessionId}  (existed: ${had})`);
  log.response(200, "Session cleared");
  res.json({ ok: true });
});

// ── Chat endpoint ─────────────────────────────────────────────────────────────
app.post("/chat", async (req, res) => {
  const { message } = req.body;
  const sessionId = req.headers["x-session-id"] ?? "default";

  if (!message?.trim()) {
    log.warn("Empty message received on /chat");
    return res.status(400).json({ error: "message is required" });
  }

  const history = getHistory(sessionId);
  log.session(sessionId, history.length);

  history.push({ role: "user", content: message });

  try {
    const { reply, toolCalls } = await runAgentTurn(history);

    history.push({ role: "assistant", content: reply });

    log.info(`Agent reply ready  (${toolCalls.length} tool call(s) made)`);
    log.response(200, "Chat response sent");

    return res.json({ reply, toolCalls });
  } catch (err) {
    log.error("POST /chat — runAgentTurn", err);
    history.pop(); // undo the user message push
    return res.status(500).json({ error: err.message });
  }
});

// ── Start ─────────────────────────────────────────────────────────────────────
app.listen(PORT, () => {
  log.divider();
  log.server(`HTTP server listening on http://localhost:${PORT}`);
  log.server(`Static UI served from ./ui`);
  log.server(`MCP stdio mode: run with --mcp flag`);
  log.divider();
});

// ── MCP stdio mode ────────────────────────────────────────────────────────────
if (process.argv.includes("--mcp")) {
  log.server("Starting MCP stdio transport...");
  const transport = new StdioServerTransport();
  await mcp.connect(transport);
  log.server("MCP connected");
}
