import type { FastifyInstance } from "fastify";
import {
  infrastructureStatusSchema,
} from "@deck/contracts";

import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import { query } from "../database/query.js";
import { getOperationalMetrics } from "../observability/metrics.js";
import {
  auditContextFromRequest,
  recordAuditEvent,
} from "../audit/events.js";

export async function registerInfrastructureRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/admin/infrastructure",
    {
      preHandler: [
        requireAuth,
        requirePermission("infrastructure", "read"),
      ],
    },
    async (request) => {
      await recordAuditEvent({
        ...auditContextFromRequest(request, request.auth!.userId),
        action: "infrastructure.status.read",
        resourceType: "infrastructure",
        outcome: "success",
      });

      const metrics = getOperationalMetrics();

      try {
        await query("SELECT 1");
        metrics.database.status = "healthy";
      } catch (error) {
        request.log.error(
          { err: error },
          "Infrastructure database health check failed"
        );
        metrics.database.status = "unavailable";
      }

      return infrastructureStatusSchema.parse(metrics);
    }
  );
}