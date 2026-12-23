
import { query } from "../database/query.js";
import type { Role } from "./permissions.js";

export interface CreateRoleInput {
  name: string;
  description?: string | null;
  createdBy?: string | null;
}

export interface UpdateRoleInput {
  name: string;
  description?: string | null;
}

interface RoleRow {
  id: string;
  name: string;
  description: string | null;
  created_by: string | null;
  created_at: Date;
  updated_at: Date;
}

function mapRole(row: RoleRow): Role {
  return {
    id: row.id,
    name: row.name,
    description: row.description,
    createdBy: row.created_by,
    createdAt: row.created_at,
    updatedAt: row.updated_at,
  };
}

export async function createRole(
  input: CreateRoleInput
): Promise<Role> {
  const name = input.name.trim();
  const description = input.description?.trim() || null;

  if (!name || name.length > 100) {
    throw new Error("Role name must be between 1 and 100 characters.");
  }

  const result = await query<RoleRow>(
    `INSERT INTO platform.roles (
       name,
       description,
       created_by
     )
     VALUES ($1, $2, $3)
     RETURNING id, name, description, created_by, created_at, updated_at`,
    [name, description, input.createdBy ?? null]
  );

  const row = result.rows[0];

  if (!row) {
    throw new Error("Role creation failed.");
  }

  return mapRole(row);
}

export async function getRoles(): Promise<Role[]> {
  const result = await query<RoleRow>(
    `SELECT id, name, description, created_by, created_at, updated_at
     FROM platform.roles
     ORDER BY name ASC`
  );

  return result.rows.map(mapRole);
}

export async function updateRole(
  roleId: string,
  input: UpdateRoleInput
): Promise<Role | null> {
  const name = input.name.trim();
  const description = input.description?.trim() || null;

  if (!name || name.length > 100) {
    throw new Error("Role name must be between 1 and 100 characters.");
  }

  const result = await query<RoleRow>(
    `UPDATE platform.roles
     SET name = $2,
         description = $3,
         updated_at = CURRENT_TIMESTAMP
     WHERE id = $1
     RETURNING id, name, description, created_by, created_at, updated_at`,
    [roleId, name, description]
  );

  const row = result.rows[0];

  return row ? mapRole(row) : null;
}

export async function deleteRole(
  roleId: string
): Promise<boolean> {
  const result = await query(
    `DELETE FROM platform.roles
     WHERE id = $1`,
    [roleId]
  );

  return (result.rowCount ?? 0) > 0;
}
