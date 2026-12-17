import assert from "node:assert/strict";
import { test } from "node:test";
import {
  assertInteractiveTerminal,
  bootstrapInitialAdmin,
  parseBootstrapArguments,
  PRODUCTION_BOOTSTRAP_CONFIRMATION,
  type BootstrapAdminDependencies,
} from "./scripts/admin-bootstrap.js";

const email = "first.admin@example.com";
const password = "never-log-this-password";

function dependencies(overrides: Partial<BootstrapAdminDependencies> = {}): BootstrapAdminDependencies {
  return {
    nodeEnv: "production",
    email,
    name: "First Admin",
    password,
    frontendOrigins: ["https://parkingmanagementsystem.amplify.app"],
    findAccount: async () => undefined,
    findActiveAdmin: async () => false,
    signUp: async () => undefined,
    promote: async () => "promoted",
    verifyAccount: async () => ({ role: "ADMIN", deletedAt: null }),
    ...overrides,
  };
}

test("bootstrap arguments require explicit confirmation and do not accept a password argument", () => {
  assert.deepEqual(parseBootstrapArguments([
    PRODUCTION_BOOTSTRAP_CONFIRMATION,
    "--email", "FIRST.ADMIN@example.com",
    "--name", "First Admin",
  ]), { email, name: "First Admin" });
  assert.throws(() => parseBootstrapArguments(["--email", email, "--name", "First Admin"]), /Usage:/);
  assert.throws(() => parseBootstrapArguments([
    PRODUCTION_BOOTSTRAP_CONFIRMATION, "--email", email, "--name", "First Admin", "--password", password,
  ]), /Usage:/);
});

test("bootstrap requires production and an interactive terminal", async () => {
  await assert.rejects(() => bootstrapInitialAdmin(dependencies({ nodeEnv: "development" })), /only when NODE_ENV=production/);
  assert.throws(() => assertInteractiveTerminal({
    isTTY: false,
    setRawMode: (() => undefined) as unknown as NodeJS.ReadStream["setRawMode"],
  }), /interactive terminal/);
});

test("bootstrap creates through Better Auth, promotes, and verifies the active admin", async () => {
  const calls: string[] = [];
  await bootstrapInitialAdmin(dependencies({
    signUp: async (input) => {
      assert.equal(input.email, email);
      assert.equal(input.name, "First Admin");
      assert.equal(input.password, password);
      assert.equal(input.origin, "https://parkingmanagementsystem.amplify.app");
      calls.push("signup");
    },
    promote: async (target) => {
      assert.equal(target, email);
      calls.push("promote");
      return "promoted";
    },
    verifyAccount: async () => {
      calls.push("verify");
      return { role: "ADMIN", deletedAt: null };
    },
  }));
  assert.deepEqual(calls, ["signup", "promote", "verify"]);
});

test("bootstrap refuses to overwrite an existing account or when an active admin exists", async () => {
  await assert.rejects(() => bootstrapInitialAdmin(dependencies({
    findAccount: async () => ({ id: "existing" }),
  })), /already exists/);
  await assert.rejects(() => bootstrapInitialAdmin(dependencies({
    findActiveAdmin: async () => true,
  })), /active admin already exists/);
});

test("bootstrap stops after Better Auth signup failure and never includes the password in errors", async () => {
  await assert.rejects(() => bootstrapInitialAdmin(dependencies({
    signUp: async () => { throw new Error(`private error with ${password}`); },
  })), (error: Error) => {
    assert.match(error.message, /account creation failed/);
    assert.ok(!error.message.includes(password));
    return true;
  });
});

test("bootstrap reports partial creation safely when promotion fails", async () => {
  await assert.rejects(() => bootstrapInitialAdmin(dependencies({
    promote: async () => { throw new Error(`private error with ${password}`); },
  })), (error: Error) => {
    assert.match(error.message, /account was created but promotion failed/);
    assert.ok(!error.message.includes(password));
    return true;
  });
});

test("bootstrap rejects missing, non-admin, and deleted verification results", async () => {
  for (const result of [undefined, { role: "RESIDENT", deletedAt: null }, { role: "ADMIN", deletedAt: new Date() }]) {
    await assert.rejects(() => bootstrapInitialAdmin(dependencies({
      verifyAccount: async () => result,
    })), /did not verify as an active ADMIN/);
  }
});
