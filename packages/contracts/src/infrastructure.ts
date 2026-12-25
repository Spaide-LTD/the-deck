
import { z } from "zod";

export const infrastructureStatusSchema = z.object({
  observedAt: z.coerce.date(),

  api: z.object({
    status: z.literal("running"),
    uptimeSeconds: z.number(),
    nodeVersion: z.string(),
    memoryUsageBytes: z.object({
      rss: z.number(),
      heapTotal: z.number(),
      heapUsed: z.number(),
      external: z.number(),
      arrayBuffers: z.number(),
    }),
    activeRequests: z.number(),
    completedRequests: z.number(),
    failedRequests: z.number(),
  }),

  database: z.object({
    status: z.enum(["healthy", "unavailable"]),
    pool: z.object({
      total: z.number(),
      idle: z.number(),
      waiting: z.number(),
    }),
  }),

  nats: z.object({
    status: z.enum([
      "not-configured",
      "connecting",
      "connected",
      "reconnecting",
      "disconnected",
    ]),
    connected: z.boolean(),
  }),

  websocket: z.object({
    status: z.literal("enabled"),
    activeConnections: z.number(),
  }),
});

export type InfrastructureStatus = z.infer<
  typeof infrastructureStatusSchema
>;
