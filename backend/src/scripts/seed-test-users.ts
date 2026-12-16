import { eq } from "drizzle-orm";
import { auth } from "../auth.js";
import { getConfig } from "../config.js";
import { db, sqlClient } from "../db/client.js";
import { promoteAccountByEmail } from "../models/account.model.js";
import { user } from "../models/schema.js";

const config = getConfig();

type SeedUser = { name: string; email: string; password: string };

async function ensureAccount(seed: SeedUser, requiredRole: "ADMIN" | "RESIDENT") {
  const [existing] = await db.select().from(user).where(eq(user.email, seed.email)).limit(1);
  if (existing) {
    if (existing.deletedAt) throw new Error(`Cannot seed deleted account ${seed.email}.`);
    if (requiredRole === "RESIDENT" && existing.role !== "RESIDENT") {
      throw new Error(`${seed.email} already exists with role ${existing.role}; refusing to change it to RESIDENT.`);
    }
    return "already exists" as const;
  }

  await auth.api.signUpEmail({
    body: { name: seed.name, email: seed.email, password: seed.password },
    headers: new Headers({ origin: config.FRONTEND_ORIGINS[0]! }),
  });
  return "created" as const;
}

async function main() {
  if (config.NODE_ENV !== "development") {
    throw new Error("Test users can only be seeded when NODE_ENV=development.");
  }

  const resident: SeedUser = {
    name: "Test Resident",
    email: process.env.TEST_RESIDENT_EMAIL ?? "resident.test@example.com",
    password: process.env.TEST_RESIDENT_PASSWORD ?? "ResidentTest123!",
  };
  const admin: SeedUser = {
    name: "Test Admin",
    email: process.env.TEST_ADMIN_EMAIL ?? "admin.test@example.com",
    password: process.env.TEST_ADMIN_PASSWORD ?? "AdminTest123!",
  };

  for (const seed of [resident, admin]) {
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(seed.email)) {
      throw new Error(`Invalid test account email: ${seed.email}`);
    }
    if (seed.password.length < 6) {
      throw new Error(`The test password for ${seed.email} must be at least 6 characters.`);
    }
  }
  if (resident.email.toLowerCase() === admin.email.toLowerCase()) {
    throw new Error("Resident and admin test users must use different email addresses.");
  }

  const residentResult = await ensureAccount(resident, "RESIDENT");
  const adminResult = await ensureAccount(admin, "ADMIN");
  const promotionResult = await promoteAccountByEmail(admin.email.toLowerCase());

  console.info(`Resident ${resident.email}: ${residentResult} (RESIDENT).`);
  console.info(`Admin ${admin.email}: ${adminResult} (${promotionResult === "promoted" ? "promoted to ADMIN" : "already ADMIN"}).`);
  console.info("Existing account passwords are left unchanged; use the configured passwords for newly created accounts.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Test-user seeding failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
