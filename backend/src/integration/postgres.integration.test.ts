import assert from "node:assert/strict";
import { once } from "node:events";
import { createServer, type Server } from "node:http";
import { randomUUID } from "node:crypto";
import { test } from "node:test";
import { toNodeHandler } from "better-auth/node";
import { hashPassword } from "better-auth/crypto";
import { eq, inArray } from "drizzle-orm";
import { auth } from "../auth.js";
import { createApp } from "../app.js";
import { createAccountController, type AccountAuthApi } from "../controllers/account.controller.js";
import { createRaffleController, type RaffleAuthApi } from "../controllers/raffle.controller.js";
import { getConfig } from "../config.js";
import { db, sqlClient } from "../db/client.js";
import { checkDatabase } from "../models/health.model.js";
import { promoteAccountByEmail } from "../models/account.model.js";
import { executeRaffle, transitionDueCycles } from "../models/raffle.model.js";
import { account, assignment, cycleAction, raffleCycle, raffleOutcome, registration, raffleResult, session, spot, user, vehicle, verification } from "../models/schema.js";

// Keep this integration flow isolated from any development test accounts or open cycles.
process.env.RAFFLE_TEST_NOW ??= "2026-08-15T18:00:00.000Z";

test("PostgreSQL readiness, migrations, and Better Auth session persistence", async () => {
  const config = getConfig();
  const email = `adr1-${randomUUID()}@example.test`;
  const deletionEmail = `adr2-delete-${randomUUID()}@example.test`;
  const raffleSecondEmail = `raffle-second-${randomUUID()}@example.test`;
  let cycleId: string | undefined;
  let resultId: string | undefined;
  const spotId = `ADR2-${randomUUID()}`;
  let deletionUserId: string | undefined;
  let raffleSecondUserId: string | undefined;
  let server: Server | undefined;
  let priorCycleId: string | undefined;
  let priorResultId: string | undefined;
  const overdueCycleIds: string[] = [];
  let emptyCycleId: string | undefined;
  let rollbackCycleId: string | undefined;
  const rollbackSpotId = `ADR3-ROLLBACK-${randomUUID()}`;
  let spotSnapshot: Array<{ id: string; status: "available" | "assigned" | "reserved" | "maintenance"; currentResidentId: string | null }> = [];
  const reservedSpotId = `ADR3-RESERVED-${randomUUID()}`;
  const maintenanceSpotId = `ADR3-MAINT-${randomUUID()}`;

  try {
    await checkDatabase();

    const app = createApp({
      config,
      checkDatabase,
      authHandler: toNodeHandler(auth),
      additionalRouting: {
        api: { v1: {
          account: createAccountController(auth.api as unknown as AccountAuthApi, config),
          ...createRaffleController(auth.api as unknown as RaffleAuthApi, config),
        } },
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
        origin: config.FRONTEND_ORIGINS[0]!,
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

    const setCookies = signupResponse.headers.getSetCookie();
    const sessionSetCookie = setCookies.find((cookie) => cookie.includes("better-auth.session_token="));
    assert(sessionSetCookie, "Better Auth should set the session token cookie");
    assert.match(sessionSetCookie, /;\s*SameSite=None(?:;|$)/i);
    assert.match(sessionSetCookie, /;\s*Secure(?:;|$)/i);
    assert.match(sessionSetCookie, /;\s*HttpOnly(?:;|$)/i);

    const cookies = setCookies.map((cookie) => cookie.split(";", 1)[0]);
    assert.ok(cookies.length > 0, "Signup should set a session cookie");
    const cookieHeader = cookies.join("; ");

    const sessionResponse = await fetch(`${baseUrl}/api/v1/auth/get-session`, {
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(sessionResponse.status, 200);
    const restored = await sessionResponse.json() as { user?: { id?: string } } | null;
    assert.equal(restored?.user?.id, createdUser.id);

    const signoutResponse = await fetch(`${baseUrl}/api/v1/auth/sign-out`, {
      method: "POST",
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(signoutResponse.status, 200);

    const sessionAfterSignout = await fetch(`${baseUrl}/api/v1/auth/get-session`, {
      headers: { cookie: cookieHeader, origin: config.FRONTEND_ORIGINS[0]! },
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
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGINS[0]! },
      body: JSON.stringify({ email, password: "DatabaseTest123!" }),
    });
    assert.equal(adminSignin.status, 200, await adminSignin.clone().text());
    const adminCookie = adminSignin.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");

    const deletionSignup = await fetch(`${baseUrl}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGINS[0]! },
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

    const secondRaffleSignup = await fetch(`${baseUrl}/api/v1/auth/sign-up/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGINS[0]! },
      body: JSON.stringify({ name: "Second Raffle Resident", email: raffleSecondEmail, password: "DatabaseTest123!" }),
    });
    assert.equal(secondRaffleSignup.status, 200, await secondRaffleSignup.clone().text());
    const secondRaffleUser = (await db.select().from(user).where(eq(user.email, raffleSecondEmail)))[0];
    assert(secondRaffleUser);
    raffleSecondUserId = secondRaffleUser.id;
    const secondRaffleCookie = secondRaffleSignup.headers.getSetCookie().map((cookie) => cookie.split(";", 1)[0]).join("; ");

    spotSnapshot = await db.select({ id: spot.id, status: spot.status, currentResidentId: spot.currentResidentId }).from(spot);
    for (const existingSpot of spotSnapshot) {
      await db.update(spot).set({ status: "reserved", currentResidentId: null }).where(eq(spot.id, existingSpot.id));
    }
    await db.insert(spot).values({ id: spotId, status: "available" });
    await db.insert(spot).values({ id: reservedSpotId, status: "reserved" });
    await db.insert(spot).values({ id: maintenanceSpotId, status: "maintenance" });
    const currentCycleResponse = await fetch(`${baseUrl}/api/v1/raffles/current`, {
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(currentCycleResponse.status, 200, await currentCycleResponse.clone().text());
    const currentCycle = await currentCycleResponse.json() as { id: string; cycle: string; state: string; registered: boolean };
    cycleId = currentCycle.id;
    assert.equal(currentCycle.registered, false);

    const forbiddenAdminList = await fetch(`${baseUrl}/api/v1/admin/raffles`, {
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(forbiddenAdminList.status, 403);
    const forbiddenResidentHistory = await fetch(`${baseUrl}/api/v1/resident/raffle-history`, {
      headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(forbiddenResidentHistory.status, 403);

    if (currentCycle.state === "scheduled") {
      const start = await fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/start`, {
        method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
      });
      assert.equal(start.status, 200, await start.clone().text());
    }
    const invalidStart = await fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/start`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(invalidStart.status, 409);

    const register = () => fetch(`${baseUrl}/api/v1/raffles/register`, {
      method: "POST", headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    const registrationResponse = await register();
    assert.equal(registrationResponse.status, 200, await registrationResponse.clone().text());
    assert.equal((await registrationResponse.json() as { registered: boolean }).registered, true);
    const duplicateRegistration = await register();
    assert.equal(duplicateRegistration.status, 200, await duplicateRegistration.clone().text());
    const secondRegistration = await fetch(`${baseUrl}/api/v1/raffles/register`, {
      method: "POST", headers: { cookie: secondRaffleCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(secondRegistration.status, 200, await secondRegistration.clone().text());
    assert.equal((await db.select().from(registration).where(eq(registration.cycleId, cycleId))).length, 2);

    const [yearText, quarterText] = currentCycle.cycle.split("-Q");
    const year = Number(yearText);
    const quarter = Number(quarterText);
    const previousTarget = quarter === 1 ? `${year - 1}-Q4` : `${year}-Q${quarter - 1}`;
    priorCycleId = randomUUID();
    priorResultId = randomUUID();
    await db.insert(raffleCycle).values({
      id: priorCycleId,
      targetQuarter: previousTarget,
      registrationClosesAt: new Date(Date.now() - 86_400_000),
      state: "completed",
    });
    await db.insert(raffleResult).values({ id: priorResultId, cycleId: priorCycleId, actorId: createdUser.id });
    await db.insert(raffleOutcome).values({ resultId: priorResultId, residentId: secondRaffleUser.id, status: "selected", spotId: reservedSpotId });
    await db.insert(assignment).values({ cycleId: priorCycleId, resultId: priorResultId, residentId: secondRaffleUser.id, spotId: reservedSpotId });

    const close = await fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/close`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(close.status, 200, await close.clone().text());
    const reopen = await fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/reopen`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(reopen.status, 200, await reopen.clone().text());
    const closeAgain = await fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/close`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(closeAgain.status, 200, await closeAgain.clone().text());
    const run = () => fetch(`${baseUrl}/api/v1/admin/cycles/${cycleId}/run`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    const [raffleResponse, retryResponse] = await Promise.all([run(), run()]);
    assert.equal(raffleResponse.status, 200, await raffleResponse.clone().text());
    assert.equal(retryResponse.status, 200, await retryResponse.clone().text());
    const raffle = await raffleResponse.json() as { id: string; outcomes: Array<{ residentId: string; status: string; spotId: string | null }> };
    const retriedRaffle = await retryResponse.json() as { id: string };
    resultId = raffle.id;
    assert.equal(retriedRaffle.id, raffle.id, "concurrent/repeated run requests return the stored result");
    assert.deepEqual(raffle.outcomes.map(({ residentId, status }) => ({ residentId, status })).sort((a, b) => a.residentId.localeCompare(b.residentId)), [
      { residentId: deletionUser.id, status: "selected" },
      { residentId: secondRaffleUser.id, status: "not_selected" },
    ].sort((a, b) => a.residentId.localeCompare(b.residentId)), "non-winners from the previous cycle have priority when spots are oversubscribed");
    assert.equal(raffle.outcomes.find((entry) => entry.residentId === deletionUser.id)?.spotId, spotId);
    assert.equal((await db.select().from(assignment).where(eq(assignment.cycleId, cycleId))).length, 1);
    assert.equal((await db.select().from(spot).where(eq(spot.id, reservedSpotId)))[0]?.status, "reserved");
    assert.equal((await db.select().from(spot).where(eq(spot.id, maintenanceSpotId)))[0]?.status, "maintenance");
    const currentAfterRegistration = await fetch(`${baseUrl}/api/v1/raffles/current`, {
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    }).then((response) => response.json()) as { registered: boolean };
    assert.equal(currentAfterRegistration.registered, true);
    const residentSpots = await fetch(`${baseUrl}/api/v1/spots?limit=100`, {
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    }).then((response) => response.json()) as { items: Array<{ id: string; residentId?: string }> };
    assert.equal(residentSpots.items.find((entry) => entry.id === spotId)?.residentId, deletionUser.id);
    assert.ok(residentSpots.items.every((entry) => entry.residentId === undefined || entry.residentId === deletionUser.id));
    const adminRaffles = await fetch(`${baseUrl}/api/v1/admin/raffles?limit=1`, {
      headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    }).then((response) => response.json()) as { items: unknown[]; limit: number };
    assert.equal(adminRaffles.limit, 1);
    assert.equal(adminRaffles.items.length, 1);
    const adminCycles = await fetch(`${baseUrl}/api/v1/admin/cycles/list?limit=100`, {
      headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    }).then((response) => response.json()) as { items: Array<{ id: string }>; limit: number };
    assert.equal(adminCycles.limit, 100);
    assert.ok(adminCycles.items.some((entry) => entry.id === cycleId));
    const audit = await db.select().from(cycleAction).where(eq(cycleAction.cycleId, cycleId));
    assert.ok(audit.some((entry) => entry.action === "start" && entry.actorId === createdUser.id && Boolean(entry.reason)));
    assert.ok(audit.some((entry) => entry.action === "reopen" && entry.actorId === createdUser.id && Boolean(entry.reason)));
    assert.ok(audit.some((entry) => entry.action === "run" && entry.actorId === createdUser.id && Boolean(entry.reason)));

    const overdueNow = new Date();
    const expiredCycleId = randomUUID();
    const autoClosedCycleId = randomUUID();
    overdueCycleIds.push(expiredCycleId, autoClosedCycleId);
    await db.insert(raffleCycle).values([
      { id: expiredCycleId, targetQuarter: `1991-Q1-${expiredCycleId}`, registrationClosesAt: new Date(overdueNow.getTime() - 60_000), state: "scheduled" },
      { id: autoClosedCycleId, targetQuarter: `1991-Q2-${autoClosedCycleId}`, registrationClosesAt: new Date(overdueNow.getTime() - 60_000), state: "registration_open" },
    ]);
    await transitionDueCycles(overdueNow);
    const overdueStates = await db.select({ id: raffleCycle.id, state: raffleCycle.state }).from(raffleCycle)
      .where(inArray(raffleCycle.id, overdueCycleIds));
    assert.deepEqual(new Map(overdueStates.map((row) => [row.id, row.state])), new Map([
      [expiredCycleId, "expired"], [autoClosedCycleId, "registration_closed"],
    ]));
    const schedulerAudits = await db.select().from(cycleAction).where(inArray(cycleAction.cycleId, overdueCycleIds));
    assert.equal(schedulerAudits.length, 2);
    assert.ok(schedulerAudits.every((entry) => entry.actorId === null));

    emptyCycleId = randomUUID();
    await db.insert(raffleCycle).values({
      id: emptyCycleId,
      targetQuarter: "2042-Q1",
      registrationClosesAt: new Date(Date.now() + 86_400_000),
      state: "registration_closed",
    });
    const emptyRun = await fetch(`${baseUrl}/api/v1/admin/cycles/${emptyCycleId}/run`, {
      method: "POST", headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(emptyRun.status, 409);
    assert.match(emptyRun.headers.get("content-type") ?? "", /application\/problem\+json/);
    const emptyProblem = await emptyRun.json() as { type: string; code: string };
    assert.equal(emptyProblem.type, "urn:parking-management:problem:raffle-cycle-empty");
    assert.equal(emptyProblem.code, "RAFFLE_CYCLE_EMPTY");
    assert.equal((await db.select().from(raffleResult).where(eq(raffleResult.cycleId, emptyCycleId))).length, 0);

    rollbackCycleId = randomUUID();
    await db.insert(raffleCycle).values({
      id: rollbackCycleId,
      targetQuarter: "2043-Q1",
      registrationClosesAt: new Date(Date.now() + 86_400_000),
      state: "registration_closed",
    });
    await db.insert(registration).values({ cycleId: rollbackCycleId, residentId: secondRaffleUser.id });
    await db.insert(spot).values({ id: rollbackSpotId, status: "assigned", currentResidentId: secondRaffleUser.id });
    await assert.rejects(() => executeRaffle(rollbackCycleId!, "missing-raffle-actor"));
    assert.equal((await db.select().from(raffleCycle).where(eq(raffleCycle.id, rollbackCycleId)))[0]?.state, "registration_closed");
    assert.equal((await db.select().from(spot).where(eq(spot.id, rollbackSpotId)))[0]?.status, "assigned");
    assert.equal((await db.select().from(raffleResult).where(eq(raffleResult.cycleId, rollbackCycleId))).length, 0);

    const historyResponse = await fetch(`${baseUrl}/api/v1/resident/raffle-history?limit=1`, {
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]! },
    });
    assert.equal(historyResponse.status, 200, await historyResponse.clone().text());
    assert.equal((await historyResponse.json() as { items: Array<{ cycle: string; result: string }> }).items[0]?.result, "Selected");

    const anonymousDeletion = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { origin: config.FRONTEND_ORIGINS[0]!, "content-type": "application/json" },
      body: JSON.stringify({ currentPassword: "DatabaseTest123!" }),
    });
    assert.equal(anonymousDeletion.status, 401);

    const adminDeletion = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: adminCookie, origin: config.FRONTEND_ORIGINS[0]!, "content-type": "application/json" },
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
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]!, "content-type": "application/json" },
      body: JSON.stringify({ type: "car", plate: "ADR2-TEST" }),
    });
    assert.equal(vehicleResponse.status, 200, await vehicleResponse.clone().text());
    assert.equal((await db.select().from(vehicle).where(eq(vehicle.userId, deletionUser.id))).length, 1);

    const wrongPassword = await fetch(`${baseUrl}/api/v1/account`, {
      method: "DELETE",
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]!, "content-type": "application/json" },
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
      headers: { cookie: deletionCookie, origin: config.FRONTEND_ORIGINS[0]!, "content-type": "application/json" },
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
        headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGINS[0]! },
        body: JSON.stringify({ email: tombstone.email, password: "DatabaseTest123!" }),
      });
      assert.equal(tombstoneSignin.status, 401);
    } finally {
      await db.delete(account).where(eq(account.userId, deletionUser.id));
    }

    const invalidDeletedSignin = await fetch(`${baseUrl}/api/v1/auth/sign-in/email`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: config.FRONTEND_ORIGINS[0]! },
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
      if (raffleSecondUserId) {
        await db.delete(assignment).where(eq(assignment.residentId, raffleSecondUserId)).catch(() => undefined);
        await db.delete(registration).where(eq(registration.residentId, raffleSecondUserId)).catch(() => undefined);
      }
      if (resultId) {
        await db.delete(raffleOutcome).where(eq(raffleOutcome.resultId, resultId)).catch(() => undefined);
        await db.delete(raffleResult).where(eq(raffleResult.id, resultId)).catch(() => undefined);
      }
      if (cycleId) {
        await db.delete(cycleAction).where(eq(cycleAction.cycleId, cycleId)).catch(() => undefined);
        await db.delete(raffleCycle).where(eq(raffleCycle.id, cycleId)).catch(() => undefined);
      }
      if (priorResultId) {
        await db.delete(raffleOutcome).where(eq(raffleOutcome.resultId, priorResultId)).catch(() => undefined);
        await db.delete(raffleResult).where(eq(raffleResult.id, priorResultId)).catch(() => undefined);
      }
      if (priorCycleId) await db.delete(raffleCycle).where(eq(raffleCycle.id, priorCycleId)).catch(() => undefined);
      if (overdueCycleIds.length) {
        await db.delete(cycleAction).where(inArray(cycleAction.cycleId, overdueCycleIds)).catch(() => undefined);
        await db.delete(raffleCycle).where(inArray(raffleCycle.id, overdueCycleIds)).catch(() => undefined);
      }
      if (rollbackCycleId) {
        await db.delete(registration).where(eq(registration.cycleId, rollbackCycleId)).catch(() => undefined);
        await db.delete(spot).where(eq(spot.id, rollbackSpotId)).catch(() => undefined);
        await db.delete(raffleCycle).where(eq(raffleCycle.id, rollbackCycleId)).catch(() => undefined);
      }
      if (emptyCycleId) await db.delete(raffleCycle).where(eq(raffleCycle.id, emptyCycleId)).catch(() => undefined);
      await db.delete(spot).where(eq(spot.id, spotId)).catch(() => undefined);
      await db.delete(spot).where(eq(spot.id, reservedSpotId)).catch(() => undefined);
      await db.delete(spot).where(eq(spot.id, maintenanceSpotId)).catch(() => undefined);
      for (const previous of spotSnapshot) {
        await db.update(spot).set({ status: previous.status, currentResidentId: previous.currentResidentId }).where(eq(spot.id, previous.id)).catch(() => undefined);
      }
      await db.delete(user).where(eq(user.id, deletionUserId)).catch(() => undefined);
    }
    if (raffleSecondUserId) await db.delete(user).where(eq(user.id, raffleSecondUserId)).catch(() => undefined);
    const testUsers = await db.select({ id: user.id }).from(user).where(eq(user.email, email)).catch(() => []);
    for (const testUser of testUsers) {
      await db.delete(user).where(eq(user.id, testUser.id)).catch(() => undefined);
    }
    await sqlClient.end({ timeout: 2 });
  }
});
