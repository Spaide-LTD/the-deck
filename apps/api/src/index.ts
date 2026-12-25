
import { server } from "./server.js";
import { config } from "./config.js";
import { closePool } from "./database/pool.js";
import { closeNats, connectNats } from "./messaging/nats.js";

let shutdownPromise: Promise<void> | undefined;

function shutdown(): Promise<void> {
  if (shutdownPromise) {
    return shutdownPromise;
  }

  shutdownPromise = (async () => {
    let failed = false;

    try {
      await server.close();
    } catch (error) {
      failed = true;
      server.log.error({ err: error }, "Failed to close the API server.");
    }

    try {
      await closePool();
    } catch (error) {
      failed = true;
      server.log.error({ err: error }, "Failed to close the database pool.");
    }

    try {
      await closeNats();
    } catch (error) {
      failed = true;
      server.log.error({ err: error }, "Failed to drain NATS connection.");
    }

    if (failed) {
      process.exitCode = 1;
    }
  })();

  return shutdownPromise;
}

async function start(): Promise<void> {
  try {
    await connectNats();
    await server.listen({
      host: config.API_HOST,
      port: config.API_PORT,
    });

    server.log.info("The Deck API is running.");
  } catch (error) {
    server.log.error({ err: error }, "The Deck API failed to start.");
    process.exitCode = 1;
    await shutdown();
  }
}

process.once("SIGINT", () => {
  void shutdown();
});
process.once("SIGTERM", () => {
  void shutdown();
});

await start();
