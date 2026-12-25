import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { hashPassword } from "../auth/password.js";
import { closePool, pool } from "../database/pool.js";
import { server } from "../server.js";

after(async () => {
  await server.close();
  await closePool();
});

test("records failed and successful login outcomes without credentials", async () => {
  const userId = randomUUID();
  const password = "test-audit-password-only";

  try {
    const invalidLogin = await server.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: `unknown-${randomUUID()}@example.invalid`,
        password,
      },
    });
    assert.equal(invalidLogin.statusCode, 401);

    const failedEvent = await pool.query<{
      actor_user_id: string | null;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [invalidLogin.headers["x-request-id"]]
    );
    assert.deepEqual(failedEvent.rows, [{
      actor_user_id: null,
      action: "auth.login",
      outcome: "failure",
    }]);

    await pool.query(
      `INSERT INTO platform.users (
         id, email, password_hash, full_name, status
       )
       VALUES ($1, $2, $3, 'Temporary Audit User', 'active')`,
      [
        userId,
        `audit-user-${userId}@example.invalid`,
        await hashPassword(password),
      ]
    );

    const successfulLogin = await server.inject({
      method: "POST",
      url: "/auth/login",
      payload: {
        email: `audit-user-${userId}@example.invalid`,
        password,
      },
    });
     assert.equal(
  successfulLogin.statusCode,
  200,
  `Successful login returned ${successfulLogin.statusCode}: ${successfulLogin.body}`
);

    const successEvent = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [successfulLogin.headers["x-request-id"]]
    );
    assert.deepEqual(successEvent.rows, [{
      actor_user_id: userId,
      action: "auth.login",
      outcome: "success",
    }]);

    const invalidSession = await server.inject({
      method: "GET",
      url: "/auth/me",
    });
    assert.equal(invalidSession.statusCode, 401);
    const invalidSessionAudit = await pool.query<{
      action: string;
      outcome: string;
    }>(
      `SELECT action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [invalidSession.headers["x-request-id"]]
    );
    assert.deepEqual(invalidSessionAudit.rows, [{
      action: "auth.session.missing",
      outcome: "failure",
    }]);

    const cookie = successfulLogin.headers["set-cookie"];
    const sessionCookie = Array.isArray(cookie) ? cookie[0] : cookie;
    assert.ok(sessionCookie);
    const logout = await server.inject({
      method: "POST",
      url: "/auth/logout",
      headers: { cookie: sessionCookie.split(";")[0] },
    });
    assert.equal(logout.statusCode, 200);
    const logoutAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [logout.headers["x-request-id"]]
    );
    assert.deepEqual(logoutAudit.rows, [{
      actor_user_id: userId,
      action: "auth.logout",
      outcome: "success",
    }]);
  } finally {
    await pool.query("DELETE FROM platform.users WHERE id = $1", [userId]);
  }
});
