import { randomBytes } from "node:crypto";
import type { FastifyInstance } from "fastify";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import { auditContextFromRequest, recordAuditEvent } from "../audit/events.js";

export async function registerAdminPanelRoute(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/admin",
    {
      preHandler: [
        requireAuth,
        requirePermission("infrastructure", "read"),
      ],
    },
    async (request, reply) => {
      await recordAuditEvent({
        ...auditContextFromRequest(request, request.auth!.userId),
        action: "infrastructure.panel.read",
        resourceType: "infrastructure_panel",
        outcome: "success",
      });
      const nonce = randomBytes(18).toString("base64");

      return reply
        .header(
          "content-security-policy",
          `default-src 'none'; script-src 'nonce-${nonce}'; style-src 'nonce-${nonce}'; connect-src 'self'; base-uri 'none'; frame-ancestors 'none'`
        )
        .type("text/html; charset=utf-8")
        .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>The Deck - Infrastructure</title>
  <style nonce="${nonce}">
    body{font:16px system-ui,sans-serif;max-width:960px;margin:2rem auto;padding:0 1rem;color:#17212b}
    section{border:1px solid #ccd4dc;border-radius:8px;padding:1rem;margin:1rem 0}
    dl{display:grid;grid-template-columns:12rem 1fr;gap:.5rem}dt{font-weight:600}
    table{width:100%;border-collapse:collapse}th,td{text-align:left;padding:.5rem;border-bottom:1px solid #ccd4dc}
    pre{white-space:pre-wrap;overflow-wrap:anywhere}
    .status{font-weight:600}
  </style>
</head>
<body>
  <main>
    <h1>Infrastructure administration</h1>
    <p id="page-status" role="status">Loading operational status...</p>
    <section>
      <h2>Services and runtime</h2>
      <dl id="service-status"></dl>
      <h3>Process metrics</h3>
      <pre id="process-metrics"></pre>
    </section>
    <section>
      <h2>Recent audit events</h2>
      <p id="audit-status">Loading audit events...</p>
      <table>
        <thead><tr><th>Time</th><th>Actor</th><th>Action</th><th>Resource</th><th>Outcome</th><th>Request</th></tr></thead>
        <tbody id="audit-events"></tbody>
      </table>
    </section>
    <section>
      <h2>Persistent operational alerts</h2>
      <p id="alerts-status">Loading operational alerts...</p>
      <table>
        <thead><tr><th>Severity</th><th>Status</th><th>Alert</th><th>Summary</th><th>Updated</th></tr></thead>
        <tbody id="operational-alerts"></tbody>
      </table>
    </section>
  </main>
  <script nonce="${nonce}">
    const status = document.querySelector("#page-status");
    const services = document.querySelector("#service-status");
    const metrics = document.querySelector("#process-metrics");
    const auditStatus = document.querySelector("#audit-status");
    const events = document.querySelector("#audit-events");
    const alertsStatus = document.querySelector("#alerts-status");
    const alerts = document.querySelector("#operational-alerts");
    const addRow = (key, value) => {
      const name = document.createElement("dt");
      const state = document.createElement("dd");
      name.textContent = key;
      state.textContent = value;
      state.className = "status";
      services.append(name, state);
    };
    const loadInfrastructure = async () => {
      const response = await fetch("/admin/infrastructure");
      if (!response.ok) throw new Error("Operational status is unavailable.");
      const data = await response.json();
      addRow("API", data.api.status);
      addRow("PostgreSQL", data.database.status);
      addRow("NATS", data.nats.status);
      addRow("WebSocket", data.websocket.status);
      metrics.textContent = JSON.stringify({
        uptimeSeconds: data.api.uptimeSeconds,
        nodeVersion: data.api.nodeVersion,
        memoryUsageBytes: data.api.memoryUsageBytes,
        activeRequests: data.api.activeRequests,
        completedRequests: data.api.completedRequests,
        failedRequests: data.api.failedRequests,
        databasePool: data.database.pool
      }, null, 2);
      status.textContent = "Operational status updated.";
    };
    const loadAudit = async () => {
      const response = await fetch("/admin/audit?limit=20");
      if (response.status === 403) {
        auditStatus.textContent = "Audit browsing requires audit:read permission.";
        return;
      }
      if (!response.ok) throw new Error("Audit events are unavailable.");
      const rows = await response.json();
      for (const event of rows) {
        const row = document.createElement("tr");
        for (const value of [
          event.occurredAt,
          event.actorUserId ?? "System",
          event.action,
          event.resourceType + (event.resourceId ? " / " + event.resourceId : ""),
          event.outcome,
          event.requestId
        ]) {
          const cell = document.createElement("td");
          cell.textContent = String(value);
          row.append(cell);
        }
        events.append(row);
      }
      auditStatus.textContent = rows.length ? "" : "No audit events recorded.";
    };
    const loadAlerts = async () => {
      const response = await fetch("/admin/alerts?limit=20");
      if (!response.ok) throw new Error("Operational alerts are unavailable.");
      const rows = await response.json();
      for (const alert of rows) {
        const row = document.createElement("tr");
        for (const value of [
          alert.severity,
          alert.status,
          alert.alertName,
          alert.summary,
          alert.updatedAt
        ]) {
          const cell = document.createElement("td");
          cell.textContent = String(value);
          row.append(cell);
        }
        alerts.append(row);
      }
      alertsStatus.textContent = rows.length ? "" : "No alerts recorded.";
    };
    Promise.all([loadInfrastructure(), loadAudit(), loadAlerts()]).catch(() => {
      status.textContent = "Some infrastructure information could not be loaded.";
      auditStatus.textContent = "Audit events could not be loaded.";
      alertsStatus.textContent = "Operational alerts could not be loaded.";
    });
  </script>
</body>
</html>`);
    }
  );
}
