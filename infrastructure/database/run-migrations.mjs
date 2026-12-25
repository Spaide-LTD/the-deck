import { runner } from "node-pg-migrate";
import { resolve } from "node:path";

const required = [
  "POSTGRES_HOST",
  "POSTGRES_PORT",
  "POSTGRES_DB",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

const port = Number(process.env.POSTGRES_PORT);

if (!Number.isInteger(port) || port < 1 || port > 65535) {
  throw new Error(
    "POSTGRES_PORT must be an integer between 1 and 65535."
  );
}

await runner({
  databaseUrl: {
    host: process.env.POSTGRES_HOST,
    port,
    database: process.env.POSTGRES_DB,
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
  },
  dir: resolve("infrastructure/database/migrations"),
  direction: "up",
  migrationsTable: "deck_migrations",
  verbose: true,
});