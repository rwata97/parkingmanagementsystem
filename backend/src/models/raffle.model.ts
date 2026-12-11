import { and, asc, count, desc, eq, inArray, isNull, lte } from "drizzle-orm";
import { randomInt, randomUUID } from "node:crypto";
import { db } from "../db/client.js";
import { raffleNow } from "../services/raffle-clock.js";
import {
  assignment,
  cycleAction,
  raffleCycle,
  raffleOutcome,
  raffleResult,
  registration,
  spot,
  user,
  vehicle,
} from "./schema.js";

const CYCLE_ZONE = "America/Mexico_City";

export type RaffleOutcomeDto = {
  residentId: string;
  status: "selected" | "not_selected";
  spotId: string | null;
};

export type RaffleResultDto = {
  id: string;
  cycle: string;
  ranAt: string;
  outcomes: RaffleOutcomeDto[];
};

export type Page<T> = { items: T[]; total: number; limit: number; offset: number };

function zonedParts(date: Date) {
  const parts = new Intl.DateTimeFormat("en-US", {
    timeZone: CYCLE_ZONE,
    year: "numeric",
    month: "numeric",
    day: "numeric",
    hour: "numeric",
    minute: "numeric",
    second: "numeric",
    hourCycle: "h23",
  }).formatToParts(date);
  const get = (type: string) => Number(parts.find((part) => part.type === type)?.value);
  return { year: get("year"), month: get("month"), day: get("day"), hour: get("hour"), minute: get("minute"), second: get("second") };
}

function localMidnightUtc(year: number, month: number, day: number): Date {
  const assumedUtc = Date.UTC(year, month - 1, day);
  const localAtAssumed = zonedParts(new Date(assumedUtc));
  const representedUtc = Date.UTC(
    localAtAssumed.year,
    localAtAssumed.month - 1,
    localAtAssumed.day,
    localAtAssumed.hour,
    localAtAssumed.minute,
    localAtAssumed.second,
  );
  return new Date(assumedUtc - (representedUtc - assumedUtc));
}

export function upcomingQuarter(date = raffleNow()) {
  const { year, month } = zonedParts(date);
  const currentQuarter = Math.floor((month - 1) / 3) + 1;
  const quarter = currentQuarter === 4 ? 1 : currentQuarter + 1;
  const targetYear = currentQuarter === 4 ? year + 1 : year;
  const targetQuarter = `${targetYear}-Q${quarter}`;
  return {
    targetQuarter,
    registrationClosesAt: localMidnightUtc(targetYear, (quarter - 1) * 3 + 1, 1),
  };
}

function previousQuarter(targetQuarter: string): string {
  const match = /^(\d{4})-Q([1-4])$/.exec(targetQuarter);
  if (!match) throw new Error(`Invalid target quarter: ${targetQuarter}`);
  const year = Number(match[1]);
  const quarter = Number(match[2]);
  return quarter === 1 ? `${year - 1}-Q4` : `${year}-Q${quarter - 1}`;
}

export function cryptoShuffle<T>(values: readonly T[]): T[] {
  const shuffled = [...values];
  for (let index = shuffled.length - 1; index > 0; index--) {
    const other = randomInt(index + 1);
    [shuffled[index], shuffled[other]] = [shuffled[other]!, shuffled[index]!];
  }
  return shuffled;
}

export async function provisionUpcomingCycle(now = raffleNow()) {
  const cycle = upcomingQuarter(now);
  await db.insert(raffleCycle).values(cycle).onConflictDoNothing({ target: raffleCycle.targetQuarter });
  const [record] = await db.select().from(raffleCycle).where(eq(raffleCycle.targetQuarter, cycle.targetQuarter)).limit(1);
  return record;
}

