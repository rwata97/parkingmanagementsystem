import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { problemResponse } from "../../problemDetails";
import { hasTrustedOrigin, readBody, setSessionCookie } from "../auth/shared";

export const postAuthSignUp: HttpHandler = http.post("/api/v1/auth/sign-up/email", async ({ request }) => {
  if (!hasTrustedOrigin(request)) return problemResponse(403, "This request origin is not allowed.");
  const body = await readBody<{ name?: string; email?: string; password?: string }>(request);
  if (!body?.name || !body.email || !body.password) {
    return problemResponse(400, "Name, email, and password are required.");
  }
  if (!/^\S+@\S+\.\S+$/.test(body.email)) return problemResponse(400, "Invalid email address");
  try {
    const auth = await Auth.register(body.name, body.email, body.password);
    const user = await Auth.me(auth.token);
    return HttpResponse.json({ token: auth.token, user }, {
      status: 200,
      headers: { "set-cookie": setSessionCookie(auth.token) },
    });
  } catch (error) {
    const message = error instanceof Error ? error.message : "Registration failed";
    if (/already in use/i.test(message)) return problemResponse(422, "User already exists. Use another email.");
    return problemResponse(400, message);
  }
});
