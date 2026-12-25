import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { writeAuditEvent } from "./events.js";
import { closePool, pool } from "../database/pool.js";

after(async () => {
  await closePool();
});

test("audit rows can be created but cannot be updated, deleted, or truncated", async () => {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await writeAuditEvent(client, {
      actorUserId: null,
      action: "test.audit",
      resourceType: "test",
      outcome: "success",
      requestId: randomUUID(),
      httpMethod: "TEST",
      route: "/test",
    });

    const inserted = await client.query<{ id: string }>(
      `SELECT id
       FROM platform.audit_events
       WHERE action = 'test.audit'
       ORDER BY id DESC
       LIMIT 1`
    );
    const eventId = inserted.rows[0]?.id;
    assert.ok(eventId);

    await client.query("SAVEPOINT before_update");
    await assert.rejects(
      client.query(
        `UPDATE platform.audit_events
         SET outcome = 'failure'
         WHERE id = $1`,
        [eventId]
      ),
      /Audit events are immutable/
    );
    await client.query("ROLLBACK TO SAVEPOINT before_update");

    await client.query("SAVEPOINT before_delete");
    await assert.rejects(
      client.query(
        "DELETE FROM platform.audit_events WHERE id = $1",
        [eventId]
      ),
      /Audit events are immutable/
    );
    await client.query("ROLLBACK TO SAVEPOINT before_delete");

    await client.query("SAVEPOINT before_truncate");
    await assert.rejects(
      client.query("TRUNCATE platform.audit_events"),
      /Audit events are immutable/
    );
    await client.query("ROLLBACK TO SAVEPOINT before_truncate");
  } finally {
    await client.query("ROLLBACK");
    client.release();
  }
});
