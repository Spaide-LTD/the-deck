import type { FastifyInstance } from "fastify";
import {
  auditEventFilterSchema,
  auditEventsResponseSchema,
} from "@deck/contracts";

import { getAuditEvents } from "../audit/events.js";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import {
  auditContextFromRequest,
  recordAuditEvent,
} from "../audit/events.js";

export async function registerAuditRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/admin/audit",
    {
      preHandler: [
        requireAuth,
        requirePermission("audit", "read"),
      ],
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
            action: {
              type: "string",
              minLength: 1,
              maxLength: 120,
            },
            outcome: {
              type: "string",
              enum: ["success", "failure"],
            },
            limit: {
              type: "integer",
              minimum: 1,
              maximum: 100,
              default: 50,
            },
          },
        },
      },
    },
    async (request) => {
      await recordAuditEvent({
        ...auditContextFromRequest(request, request.auth!.userId),
        action: "audit.events.read",
        resourceType: "audit",
        outcome: "success",
      });

      const filter = auditEventFilterSchema.parse(request.query);
      const events = await getAuditEvents(filter);

     return auditEventsResponseSchema.parse(events);
    }
  );
}