// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import Dashboard from "../pages/Dashboard.jsx";

const mockApi = vi.hoisted(() => ({
  health: vi.fn(),
  vetsCount: vi.fn(),
  pets: { list: vi.fn() },
  reservations: { list: vi.fn() },
  vet: { reservations: vi.fn() },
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
  it("counts only future reservations on the dashboard card", async () => {
    mockApi.health.mockResolvedValue({ status: "ok" });
    mockApi.vetsCount.mockResolvedValue({ count: 1 });
    mockApi.pets.list.mockResolvedValue([{ ljubimac_id: 1 }]);
    mockApi.reservations.list.mockResolvedValue([
      { rezervacija_id: 1, datum: "2000-01-01T10:00:00.000Z" },
      { rezervacija_id: 2, datum: "2099-01-15T10:00:00.000Z" },
      { rezervacija_id: 3, datum: "2099-01-16T10:00:00.000Z", status: "otkazan" },
    ]);

    renderDashboard();

    expect(await screen.findByText("Predstojeći termini")).toBeTruthy();
    expect(screen.getByRole("link", { name: "Otvori predstojeći termini" }).textContent).toContain("1");
  });

  it("renders role-appropriate metric cards as links to existing routes", async () => {
    mockApi.health.mockResolvedValue({ status: "ok" });
    mockApi.vetsCount.mockResolvedValue({ count: 2 });
    mockApi.pets.list.mockResolvedValue([{ ljubimac_id: 1 }]);
    mockApi.reservations.list.mockResolvedValue([]);

    renderDashboard("owner");

    expect(await screen.findByRole("link", { name: "Otvori moji ljubimci" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Otvori veterinari" })).toBeTruthy();
    expect(screen.getByRole("link", { name: "Otvori predstojeći termini" })).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Otvori registrovani vlasnici" })).toBeNull();
  });

  it("provides administrators a direct link to medical records", async () => {
    mockApi.health.mockResolvedValue({ status: "ok" });
    mockApi.vetsCount.mockResolvedValue({ count: 1 });
    mockApi.pets.list.mockResolvedValue([]);
    mockApi.reservations.list.mockResolvedValue([]);
    mockApi.owners.list.mockResolvedValue([]);

    renderDashboard("admin");

    expect(await screen.findByRole("link", { name: /Medicinski pregledi/ })).toBeTruthy();
  });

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
    expect(within(screen.getByRole("link", { name: "Otvori veterinari" })).getByText("0")).toBeTruthy();
    expect(mockApi.owners.list).toHaveBeenCalledTimes(1);
  });

  it("uses only assigned veterinarian appointments for sorted daily and upcoming metrics", async () => {
    const now = Date.now();
    mockApi.vet.reservations.mockResolvedValue([
      { rezervacija_id: 4, datum: new Date(now + 2 * 86400000).toISOString(), status: "CONFIRMED", pet: { ime: "Zoe" }, owner: { ime: "Mila", prezime: "Vlasnik" } },
      { rezervacija_id: 3, datum: new Date(now + 86400000).toISOString(), status: "PENDING", pet: { ime: "Rex" }, owner: { ime: "Ana", prezime: "Vlasnik" } },
      { rezervacija_id: 2, datum: new Date(now - 86400000).toISOString(), status: "COMPLETED", pet: { ime: "Luna" } },
      { rezervacija_id: 1, datum: new Date(now + 60000).toISOString(), status: "CANCELLED", pet: { ime: "Ignored" } },
    ]);

    renderDashboard("vet");

    expect(await screen.findByText("Termini danas")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Moji pregledi" })).toHaveLength(2);
    const todayMetric = screen.getByRole("link", { name: "Otvori termini danas" });
    expect(within(todayMetric).getByText("0")).toBeTruthy();
    const upcomingMetric = screen.getByRole("link", { name: "Otvori predstojeći termini" });
    expect(within(upcomingMetric).getByText("2")).toBeTruthy();
    const upcomingPanel = screen.getByRole("heading", { name: "Predstojeći pregledi" }).closest("article");
    expect(Array.from(upcomingPanel.querySelectorAll(".vet-visit-row .visit-copy strong")).map((item) => item.textContent))
      .toEqual(["Rex", "Zoe"]);
    expect(screen.queryByText("PAWS server je povezan")).toBeNull();
    expect(mockApi.vet.reservations).toHaveBeenCalledTimes(1);
    expect(mockApi.health).not.toHaveBeenCalled();
    expect(mockApi.vetsCount).not.toHaveBeenCalled();
    expect(mockApi.pets.list).not.toHaveBeenCalled();
    expect(mockApi.reservations.list).not.toHaveBeenCalled();
    expect(mockApi.owners.list).not.toHaveBeenCalled();
  });

  it("reports unavailable veterinarian appointments without requesting other resources", async () => {
    mockApi.vet.reservations.mockRejectedValue(new Error("assigned list unavailable"));
    renderDashboard("vet");

    expect((await screen.findByRole("alert")).textContent).toContain("Termini: assigned list unavailable");
    expect(screen.getAllByText("Termini trenutno nisu dostupni.")).toHaveLength(2);
    expect(mockApi.health).not.toHaveBeenCalled();
    expect(mockApi.pets.list).not.toHaveBeenCalled();
    expect(mockApi.reservations.list).not.toHaveBeenCalled();
  });
});
