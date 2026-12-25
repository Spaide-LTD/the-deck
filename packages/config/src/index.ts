
import { z } from "zod";

export function parseConfig<T extends z.ZodType>(
  schema: T,
  input: Record<string, string | undefined>
): z.infer<T> {
  return schema.parse(input);
}

export const nodeEnvironmentSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),
});

export const apiConfigSchema = z.object({
  NODE_ENV: z
    .enum(["development", "test", "production"])
    .default("development"),

  POSTGRES_HOST: z.string().trim().min(1),
  POSTGRES_PORT: z.coerce.number().int().min(1).max(65535),
  POSTGRES_DB: z.string().trim().min(1),
  POSTGRES_USER: z.string().trim().min(1),
  POSTGRES_PASSWORD: z.string().min(1),
  NATS_URL: z.string().url().optional(),
  NATS_AUTH_TOKEN: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().min(1).optional()
  ),
  NATS_AUTH_TOKEN_FILE: z.string().trim().min(1).optional(),
  ALERTMANAGER_TOKEN_FILE: z.string().trim().min(1).optional(),
  NATS_REQUIRED: z
    .enum(["true", "false"])
    .transform((value) => value === "true")
    .default(false),
  API_HOST: z.string().trim().min(1).default("127.0.0.1"),
  API_PORT: z.coerce.number().int().min(1).max(65535).default(3000),
  API_TRUST_PROXY: z.preprocess(
    (value) => value === "" ? undefined : value,
    z.string().trim().min(1).optional()
  ),
  API_PUBLIC_ORIGIN: z
    .string()
    .url()
    .refine((origin) => {
      const parsed = new URL(origin);
      return (
        parsed.pathname === "/" &&
        !parsed.search &&
        !parsed.hash &&
        !parsed.username &&
        !parsed.password
      );
    }, "API_PUBLIC_ORIGIN must be an origin without a path or credentials.")
    .optional(),
}).superRefine((config, context) => {
  if (config.NODE_ENV !== "production") {
    return;
  }

  if (!config.API_PUBLIC_ORIGIN) {
    context.addIssue({
      code: "custom",
      path: ["API_PUBLIC_ORIGIN"],
      message: "API_PUBLIC_ORIGIN is required in production.",
    });
    return;
  }

  if (new URL(config.API_PUBLIC_ORIGIN).protocol !== "https:") {
    context.addIssue({
      code: "custom",
      path: ["API_PUBLIC_ORIGIN"],
      message: "API_PUBLIC_ORIGIN must use HTTPS in production.",
    });
  }
  if (!config.API_TRUST_PROXY) {
    context.addIssue({
      code: "custom",
      path: ["API_TRUST_PROXY"],
      message: "API_TRUST_PROXY must name the trusted reverse proxy.",
    });
  }

  if (!config.NATS_URL) {
    context.addIssue({
      code: "custom",
      path: ["NATS_URL"],
      message: "NATS_URL is required in production.",
    });
  }

  if (!config.NATS_AUTH_TOKEN && !config.NATS_AUTH_TOKEN_FILE) {
    context.addIssue({
      code: "custom",
      path: ["NATS_AUTH_TOKEN_FILE"],
      message: "NATS authentication is required in production.",
    });
  }

  if (!config.ALERTMANAGER_TOKEN_FILE) {
    context.addIssue({
      code: "custom",
      path: ["ALERTMANAGER_TOKEN_FILE"],
      message: "ALERTMANAGER_TOKEN_FILE is required in production.",
    });
  }
});

export type ApiConfig = z.infer<typeof apiConfigSchema>;

export function loadConfig<T extends z.ZodType>(
  schema: T,
  env: Record<string, string | undefined>
): z.infer<T> {
  return parseConfig(schema, env);
}
