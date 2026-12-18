import { and, eq, isNull, sql } from "drizzle-orm";
import { getConfig } from "../config.js";
import { user } from "../models/schema.js";
import {
  bootstrapInitialAdmin,
  parseBootstrapArguments,
  readHiddenPassword,
} from "./admin-bootstrap.js";

async function main() {
  const arguments_ = parseBootstrapArguments(process.argv.slice(2));
  const config = getConfig();
  if (config.NODE_ENV !== "production") {
    throw new Error("Admin bootstrap is permitted only when NODE_ENV=production.");
  }
  const password = await readHiddenPassword();

  const [{ auth }, { db, sqlClient }, { promoteAccountByEmail }] = await Promise.all([
    import("../auth.js"),
    import("../db/client.js"),
    import("../models/account.model.js"),
  ]);

  try {
    await bootstrapInitialAdmin({
      nodeEnv: config.NODE_ENV,
      ...arguments_,
      password,
      frontendOrigins: config.FRONTEND_ORIGINS,
      findAccount: async (email) => {
        const [record] = await db.select({ id: user.id }).from(user)
          .where(sql`lower(${user.email}) = ${email}`).limit(1);
        return record;
      },
      findActiveAdmin: async () => {
        const [record] = await db.select({ id: user.id }).from(user)
          .where(and(eq(user.role, "ADMIN"), isNull(user.deletedAt))).limit(1);
        return Boolean(record);
      },
      signUp: async ({ email, name, password: signupPassword, origin }) => {
        await auth.api.signUpEmail({
          body: { name, email, password: signupPassword },
          headers: new Headers({ origin }),
        });
      },
      promote: promoteAccountByEmail,
      verifyAccount: async (email) => {
        const [record] = await db.select({ role: user.role, deletedAt: user.deletedAt }).from(user)
          .where(sql`lower(${user.email}) = ${email}`).limit(1);
        return record;
      },
    });
    console.info(`Initial admin ${arguments_.email} was created and verified.`);
  } finally {
    await sqlClient.end({ timeout: 2 });
  }
}

try {
  await main();
} catch (error) {
  const message = error instanceof Error && /^(Usage:|Admin bootstrap|An account|An active admin|A valid|An admin|The admin|FRONTEND_ORIGINS|Better Auth account|The account)/.test(error.message)
    ? error.message
    : "Admin bootstrap failed. Review the production configuration and account state without printing secrets.";
  console.error(message);
  process.exitCode = 1;
}