export async function transitionDueCycles(now = raffleNow()) {
  const dueCycles = await db.select({ id: raffleCycle.id })
    .from(raffleCycle)
    .where(and(
      lte(raffleCycle.registrationClosesAt, now),
      inArray(raffleCycle.state, ["scheduled", "registration_open"]),
    ));

  for (const due of dueCycles) {
    await db.transaction(async (tx) => {
      const [cycle] = await tx.select().from(raffleCycle).where(eq(raffleCycle.id, due.id)).for("update").limit(1);
      if (!cycle || cycle.registrationClosesAt > now) return;
      if (cycle.state !== "scheduled" && cycle.state !== "registration_open") return;
      const state = cycle.state === "scheduled" ? "expired" : "registration_closed";
      const action = cycle.state === "scheduled" ? "expire" : "close";
      await tx.update(raffleCycle).set({ state, updatedAt: now }).where(eq(raffleCycle.id, cycle.id));
      await tx.insert(cycleAction).values({ cycleId: cycle.id, actorId: null, action, occurredAt: now });
    });
  }
}

export async function runCycleSchedulerPass(now = raffleNow()) {
  await transitionDueCycles(now);
  await provisionUpcomingCycle(now);
}

export async function currentCycle(residentId?: string, now = raffleNow()) {
  await runCycleSchedulerPass(now);
  const { targetQuarter } = upcomingQuarter(now);
  const [cycle] = await db.select().from(raffleCycle).where(eq(raffleCycle.targetQuarter, targetQuarter)).limit(1);
  if (!cycle) return null;
  const [registrations] = await db.select({ value: count() }).from(registration).where(eq(registration.cycleId, cycle.id));
  const [residentRegistration] = residentId
    ? await db.select({ id: registration.id }).from(registration)
      .where(and(eq(registration.cycleId, cycle.id), eq(registration.residentId, residentId))).limit(1)
    : [];
  return {
    id: cycle.id,
    cycle: cycle.targetQuarter,
    registrationClosesAt: cycle.registrationClosesAt.toISOString(),
    state: cycle.state,
    regOpen: cycle.state === "registration_open",
    count: Number(registrations?.value ?? 0),
    registered: Boolean(residentRegistration),
  };
}

export async function cycleRegistrationCount(cycleId: string) {
  const [row] = await db.select({ value: count() }).from(registration).where(eq(registration.cycleId, cycleId));
  return Number(row?.value ?? 0);
}

export type CycleTransition = "start" | "close" | "reopen";
export type TransitionResult = "updated" | "not-found" | "invalid" | "expired";

export async function transitionCycle(
  cycleId: string,
  actorId: string,
  action: CycleTransition,
  reason: string | undefined,
  now = raffleNow(),
): Promise<TransitionResult> {
  return db.transaction(async (tx) => {
    const [cycle] = await tx.select().from(raffleCycle).where(eq(raffleCycle.id, cycleId)).for("update").limit(1);
    if (!cycle) return "not-found";

    if (cycle.registrationClosesAt <= now && (cycle.state === "scheduled" || cycle.state === "registration_open")) {
      const automaticAction = cycle.state === "scheduled" ? "expire" : "close";
      const nextState = cycle.state === "scheduled" ? "expired" : "registration_closed";
      await tx.update(raffleCycle).set({ state: nextState, updatedAt: now }).where(eq(raffleCycle.id, cycle.id));
      await tx.insert(cycleAction).values({ cycleId, actorId: null, action: automaticAction, occurredAt: now });
      return "expired";
    }

    const allowed = action === "start"
      ? cycle.state === "scheduled" && cycle.registrationClosesAt > now
      : action === "close"
        ? cycle.state === "registration_open" && cycle.registrationClosesAt > now
        : cycle.state === "registration_closed" && cycle.registrationClosesAt > now;
    if (!allowed) return "invalid";

    const nextState = action === "start" || action === "reopen" ? "registration_open" : "registration_closed";
    await tx.update(raffleCycle).set({ state: nextState, updatedAt: now }).where(eq(raffleCycle.id, cycle.id));
    await tx.insert(cycleAction).values({ cycleId, actorId, action, reason: reason ?? null, occurredAt: now });
    return "updated";
  });
}

