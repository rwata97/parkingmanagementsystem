import { toNodeHandler } from "better-auth/node";
import { auth } from "./auth.js";
import { createApp } from "./app.js";
import { getConfig } from "./config.js";
import { createAccountController, type AccountAuthApi } from "./controllers/account.controller.js";
import { sqlClient } from "./db/client.js";
import { checkDatabase } from "./models/health.model.js";
import { createRaffleController, type RaffleAuthApi } from "./controllers/raffle.controller.js";
import { startCycleScheduler } from "./services/cycle-scheduler.js";

const config = getConfig();
const app = createApp({
  config,
  checkDatabase,
  authHandler: toNodeHandler(auth),
  additionalRouting: {
    api: { v1: {
      account: createAccountController(auth.api as unknown as AccountAuthApi, config),
      ...createRaffleController(auth.api as unknown as RaffleAuthApi, config),
    } },
  },
});

const stopCycleScheduler = startCycleScheduler();

const server = app.listen(config.PORT, () => {
  console.info(`Parking management API listening on port ${config.PORT}`);
});

async function shutdown(signal: string) {
  console.info(`Received ${signal}; shutting down.`);
  stopCycleScheduler();
  server.close(async () => {
    await sqlClient.end({ timeout: 5 });
    process.exit(0);
  });
}

process.on("SIGINT", () => void shutdown("SIGINT"));
process.on("SIGTERM", () => void shutdown("SIGTERM"));
