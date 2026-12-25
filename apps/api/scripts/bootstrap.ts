
import { createInterface } from "node:readline/promises";
import { stdin, stdout } from "node:process";

import { pool, closePool } from "../src/database/pool.js";
import { hashPassword } from "../src/auth/password.js";

async function ask(question: string): Promise<string> {
  const terminal = createInterface({ input: stdin, output: stdout });

  try {
    return (await terminal.question(question)).trim();
  } finally {
    terminal.close();
  }
}

async function askPassword(question: string): Promise<string> {
  if (!stdin.isTTY || typeof stdin.setRawMode !== "function") {
    throw new Error("A terminal is required for password entry.");
  }

  stdout.write(question);
  stdin.setRawMode(true);
  stdin.resume();
  stdin.setEncoding("utf8");

  return new Promise((resolve, reject) => {
    let password = "";

    const cleanup = () => {
      stdin.removeListener("data", onData);
      stdin.setRawMode(false);
      stdout.write("\n");
    };

    const onData = (input: string | Buffer) => {
      const character = input.toString();

      if (character === "\u0003") {
        cleanup();
        reject(new Error("Bootstrap cancelled."));
        return;
      }

      if (character === "\r" || character === "\n") {
        cleanup();
        resolve(password);
        return;
      }

      if (character === "\u007f" || character === "\b") {
        password = password.slice(0, -1);
        return;
      }

      if (character >= " " && character.length === 1) {
        password += character;
      }
    };

    stdin.on("data", onData);
  });
}

async function bootstrap(): Promise<void> {
  const email = (await ask("Director email: ")).toLowerCase();
  const fullName = await ask("Director full name: ");

  if (!email || !email.includes("@")) {
    throw new Error("A valid email address is required.");
  }

  if (!fullName || fullName.length > 150) {
    throw new Error("A valid full name is required.");
  }

  const password = await askPassword("Password: ");
  const confirmation = await askPassword("Confirm password: ");

  if (password !== confirmation) {
    throw new Error("Passwords do not match.");
  }

  const passwordHash = await hashPassword(password);

  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    await client.query(
      "SELECT pg_advisory_xact_lock(1798042671)"
    );

    const existingUsers = await client.query(
      "SELECT EXISTS (SELECT 1 FROM platform.users) AS exists"
    );

    if (existingUsers.rows[0]?.exists) {
      throw new Error(
        "Bootstrap refused: an account already exists."
      );
    }

    const userResult = await client.query(
      `INSERT INTO platform.users (
         email,
         full_name,
         password_hash,
         status
       )
       VALUES ($1, $2, $3, 'active')
       RETURNING id`,
      [email, fullName, passwordHash]
    );

    const userId = userResult.rows[0].id;

    const roleResult = await client.query(
      `INSERT INTO platform.roles (
         name,
         description,
         created_by
       )
       VALUES ($1, $2, $3)
       RETURNING id`,
      [
        "Director",
        "Initial director role for The Deck.",
        userId,
      ]
    );

    const roleId = roleResult.rows[0].id;

    await client.query(
      `INSERT INTO platform.role_permissions (
         role_id,
         resource_key,
         action
       )
       VALUES
         ($1, 'roles', 'read'),
         ($1, 'roles', 'write')`,
      [roleId]
    );

    await client.query(
      `INSERT INTO platform.user_roles (
         user_id,
         role_id
       )
       VALUES ($1, $2)`,
      [userId, roleId]
    );

    await client.query("COMMIT");

    stdout.write("\nInitial Director account created successfully.\n");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

try {
  await bootstrap();
} catch (error) {
  console.error(
    "Bootstrap failed:",
    error instanceof Error ? error.message : error
  );
  process.exitCode = 1;
} finally {
  await closePool();
}
