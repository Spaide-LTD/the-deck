import type { FastifyInstance } from "fastify";
import { query } from "../database/query.js";
import { config } from "../config.js";
import { getNatsHealth } from "../messaging/nats.js";

export async function registerHealthRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get("/health", async () => {
    return {
      status: "ok",
      service: "deck-api",
    };
  });

  server.get("/ready", async (request, reply) => {
    try {
      await query("SELECT 1");
    } catch (error) {
      request.log.error({ err: error }, "Database readiness check failed");
      return reply.code(503).send({
        status: "unavailable",
        service: "deck-api",
      });
    }

    if (
      (config.NATS_REQUIRED || config.NODE_ENV === "production") &&
      getNatsHealth() !== "connected"
    ) {
      request.log.error(
        { natsStatus: getNatsHealth() },
        "NATS readiness check failed"
      );
      return reply.code(503).send({
        status: "unavailable",
        service: "deck-api",
      });
    }

    return {
      status: "ready",
      service: "deck-api",
    };
  });
}