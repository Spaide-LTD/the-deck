import type { FastifyInstance } from "fastify";
import {
  createRoleSchema,
  updateRoleSchema,
} from "@deck/contracts";

import {
  createRole,
  getRoles,
  updateRole,
  deleteRole,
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

const roleBodySchema = {
  type: "object",
  required: ["name"],
  additionalProperties: false,
  properties: {
    name: { type: "string", minLength: 1, maxLength: 100 },
    description: { type: "string", maxLength: 1000 },
  },
} as const;

export async function registerRoleRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/roles",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "read"),
      ],
    },
    async () => getRoles()
  );

  server.post(
    "/roles",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: {
        body: roleBodySchema,
      },
    },
    async (request, reply) => {
      const parsed = createRoleSchema.parse(request.body);

      const role = await createRole(
        {
          ...parsed,
          createdBy: request.auth!.userId,
        },
        auditContextFromRequest(request, request.auth!.userId)
      );

      return reply.code(201).send(role);
    }
  );

  server.put(
    "/roles/:roleId",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: {
        params: roleParamsSchema,
        body: roleBodySchema,
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };
      const parsed = updateRoleSchema.parse(request.body);

      const role = await updateRole(
        roleId,
        parsed,
        auditContextFromRequest(request, request.auth!.userId)
      );

      if (!role) {
        return reply.code(404).send({
          error: "Role not found.",
        });
      }

      return role;
    }
  );

  server.delete(
    "/roles/:roleId",
    {
      preHandler: [
        requireAuth,
        requirePermission("roles", "write"),
      ],
      schema: {
        params: roleParamsSchema,
      },
    },
    async (request, reply) => {
      const { roleId } = request.params as { roleId: string };

      const result = await deleteRole(
        roleId,
        auditContextFromRequest(request, request.auth!.userId)
      );

      if (result === "not-found") {
        return reply.code(404).send({
          error: "Role not found.",
        });
      }

      if (result === "assigned") {
        return reply.code(409).send({
          error: "Role cannot be deleted while assigned to users.",
        });
      }

      return reply.send({ status: "ok" });
    }
  );
}