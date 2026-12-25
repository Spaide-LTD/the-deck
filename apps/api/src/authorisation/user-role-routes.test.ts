import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, test } from "node:test";

import { pool, closePool } from "../database/pool.js";
import { generateSessionToken, hashSessionToken } from "../auth/session-token.js";
import { server } from "../server.js";

after(async () => {
  await server.close();
  await closePool();
});

test("manages user role assignments and prevents deleting an assigned role", async () => {
  const adminUserId = randomUUID();
  const targetUserId = randomUUID();
  const adminRoleId = randomUUID();
  const targetRoleId = randomUUID();
  const sessionToken = generateSessionToken();
  const userIds = [adminUserId, targetUserId];
  const roleIds = [adminRoleId, targetRoleId];

  try {
    await pool.query(
      `INSERT INTO platform.users (
         id, email, password_hash, full_name, status
       )
       VALUES
         ($1, $3, 'test-hash', 'Temporary Admin', 'active'),
         ($2, $4, 'test-hash', 'Temporary User', 'active')`,
      [
        adminUserId,
        targetUserId,
        `role-admin-${adminUserId}@example.invalid`,
        `role-target-${targetUserId}@example.invalid`,
      ]
    );
    await pool.query(
      `INSERT INTO platform.roles (id, name, created_by)
       VALUES
         ($1, $3, $5),
         ($2, $4, $5)`,
      [
        adminRoleId,
        targetRoleId,
        `role-admin-${adminRoleId}`,
        `role-target-${targetRoleId}`,
        adminUserId,
      ]
    );
    await pool.query(
      `INSERT INTO platform.role_permissions (
         role_id, resource_key, action
       )
       VALUES
         ($1, 'roles', 'read'),
         ($1, 'roles', 'write')`,
      [adminRoleId]
    );
    await pool.query(
      `INSERT INTO platform.user_roles (user_id, role_id)
       VALUES ($1, $2)`,
      [adminUserId, adminRoleId]
    );
    await pool.query(
      `INSERT INTO platform.auth_sessions (
         user_id, token_hash, expires_at
       )
       VALUES ($1, $2, CURRENT_TIMESTAMP + INTERVAL '1 hour')`,
      [adminUserId, hashSessionToken(sessionToken)]
    );

    const headers = { cookie: `deck_session=${sessionToken}` };
    const administratorCount = await pool.query<{ count: number }>(
      `SELECT COUNT(DISTINCT users.id)::int AS count
       FROM platform.user_roles AS assignments
       INNER JOIN platform.users AS users
         ON users.id = assignments.user_id
       INNER JOIN platform.role_permissions AS permissions
         ON permissions.role_id = assignments.role_id
       WHERE users.status = 'active'
         AND permissions.resource_key = 'roles'
         AND permissions.action = 'write'`
    );
    const anotherAdministratorExists =
      (administratorCount.rows[0]?.count ?? 0) > 1;

    const unauthenticated = await server.inject({
      method: "GET",
      url: `/users/${targetUserId}/roles`,
    });
    assert.equal(unauthenticated.statusCode, 401);

    const lastAdminRoleRemoval = await server.inject({
      method: "DELETE",
      url: `/users/${adminUserId}/roles/${adminRoleId}`,
      headers,
    });
    assert.equal(
      lastAdminRoleRemoval.statusCode,
      anotherAdministratorExists ? 204 : 409
    );
    if (anotherAdministratorExists) {
      await pool.query(
        `INSERT INTO platform.user_roles (user_id, role_id)
         VALUES ($1, $2)`,
        [adminUserId, adminRoleId]
      );
    }

    const lastAdminPermissionRemoval = await server.inject({
      method: "DELETE",
      url: `/roles/${adminRoleId}/permissions`,
      headers,
      payload: { resourceKey: "roles", action: "write" },
    });
    assert.equal(
      lastAdminPermissionRemoval.statusCode,
      anotherAdministratorExists ? 204 : 409
    );
    if (anotherAdministratorExists) {
      await pool.query(
        `INSERT INTO platform.role_permissions (
           role_id, resource_key, action
         )
         VALUES ($1, 'roles', 'write')`,
        [adminRoleId]
      );
    }

    const initial = await server.inject({
      method: "GET",
      url: `/users/${targetUserId}/roles`,
      headers,
    });
    assert.equal(initial.statusCode, 200);
    assert.deepEqual(initial.json(), []);

    const assigned = await server.inject({
      method: "PUT",
      url: `/users/${targetUserId}/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(assigned.statusCode, 204);
    const assignmentAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [assigned.headers["x-request-id"]]
    );
    assert.deepEqual(assignmentAudit.rows, [{
      actor_user_id: adminUserId,
      action: "rbac.user_role.assign",
      outcome: "success",
    }]);

    const permissionGrant = await server.inject({
      method: "PUT",
      url: `/roles/${targetRoleId}/permissions`,
      headers,
      payload: { resourceKey: "infrastructure", action: "read" },
    });
    assert.equal(permissionGrant.statusCode, 204);
    const permissionGrantAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [permissionGrant.headers["x-request-id"]]
    );
    assert.deepEqual(permissionGrantAudit.rows, [{
      actor_user_id: adminUserId,
      action: "rbac.permission.grant",
      outcome: "success",
    }]);

    const permissionRevoke = await server.inject({
      method: "DELETE",
      url: `/roles/${targetRoleId}/permissions`,
      headers,
      payload: { resourceKey: "infrastructure", action: "read" },
    });
    assert.equal(permissionRevoke.statusCode, 204);
    const permissionRevokeAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [permissionRevoke.headers["x-request-id"]]
    );
    assert.deepEqual(permissionRevokeAudit.rows, [{
      actor_user_id: adminUserId,
      action: "rbac.permission.revoke",
      outcome: "success",
    }]);

    const duplicateAssignment = await server.inject({
      method: "PUT",
      url: `/users/${targetUserId}/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(duplicateAssignment.statusCode, 204);

    const listed = await server.inject({
      method: "GET",
      url: `/users/${targetUserId}/roles`,
      headers,
    });
    assert.equal(listed.statusCode, 200);
    assert.deepEqual(listed.json(), [targetRoleId]);

    const assignedRoleDelete = await server.inject({
      method: "DELETE",
      url: `/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(assignedRoleDelete.statusCode, 409);

    const removed = await server.inject({
      method: "DELETE",
      url: `/users/${targetUserId}/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(removed.statusCode, 204);
    const removalAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [removed.headers["x-request-id"]]
    );
    assert.deepEqual(removalAudit.rows, [{
      actor_user_id: adminUserId,
      action: "rbac.user_role.remove",
      outcome: "success",
    }]);

    const missingAssignment = await server.inject({
      method: "DELETE",
      url: `/users/${targetUserId}/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(missingAssignment.statusCode, 404);

    const unassignedRoleDelete = await server.inject({
      method: "DELETE",
      url: `/roles/${targetRoleId}`,
      headers,
    });
    assert.equal(unassignedRoleDelete.statusCode, 200);

    const createdRoleResponse = await server.inject({
      method: "POST",
      url: "/roles",
      headers,
      payload: { name: `audit-role-${randomUUID()}` },
    });
    assert.equal(createdRoleResponse.statusCode, 201);
    const createdRole = createdRoleResponse.json();
    const roleCreateAudit = await pool.query<{
      actor_user_id: string;
      action: string;
      resource_id: string;
      outcome: string;
    }>(
      `SELECT actor_user_id, action, resource_id, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [createdRoleResponse.headers["x-request-id"]]
    );
    assert.deepEqual(roleCreateAudit.rows, [{
      actor_user_id: adminUserId,
      action: "rbac.role.create",
      resource_id: createdRole.id,
      outcome: "success",
    }]);

    const updatedRoleResponse = await server.inject({
      method: "PUT",
      url: `/roles/${createdRole.id}`,
      headers,
      payload: { name: `${createdRole.name}-updated` },
    });
    assert.equal(updatedRoleResponse.statusCode, 200);
    const roleUpdateAudit = await pool.query<{
      action: string;
      outcome: string;
    }>(
      `SELECT action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [updatedRoleResponse.headers["x-request-id"]]
    );
    assert.deepEqual(roleUpdateAudit.rows, [{
      action: "rbac.role.update",
      outcome: "success",
    }]);

    const deletedRoleResponse = await server.inject({
      method: "DELETE",
      url: `/roles/${createdRole.id}`,
      headers,
    });
    assert.equal(deletedRoleResponse.statusCode, 200);
    const roleDeleteAudit = await pool.query<{
      action: string;
      outcome: string;
    }>(
      `SELECT action, outcome
       FROM platform.audit_events
       WHERE request_id = $1`,
      [deletedRoleResponse.headers["x-request-id"]]
    );
    assert.deepEqual(roleDeleteAudit.rows, [{
      action: "rbac.role.delete",
      outcome: "success",
    }]);

    const missingUser = await server.inject({
      method: "GET",
      url: `/users/${randomUUID()}/roles`,
      headers,
    });
    assert.equal(missingUser.statusCode, 404);
  } finally {
    await pool.query(
      "DELETE FROM platform.users WHERE id = ANY($1::uuid[])",
      [userIds]
    );
    await pool.query(
      "DELETE FROM platform.roles WHERE id = ANY($1::uuid[])",
      [roleIds]
    );
  }
});
