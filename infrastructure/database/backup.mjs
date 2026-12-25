import { spawn } from "node:child_process";
import {
  createReadStream,
  createWriteStream,
} from "node:fs";
import {
  lstat,
  mkdir,
  readdir,
  rename,
  rm,
  stat,
} from "node:fs/promises";
import { resolve } from "node:path";
import { pipeline } from "node:stream/promises";

const composeFile = resolve("infrastructure/docker/compose.yaml");
const required = [
  "POSTGRES_DB",
  "POSTGRES_USER",
];

for (const name of required) {
  if (!process.env[name]) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
}

function runDocker(args, { input, outputFile } = {}) {
  const child = spawn(
    "docker",
    ["compose", "-f", composeFile, "exec", "-T", "postgres", ...args],
    { stdio: ["pipe", "pipe", "pipe"] }
  );
  let stderr = "";
  child.stderr.setEncoding("utf8");
  child.stderr.on("data", (chunk) => {
    if (stderr.length < 2048) {
      stderr += chunk;
    }
  });

  const finished = new Promise((resolveExit, rejectExit) => {
    child.once("error", rejectExit);
    child.once("close", (code) => {
      if (code === 0) {
        resolveExit();
      } else {
        const detail = stderr.trim().slice(0, 1000);
        rejectExit(
          new Error(
            detail
              ? `Docker PostgreSQL command failed (exit ${code}): ${detail}`
              : `Docker PostgreSQL command failed (exit ${code}).`
          )
        );
      }
    });
  });

  const transfer = outputFile
    ? pipeline(
        child.stdout,
        createWriteStream(outputFile, { flags: "wx", mode: 0o600 })
      )
    : input
      ? pipeline(createReadStream(input), child.stdin)
      : (child.stdout.resume(), Promise.resolve());

  return Promise.all([finished, transfer]).catch((error) => {
    child.kill();
    throw error;
  });
}

function parseOptions(args) {
  const options = new Map();

  for (let index = 0; index < args.length; index += 2) {
    const key = args[index];
    const value = args[index + 1];

    if (!key?.startsWith("--") || !value || options.has(key)) {
      throw new Error("Expected unique --option value pairs.");
    }

    options.set(key, value);
  }

  return options;
}

async function validateBackup(file) {
  if (!file) {
    throw new Error("Specify a backup file with --file.");
  }

  const path = resolve(file);
  const info = await lstat(path);

  if (!info.isFile() || info.isSymbolicLink() || info.size === 0) {
    throw new Error("The backup path must be a non-empty regular file.");
  }

  await runDocker(["pg_restore", "--list"], { input: path });
  return path;
}

async function createBackup() {
  const destination = process.env.BACKUP_DIR;

  if (!destination) {
    throw new Error("Set BACKUP_DIR to an approved backup destination.");
  }

  const retentionDays = Number(process.env.BACKUP_RETENTION_DAYS ?? "30");
  if (!Number.isInteger(retentionDays) || retentionDays < 1) {
    throw new Error("BACKUP_RETENTION_DAYS must be a positive integer.");
  }

  const directory = resolve(destination);
  await mkdir(directory, { recursive: true, mode: 0o700 });
  const stamp = new Date().toISOString().replace(/[:.]/g, "-");
  const finalPath = resolve(directory, `deck-postgres-${stamp}.dump`);
  const partialPath = `${finalPath}.partial`;

  try {
    await runDocker(
      [
        "sh",
        "-c",
        'pg_dump --username="$POSTGRES_USER" --dbname="$POSTGRES_DB" --format=custom',
      ],
      { outputFile: partialPath }
    );
    await runDocker(["pg_restore", "--list"], { input: partialPath });
    await rename(partialPath, finalPath);
  } catch (error) {
    await rm(partialPath, { force: true });
    throw error;
  }

  const cutoff = Date.now() - retentionDays * 24 * 60 * 60 * 1000;
  const oldBackups = (await readdir(directory))
    .filter((name) => /^deck-postgres-\d{4}.*\.dump$/.test(name))
    .map((name) => resolve(directory, name));

  for (const oldBackup of oldBackups) {
    if ((await stat(oldBackup)).mtimeMs < cutoff) {
      await rm(oldBackup);
    }
  }

  console.log(`Verified PostgreSQL backup created: ${finalPath}`);
}

