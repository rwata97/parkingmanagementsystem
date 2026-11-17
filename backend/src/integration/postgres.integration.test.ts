import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { toNodeHandler } from "better-auth/node";
import { hashPassword } from "better-auth/crypto";
import { eq } from "drizzle-orm";
import { auth } from "../auth.js";
import { createApp } from "../app.js";
import { createAccountController, type AccountAuthApi } from "../controllers/account.controller.js";
import { getConfig } from "../config.js";
import { db, sqlClient } from "../db/client.js";
import { checkDatabase } from "../models/health.model.js";
import { promoteAccountByEmail } from "../models/account.model.js";
import { account, assignment, raffleCycle, registration, raffleResult, session, spot, user, vehicle, verification } from "../models/schema.js";

test("PostgreSQL readiness, migrations, and Better Auth session persistence", async () => {
  const config = getConfig();
  const email = `adr1-${randomUUID()}@example.test`;
  const deletionEmail = `adr2-delete-${randomUUID()}@example.test`;
  const cycleId = randomUUID();
  const resultId = randomUUID();
  const spotId = `ADR2-${randomUUID()}`;
  let deletionUserId: string | undefined;
  let server: Server | undefined;

  try {
    await checkDatabase();

    const app = createApp({
      config,
      checkDatabase,
      authHandler: toNodeHandler(auth),
      additionalRouting: {
        api: { v1: { account: createAccountController(auth.api as unknown as AccountAuthApi, config) } },
      },
    });
    server = createServer(app);
    server.listen(0, "127.0.0.1");
    await once(server, "listening");
    const address = server.address();
    assert(address && typeof address === "object");
    const baseUrl = `http://127.0.0.1:${address.port}`;

    const healthResponse = await fetch(`${baseUrl}/api/v1/health`);
    assert.equal(healthResponse.status, 200);
    assert.deepEqual(
      await healthResponse.json().then((body: { status: string; database: string }) => ({
        status: body.status,
        database: body.database,
      })),
      { status: "ok", database: "ok" },
    );

    const openapiResponse = await fetch(`${baseUrl}/api/v1/openapi.json`);
    assert.equal(openapiResponse.status, 200);
    const openapi = await openapiResponse.json() as {
      paths?: Record<string, { delete?: { requestBody?: unknown }; put?: unknown }>;
    };
    assert.ok(openapi.paths?.["/api/v1/account"]?.delete?.requestBody);
    assert.ok(openapi.paths?.["/api/v1/account/vehicle"]?.put);

    const signupResponse = await fetch(`${baseUrl}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: {
        "content-type": "application/json",
        origin: config.FRONTEND_ORIGIN,
      },
      body: JSON.stringify({ name: "ADR 0001 Integration Test", email, password: "DatabaseTest123!" }),
    });
    assert.equal(signupResponse.status, 200, await signupResponse.clone().text());

    const userRows = await db.select().from(user).where(eq(user.email, email));
    const createdUser = userRows[0];
    assert(createdUser, "Better Auth should persist the signup in the user table");
    assert.equal(createdUser.role, "RESIDENT");

    const sessionRows = await db.select().from(session).where(eq(session.userId, createdUser.id));
    assert.ok(sessionRows.length > 0, "Signup should persist a server-managed session");

    const cookies = signupResponse.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]);
    assert.ok(cookies.length > 0, "Signup should set a session cookie");
    const cookieHeader = cookies.join("; ");

    const sessionResponse = await fetch(`${baseUrl}/api/v1/auth/get-session`, {
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGIN },
    });
    assert.equal(sessionResponse.status, 200);
    const restored = await sessionResponse.json() as { user?: { id?: string } } | null;
    assert.equal(restored?.user?.id, createdUser.id);

    const signoutResponse = await fetch(`${baseUrl}/api/v1/auth/sign-out`, {
      method: "POST",
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGIN },
    });
    assert.equal(signoutResponse.status, 200);

    const sessionAfterSignout = await fetch(`${baseUrl}/api/v1/auth/get-session`, {
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGIN },
    });
    assert.equal(sessionAfterSignout.status, 200);
    assert.equal(await sessionAfterSignout.json(), null);

    const remainingSessions = await db.select().from(session).where(eq(session.userId, createdUser.id));
    assert.equal(remainingSessions.length, 0, "Sign-out should revoke the persisted session");

    assert.equal(await promoteAccountByEmail(email), "promoted");
    assert.equal(await promoteAccountByEmail(email), "already-admin");
    await assert.rejects(() => promoteAccountByEmail(`missing-${randomUUID()}@example.test`), /No account exists/);
    const promotedUser = await db.select().from(user).where(eq(user.id, createdUser.id));
    assert.equal(promotedUser[0]?.role, "ADMIN");

    const adminSignin = await fetch(`${baseUrl}/api/v1/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGIN },
      body: JSON.stringify({ email, password: "DatabaseTest123!" }),
    });
    assert.equal(adminSignin.status, 200, await adminSignin.clone().text());
    const adminCookie = adminSignin.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");

    const deletionSignup = await fetch(`${baseUrl}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGIN },
      body: JSON.stringify({ name: "ADR 0002 Deletion Test", email: deletionEmail, password: "DatabaseTest123!" }),
    });
    assert.equal(deletionSignup.status, 200, await deletionSignup.clone().text());
    const deletionUser = (await db.select().from(user).where(eq(user.email, deletionEmail)))[0];
    assert(deletionUser);
    deletionUserId = deletionUser.id;
    const credentialRecord = (await db.select().from(account).where(eq(account.userId, deletionUser.id)))
      .find((record) => record.providerId === "credential");
    assert(credentialRecord, "Better Auth should persist a credential record");
    const deletionCookie = deletionSignup.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");

    const anonymousDeletion = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { origin: config.FRONTEND_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "DatabaseTest123!" }),
    });
    assert.equal(anonymousDeletion.status, 401);

    const adminDeletion = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "DatabaseTest123!" }),
    });
    assert.equal(adminDeletion.status, 403);

    const untrustedVehicleUpdate = await fetch(`${baseUrl}/api/v1/account/vehicle`, {
      method: "PUT",
      headers: { cookie: deletionCookie, origin: "http://untrusted.example", "content-type": "application/json" },
      body: JSON.stringify({ type: "car", plate: "UNTRUSTED" }),
    });
    assert.equal(untrustedVehicleUpdate.status, 403);

    const vehicleResponse = await fetch(`${baseUrl}/api/v1/account/vehicle`, {
      method: "PUT",
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ type: "car", plate: "ADR2-TEST" }),
    });
    assert.equal(vehicleResponse.status, 200, await vehicleResponse.clone().text());
    assert.equal((await db.select().from(vehicle).where(eq(vehicle.userId, deletionUser.id))).length, 1);

    await db.insert(raffleCycle).values({
      id: cycleId,
      targetQuarter: `adr2-${cycleId}`,
      registrationClosesAt: new Date(Date.now() + 60_000),
      state: "completed",
    });
    await db.insert(spot).values({ id: spotId, status: "assigned", currentResidentId: deletionUser.id });
    await db.insert(raffleResult).values({ id: resultId, cycleId, actorId: createdUser.id });
    await db.insert(registration).values({ cycleId, residentId: deletionUser.id });
    await db.insert(assignment).values({ cycleId, resultId, residentId: deletionUser.id, spotId });

    const wrongPassword = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "wrong-password" }),
    });
    assert.equal(wrongPassword.status, 400);
    assert.match(wrongPassword.headers.get("content-type") ?? "", /application\/problem\+json/);

    const wrongOrigin = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: deletionCookie, origin: "http://untrusted.example", "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "DatabaseTest123!" }),
    });
    assert.equal(wrongOrigin.status, 403);

    const deletionResponse = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGIN, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "DatabaseTest123!" }),
    });
    assert.equal(deletionResponse.status, 204, await deletionResponse.clone().text());
    assert.ok(deletionResponse.headers.getSetCookie().some((cookie) => /Max-Age=0|Expires=/i.test(cookie)));

    const tombstone = (await db.select().from(user).where(eq(user.id, deletionUser.id)))[0];
    assert(tombstone?.deletedAt);
    assert.equal(tombstone?.name, "Deleted resident");
    assert.match(tombstone?.email ?? "", /@deleted\.invalid$/);
    assert.equal((await db.select().from(account).where(eq(account.userId, deletionUser.id))).length, 0);
    assert.equal((await db.select().from(session).where(eq(session.userId, deletionUser.id))).length, 0);
    assert.equal((await db.select().from(vehicle).where(eq(vehicle.userId, deletionUser.id))).length, 0);
    assert.equal((await db.select().from(verification).where(eq(verification.value, deletionUser.id))).length, 0);
    assert.equal((await db.select().from(registration).where(eq(registration.residentId, deletionUser.id))).length, 1);
    assert.equal((await db.select().from(assignment).where(eq(assignment.residentId, deletionUser.id))).length, 1);
    await assert.rejects(() => promoteAccountByEmail(tombstone.email), /Deleted accounts cannot be promoted/);

    // Simulate a stale credential to verify the deletedAt session guard itself,
    // independently of the normal deletion cleanup that removes credentials.
    await db.insert(account).values({ ...credentialRecord, id: randomUUID(), password: await hashPassword("DatabaseTest123!") });
    try {
      const tombstoneSignin = await fetch(`${baseUrl}/api/v1/auth/sign-in/email`, {
        method: "POST",
        headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGIN },
        body: JSON.stringify({ email: tombstone.email, password: "DatabaseTest123!" }),
      });
      assert.equal(tombstoneSignin.status, 401);
    } finally {
      await db.delete(account).where(eq(account.userId, deletionUser.id));
    }

    const invalidDeletedSignin = await fetch(`${baseUrl}/api/v1/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGIN },
      body: JSON.stringify({ email: deletionEmail, password: "DatabaseTest123!" }),
    });
    assert.equal(invalidDeletedSignin.status, 401);
  } finally {
    if (server?.listening) {
      await new Promise<void>((resolve, reject) => {
        server?.close((error) => error ? reject(error) : resolve());
      });
    }
    if (deletionUserId) {
      await db.delete(assignment).where(eq(assignment.residentId, deletionUserId)).catch(() => undefined);
      await db.delete(registration).where(eq(registration.residentId, deletionUserId)).catch(() => undefined);
      await db.delete(spot).where(eq(spot.id, spotId)).catch(() => undefined);
      await db.delete(raffleResult).where(eq(raffleResult.id, resultId)).catch(() => undefined);
      await db.delete(raffleCycle).where(eq(raffleCycle.id, cycleId)).catch(() => undefined);
      await db.delete(user).where(eq(user.id, deletionUserId)).catch(() => undefined);
    }
    const testUsers = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).catch(() => []);
    for (const testUser of testUsers) {
      await db.delete(user).where(eq(user.id, testUser.id)).catch(() => undefined);
    }
    await sqlClient.end({ timeout: 2 });
  }
});
