export const PERMISSION_ACTIONS = [
  "read",
  "write",
  "execute",
] as const;

export type PermissionAction =
  (typeof PERMISSION_ACTIONS)[number];

export interface Permission {
  resourceKey: string;
  action: PermissionAction;
}

export interface Role {
  id: string;
  name: string;
  description: string | null;
  createdBy: string | null;
  createdAt: Date;
  updatedAt: Date;
}