async function verifyBackup(options) {
  const path = await validateBackup(options.get("--file"));
  console.log(`PostgreSQL backup archive verified: ${path}`);
}

async function restoreBackup(options) {
  const path = await validateBackup(options.get("--file"));
  const targetDatabase = options.get("--target-db");

  if (
    !targetDatabase ||
    !/^[A-Za-z0-9_]{1,63}$/.test(targetDatabase) ||
    targetDatabase === process.env.POSTGRES_DB
  ) {
    throw new Error(
      "--target-db must be a valid database name different from POSTGRES_DB."
    );
  }

  const emptyDatabaseCheck = await new Promise((resolveOutput, reject) => {
    const child = spawn(
      "docker",
      [
        "compose",
        "-f",
        composeFile,
        "exec",
        "-T",
        "postgres",
        "psql",
        "--username",
        process.env.POSTGRES_USER,
        "--dbname",
        targetDatabase,
        "--tuples-only",
        "--no-align",
        "--command",
        "SELECT count(*) FROM pg_class AS c JOIN pg_namespace AS n ON n.oid = c.relnamespace WHERE n.nspname NOT IN ('pg_catalog', 'information_schema') AND n.nspname NOT LIKE 'pg_toast%';",
      ],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error("Could not verify the restoration database."));
      } else {
        resolveOutput(output.trim());
      }
    });
  });

  if (emptyDatabaseCheck !== "0") {
    throw new Error(
      "Restore refused: the target database must exist and be empty."
    );
  }

  await runDocker(
    [
      "sh",
      "-c",
      'pg_restore --exit-on-error --no-owner --no-acl --username="$POSTGRES_USER" --dbname="$1"',
      "restore",
      targetDatabase,
    ],
    { input: path }
  );

  const verification = await new Promise((resolveOutput, reject) => {
    const child = spawn(
      "docker",
      [
        "compose",
        "-f",
        composeFile,
        "exec",
        "-T",
        "postgres",
        "psql",
        "--username",
        process.env.POSTGRES_USER,
        "--dbname",
        targetDatabase,
        "--tuples-only",
        "--no-align",
        "--command",
        "SELECT json_build_object('platformSchema', to_regnamespace('platform') IS NOT NULL, 'migrationCount', (SELECT count(*) FROM deck_migrations), 'userCount', (SELECT count(*) FROM platform.users))::text;",
      ],
      { stdio: ["ignore", "pipe", "ignore"] }
    );
    let output = "";
    child.stdout.setEncoding("utf8");
    child.stdout.on("data", (chunk) => {
      output += chunk;
    });
    child.once("error", reject);
    child.once("close", (code) => {
      if (code !== 0) {
        reject(new Error("Restored database verification failed."));
      } else {
        resolveOutput(output.trim());
      }
    });
  });

  const summary = JSON.parse(verification);
  if (!summary.platformSchema || summary.migrationCount < 1) {
    throw new Error("Restored schema or migration history is incomplete.");
  }

  console.log(
    `Restore verified: platform schema present; ${summary.migrationCount} migrations; ${summary.userCount} user rows; database is accessible.`
  );
}

const [action, ...args] = process.argv.slice(2);
const options = parseOptions(args);

if (action === "create") {
  await createBackup();
} else if (action === "verify") {
  await verifyBackup(options);
} else if (action === "restore") {
  await restoreBackup(options);
} else {
  throw new Error(
    "Usage: backup.mjs create | verify --file <path> | restore --file <path> --target-db <empty-database>"
  );
}
