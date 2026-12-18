import { EndpointsFactory } from "express-zod-api";
import { z } from "zod";
import { isAllowedFrontendOrigin, type AppConfig } from "../config.js";
import { problemDetailsResultHandler } from "../http/problem-details.js";
import { AccountServiceError, createAccountService } from "../services/account.service.js";

export type AccountAuthApi = {
  getSession: (input: { headers: Headers }) => Promise<{ user: { id: string; role?: string | null | undefined } } | null>;
  verifyPassword: (input: { headers: Headers; body: { password: string } }) => Promise<unknown>;
  signOut: (input: { headers: Headers; asResponse: true }) => Promise<Response>;
};

function requestHeaders(request: { headers: Record<string, string | string[] | undefined> }) {
  const headers = new Headers();
  for (const [key, value] of Object.entries(request.headers)) {
    if (typeof value === "string") headers.set(key, value);
    else if (Array.isArray(value)) headers.set(key, value.join(", "));
  }
  return headers;
}

function fail(statusCode: number, message: string): never {
  throw new AccountServiceError(message, statusCode);
}

export function createAccountController(authApi: AccountAuthApi, config: AppConfig) {
  const factory = new EndpointsFactory(problemDetailsResultHandler).addExpressMiddleware(
    (_request, _response, next) => next(),
    { provider: (request, response) => ({ accountRequest: request, accountResponse: response }) },
  );
  const service = createAccountService();

  const removeAccount = factory.build({
    method: "delete",
    input: z.object({ currentPassword: z.string().min(1) }),
    output: z.object({}),
    statusCode: 204,
    summary: "Delete the signed-in resident account while retaining raffle history",
    tag: "account",
    handler: async ({ input, ctx }) => {
      const { accountRequest: request, accountResponse: response } = ctx;
      if (!isAllowedFrontendOrigin(config.FRONTEND_ORIGINS, request.headers.origin)) {
        fail(403, "This request origin is not allowed.");
      }

      const headers = requestHeaders(request);
      const current = await authApi.getSession({ headers });
      if (!current) fail(401, "A signed-in session is required.");
      if (current.user.role !== "RESIDENT") fail(403, "Only residents can delete their own account.");

      try {
        await authApi.verifyPassword({ headers, body: { password: input.currentPassword } });
      } catch (error) {
        if (error instanceof Error && /invalid password/i.test(error.message)) {
          fail(400, "The current password is incorrect.");
        }
        throw error;
      }

      await service.deleteResident(current.user.id);
      const signedOut = await authApi.signOut({ headers, asResponse: true });
      const cookies = signedOut.headers.getSetCookie();
      if (cookies.length) response.setHeader("Set-Cookie", cookies);
      response.status(204);
      return {};
    },
  });

  const saveVehicle = factory.build({
    method: "put",
    input: z.object({
      type: z.enum(["car", "motorcycle", "bicycle"]),
      plate: z.string().trim().min(1).max(32),
    }),
    output: z.object({ type: z.enum(["car", "motorcycle", "bicycle"]), plate: z.string() }),
    summary: "Save the signed-in resident's vehicle",
    tag: "account",
    handler: async ({ input, ctx }) => {
      const { accountRequest: request } = ctx;
      if (!isAllowedFrontendOrigin(config.FRONTEND_ORIGINS, request.headers.origin)) {
        fail(403, "This request origin is not allowed.");
      }
      const current = await authApi.getSession({ headers: requestHeaders(request) });
      if (!current) fail(401, "A signed-in session is required.");
      if (current.user.role !== "RESIDENT") fail(403, "Only residents can manage a vehicle.");
      const vehicle = await service.saveVehicle(current.user.id, input);
      if (!vehicle) fail(500, "Vehicle details could not be saved.");
      return { type: vehicle.type as "car" | "motorcycle" | "bicycle", plate: vehicle.plate };
    },
  });

  return removeAccount.nest({ vehicle: saveVehicle });
}
