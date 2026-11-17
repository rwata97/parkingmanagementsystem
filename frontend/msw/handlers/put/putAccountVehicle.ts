import { http, HttpResponse, type HttpHandler } from "msw";
import * as Auth from "../../../_mocks_/auth";
import { problemResponse } from "../../problemDetails";
import { hasTrustedOrigin, readBody, SESSION_COOKIE } from "../auth/shared";

export const putAccountVehicle: HttpHandler = http.put("/api/v1/account/vehicle", async ({ request, cookies }) => {
  if (!hasTrustedOrigin(request)) return problemResponse(403, "This request origin is not allowed.");
  const body = await readBody<{ type?: string; plate?: string }>(request);
  if (!body || !["car", "motorcycle", "bicycle"].includes(body.type ?? "") || !body.plate?.trim() || body.plate.trim().length > 32) {
    return problemResponse(400, "Vehicle type and plate are required.");
  }
  try {
    const vehicle = await Auth.saveVehicle(cookies[SESSION_COOKIE] ?? "", {
      type: body.type!,
      plate: body.plate.trim(),
    });
    return HttpResponse.json(vehicle, { status: 200 });
  } catch {
    return problemResponse(401, "A signed-in resident session is required.");
  }
});
