import Fastify, { LogController } from "fastify";

import cookie from "@fastify/cookie";
import rateLimit from "@fastify/rate-limit";
import websocket from "@fastify/websocket";
import { randomUUID } from "node:crypto";
import { apiErrorResponseSchema } from "@deck/contracts";

import { config } from "./config.js";
import { registerRoutes } from "./routes/index.js";
import {
  recordCompletedRequest,
  startRequest,
  metricsRegistry,
} from "./observability/metrics.js";
import { operationalLoggerOptions } from "./observability/logger.js";
import { recordAuditEvent } from "./audit/events.js";

export const server = Fastify({
  logger: operationalLoggerOptions,
  genReqId: () => randomUUID(),
  trustProxy: config.API_TRUST_PROXY ?? false,
  logController: new LogController({ disableRequestLogging: true }),
});

server.register(cookie);
server.register(rateLimit, { global: false });
server.register(websocket, {
  options: { maxPayload: 1024 },
});

const mutationMethods = new Set([
  "POST",
  "PUT",
  "PATCH",
  "DELETE",
]);

server.addHook("onRequest", async (request, reply) => {
  reply.header("x-request-id", request.id);
  startRequest();

  if (!mutationMethods.has(request.method)) {
    return;
  }

  const fetchSite = request.headers["sec-fetch-site"];

  if (fetchSite && fetchSite.toLowerCase() !== "same-origin") {
    reply.code(403).send({
      error: "Cross-origin requests are not allowed.",
    });
    return;
  }

  const origin = request.headers.origin;

  if (!origin) {
    return;
  }

  let requestOrigin: string;

  try {
    requestOrigin = new URL(origin).origin;
  } catch {
    reply.code(403).send({
      error: "Cross-origin requests are not allowed.",
    });
    return;
  }

  const expectedOrigin = config.API_PUBLIC_ORIGIN
    ? new URL(config.API_PUBLIC_ORIGIN).origin
    : `${request.protocol}://${request.headers.host}`;

  if (requestOrigin !== expectedOrigin) {
    reply.code(403).send({
      error: "Cross-origin requests are not allowed.",
    });
  }
});

server.addHook("onResponse", async (request, reply) => {
  const durationMs = reply.elapsedTime;
  const statusCode = reply.statusCode;

  recordCompletedRequest(
    request.method,
    request.routeOptions.url ?? "unmatched",
    statusCode,
    durationMs
  );

  const fields = {
    requestId: request.id,
    method: request.method,
    route: request.routeOptions.url ?? "unmatched",
    statusCode,
    durationMs,
  };

  if (statusCode >= 500) {
    request.log.error(fields, "HTTP request failed");
  } else if (statusCode >= 400) {
    request.log.warn(fields, "HTTP request completed with a client error");
  } else {
    request.log.info(fields, "HTTP request completed");
  }
});

server.setErrorHandler((error, request, reply) => {
   
  request.log.error(
    { err: error, requestId: request.id },
    "Unhandled request error"
  );

  const statusCode =
    error instanceof Error &&
    "statusCode" in error &&
    typeof error.statusCode === "number" &&
    error.statusCode >= 400 &&
    error.statusCode < 500
      ? error.statusCode
      : 500;

 const response = {
  error: {
    code:
      statusCode === 500
        ? "INTERNAL_SERVER_ERROR"
        : statusCode === 429
          ? "RATE_LIMITED"
          : "INVALID_REQUEST",
    message:
      error instanceof Error
        ? error.message
        : "Invalid request.",
    requestId: request.id ?? "request-id-unavailable",
  },
};

  return reply.code(statusCode).send(response);
});

server.addHook("onError", async (request, _reply, error) => {
  try {
    await recordAuditEvent({
      actorUserId: request.auth?.userId ?? null,
      action: "http.request.failure",
      resourceType: "http_request",
      resourceId: request.routeOptions.url ?? "unmatched",
      outcome: "failure",
      requestId: request.id,
      httpMethod: request.method,
      route: request.routeOptions.url ?? "unmatched",
    });
  } catch (auditError) {
    request.log.error(
      { err: auditError, requestId: request.id },
      "Failed to persist the HTTP failure audit event"
    );
  }

  request.log.debug(
    { errorName: error.name, requestId: request.id },
    "HTTP failure audit attempt completed"
  );
});

server.register(async (instance) => {
  await registerRoutes(instance);
});

server.get("/metrics", async (_request, reply) => {
  return reply
    .type(metricsRegistry.contentType)
    .send(await metricsRegistry.metrics());
});

await server.ready();