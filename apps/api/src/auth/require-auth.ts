import type {
  FastifyReply,
  FastifyRequest,
} from "fastify";

import {
  validateSession,
  type AuthSession,
} from "./session.js";
import { recordAuditEvent } from "../audit/events.js";

declare module "fastify" {
  interface FastifyRequest {
    auth: AuthSession | null;
  }
}

export async function requireAuth(
  request: FastifyRequest,
  reply: FastifyReply
): Promise<void> {
  const token = request.cookies.deck_session;

  if (!token) {
    await recordAuditEvent({
      actorUserId: null,
      action: "auth.session.missing",
      resourceType: "authentication",
      outcome: "failure",
      requestId: request.id,
      httpMethod: request.method,
      route: request.routeOptions.url ?? "unmatched",
    });
    reply.code(401).send({
      error: "Authentication required.",
    });
    return;
  }

  const session = await validateSession(token);

  if (!session) {
    await recordAuditEvent({
      actorUserId: null,
      action: "auth.session.invalid",
      resourceType: "authentication",
      outcome: "failure",
      requestId: request.id,
      httpMethod: request.method,
      route: request.routeOptions.url ?? "unmatched",
    });
    reply.clearCookie("deck_session", {
      path: "/",
    });

    reply.code(401).send({
      error: "Invalid or expired session.",
    });
    return;
  }

  request.auth = session;
}