import { z } from "zod";
import { process } from "zod/v4/core";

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

export function loadConfig<T extends z.ZodType>(
  schema: T,
  env: Record<string, string | undefined>
): z.infer<T> {
  return parseConfig(schema, env);
}
