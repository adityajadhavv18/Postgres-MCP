import { pool } from './db.js';

export const tools = [
  {
    name: 'query_database',
    description: 'Run a read-only SQL SELECT query against the PostgreSQL database and return results.',
    inputSchema: {
      type: 'object',
      properties: {
        sql: {
          type: 'string',
          description: 'A valid SQL SELECT statement to execute.',
        },
      },
      required: ['sql'],
    },
  },
  {
    name: 'list_tables',
    description: 'List all tables in the current PostgreSQL database schema.',
    inputSchema: {
      type: 'object',
      properties: {},
    },
  },
  {
    name: 'describe_table',
    description: 'Get the column names and data types of a specific table.',
    inputSchema: {
      type: 'object',
      properties: {
        table_name: {
          type: 'string',
          description: 'The name of the table to describe.',
        },
      },
      required: ['table_name'],
    },
  },
];

export async function handleTool(name, args) {
  if (name === 'query_database') {
    const { sql } = args;

    // Safety: only allow SELECT statements
    const trimmed = sql.trim().toUpperCase();
    if (!trimmed.startsWith('SELECT') && !trimmed.startsWith('WITH')) {
      return { error: 'Only SELECT queries are allowed.' };
    }

    try {
      const result = await pool.query(sql);
      return {
        rows: result.rows,
        rowCount: result.rowCount,
        fields: result.fields.map((f) => f.name),
      };
    } catch (err) {
      return { error: err.message };
    }
  }

  if (name === 'list_tables') {
    try {
      const result = await pool.query(`
        SELECT table_name FROM information_schema.tables
        WHERE table_schema = 'public' ORDER BY table_name;
      `);
      return { tables: result.rows.map((r) => r.table_name) };
    } catch (err) {
      return { error: err.message };
    }
  }

  if (name === 'describe_table') {
    const { table_name } = args;
    try {
      const result = await pool.query(`
        SELECT column_name, data_type, is_nullable
        FROM information_schema.columns
        WHERE table_name = $1 AND table_schema = 'public'
        ORDER BY ordinal_position;
      `, [table_name]);
      return { columns: result.rows };
    } catch (err) {
      return { error: err.message };
    }
  }

  return { error: `Unknown tool: ${name}` };
}