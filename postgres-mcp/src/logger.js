// logger.js — Centralized colored console logger

const COLORS = {
  reset: "\x1b[0m",
  dim: "\x1b[2m",
  bold: "\x1b[1m",

  red: "\x1b[31m",
  green: "\x1b[32m",
  yellow: "\x1b[33m",
  blue: "\x1b[34m",
  magenta: "\x1b[35m",
  cyan: "\x1b[36m",
  white: "\x1b[37m",
  gray: "\x1b[90m",
};

function ts() {
  return `${COLORS.gray}[${new Date().toISOString()}]${COLORS.reset}`;
}

function tag(label, color) {
  return `${color}${COLORS.bold}[${label}]${COLORS.reset}`;
}

function truncate(str, max = 500) {
  const s = typeof str === "string" ? str : JSON.stringify(str, null, 2);
  return s.length > max
    ? s.slice(0, max) + `${COLORS.gray}…(truncated)${COLORS.reset}`
    : s;
}

// ── Exported log helpers ──────────────────────────────────────────────────────

export const log = {
  // Server startup
  server(msg) {
    console.log(`${ts()} ${tag("SERVER", COLORS.green)} ${msg}`);
  },

  // Incoming HTTP request
  request(method, path, body = null) {
    console.log(
      `\n${ts()} ${tag("HTTP →", COLORS.cyan)} ${COLORS.bold}${method} ${path}${COLORS.reset}`,
    );
    if (body && Object.keys(body).length > 0) {
      console.log(
        `${COLORS.dim}         Body: ${truncate(body)}${COLORS.reset}`,
      );
    }
  },

  // Outgoing HTTP response
  response(statusCode, summary) {
    const color = statusCode >= 400 ? COLORS.red : COLORS.green;
    console.log(`${ts()} ${tag("HTTP ←", color)} ${statusCode} — ${summary}`);
  },

  // Session info
  session(sessionId, historyLength) {
    console.log(
      `${ts()} ${tag("SESSION", COLORS.magenta)} id=${COLORS.bold}${sessionId}${COLORS.reset}  history=${historyLength} turns`,
    );
  },

  // Agent loop
  agentRound(round, max) {
    console.log(
      `\n${ts()} ${tag("AGENT", COLORS.yellow)} ── Round ${round + 1} / ${max} ──────────────────────`,
    );
  },

  agentFinish(reply, rounds) {
    console.log(
      `${ts()} ${tag("AGENT", COLORS.yellow)} Finished after ${rounds} round(s)`,
    );
    console.log(
      `${COLORS.dim}         Reply preview: ${truncate(reply, 200)}${COLORS.reset}`,
    );
  },

  // Tool call (LLM requested it)
  toolCall(name, args) {
    console.log(
      `${ts()} ${tag("TOOL →", COLORS.blue)} ${COLORS.bold}${name}${COLORS.reset}`,
    );
    console.log(`${COLORS.dim}         Args: ${truncate(args)}${COLORS.reset}`);
  },

  // Tool result (what came back)
  toolResult(name, result, durationMs) {
    const ok = !result?.error;
    const color = ok ? COLORS.green : COLORS.red;
    const status = ok ? "OK" : "ERROR";
    console.log(
      `${ts()} ${tag("TOOL ←", color)} ${name} [${status}] ${COLORS.gray}(${durationMs}ms)${COLORS.reset}`,
    );
    if (result?.error) {
      console.log(
        `${COLORS.red}         Error: ${result.error}${COLORS.reset}`,
      );
    } else {
      console.log(
        `${COLORS.dim}         Result: ${truncate(result)}${COLORS.reset}`,
      );
    }
  },

  // SQL specifically
  sql(query) {
    const pretty = query.replace(/\s+/g, " ").trim();
    console.log(
      `${ts()} ${tag("SQL", COLORS.cyan)} ${COLORS.dim}${pretty}${COLORS.reset}`,
    );
  },

  // External API call (Patient API)
  apiCall(method, url) {
    console.log(`${ts()} ${tag("API →", COLORS.magenta)} ${method} ${url}`);
  },

  apiResult(method, url, status, durationMs) {
    const color = status >= 400 ? COLORS.red : COLORS.green;
    console.log(
      `${ts()} ${tag("API ←", color)} ${method} ${url} [${status}] ${COLORS.gray}(${durationMs}ms)${COLORS.reset}`,
    );
  },

  // DB pool events
  db(msg) {
    console.log(`${ts()} ${tag("DB", COLORS.blue)} ${msg}`);
  },

  // LLM call
  llm(model, toolCount) {
    console.log(
      `${ts()} ${tag("LLM →", COLORS.yellow)} model=${model}  tools_available=${toolCount}`,
    );
  },

  llmResult(finishReason, hasToolCalls) {
    console.log(
      `${ts()} ${tag("LLM ←", COLORS.yellow)} finish_reason=${finishReason}  tool_calls=${hasToolCalls}`,
    );
  },

  // Info / debug
  info(msg) {
    console.log(`${ts()} ${tag("INFO", COLORS.white)} ${msg}`);
  },

  // Warnings
  warn(msg) {
    console.warn(
      `${ts()} ${tag("WARN", COLORS.yellow)} ${COLORS.yellow}${msg}${COLORS.reset}`,
    );
  },

  // Errors
  error(context, err) {
    console.error(
      `${ts()} ${tag("ERROR", COLORS.red)} ${COLORS.bold}${context}${COLORS.reset}`,
    );
    console.error(
      `${COLORS.red}         ${err?.message ?? err}${COLORS.reset}`,
    );
    if (err?.stack) {
      console.error(`${COLORS.dim}${err.stack}${COLORS.reset}`);
    }
  },

  // Divider for readability
  divider() {
    console.log(`${COLORS.gray}${"─".repeat(72)}${COLORS.reset}`);
  },
};
