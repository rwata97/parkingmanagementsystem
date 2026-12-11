import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { getConfig } from "../config.js";

export const TEST_CLOCK_FILE = resolve(process.cwd(), ".raffle-test-clock.json");

/** Uses a persistent, development-only offset so a running backend can simulate quarter boundaries. */
export function raffleNow(wallClock = Date.now()): Date {
  if (getConfig().NODE_ENV !== "development") return new Date(wallClock);
  const fixedTestTime = process.env.RAFFLE_TEST_NOW;
  if (fixedTestTime) {
    const timestamp = Date.parse(fixedTestTime);
    if (!Number.isFinite(timestamp)) throw new Error("RAFFLE_TEST_NOW must be a valid ISO date-time.");
    return new Date(timestamp);
  }
  try {
    const state = JSON.parse(readFileSync(TEST_CLOCK_FILE, "utf8")) as { offsetMs?: unknown };
    if (typeof state.offsetMs === "number" && Number.isFinite(state.offsetMs)) {
      return new Date(wallClock + state.offsetMs);
    }
  } catch {
    // No clock override means use the real system time.
  }
  return new Date(wallClock);
}
