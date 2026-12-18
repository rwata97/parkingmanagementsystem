import { betterAuth } from "better-auth";
import { APIError } from "better-auth/api";
import { drizzleAdapter } from "@better-auth/drizzle-adapter";
import { eq } from "drizzle-orm";
import { getConfig } from "./config.js";
import { db } from "./db/client.js";
import { authSchema } from "./models/schema.js";

const config = getConfig();

export const auth = betterAuth({
  appName: "Community Parking Management System",
  baseURL: config.BETTER_AUTH_URL,
  basePath: "/api/v1/auth",
  secret: config.BETTER_AUTH_SECRET,
  trustedOrigins: config.FRONTEND_ORIGINS,
  database: drizzleAdapter(db, {
    provider: "pg",
    schema: authSchema,
  }),
  emailAndPassword: {
    enabled: true,
    requireEmailVerification: false,
    minPasswordLength: 6,
  },
  user: {
    additionalFields: {
      role: {
        type: "string",
        required: false,
        defaultValue: "RESIDENT",
        input: false,
      },
      deletedAt: {
        type: "date",
        required: false,
        input: false,
      },
    },
  },
  databaseHooks: {
    session: {
      create: {
        before: async (newSession) => {
          const [record] = await db
            .select({ deletedAt: authSchema.user.deletedAt })
            .from(authSchema.user)
            .where(eq(authSchema.user.id, newSession.userId))
            .limit(1);
          if (record?.deletedAt) {
            throw APIError.from("UNAUTHORIZED", {
              message: "Invalid email or password",
              code: "INVALID_EMAIL_OR_PASSWORD",
            });
          }
        },
      },
    },
  },
  advanced: {
    useSecureCookies: config.NODE_ENV === "production",
    cookies: {
      session_token: {
        attributes: {
          sameSite: "none",
          secure: true,
        },
      },
    },
  },
  onAPIError: {
    onError: (error) => {
      // Do not log request bodies or credentials; this is the only auth error hook
      // exposed by Better Auth and is useful for a future structured logger.
      if (config.NODE_ENV !== "test") {
        console.error("Better Auth request failed", error instanceof Error ? error.message : "Unknown error");
      }
    },
  },
});
