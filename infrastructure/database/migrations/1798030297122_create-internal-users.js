export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "users" },
    {
      id: {
        type: "uuid",
        primaryKey: true,
        notNull: true,
        default: pgm.func("gen_random_uuid()"),
      },
      email: {
        type: "varchar(255)",
        notNull: true,
        unique: true,
      },
      password_hash: {
        type: "text",
        notNull: true,
      },
      full_name: {
        type: "varchar(150)",
        notNull: true,
      },
      status: {
        type: "varchar(20)",
        notNull: true,
        default: "pending",
        check: "status IN ('pending', 'active', 'suspended', 'deactivated')",
      },
      password_changed_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
      last_login_at: {
        type: "timestamptz",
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

  pgm.createIndex(
    { schema: "platform", name: "users" },
    "status"
  );
};

export const down = (pgm) => {
  pgm.dropTable({ schema: "platform", name: "users" });
};