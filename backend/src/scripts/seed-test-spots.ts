import { getConfig } from "../config.js";
import { sqlClient } from "../db/client.js";
import { seedAvailableSpots } from "../models/raffle.model.js";

const config = getConfig();
if (config.NODE_ENV !== "development") {
  throw new Error("The A1-D4 test inventory seed is only available in development.");
}

try {
  const inserted = await seedAvailableSpots();
  console.info(`Seeded ${inserted} new available test spots (existing spot statuses were preserved).`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Spot seeding failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
