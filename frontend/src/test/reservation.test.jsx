// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import ReservationPage from "../pages/ReservationPage.jsx";
import { calendarDateKey } from "../utils/calendarDate.js";

const mockApi = vi.hoisted(() => ({
  reservations: {
    list: vi.fn(),
    availability: vi.fn(),
    create: vi.fn(),
    remove: vi.fn(),
    changeStatus: vi.fn(),
  },
  vet: { reservations: vi.fn(), medicines: vi.fn() },
  pets: { list: vi.fn() },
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

describe("reservation specialization filtering", () => {
  it("filters veterinarians by pet category and resets the veterinarian and time", async () => {
    mockApi.reservations.list.mockResolvedValue([]);
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 1, ime: "Rex", vrsta: "Pas", kategorija: "Kućni ljubimci" },
      { ljubimac_id: 2, ime: "Piki", vrsta: "Papagaj", kategorija: "Egzotični ljubimci" },
    ]);
    mockApi.vets.list.mockResolvedValue([
      { veterinar_id: 10, ime: "Ana", prezime: "Anić", specijalizacija: "Kućni ljubimci" },
      { veterinar_id: 11, ime: "Marko", prezime: "Marić", specijalizacija: "Egzotični ljubimci" },
    ]);
    mockApi.reservations.availability.mockResolvedValue({ zauzeti_termini: [] });

    render(
      <MemoryRouter>
        <ReservationPage role="owner" toast={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Zakaži pregled" }));
    const petSelect = screen.getByLabelText("Ljubimac");
    const vetSelect = screen.getByLabelText("Veterinar");

    expect(within(petSelect).getByRole("option", { name: "Rex", exact: true })).toBeTruthy();
    fireEvent.change(petSelect, { target: { value: "1" } });
    expect(screen.queryByText(/Ljubimac: Rex · Kategorija:/)).toBeNull();
    expect(within(vetSelect).getByRole("option", { name: /Ana Anić/ })).toBeTruthy();
    expect(within(vetSelect).queryByRole("option", { name: /Marko Marić/ })).toBeNull();

    fireEvent.change(vetSelect, { target: { value: "10" } });
    await waitFor(() => expect(mockApi.reservations.availability).toHaveBeenCalledWith("10", expect.any(String)));

    fireEvent.change(petSelect, { target: { value: "2" } });
    expect(vetSelect.value).toBe("");
    expect(screen.queryByText(/Ljubimac: Piki · Kategorija:/)).toBeNull();
    expect(within(vetSelect).getByRole("option", { name: /Marko Marić/ })).toBeTruthy();
  });

  describe("veterinarian reservations", () => {
    it("records a past confirmed appointment and refreshes the medical record list", async () => {
      const visit = {
        rezervacija_id: 24,
        ljubimac_id: 6,
        datum: new Date(Date.now() - 2 * 60 * 1000).toISOString(),
        status: "CONFIRMED",
        pet: { ime: "Rex", vrsta: "Pas", tezina: 12 },
        owner: { ime: "Mila", prezime: "Vlasnik" },
      };
      mockApi.vet.reservations.mockResolvedValue([visit]);
      mockApi.examinations.list.mockResolvedValue([]);
      mockApi.examinations.create.mockResolvedValue({ pregled_id: 30 });
      mockApi.vet.medicines.mockResolvedValue([]);
      vi.spyOn(window, "confirm").mockReturnValue(true);

      render(
        <MemoryRouter>
          <ReservationPage role="vet" toast={vi.fn()} />
        </MemoryRouter>,
      );

      fireEvent.click(await screen.findByRole("button", { name: "Lista" }));
      fireEvent.click(screen.getByRole("tab", { name: "Istorija termina" }));
      fireEvent.click(await screen.findByRole("button", { name: /Rex/ }));
      fireEvent.click(await screen.findByRole("button", { name: "Evidentiraj pregled" }));

      fireEvent.change(screen.getByLabelText(/Razlog dolaska/), { target: { value: "Kontrola" } });
      fireEvent.change(screen.getByLabelText(/Nalaz/), { target: { value: "Uredan" } });
      fireEvent.change(screen.getByLabelText(/Dijagnoza/), { target: { value: "Bez promjena" } });
      fireEvent.click(screen.getByRole("button", { name: "Sačuvaj pregled" }));

      await waitFor(() => expect(mockApi.examinations.create).toHaveBeenCalledWith(expect.objectContaining({
        rezervacija_id: 24,
        razlog_dolaska: "Kontrola",
        nalaz: "Uredan",
        dijagnoza: "Bez promjena",
      })));
      await waitFor(() => expect(mockApi.examinations.list).toHaveBeenCalledTimes(2));
      expect(mockApi.vet.reservations).toHaveBeenCalledTimes(2);
    });

    it("loads assigned appointments only and keeps calendar and history read-only", async () => {
      const tomorrow = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
      const later = new Date(Date.now() + 2 * 24 * 60 * 60 * 1000).toISOString();
      const yesterday = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
      const older = new Date(Date.now() - 3 * 24 * 60 * 60 * 1000).toISOString();
      mockApi.vet.reservations.mockResolvedValue([
        {
          rezervacija_id: 14, datum: later, status: "CONFIRMED",
          pet: { ime: "Nala", vrsta: "Pas" }, owner: { ime: "Sara", prezime: "Vlasnik" },
        },
        {
          rezervacija_id: 13, datum: older, status: "COMPLETED",
          pet: { ime: "Bella", vrsta: "Pas" }, owner: { ime: "Ena", prezime: "Vlasnik" },
        },
        {
          rezervacija_id: 12, datum: tomorrow, status: "CONFIRMED",
          pet: { ime: "Rex", vrsta: "Pas", kategorija: "Kućni ljubimci", rasa: "Mješanac", pol: "Mužjak", tezina: 12 },
          owner: { ime: "Mila", prezime: "Vlasnik" },
        },
        {
          rezervacija_id: 11, datum: yesterday, status: "COMPLETED",
          pet: { ime: "Luna", vrsta: "Mačka" }, owner: { ime: "Ana", prezime: "Vlasnik" },
        },
      ]);
      mockApi.examinations.list.mockResolvedValue([]);

      const { container } = render(
        <MemoryRouter>
          <ReservationPage role="vet" toast={vi.fn()} />
        </MemoryRouter>,
      );

      expect(await screen.findByText("Kalendar pregleda")).toBeTruthy();
      expect(mockApi.vet.reservations).toHaveBeenCalledTimes(1);
      expect(mockApi.reservations.list).not.toHaveBeenCalled();
      expect(mockApi.pets.list).not.toHaveBeenCalled();
      expect(mockApi.vets.list).not.toHaveBeenCalled();
      expect(screen.queryByRole("button", { name: "Zakaži pregled" })).toBeNull();
      expect(screen.queryByLabelText("Filter veterinar")).toBeNull();
      expect(screen.queryByText(/#(11|12)/)).toBeNull();

      fireEvent.click(screen.getByRole("button", { name: "Lista" }));
      expect(await screen.findByText("Rex")).toBeTruthy();
      expect(screen.getByText("Mila Vlasnik")).toBeTruthy();
      expect(Array.from(container.querySelectorAll(".appointment-card h3")).map((item) => item.textContent))
        .toEqual(["Rex", "Nala"]);
      expect(screen.queryByRole("button", { name: "Otkaži termin" })).toBeNull();
      fireEvent.click(screen.getByRole("tab", { name: "Istorija termina" }));
      expect(await screen.findByText("Luna")).toBeTruthy();
      expect(screen.getByText("Ana Vlasnik")).toBeTruthy();
      expect(Array.from(container.querySelectorAll(".appointment-card h3")).map((item) => item.textContent))
        .toEqual(["Luna", "Bella"]);

      fireEvent.click(screen.getByRole("button", { name: /Luna/ }));
      expect(await screen.findByRole("dialog")).toBeTruthy();
      expect(screen.getByText("Mačka")).toBeTruthy();
      expect(screen.queryByText(/ID termina|Broj rezervacije/)).toBeNull();
      expect(screen.queryByRole("button", { name: "Otkaži termin" })).toBeNull();
    });
  });

  it("shows the missing-category message for an unknown old pet", async () => {
    mockApi.reservations.list.mockResolvedValue([]);
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 3, ime: "Misterija", vrsta: "Nepoznata vrsta" },
    ]);
    mockApi.vets.list.mockResolvedValue([
      { veterinar_id: 10, ime: "Ana", prezime: "Anić", specijalizacija: "Kućni ljubimci" },
    ]);

    render(
      <MemoryRouter>
        <ReservationPage role="owner" toast={vi.fn()} />
      </MemoryRouter>,
    );

    fireEvent.click(await screen.findByRole("button", { name: "Zakaži pregled" }));
    fireEvent.change(screen.getByLabelText("Ljubimac"), { target: { value: "3" } });
    expect(screen.getByText("Potrebno je dopuniti kategoriju ljubimca prije zakazivanja termina.")).toBeTruthy();
  });

  it("shows a recommended checkup separately and opens the owner booking form with its pet and date", async () => {
    const recommendationDate = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    mockApi.reservations.list.mockResolvedValue([]);
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 1, ime: "Rex", vrsta: "Pas", kategorija: "Kućni ljubimci" },
    ]);
    mockApi.vets.list.mockResolvedValue([
      { veterinar_id: 10, ime: "Ana", prezime: "Anić", specijalizacija: "Kućni ljubimci" },
    ]);
    mockApi.examinations.list.mockResolvedValue([{
      pregled_id: 30,
      ljubimac_id: 1,
      veterinar_id: 10,
      datum_naredne_kontrole: recommendationDate,
      pet: { ime: "Rex", vrsta: "Pas" },
      veterinar: { ime: "Ana", prezime: "Anić" },
      razlog_dolaska: "Kontrola",
      dijagnoza: "Uredan nalaz",
      lijekovi: [],
    }]);
    mockApi.reservations.availability.mockResolvedValue({ zauzeti_termini: [] });

    render(<MemoryRouter><ReservationPage role="owner" toast={vi.fn()} /></MemoryRouter>);
    await screen.findByText("Kalendar pregleda");
    const targetKey = calendarDateKey(recommendationDate);
    const [targetYear, targetMonth] = targetKey.split("-").map(Number);
    const now = new Date();
    if (targetYear !== now.getFullYear() || targetMonth - 1 !== now.getMonth()) {
      fireEvent.click(screen.getByRole("button", { name: "Sljedeći mjesec" }));
    }

    fireEvent.click(await screen.findByRole("button", { name: "Rex", exact: true }));
    const recommendationDialog = await screen.findByRole("dialog");
    expect(within(recommendationDialog).getByText("Preporučena kontrola")).toBeTruthy();
    expect(within(recommendationDialog).getByText("Uredan nalaz")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Rezerviši kontrolu" }));

    expect(await screen.findByRole("dialog")).toBeTruthy();
    expect(screen.getByLabelText("Ljubimac").value).toBe("1");
    expect(screen.getByLabelText("Veterinar").disabled).toBe(false);
    expect(screen.getByLabelText("Datum termina*").value).toBe(targetKey);
    expect(screen.getByLabelText("Datum termina*").min).toBeTruthy();
  });

  it("does not allow a past recommended date to become a past booking date", async () => {
    mockApi.reservations.list.mockResolvedValue([]);
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 1, ime: "Rex", vrsta: "Pas", kategorija: "Kućni ljubimci" },
    ]);
    mockApi.vets.list.mockResolvedValue([]);
    mockApi.examinations.list.mockResolvedValue([{
      pregled_id: 31,
      ljubimac_id: 1,
      datum_naredne_kontrole: "2020-01-02T00:00:00.000Z",
      pet: { ime: "Rex", vrsta: "Pas" },
      lijekovi: [],
    }]);

    render(<MemoryRouter><ReservationPage role="owner" toast={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Lista" }));
    fireEvent.click(screen.getByRole("tab", { name: "Istorija termina" }));
    fireEvent.click(await screen.findByRole("button", { name: /Rex/ }));
    fireEvent.click(await screen.findByRole("button", { name: "Rezerviši kontrolu" }));

    const dateInput = await screen.findByLabelText("Datum termina*");
    expect(dateInput.value).toBe(dateInput.min);
    expect(dateInput.value).not.toBe("2020-01-02");
  });

  it("shows checkup recommendations to veterinarians without offering reservation creation", async () => {
    const date = new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString();
    mockApi.vet.reservations.mockResolvedValue([]);
    mockApi.examinations.list.mockResolvedValue([{
      pregled_id: 32,
      ljubimac_id: 1,
      veterinar_id: 10,
      datum_naredne_kontrole: date,
      pet: { ime: "Rex", vrsta: "Pas" },
      veterinar: { ime: "Ana", prezime: "Anić" },
      lijekovi: [],
    }]);

    render(<MemoryRouter><ReservationPage role="vet" toast={vi.fn()} /></MemoryRouter>);
    fireEvent.click(await screen.findByRole("button", { name: "Lista" }));
    fireEvent.click(await screen.findByRole("button", { name: /Rex/ }));
    const recommendationDialog = await screen.findByRole("dialog");
    expect(within(recommendationDialog).getByText("Preporučena kontrola")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Rezerviši kontrolu" })).toBeNull();
  });
});
