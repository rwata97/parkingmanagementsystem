import { runCycleSchedulerPass } from "../models/raffle.model.js";

export const CYCLE_SCHEDULER_INTERVAL_MS = 60_000;

export function startCycleScheduler(intervalMs = CYCLE_SCHEDULER_INTERVAL_MS) {
  let running = false;
  const runPass = async () => {
    if (running) return;
    running = true;
    try {
      await runCycleSchedulerPass();
    } catch (error) {
      console.error("Cycle scheduler pass failed", error instanceof Error ? error.message : "Unknown error");
    } finally {
      running = false;
    }
  };

  void runPass();
  const timer = setInterval(() => void runPass(), intervalMs);
  timer.unref();
  return () => clearInterval(timer);
}
