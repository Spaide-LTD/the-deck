# Infrastructure implementation status

Updated: 2026-12-25

Status distinguishes reported progress from work independently verified in this
session. Local verification does not imply production readiness.

| # | Component | Implementation | Tests / evidence | Production readiness |
|---|---|---|---|---|
| 1 | Database schemas and migration system | Implemented; ten migrations including audit and operational-alert schemas are applied locally | Migration and isolated restore checks passed; disposable integration database includes the alert schema | Locally verified; production readiness not assessed |
| 2 | Data access layer (direct SQL) | Implemented and used by API services | User reports read/write, parameterization, injection-like input, rollback, database-error, and connection-failure tests passed; auth/RBAC temporary-fixture DB integration also passed | Local verification reported; production readiness not assessed |
| 3 | Authentication | Implemented; password rehash-on-login, same-origin guard, 90-day expired-session cleanup, and IP-based login rate limit implemented | DB-backed rehash, production same-origin login/cookie, `/auth/me`, concurrency, DB-failure, six origin/config tests, transactional cleanup test, and login limit test passed; prior auth edge tests user-reported | Partial; limiter is per-process, deployed proxy/origin configuration and multi-instance shared limiting remain open |
| 4 | Authorisation and RBAC | Role and permission management plus protected user-role assignment routes implemented; assigned-role deletion and last-admin removal/revocation are guarded | `test:user-role-routes` passed lifecycle checks and both last-administrator denial branches against isolated `deck_test`; fixtures were cleaned up | Locally verified; production readiness not assessed |
| 5 | Secrets and security management | Production config requires HTTPS origin, explicit trusted proxy, authenticated NATS, and Alertmanager webhook auth; Compose mounts file-backed secrets | Local file-secret mounts exercised for authenticated NATS, Alertmanager delivery, and TLS key/certificate; secret values were not read or logged | Production secret-manager integration, rotation, and access policy remain unverified |
| 6 | Internal communication (REST) | Health, DB readiness, auth, role, permission, and user-role routes implemented; same-origin policy selected | Fastify injection tests passed for auth, permission flows, role assignments, origin rejection, and DB readiness/failure; live TCP `/health` returned 200 and cross-origin login returned 403 | Partially verified; CORS intentionally disabled; API versioning and deployed proxy behavior remain open |
| 7 | Event messaging (NATS) | Authenticated NATS client, bounded initial connect, reconnect health, graceful drain, operational event publish, and persistent JetStream Compose service | `test:realtime` passed against the live token-authenticated NATS container, including safe event delivery | Locally verified; production cluster, credentials, and failover remain unverified |
| 8 | Real-time communication (WebSockets) | `/ws/events` streams NATS events only to authenticated sessions with `realtime:read`; connect/disconnect are audited; metrics expose active connections | `test:realtime` passed authentication, permission denial, event delivery, event shape, and active-connection metrics | Locally verified; production ingress and scale-out behavior remain unverified |
| 9 | Tether framework | Deferred by scope | Deferred | Deferred |
| 10 | Web framework | Deferred by scope | Deferred | Deferred |
| 11 | Logging and monitoring | Structured redacted logs, request/process/DB/NATS/WebSocket metrics, persistent Prometheus and Alertmanager volumes, alert rules, and PostgreSQL-backed firing/resolved alerts | Focused API/config/static tests passed; live Prometheus target became healthy and time series survived restart; synthetic Alertmanager webhook reached PostgreSQL | Local stack verified; external alert delivery and production monitoring remain unconfigured |
| 12 | Audit trail infrastructure | Append-only audit table covers auth/session, authorization denials, RBAC mutations, alerts, panel/audit reads, HTTP failures, and WebSocket lifecycle | `test:audit`, `test:auth-audit`, `test:user-role-routes`, `test:realtime`, and `test:alerts` passed on a disposable database | Local event coverage verified; business-domain events, production DB privilege separation, and independent tamper-resistance remain |
| 13 | Error handling and reliability | Safe unexpected-error response, structured request outcome logging, PostgreSQL/NATS readiness, NATS reconnect status, bounded DB connect timeout, and idempotent shutdown | Readiness, realtime, auth, rate-limit, and RBAC tests passed; local API/ingress health verified | Local behavior verified; production failover and multi-instance retry policy remain |
| 14 | Backup and recovery | Opt-in scheduled Restic service creates/validates PostgreSQL dumps, enforces retention, checks repository data, and alerts on success/failure | Built and ran scheduler against isolated DB/local Restic repository; snapshot created and repository check passed; success alert persisted | Local cycle verified; off-host destination/credentials and production restore drill remain unconfigured |
| 15 | Deployment and runtime infrastructure | Multi-stage non-root API image, health checks, TLS Nginx reverse proxy, trusted-proxy configuration, file-backed Compose secrets, and deployment/rollback guidance | API/monitoring/ingress Compose services healthy; self-signed local TLS returned 200 with security headers; cross-origin login through proxy returned 403 | Local only; production certificate, secret manager, deployment target, and rollout remain unverified |
| 16 | Infrastructure administration panel | Read-only same-origin panel shows API/DB/NATS/WebSocket status, process metrics, permission-filtered audit events, and persistent alerts | Authenticated browser preview rendered live health, audit history, and a synthetic alert; access/CSP tests passed | Locally verified; backup history and mutation controls are intentionally not implemented |