export async function registerForCurrentCycle(residentId: string, now = raffleNow()) {
  const current = await currentCycle(undefined, now);
  if (!current) return { kind: "not-found" as const };
  return db.transaction(async (tx) => {
    const [cycle] = await tx.select().from(raffleCycle).where(eq(raffleCycle.id, current.id)).for("update").limit(1);
    if (!cycle) return { kind: "not-found" as const };
    if (cycle.state !== "registration_open" || cycle.registrationClosesAt <= now) {
      return { kind: "closed" as const };
    }
    const [existing] = await tx.select({ id: registration.id })
      .from(registration)
      .where(and(eq(registration.cycleId, cycle.id), eq(registration.residentId, residentId)))
      .limit(1);
    if (existing) return { kind: "registered" as const, cycle: cycle.targetQuarter };
    await tx.insert(registration).values({ cycleId: cycle.id, residentId }).onConflictDoNothing();
    return { kind: "registered" as const, cycle: cycle.targetQuarter };
  });
}

async function loadResult(cycleId: string): Promise<RaffleResultDto | null> {
  const [result] = await db.select({ id: raffleResult.id, cycle: raffleCycle.targetQuarter, ranAt: raffleResult.ranAt })
    .from(raffleResult)
    .innerJoin(raffleCycle, eq(raffleCycle.id, raffleResult.cycleId))
    .where(eq(raffleResult.cycleId, cycleId))
    .limit(1);
  if (!result) return null;
  const outcomes = await db.select({
    residentId: raffleOutcome.residentId,
    status: raffleOutcome.status,
    spotId: raffleOutcome.spotId,
  }).from(raffleOutcome).where(eq(raffleOutcome.resultId, result.id)).orderBy(asc(raffleOutcome.residentId));
  return { ...result, ranAt: result.ranAt.toISOString(), outcomes };
}

export type RunResult =
  | { kind: "not-found" }
  | { kind: "not-closed" }
  | { kind: "empty" }
  | { kind: "complete"; result: RaffleResultDto };

export async function executeRaffle(cycleId: string, actorId: string, reason = "Manual raffle execution", now = raffleNow()): Promise<RunResult> {
  const outcome = await db.transaction(async (tx) => {
    const [cycle] = await tx.select().from(raffleCycle).where(eq(raffleCycle.id, cycleId)).for("update").limit(1);
    if (!cycle) return { kind: "not-found" as const };
    if (cycle.state === "completed") return { kind: "complete" as const };
    if (cycle.state !== "registration_closed") return { kind: "not-closed" as const };

    const registrants = await tx.select({ residentId: registration.residentId })
      .from(registration)
      .where(eq(registration.cycleId, cycle.id));
    if (!registrants.length) return { kind: "empty" as const };

    const lockedSpots = await tx.select().from(spot).orderBy(asc(spot.id)).for("update");
    const previouslyAssigned = lockedSpots.filter((record) => record.status === "assigned");
    if (previouslyAssigned.length) {
      await tx.update(spot)
        .set({ status: "available", currentResidentId: null, updatedAt: now })
        .where(inArray(spot.id, previouslyAssigned.map((record) => record.id)));
    }
    const availableSpots = lockedSpots
      .filter((record) => record.status === "available" || record.status === "assigned")
      .map((record) => record.id);

    const priorQuarter = previousQuarter(cycle.targetQuarter);
    const [priorCycle] = await tx.select({ id: raffleCycle.id })
      .from(raffleCycle)
      .where(eq(raffleCycle.targetQuarter, priorQuarter))
      .limit(1);
    const priorRecipients = new Set(priorCycle
      ? (await tx.select({ residentId: assignment.residentId }).from(assignment).where(eq(assignment.cycleId, priorCycle.id))).map((row) => row.residentId)
      : []);
    const residentIds = registrants.map((row) => row.residentId);
    const notSelectedLastCycle = residentIds.filter((residentId) => !priorRecipients.has(residentId));
    const selectedLastCycle = residentIds.filter((residentId) => priorRecipients.has(residentId));
    const prioritized = [...cryptoShuffle(notSelectedLastCycle), ...cryptoShuffle(selectedLastCycle)];
    const randomizedSpots = cryptoShuffle(availableSpots);
    const selected = new Map<string, string>();
    for (let index = 0; index < Math.min(prioritized.length, randomizedSpots.length); index++) {
      selected.set(prioritized[index]!, randomizedSpots[index]!);
    }

    const [result] = await tx.insert(raffleResult)
      .values({ cycleId: cycle.id, actorId, ranAt: now })
      .returning({ id: raffleResult.id });
    if (!result) throw new Error("Raffle result could not be persisted.");

    await tx.insert(raffleOutcome).values(residentIds.map((residentId) => ({
      resultId: result.id,
      residentId,
      status: selected.has(residentId) ? "selected" as const : "not_selected" as const,
      spotId: selected.get(residentId) ?? null,
    })));

    const assignments = [...selected].map(([residentId, spotId]) => ({
      cycleId: cycle.id,
      resultId: result.id,
      residentId,
      spotId,
      assignedAt: now,
    }));
    if (assignments.length) await tx.insert(assignment).values(assignments);

    for (const [residentId, spotId] of selected) {
      await tx.update(spot).set({ status: "assigned", currentResidentId: residentId, updatedAt: now }).where(eq(spot.id, spotId));
    }

    await tx.update(raffleCycle).set({ state: "completed", updatedAt: now }).where(eq(raffleCycle.id, cycle.id));
    await tx.insert(cycleAction).values({ cycleId: cycle.id, actorId, action: "run", reason, occurredAt: now });
    return { kind: "created" as const };
  });

  if (outcome.kind === "not-found") return outcome;
  if (outcome.kind === "not-closed") return outcome;
  if (outcome.kind === "empty") return outcome;
  const result = await loadResult(cycleId);
  return result ? { kind: "complete", result } : { kind: "not-found" };
}

