import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { generateSessionToken, hashSessionToken } from "../auth/session-token.js";
import { closePool, pool } from "../database/pool.js";
import { server } from "../server.js";

after(async () => {
  await server.close();
  await closePool();
});

test("protects the infrastructure view and returns live health without secrets", async () => {
  const userId = randomUUID();
  const roleId = randomUUID();
  const deniedUserId = randomUUID();
  const sessionToken = generateSessionToken();
  const deniedToken = generateSessionToken();

  try {
    await pool.query(
      `INSERT INTO platform.users (
         id, email, password_hash, full_name, status
       )
       VALUES
         ($1, $3, 'test-hash', 'Temporary Infrastructure Reader', 'active'),
         ($2, $4, 'test-hash', 'Temporary Infrastructure Denied', 'active')`,
      [
        userId,
        deniedUserId,
        `infrastructure-reader-${userId}@example.invalid`,
        `infrastructure-denied-${deniedUserId}@example.invalid`,
      ]
    );
    await pool.query(
      `INSERT INTO platform.roles (id, name)
       VALUES ($1, $2)`,
      [roleId, `infrastructure-reader-${roleId}`]
    );
    await pool.query(
      `INSERT INTO platform.role_permissions (
         role_id, resource_key, action
       )
       VALUES
         ($1, 'infrastructure', 'read'),
         ($1, 'audit', 'read'),
         ($1, 'realtime', 'read')`,
      [roleId]
    );
    await pool.query(
      `INSERT INTO platform.user_roles (user_id, role_id)
       VALUES ($1, $2)`,
      [userId, roleId]
    );
    await pool.query(
      `INSERT INTO platform.auth_sessions (
         user_id, token_hash, expires_at
       )
       VALUES
         ($1, $2, CURRENT_TIMESTAMP + INTERVAL '1 hour'),
         ($3, $4, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [
        userId,
        hashSessionToken(sessionToken),
        deniedUserId,
        hashSessionToken(deniedToken),
      ]
    );

    const unauthenticated = await server.inject({
      method: "GET",
      url: "/admin/infrastructure",
    });
    assert.equal(unauthenticated.statusCode, 401);
    const anonymousAudit = await pool.query<{
      action: string;
      outcome: string;
    }>(
      `SELECT action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [unauthenticated.headers["x-request-id"]]
    );
    assert.deepEqual(anonymousAudit.rows, [{
      action: "auth.session.missing",
      outcome: "failure",
    }]);
    const unauthenticatedPanel = await server.inject({
      method: "GET",
      url: "/admin",
    });
    assert.equal(unauthenticatedPanel.statusCode, 401);

    const denied = await server.inject({
      method: "GET",
      url: "/admin/infrastructure",
      headers: { cookie: `deck_session=${deniedToken}` },
    });
    assert.equal(denied.statusCode, 403);
    const deniedAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [denied.headers["x-request-id"]]
    );
    assert.deepEqual(deniedAudit.rows, [{
      actor_user_id: deniedUserId,
      action: "authorization.permission.denied",
      outcome: "failure",
    }]);
    const deniedPanel = await server.inject({
      method: "GET",
      url: "/admin",
      headers: { cookie: `deck_session=${deniedToken}` },
    });
    assert.equal(deniedPanel.statusCode, 403);

    const authorized = await server.inject({
      method: "GET",
      url: "/admin/infrastructure",
      headers: { cookie: `deck_session=${sessionToken}` },
    });
    if (authorized.statusCode !== 200) {
  throw new Error(
    `Infrastructure endpoint returned ${authorized.statusCode}: ${authorized.body}`
  );
}
    assert.match(authorized.headers["x-request-id"] as string, /^[0-9a-f-]{36}$/i);
    assert.equal(authorized.json().database.status, "healthy");
    assert.equal(authorized.json().websocket.status, "enabled");
    assert.equal(JSON.stringify(authorized.json()).includes("password"), false);
    assert.equal(JSON.stringify(authorized.json()).includes("secret"), false);

    const metrics = await server.inject({
      method: "GET",
      url: "/metrics",
    });
    assert.equal(metrics.statusCode, 200);
    assert.match(metrics.body, /deck_http_requests_total/);
    assert.match(metrics.body, /deck_websocket_connections_active/);
    assert.match(metrics.body, /deck_postgres_pool_connections/);

    const panel = await server.inject({
      method: "GET",
      url: "/admin",
      headers: { cookie: `deck_session=${sessionToken}` },
    });
    assert.equal(panel.statusCode, 200);
    assert.match(panel.headers["content-security-policy"] as string, /nonce-/);
    assert.match(panel.body, /Infrastructure administration/);

    const unauthorizedAudit = await server.inject({
      method: "GET",
      url: "/admin/audit",
      headers: { cookie: `deck_session=${deniedToken}` },
    });
    assert.equal(unauthorizedAudit.statusCode, 403);

    const unauthorizedAlerts = await server.inject({
      method: "GET",
      url: "/admin/alerts",
      headers: { cookie: `deck_session=${deniedToken}` },
    });
    assert.equal(unauthorizedAlerts.statusCode, 403);

    const authorizedAlerts = await server.inject({
      method: "GET",
      url: "/admin/alerts?limit=3",
      headers: { cookie: `deck_session=${sessionToken}` },
    });
    assert.equal(authorizedAlerts.statusCode, 200);
    assert.ok(Array.isArray(authorizedAlerts.json()));
    assert.ok(authorizedAlerts.json().length <= 3);

    const authorizedAudit = await server.inject({
      method: "GET",
      url: "/admin/audit?outcome=failure&limit=5",
      headers: { cookie: `deck_session=${sessionToken}` },
    });
 assert.equal(authorizedAudit.statusCode, 200);
    assert.ok(Array.isArray(authorizedAudit.json()));
    assert.ok(authorizedAudit.json().length <= 5);
  } finally {
    await pool.query(
      "DELETE FROM platform.users WHERE id = ANY($1::uuid[])",
      [[userId, deniedUserId]]
    );
    await pool.query(
      "DELETE FROM platform.roles WHERE id = $1",
      [roleId]
    );
  }
});
