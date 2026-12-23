
import { query } from "../database/query.js";
import {
  PERMISSION_ACTIONS,
  type Permission,
  type PermissionAction,
} from "./permissions.js";

export async function grantPermission(
  roleId: string,
  resourceKey: string,
  action: PermissionAction
): Promise<void> {
  const normalizedResource = resourceKey.trim().toLowerCase();

  if (!normalizedResource || normalizedResource.length > 100) {
    throw new Error("A valid resource key is required.");
  }

  if (!PERMISSION_ACTIONS.includes(action)) {
    throw new Error("Invalid permission action.");
  }

  await query(
    `INSERT INTO platform.role_permissions (
       role_id,
       resource_key,
       action
     )
     VALUES ($1, $2, $3)
     ON CONFLICT (role_id, resource_key, action) DO NOTHING`,
    [roleId, normalizedResource, action]
  );
}

export async function revokePermission(
  roleId: string,
  resourceKey: string,
  action: PermissionAction
): Promise<boolean> {
  const normalizedResource = resourceKey.trim().toLowerCase();

  const result = await query(
    `DELETE FROM platform.role_permissions
     WHERE role_id = $1
       AND resource_key = $2
       AND action = $3`,
    [roleId, normalizedResource, action]
  );

  return (result.rowCount ?? 0) > 0;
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
