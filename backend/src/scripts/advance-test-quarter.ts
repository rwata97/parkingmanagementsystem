import { writeFileSync } from "node:fs";
import { getConfig } from "../config.js";
import { runCycleSchedulerPass, upcomingQuarter } from "../models/raffle.model.js";
import { TEST_CLOCK_FILE, raffleNow } from "../services/raffle-clock.js";
import { sqlClient } from "../db/client.js";

const config = getConfig();

try {
  if (config.NODE_ENV !== "development") {
    throw new Error("Quarter advancement is only available when NODE_ENV=development.");
  }

  const from = raffleNow();
  const closingBoundary = upcomingQuarter(from).registrationClosesAt;
  const simulatedNow = new Date(closingBoundary.getTime() + 1);
  const offsetMs = simulatedNow.getTime() - Date.now();
  await runCycleSchedulerPass(simulatedNow);
  writeFileSync(TEST_CLOCK_FILE, `${JSON.stringify({ offsetMs }, null, 2)}\n`, { mode: 0o600 });

  const oldCycle = upcomingQuarter(from).targetQuarter;
  const newCycle = upcomingQuarter(simulatedNow).targetQuarter;
  console.info(`Advanced the development raffle clock from ${from.toISOString()} to ${simulatedNow.toISOString()}.`);
  console.info(`${oldCycle} reached its deadline; ${newCycle} is now the current cycle.`);
  console.info(`Clock override stored in ${TEST_CLOCK_FILE}. Run npm run test:reset-clock to return to system time.`);
} catch (error) {
  console.error(error instanceof Error ? error.message : "Quarter advancement failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
