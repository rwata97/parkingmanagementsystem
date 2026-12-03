import { afterAll, beforeAll, describe, expect, it, vi } from "vitest";
import { setupServer } from "msw/node";
import { raffleV1Handlers } from "./raffleV1";
import * as Auth from "../../_mocks_/auth";
import { SESSION_COOKIE } from "./auth/shared";

const server = setupServer(...raffleV1Handlers);
const base = "http://localhost:3000";

beforeAll(() => {
  vi.stubGlobal("localStorage", { getItem: vi.fn(() => null), setItem: vi.fn() });
  server.listen({ onUnhandledRequest: "error" });
});
afterAll(() => {
  server.close();
  vi.unstubAllGlobals();
});

describe("versioned raffle mock contracts", () => {
  it("mirrors current, registration, cycle action, results, and history contracts", async () => {
    const admin = await Auth.login("admin@demo.test", "admin123");
    const resident = await Auth.login("res1@demo.test", "pass1234");
    const headers = (token: string, method?: string) => new Headers({
      cookie: `${SESSION_COOKIE}=${token}`,
      origin: base,
      ...(method ? { "content-type": "application/json" } : {}),
    });

    const currentResponse = await fetch(`${base}/api/v1/raffles/current`, { headers: headers(admin.token) });
    expect(currentResponse.status).toBe(200);
    const current = await currentResponse.json() as { id: string; cycle: string; state: string; registered: boolean };
    expect(current.id).toMatch(/^[0-9a-f-]{36}$/i);
    expect(current.registered).toBe(false);

    const start = await fetch(`${base}/api/v1/admin/cycles/${current.id}/start`, { method: "POST", headers: headers(admin.token, "POST"), body: "{}" });
    expect(start.status).toBe(200);
    expect(await start.json()).toMatchObject({ id: current.id, state: "registration_open" });

    const registrationRequest = () => fetch(`${base}/api/v1/raffles/register`, { method: "POST", headers: headers(resident.token, "POST"), body: "{}" });
    expect(await (await registrationRequest()).json()).toMatchObject({ registered: true, cycle: current.cycle });
    expect(await (await registrationRequest()).json()).toMatchObject({ registered: true, cycle: current.cycle });

    const history = await fetch(`${base}/api/v1/resident/raffle-history?limit=20&offset=0`, { headers: headers(resident.token) });
    expect(await history.json()).toMatchObject({ items: [], total: 0, limit: 20, offset: 0 });

    const close = await fetch(`${base}/api/v1/admin/cycles/${current.id}/close`, { method: "POST", headers: headers(admin.token, "POST"), body: "{}" });
    expect(close.status).toBe(200);
    const run = () => fetch(`${base}/api/v1/admin/cycles/${current.id}/run`, { method: "POST", headers: headers(admin.token, "POST"), body: "{}" });
    const resultResponse = await run();
    expect(resultResponse.status).toBe(200);
    const result = await resultResponse.json() as { id: string; cycle: string; ranAt: string; outcomes: Array<{ residentId: string; status: string; spotId: string | null }> };
    expect(result).toMatchObject({ cycle: current.cycle, outcomes: [{ residentId: resident.userId, status: "selected" }] });
    expect((await (await run()).json() as { id: string }).id).toBe(result.id);

    const finalHistory = await fetch(`${base}/api/v1/resident/raffle-history?limit=20&offset=0`, { headers: headers(resident.token) });
    expect(await finalHistory.json()).toMatchObject({ items: [{ cycle: current.cycle, result: "Selected" }], total: 1, limit: 20, offset: 0 });
  });
});
