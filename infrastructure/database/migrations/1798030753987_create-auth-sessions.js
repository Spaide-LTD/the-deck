export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "auth_sessions" },
    {
      id: {
        type: "uuid",
        primaryKey: true,
        notNull: true,
        default: pgm.func("gen_random_uuid()"),
      },
      user_id: {
        type: "uuid",
        notNull: true,
        references: {
          schema: "platform",
          name: "users",
        },
        onDelete: "CASCADE",
      },
      token_hash: {
        type: "char(64)",
        notNull: true,
        unique: true,
      },
      expires_at: {
        type: "timestamptz",
        notNull: true,
      },
      created_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
      last_activity_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
      revoked_at: {
        type: "timestamptz",
      },
    }
  );

  pgm.createIndex(
    { schema: "platform", name: "auth_sessions" },
    "user_id"
  );

  pgm.createIndex(
    { schema: "platform", name: "auth_sessions" },
    "expires_at"
  );
};

export const down = (pgm) => {
  pgm.dropTable({ schema: "platform", name: "auth_sessions" });
};