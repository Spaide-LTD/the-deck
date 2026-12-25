
import { query } from "../database/query.js";
import { pool } from "../database/pool.js";
import {
  createAuditEvent,
  writeAuditEvent,
  type AuditContext,
} from "../audit/events.js";
import {
  PERMISSION_ACTIONS,
  type Permission,
  type PermissionAction,
} from "./permissions.js";

export async function grantPermission(
  roleId: string,
  resourceKey: string,
  action: PermissionAction,
  auditContext: AuditContext
): Promise<void> {
  const normalizedResource = resourceKey.trim().toLowerCase();

  if (!normalizedResource || normalizedResource.length > 100) {
    throw new Error("A valid resource key is required.");
  }

  if (!PERMISSION_ACTIONS.includes(action)) {
    throw new Error("Invalid permission action.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query(
      `INSERT INTO platform.role_permissions (
         role_id,
         resource_key,
         action
       )
       VALUES ($1, $2, $3)
       ON CONFLICT (role_id, resource_key, action) DO NOTHING`,
      [roleId, normalizedResource, action]
    );
    await writeAuditEvent(
      client,
      createAuditEvent(
        auditContext,
        "rbac.permission.grant",
        "role_permission",
        `${roleId}:${normalizedResource}:${action}`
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

export async function revokePermission(
  roleId: string,
  resourceKey: string,
  action: PermissionAction,
  auditContext: AuditContext
): Promise<"revoked" | "not-found" | "last-administrator"> {
  const normalizedResource = resourceKey.trim().toLowerCase();
  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    await client.query("SELECT pg_advisory_xact_lock(1798042672)");

    const permission = await client.query(
      `SELECT 1
       FROM platform.role_permissions
       WHERE role_id = $1
         AND resource_key = $2
         AND action = $3`,
      [roleId, normalizedResource, action]
    );

    if (permission.rowCount !== 1) {
      await client.query("ROLLBACK");
      return "not-found";
    }

    if (normalizedResource === "roles" && action === "write") {
      const administratorCounts = await client.query<{
        active_admins: number;
        losing_admins: number;
      }>(
        `SELECT
           (
             SELECT COUNT(DISTINCT users.id)::int
             FROM platform.user_roles AS assignments
             INNER JOIN platform.users AS users
               ON users.id = assignments.user_id
             INNER JOIN platform.role_permissions AS permissions
               ON permissions.role_id = assignments.role_id
             WHERE users.status = 'active'
               AND permissions.resource_key = 'roles'
               AND permissions.action = 'write'
           ) AS active_admins,
           (
             SELECT COUNT(DISTINCT users.id)::int
             FROM platform.user_roles AS assignments
             INNER JOIN platform.users AS users
               ON users.id = assignments.user_id
             WHERE users.status = 'active'
               AND assignments.role_id = $1
               AND NOT EXISTS (
                 SELECT 1
                 FROM platform.user_roles AS other_assignments
                 INNER JOIN platform.role_permissions AS other_permissions
                   ON other_permissions.role_id = other_assignments.role_id
                 WHERE other_assignments.user_id = assignments.user_id
                   AND other_assignments.role_id <> $1
                   AND other_permissions.resource_key = 'roles'
                   AND other_permissions.action = 'write'
               )
           ) AS losing_admins`,
        [roleId]
      );

      const counts = administratorCounts.rows[0];

      if (
        counts &&
        counts.active_admins > 0 &&
        counts.active_admins <= counts.losing_admins
      ) {
        await client.query("ROLLBACK");
        return "last-administrator";
      }
    }

    await client.query(
      `DELETE FROM platform.role_permissions
       WHERE role_id = $1
         AND resource_key = $2
         AND action = $3`,
      [roleId, normalizedResource, action]
    );
    await writeAuditEvent(
      client,
      createAuditEvent(
        auditContext,
        "rbac.permission.revoke",
        "role_permission",
        `${roleId}:${normalizedResource}:${action}`
      )
    );
    await client.query("COMMIT");

    return "revoked";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function getRolePermissions(
  roleId: string
): Promise<Permission[]> {
  const result = await query<{
    resource_key: string;
    action: PermissionAction;
  }>(
    `SELECT resource_key, action
     FROM platform.role_permissions
     WHERE role_id = $1
     ORDER BY resource_key, action`,
    [roleId]
  );

  return result.rows.map((row) => ({
    resourceKey: row.resource_key,
    action: row.action,
  }));
}

export async function roleExists(roleId: string): Promise<boolean> {
  const result = await query(
    `SELECT 1
     FROM platform.roles
     WHERE id = $1
     LIMIT 1`,
    [roleId]
  );

  return result.rowCount === 1;
}

export async function hasPermission(
  roleId: string,
  resourceKey: string,
  action: PermissionAction
): Promise<boolean> {
  const normalizedResource = resourceKey.trim().toLowerCase();

  const result = await query(
    `SELECT 1
     FROM platform.role_permissions
     WHERE role_id = $1
       AND resource_key = $2
       AND action = $3
     LIMIT 1`,
    [roleId, normalizedResource, action]
  );

  return result.rowCount === 1;
}
export async function userHasPermission(
  userId: string,
  resourceKey: string,
  action: PermissionAction
): Promise<boolean> {
  const normalizedResource = resourceKey.trim().toLowerCase();

  const result = await query(
    `SELECT 1
     FROM platform.user_roles AS ur
     INNER JOIN platform.role_permissions AS rp
       ON rp.role_id = ur.role_id
     WHERE ur.user_id = $1
       AND rp.resource_key = $2
       AND rp.action = $3
     LIMIT 1`,
    [userId, normalizedResource, action]
  );

  return result.rowCount === 1;
}