import { query } from "../database/query.js";
import { pool } from "../database/pool.js";
import { writeAuditEvent } from "../audit/events.js";
import type { AuditContext } from "../audit/events.js";
import {
  generateSessionToken,
  hashSessionToken,
} from "./session-token.js";

const SESSION_DURATION_MS = 7 * 24 * 60 * 60 * 1000;

export interface AuthSession {
  id: string;
  userId: string;
  expiresAt: Date;
}

export async function createSession(
  userId: string
): Promise<{ token: string; session: AuthSession }> {
  const token = generateSessionToken();
  const tokenHash = hashSessionToken(token);

  const expiresAt = new Date(Date.now() + SESSION_DURATION_MS);

  const result = await query<{
    id: string;
    user_id: string;
    expires_at: Date;
  }>(
    `INSERT INTO platform.auth_sessions (user_id, token_hash, expires_at)
     SELECT id, $2, $3
     FROM platform.users
     WHERE id = $1 AND status = 'active'
     RETURNING id, user_id, expires_at`,
    [userId, tokenHash, expiresAt]
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error("Cannot create a session for this user.");
  }

  return {
    token,
    session: {
      id: row.id,
      userId: row.user_id,
      expiresAt: row.expires_at,
    },
  };
}

export async function validateSession(
  token: string
): Promise<AuthSession | null> {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    return null;
  }

  const tokenHash = hashSessionToken(token);

  const result = await query<{
    id: string;
    user_id: string;
    expires_at: Date;
  }>(
    `UPDATE platform.auth_sessions AS sessions
     SET last_activity_at = CURRENT_TIMESTAMP
     FROM platform.users AS users
     WHERE sessions.user_id = users.id
       AND sessions.token_hash = $1
       AND sessions.revoked_at IS NULL
       AND sessions.expires_at > CURRENT_TIMESTAMP
       AND users.status = 'active'
     RETURNING sessions.id, sessions.user_id, sessions.expires_at`,
    [tokenHash]
  );

  const row = result.rows[0];

  if (!row) {
    return null;
  }

  return {
    id: row.id,
    userId: row.user_id,
    expiresAt: row.expires_at,
  };
}

export async function revokeSession(
  token: string,
  context?: Omit<AuditContext, "actorUserId">
): Promise<boolean> {
  if (!/^[a-f0-9]{64}$/i.test(token)) {
    if (context) {
      await writeInvalidLogoutAudit(context);
    }
    return false;
  }

  const tokenHash = hashSessionToken(token);
  if (!context) {
    await query(
      `UPDATE platform.auth_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE token_hash = $1
         AND revoked_at IS NULL`,
      [tokenHash]
    );
    return true;
  }

  const client = await pool.connect();
  try {
    await client.query("BEGIN");
    const revoked = await client.query<{ user_id: string }>(
      `UPDATE platform.auth_sessions
       SET revoked_at = CURRENT_TIMESTAMP
       WHERE token_hash = $1
         AND revoked_at IS NULL
       RETURNING user_id`,
      [tokenHash]
    );
    await writeAuditEvent(client, {
      ...context,
      actorUserId: revoked.rows[0]?.user_id ?? null,
      action: "auth.logout",
      resourceType: "authentication",
      resourceId: revoked.rows[0]?.user_id ?? null,
      outcome: revoked.rowCount === 1 ? "success" : "failure",
    });
    await client.query("COMMIT");
    return revoked.rowCount === 1;
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }

  async function writeInvalidLogoutAudit(
    context: Omit<AuditContext, "actorUserId">
  ): Promise<void> {
    const client = await pool.connect();
    try {
      await client.query("BEGIN");
      await writeAuditEvent(client, {
        ...context,
        actorUserId: null,
        action: "auth.logout",
        resourceType: "authentication",
        outcome: "failure",
      });
      await client.query("COMMIT");
    } catch (error) {
      await client.query("ROLLBACK");
      throw error;
    } finally {
      client.release();
    }
  }
}

export async function cleanupExpiredSessions(
  execute: typeof query = query
): Promise<number> {
  const result = await execute(
    `DELETE FROM platform.auth_sessions
     WHERE expires_at < CURRENT_TIMESTAMP - INTERVAL '90 days'`
  );

  return result.rowCount ?? 0;
}