import { promoteAccountByEmail } from "../models/account.model.js";
import { sqlClient } from "../db/client.js";

async function main() {
  const [rawEmail, ...extra] = process.argv.slice(2);
  if (!rawEmail || extra.length || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(rawEmail)) {
    throw new Error("Usage: npm run admin:promote -- <existing-account-email>");
  }
  const result = await promoteAccountByEmail(rawEmail.trim().toLowerCase());
  console.info(result === "promoted" ? "Account promoted to ADMIN." : "Account is already ADMIN.");
}

try {
  await main();
} catch (error) {
  console.error(error instanceof Error ? error.message : "Admin promotion failed.");
  process.exitCode = 1;
} finally {
  await sqlClient.end({ timeout: 2 });
}
