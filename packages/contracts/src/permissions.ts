import { z } from "zod";

export const PERMISSION_ACTIONS = [
  "read",
  "write",
  "execute",
] as const;

export const permissionActionSchema = z.enum(PERMISSION_ACTIONS);

export const permissionSchema = z.object({
  resourceKey: z.string().min(1).max(100),
  action: permissionActionSchema,
});

export const grantPermissionRequestSchema = permissionSchema;
export const permissionListSchema = z.array(permissionSchema);

export type PermissionAction = z.infer<typeof permissionActionSchema>;
export type Permission = z.infer<typeof permissionSchema>;
export type GrantPermissionRequest = z.infer<
  typeof grantPermissionRequestSchema
>;