## Dependencies identified

- RBAC (#4) depends on the database/migrations (#1), direct SQL access (#2), and
  authenticated identity (#3).
- REST permission-management endpoints (#6) use RBAC (#4) and authentication
  (#3); the new endpoints are mounted in the existing API route registry.
- Infrastructure status and audit retrieval (#16) require the existing session
  authentication and explicit `infrastructure:read` / `audit:read` permissions.
- Tether (#9) and the web framework (#10) remain deferred and are not blockers
  for implementing the other checklist items.

## Component 1 verification

- PostgreSQL 17 Compose service reported healthy on localhost.
- `npm run db:migrate` applied both additive audit migrations; the restored
  database reported nine migration records.
- Existing application data was preserved; tests and restore ran against
  temporary fixtures or a separate restoration database.
- An invalid `POSTGRES_PORT` failed before connecting with an explicit range
  validation error.
- The migration runner now reads `POSTGRES_HOST` and `POSTGRES_PORT` from the
  environment instead of hardcoding the local Compose address.

## Authentication and REST verification

- An isolated database fixture with an outdated Argon2id hash logged in and
  received an upgraded hash using the current application parameters.
- The upgraded hash verified and the application's `needsRehash` helper
  reported it current.
- Production-mode login cookie included `Secure`, `HttpOnly`, and
  `SameSite=Lax`; authenticated `/auth/me` returned the fixture identity.
- Two simultaneous logins against an outdated hash both succeeded, left one
  current hash, and created two sessions.
- With the local pool closed in an isolated process, login returned generic
  HTTP 500 without echoing the submitted password; Fastify logged the internal
  error.
- Temporary authentication and RBAC users/roles were deleted; a follow-up
  query found zero matching fixtures.
- Permission endpoints passed authenticated grant/list/revoke, normalized
  resource key, duplicate grant, default-deny 401/403, invalid action/key 400,
  and unknown role/missing permission 404 cases.
- `/health` returned 200. Before the same-origin guard was added, CORS
  preflight to `/auth/login` returned 404 with no
  `Access-Control-Allow-Origin` header and no explicit Origin check existed.

## Same-origin authentication policy

- Same-origin browser access is selected; cross-origin CORS remains disabled.
- `API_PUBLIC_ORIGIN` is required to be an HTTPS origin in production.
- Unsafe methods reject a mismatched `Origin` or `Sec-Fetch-Site` other than
  `same-origin`; requests without browser-origin headers remain available to
  non-browser clients.
- `npm run test:origin --workspace @deck/api` passed six cases covering same
  origin, cross-origin, same-site, malformed/mismatched origins, non-browser
  requests, denied CORS preflight, and production-origin configuration.
- A production-mode database-backed login using the configured public origin
  succeeded with secure cookie flags; a cross-origin login returned 403.

## Current verification gate

The current verified deployment boundary is local Compose only. Before
production, select and configure an off-host Restic destination and its access
credentials, an external notification destination if required, a production
secret manager/rotation policy, trusted ingress addresses/certificates, a
shared rate-limit store for multiple API replicas, and the target deployment
platform. Last-administrator denial branches have passed isolated DB verification.

## Expired-session cleanup

- Added a one-shot `npm run sessions:cleanup --workspace @deck/api` operational
  command and a 90-day post-expiry retention cleanup.
- `npm run build --workspace @deck/api` passed after the change.
- `npm run test:session-cleanup --workspace @deck/api` passed (1 test, 0
  failures). The DB-backed test runs in a transaction and always rolls back,
  so pre-existing expired-session records are not deleted by the test.
- The standalone cleanup command ran successfully against isolated `deck_test`
  and reported zero expired sessions removed. Production scheduling and
  operational alerting are not yet configured.

## Login abuse protection

- Added `@fastify/rate-limit` v10, compatible with the Fastify 5 application.
- `/auth/login` permits five requests per client IP per 60 seconds; other
  routes are not globally limited.
- `npm run test:auth-rate-limit --workspace @deck/api` passed: five invalid
  credential requests returned 401, the sixth returned 429 with `Retry-After`, and
  `/health` continued returning 200.
- `npm run test:origin --workspace @deck/api` passed again (6/6), and the API
  build passed after plugin registration was ordered before route registration.
- The default limiter store is in-process memory. This protects one API
  process but is not shared across replicas and needs a shared store before
  multi-instance deployment. No proxy trust was enabled, so the limiter uses
  Fastify's direct peer IP.

## RBAC user-role lifecycle

- Added `GET /users/:userId/roles`, `PUT /users/:userId/roles/:roleId`, and
  `DELETE /users/:userId/roles/:roleId`, protected by existing `roles:read`
  or `roles:write` permissions.
- Role deletion now locks the role row and returns HTTP 409 while users remain
  assigned; assignment removal must happen first.
- `npm run test:user-role-routes --workspace @deck/api` passed with temporary
  user, role, permission, and session records; test fixtures were removed in
  `finally`.
- The API build passed. Last-administrator protection when revoking
  `roles:write` or removing the final admin assignment now uses a shared
  transaction-scoped advisory lock across both operations. The DB-backed test
  transaction-scoped advisory lock across both operations. Both denial
  branches returned the expected HTTP 409 in an isolated `deck_test`
  database. The test passed and its temporary fixtures were cleaned up.

## Live REST listener check

- Started the API on a dedicated local port without reading or changing `.env`.
- `GET /health` over TCP returned `{"status":"ok","service":"deck-api"}`.
- A live `POST /auth/login` with cross-origin headers returned HTTP 403 before
  authentication processing. The test server was then stopped.

## API container and local Compose runtime

- Added a multi-stage API Dockerfile, root `.dockerignore` excluding `.env`
  files, and an opt-in Compose `app` profile. The API container runs as UID
  1000 and waits for PostgreSQL health.
- Initial image build exposed that TypeScript was only available globally and
  not declared in the workspace; added TypeScript 6.0.2 as a root development
  dependency so clean container builds are reproducible.
- `docker compose -f infrastructure/docker/compose.yaml --profile app build
  api` passed.
- Docker Compose initially found the default host port occupied; the API
  mapping now supports `API_BIND_PORT` so the runtime can use an available
  loopback port without disturbing unrelated processes.
- The API container became healthy. Live requests returned 200 for `/health`
  and `/ready`; five same-origin invalid logins returned 401 and the sixth
  returned 429. `docker exec docker-api-1 id` reported UID/GID 1000 (`node`).
- Stopped only the temporary API container after verification; PostgreSQL was
  left running. The Compose profile defaults to development mode and loopback
  binding; this is local integration evidence, not production deployment.

## Readiness and DB failure response

- Added `GET /ready`, which checks PostgreSQL with `SELECT 1`; `/health`
  remains a liveness endpoint and does not depend on PostgreSQL.
- `npm run test:readiness --workspace @deck/api` passed: readiness returned
  200 with PostgreSQL available, returned 503 after the test closed its pool,
  logged the database error, and liveness continued returning 200.
- API build and `git diff --check` passed.

## Earlier implementation snapshot (initial phase; superseded below)

### Logging and monitoring

- Fastify now uses generated UUID request IDs, returns `x-request-id`, logs
  request route/method/status/duration, and records completed/error counters.
- Logger redaction covers credentials, session cookies/tokens, API keys, and
  secret-like fields. PostgreSQL pool failures log structured error name/code
  without dumping the error object.
- `/admin/infrastructure` is protected by session authentication and
  `infrastructure:read`; it reports API uptime/memory/request counts, actual
  PostgreSQL probe/pool status, and explicitly reports NATS/WebSocket as
  `not-configured`. `/health` and `/ready` retain liveness/readiness semantics.
- `test:logging`, `test:infrastructure`, and `test:readiness` passed. Live
  container health and readiness returned success.
- Not complete: NATS and WebSocket services are not implemented; no persistent
  metrics store, alerting, or production monitoring target is configured.

### Audit trail

- Migrations `1798042671662_create-audit-events` and
  `1798042671663_prevent-audit-truncate` add immutable `platform.audit_events`
  rows and database triggers that reject ordinary update/delete/truncate
  statements.
- Login successes/failures are correlated without storing credentials;
  successful logins are attributed and failed attempts have no authenticated
  actor. Role creation/update/deletion, permission grants/revocations,
  and user-role assignment changes write audit rows in the same transaction as
  their RBAC mutation. Audit retrieval is filtered and capped at 100 records
  and requires `audit:read`.
- `test:audit`, `test:auth-audit`, and `test:user-role-routes` passed on a
  disposable restored database, including authentication and RBAC attribution
  and update/delete/truncate rejection. Audit persistence failure aborts
  transactional RBAC mutations and prevents login success from being returned.
- Limitations: auth session creation precedes its login audit insert; if audit
  persistence fails, a session may remain without a delivered cookie. Logout,
  general authorization denials, and every security event are not yet covered.
  The application DB role remains privileged enough to override/drop the
  trigger; production privilege separation is required for stronger
  tamper-resistance.

### Error handling and reliability

- Unhandled errors now return a generic internal message and correlation ID;
  structured logs retain internal diagnostics. API shutdown closes HTTP and
  PostgreSQL resources once and records cleanup failures.
- Existing DB connection timeout and health/readiness behavior remain active.
  Role assignment grant is idempotent; RBAC mutation/audit is transactional.
- `test:auth-audit`, `test:auth-rate-limit`, `test:origin`,
  `test:readiness`, and RBAC lifecycle tests passed. A live API container
  stopped cleanly with exit code 0.
- Not complete: there is no NATS/WebSocket failure recovery, generalized
  transient retry policy, or production failover exercise.

### Backup and recovery

- `npm run db:backup -- create|verify|restore` provides custom-format dumps,
  archive integrity checks, a configurable `BACKUP_DIR`, 30-day default
  retention, and restore refusal for the configured source DB or non-empty
  target. The workflow verifies platform schema, migration history, user-row
  count, and database connectivity.
- A real local backup was created, verified, restored to an isolated empty
  database, and checked: nine migrations and one user row were present. The
  temporary restore database was dropped; the source database was not
  overwritten. `infrastructure/docker/README.md` documents commands, rollback,
  and conditional RPO/RTO assumptions.
- Production scheduler, off-host encrypted storage, production access policy,
  and production restore drill remain unverified. RPO <=24h assumes daily
  successful scheduled backups; four-hour RTO is a local small-dataset target,
  not a production commitment.

### Deployment and runtime

- The API image rebuilt successfully. Local Compose reported healthy; live
  `/health` and `/ready` returned 200, unauthenticated `/admin` returned 401,
  the process ran as UID 1000, and API shutdown exited 0. PostgreSQL remained
  running after API verification.
- Deployment guidance now requires a one-shot migration before API rollout,
  production secret injection/TLS/proxy configuration, pinned image versions,
  and safe application/database rollback without in-place restore.
- This is local container verification only. Production deployment, TLS,
  secret manager injection, proxy trust, and rollout/rollback have not been
  tested.

### Infrastructure administration panel

- `/admin` serves a same-origin, nonce-CSP internal page protected by session
  authentication and `infrastructure:read`. The page loads status and recent
  audit records through authorized backend routes; audit data separately
  requires `audit:read`. It renders response data with `textContent` and does
  not expose secret environment values.
- `test:infrastructure` passed unauthenticated, insufficient-permission,
  authorized, service-health, and response secret checks.
- This is a read-only panel: operational log browsing, backup history, and
  administrative mutation controls are not implemented. No destructive
  control exists, so confirmation UX is not applicable yet.

## Earlier overall checklist (superseded below)

- **Locally verified:** database/migrations, current API/auth/RBAC flows,
  monitoring endpoint, audit immutability and selected event integrations,
  Compose backup/restore, and non-root API runtime.
- **Partially implemented:** full audit coverage, error/recovery policies,
  monitoring/alerting, and administrative UI capabilities.
- **Still missing:** NATS integration and WebSocket infrastructure.
- **Production verified:** none of the six components; target deployment,
  external secrets, monitoring, scheduled/off-site backup, and recovery remain
  production tasks.
- Components #9 (Tether framework) and #10 (Web framework) remain deferred and
  untouched.

## Latest local integration results (2026-12-24)

This section and the current status table supersede earlier statements in this
file that NATS/WebSockets or persistent monitoring were missing.

- Authenticated NATS and RBAC-protected WebSocket integration tests passed
  against the running local token-authenticated NATS service. The test covered
  unauthorized/forbidden upgrades, NATS event delivery, payload shape, and
  connection metrics.
- Alert parsing/authentication/firing/resolution/persistence/audit tests
  passed. The test cleanup respects immutable audit rows and cleans its
  temporary secret even if fixture cleanup fails.
- API, config, audit, authentication, RBAC, readiness, logging, monitoring,
  and ingress focused tests passed on the disposable `deck_phase2` database.
  API and config TypeScript builds passed.
- Prometheus scraped the live API successfully; its time series remained
  queryable after restarting Prometheus. A synthetic alert sent through the
  running Alertmanager webhook was persisted in PostgreSQL.
- The scheduled Restic container completed a PostgreSQL backup from the
  disposable database, validated the dump, created a repository snapshot,
  ran repository integrity checks, and reported success through the alert API.
  A BusyBox-incompatible `mktemp` suffix found during the first run was fixed
  and the scheduler was rerun successfully.
- A local self-signed certificate allowed the Nginx ingress profile to
  terminate TLS; health returned HTTP 200 with security headers and a
  cross-origin login was denied with HTTP 403. This does not verify production
  certificates, secret manager integration, or production proxy configuration.
- The authenticated panel was opened in a browser against an isolated test
  DB and displayed API/PostgreSQL/NATS/WebSocket health, audit history, and a
  synthetic firing alert.
- Not verified/configured: production deployment/cluster rollout, selected
  self-hosted SFTP endpoint/host key/private-key path, selected webhook
  endpoint/auth path, production secret manager/rotation, and production
  recovery drill. The user deferred supplying these non-secret connection
  details; no credential values were requested or shared.
- Tether (#9) and Web framework (#10) remain deferred as requested.

- The API build passed. Last-administrator protection when revoking
  `roles:write` or removing the final admin assignment uses a shared
  transaction-scoped advisory lock across both operations. Both denial
  branches returned the expected HTTP 409 in an isolated `deck_test`
  database. The test passed and its temporary fixtures were cleaned up.
