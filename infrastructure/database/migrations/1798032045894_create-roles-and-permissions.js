
export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "roles" },
    {
      id: {
        type: "uuid",
        primaryKey: true,
        notNull: true,
        default: pgm.func("gen_random_uuid()"),
      },
      name: {
        type: "varchar(100)",
        notNull: true,
        unique: true,
      },
      description: {
        type: "text",
      },
      created_by: {
        type: "uuid",
        references: {
          schema: "platform",
          name: "users",
        },
        onDelete: "SET NULL",
      },
      created_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
      updated_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
    }
  );

  pgm.createTable(
    { schema: "platform", name: "role_permissions" },
    {
      id: {
        type: "uuid",
        primaryKey: true,
        notNull: true,
        default: pgm.func("gen_random_uuid()"),
      },
      role_id: {
        type: "uuid",
        notNull: true,
        references: {
          schema: "platform",
          name: "roles",
        },
        onDelete: "CASCADE",
      },
      resource_key: {
        type: "varchar(100)",
        notNull: true,
      },
      action: {
        type: "varchar(20)",
        notNull: true,
        check: "action IN ('read', 'write', 'execute')",
      },
      created_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
    }
  );

  pgm.addConstraint(
    { schema: "platform", name: "role_permissions" },
    "role_permissions_role_resource_action_unique",
    {
      unique: ["role_id", "resource_key", "action"],
    }
  );

  pgm.createIndex(
    { schema: "platform", name: "role_permissions" },
    "role_id"
  );

  pgm.createIndex(
    { schema: "platform", name: "role_permissions" },
    "resource_key"
  );
};

export const down = (pgm) => {
  pgm.dropTable({ schema: "platform", name: "role_permissions" });
  pgm.dropTable({ schema: "platform", name: "roles" });
};
