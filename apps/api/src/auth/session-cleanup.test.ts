import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomUUID } from "node:crypto";

import { pool, closePool } from "../database/pool.js";
import { hashSessionToken } from "./session-token.js";
import { cleanupExpiredSessions } from "./session.js";

after(async () => {
  await closePool();
});

test("deletes only sessions expired beyond the retention period", async () => {
  const userId = randomUUID();
  const sessionIds = [
    randomUUID(),
    randomUUID(),
    randomUUID(),
  ];
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO platform.users (
         id, email, password_hash, full_name, status
       )
       VALUES ($1, $2, $3, $4, 'active')`,
      [
        userId,
        `session-cleanup-${userId}@example.invalid`,
        "unused-test-hash",
        "Temporary Session Cleanup Test",
      ]
    );

    await client.query(
      `INSERT INTO platform.auth_sessions (
         id, user_id, token_hash, expires_at, revoked_at
       )
       VALUES
         ($1, $4, $5, CURRENT_TIMESTAMP - INTERVAL '120 days', NULL),
         ($2, $4, $6, CURRENT_TIMESTAMP - INTERVAL '30 days',
          CURRENT_TIMESTAMP - INTERVAL '29 days'),
         ($3, $4, $7, CURRENT_TIMESTAMP + INTERVAL '7 days', NULL)`,
      [
        sessionIds[0],
        sessionIds[1],
        sessionIds[2],
        userId,
        hashSessionToken(randomUUID()),
        hashSessionToken(randomUUID()),
        hashSessionToken(randomUUID()),
      ]
    );

    const transactionQuery = async (text: string, values: unknown[] = []) =>
      client.query(text, values);
    const removed = await cleanupExpiredSessions(transactionQuery);
    assert.ok(removed >= 1);

    const remaining = await client.query(
      `SELECT id
       FROM platform.auth_sessions
       WHERE id = ANY($1::uuid[])
       ORDER BY id`,
      [sessionIds]
    );

    assert.ok(!remaining.rows.some((row) => row.id === sessionIds[0]));
    assert.deepEqual(
      remaining.rows.map((row) => row.id).sort(),
      sessionIds.slice(1).sort()
    );
    assert.equal(await cleanupExpiredSessions(transactionQuery), 0);
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
