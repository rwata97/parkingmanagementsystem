import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../_mocks_/auth";
import { getDB, save } from "../../_mocks_/db";
import * as Raffles from "../../_mocks_/raffles";
import { quarterCycle } from "../../_mocks_/utils";
import { SESSION_COOKIE } from "./auth/shared";
import { problemResponse } from "../problemDetails";

type CycleState = "scheduled" | "registration_open" | "registration_closed" | "completed" | "expired";
let state: CycleState = "scheduled";
const cycleName = () => {
  const [year, quarter] = quarterCycle().split("-Q").map(Number);
  return quarter === 4 ? `${year! + 1}-Q1` : `${year}-Q${quarter! + 1}`;
};
const idForCycle = (cycle: string) => {
  const [year, quarter] = cycle.split("-Q");
  return `00000000-0000-4000-8000-${year}${quarter}0000000`;
};
const cycleId = () => idForCycle(cycleName());
const dateParts = (cycle: string) => {
  const [year, quarter] = cycle.split("-Q").map(Number);
  return new Date(Date.UTC(year!, (quarter! - 1) * 3, 1)).toISOString();
};
async function session(cookies: Record<string, string | undefined>) {
  return Auth.getSession(cookies[SESSION_COOKIE] ?? "");
}
function page<T>(items: T[], request: Request) {
  const url = new URL(request.url);
  const limit = Math.min(100, Math.max(1, Number(url.searchParams.get("limit") ?? 20)));
  const offset = Math.max(0, Number(url.searchParams.get("offset") ?? 0));
  return { items: items.slice(offset, offset + limit), total: items.length, limit, offset };
}
const unauthorized = () => problemResponse(401, "A signed-in session is required.", undefined, { code: "UNAUTHORIZED" });
const forbidden = (code = "FORBIDDEN", detail = "This account cannot access this resource.") => problemResponse(403, detail, undefined, { code });

export const getCurrentCycleV1: HttpHandler = http.get("/api/v1/raffles/current", async ({ cookies }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  return HttpResponse.json({ id: cycleId(), cycle: cycleName(), registrationClosesAt: dateParts(cycleName()), state, regOpen: state === "registration_open", count: getDB().registrations.filter((r) => r.cycle === cycleName()).length, registered: auth.user.role === "RESIDENT" && getDB().registrations.some((r) => r.cycle === cycleName() && r.residentId === auth.user.id) });
});

export const registerForCycleV1: HttpHandler = http.post("/api/v1/raffles/register", async ({ cookies, request }) => {
  if (request.headers.get("origin") !== new URL(request.url).origin) return problemResponse(403, "This request origin is not allowed.", undefined, { code: "UNTRUSTED_ORIGIN" });
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "RESIDENT") return forbidden("RESIDENT_REQUIRED", "Only residents can register for a raffle.");
  if (state !== "registration_open") return problemResponse(409, "Registration is not open for the current cycle.", undefined, { code: "CYCLE_REGISTRATION_CLOSED" });
  const db = getDB();
  const alreadyRegistered = db.registrations.some((record) => record.cycle === cycleName() && record.residentId === auth.user.id);
  if (!alreadyRegistered) {
    db.registrations.push({ cycle: cycleName(), residentId: auth.user.id, registeredAt: new Date().toISOString() });
    save();
  }
  return HttpResponse.json({ registered: true, cycle: cycleName() });
});

export const getResidentHistoryV1: HttpHandler = http.get("/api/v1/resident/raffle-history", async ({ cookies, request }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "RESIDENT") return forbidden("RESIDENT_REQUIRED", "Only residents can view resident raffle history.");
  return HttpResponse.json(page(await Raffles.historyByResident(auth.user.id), request));
});

export const getSpotsV1: HttpHandler = http.get("/api/v1/spots", async ({ cookies, request }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (!["ADMIN", "RESIDENT"].includes(auth.user.role)) return forbidden();
  const spots = getDB().spots.map((spot) => auth.user.role === "ADMIN"
    ? { ...spot, residentId: spot.residentId ?? null }
    : { id: spot.id, status: spot.status, ...(spot.residentId === auth.user.id ? { residentId: spot.residentId } : {}) });
  return HttpResponse.json(page(spots, request));
});

export const getResidentsV1: HttpHandler = http.get("/api/v1/residents", async ({ cookies, request }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "ADMIN") return forbidden("ADMIN_REQUIRED", "Administrator access is required.");
  const residents = getDB().users.filter((user) => user.role === "RESIDENT").map(({ id, name, email, vehicle }) => ({ id, name, email, ...(vehicle ? { vehicle: { type: vehicle.type ?? "", plate: vehicle.plate ?? "" } } : {}) }));
  return HttpResponse.json(page(residents, request));
});

