import React from "react";
import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook, waitFor } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { accountApi } from "@/services/accountApi";
import { useCurrentUser, useLogin, useRegister, useLogout, useDeleteAccount, type User } from "./useAuthQuery";

vi.mock("@/services/accountApi", () => ({
  accountApi: {
    currentUser: vi.fn(),
    signIn: vi.fn(),
    signUp: vi.fn(),
    signOut: vi.fn(),
    deleteAccount: vi.fn(),
    saveVehicle: vi.fn(),
  },
}));

function createWrapper(client = new QueryClient()) {
  return function Wrapper({ children }: { children: React.ReactNode }) {
    return <QueryClientProvider client={client}>{children}</QueryClientProvider>;
  };
}

const api = vi.mocked(accountApi);

describe("auth hooks use the shared account API service", () => {
  beforeEach(() => vi.clearAllMocks());

  it("loads the current user from the service", async () => {
    const user: User = { id: "u1", name: "Alice", email: "alice@example.com", role: "RESIDENT" };
    api.currentUser.mockResolvedValueOnce(user);
    const { result } = renderHook(() => useCurrentUser(), { wrapper: createWrapper() });
    await waitFor(() => expect(result.current.isSuccess).toBe(true));
    expect(api.currentUser).toHaveBeenCalledOnce();
    expect(result.current.data).toEqual(user);
  });

  it("signs in through the service and invalidates the current user", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    api.signIn.mockResolvedValueOnce({ token: "session", role: "ADMIN", userId: "u1", name: "Alice" });
    const { result } = renderHook(() => useLogin(), { wrapper: createWrapper(queryClient) });
    const credentials = { email: "alice@example.com", password: "secret6" };
    await result.current.mutateAsync(credentials);
    expect(api.signIn).toHaveBeenCalledWith(credentials);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["auth", "me"] });
  });

  it("registers with optional vehicle details through the service", async () => {
    const queryClient = new QueryClient();
    const invalidate = vi.spyOn(queryClient, "invalidateQueries");
    api.signUp.mockResolvedValueOnce({ token: "session", role: "RESIDENT", userId: "u2", name: "Bob" });
    const { result } = renderHook(() => useRegister(), { wrapper: createWrapper(queryClient) });
    const input = {
      name: "Bob",
      email: "bob@example.com",
      password: "secret6",
      vehicle: { type: "car" as const, plate: "ABC123" },
    };
    await result.current.mutateAsync(input);
    expect(api.signUp).toHaveBeenCalledWith(input);
    expect(invalidate).toHaveBeenCalledWith({ queryKey: ["auth", "me"] });
  });

  it("signs out and clears authenticated query state", async () => {
    const queryClient = new QueryClient();
    const remove = vi.spyOn(queryClient, "removeQueries");
    api.signOut.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useLogout(), { wrapper: createWrapper(queryClient) });
    await result.current.mutateAsync();
    expect(api.signOut).toHaveBeenCalledOnce();
    expect(remove).toHaveBeenCalledWith({ queryKey: ["auth"] });
  });

  it("deletes the signed-in account through the service and clears auth state", async () => {
    const queryClient = new QueryClient();
    const remove = vi.spyOn(queryClient, "removeQueries");
    api.deleteAccount.mockResolvedValueOnce(undefined);
    const { result } = renderHook(() => useDeleteAccount(), { wrapper: createWrapper(queryClient) });
    await result.current.mutateAsync("resident-password");
    expect(api.deleteAccount).toHaveBeenCalledWith("resident-password");
    expect(remove).toHaveBeenCalledWith({ queryKey: ["auth"] });
  });
});
