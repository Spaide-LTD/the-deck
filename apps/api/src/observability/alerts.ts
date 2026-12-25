import { readFile } from "node:fs/promises";
import { timingSafeEqual } from "node:crypto";
import { pool } from "../database/pool.js";
import { writeAuditEvent } from "../audit/events.js";

export interface OperationalAlertInput {
  fingerprint: string;
  alertName: string;
  severity: "critical" | "warning" | "info";
  status: "firing" | "resolved";
  summary: string;
  startsAt: string;
  endsAt?: string;
}

export function parseAlertWebhook(
  body: unknown
): OperationalAlertInput[] | null {
  if (typeof body !== "object" || body === null || !("alerts" in body)) {
    return null;
  }

  const alerts = (body as { alerts?: unknown }).alerts;
  if (!Array.isArray(alerts) || alerts.length > 100) {
    return null;
  }

  const parsed: OperationalAlertInput[] = [];
  for (const value of alerts) {
    if (typeof value !== "object" || value === null) {
      return null;
    }

    const alert = value as Record<string, unknown>;
    const labels =
      typeof alert.labels === "object" && alert.labels !== null
        ? (alert.labels as Record<string, unknown>)
        : {};
    const annotations =
      typeof alert.annotations === "object" && alert.annotations !== null
        ? (alert.annotations as Record<string, unknown>)
        : {};
    const alertName = labels.alertname;
    const severity = labels.severity;
    const status = alert.status;
    const fingerprint = alert.fingerprint;
    const summary = annotations.summary ?? annotations.description;
    const startsAt = alert.startsAt;
    const endsAt = alert.endsAt;

    if (
      typeof alertName !== "string" ||
      !/^[A-Za-z0-9_.:-]{1,120}$/.test(alertName) ||
      (severity !== "critical" && severity !== "warning" && severity !== "info") ||
      (status !== "firing" && status !== "resolved") ||
      typeof fingerprint !== "string" ||
      !/^[A-Za-z0-9_-]{1,128}$/.test(fingerprint) ||
      typeof summary !== "string" ||
      summary.length < 1 ||
      summary.length > 1000 ||
      typeof startsAt !== "string" ||
      !Number.isFinite(Date.parse(startsAt)) ||
      (endsAt !== undefined &&
        (typeof endsAt !== "string" || !Number.isFinite(Date.parse(endsAt))))
    ) {
      return null;
    }

    parsed.push({
      alertName,
      severity,
      status,
      fingerprint,
      summary,
      startsAt,
      ...(typeof endsAt === "string" ? { endsAt } : {}),
    });
  }

  return parsed;
}

export async function isValidAlertToken(token: string | undefined) {
  const path = process.env.ALERTMANAGER_TOKEN_FILE;
  if (!token || !path) {
    return false;
  }

  const expected = (await readFile(path, "utf8")).trim();
  if (!expected) {
    return false;
  }

  const supplied = Buffer.from(token);
  const configured = Buffer.from(expected);
  return (
    supplied.length === configured.length &&
    timingSafeEqual(supplied, configured)
  );
}

export async function persistOperationalAlerts(
  alerts: OperationalAlertInput[],
  context: { requestId: string; httpMethod: string; route: string }
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    for (const alert of alerts) {
      await client.query(
        `INSERT INTO platform.operational_alerts (
           fingerprint,
           alert_name,
           severity,
           status,
           summary,
           starts_at,
           ends_at,
           updated_at
         )
         VALUES ($1, $2, $3, $4, $5, $6, $7, CURRENT_TIMESTAMP)
         ON CONFLICT (fingerprint) DO UPDATE
         SET alert_name = EXCLUDED.alert_name,
             severity = EXCLUDED.severity,
             status = EXCLUDED.status,
             summary = EXCLUDED.summary,
             starts_at = EXCLUDED.starts_at,
             ends_at = EXCLUDED.ends_at,
             updated_at = CURRENT_TIMESTAMP`,
        [
          alert.fingerprint,
          alert.alertName,
          alert.severity,
          alert.status,
          alert.summary,
          alert.startsAt,
          alert.endsAt ?? null,
        ]
      );
      await writeAuditEvent(client, {
        actorUserId: null,
        action: "monitoring.alert.received",
        resourceType: "operational_alert",
        resourceId: alert.fingerprint,
        outcome: "success",
        ...context,
      });
    }
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getOperationalAlerts(limit = 50) {
  const result = await pool.query(
    `SELECT
       fingerprint,
       alert_name AS "alertName",
       severity,
       status,
       summary,
       starts_at AS "startsAt",
       ends_at AS "endsAt",
       updated_at AS "updatedAt"
     FROM platform.operational_alerts
     ORDER BY (status = 'firing') DESC, updated_at DESC
     LIMIT $1`,
    [Math.max(1, Math.min(limit, 100))]
  );

  return result.rows;
}
