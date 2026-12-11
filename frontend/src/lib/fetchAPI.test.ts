import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiError, fetchAPI } from "./fetchAPI";

describe("fetchAPI problem handling", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("preserves RFC 9457 metadata and validation errors", async () => {
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response(JSON.stringify({
      type: "urn:parking-management:problem:validation-failed",
      title: "Bad Request", status: 400, detail: "Input is invalid", instance: "/api/v1/raffles",
      errors: [{ path: "email", code: "invalid_format", message: "Enter a valid email." }],
    }), { status: 400, headers: { "content-type": "application/problem+json" } })));
    await expect(fetchAPI("/api/v1/raffles")).rejects.toMatchObject({
      name: "ApiError", status: 400, type: "urn:parking-management:problem:validation-failed",
      detail: "Input is invalid", instance: "/api/v1/raffles", errors: [{ path: "email" }],
    });
  });

  it("uses a safe typed error for unreachable servers and malformed success bodies", async () => {
    vi.stubGlobal("fetch", vi.fn().mockRejectedValue(new TypeError("private low-level detail")));
    await expect(fetchAPI("/api/v1/raffles")).rejects.toMatchObject({
      name: "ApiError", status: 0, detail: "Unable to reach the server. Check your connection and try again.",
    });

    vi.stubGlobal("fetch", vi.fn().mockResolvedValue(new Response("not-json", { status: 200 })));
    await expect(fetchAPI("/api/v1/raffles")).rejects.toBeInstanceOf(ApiError);
  });
});
