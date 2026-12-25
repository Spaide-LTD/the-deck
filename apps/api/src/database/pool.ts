import { Pool } from "pg";
import { config } from "../config.js";

export const pool = new Pool({
  host: config.POSTGRES_HOST,
  port: config.POSTGRES_PORT,
  database: config.POSTGRES_DB,
  user: config.POSTGRES_USER,
  password: config.POSTGRES_PASSWORD,
  max: 10,
  idleTimeoutMillis: 30_000,
  connectionTimeoutMillis: 5_000,
});

pool.on("error", (error) => {
  const code =
    typeof error === "object" && error !== null && "code" in error
      ? String(error.code)
      : "UNKNOWN";

  console.error(
    JSON.stringify({
      level: "error",
      event: "database.pool.error",
      error: {
        name: error.name,
        code,
      },
    })
  );
});

export async function closePool(): Promise<void> {
  await pool.end();
}