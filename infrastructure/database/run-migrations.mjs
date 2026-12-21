import { runner } from "node-pg-migrate";
import { resolve } from "node:path";

const required = [
  "POSTGRES_DB",
  "POSTGRES_USER",
  "POSTGRES_PASSWORD",
];

for (const key of required) {
  if (!process.env[key]) {
    throw new Error(`Missing required environment variable: ${key}`);
  }
}

await runner({
  databaseUrl: {
    host: "127.0.0.1",
    port: 55432,
    database: process.env.POSTGRES_DB,
    user: process.env.POSTGRES_USER,
    password: process.env.POSTGRES_PASSWORD,
  },
  dir: resolve("infrastructure/database/migrations"),
  direction: "up",
  migrationsTable: "deck_migrations",
  verbose: true,
});