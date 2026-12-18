import { EndpointsFactory } from "express-zod-api";
import { z } from "zod";
import { isAllowedFrontendOrigin, type AppConfig } from "../config.js";
import { problemDetailsResultHandler } from "../http/problem-details.js";
import { createRaffleService, RaffleServiceError } from "../services/raffle.service.js";

export type RaffleAuthApi = {
  getSession: (input: { headers: Headers }) => Promise<{ user: { id: string; role?: string | null | undefined } } | null>;
};

type RequestLike = { headers: Record<string, string | string[] | undefined> };

function requestHeaders(request: RequestLike) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  return headers;
}

function fail(status: number, code: string, message: string): never {
  throw new RaffleServiceError(message, status, code);
}

const cycleState = z.enum(["scheduled", "registration_open", "registration_closed", "completed", "expired"]);
const outcomeSchema = z.object({
  residentId: z.string(),
  status: z.enum(["selected", "not_selected"]),
  spotId: z.string().nullable(),
});
const resultSchema = z.object({
  id: z.string().uuid(),
  cycle: z.string(),
  ranAt: z.string().datetime(),
  outcomes: z.array(outcomeSchema),
});
const pageInput = z.object({
  limit: z.coerce.number().int().min(1).max(100).default(20),
  offset: z.coerce.number().int().min(0).default(0),
});
const pageOutput = <T extends z.ZodType>(item: T) => z.object({
  items: z.array(item), total: z.number().int().nonnegative(), limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
});

