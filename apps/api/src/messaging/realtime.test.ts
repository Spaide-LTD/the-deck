import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { once } from "node:events";
import { after, test } from "node:test";
import WebSocket from "ws";

import { generateSessionToken, hashSessionToken } from "../auth/session-token.js";
import { closePool, pool } from "../database/pool.js";
import { server } from "../server.js";
import { closeNats, connectNats, publishOperationalEvent } from "./nats.js";

const userId = randomUUID();
const deniedUserId = randomUUID();
const roleId = randomUUID();
const sessionToken = generateSessionToken();
const deniedToken = generateSessionToken();
let baseUrl: string;

async function waitForEvent(
  socket: WebSocket,
  eventName: string,
  timeoutMs = 5_000
): Promise<unknown[]> {
  return Promise.race([
    once(socket, eventName),
    new Promise<never>((_resolve, reject) => {
      const timer = setTimeout(
        () => reject(new Error(`WebSocket ${eventName} timed out.`)),
        timeoutMs
      );
      timer.unref();
    }),
  ]);
}

async function waitForWebSocketMetric(value: number): Promise<string> {
  const deadline = Date.now() + 2_000;
  let lastBody = "";

  while (Date.now() < deadline) {
    const response = await server.inject({
      method: "GET",
      url: "/metrics",
    });

    lastBody = response.body;

    if (
      new RegExp(`deck_websocket_connections_active ${value}(?:\\n|$)`).test(
        response.body
      )
    ) {
      return response.body;
    }

    await new Promise((resolve) => setTimeout(resolve, 10));
  }

  throw new Error(
    `WebSocket connection metric did not reach ${value}. Last metrics response:\n${lastBody}`
  );
}
after(async () => {
  if (server.server.listening) {
    await server.close();
  }
  await closeNats();
  await pool.query(
    "DELETE FROM platform.users WHERE id = ANY($1::uuid[])",
    [[userId, deniedUserId]]
  );
  await pool.query("DELETE FROM platform.roles WHERE id = $1", [roleId]);
  await closePool();
});

test("requires authentication and realtime permission and streams safe NATS events", async () => {
  await connectNats();

  await pool.query(
    `INSERT INTO platform.users (
       id, email, password_hash, full_name, status
     )
     VALUES
       ($1, $3, 'test-hash', 'Temporary WebSocket Reader', 'active'),
       ($2, $4, 'test-hash', 'Temporary WebSocket Denied', 'active')`,
    [
      userId,
      deniedUserId,
      `realtime-reader-${userId}@example.invalid`,
      `realtime-denied-${deniedUserId}@example.invalid`,
    ]
  );
  await pool.query(
    `INSERT INTO platform.roles (id, name)
     VALUES ($1, $2)`,
    [roleId, `realtime-reader-${roleId}`]
  );
  await pool.query(
    `INSERT INTO platform.role_permissions (
       role_id, resource_key, action
     )
     VALUES ($1, 'realtime', 'read')`,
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

  const address = await server.listen({ host: "127.0.0.1", port: 0 });
  baseUrl = address.replace(/^http/, "ws");

  const unauthenticated = new WebSocket(`${baseUrl}/ws/events`);
  const [unauthenticatedError] = await waitForEvent(unauthenticated, "error");
  assert.ok(unauthenticatedError instanceof Error);
  assert.match(unauthenticatedError.message, /401/);

  const denied = new WebSocket(`${baseUrl}/ws/events`, {
    headers: { cookie: `deck_session=${deniedToken}` },
  });
  const [deniedError] = await waitForEvent(denied, "error");
  assert.ok(deniedError instanceof Error);
  assert.match(deniedError.message, /403/);

  const authorized = new WebSocket(`${baseUrl}/ws/events`, {
    headers: { cookie: `deck_session=${sessionToken}` },
  });
  try {
    await waitForEvent(authorized, "open");

    const eventPromise = waitForEvent(authorized, "message");
    const liveMetrics = await waitForWebSocketMetric(1);
    assert.match(liveMetrics, /deck_nats_connected 1/);

    await publishOperationalEvent({
      kind: "operation.completed",
      service: "api",
      status: "healthy",
      requestId: randomUUID(),
    });
    const [payload] = await eventPromise;
    const event = JSON.parse(
      payload instanceof Buffer ? payload.toString() : String(payload)
    );
    assert.equal(event.kind, "operation.completed");
    assert.equal(event.service, "api");
    assert.equal(event.status, "healthy");
    assert.equal(typeof event.occurredAt, "string");
    assert.equal(Object.hasOwn(event, "password"), false);

    authorized.close();
    await waitForEvent(authorized, "close");
    await waitForWebSocketMetric(0);
  } finally {
    if (authorized.readyState === WebSocket.OPEN) {
      authorized.terminate();
    }
    if (unauthenticated.readyState !== WebSocket.CLOSED) {
      unauthenticated.terminate();
    }
    if (denied.readyState !== WebSocket.CLOSED) {
      denied.terminate();
    }
  }
});
