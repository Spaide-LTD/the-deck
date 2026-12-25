import assert from "node:assert/strict";
import { after, test } from "node:test";
import Fastify, { LogController } from "fastify";

import { operationalLoggerOptions } from "./logger.js";

const logLines: string[] = [];
const app = Fastify({
  logger: {
    ...operationalLoggerOptions,
    stream: {
      write(line: string) {
        logLines.push(line);
      },
    },
  },
  logController: new LogController({ disableRequestLogging: true }),
});

app.get("/redaction-probe", async (request) => {
  request.log.info(
    {
      credentials: {
        authorization: "authorization-secret",
        cookie: "session-secret",
        password: "password-secret",
        token: "token-secret",
        secret: "secret-value",
      },
    },
    "redaction probe"
  );
  return { status: "ok" };
});

after(async () => {
  await app.close();
});

test("structured logs redact authentication and secret values", async () => {
  const response = await app.inject({
    method: "GET",
    url: "/redaction-probe",
  });
  assert.equal(response.statusCode, 200);

  const output = logLines.join("");
  assert.ok(output.length > 0, "Logger did not emit the test event.");
  for (const value of [
    "authorization-secret",
    "session-secret",
    "password-secret",
    "token-secret",
    "secret-value",
  ]) {
    assert.equal(output.includes(value), false);
  }
  assert.ok(output.includes("[REDACTED]"));
});