export const getAdminRafflesV1: HttpHandler = http.get("/api/v1/admin/raffles", async ({ cookies, request }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "ADMIN") return forbidden("ADMIN_REQUIRED", "Administrator access is required.");
  const results = getDB().raffles.map((raffle) => ({ id: raffle.id, cycle: raffle.cycle, ranAt: raffle.ranAt, outcomes: getDB().registrations.filter((r) => r.cycle === raffle.cycle).map((r) => {
    const selected = raffle.winners.find((winner) => winner.residentId === r.residentId);
    return { residentId: r.residentId, status: selected ? "selected" as const : "not_selected" as const, spotId: selected?.spotId ?? null };
  }) }));
  return HttpResponse.json(page(results, request));
});

export const getAdminCyclesV1: HttpHandler = http.get("/api/v1/admin/cycles/list", async ({ cookies, request }) => {
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "ADMIN") return forbidden("ADMIN_REQUIRED", "Administrator access is required.");
  const completed = [...new Set(getDB().raffles.map((raffle) => raffle.cycle))].map((cycle) => ({
    id: idForCycle(cycle),
    cycle,
    registrationClosesAt: dateParts(cycle),
    state: "completed",
    count: getDB().registrations.filter((record) => record.cycle === cycle).length,
  }));
  const items = [
    { id: cycleId(), cycle: cycleName(), registrationClosesAt: dateParts(cycleName()), state, count: getDB().registrations.filter((record) => record.cycle === cycleName()).length },
    ...completed.filter((record) => record.cycle !== cycleName()),
  ];
  return HttpResponse.json(page(items, request));
});

export const transitionCycleV1: HttpHandler = http.post("/api/v1/admin/cycles/:id/:action", async ({ cookies, params, request }) => {
  if (request.headers.get("origin") !== new URL(request.url).origin) return problemResponse(403, "This request origin is not allowed.", undefined, { code: "UNTRUSTED_ORIGIN" });
  const auth = await session(cookies);
  if (!auth) return unauthorized();
  if (auth.user.role !== "ADMIN") return forbidden("ADMIN_REQUIRED", "Administrator access is required.");
  if (params.id !== cycleId()) return problemResponse(404, "Raffle cycle was not found.", undefined, { code: "CYCLE_NOT_FOUND" });
  const action = params.action;
  if (action === "start" && state === "scheduled") state = "registration_open";
  else if (action === "close" && state === "registration_open") state = "registration_closed";
  else if (action === "reopen" && state === "registration_closed") state = "registration_open";
  else if (action === "run" && state === "completed") {
    const raffle = getDB().raffles.find((entry) => entry.cycle === cycleName());
    if (!raffle) return problemResponse(404, "Stored raffle result was not found.", undefined, { code: "CYCLE_NOT_FOUND" });
    const registrations = getDB().registrations.filter((record) => record.cycle === cycleName());
    return HttpResponse.json({ id: raffle.id, cycle: raffle.cycle, ranAt: raffle.ranAt, outcomes: registrations.map((record) => {
      const selected = raffle.winners.find((winner) => winner.residentId === record.residentId);
      return { residentId: record.residentId, status: selected ? "selected" : "not_selected", spotId: selected?.spotId ?? null };
    }) });
  } else if (action === "run" && state === "registration_closed") {
    const registrations = getDB().registrations.filter((record) => record.cycle === cycleName());
    if (!registrations.length) return problemResponse(409, "This cycle has no registrations.", undefined, { code: "RAFFLE_CYCLE_EMPTY", type: "urn:parking-management:problem:raffle-cycle-empty" });
    const raffle = Raffles.run(cycleName());
    state = "completed";
    return HttpResponse.json({ id: raffle.id, cycle: raffle.cycle, ranAt: raffle.ranAt, outcomes: registrations.map((record) => {
      const selected = raffle.winners.find((winner) => winner.residentId === record.residentId);
      return { residentId: record.residentId, status: selected ? "selected" : "not_selected", spotId: selected?.spotId ?? null };
    }) });
  } else return problemResponse(409, "The requested cycle transition is not allowed in its current state.", undefined, { code: action === "run" ? "CYCLE_NOT_RUNNABLE" : "CYCLE_TRANSITION_INVALID" });
  return HttpResponse.json({ id: cycleId(), state });
});

export const raffleV1Handlers: HttpHandler[] = [getCurrentCycleV1, registerForCycleV1, getResidentHistoryV1, getSpotsV1, getResidentsV1, getAdminRafflesV1, getAdminCyclesV1, transitionCycleV1];
