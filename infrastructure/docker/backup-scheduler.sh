#!/bin/sh
set -eu

: "${POSTGRES_HOST:?POSTGRES_HOST is required}"
: "${POSTGRES_DB:?POSTGRES_DB is required}"
: "${POSTGRES_USER:?POSTGRES_USER is required}"
: "${POSTGRES_PASSWORD:?POSTGRES_PASSWORD is required}"
: "${RESTIC_REPOSITORY:?RESTIC_REPOSITORY must point to an initialized repository}"
: "${RESTIC_PASSWORD_FILE:?RESTIC_PASSWORD_FILE is required}"
: "${ALERT_TOKEN_FILE:?ALERT_TOKEN_FILE is required}"
: "${ALERTS_ENDPOINT:?ALERTS_ENDPOINT is required}"
: "${BACKUP_INTERVAL_SECONDS:=86400}"
: "${BACKUP_KEEP_DAILY:=30}"

case "$BACKUP_INTERVAL_SECONDS" in
  *[!0-9]*|"") echo "BACKUP_INTERVAL_SECONDS must be a positive integer." >&2; exit 2 ;;
esac
if [ "$BACKUP_INTERVAL_SECONDS" -lt 60 ]; then
  echo "BACKUP_INTERVAL_SECONDS must be at least 60." >&2
  exit 2
fi

export RESTIC_PASSWORD_FILE
export PGPASSWORD="$POSTGRES_PASSWORD"

while true; do
  archive="$(mktemp /tmp/deck-postgres.XXXXXX)"
  chmod 0600 "$archive"

  if pg_dump \
    --host="$POSTGRES_HOST" \
    --port="${POSTGRES_PORT:-5432}" \
    --username="$POSTGRES_USER" \
    --dbname="$POSTGRES_DB" \
    --format=custom \
    --file="$archive" \
    && pg_restore --list "$archive" >/dev/null \
    && restic backup --tag deck-postgres -- "$archive" \
    && restic forget --keep-daily="$BACKUP_KEEP_DAILY" --prune \
    && restic check --read-data-subset=1/10
  then
    echo "deck_backup_result=success timestamp=$(date -u +%FT%TZ)"
    resolved_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    alert_token="$(cat "$ALERT_TOKEN_FILE")"
    if ! curl --silent --show-error --fail --retry 2 \
      -H "Authorization: Bearer $alert_token" \
      -H "Content-Type: application/json" \
      --data "{\"alerts\":[{\"fingerprint\":\"deck-postgres-backup\",\"status\":\"resolved\",\"labels\":{\"alertname\":\"DeckPostgresBackupFailed\",\"severity\":\"critical\"},\"annotations\":{\"summary\":\"Scheduled PostgreSQL backup completed and verified.\"},\"startsAt\":\"$resolved_at\",\"endsAt\":\"$resolved_at\"}]}" \
      "$ALERTS_ENDPOINT"; then
      echo "Backup completed, but the resolved alert notification failed." >&2
    fi
  else
    result=$?
    echo "deck_backup_result=failure exit=$result timestamp=$(date -u +%FT%TZ)" >&2
    started_at="$(date -u +%Y-%m-%dT%H:%M:%SZ)"
    alert_token="$(cat "$ALERT_TOKEN_FILE")"
    if ! curl --silent --show-error --fail --retry 2 \
      -H "Authorization: Bearer $alert_token" \
      -H "Content-Type: application/json" \
      --data "{\"alerts\":[{\"fingerprint\":\"deck-postgres-backup\",\"status\":\"firing\",\"labels\":{\"alertname\":\"DeckPostgresBackupFailed\",\"severity\":\"critical\"},\"annotations\":{\"summary\":\"Scheduled PostgreSQL backup or verification failed.\"},\"startsAt\":\"$started_at\"}]}" \
      "$ALERTS_ENDPOINT"; then
      echo "Backup failure alert delivery also failed." >&2
    fi
  fi

  rm -f "$archive"
  sleep "$BACKUP_INTERVAL_SECONDS"
done