export async function residentHistory(residentId: string, page: { limit: number; offset: number }): Promise<Page<{
  cycle: string; result: "Selected" | "Not selected"; spot: string | null;
}>> {
  const conditions = eq(raffleOutcome.residentId, residentId);
  const [totalRow] = await db.select({ value: count() }).from(raffleOutcome)
    .innerJoin(raffleResult, eq(raffleResult.id, raffleOutcome.resultId))
    .where(conditions);
  const rows = await db.select({
    cycle: raffleCycle.targetQuarter,
    status: raffleOutcome.status,
    spot: raffleOutcome.spotId,
  }).from(raffleOutcome)
    .innerJoin(raffleResult, eq(raffleResult.id, raffleOutcome.resultId))
    .innerJoin(raffleCycle, eq(raffleCycle.id, raffleResult.cycleId))
    .where(eq(raffleOutcome.residentId, residentId))
    .orderBy(asc(raffleCycle.targetQuarter))
    .limit(page.limit)
    .offset(page.offset);
  return { items: rows.map((row) => ({
      cycle: row.cycle,
      result: row.status === "selected" ? "Selected" as const : "Not selected" as const,
      spot: row.spot,
    })), total: Number(totalRow?.value ?? 0), ...page };
}

export async function listSpots(page: { limit: number; offset: number }): Promise<Page<{
  id: string; status: "available" | "assigned" | "reserved" | "maintenance"; residentId: string | null;
}>> {
  const [totalRow] = await db.select({ value: count() }).from(spot);
  const items = await db.select({ id: spot.id, status: spot.status, residentId: spot.currentResidentId })
    .from(spot)
    .orderBy(asc(spot.id))
    .limit(page.limit)
    .offset(page.offset);
  return { items, total: Number(totalRow?.value ?? 0), ...page };
}

