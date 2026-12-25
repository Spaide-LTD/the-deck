import assert from "node:assert/strict";
import { after, test } from "node:test";

import { closePool } from "../database/pool.js";
import { server } from "../server.js";

after(async () => {
  await server.close();
  await closePool();
});

test("limits repeated login attempts by client IP", async () => {
  const responses = [];

  for (let attempt = 0; attempt < 6; attempt += 1) {
    responses.push(
      await server.inject({
        method: "POST",
        url: "/auth/login",
        headers: { host: "deck.test" },
        payload: {
          email: "rate-limit-missing@example.invalid",
          password: "incorrect",
        },
      })
    );
  }

  assert.deepEqual(
    responses.slice(0, 5).map((response) => response.statusCode),
    [401, 401, 401, 401, 401]
  );
  const limitedResponse = responses[5];
  assert.ok(limitedResponse);
  assert.equal(limitedResponse.statusCode, 429);
  assert.ok(Number(limitedResponse.headers["retry-after"]) > 0);

  const health = await server.inject({ method: "GET", url: "/health" });
  assert.equal(health.statusCode, 200);
});
