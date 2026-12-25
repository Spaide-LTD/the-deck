
import { z } from "zod";

export const alertSeveritySchema = z.enum([
  "critical",
  "warning",
  "info",
]);

export const alertStatusSchema = z.enum([
  "firing",
  "resolved",
]);

export const operationalAlertSchema = z.object({
  fingerprint: z.string(),
  alertName: z.string(),
  severity: alertSeveritySchema,
  status: alertStatusSchema,
  summary: z.string(),
  startsAt: z.coerce.date(),
  endsAt: z.coerce.date().nullable(),
  updatedAt: z.coerce.date(),
});

export type OperationalAlert = z.infer<
  typeof operationalAlertSchema
>;

export const operationalAlertsResponseSchema = z.array(
  operationalAlertSchema
);
