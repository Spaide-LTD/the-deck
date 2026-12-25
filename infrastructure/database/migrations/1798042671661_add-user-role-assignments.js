export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "user_roles" },
    {
      user_id: {
        type: "uuid",
        notNull: true,
        references: {
          schema: "platform",
          name: "users",
        },
        onDelete: "CASCADE",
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
      assigned_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
    }
  );

  pgm.addConstraint(
    { schema: "platform", name: "user_roles" },
    "user_roles_user_role_unique",
    {
      primaryKey: ["user_id", "role_id"],
    }
  );

  pgm.createIndex(
    { schema: "platform", name: "user_roles" },
    "role_id"
  );
};

export const down = (pgm) => {
  pgm.dropTable({ schema: "platform", name: "user_roles" });
};