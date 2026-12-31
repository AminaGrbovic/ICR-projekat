// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ExaminationFormDialog from "../components/ExaminationFormDialog.jsx";
import HealthRecordDialog from "../components/HealthRecordDialog.jsx";
import ExaminationsPage from "../pages/ExaminationsPage.jsx";
import { calendarDateKey, formatCalendarDate } from "../utils/calendarDate.js";

const mockApi = vi.hoisted(() => ({
  vet: { medicines: vi.fn() },
  pets: { examinations: vi.fn(), list: vi.fn() },
  vets: { list: vi.fn() },
  examinations: { list: vi.fn(), get: vi.fn(), create: vi.fn() },
}));

vi.mock("../api.js", () => ({
  default: mockApi,
  getApiError: (error) => error?.message || "Unexpected error",
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe("medical examination UI", () => {
  it("formats a follow-up as its original calendar date without timezone shifting", () => {
    const date = "2026-03-22T23:30:00.000-05:00";
    expect(calendarDateKey(date)).toBe("2026-03-22");
    expect(formatCalendarDate(date)).toContain("22");
    expect(formatCalendarDate(date)).not.toContain("23");
  });

  it("validates the required findings and submits optional decimal measurements and selected medicine", async () => {
    mockApi.vet.medicines.mockResolvedValue([{ lijek_id: 7, naziv: "Antibiotik" }]);
    const onSubmit = vi.fn().mockResolvedValue({});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(
      <ExaminationFormDialog
        reservation={{ rezervacija_id: 23, pet: { ime: "Rex", vrsta: "Pas", tezina: 12 }, owner: { ime: "Mila", prezime: "Vlasnik" } }}
        onClose={vi.fn()}
        onSubmit={onSubmit}
      />,
    );

    fireEvent.submit(document.querySelector(".examination-form-modal form"));
    expect(await screen.findByText("Razlog dolaska je obavezno polje.")).toBeTruthy();
    expect(onSubmit).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText(/Razlog dolaska/), { target: { value: "Kontrolni pregled" } });
    fireEvent.change(screen.getByLabelText(/Nalaz/), { target: { value: "Stanje uredno" } });
    fireEvent.change(screen.getByLabelText(/Dijagnoza/), { target: { value: "Bez promjena" } });
    fireEvent.change(screen.getByLabelText("Težina pri pregledu (kg)"), { target: { value: "12,5" } });
    fireEvent.change(screen.getByLabelText("Temperatura (°C)"), { target: { value: "38,4" } });
    fireEvent.click(screen.getByRole("button", { name: "Dodaj lijek" }));
    await screen.findByRole("option", { name: "Antibiotik" });
    fireEvent.change(screen.getByLabelText(/Naziv lijeka/), { target: { value: "7" } });
    fireEvent.change(screen.getByLabelText(/Doza/), { target: { value: "1 tableta" } });
    fireEvent.change(screen.getByLabelText(/Učestalost/), { target: { value: "Dva puta dnevno" } });
    fireEvent.change(screen.getByLabelText(/Trajanje/), { target: { value: "5 dana" } });
    fireEvent.click(screen.getByRole("button", { name: "Sačuvaj pregled" }));

    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({
      rezervacija_id: 23,
      razlog_dolaska: "Kontrolni pregled",
      nalaz: "Stanje uredno",
      dijagnoza: "Bez promjena",
      tezina: 12.5,
      temperatura: 38.4,
      lijekovi: [{ lijek_id: 7, doza: "1 tableta", ucestalost: "Dva puta dnevno", trajanje: "5 dana" }],
    }));
    expect(onSubmit.mock.calls[0][0]).not.toHaveProperty("ljubimac_id");
    expect(window.confirm).toHaveBeenCalledTimes(1);
  });

  it("loads an owner's pet history and opens a full examination without exposing IDs", async () => {
    const historyRecord = {
      pregled_id: 91,
      datum_pregleda: "2025-11-02T10:00:00.000Z",
      razlog_dolaska: "Kontrola",
      dijagnoza: "Uredan nalaz",
      veterinar: { ime: "Ana", prezime: "Test" },
      lijekovi: [],
    };
    mockApi.pets.examinations.mockResolvedValue([historyRecord]);
    mockApi.examinations.get.mockResolvedValue({
      ...historyRecord,
      pet: { ime: "Rex" },
      nalaz: "Bez odstupanja",
    });
    render(<HealthRecordDialog pet={{ ljubimac_id: 3, ime: "Rex", vrsta: "Pas" }} onClose={vi.fn()} />);

    fireEvent.click(await screen.findByRole("button", { name: /Kontrola/ }));
    expect(await screen.findByText("Bez odstupanja")).toBeTruthy();
    expect(screen.getByText("Uredan nalaz")).toBeTruthy();
    expect(screen.queryByText("91")).toBeNull();
    expect(mockApi.pets.examinations).toHaveBeenCalledWith(3);
    expect(mockApi.examinations.get).toHaveBeenCalledWith(91);
  });

  it("shows scoped examination records and fetches record details for the veterinary list", async () => {
    mockApi.examinations.list.mockResolvedValue([{
      pregled_id: 8,
      datum_pregleda: "2026-04-04T10:00:00.000Z",
      razlog_dolaska: "Pregled",
      dijagnoza: "Alergija",
      pet: { ime: "Luna" },
      veterinar: { ime: "Ana", prezime: "Test" },
      lijekovi: [],
    }]);
    mockApi.examinations.get.mockResolvedValue({
      pregled_id: 8,
      datum_pregleda: "2026-04-04T10:00:00.000Z",
      razlog_dolaska: "Pregled",
      nalaz: "Koža blago iritirana",
      dijagnoza: "Alergija",
      pet: { ime: "Luna" },
      lijekovi: [],
    });
    render(<MemoryRouter><ExaminationsPage role="vet" /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("button", { name: /Luna · Pregled/ }));
    expect(await screen.findByText("Koža blago iritirana")).toBeTruthy();
    expect(screen.queryByText("8")).toBeNull();
    expect(mockApi.examinations.list).toHaveBeenCalledWith({});
    expect(mockApi.examinations.get).toHaveBeenCalledWith(8);
  });
});
