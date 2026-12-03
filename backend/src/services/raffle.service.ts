import {
  currentCycle,
  executeRaffle,
  listAdminRaffles,
  listAdminCycles,
  listResidents,
  listSpots,
  provisionUpcomingCycle,
  registerForCurrentCycle,
  residentHistory,
  transitionCycle,
  type CycleTransition,
} from "../models/raffle.model.js";

export class RaffleServiceError extends Error {
  constructor(
    message: string,
    readonly statusCode: number,
    readonly code: string,
    readonly problemType = `urn:parking-management:problem:${code.toLowerCase().replaceAll("_", "-")}`,
  ) {
    super(message);
    this.name = "RaffleServiceError";
  }
}

function fail(message: string, status: number, code: string, problemType?: string): never {
  throw new RaffleServiceError(message, status, code, problemType);
}

export function createRaffleService() {
  return {
    async getCurrentCycle(residentId?: string) {
      const cycle = await currentCycle(residentId);
      if (!cycle) fail("No upcoming raffle cycle is available.", 404, "CYCLE_NOT_FOUND");
      return cycle;
    },

    async register(residentId: string) {
      const result = await registerForCurrentCycle(residentId);
      if (result.kind === "closed") fail("Registration is not open for the current cycle.", 409, "CYCLE_REGISTRATION_CLOSED");
      if (result.kind === "not-found") fail("No upcoming raffle cycle is available.", 404, "CYCLE_NOT_FOUND");
      return { registered: true, cycle: result.cycle };
    },

    async transition(cycleId: string, actorId: string, action: CycleTransition, reason?: string) {
      const result = await transitionCycle(cycleId, actorId, action, reason ?? `Administrator ${action} cycle registration.`);
      if (result === "not-found") fail("Raffle cycle was not found.", 404, "CYCLE_NOT_FOUND");
      if (result === "expired") fail("The registration deadline has passed; the cycle was closed or expired.", 409, "CYCLE_DEADLINE_PASSED");
      if (result === "invalid") fail("The requested cycle transition is not allowed in its current state.", 409, "CYCLE_TRANSITION_INVALID");
      return { id: cycleId, state: action === "start" || action === "reopen" ? "registration_open" as const : "registration_closed" as const };
    },

    async run(cycleId: string, actorId: string, reason?: string) {
      const result = await executeRaffle(cycleId, actorId, reason ?? "Manual raffle execution.");
      if (result.kind === "not-found") fail("Raffle cycle was not found.", 404, "CYCLE_NOT_FOUND");
      if (result.kind === "not-closed") fail("Only a closed cycle can be run.", 409, "CYCLE_NOT_RUNNABLE");
      if (result.kind === "empty") fail("This cycle has no registrations.", 409, "RAFFLE_CYCLE_EMPTY", "urn:parking-management:problem:raffle-cycle-empty");
      return result.result;
    },

    history: residentHistory,
    spots: listSpots,
    residents: listResidents,
    raffles: listAdminRaffles,
    cycles: listAdminCycles,
    ensureUpcomingCycle: provisionUpcomingCycle,
  };
}
