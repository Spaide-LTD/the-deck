import { query } from "../database/query.js";
import { pool } from "../database/pool.js";
import type { PoolClient } from "pg";
import type { FastifyRequest } from "fastify";

export interface AuditContext {
  actorUserId: string;
  requestId: string;
  httpMethod: string;
  route: string;
}

export function auditContextFromRequest(
  request: FastifyRequest,
  actorUserId: string
): AuditContext {
  return {
    actorUserId,
    requestId: request.id,
    httpMethod: request.method,
    route: request.routeOptions.url ?? "unmatched",
  };
}

export function createAuditEvent(
  context: AuditContext,
  action: string,
  resourceType: string,
  resourceId: string | null = null
): AuditEventInput {
  return {
    ...context,
    action,
    resourceType,
    resourceId,
    outcome: "success",
  };
}

export interface AuditEventInput {
  actorUserId: string | null;
  action: string;
  resourceType: string;
  resourceId?: string | null;
  outcome: "success" | "failure";
  requestId: string;
  httpMethod: string;
  route: string;
}

export async function recordAuditEvent(
  event: AuditEventInput
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await writeAuditEvent(client, event);
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function writeAuditEvent(
  client: PoolClient,
  event: AuditEventInput
): Promise<void> {
  await client.query(
    `INSERT INTO platform.audit_events (
       actor_user_id,
       action,
       resource_type,
       resource_id,
       outcome,
       request_id,
       http_method,
       route
     )
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)`,
    [
      event.actorUserId,
      event.action,
      event.resourceType,
      event.resourceId ?? null,
      event.outcome,
      event.requestId,
      event.httpMethod,
      event.route,
    ]
  );
}

export interface AuditEventFilter {
  action?: string;
  outcome?: "success" | "failure";
  limit: number;
}

export async function getAuditEvents(filter: AuditEventFilter) {
  const result = await query(
    `SELECT
       id,
       actor_user_id AS "actorUserId",
       action,
       resource_type AS "resourceType",
       resource_id AS "resourceId",
       outcome,
       request_id AS "requestId",
       http_method AS "httpMethod",
       route,
       occurred_at AS "occurredAt"
     FROM platform.audit_events
     WHERE ($1::varchar IS NULL OR action = $1)
       AND ($2::varchar IS NULL OR outcome = $2)
     ORDER BY occurred_at DESC, id DESC
     LIMIT $3`,
    [filter.action ?? null, filter.outcome ?? null, filter.limit]
  );

  return result.rows;
}
