import dotenv from "dotenv";
import OpenAI from "openai";
import { pool } from "./db.js";
import { tools, handleTool } from "./tools.js";
import { log } from "./logger.js";

dotenv.config();

const openai = new OpenAI({ apiKey: process.env.OPENAI_API_KEY });
const MODEL = process.env.OPENAI_MODEL ?? "gpt-4o-mini";
const MAX_TOOL_ROUNDS = 8;

// ── Fetch live DB schema ───────────────────────────────────────────────────────
async function getSchemaText() {
  const res = await pool.query(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema = 'public'
    ORDER BY table_name, ordinal_position
  `);

  const map = {};
  res.rows.forEach((r) => {
    if (!map[r.table_name]) map[r.table_name] = [];
    map[r.table_name].push(`${r.column_name} (${r.data_type})`);
  });

  return Object.entries(map)
    .map(([t, cols]) => `Table ${t}: ${cols.join(", ")}`)
    .join("\n");
}

// ── System prompt ─────────────────────────────────────────────────────────────
async function buildSystemPrompt() {
  log.info("Fetching DB schema for system prompt...");
  const schema = await getSchemaText();
  log.info(`Schema loaded — ${schema.split("\n").length} table(s) found`);

  return `You are an expert medical data assistant connected to a PostgreSQL database and a Patient REST API.

DATABASE SCHEMA:
${schema}

CAPABILITIES:
- Use query_database for any read / analytics request. Always alias tables; prefix columns with aliases when joining. Add LIMIT 200 unless aggregating.
- Use list_tables / describe_table to explore schema before querying when unsure.
- Use create_patient, update_patient, delete_patient to manage patient records via the API.

RULES:
- Always inspect tool results before replying. If a query returns an error, fix the SQL and retry (up to ${MAX_TOOL_ROUNDS} rounds).
- Reply in clear, concise business language. When returning tabular data, summarise key insights.
- Never fabricate data. If a tool returns no rows, say so.`;
}

// ── Agentic loop ──────────────────────────────────────────────────────────────
export async function runAgentTurn(history) {
  log.divider();
  log.info(`Starting agent turn  (history length: ${history.length} messages)`);

  const systemPrompt = await buildSystemPrompt();

  const messages = [{ role: "system", content: systemPrompt }, ...history];

  const toolCallLog = [];
  let rounds = 0;

  for (let round = 0; round < MAX_TOOL_ROUNDS; round++) {
    rounds = round + 1;
    log.agentRound(round, MAX_TOOL_ROUNDS);
    log.llm(MODEL, tools.length);

    const response = await openai.chat.completions.create({
      model: MODEL,
      messages,
      tools,
      tool_choice: "auto",
      temperature: 0,
    });

    const choice = response.choices[0];
    const assistantMsg = choice.message;
    const hasToolCalls = !!assistantMsg.tool_calls?.length;

    log.llmResult(choice.finish_reason, hasToolCalls);

    // Log token usage if available
    if (response.usage) {
      log.info(
        `Tokens — prompt: ${response.usage.prompt_tokens}  completion: ${response.usage.completion_tokens}  total: ${response.usage.total_tokens}`,
      );
    }

    messages.push(assistantMsg);

    // ── No tool call → final answer ───────────────────────────────────────────
    if (choice.finish_reason === "stop" || !hasToolCalls) {
      const reply = assistantMsg.content ?? "";
      log.agentFinish(reply, rounds);
      log.divider();
      return { reply, toolCalls: toolCallLog, rawMessages: messages };
    }

    // ── Execute all tool calls in parallel ────────────────────────────────────
    log.info(
      `Executing ${assistantMsg.tool_calls.length} tool call(s) in parallel...`,
    );

    const toolResults = await Promise.all(
      assistantMsg.tool_calls.map(async (tc) => {
        let args;
        try {
          args = JSON.parse(tc.function.arguments);
        } catch {
          log.warn(
            `Failed to parse args for ${tc.function.name}: ${tc.function.arguments}`,
          );
          args = {};
        }

        log.toolCall(tc.function.name, args);
        const result = await handleTool(tc.function.name, args);
        toolCallLog.push({ name: tc.function.name, args, result });

        return {
          role: "tool",
          tool_call_id: tc.id,
          content: JSON.stringify(result),
        };
      }),
    );

    messages.push(...toolResults);
  }

  // Safety fallback
  log.warn(
    `Agent hit MAX_TOOL_ROUNDS (${MAX_TOOL_ROUNDS}) without a final answer`,
  );
  log.divider();
  return {
    reply:
      "I reached the maximum number of steps trying to answer your question. Please try rephrasing or breaking it into smaller parts.",
    toolCalls: toolCallLog,
    rawMessages: messages,
  };
}
