import assert from "node:assert/strict";
import { after, before, test } from "node:test";

import { config } from "../config.js";
import { closePool } from "../database/pool.js";
import { closeNats, connectNats } from "../messaging/nats.js";
import { server } from "../server.js";

before(async () => {
  if (config.NATS_REQUIRED || config.NODE_ENV === "production") {
    await connectNats();
  }
});

after(async () => {
  await server.close();
  await closeNats();
});

test("separates liveness from database readiness", async () => {
  const ready = await server.inject({ method: "GET", url: "/ready" });
  assert.equal(ready.statusCode, 200);
  assert.deepEqual(ready.json(), {
    status: "ready",
    service: "deck-api",
  });

  await closePool();

  const unavailable = await server.inject({
    method: "GET",
    url: "/ready",
  });
  assert.equal(unavailable.statusCode, 503);
  assert.deepEqual(unavailable.json(), {
    status: "unavailable",
    service: "deck-api",
  });

  const failedLogin = await server.inject({
    method: "POST",
    url: "/auth/login",
    payload: {
      email: "database-unavailable@example.invalid",
      password: "must-not-appear-in-response",
    },
  });
  assert.equal(failedLogin.statusCode, 500);
  assert.deepEqual(failedLogin.json().error, {
    code: "INTERNAL_SERVER_ERROR",
    message: "An unexpected error occurred.",
    requestId: failedLogin.headers["x-request-id"],
  });
  assert.equal(
    failedLogin.body.includes("must-not-appear-in-response"),
    false
  );

  const live = await server.inject({ method: "GET", url: "/health" });
  assert.equal(live.statusCode, 200);
});
