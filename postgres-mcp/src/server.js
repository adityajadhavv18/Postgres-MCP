import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { StdioServerTransport } from '@modelcontextprotocol/sdk/server/stdio.js';
import { z } from 'zod';
import express from 'express';
import cors from 'cors';
import { pool } from './db.js';
import { tools, handleTool } from './tools.js';
import { generateSQL, runSQL, interpretResult } from './llm.js';

// ── MCP Server (for Claude Desktop / MCP clients) ──────────────────────────

const chatMemory = [];

const mcp = new McpServer({
  name: 'postgres-mcp',
  version: '1.0.0',
});

mcp.tool(
  'query_database',
  'Run a read-only SQL SELECT query',
  { sql: z.string() },
  async ({ sql }) => {
    const result = await handleTool('query_database', { sql });
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  }
);

mcp.tool(
  'list_tables',
  'List all tables in the database',
  {},
  async () => {
    const result = await handleTool('list_tables', {});
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  }
);

mcp.tool(
  'describe_table',
  'Describe columns of a table',
  { table_name: z.string() },
  async ({ table_name }) => {
    const result = await handleTool('describe_table', { table_name });
    return { content: [{ type: 'text', text: JSON.stringify(result, null, 2) }] };
  }
);

// ── HTTP Server (for the Chat UI) ───────────────────────────────────────────
const app = express();
app.use(cors());
app.use(express.json());
app.use(express.static('ui'));

// List available tools
app.get('/tools', (_req, res) => {
  res.json(tools);
});

// Execute a tool directly
app.post('/tool', async (req, res) => {
  const { name, args } = req.body;
  const result = await handleTool(name, args || {});
  res.json(result);
});

// Natural language → auto SQL query via simple keyword routing
app.post('/chat', async (req, res) => {

  const { message } = req.body;

  try {
    // store user message in memory
    chatMemory.push({ role: "user", content: message });

    // STEP 1 — Agent generates SQL using full history
    const sql = await generateSQL(chatMemory);

    if (sql.startsWith("ERROR")) {
      return res.json({
        type: "error",
        message: sql,
      });
    }

    // STEP 2 — execute query
    const result = await runSQL(sql);

    // STEP 3 — explain result
    const explanation = await interpretResult(chatMemory, message, sql, result);

    // store assistant response in memory
    chatMemory.push({ role: "assistant", content: explanation });

    return res.json({
      type: "analysis",
      sql,
      explanation,
      table: result,
    });

  } catch (err) {
    return res.json({
      type: "error",
      message: err.message,
    });
  }

});

const PORT = 3000;
app.listen(PORT, () => {
  console.log(`\n🚀 HTTP UI server running at http://localhost:${PORT}`);
  console.log(`📦 MCP stdio server ready for Claude Desktop\n`);
});

// Start MCP stdio transport (for Claude Desktop)
if (process.argv.includes('--mcp')) {
  const transport = new StdioServerTransport();
  await mcp.connect(transport);
}