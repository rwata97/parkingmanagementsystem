import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { problemResponse } from "../../problemDetails";
import { hasTrustedOrigin, readBody, setSessionCookie } from "../auth/shared";

export const postAuthSignIn: HttpHandler = http.post("/api/v1/auth/sign-in/email", async ({ request }) => {
  if (!hasTrustedOrigin(request)) return problemResponse(403, "This request origin is not allowed.");
  const body = await readBody<{ email?: string; password?: string }>(request);
  if (!body?.email || !body.password) return problemResponse(400, "Email and password are required.");
  try {
    const auth = await Auth.login(body.email, body.password);
    const user = await Auth.me(auth.token);
    return HttpResponse.json({ token: auth.token, user }, {
      status: 200,
      headers: { "set-cookie": setSessionCookie(auth.token) },
    });
  } catch {
    return problemResponse(401, "Invalid email or password");
  }
});
