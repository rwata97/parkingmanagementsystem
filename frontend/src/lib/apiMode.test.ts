import { describe, expect, it, vi } from "vitest";
import { detectApiMode } from "./apiMode";

describe("detectApiMode", () => {
  it("selects the backend only when API and database readiness are healthy", async () => {
    const probe = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "ok",
      database: "ok",
    }), { status: 200 }));
    await expect(detectApiMode("development", probe)).resolves.toBe("backend");
    expect(probe).toHaveBeenCalledWith("/api/v1/health", { credentials: "include" });
  });

  it("selects mocks for degraded or unreachable APIs", async () => {
    const degraded = vi.fn().mockResolvedValue(new Response(JSON.stringify({
      status: "degraded",
      database: "unavailable",
    }), { status: 503 }));
    const unreachable = vi.fn().mockRejectedValue(new TypeError("Failed to fetch"));
    await expect(detectApiMode("development", degraded)).resolves.toBe("mock");
    await expect(detectApiMode("development", unreachable)).resolves.toBe("mock");
  });

  it("does not enable mocks outside development", async () => {
    const probe = vi.fn();
    await expect(detectApiMode("production", probe)).resolves.toBe("backend");
    expect(probe).not.toHaveBeenCalled();
  });
});
