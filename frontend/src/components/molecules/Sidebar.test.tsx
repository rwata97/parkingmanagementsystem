import React from "react";
import { vi } from "vitest";
import { render, screen } from "@testing-library/react";
import { Sidebar } from "@/components/molecules/Sidebar";

vi.mock("@/components/auth/AuthProvider", () => ({
  useAuth: () => ({ logout: vi.fn().mockResolvedValue(undefined) }),
}));

const renderComponent = () => render(<Sidebar />);

describe("Sidebar", () => {
  it("renders the informational tip", () => {
    renderComponent();

    expect(screen.getByText(/Raffles run every 3 months/i)).toBeInTheDocument();
  });

  it("renders a sign-out button", () => {
    renderComponent();

    expect(screen.getByRole("button", { name: /sign out/i })).toBeInTheDocument();
  });
});
