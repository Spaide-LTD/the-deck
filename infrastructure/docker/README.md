# Local API container

The API container is an opt-in Compose profile. It uses the repository
workspace lockfile to build the API and shared config package, then runs the
compiled API as the non-root `node` user.

Build and start PostgreSQL plus the API:

```powershell
docker compose -f infrastructure/docker/compose.yaml --profile app build api
$env:API_BIND_PORT = "3000"
$env:API_PUBLIC_ORIGIN = "http://localhost:3000"
docker compose -f infrastructure/docker/compose.yaml --profile app up -d api
```

Check `GET /health` for process liveness and `GET /ready` for PostgreSQL
readiness. Stop only the API container with:

```powershell
docker compose -f infrastructure/docker/compose.yaml --profile app stop api
```

The local profile binds the API to loopback and defaults to development mode.
It is for local integration checks, not a production deployment. Production
must inject `NODE_ENV=production`, an HTTPS `API_PUBLIC_ORIGIN`, and the
PostgreSQL connection variables (`POSTGRES_HOST`, `POSTGRES_PORT`,
`POSTGRES_DB`, `POSTGRES_USER`, and `POSTGRES_PASSWORD`) from an approved
secret source. Terminate TLS at a configured trusted reverse proxy, set the
API's trusted proxy policy deliberately before relying on forwarded client
addresses, and use a shared rate-limit store before running multiple API
replicas. Do not copy `.env` files into images; `.dockerignore` excludes them.

## NATS, WebSockets, metrics, and alerts

The Compose NATS service uses token authentication and persistent JetStream
storage. The API publishes operational events to `deck.events.operational`;
authenticated users with `realtime:read` can subscribe at `/ws/events`.
Provision the `nats-auth-token` and `alertmanager-token` files under the local
secrets directory before starting the API. These file-backed Compose secrets
are a local mechanism, not a production secret manager.

Start the persistent monitoring stack with:

```powershell
docker compose -f infrastructure/docker/compose.yaml --profile monitoring `
  up -d api prometheus alertmanager
```

Prometheus scrapes `/metrics` and stores its time series in the
`deck_prometheus_data` volume. Alertmanager sends authenticated firing and
resolved alerts to the API, which persists them in PostgreSQL for `/admin`.
The panel is available at `/admin` to users with `infrastructure:read`;
audit browsing additionally requires `audit:read`. The local Prometheus UI is
bound to `127.0.0.1:19090`.

## Scheduled Restic backups

The opt-in backup profile performs a PostgreSQL custom-format dump, validates
the archive, stores it in the configured Restic repository, applies daily
retention, and checks repository data. It sends a firing/resolved operational
alert on backup failure/success. Set `RESTIC_REPOSITORY`, provide the
`restic-password` file, and initialize the repository before starting the
scheduler:

```powershell
docker compose -f infrastructure/docker/compose.yaml --profile backup build backup
docker compose -f infrastructure/docker/compose.yaml --profile backup run --rm `
  --entrypoint restic backup init
docker compose -f infrastructure/docker/compose.yaml --profile backup up -d backup
```

For production, use an approved off-host repository and provision its
provider-specific access through the deployment's secret mechanism. A local
bind-mounted directory is only suitable for verification, not disaster
recovery. Self-hosted SFTP was selected as the intended remote backend, but
the host, repository path, host-key fingerprint, and local private-key path
were deferred; no remote destination or credentials are configured.

## TLS ingress

The optional Nginx ingress profile requires the TLS certificate and private-key
files configured by `TLS_CERTIFICATE_FILE` and `TLS_PRIVATE_KEY_FILE`:

```powershell
docker compose -f infrastructure/docker/compose.yaml --profile ingress up -d ingress
```

It terminates TLS, permits TLS 1.2/1.3, forwards HTTPS and WebSocket headers,
and is trusted by the local Compose API at `172.29.240.10`. Replace the
self-signed/local certificate and proxy address with the actual production
certificate and ingress peer. Local TLS verification does not certify a
production deployment.

## Deployment and rollback notes

The API container does not run schema migrations on startup. Back up the
database, run `npm run db:migrate` once as a deployment step, then deploy the
API image. Do not have every API replica run migrations independently. Pin the
production image by immutable version or digest, inject secrets from the
approved production secret store, and configure TLS and trusted proxy behavior
at the deployment boundary. The local Compose `.env` file is for development,
not production secret management.

For an application rollback, redeploy the previous pinned API image and confirm
that it remains compatible with the applied schema. Do not automatically run
down-migrations against production data. For database recovery, restore to a
separate database, verify it, and deliberately change the deployment's database
target; never overwrite the existing database during rollback.

## PostgreSQL backup and recovery

The local Compose backup command streams a PostgreSQL custom-format dump
without placing database credentials in command-line arguments. Set
`BACKUP_DIR` to an access-controlled destination outside the repository before
running it. The generated archive is verified before it is published; files
older than `BACKUP_RETENTION_DAYS` (30 days by default) are rotated only after a
new verified backup exists.

```powershell
$env:BACKUP_DIR = Join-Path $env:LOCALAPPDATA "Spaide\Deck\backups"
npm run db:backup -- create
npm run db:backup -- verify --file "<full-path-to-backup.dump>"
```

The directory inherits the host's access controls. Use an encrypted,
access-restricted volume and an off-host copy for production; a local Docker
volume or workstation directory is not disaster recovery. Schedule `create`
with the approved operations scheduler and monitor its exit code. This
repository does not install a scheduler.

To test a recovery, create a new, empty database with a unique temporary name,
then restore only into that target:

```powershell
docker compose -f infrastructure/docker/compose.yaml exec postgres `
  sh -c 'createdb --username="$POSTGRES_USER" deck_restore_check'
npm run db:backup -- restore --file "<full-path-to-backup.dump>" `
  --target-db deck_restore_check
```

Restore refuses the configured source database and any target containing
objects. It checks the archive before restore, then checks connectivity, the
`platform` schema, migration history, and representative user-row count.
After collecting verification evidence, remove only the explicitly named
temporary database:

```powershell
docker compose -f infrastructure/docker/compose.yaml exec postgres `
  sh -c 'dropdb --username="$POSTGRES_USER" deck_restore_check'
```

Never use the source database name as the restore target. For a live recovery,
restore to a separately provisioned database and perform application
verification before directing traffic to it. Do not restore over a live
database.

Recovery objectives are operational targets, not production guarantees:

- **RPO:** one completed backup interval; at most 24 hours only if operations
  schedule and verify a successful backup every day.
- **RTO:** target four hours for the current small local dataset, including
  provisioning, restore, verification, and traffic cutover. Reassess this
  against production database size, network throughput, and staffing.

The backup utility currently targets the PostgreSQL service in this Compose
file. Managed PostgreSQL and production backup scheduling, off-site replication,
encryption-at-rest controls, and a production restore drill remain deployment
tasks.
