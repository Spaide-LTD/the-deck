import type { FastifyInstance } from "fastify";
import type { WebSocket } from "ws";
import { auditContextFromRequest, recordAuditEvent } from "../audit/events.js";
import { requireAuth } from "../auth/require-auth.js";
import { requirePermission } from "../auth/require-permission.js";
import {
  closedWebSocket,
  openedWebSocket,
} from "../observability/metrics.js";
import { getNatsConnection } from "../messaging/nats.js";

export async function registerWebSocketRoutes(
  server: FastifyInstance
): Promise<void> {
  server.get(
    "/ws/events",
    {
      websocket: true,
      preHandler: [
        requireAuth,
        requirePermission("realtime", "read"),
      ],
    },
    async (socket: WebSocket, request) => {
      const actorUserId = request.auth!.userId;
      const nats = getNatsConnection();

      if (!nats) {
        socket.close(1013, "Event service temporarily unavailable.");
        return;
      }

      const subscription = nats.subscribe("deck.events.operational");

      try {
        await recordAuditEvent({
          ...auditContextFromRequest(request, actorUserId),
          action: "realtime.websocket.connect",
          resourceType: "websocket",
          outcome: "success",
        });
      } catch (error) {
        subscription.unsubscribe();
        request.log.error(
          { err: error, requestId: request.id },
          "WebSocket connection audit failed"
        );
        socket.close(1011, "Connection could not be established.");
        return;
      }

      openedWebSocket();
      request.log.info(
        { requestId: request.id },
        "Authenticated WebSocket event stream connected"
      );
      let closed = false;

      const closeSubscription = () => {
        if (closed) {
          return;
        }

        closed = true;
        closedWebSocket();
        subscription.unsubscribe();
        void recordAuditEvent({
          actorUserId,
          action: "realtime.websocket.disconnect",
          resourceType: "websocket",
          outcome: "success",
          requestId: request.id,
          httpMethod: request.method,
          route: request.routeOptions.url ?? "/ws/events",
        }).catch((error: unknown) => {
          request.log.error(
            { err: error, requestId: request.id },
            "WebSocket disconnect audit failed"
          );
        });
      };

      socket.once("close", closeSubscription);
      socket.once("error", (error) => {
        request.log.error(
          { err: error, requestId: request.id },
          "WebSocket connection failed"
        );
        closeSubscription();
      });
      socket.on("message", () => {
        socket.close(1008, "This WebSocket only supports event delivery.");
      });

      void (async () => {
        try {
          for await (const message of subscription) {
            if (socket.readyState !== socket.OPEN) {
              break;
            }

            socket.send(message.string());
          }
        } catch (error) {
          request.log.error(
            { err: error, requestId: request.id },
            "WebSocket event delivery failed"
          );
          if (socket.readyState === socket.OPEN) {
            socket.close(1011, "Event delivery failed.");
          }
        } finally {
          closeSubscription();
        }
      })();
    }
  );
}
