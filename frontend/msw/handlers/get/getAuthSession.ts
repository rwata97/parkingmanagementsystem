import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { SESSION_COOKIE } from "../auth/shared";

export const getAuthSession: HttpHandler = http.get("/api/v1/auth/get-session", async ({ cookies }) => {
  const session = await Auth.getSession(cookies[SESSION_COOKIE] ?? "");
  return HttpResponse.json(session, {
    status: 200,
    headers: { "cache-control": "no-store", pragma: "no-cache" },
  });
});
