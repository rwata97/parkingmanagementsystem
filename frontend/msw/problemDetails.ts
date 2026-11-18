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

export function problemResponse(status: number, detail?: string, instance?: string, problem?: { code?: string; type?: string }) {
  return HttpResponse.json({
    type: problem?.type ?? (problem?.code
      ? `urn:parking-management:problem:${problem.code.toLowerCase().replaceAll("_", "-")}`
      : `urn:parking-management:problem:http-${status}`),
    title: titles[status] ?? "Request Failed",
    status,
    ...(problem?.code ? { code: problem.code } : {}),
    ...(status < 500 && detail ? { detail } : {}),
    ...(instance ? { instance } : {}),
  }, {
    status,
    headers: { "content-type": "application/problem+json" },
  });
}
