import { eq } from "drizzle-orm";
import { auth } from "../auth.js";
import { getConfig } from "../config.js";
import { db, sqlClient } from "../db/client.js";
import { user } from "../models/schema.js";
import { testResidentEmails } from "./test-resident-emails.js";

const config = getConfig();

async function ensureResident(name: string, email: string, password: string) {
  const [existing] = await db.select().from(user).where(eq(user.email, email)).limit(1);
  if (existing) {
    if (existing.deletedAt) throw new Error(`Cannot seed deleted account ${email}.`);
    if (existing.role !== "RESIDENT") {
      throw new Error(`${email} already exists with role ${existing.role}; refusing to change it to RESIDENT.`);
    }
    return "already exists" as const;
  }

  await auth.api.signUpEmail({
    body: { name, email, password },
    headers: new Headers({ origin: config.FRONTEND_ORIGINS[0]! }),
  });
  return "created" as const;
}

async function main() {
  if (config.NODE_ENV !== "development") {
    throw new Error("Test residents can only be seeded when NODE_ENV=development.");
  }

  const baseEmail = process.env.TEST_RESIDENT_EMAIL ?? "resident.test@example.com";
  const password = process.env.TEST_RESIDENT_PASSWORD ?? "ResidentTest123!";
  const count = Number(process.env.TEST_RESIDENT_COUNT ?? 20);
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(baseEmail)) throw new Error("TEST_RESIDENT_EMAIL must be a valid email address.");
  if (password.length < 6) throw new Error("TEST_RESIDENT_PASSWORD must be at least 6 characters.");
  if (!Number.isInteger(count) || count < 1 || count > 100) throw new Error("TEST_RESIDENT_COUNT must be an integer from 1 to 100.");

  let created = 0;
  const emails = testResidentEmails(baseEmail, count);
  for (let index = 0; index < emails.length; index++) {
    const email = emails[index]!;
    const name = index === 0 ? "Test Resident" : `Test Resident ${String(index + 1).padStart(2, "0")}`;
    const result = await ensureResident(name, email, password);
    if (result === "created") created++;
    console.info(`${email}: ${result}`);
  }
  console.info(`Seeded ${created} new resident account(s); ${count} test residents are configured.`);
  console.info(`New accounts use TEST_RESIDENT_PASSWORD (default: ResidentTest123!). Existing passwords are unchanged.`);
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Test-resident seeding failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
