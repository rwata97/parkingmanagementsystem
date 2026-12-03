import { beforeEach, describe, expect, it, vi } from "vitest";
import { accountApi } from "./accountApi";
import { fetchAPI } from "@/lib/fetchAPI";

vi.mock("@/lib/fetchAPI", () => ({ fetchAPI: vi.fn() }));

const fetchMock = vi.mocked(fetchAPI);

describe("account API contract", () => {
  beforeEach(() => vi.clearAllMocks());

  it("reads the Better Auth session and maps its user", async () => {
    const user = { id: "u1", name: "Alice", email: "alice@example.com", role: "RESIDENT" as const };
    fetchMock.mockResolvedValueOnce({ session: { id: "s1" }, user });
    await expect(accountApi.currentUser()).resolves.toEqual(user);
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/get-session");
  });

  it("uses Better Auth sign-in and adapts its response to the existing UI result", async () => {
    const user = { id: "u1", name: "Alice", email: "alice@example.com", role: "ADMIN" as const };
    fetchMock.mockResolvedValueOnce({ token: "signed-session", user });
    await expect(accountApi.signIn({ email: user.email, password: "secret6" })).resolves.toEqual({
      token: "signed-session",
      role: "ADMIN",
      userId: "u1",
      name: "Alice",
    });
    expect(fetchMock).toHaveBeenCalledWith("/api/v1/auth/sign-in/email", {
      method: "POST",
      body: JSON.stringify({ email: user.email, password: "secret6" }),
    });
  });

  it("registers through Better Auth and stores the optional vehicle under the session identity", async () => {
    const user = { id: "u2", name: "Bob", email: "bob@example.com", role: "RESIDENT" as const };
    const vehicle = { type: "car" as const, plate: "ABC123" };
    fetchMock
      .mockResolvedValueOnce({ token: "signed-session", user })
      .mockResolvedValueOnce(vehicle);
    await expect(accountApi.signUp({
      name: user.name,
      email: user.email,
      password: "secret6",
      vehicle,
    })).resolves.toEqual({ token: "signed-session", role: "RESIDENT", userId: "u2", name: "Bob", vehicle });
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/v1/auth/sign-up/email", {
      method: "POST",
      body: JSON.stringify({ name: user.name, email: user.email, password: "secret6" }),
    });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/account/vehicle", {
      method: "PUT",
      body: JSON.stringify(vehicle),
    });
  });

  it("uses the same versioned sign-out and deletion contracts in every mode", async () => {
    fetchMock.mockResolvedValue(undefined);
    await accountApi.signOut();
    await accountApi.deleteAccount("resident-password");
    expect(fetchMock).toHaveBeenNthCalledWith(1, "/api/v1/auth/sign-out", { method: "POST" });
    expect(fetchMock).toHaveBeenNthCalledWith(2, "/api/v1/account", {
      method: "DELETE",
      body: JSON.stringify({ currentPassword: "resident-password" }),
    });
  });
});
