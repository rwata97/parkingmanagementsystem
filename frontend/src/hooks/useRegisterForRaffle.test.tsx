import { describe, it, expect, vi, beforeEach } from "vitest";
import { renderHook } from "@testing-library/react";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";

import { useRegisterForRaffle } from "./useRegisterForRaffle";
import { fetchAPI } from "@/lib/fetchAPI";

vi.mock("@/lib/fetchAPI", () => ({
  fetchAPI: vi.fn(),
}));

const apiMock = fetchAPI as unknown as ReturnType<typeof vi.fn>;

function createWrapper(client: QueryClient) {
  return ({ children }: { children: React.ReactNode }) => (
    <QueryClientProvider client={client}>{children}</QueryClientProvider>
  );
}

describe("useRegisterForRaffle", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("calls the versioned API without accepting a resident id", async () => {
    apiMock.mockResolvedValueOnce({ ok: true });

    const queryClient = new QueryClient();
    const wrapper = createWrapper(queryClient);

    const { result } = renderHook(() => useRegisterForRaffle(), { wrapper });

    await result.current.mutateAsync();

    expect(apiMock).toHaveBeenCalledTimes(1);
    expect(apiMock).toHaveBeenCalledWith("/api/v1/raffles/register", { method: "POST" });
  });
});
