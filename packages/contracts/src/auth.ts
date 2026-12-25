import { z } from "zod";

export const loginRequestSchema = z.object({
  email: z.string().min(3).max(254),
  password: z.string().min(1).max(128),
});

export type LoginRequest = z.infer<typeof loginRequestSchema>;

export const authenticatedUserSchema = z.object({
  id: z.string().uuid(),
  email: z.string(),
  fullName: z.string(),
});

export type AuthenticatedUser = z.infer<
  typeof authenticatedUserSchema
>;

export const loginResponseSchema = z.object({
  user: authenticatedUserSchema,
  expiresAt: z.coerce.date(),
});

export type LoginResponse = z.infer<typeof loginResponseSchema>;

export const authMeResponseSchema = z.object({
  userid: z.string().uuid(),
  sessionid: z.string().uuid(),
  expiresAt: z.coerce.date(),
});

export type AuthMeResponse = z.infer<typeof authMeResponseSchema>;

export const logoutResponseSchema = z.object({
  status: z.literal("ok"),
});

export type LogoutResponse = z.infer<typeof logoutResponseSchema>;