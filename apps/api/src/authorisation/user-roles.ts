import { query } from "../database/query.js";
import { pool } from "../database/pool.js";
import {
  createAuditEvent,
  writeAuditEvent,
  type AuditContext,
} from "../audit/events.js";

export async function userExists(userId: string): Promise<boolean> {
  const result = await query(
    `SELECT 1
     FROM platform.users
     WHERE id = $1
     LIMIT 1`,
    [userId]
  );

  return result.rowCount === 1;
}

export async function assignRole(
  userId: string,
  roleId: string,
  auditContext: AuditContext
): Promise<void> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO platform.user_roles (user_id, role_id)
       VALUES ($1, $2)
       ON CONFLICT (user_id, role_id) DO NOTHING`,
      [userId, roleId]
    );
    await writeAuditEvent(
      client,
      createAuditEvent(
        auditContext,
        "rbac.user_role.assign",
        "user_role",
        `${userId}:${roleId}`
      )
    );
    await client.query("COMMIT");
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function removeRole(
  userId: string,
  roleId: string,
  auditContext: AuditContext
): Promise<"removed" | "not-found" | "last-administrator"> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(1798042672)");

    const assignment = await client.query<{ is_admin: boolean }>(
      `SELECT
         users.status = 'active'
         AND EXISTS (
           SELECT 1
           FROM platform.role_permissions
           WHERE role_id = user_roles.role_id
             AND resource_key = 'roles'
             AND action = 'write'
         ) AS is_admin
       FROM platform.user_roles
       INNER JOIN platform.users AS users
         ON users.id = user_roles.user_id
       WHERE user_roles.user_id = $1
         AND user_roles.role_id = $2`,
      [userId, roleId]
    );

    if (assignment.rowCount !== 1) {
      await client.query("ROLLBACK");
      return "not-found";
    }

    if (assignment.rows[0]?.is_admin) {
      const administrators = await client.query<{
        active_admins: number;
        target_is_last_admin: boolean;
      }>(
        `SELECT
           (
             SELECT COUNT(DISTINCT users.id)::int
             FROM platform.user_roles AS user_roles
             INNER JOIN platform.users AS users
               ON users.id = user_roles.user_id
             INNER JOIN platform.role_permissions AS permissions
               ON permissions.role_id = user_roles.role_id
             WHERE users.status = 'active'
               AND permissions.resource_key = 'roles'
               AND permissions.action = 'write'
           ) AS active_admins,
           NOT EXISTS (
             SELECT 1
             FROM platform.user_roles AS other_assignments
             INNER JOIN platform.role_permissions AS permissions
               ON permissions.role_id = other_assignments.role_id
             WHERE other_assignments.user_id = $1
               AND other_assignments.role_id <> $2
               AND permissions.resource_key = 'roles'
               AND permissions.action = 'write'
           ) AS target_is_last_admin`,
        [userId, roleId]
      );

      const status = administrators.rows[0];

      if (
        status &&
        status.active_admins <= 1 &&
        status.target_is_last_admin
      ) {
        await client.query("ROLLBACK");
        return "last-administrator";
      }
    }

    await client.query(
      `DELETE FROM platform.user_roles
       WHERE user_id = $1
         AND role_id = $2`,
      [userId, roleId]
    );
    await writeAuditEvent(
      client,
      createAuditEvent(
        auditContext,
        "rbac.user_role.remove",
        "user_role",
        `${userId}:${roleId}`
      )
    );
    await client.query("COMMIT");

    return "removed";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getUserRoles(
  userId: string
): Promise<string[]> {
  const result = await query<{ role_id: string }>(
    `SELECT role_id
     FROM platform.user_roles
     WHERE user_id = $1
     ORDER BY assigned_at ASC`,
    [userId]
  );

  return result.rows.map((row) => row.role_id);
}