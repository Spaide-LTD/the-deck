import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { test } from "node:test";

const prometheus = await readFile(
  new URL("./prometheus.yml", import.meta.url),
  "utf8"
);
const rules = await readFile(
  new URL("./alerts.yml", import.meta.url),
  "utf8"
);
const alertmanager = await readFile(
  new URL("./alertmanager.yml", import.meta.url),
  "utf8"
);
const compose = await readFile(
  new URL("../docker/compose.yaml", import.meta.url),
  "utf8"
);
const backupScheduler = await readFile(
  new URL("../docker/backup-scheduler.sh", import.meta.url),
  "utf8"
);

test("monitoring scrapes metrics, persists via Compose volume, and defines actionable alerts", () => {
  assert.match(prometheus, /scrape_interval:\s*15s/);
  assert.match(prometheus, /metrics_path:\s*\/metrics/);
  assert.match(prometheus, /alertmanager:9093/);
  assert.match(rules, /DeckApiUnavailable/);
  assert.match(rules, /DeckApiHighServerErrorRate/);
  assert.match(rules, /DeckNatsDisconnected/);
  assert.match(rules, /DeckPostgresPoolSaturated/);
  assert.match(alertmanager, /http:\/\/api:3000\/internal\/alerts/);
  assert.match(alertmanager, /credentials_file: \/run\/secrets\/alertmanager-token/);
});

test("Compose persists monitoring state and schedules verified Restic backups", () => {
  assert.match(compose, /deck_prometheus_data:/);
  assert.match(compose, /deck_alertmanager_data:/);
  assert.match(compose, /RESTIC_REPOSITORY:/);
  assert.match(compose, /BACKUP_INTERVAL_SECONDS:/);
  assert.match(compose, /RESTIC_PASSWORD_FILE:/);
  assert.match(backupScheduler, /pg_dump/);
  assert.match(backupScheduler, /pg_restore --list/);
  assert.match(backupScheduler, /restic backup/);
  assert.match(backupScheduler, /restic forget --keep-daily=/);
  assert.match(backupScheduler, /restic check --read-data-subset=/);
  assert.match(backupScheduler, /mktemp \/tmp\/deck-postgres\.XXXXXX/);
  assert.match(backupScheduler, /deck_backup_result=failure/);
});
