import { pool } from "./db.js";
import { log } from "./logger.js";

const PATIENT_API_BASE =
  process.env.PATIENT_API_BASE ?? "http://localhost:8000";
const PATIENT_API_TOKEN = process.env.PATIENT_API_TOKEN;

// ── Patient API helper ────────────────────────────────────────────────────────
export async function callPatientAPI(method, path, body) {
  const url = `${PATIENT_API_BASE}${path}`;
  log.apiCall(method, url);

  const init = {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${PATIENT_API_TOKEN}`,
    },
  };
  if (body && Object.keys(body).length > 0) init.body = JSON.stringify(body);

  const t0 = Date.now();
  const res = await fetch(url, init);
  const data = await res.json();
  log.apiResult(method, url, res.status, Date.now() - t0);

  if (!res.ok) {
    throw new Error(data?.detail ?? `HTTP ${res.status}`);
  }
  return data;
}

// ── Tool definitions (OpenAI function-calling schema) ─────────────────────────
export const tools = [
  {
    type: "function",
    function: {
      name: "query_database",
      description:
        "Run a read-only SQL SELECT query against the PostgreSQL database. Use this for any analytics, reporting, or data lookup question.",
      parameters: {
        type: "object",
        properties: {
          sql: {
            type: "string",
            description:
              "A valid PostgreSQL SELECT statement. Always alias tables and prefix columns with aliases when joining. Add LIMIT 200 unless using aggregation.",
          },
        },
        required: ["sql"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "list_tables",
      description:
        "List all tables in the public schema. Call this first when the user asks about what data is available.",
      parameters: { type: "object", properties: {} },
    },
  },
  {
    type: "function",
    function: {
      name: "describe_table",
      description:
        "Get column names and data types for a specific table. Use before writing a query to ensure correct column names.",
      parameters: {
        type: "object",
        properties: {
          table_name: {
            type: "string",
            description: "The exact name of the table to describe.",
          },
        },
        required: ["table_name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "create_patient",
      description: "Create a new patient record. Requires at least a name.",
      parameters: {
        type: "object",
        properties: {
          name: { type: "string", description: "Full name of the patient" },
          date_of_birth: {
            type: "string",
            description: "ISO format, e.g. 1990-05-20",
          },
          gender: { type: "string" },
          phone: { type: "string" },
          email: { type: "string" },
          address: { type: "string" },
          diagnosis: { type: "string" },
          notes: { type: "string" },
        },
        required: ["name"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "update_patient",
      description:
        "Update fields on an existing patient record. Only the fields you provide will change.",
      parameters: {
        type: "object",
        properties: {
          patient_id: {
            type: "integer",
            description: "ID of the patient to update",
          },
          name: { type: "string" },
          date_of_birth: {
            type: "string",
            description: "ISO date, e.g. 1990-05-20",
          },
          gender: { type: "string" },
          phone: { type: "string" },
          email: { type: "string" },
          address: { type: "string" },
          diagnosis: { type: "string" },
          notes: { type: "string" },
        },
        required: ["patient_id"],
      },
    },
  },
  {
    type: "function",
    function: {
      name: "delete_patient",
      description:
        "Permanently delete a patient record by ID. This cannot be undone.",
      parameters: {
        type: "object",
        properties: {
          patient_id: {
            type: "integer",
            description: "ID of the patient to delete",
          },
        },
        required: ["patient_id"],
      },
    },
  },
];

// ── Tool execution ─────────────────────────────────────────────────────────────
export async function handleTool(name, args) {
  const t0 = Date.now();

  switch (name) {
    case "query_database": {
      const { sql } = args;
      const trimmed = sql.trim().toUpperCase();

      if (!trimmed.startsWith("SELECT") && !trimmed.startsWith("WITH")) {
        log.warn(`query_database blocked non-SELECT: ${sql.slice(0, 80)}`);
        return { error: "Only SELECT queries are allowed." };
      }

      log.sql(sql);
      try {
        const result = await pool.query(sql);
        const out = {
          rows: result.rows,
          rowCount: result.rowCount,
          fields: result.fields.map((f) => f.name),
        };
        log.toolResult(
          "query_database",
          { rowCount: result.rowCount },
          Date.now() - t0,
        );
        return out;
      } catch (err) {
        log.toolResult(
          "query_database",
          { error: err.message },
          Date.now() - t0,
        );
        return { error: err.message };
      }
    }

    case "list_tables": {
      try {
        const result = await pool.query(`
          SELECT table_name
          FROM information_schema.tables
          WHERE table_schema = 'public'
          ORDER BY table_name;
        `);
        const out = { tables: result.rows.map((r) => r.table_name) };
        log.toolResult("list_tables", out, Date.now() - t0);
        return out;
      } catch (err) {
        log.toolResult("list_tables", { error: err.message }, Date.now() - t0);
        return { error: err.message };
      }
    }

    case "describe_table": {
      const { table_name } = args;
      try {
        const result = await pool.query(
          `
          SELECT column_name, data_type, is_nullable
          FROM information_schema.columns
          WHERE table_name = $1 AND table_schema = 'public'
          ORDER BY ordinal_position;
          `,
          [table_name],
        );
        const out = { columns: result.rows };
        log.toolResult("describe_table", out, Date.now() - t0);
        return out;
      } catch (err) {
        log.toolResult(
          "describe_table",
          { error: err.message },
          Date.now() - t0,
        );
        return { error: err.message };
      }
    }

    case "create_patient": {
      try {
        const result = await callPatientAPI("POST", "/patients", args);
        log.toolResult("create_patient", result, Date.now() - t0);
        return result;
      } catch (err) {
        log.toolResult(
          "create_patient",
          { error: err.message },
          Date.now() - t0,
        );
        return { error: err.message };
      }
    }

    case "update_patient": {
      const { patient_id, ...fields } = args;
      try {
        const result = await callPatientAPI(
          "PUT",
          `/patients/${patient_id}`,
          fields,
        );
        log.toolResult("update_patient", result, Date.now() - t0);
        return result;
      } catch (err) {
        log.toolResult(
          "update_patient",
          { error: err.message },
          Date.now() - t0,
        );
        return { error: err.message };
      }
    }

    case "delete_patient": {
      const { patient_id } = args;
      try {
        const result = await callPatientAPI(
          "DELETE",
          `/patients/${patient_id}`,
          {},
        );
        log.toolResult("delete_patient", result, Date.now() - t0);
        return result;
      } catch (err) {
        log.toolResult(
          "delete_patient",
          { error: err.message },
          Date.now() - t0,
        );
        return { error: err.message };
      }
    }

    default:
      log.warn(`handleTool called with unknown tool: ${name}`);
      return { error: `Unknown tool: ${name}` };
  }
}
