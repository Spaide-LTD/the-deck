import { z } from "zod";

/**
 * Validates environment configuration against a Zod schema.
 * Returns the validated and typed configuration.
 */
export function parseConfig<T extends z.ZodType>(
  schema: T,
  input: Record<string, string | undefined>
): z.infer<T> {
  return schema.parse(input);
}