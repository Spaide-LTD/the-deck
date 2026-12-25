
import { query } from "../database/query.js";
import { pool } from "../database/pool.js";
import type {
  Role,
  CreateRoleInput,
  UpdateRoleInput,
} from "@deck/contracts";
import {
  createAuditEvent,
  writeAuditEvent,
  type AuditContext,
} from "../audit/events.js";

export type {
  CreateRoleInput,
  UpdateRoleInput,
} from "@deck/contracts";

interface CreateRoleRecord extends CreateRoleInput {
  createdBy?: string | null;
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
  input: CreateRoleRecord,
  auditContext: AuditContext
): Promise<Role> {
  const name = input.name.trim();
  const description = input.description?.trim() || null;

  if (!name || name.length > 100) {
    throw new Error("Role name must be between 1 and 100 characters.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await client.query<RoleRow>(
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

    await writeAuditEvent(
      client,
      createAuditEvent(auditContext, "rbac.role.create", "role", row.id)
    );
    await client.query("COMMIT");
    return mapRole(row);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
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
  input: UpdateRoleInput,
  auditContext: AuditContext
): Promise<Role | null> {
  const name = input.name.trim();
  const description = input.description?.trim() || null;

  if (!name || name.length > 100) {
    throw new Error("Role name must be between 1 and 100 characters.");
  }

  const client = await pool.connect();

  try {
    await client.query("BEGIN");
    const result = await client.query<RoleRow>(
      `UPDATE platform.roles
       SET name = $2,
           description = $3,
           updated_at = CURRENT_TIMESTAMP
       WHERE id = $1
       RETURNING id, name, description, created_by, created_at, updated_at`,
      [roleId, name, description]
    );

    const row = result.rows[0];
    if (!row) {
      await client.query("ROLLBACK");
      return null;
    }

    await writeAuditEvent(
      client,
      createAuditEvent(auditContext, "rbac.role.update", "role", row.id)
    );
    await client.query("COMMIT");
    return mapRole(row);
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}

export async function deleteRole(
  roleId: string,
  auditContext: AuditContext
): Promise<"deleted" | "not-found" | "assigned"> {
  const client = await pool.connect();

  try {
    await client.query("BEGIN");

    const role = await client.query(
      `SELECT id
       FROM platform.roles
       WHERE id = $1
       FOR UPDATE`,
      [roleId]
    );

    if (role.rowCount !== 1) {
      await client.query("ROLLBACK");
      return "not-found";
    }

    const assignments = await client.query(
      `SELECT 1
       FROM platform.user_roles
       WHERE role_id = $1
       LIMIT 1`,
      [roleId]
    );

    if (assignments.rowCount !== 0) {
      await client.query("ROLLBACK");
      return "assigned";
    }

    await client.query(
      `DELETE FROM platform.roles
       WHERE id = $1`,
      [roleId]
    );
    await writeAuditEvent(
      client,
      createAuditEvent(auditContext, "rbac.role.delete", "role", roleId)
    );
    await client.query("COMMIT");

    return "deleted";
  } catch (error) {
    await client.query("ROLLBACK");
    throw error;
  } finally {
    client.release();
  }
}
