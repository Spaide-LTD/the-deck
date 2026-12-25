import assert from "node:assert/strict";
import { test } from "node:test";
import { apiConfigSchema } from "./index.js";

const baseEnvironment = {
  NODE_ENV: "production",
  POSTGRES_HOST: "database.internal",
  POSTGRES_PORT: "5432",
  POSTGRES_DB: "deck",
  POSTGRES_USER: "deck_api",
  POSTGRES_PASSWORD: "test-only-password",
  API_PUBLIC_ORIGIN: "https://deck.internal",
  API_TRUST_PROXY: "172.29.240.10",
  NATS_URL: "nats://nats.internal:4222",
  NATS_AUTH_TOKEN_FILE: "/run/secrets/nats-token",
  ALERTMANAGER_TOKEN_FILE: "/run/secrets/alert-token",
};

test("production configuration requires HTTPS, an explicit proxy, NATS auth, and alert authentication", () => {
  const valid = apiConfigSchema.safeParse(baseEnvironment);
  assert.equal(valid.success, true);

  const insecure = apiConfigSchema.safeParse({
    ...baseEnvironment,
    API_PUBLIC_ORIGIN: "http://deck.internal",
  });
  assert.equal(insecure.success, false);

  const missingProxy = apiConfigSchema.safeParse({
    ...baseEnvironment,
    API_TRUST_PROXY: "",
  });
  assert.equal(missingProxy.success, false);

  const missingNatsAuth = apiConfigSchema.safeParse({
    ...baseEnvironment,
    NATS_AUTH_TOKEN_FILE: "",
  });
  assert.equal(missingNatsAuth.success, false);

  const missingAlertAuth = apiConfigSchema.safeParse({
    ...baseEnvironment,
    ALERTMANAGER_TOKEN_FILE: "",
  });
  assert.equal(missingAlertAuth.success, false);
});
