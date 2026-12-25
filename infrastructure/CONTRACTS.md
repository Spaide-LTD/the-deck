# The Deck - Infrastructure Contracts

Version: 1.0
Status: Gate B integration baseline
Owner: Spaide LTD

## 1. Purpose

This document defines the integration boundary between The Deck API,
the future Tether Framework, and the future Web Framework.

Both frameworks must consume the public API and shared contracts.
Neither framework may depend on API internals or access the database directly.

## 2. Shared Contract Package

Package: `@deck/contracts`
Location: `packages/contracts`

All public schemas and TypeScript types are exported through the package root.

Consumers must import from:

`@deck/contracts`

Direct imports from package source files or API implementation files are prohibited.

The package covers:

- Authentication
- Roles and permissions
- Audit events
- Operational alerts
- Infrastructure status
- Operational events
- API errors

Zod schemas are the runtime validation source of truth.
TypeScript types are inferred from those schemas.

## 3. API Integration Boundary

The API owns:

- Authentication and session lifecycle
- Authorisation and RBAC enforcement
- Database access and persistence
- Audit event creation
- Operational event publication
- Execution of authorised operations

Tether and Web Framework must use the API for these operations.

Neither framework may:
- Import API database or service modules.
- Query PostgreSQL directly.
- Handle session tokens independently.
- Bypass API permission checks.
- Write audit records directly.
- Execute privileged operations outside authorised API routes.

## 4. Authentication

Authentication uses same-origin browser requests.

Login:
- `POST /auth/login`
- Request: `LoginRequest`
- Response: `LoginResponse`

Current session:
- `GET /auth/me`
- Response: `AuthMeResponse`

Logout:
- `POST /auth/logout`
- Response: `LogoutResponse`

The session token is held in an HTTP-only cookie.
It must never be exposed to browser JavaScript or stored by either framework.

Login returns the authenticated user and expiry information, not the session token.

## 5. Authorisation and RBAC

Permission actions are:

- `read`
- `write`
- `execute`

The API enforces permissions on protected operations.

Relevant routes:

| Method | Endpoint | Permission |
|---|---|---|
| GET | `/roles` | `roles:read` |
| POST | `/roles` | `roles:write` |
| PUT | `/roles/:roleId` | `roles:write` |
| DELETE | `/roles/:roleId` | `roles:write` |
| GET | `/roles/:roleId/permissions` | `roles:read` |
| PUT | `/roles/:roleId/permissions` | `roles:write` |
| DELETE | `/roles/:roleId/permissions` | `roles:write` |
| GET | `/users/:userId/roles` | `roles:read` |
| PUT | `/users/:userId/roles/:roleId` | `roles:write` |
| DELETE | `/users/:userId/roles/:roleId` | `roles:write` |

Access is default-deny.
There is no wildcard permission or implicit superuser bypass.

## 6. Audit

Audit records are created by the API.

Consumers may retrieve audit events through:

`GET /admin/audit`

The response uses `auditEventsResponseSchema`.

Frameworks must not modify or fabricate audit history.

Mutating operations must remain auditable.

## 7. Infrastructure and Alerts

Infrastructure status:

`GET /admin/infrastructure`

Response: `infrastructureStatusSchema`.

Operational alerts:

`GET /admin/alerts`

Response: `operationalAlertsResponseSchema`.

Alert ingestion:

`POST /internal/alerts`

This is an authenticated machine-to-machine Alertmanager endpoint.
It is not a browser-facing framework endpoint.

## 8. Realtime Events

Operational events use `operationalEventSchema`.

NATS publication is owned by the API.

Authenticated WebSocket clients receive operational events through
the API's realtime interface.

Consumers must validate received event payloads against the shared
event contract before relying on them.

The API remains responsible for authentication and permission checks
on realtime connections.

## 9. Browser and Origin Security

Browser integration is same-origin only.

Cross-origin CORS access is intentionally disabled.

Unsafe browser requests must satisfy the API's origin and
fetch-metadata checks.

Requests from non-browser clients remain subject to their applicable
authentication and security requirements.

Frameworks must not introduce a separate cross-origin access path.

## 10. Health and Readiness

`GET /health` returns:

`{ status: "ok", service: "deck-api" }`

`GET /ready` returns:

`{ status: "ready", service: "deck-api" }`

or HTTP 503 with:

`{ status: "unavailable", service: "deck-api" }`

Readiness checks PostgreSQL and, when required, NATS connectivity.

These endpoints are operational probes, not framework business APIs.

## 11. Error Handling

The global API error response uses `apiErrorResponseSchema`:

- `INTERNAL_SERVER_ERROR`
- `RATE_LIMITED`
- `INVALID_REQUEST`

The response includes a message and request ID.

Some route-specific errors retain their existing `{ error: string }`
response format. Consumers must handle documented endpoint-specific
responses and must not assume every error has the global error shape.

## 12. Build and Verification

From the repository root:

`npm run build`

The root build compiles:

1. `@deck/config`
2. `@deck/contracts`
3. `@deck/api`

The shared contracts package must be built before API compilation.

## 13. Integration Rules

Before implementing Tether or Web Framework:

1. Import shared types and schemas from `@deck/contracts`.
2. Use the API as the only infrastructure and persistence boundary.
3. Preserve same-origin browser security.
4. Respect API-enforced RBAC.
5. Validate external and realtime payloads.
6. Preserve auditability of mutations.
7. Do not duplicate authentication or authorisation logic.
8. Do not introduce undocumented API dependencies.

Changes to shared contracts must be reflected in the API and
all consuming frameworks.

## 14. Gate B Acceptance

Gate B is ready for sign-off when:

- Shared contracts compile.
- API uses shared contracts for relevant requests and responses.
- Regression tests pass.
- Workspace build succeeds.
- Authentication, RBAC, audit and realtime boundaries are documented.
- Framework integration rules are explicit.
- No framework depends on API internals.

This document is the integration baseline for Tether and Web Framework.