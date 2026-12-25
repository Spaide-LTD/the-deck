import assert from "node:assert/strict";
import { after, test } from "node:test";

import { apiConfigSchema } from "@deck/config";
import { closePool } from "../database/pool.js";
import { server } from "../server.js";

after(async () => {
  await server.close();
  await closePool();
});

test("allows a same-origin state-changing request", async () => {
  const response = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      host: "deck.test",
      origin: "http://deck.test",
      "sec-fetch-site": "same-origin",
    },
  });

  assert.equal(response.statusCode, 200);
});

test("rejects cross-origin and same-site state-changing requests", async () => {
  const crossOrigin = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      host: "deck.test",
      origin: "https://attacker.invalid",
      "sec-fetch-site": "cross-site",
    },
  });

  const sameSite = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      host: "deck.test",
      origin: "http://deck.test",
      "sec-fetch-site": "same-site",
    },
  });

  assert.equal(crossOrigin.statusCode, 403);
  assert.equal(sameSite.statusCode, 403);
});

test("rejects malformed or mismatched origins", async () => {
  const malformedOrigin = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      host: "deck.test",
      origin: "null",
    },
  });

  const mismatchedOrigin = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: {
      host: "deck.test",
      origin: "http://attacker.invalid",
    },
  });

  assert.equal(malformedOrigin.statusCode, 403);
  assert.equal(mismatchedOrigin.statusCode, 403);
});

test("allows requests without browser-origin headers", async () => {
  const response = await server.inject({
    method: "POST",
    url: "/auth/logout",
    headers: { host: "deck.test" },
  });

  assert.equal(response.statusCode, 200);
});

test("does not enable cross-origin browser access", async () => {
  const response = await server.inject({
    method: "OPTIONS",
    url: "/auth/login",
    headers: {
      origin: "https://attacker.invalid",
      "access-control-request-method": "POST",
      "access-control-request-headers": "content-type",
    },
  });

  assert.equal(response.statusCode, 404);
  assert.equal(response.headers["access-control-allow-origin"], undefined);
});

test("requires an HTTPS public origin for production configuration", () => {
  const productionConfig = {
    NODE_ENV: "production",
    POSTGRES_HOST: "127.0.0.1",
    POSTGRES_PORT: "55432",
    POSTGRES_DB: "deck_test",
    POSTGRES_USER: "test_user",
    POSTGRES_PASSWORD: "test_password",
    API_TRUST_PROXY: "127.0.0.1",
    NATS_URL: "nats://nats.test:4222",
    NATS_AUTH_TOKEN_FILE: "/run/secrets/nats-token",
    ALERTMANAGER_TOKEN_FILE: "/run/secrets/alert-token",
  };

  assert.equal(apiConfigSchema.safeParse(productionConfig).success, false);
  assert.equal(
    apiConfigSchema.safeParse({
      ...productionConfig,
      API_PUBLIC_ORIGIN: "http://deck.test",
    }).success,
    false
  );
  assert.equal(
    apiConfigSchema.safeParse({
      ...productionConfig,
      API_PUBLIC_ORIGIN: "https://deck.test/app",
    }).success,
    false
  );
  assert.equal(
    apiConfigSchema.safeParse({
      ...productionConfig,
      API_PUBLIC_ORIGIN: "https://deck.test",
    }).success,
    true
  );
});
