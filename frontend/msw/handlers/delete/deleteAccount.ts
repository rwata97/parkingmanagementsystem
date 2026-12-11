import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { problemResponse } from "../../problemDetails";
import { clearSessionCookie, hasTrustedOrigin, readBody, SESSION_COOKIE } from "../auth/shared";

export const deleteAccount: HttpHandler = http.delete("/api/v1/account", async ({ request, cookies }) => {
  if (!hasTrustedOrigin(request)) return problemResponse(403, "This request origin is not allowed.");
  const body = await readBody<{ currentPassword?: string }>(request);
  if (!body?.currentPassword) return problemResponse(400, "Current password is required.");
  try {
    await Auth.deleteAccount(cookies[SESSION_COOKIE] ?? "", body.currentPassword);
    return new HttpResponse(null, { status: 204, headers: { "set-cookie": clearSessionCookie() } });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Account deletion failed.";
    if (/password/i.test(message)) return problemResponse(400, "The current password is incorrect.");
    return problemResponse(401, "A signed-in session is required.");
  }
});
