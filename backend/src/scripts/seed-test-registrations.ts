import { and, eq, inArray, isNull } from "drizzle-orm";
import { getConfig } from "../config.js";
import { db, sqlClient } from "../db/client.js";
import { currentCycle, registerForCurrentCycle, transitionCycle } from "../models/raffle.model.js";
import { user } from "../models/schema.js";
import { testResidentEmails } from "./test-resident-emails.js";

const config = getConfig();

async function main() {
  if (config.NODE_ENV !== "development") {
    throw new Error("Test registrations can only be seeded when NODE_ENV=development.");
  }

  const count = Number(process.env.TEST_RESIDENT_COUNT ?? 20);
  const emails = testResidentEmails(process.env.TEST_RESIDENT_EMAIL ?? "resident.test@example.com", count);
  if (!Number.isInteger(count) || count < 1 || count > 100) {
    throw new Error("TEST_RESIDENT_COUNT must be an integer from 1 to 100.");
  }
  const residents = await db.select({ id: user.id, email: user.email }).from(user).where(and(
    inArray(user.email, emails),
    eq(user.role, "RESIDENT"),
    isNull(user.deletedAt),
  ));
  if (residents.length !== emails.length) {
    const found = new Set(residents.map((resident) => resident.email));
    const missing = emails.filter((email) => !found.has(email));
    throw new Error(`Missing ${missing.length} test resident(s). Run npm run seed:test-residents first.`);
  }

  let cycle = await currentCycle();
  if (!cycle) throw new Error("Could not provision the current raffle cycle.");
  if (cycle.state === "scheduled" || cycle.state === "registration_closed") {
    const adminEmail = (process.env.TEST_ADMIN_EMAIL ?? "admin.test@example.com").toLowerCase();
    const [admin] = await db.select({ id: user.id }).from(user).where(and(
      eq(user.email, adminEmail), eq(user.role, "ADMIN"), isNull(user.deletedAt),
    )).limit(1);
    if (!admin) throw new Error(`No active test admin found at ${adminEmail}. Run npm run seed:test-users first.`);
    const action = cycle.state === "scheduled" ? "start" : "reopen";
    const transition = await transitionCycle(cycle.id, admin.id, action, "Opened for development test registrations.");
    if (transition !== "updated") throw new Error(`Could not open ${cycle.cycle} for registration (${transition}).`);
    cycle = await currentCycle();
    if (!cycle) throw new Error("Current raffle cycle disappeared after opening registration.");
  }
  if (cycle.state !== "registration_open") {
    throw new Error(`${cycle.cycle} is ${cycle.state}; it cannot accept test registrations.`);
  }

  for (const resident of residents) {
    const result = await registerForCurrentCycle(resident.id);
    if (result.kind !== "registered") {
      throw new Error(`Could not register ${resident.id} for the current cycle (${result.kind}).`);
    }
  }
  cycle = await currentCycle();
  console.info(`Registered ${residents.length} test residents for ${cycle?.cycle ?? "the current cycle"}.`);
  console.info("Run npm run test:advance-quarter to simulate the deadline and move to the next quarter.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Test registration seeding failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
