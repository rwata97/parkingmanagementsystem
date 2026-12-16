import "dotenv/config";
import { z } from "zod";

const envSchema = z.object({
  NODE_ENV: z.enum(["development", "test", "production"]).default("development"),
  PORT: z.coerce.number().int().min(1).max(65535).default(4000),
  DATABASE_URL: z.string().url(),
  BETTER_AUTH_SECRET: z.string().min(32),
  BETTER_AUTH_URL: z.string().url().default("http://localhost:4000"),
  FRONTEND_ORIGINS: z.string().default("http://localhost:5173").transform((value, context) => {
    const origins = value.split(",").map((origin) => origin.trim()).filter(Boolean);
    if (!origins.length || origins.some((origin) => {
      try {
        const parsed = new URL(origin);
        return !["http:", "https:"].includes(parsed.protocol) || parsed.origin !== origin;
      } catch {
        return true;
      }
    })) {
      context.addIssue({ code: "custom", message: "FRONTEND_ORIGINS must be a comma-separated list of HTTP(S) origins without paths." });
      return z.NEVER;
    }
    return [...new Set(origins)];
  }),
});

export type AppConfig = z.infer<typeof envSchema>;

export function isAllowedFrontendOrigin(origins: readonly string[], origin: string | undefined): boolean {
  return origin !== undefined && origins.includes(origin);
}

export function getConfig(source: NodeJS.ProcessEnv = process.env): AppConfig {
  return envSchema.parse(source);
}
