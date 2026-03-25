import dotenv from "dotenv";
import OpenAI from "openai";
import { pool } from "./db.js";

dotenv.config();

const openai = new OpenAI({
  apiKey: process.env.OPENAI_API_KEY,
});

/* ---------- GET FULL DB SCHEMA ---------- */
async function getSchemaText() {
  const res = await pool.query(`
    SELECT table_name, column_name, data_type
    FROM information_schema.columns
    WHERE table_schema='public'
    ORDER BY table_name, ordinal_position
  `);

  const map = {};
  res.rows.forEach(r => {
    if (!map[r.table_name]) map[r.table_name] = [];
    map[r.table_name].push(`${r.column_name} (${r.data_type})`);
  });

  return Object.entries(map)
    .map(([t, cols]) => `Table ${t}: ${cols.join(", ")}`)
    .join("\n");
}

/* ---------- STEP 1: THINK + GENERATE SQL ---------- */
export async function generateSQL(history) {
  const schema = await getSchemaText();

  const conversation = history
    .map(m => `${m.role}: ${m.content}`)
    .join("\n");

  const prompt = `
You are an autonomous senior BI data analyst.

DATABASE SCHEMA:
${schema}

CONVERSATION:
${conversation}

TASK:
- Understand latest user intent
- Decide required tables
- When joining tables ALWAYS use aliases
- ALWAYS prefix columns with alias
- Generate VALID PostgreSQL SELECT query
- Add LIMIT 200 unless aggregation

Return ONLY raw SQL.
No markdown.
If unclear return: ERROR: reason
`;

  const resp = await openai.responses.create({
    model: "gpt-4.1-mini",
    input: prompt,
    temperature: 0,
  });

  let sql = resp.output_text.trim();

  sql = sql.replace(/```sql/gi, "")
           .replace(/```/g, "")
           .trim();

  return sql;
}

/* ---------- STEP 2: INTERPRET RESULT ---------- */
export async function interpretResult(history, userQuestion, sql, result) {

  const conversation = history
    .map(m => `${m.role}: ${m.content}`)
    .join("\n");

  const prompt = `
You are a senior business analyst AI.

Conversation:
${conversation}

User latest question:
${userQuestion}

SQL executed:
${sql}

Query result:
${JSON.stringify(result.rows)}

Explain insights in simple natural language.
Be concise and professional.
`;

  const resp = await openai.responses.create({
    model: "gpt-4.1-mini",
    input: prompt,
    temperature: 0.3,
  });

  return resp.output_text;
}

/* ---------- EXECUTE ---------- */
export async function runSQL(sql) {
  const res = await pool.query(sql);

  return {
    rows: res.rows,
    fields: res.fields.map(f => f.name),
    rowCount: res.rowCount,
  };
}