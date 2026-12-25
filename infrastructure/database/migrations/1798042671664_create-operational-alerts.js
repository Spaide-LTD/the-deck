export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "operational_alerts" },
    {
      fingerprint: {
        type: "varchar(128)",
        primaryKey: true,
      },
      alert_name: {
        type: "varchar(120)",
        notNull: true,
      },
      severity: {
        type: "varchar(20)",
        notNull: true,
        check: "severity IN ('critical', 'warning', 'info')",
      },
      status: {
        type: "varchar(20)",
        notNull: true,
        check: "status IN ('firing', 'resolved')",
      },
      summary: {
        type: "varchar(1000)",
        notNull: true,
      },
      starts_at: {
        type: "timestamptz",
        notNull: true,
      },
      ends_at: {
        type: "timestamptz",
      },
      updated_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
    }
  );

  pgm.createIndex(
    { schema: "platform", name: "operational_alerts" },
    ["status", "updated_at"]
  );
};

export const down = (pgm) => {
  pgm.dropTable({ schema: "platform", name: "operational_alerts" });
};
