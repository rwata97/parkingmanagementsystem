import { rmSync } from "node:fs";
import { getConfig } from "../config.js";
import { TEST_CLOCK_FILE } from "../services/raffle-clock.js";

if (getConfig().NODE_ENV !== "development") {
  throw new Error("The test clock can only be reset when NODE_ENV=development.");
}

rmSync(TEST_CLOCK_FILE, { force: true });
console.info("Removed the test clock override. The backend will use system time on its next request or scheduler pass.");
