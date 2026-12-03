import { fireEvent, render, screen, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { fetchAPI } from "@/lib/fetchAPI";
import { accountApi } from "@/services/accountApi";
import { AccountDeletionSection } from "./AccountDeletionSection";

vi.mock("@/lib/fetchAPI", () => ({ fetchAPI: vi.fn() }));

describe("account deletion flow", () => {
  beforeEach(() => vi.clearAllMocks());

  it("submits the confirmed password through the shared account API and completes", async () => {
    vi.mocked(fetchAPI).mockResolvedValue(undefined);
    const onDelete = vi.fn((password: string) => accountApi.deleteAccount(password));
    render(<AccountDeletionSection onDelete={onDelete} />);

    fireEvent.change(screen.getByLabelText(/Current password/), { target: { value: "secret6" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));

    await waitFor(() => expect(fetchAPI).toHaveBeenCalledWith("/api/v1/account", {
      method: "DELETE",
      body: JSON.stringify({ currentPassword: "secret6" }),
    }));
    await waitFor(() => expect(onDelete).toHaveBeenCalledWith("secret6"));
    expect(screen.queryByRole("alert")).toBeNull();
  });

  it("keeps the resident on the page and shows the API error when deletion fails", async () => {
    vi.mocked(fetchAPI).mockRejectedValue(new Error("The current password is incorrect."));
    render(<AccountDeletionSection onDelete={accountApi.deleteAccount} />);

    fireEvent.change(screen.getByLabelText(/Current password/), { target: { value: "wrong" } });
    fireEvent.click(screen.getByRole("button", { name: "Delete my account" }));

    expect(await screen.findByRole("alert")).toHaveTextContent("The current password is incorrect.");
  });
});
