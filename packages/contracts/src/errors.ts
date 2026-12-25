
import { z } from "zod";

export const apiErrorCodeSchema = z.enum([
  "INTERNAL_SERVER_ERROR",
  "RATE_LIMITED",
  "INVALID_REQUEST",
]);

export type ApiErrorCode = z.infer<typeof apiErrorCodeSchema>;

export const apiErrorDetailSchema = z.object({
  code: apiErrorCodeSchema,
  message: z.string(),
  requestId: z.string(),
});

export const apiErrorResponseSchema = z.object({
  error: apiErrorDetailSchema,
});

export type ApiErrorResponse = z.infer<
  typeof apiErrorResponseSchema
>;
