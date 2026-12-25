import { z } from "zod";
import { permissionSchema } from "./permissions.js";


export const roleSchema = z.object({
  id: z.string().regex(/^\d+$/),
  name: z.string().min(1).max(100),
  description: z.string().nullable(),
  createdBy: z.string().uuid().nullable(),
  createdAt: z.coerce.date(),
  updatedAt: z.coerce.date(),
});

export type Role = z.infer<typeof roleSchema>;

export const createRoleSchema = z.object({
  name: z.string().min(1).max(100),
  description: z.string().max(1000).optional(),
});

export type CreateRoleInput = z.infer<typeof createRoleSchema>;

export const updateRoleSchema = createRoleSchema;

export type UpdateRoleInput = z.infer<typeof updateRoleSchema>;

export const rolePermissionsSchema = z.array(permissionSchema);

export const rolesResponseSchema = z.array(roleSchema);

export const userRolesSchema = z.array(z.string().uuid());