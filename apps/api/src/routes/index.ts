import type { FastifyInstance } from "fastify";
import { registerHealthRoutes } from "./health.js";
import { registerAuthRoutes } from "./auth.js";
import { registerRoleRoutes } from "./roles.js";
import { registerPermissionRoutes } from "./permissions.js";
import { registerUserRoleRoutes } from "./user-roles.js";
import { registerInfrastructureRoutes } from "./infrastructure.js";
import { registerAuditRoutes } from "./audit.js";
import { registerAdminPanelRoute } from "./admin-panel.js";
import { registerWebSocketRoutes } from "./websocket.js";
import { registerAlertRoutes } from "./alerts.js";

export async function registerRoutes(
  server: FastifyInstance
): Promise<void> {
  await registerHealthRoutes(server);
  await registerAuthRoutes(server);
  await registerRoleRoutes(server);
  await registerPermissionRoutes(server);
  await registerUserRoleRoutes(server);
  await registerInfrastructureRoutes(server);
  await registerAuditRoutes(server);
  await registerAdminPanelRoute(server);
  await registerWebSocketRoutes(server);
  await registerAlertRoutes(server);
}