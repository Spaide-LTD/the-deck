export const shorthands = undefined;

export const up = (pgm) => {
  pgm.sql(`
    CREATE FUNCTION platform.prevent_audit_event_truncate()
    RETURNS trigger
    LANGUAGE plpgsql
    AS $$
    BEGIN
      RAISE EXCEPTION 'Audit events are immutable';
    END;
    $$;

    CREATE TRIGGER audit_events_no_truncate
    BEFORE TRUNCATE ON platform.audit_events
    FOR EACH STATEMENT
    EXECUTE FUNCTION platform.prevent_audit_event_truncate();
  `);
};

export const down = (pgm) => {
  pgm.sql(`
    DROP TRIGGER audit_events_no_truncate ON platform.audit_events;
    DROP FUNCTION platform.prevent_audit_event_truncate();
  `);
};
