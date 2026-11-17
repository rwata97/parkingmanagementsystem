import { HttpResponse } from "msw";

const titles: Record<number, string> = {
  400: "Bad Request",
  401: "Unauthorized",
  403: "Forbidden",
  404: "Not Found",
  409: "Conflict",
  422: "Unprocessable Content",
  429: "Too Many Requests",
  500: "Internal Server Error",
};

export function problemResponse(status: number, detail?: string, instance?: string) {
  return HttpResponse.json({
    type: `urn:parking-management:problem:http-${status}`,
    title: titles[status] ?? "Request Failed",
    status,
    ...(status < 500 && detail ? { detail } : {}),
    ...(instance ? { instance } : {}),
  }, {
    status,
    headers: { "content-type": "application/problem+json" },
  });
}
