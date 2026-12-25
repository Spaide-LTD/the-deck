import type { FastifyInstance } from "fastify";

import {
  assignRole,
  getUserRoles,
  removeRole,
  roleExists,
  userExists,
} from "../authorisation/index.js";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import { auditContextFromRequest } from "../audit/events.js";

const userRoleParamsSchema = {
  type: "object",
  required: ["userId", "roleId"],
  properties: {
    userId: { type: "string", format: "uuid" },
    roleId: { type: "string", format: "uuid" },
  },
} as const;

const userParamsSchema = {
  type: "object",
  required: ["userId"],
  properties: {
    userId: { type: "string", format: "uuid" },
  },
} as const;

export async function registerUserRoleRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/users/:userId/roles",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "read"),
      ],
      schema: { params: userParamsSchema },
    },
    async (request, reply) => {
      const { userId } = request.params as { userId: string };

      if (!(await userExists(userId))) {
        return reply.code(404).send({ error: "User not found." });
      }

      return getUserRoles(userId);
    }
  );

  server.put(
    "/users/:userId/roles/:roleId",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: { params: userRoleParamsSchema },
    },
    async (request, reply) => {
      const { userId, roleId } = request.params as {
        userId: string;
        roleId: string;
      };

      if (!(await userExists(userId))) {
        return reply.code(404).send({ error: "User not found." });
      }

      if (!(await roleExists(roleId))) {
        return reply.code(404).send({ error: "Role not found." });
      }

      await assignRole(
        userId,
        roleId,
        auditContextFromRequest(request, request.auth!.userId)
      );
      return reply.code(204).send();
    }
  );

  server.delete(
    "/users/:userId/roles/:roleId",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: { params: userRoleParamsSchema },
    },
    async (request, reply) => {
      const { userId, roleId } = request.params as {
        userId: string;
        roleId: string;
      };

      if (!(await userExists(userId))) {
        return reply.code(404).send({ error: "User not found." });
      }

      if (!(await roleExists(roleId))) {
        return reply.code(404).send({ error: "Role not found." });
      }

      const removed = await removeRole(
        userId,
        roleId,
        auditContextFromRequest(request, request.auth!.userId)
      );

      if (removed === "not-found") {
        return reply.code(404).send({
          error: "Role assignment not found.",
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