export function createRaffleController(authApi: RaffleAuthApi, config: AppConfig) {
  const factory = new EndpointsFactory(problemDetailsResultHandler).addExpressMiddleware(
    (_request, _response, next) => next(),
    { provider: (request, response) => ({ raffleRequest: request, raffleResponse: response }) },
  );
  const service = createRaffleService();

  const getCurrent = factory.build({
    method: "get",
    input: z.object({}),
    output: z.object({
      id: z.string().uuid(),
      cycle: z.string(),
      registrationClosesAt: z.string().datetime(),
      state: cycleState,
      regOpen: z.boolean(),
      count: z.number().int().nonnegative(),
      registered: z.boolean(),
    }),
    summary: "Get the upcoming raffle cycle and registration state",
    tag: "raffles",
    handler: async ({ ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (!["ADMIN", "RESIDENT"].includes(current.user.role ?? "")) fail(403, "FORBIDDEN", "This account cannot view raffle information.");
      return service.getCurrentCycle(current.user.role === "RESIDENT" ? current.user.id : undefined);
    },
  });

  const register = factory.build({
    method: "post",
    input: z.object({}),
    output: z.object({ registered: z.boolean(), cycle: z.string() }),
    summary: "Register the signed-in resident for the open cycle",
    tag: "raffles",
    handler: async ({ ctx }) => {
      if (!isAllowedFrontendOrigin(config.FRONTEND_ORIGINS, ctx.raffleRequest.headers.origin)) fail(403, "UNTRUSTED_ORIGIN", "This request origin is not allowed.");
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "RESIDENT") fail(403, "RESIDENT_REQUIRED", "Only residents can register for a raffle.");
      return service.register(current.user.id);
    },
  });

  const history = factory.build({
    method: "get",
    input: pageInput,
    output: pageOutput(z.object({ cycle: z.string(), result: z.enum(["Selected", "Not selected"]), spot: z.string().nullable() })),
    summary: "Get the signed-in resident's raffle history",
    tag: "resident",
    handler: async ({ input, ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "RESIDENT") fail(403, "RESIDENT_REQUIRED", "Only residents can view resident raffle history.");
      return service.history(current.user.id, { limit: input.limit, offset: input.offset });
    },
  });

  const getSpots = factory.build({
    method: "get",
    input: pageInput,
    output: pageOutput(z.object({
      id: z.string(),
      status: z.enum(["available", "assigned", "reserved", "maintenance"]),
      residentId: z.string().nullable().optional(),
    })),
    summary: "Get spot inventory visible to the signed-in user",
    tag: "spots",
    handler: async ({ input, ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (!["ADMIN", "RESIDENT"].includes(current.user.role ?? "")) fail(403, "FORBIDDEN", "This account cannot view spot inventory.");
      const page = await service.spots({ limit: input.limit, offset: input.offset });
      return { ...page, items: current.user.role === "ADMIN"
        ? page.items
        : page.items.map(({ id, status, residentId }) => ({ id, status, ...(residentId === current.user.id ? { residentId } : {}) })) };
    },
  });

  const getResidents = factory.build({
    method: "get",
    input: pageInput,
    output: z.object({
      items: z.array(z.object({
        id: z.string(), name: z.string(), email: z.string(),
        vehicle: z.object({ type: z.string(), plate: z.string() }).optional(),
      })),
      total: z.number().int().nonnegative(), limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
    }),
    summary: "List active residents for administrator review",
    tag: "admin",
    handler: async ({ input, ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "ADMIN") fail(403, "ADMIN_REQUIRED", "Administrator access is required.");
      return service.residents({ limit: input.limit, offset: input.offset });
    },
  });

  const getRaffles = factory.build({
    method: "get",
    input: pageInput,
    output: z.object({ items: z.array(resultSchema), total: z.number().int().nonnegative(), limit: z.number().int().positive(), offset: z.number().int().nonnegative() }),
    summary: "List raffle results for administrators",
    tag: "admin",
    handler: async ({ input, ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "ADMIN") fail(403, "ADMIN_REQUIRED", "Administrator access is required.");
      return service.raffles({ limit: input.limit, offset: input.offset });
    },
  });

  const getCycles = factory.build({
    method: "get",
    input: pageInput,
    output: z.object({
      items: z.array(z.object({
        id: z.string().uuid(), cycle: z.string(), registrationClosesAt: z.string().datetime(),
        state: cycleState, count: z.number().int().nonnegative(),
      })),
      total: z.number().int().nonnegative(), limit: z.number().int().positive(), offset: z.number().int().nonnegative(),
    }),
    summary: "List raffle cycles for administrator review",
    tag: "admin",
    handler: async ({ input, ctx }) => {
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "ADMIN") fail(403, "ADMIN_REQUIRED", "Administrator access is required.");
      return service.cycles({ limit: input.limit, offset: input.offset });
    },
  });

  const transitionInput = z.object({ id: z.string().uuid(), reason: z.string().trim().max(500).optional() });
  const transitionOutput = z.object({ id: z.string().uuid(), state: z.enum(["registration_open", "registration_closed"]) });
  const makeTransition = (action: "start" | "close" | "reopen") => factory.build({
    method: "post",
    input: transitionInput,
    output: transitionOutput,
    summary: `${action[0]!.toUpperCase()}${action.slice(1)} cycle registration`,
    tag: "admin",
    handler: async ({ input, ctx }) => {
      if (!isAllowedFrontendOrigin(config.FRONTEND_ORIGINS, ctx.raffleRequest.headers.origin)) fail(403, "UNTRUSTED_ORIGIN", "This request origin is not allowed.");
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "ADMIN") fail(403, "ADMIN_REQUIRED", "Administrator access is required.");
      return service.transition(input.id, current.user.id, action, input.reason);
    },
  });

  const run = factory.build({
    method: "post",
    input: z.object({ id: z.string().uuid(), reason: z.string().trim().min(1).max(500).optional() }),
    output: resultSchema,
    summary: "Run a closed raffle cycle once",
    tag: "admin",
    handler: async ({ input, ctx }) => {
      if (!isAllowedFrontendOrigin(config.FRONTEND_ORIGINS, ctx.raffleRequest.headers.origin)) fail(403, "UNTRUSTED_ORIGIN", "This request origin is not allowed.");
      const current = await authApi.getSession({ headers: requestHeaders(ctx.raffleRequest) });
      if (!current) fail(401, "UNAUTHORIZED", "A signed-in session is required.");
      if (current.user.role !== "ADMIN") fail(403, "ADMIN_REQUIRED", "Administrator access is required.");
      return service.run(input.id, current.user.id, input.reason);
    },
  });

  return {
    raffles: { current: getCurrent, register },
    resident: { "raffle-history": history },
    spots: getSpots,
    residents: getResidents,
    admin: { raffles: getRaffles, cycles: { list: getCycles, ":id": { start: makeTransition("start"), close: makeTransition("close"), reopen: makeTransition("reopen"), run } } },
  };
}
