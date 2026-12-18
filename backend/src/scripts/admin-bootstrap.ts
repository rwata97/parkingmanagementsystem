export const PRODUCTION_BOOTSTRAP_CONFIRMATION = "--confirm-production-admin-bootstrap";

export type BootstrapArguments = { email: string; name: string };

export function parseBootstrapArguments(args: string[]): BootstrapArguments {
  let confirmationSeen = false;
  let email: string | undefined;
  let name: string | undefined;
  for (let index = 0; index < args.length; index += 1) {
    const argument = args[index];
    if (argument === PRODUCTION_BOOTSTRAP_CONFIRMATION && !confirmationSeen) {
      confirmationSeen = true;
    } else if (argument === "--email" && email === undefined && args[index + 1]) {
      email = args[++index]!.trim().toLowerCase();
    } else if (argument === "--name" && name === undefined && args[index + 1]) {
      name = args[++index]!.trim();
    } else {
      throw new Error("Usage: npm run admin:bootstrap -- --confirm-production-admin-bootstrap --email <email> --name <name>");
    }
  }
  if (!confirmationSeen || !email || !name || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
    throw new Error("Usage: npm run admin:bootstrap -- --confirm-production-admin-bootstrap --email <email> --name <name>");
  }
  return { email, name };
}

export type BootstrapAdminDependencies = {
  nodeEnv: string;
  email: string;
  name: string;
  password: string;
  frontendOrigins: readonly string[];
  findAccount: (email: string) => Promise<{ id: string } | undefined>;
  findActiveAdmin: () => Promise<boolean>;
  signUp: (input: { email: string; name: string; password: string; origin: string }) => Promise<void>;
  promote: (email: string) => Promise<unknown>;
  verifyAccount: (email: string) => Promise<{ role: string; deletedAt: Date | null } | undefined>;
};

export async function bootstrapInitialAdmin(dependencies: BootstrapAdminDependencies): Promise<void> {
  const { nodeEnv, email, name, password, frontendOrigins } = dependencies;
  if (nodeEnv !== "production") throw new Error("Admin bootstrap is permitted only when NODE_ENV=production.");
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email !== email.toLowerCase()) {
    throw new Error("A valid lowercase admin email is required.");
  }
  if (!name.trim()) throw new Error("An admin name is required.");
  if (password.length < 6) throw new Error("The admin password must be at least 6 characters.");
  const origin = frontendOrigins[0];
  if (!origin) throw new Error("FRONTEND_ORIGINS must contain an allowed origin for Better Auth signup.");

  if (await dependencies.findAccount(email)) throw new Error("An account with that email already exists; bootstrap will not overwrite accounts.");
  if (await dependencies.findActiveAdmin()) throw new Error("An active admin already exists; initial admin bootstrap is disabled.");

  try {
    await dependencies.signUp({ email, name: name.trim(), password, origin });
  } catch {
    throw new Error("Better Auth account creation failed. No credentials were logged; check the account and retry only after verifying its state.");
  }

  try {
    await dependencies.promote(email);
  } catch {
    throw new Error(`The account was created but promotion failed. Verify ${email}, then use the existing admin:promote command if appropriate.`);
  }

  let account: { role: string; deletedAt: Date | null } | undefined;
  try {
    account = await dependencies.verifyAccount(email);
  } catch {
    throw new Error(`The account was created and promoted, but verification failed. Verify ${email} before proceeding.`);
  }
  if (!account || account.role !== "ADMIN" || account.deletedAt !== null) {
    throw new Error(`The account was created but did not verify as an active ADMIN. Verify ${email} before proceeding.`);
  }
}

export function assertInteractiveTerminal(input: Pick<NodeJS.ReadStream, "isTTY" | "setRawMode">): asserts input is NodeJS.ReadStream {
  if (!input.isTTY || typeof input.setRawMode !== "function") {
    throw new Error("Admin bootstrap requires an interactive terminal for the hidden password prompt.");
  }
}

export async function readHiddenPassword(
  input: NodeJS.ReadStream = process.stdin,
  output: Pick<NodeJS.WriteStream, "write"> = process.stderr,
): Promise<string> {
  assertInteractiveTerminal(input);
  output.write("Admin password (hidden): ");
  input.setRawMode(true);
  input.resume();

  return new Promise((resolve, reject) => {
    let password = "";
    const cleanup = () => {
      input.off("data", onData);
      input.setRawMode(false);
      input.pause();
      output.write("\n");
    };
    const onData = (chunk: Buffer | string) => {
      const value = typeof chunk === "string" ? chunk : chunk.toString("utf8");
      for (const character of value) {
        if (character === "\u0003" || character === "\u0004") {
          cleanup();
          reject(new Error("Admin bootstrap cancelled."));
          return;
        }
        if (character === "\r" || character === "\n") {
          cleanup();
          resolve(password);
          return;
        }
        if (character === "\u007f" || character === "\b") {
          password = password.slice(0, -1);
        } else if (character >= " " && character !== "\u007f") {
          password += character;
        }
      }
    };
    input.on("data", onData);
  });
}
