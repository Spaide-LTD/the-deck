import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";

import { userHasPermission } from "../authorisation/permissions-service.js";
import type { PermissionAction } from "../authorisation/permissions.js";
import { auditContextFromRequest, recordAuditEvent } from "../audit/events.js";

export function requirePermission(
  resourceKey: string,
  action: PermissionAction
) {
  return async function (
    request: FastifyRequest,
    reply: FastifyReply
  ): Promise<void> {
    const session = request.auth;

    if (!session) {
      reply.code(401).send({
        error: "Authentication required.",
      });
      return;
    }

    const allowed = await userHasPermission(
      session.userId,
      resourceKey,
      action
    );

    if (!allowed) {
      await recordAuditEvent({
        ...auditContextFromRequest(request, session.userId),
        action: "authorization.permission.denied",
        resourceType: "permission",
        resourceId: `${resourceKey}:${action}`,
        outcome: "failure",
      });
      reply.code(403).send({
        error: "Insufficient permissions.",
      });
    }
  };
}