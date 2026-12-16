// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "../pages/Dashboard.jsx";

const mockApi = vi.hoisted(() => ({
  health: vi.fn(),
  vetsCount: vi.fn(),
  pets: { list: vi.fn() },
  reservations: { list: vi.fn() },
  owners: { list: vi.fn() },
}));

vi.mock("../api.js", () => ({
  default: mockApi,
  getApiError: (error) => error?.message || "Unexpected error",
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const renderDashboard = (role = "owner") => render(
  <MemoryRouter>
    <Dashboard session={{ role, user: { ime: "Mila" } }} />
  </MemoryRouter>,
);

describe("dashboard data", () => {
  it("renders metrics and the nearest future visit from successful API results", async () => {
    mockApi.health.mockResolvedValue({ status: "ok" });
    mockApi.vetsCount.mockResolvedValue({ count: 2 });
    mockApi.pets.list.mockResolvedValue([{ ljubimac_id: 1 }, { ljubimac_id: 2 }]);
    mockApi.reservations.list.mockResolvedValue([{
      rezervacija_id: 3,
      datum: "2099-01-15T10:00:00.000Z",
      pet: { ime: "Luna" },
      vet: { ime: "Ana", prezime: "Test" },
    }]);

    renderDashboard();

    await waitFor(() => {
      expect(document.querySelector(".connection-line").textContent).toContain("PAWS server je povezan");
    });
    expect(screen.getByText("Luna")).toBeTruthy();
    expect(screen.getAllByText("2")).toHaveLength(2);
    expect(screen.getByText("Veterinari")).toBeTruthy();
    expect(mockApi.owners.list).not.toHaveBeenCalled();
  });

  it("shows a clear unavailable-data message and keeps other metrics available", async () => {
    mockApi.health.mockRejectedValue(new Error("offline"));
    mockApi.vetsCount.mockResolvedValue({ count: 0 });
    mockApi.pets.list.mockResolvedValue([{ ljubimac_id: 1 }]);
    mockApi.reservations.list.mockRejectedValue(new Error("timeout"));

    renderDashboard("admin");

    const alert = await screen.findByRole("alert");
    expect(alert.textContent).toContain("Veza sa serverom: offline");
    expect(alert.textContent).toContain("Rezervacije: timeout");
    expect(screen.getByText("Termini trenutno nisu dostupni.")).toBeTruthy();
    expect(screen.getByText("0")).toBeTruthy();
    expect(mockApi.owners.list).toHaveBeenCalledTimes(1);
  });
});
