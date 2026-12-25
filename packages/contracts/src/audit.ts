
import { z } from "zod";

export const auditOutcomeSchema = z.enum(["success", "failure"]);

export const auditEventSchema = z.object({
  
  actorUserId: z.string().uuid().nullable(),
  action: z.string(),
  resourceType: z.string(),
  resourceId: z.string().nullable(),
  outcome: auditOutcomeSchema,
  requestId: z.string(),
  httpMethod: z.string(),
  route: z.string(),
  occurredAt: z.coerce.date(),
});

export type AuditEvent = z.infer<typeof auditEventSchema>;

export const auditEventFilterSchema = z.object({
  action: z.string().optional(),
  outcome: auditOutcomeSchema.optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export type AuditEventFilter = z.infer<
  typeof auditEventFilterSchema
>;

export const auditEventsResponseSchema = z.array(auditEventSchema);
