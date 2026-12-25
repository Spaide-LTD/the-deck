import type { FastifyInstance } from "fastify";
import {
  operationalAlertsResponseSchema,
} from "@deck/contracts";

import {
  getOperationalAlerts,
  isValidAlertToken,
  parseAlertWebhook,
  persistOperationalAlerts,
} from "../observability/alerts.js";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import {
  auditContextFromRequest,
  recordAuditEvent,
} from "../audit/events.js";

export async function registerAlertRoutes(
  server: FastifyInstance
): Promise<void> {
  server.post(
    "/internal/alerts",
    {
      schema: {
        body: {
          type: "object",
          required: ["alerts"],
          additionalProperties: true,
          properties: {
            alerts: {
              type: "array",
              maxItems: 100,
              items: { type: "object" },
            },
          },
        },
      },
    },
    async (request, reply) => {
      const authorization = request.headers.authorization ?? "";
      const bearer = /^Bearer (.+)$/.exec(authorization)?.[1];
      const valid = await isValidAlertToken(bearer);

      if (!valid) {
        await recordAuditEvent({
          actorUserId: null,
          action: "monitoring.alert_webhook.denied",
          resourceType: "alert_webhook",
          outcome: "failure",
          requestId: request.id,
          httpMethod: request.method,
          route: request.routeOptions.url ?? "/internal/alerts",
        });

        return reply.code(401).send({
          error: "Authentication required.",
        });
      }

      const alerts = parseAlertWebhook(request.body);

      if (!alerts) {
        return reply.code(400).send({
          error: "Invalid alert payload.",
        });
      }

      await persistOperationalAlerts(alerts, {
        requestId: request.id,
        httpMethod: request.method,
        route: request.routeOptions.url ?? "/internal/alerts",
      });

      return reply.code(202).send({
        accepted: alerts.length,
      });
    }
  );

  server.get(
    "/admin/alerts",
    {
      preHandler: [
        requireAuth,
        requirePermission("infrastructure", "read"),
      ],
      schema: {
        querystring: {
          type: "object",
          additionalProperties: false,
          properties: {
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
        action: "monitoring.alerts.read",
        resourceType: "operational_alerts",
        outcome: "success",
      });

      const { limit = 50 } = request.query as {
        limit?: number;
      };

      const alerts = await getOperationalAlerts(limit);

      return operationalAlertsResponseSchema.parse(alerts);
    }
  );
}