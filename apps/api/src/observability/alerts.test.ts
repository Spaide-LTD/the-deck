import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { mkdtemp, rm, writeFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { after, test } from "node:test";

import { closePool, pool } from "../database/pool.js";
import { server } from "../server.js";
import { closeNats } from "../messaging/nats.js";

const fingerprint = randomUUID().replace(/-/g, "");
let secretDirectory: string | undefined;
let originalSecretFile: string | undefined;

after(async () => {
  try {
    if (server.server.listening) {
      await server.close();
    }
    await closeNats();
    await pool.query(
      "DELETE FROM platform.operational_alerts WHERE fingerprint = $1",
      [fingerprint]
    );
  } finally {
    if (secretDirectory) {
      await rm(secretDirectory, { recursive: true, force: true });
    }
    if (originalSecretFile === undefined) {
      delete process.env.ALERTMANAGER_TOKEN_FILE;
    } else {
      process.env.ALERTMANAGER_TOKEN_FILE = originalSecretFile;
    }
    await closePool();
  }
});

test("validates, authenticates, persists, resolves, and audits Alertmanager events", async () => {
  originalSecretFile = process.env.ALERTMANAGER_TOKEN_FILE;
  secretDirectory = await mkdtemp(join(tmpdir(), "deck-alert-test-"));
  const secretFile = join(secretDirectory, "token");
  const token = "isolated-alert-test-token";
  process.env.ALERTMANAGER_TOKEN_FILE = secretFile;
  await writeFile(secretFile, token, { mode: 0o600 });

  const alert = {
    fingerprint,
    labels: { alertname: "DeckTestAlert", severity: "warning" },
    annotations: { summary: "Synthetic isolated test alert" },
    startsAt: new Date().toISOString(),
    endsAt: "0001-01-01T00:00:00Z",
    status: "firing",
  };

  const unauthorized = await server.inject({
    method: "POST",
    url: "/internal/alerts",
    payload: { alerts: [alert] },
  });
  assert.equal(unauthorized.statusCode, 401);

  const invalid = await server.inject({
    method: "POST",
    url: "/internal/alerts",
    headers: { authorization: `Bearer ${token}` },
    payload: { alerts: [{ ...alert, labels: { alertname: "invalid!", severity: "warning" } }] },
  });
  assert.equal(invalid.statusCode, 400);

  const accepted = await server.inject({
    method: "POST",
    url: "/internal/alerts",
    headers: { authorization: `Bearer ${token}` },
    payload: { alerts: [alert] },
  });
  assert.equal(accepted.statusCode, 202);
  assert.deepEqual(accepted.json(), { accepted: 1 });

  const resolved = await server.inject({
    method: "POST",
    url: "/internal/alerts",
    headers: { authorization: `Bearer ${token}` },
    payload: {
      alerts: [{
        ...alert,
        status: "resolved",
        endsAt: new Date().toISOString(),
      }],
    },
  });
  assert.equal(resolved.statusCode, 202);

  const stored = await pool.query<{
    alert_name: string;
    status: string;
    summary: string;
  }>(
    `SELECT alert_name, status, summary
     FROM platform.operational_alerts
     WHERE fingerprint = $1`,
    [fingerprint]
  );
  assert.deepEqual(stored.rows, [{
    alert_name: "DeckTestAlert",
    status: "resolved",
    summary: "Synthetic isolated test alert",
  }]);

  const audit = await pool.query<{ action: string; outcome: string }>(
    `SELECT action, outcome
     FROM platform.audit_events
     WHERE resource_id = $1
     ORDER BY id`,
    [fingerprint]
  );
  assert.deepEqual(audit.rows, [
    { action: "monitoring.alert.received", outcome: "success" },
    { action: "monitoring.alert.received", outcome: "success" },
  ]);
});
