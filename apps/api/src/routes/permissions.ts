import type { FastifyInstance } from "fastify";
import {
  PERMISSION_ACTIONS,
  permissionSchema,
} from "@deck/contracts";

import {
  getRolePermissions,
  grantPermission,
  revokePermission,
  roleExists,
} from "../authorisation/index.js";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import { auditContextFromRequest } from "../audit/events.js";

const roleParamsSchema = {
  type: "object",
  required: ["roleId"],
  properties: {
    roleId: { type: "string", format: "uuid" },
  },
} as const;

const permissionBodySchema = {
  type: "object",
  required: ["resourceKey", "action"],
  additionalProperties: false,
  properties: {
    resourceKey: { type: "string", minLength: 1, maxLength: 100 },
    action: { type: "string", enum: [...PERMISSION_ACTIONS] },
  },
} as const;

export async function registerPermissionRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/roles/:roleId/permissions",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "read"),
      ],
      schema: {
        params: roleParamsSchema,
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };

      if (!(await roleExists(roleId))) {
        return reply.code(404).send({ error: "Role not found." });
      }

      return getRolePermissions(roleId);
    }
  );

  server.put(
    "/roles/:roleId/permissions",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: {
        params: roleParamsSchema,
        body: permissionBodySchema,
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };
      const parsed = permissionSchema.parse(request.body);

      if (!(await roleExists(roleId))) {
        return reply.code(404).send({ error: "Role not found." });
      }

      const normalizedResourceKey = parsed.resourceKey.trim().toLowerCase();

      await grantPermission(
        roleId,
        normalizedResourceKey,
        parsed.action,
        auditContextFromRequest(request, request.auth!.userId)
      );

      return reply.code(204).send();
    }
  );

  server.delete(
    "/roles/:roleId/permissions",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: {
        params: roleParamsSchema,
        body: permissionBodySchema,
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };
      const parsed = permissionSchema.parse(request.body);

      if (!(await roleExists(roleId))) {
        return reply.code(404).send({ error: "Role not found." });
      }

      const normalizedResourceKey = parsed.resourceKey.trim().toLowerCase();

      const removed = await revokePermission(
        roleId,
        normalizedResourceKey,
        parsed.action,
        auditContextFromRequest(request, request.auth!.userId)
      );

      if (removed === "not-found") {
        return reply.code(404).send({
          error: "Permission not found.",
        });
      }

      if (removed === "last-administrator") {
        return reply.code(409).send({
          error: "Cannot remove the last active role administrator.",
        });
      }

      return reply.code(204).send();
    }
  );
}