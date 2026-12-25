import { readFile } from "node:fs/promises";
import {
  connect,
  type NatsConnection,
} from "@nats-io/transport-node";
import {
  operationalEventSchema,
  type OperationalEvent,
} from "@deck/contracts";
import { config } from "../config.js";

export type NatsHealth =
  | "not-configured"
  | "connecting"
  | "connected"
  | "reconnecting"
  | "disconnected";

let connection: NatsConnection | undefined;
let health: NatsHealth = config.NATS_URL ? "disconnected" : "not-configured";

export function getNatsHealth(): NatsHealth {
  return health;
}

export async function connectNats(): Promise<void> {
  if (!config.NATS_URL) {
    if (config.NODE_ENV === "production" || config.NATS_REQUIRED) {
      throw new Error("NATS_URL is required when NATS is enabled.");
    }

    health = "not-configured";
    return;
  }

  if (connection && !connection.isClosed()) {
    return;
  }

  health = "connecting";

  let token = config.NATS_AUTH_TOKEN;
  if (config.NATS_AUTH_TOKEN_FILE) {
    token = (await readFile(config.NATS_AUTH_TOKEN_FILE, "utf8")).trim();
  }

  try {
    const connected = await connect({
      servers: config.NATS_URL,
      token,
      name: "the-deck-api",
      timeout: 5_000,
      maxReconnectAttempts: -1,
      reconnectTimeWait: 1_000,
      pingInterval: 10_000,
      maxPingOut: 2,
    });

    connection = connected;
    health = "connected";

    void (async () => {
      for await (const status of connected.status()) {
        if (status.type === "disconnect" || status.type === "reconnecting") {
          health = "reconnecting";
        } else if (status.type === "reconnect") {
          health = "connected";
        } else if (status.type === "close") {
          health = "disconnected";
        }
      }
    })().catch(() => {
      health = "disconnected";
    });

    void connected.closed().then(() => {
      if (connection === connected) {
        health = "disconnected";
      }
    });
  } catch (error) {
    health = "disconnected";
    throw error;
  }
}

export function getNatsConnection(): NatsConnection | undefined {
  return connection && !connection.isClosed() ? connection : undefined;
}

export async function closeNats(): Promise<void> {
  const active = connection;
  connection = undefined;

  if (active && !active.isClosed()) {
    await active.drain();
  }

  health = config.NATS_URL ? "disconnected" : "not-configured";
}

export async function publishOperationalEvent(
  input: Omit<OperationalEvent, "occurredAt">
): Promise<void> {
  const active = getNatsConnection();
  if (!active) {
    throw new Error("NATS is not connected.");
  }

  const event = operationalEventSchema.parse({
    ...input,
    occurredAt: new Date().toISOString(),
  });

  active.publish(
    "deck.events.operational",
    new TextEncoder().encode(JSON.stringify(event))
  );

  await active.flush();
}