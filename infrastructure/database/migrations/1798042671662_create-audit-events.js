export const shorthands = undefined;

export const up = (pgm) => {
  pgm.createTable(
    { schema: "platform", name: "audit_events" },
    {
      id: {
        type: "bigserial",
        primaryKey: true,
      },
      actor_user_id: {
        type: "uuid",
      },
      action: {
        type: "varchar(120)",
        notNull: true,
      },
      resource_type: {
        type: "varchar(120)",
        notNull: true,
      },
      resource_id: {
        type: "varchar(255)",
      },
      outcome: {
        type: "varchar(20)",
        notNull: true,
        check: "outcome IN ('success', 'failure')",
      },
      request_id: {
        type: "varchar(100)",
        notNull: true,
      },
      http_method: {
        type: "varchar(10)",
        notNull: true,
      },
      route: {
        type: "varchar(512)",
        notNull: true,
      },
      occurred_at: {
        type: "timestamptz",
        notNull: true,
        default: pgm.func("current_timestamp"),
      },
    }
  );

  pgm.createIndex(
    { schema: "platform", name: "audit_events" },
    ["occurred_at", "id"]
  );
  pgm.createIndex(
    { schema: "platform", name: "audit_events" },
    ["actor_user_id", "occurred_at"]
  );

  pgm.sql(`
    CREATE FUNCTION platform.prevent_audit_event_mutation()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RAISE EXCEPTION 'Audit events are immutable';
    END;
    $$;

    CREATE TRIGGER audit_events_immutable
    BEFORE UPDATE OR DELETE ON platform.audit_events
    FOR EACH ROW
    EXECUTE FUNCTION platform.prevent_audit_event_mutation();
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER audit_events_immutable ON platform.audit_events;
    DROP FUNCTION platform.prevent_audit_event_mutation();
  `);
  pgm.dropTable({ schema: "platform", name: "audit_events" });
};
