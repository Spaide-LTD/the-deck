import {
  apiConfigSchema,
  loadConfig,
} from "@deck/config";

export const config = loadConfig(
  apiConfigSchema,
  process.env
);