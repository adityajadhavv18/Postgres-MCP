import pg from "pg";
import dotenv from "dotenv";
import { log } from "./logger.js";

dotenv.config();

const { Pool } = pg;

const sslConfig =
  process.env.PGSSLMODE === "disable" ? false : { rejectUnauthorized: false };

export const pool = new Pool({
  host: process.env.PGHOST,
  port: process.env.PGPORT,
  database: process.env.PGDATABASE,
  user: process.env.PGUSER,
  password: process.env.PGPASSWORD,
  ssl: sslConfig,
});

pool.on("connect", () => {
  log.db("New client connected to PostgreSQL pool");
});

pool.on("acquire", () => {
  log.db(
    `Client acquired  (total=${pool.totalCount}  idle=${pool.idleCount}  waiting=${pool.waitingCount})`,
  );
});

pool.on("remove", () => {
  log.db("Client removed from pool");
});

pool.on("error", (err) => {
  log.error("PostgreSQL pool", err);
});
