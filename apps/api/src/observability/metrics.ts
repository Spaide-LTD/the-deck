import {
  collectDefaultMetrics,
  Counter,
  Gauge,
  Histogram,
  Registry,
} from "@prometheus-io/client";
import { pool } from "../database/pool.js";
import { getNatsHealth } from "../messaging/nats.js";

const startedAt = Date.now();
let activeRequests = 0;
let completedRequests = 0;
let failedRequests = 0;
let activeWebSocketConnections = 0;

export const metricsRegistry = new Registry();
collectDefaultMetrics({ register: metricsRegistry });

const httpRequests = new Counter({
  name: "deck_http_requests_total",
  help: "Completed HTTP requests.",
  labelNames: ["method", "route", "status"] as const,
  registers: [metricsRegistry],
});

const httpDuration = new Histogram({
  name: "deck_http_request_duration_seconds",
  help: "HTTP request duration in seconds.",
  labelNames: ["method", "route", "status"] as const,
  buckets: [0.005, 0.01, 0.025, 0.05, 0.1, 0.25, 0.5, 1, 2.5, 5],
  registers: [metricsRegistry],
});

new Gauge({
  name: "deck_http_requests_active",
  help: "HTTP requests currently being handled.",
  collect() {
    this.set(activeRequests);
  },
  registers: [metricsRegistry],
});

new Gauge({
  name: "deck_websocket_connections_active",
  help: "Authenticated event WebSocket connections currently active.",
  collect() {
    this.set(activeWebSocketConnections);
  },
  registers: [metricsRegistry],
});

new Gauge({
  name: "deck_nats_connected",
  help: "Whether the API has an active NATS connection.",
  collect() {
    this.set(getNatsHealth() === "connected" ? 1 : 0);
  },
  registers: [metricsRegistry],
});

new Gauge({
  name: "deck_postgres_pool_connections",
  help: "PostgreSQL pool connection counts by state.",
  labelNames: ["state"] as const,
  collect() {
    this.set({ state: "total" }, pool.totalCount);
    this.set({ state: "idle" }, pool.idleCount);
    this.set({ state: "waiting" }, pool.waitingCount);
  },
  registers: [metricsRegistry],
});

new Gauge({
  name: "deck_process_uptime_seconds",
  help: "API process uptime in seconds.",
  collect() {
    this.set(Math.floor((Date.now() - startedAt) / 1000));
  },
  registers: [metricsRegistry],
});

export function openedWebSocket(): void {
  activeWebSocketConnections += 1;
}

export function closedWebSocket(): void {
  activeWebSocketConnections = Math.max(0, activeWebSocketConnections - 1);
}

export function startRequest(): void {
  activeRequests += 1;
}

export function recordCompletedRequest(
  method: string,
  route: string,
  statusCode: number,
  durationMs: number
): void {
  activeRequests = Math.max(0, activeRequests - 1);
  completedRequests += 1;

  if (statusCode >= 500) {
    failedRequests += 1;
  }

  const labels = {
    method: method.slice(0, 10),
    route: route.slice(0, 200),
    status: String(statusCode),
  };
  httpRequests.inc(labels);
  httpDuration.observe(labels, Math.max(0, durationMs) / 1000);
}

export function getOperationalMetrics() {
  const natsStatus = getNatsHealth();
  return {
    observedAt: new Date().toISOString(),
    api: {
      status: "running",
      uptimeSeconds: Math.floor((Date.now() - startedAt) / 1000),
      nodeVersion: process.version,
      memoryUsageBytes: process.memoryUsage(),
      activeRequests,
      completedRequests,
      failedRequests,
    },
    database: {
      status: "configured",
      pool: {
        total: pool.totalCount,
        idle: pool.idleCount,
        waiting: pool.waitingCount,
      },
    },
    nats: {
      status: natsStatus,
      connected: natsStatus === "connected",
    },
    websocket: {
      status: "enabled",
      activeConnections: activeWebSocketConnections,
    },
  };
}
