import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { problemResponse } from "../../problemDetails";
import { clearSessionCookie, hasTrustedOrigin, SESSION_COOKIE } from "../auth/shared";

export const postAuthSignOut: HttpHandler = http.post("/api/v1/auth/sign-out", async ({ request, cookies }) => {
  if (!hasTrustedOrigin(request)) return problemResponse(403, "This request origin is not allowed.");
  await Auth.logout(cookies[SESSION_COOKIE] ?? "");
  return HttpResponse.json({ success: true }, {
    status: 200,
    headers: { "set-cookie": clearSessionCookie() },
  });
});