export async function listResidents(page: { limit: number; offset: number }): Promise<Page<{
  id: string; name: string; email: string; vehicle?: { type: string; plate: string };
}>> {
  const [totalRow] = await db.select({ value: count() }).from(user).where(and(eq(user.role, "RESIDENT"), isNull(user.deletedAt)));
  const rows = await db.select({
    id: user.id,
    name: user.name,
    email: user.email,
    vehicleType: vehicle.type,
    vehiclePlate: vehicle.plate,
  }).from(user)
    .leftJoin(vehicle, eq(vehicle.userId, user.id))
    .where(and(eq(user.role, "RESIDENT"), isNull(user.deletedAt)))
    .orderBy(asc(user.name), asc(user.id))
    .limit(page.limit)
    .offset(page.offset);
  return {
    items: rows.map(({ vehicleType, vehiclePlate, ...resident }) => ({
      ...resident,
      ...(vehicleType && vehiclePlate ? { vehicle: { type: vehicleType, plate: vehiclePlate } } : {}),
    })),
    total: Number(totalRow?.value ?? 0),
    ...page,
  };
}

export async function listAdminRaffles(page: { limit: number; offset: number }): Promise<Page<{
  id: string; cycle: string; ranAt: string; outcomes: RaffleOutcomeDto[];
}>> {
  const [totalRow] = await db.select({ value: count() }).from(raffleResult);
  const results = await db.select({ id: raffleResult.id, cycle: raffleCycle.targetQuarter, ranAt: raffleResult.ranAt })
    .from(raffleResult)
    .innerJoin(raffleCycle, eq(raffleCycle.id, raffleResult.cycleId))
    .orderBy(asc(raffleCycle.targetQuarter))
    .limit(page.limit)
    .offset(page.offset);
  const items = await Promise.all(results.map(async (result) => ({
    ...result,
    ranAt: result.ranAt.toISOString(),
    outcomes: await db.select({
      residentId: raffleOutcome.residentId,
      status: raffleOutcome.status,
      spotId: raffleOutcome.spotId,
    }).from(raffleOutcome).where(eq(raffleOutcome.resultId, result.id)).orderBy(asc(raffleOutcome.residentId)),
  })));
  return { items, total: Number(totalRow?.value ?? 0), ...page };
}

export async function listAdminCycles(page: { limit: number; offset: number }): Promise<Page<{
  id: string; cycle: string; registrationClosesAt: string; state: "scheduled" | "registration_open" | "registration_closed" | "completed" | "expired"; count: number;
}>> {
  const [totalRow] = await db.select({ value: count() }).from(raffleCycle);
  const cycles = await db.select({
    id: raffleCycle.id,
    cycle: raffleCycle.targetQuarter,
    registrationClosesAt: raffleCycle.registrationClosesAt,
    state: raffleCycle.state,
  }).from(raffleCycle)
    .orderBy(desc(raffleCycle.targetQuarter))
    .limit(page.limit)
    .offset(page.offset);
  const items = await Promise.all(cycles.map(async (cycle) => ({
    ...cycle,
    registrationClosesAt: cycle.registrationClosesAt.toISOString(),
    count: await cycleRegistrationCount(cycle.id),
  })));
  return { items, total: Number(totalRow?.value ?? 0), ...page };
}

export async function seedAvailableSpots(ids = Array.from({ length: 16 }, (_, index) => `${String.fromCharCode(65 + Math.floor(index / 4))}${index % 4 + 1}`)) {
  if (ids.length === 0) return 0;
  const inserted = await db.insert(spot)
    .values(ids.map((id) => ({ id, status: "available" as const })) )
    .onConflictDoNothing({ target: spot.id })
    .returning({ id: spot.id });
  return inserted.length;
}

export async function deleteSeedSpots(ids: string[]) {
  if (!ids.length) return;
  await db.delete(spot).where(and(inArray(spot.id, ids), isNull(spot.currentResidentId)));
}

export async function createRaffleTestCycle(targetQuarter: string, registrationClosesAt: Date, state: "scheduled" | "registration_open" | "registration_closed" = "registration_open") {
  const id = randomUUID();
  const [record] = await db.insert(raffleCycle).values({ id, targetQuarter, registrationClosesAt, state }).returning();
  return record;
}
