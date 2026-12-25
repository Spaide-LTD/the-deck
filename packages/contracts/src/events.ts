
import { z } from "zod";

export const operationalEventSchema = z.object({
  kind: z.enum([
    "service.status",
    "operation.completed",
  ]),
  service: z.enum([
    "api",
    "postgres",
    "nats",
    "websocket",
  ]),
  status: z.enum([
    "healthy",
    "degraded",
    "unavailable",
  ]),
  occurredAt: z.string().datetime(),
  requestId: z.string().optional(),
});

export type OperationalEvent = z.infer<
  typeof operationalEventSchema
>;
