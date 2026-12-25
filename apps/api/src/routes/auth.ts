import type { FastifyInstance } from "fastify";
import {
  loginRequestSchema,
  loginResponseSchema,
  authMeResponseSchema,
  logoutResponseSchema,
} from "@deck/contracts";

import { login } from "../auth/login.js";
import { revokeSession } from "../auth/session.js";
import { requireAuth } from "../auth/require-auth.js";
import { recordAuditEvent } from "../audit/events.js";

const SESSION_COOKIE = "deck_session";

const loginBodySchema = {
  type: "object",
  required: ["email", "password"],
  additionalProperties: false,
  properties: {
    email: { type: "string", minLength: 3, maxLength: 254 },
    password: { type: "string", minLength: 1, maxLength: 128 },
  },
} as const;

export async function registerAuthRoutes(
  server: FastifyInstance
): Promise<void> {
  server.post(
    "/auth/login",
    {
      config: {
        rateLimit: {
          max: 5,
          timeWindow: 60_000,
        },
      },
      schema: {
        body: loginBodySchema,
      },
    },
    async (request, reply) => {
      const parsed = loginRequestSchema.parse(request.body);
      const result = await login(parsed.email, parsed.password);

      if (!result) {
        await recordAuditEvent({
          actorUserId: null,
          action: "auth.login",
          resourceType: "authentication",
          outcome: "failure",
          requestId: request.id,
          httpMethod: request.method,
          route: request.routeOptions.url ?? "/auth/login",
        });

        return reply.code(401).send({
          error: "Invalid email or password.",
        });
      }

      await recordAuditEvent({
        actorUserId: result.user.id,
        action: "auth.login",
        resourceType: "authentication",
        resourceId: result.user.id,
        outcome: "success",
        requestId: request.id,
        httpMethod: request.method,
        route: request.routeOptions.url ?? "/auth/login",
      });

      reply.setCookie(SESSION_COOKIE, result.token, {
        httpOnly: true,
        secure: process.env.NODE_ENV === "production",
        sameSite: "lax",
        path: "/",
        expires: result.session.expiresAt,
      });

      const response = {
        user: result.user,
        expiresAt: result.session.expiresAt,
      };

      return reply.send(loginResponseSchema.parse(response));
    }
  );

  server.post("/auth/logout", async (request, reply) => {
    const token = request.cookies[SESSION_COOKIE];

    await revokeSession(token ?? "", {
      requestId: request.id,
      httpMethod: request.method,
      route: request.routeOptions.url ?? "/auth/logout",
    });

    reply.clearCookie(SESSION_COOKIE, {
      path: "/",
    });

    return reply.send(logoutResponseSchema.parse({ status: "ok" }));
  });

  server.get(
    "/auth/me",
    { preHandler: requireAuth },
    async (request) => {
      return authMeResponseSchema.parse({
        userId: request.auth!.userId,
        sessionId: request.auth!.id,
        expiresAt: request.auth!.expiresAt,
      });
    }
  );
}