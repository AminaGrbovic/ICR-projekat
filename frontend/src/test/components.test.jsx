// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AuthPage from "../pages/AuthPage.jsx";
import ProfilePage from "../pages/ProfilePage.jsx";
import VetProfilePage from "../pages/VetProfilePage.jsx";
import ResourcePage from "../pages/ResourcePage.jsx";
import PasswordInput from "../components/PasswordInput.jsx";
import FormDialog from "../components/FormDialog.jsx";

const mockApi = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
  vet: { me: vi.fn(), changePassword: vi.fn(), medicines: vi.fn() },
  pets: {
    list: vi.fn(),
    get: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reactivate: vi.fn(),
    examinations: vi.fn(),
  },
  examinations: { list: vi.fn(), get: vi.fn(), create: vi.fn() },
  vets: {
    list: vi.fn(),
    get: vi.fn(),
    account: vi.fn(),
    createAccount: vi.fn(),
    update: vi.fn(),
    remove: vi.fn(),
    reactivate: vi.fn(),
    create: vi.fn(),
  },
  owners: {
    me: vi.fn(),
    updateMe: vi.fn(),
    changePassword: vi.fn(),
  },
}));

vi.mock("../api.js", () => ({
  default: mockApi,
  getApiError: (error) => error?.response?.data?.message || error?.message || "Unexpected error",
}));

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("FormDialog number validation", () => {
  it("accepts zero medicine price and rejects zero pet weight", () => {
    const onSubmit = vi.fn();
    const priceFields = [{ name: "cijena", label: "Cena", type: "number", required: true, allowZero: true }];
    const price = render(
      <FormDialog title="Lijek" fields={priceFields} onClose={vi.fn()} onSubmit={onSubmit} />
    );
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0" } });
    fireEvent.submit(document.querySelector(".modal-card form"));
    expect(onSubmit).toHaveBeenCalledWith({ cijena: 0 });
    cleanup();

    const weightFields = [{ name: "tezina", label: "Težina", type: "number", required: true }];
    const weight = render(
      <FormDialog title="Ljubimac" fields={weightFields} onClose={vi.fn()} onSubmit={onSubmit} />
    );
    fireEvent.change(screen.getByRole("spinbutton"), { target: { value: "0" } });
    fireEvent.submit(document.querySelector(".modal-card form"));
    expect(screen.getByRole("alert").textContent).toContain("veću od nule");
  });
});

describe("PasswordInput", () => {
  it("toggles password visibility and keeps the input value", () => {
    render(<PasswordInput aria-label="Password" value="secret" readOnly />);

    const input = screen.getByLabelText("Password");
    expect(input.type).toBe("password");
    fireEvent.click(screen.getByRole("button", { name: "Prikaži lozinku" }));
    expect(input.type).toBe("text");
    expect(input.value).toBe("secret");
    fireEvent.click(screen.getByRole("button", { name: "Sakrij lozinku" }));
    expect(input.type).toBe("password");
  });
});

describe("authentication form", () => {
  it("shows a local validation message instead of sending blank credentials", () => {
    const form = render(
      <MemoryRouter><AuthPage onSignIn={vi.fn()} toast={vi.fn()} /></MemoryRouter>,
    ).container.querySelector("form");
    fireEvent.submit(form);

    expect(screen.getByRole("alert").textContent).toBe("Popunite sva obavezna polja.");
    expect(mockApi.login).not.toHaveBeenCalled();
  });

  it("displays API errors and notifies the user when login fails", async () => {
    const toast = vi.fn();
    mockApi.login.mockRejectedValue(new Error("Service unavailable"));
    const form = render(
      <MemoryRouter><AuthPage onSignIn={vi.fn()} toast={toast} /></MemoryRouter>,
    ).container.querySelector("form");

    fireEvent.change(screen.getByLabelText("Korisničko ime"), { target: { value: "mila" } });
    fireEvent.change(screen.getByLabelText("Lozinka"), { target: { value: "wrong-password" } });
    fireEvent.submit(form);

    expect((await screen.findByRole("alert")).textContent).toContain("Service unavailable");
    expect(toast).toHaveBeenCalledWith("Service unavailable", "error");
  });

  it("uses the shared login endpoint for veterinarian credentials without a role switch", async () => {
    const result = { role: "vet", token: "vet-token", vet: { username: "ana" } };
    const onSignIn = vi.fn();
    mockApi.login.mockResolvedValue(result);
    const { container } = render(
      <MemoryRouter><AuthPage onSignIn={onSignIn} toast={vi.fn()} /></MemoryRouter>,
    );

    fireEvent.change(screen.getByLabelText("Korisničko ime"), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText("Lozinka"), { target: { value: "vet-password" } });
    fireEvent.submit(container.querySelector("form"));

    await waitFor(() => expect(onSignIn).toHaveBeenCalledWith(result));
    expect(mockApi.login).toHaveBeenCalledTimes(1);
    expect(mockApi.login).toHaveBeenCalledWith({ username: "ana", password: "vet-password" });
    expect(screen.queryByText("Prijava za veterinare")).toBeNull();
  });
});

describe("veterinarian profile", () => {
  it("submits a valid password change and keeps the session callback untouched on failure", async () => {
    mockApi.vet.me.mockResolvedValue({
      ime: "Ana", prezime: "Test", specijalizacija: "Kućni ljubimci", username: "ana",
    });
    mockApi.vet.changePassword.mockRejectedValueOnce(new Error("Wrong current password"))
      .mockResolvedValueOnce({});
    const onPasswordChanged = vi.fn();
    const toast = vi.fn();
    render(<VetProfilePage toast={toast} onPasswordChanged={onPasswordChanged} />);

    await screen.findByText("ana");
    const form = document.querySelector(".vet-password-card form");
    const fillPasswordFields = () => {
      fireEvent.change(screen.getByLabelText("Trenutna lozinka"), { target: { value: "old-password" } });
      fireEvent.change(screen.getByLabelText("Nova lozinka"), { target: { value: "new-password" } });
      fireEvent.change(screen.getByLabelText("Potvrdi novu lozinku"), { target: { value: "new-password" } });
    };

    fillPasswordFields();
    fireEvent.submit(form);
    expect((await screen.findByRole("alert")).textContent).toContain("Wrong current password");
    expect(onPasswordChanged).not.toHaveBeenCalled();
    expect(toast).toHaveBeenCalledWith("Wrong current password", "error");

    fillPasswordFields();
    fireEvent.submit(form);
    await waitFor(() => expect(onPasswordChanged).toHaveBeenCalledTimes(1));
    expect(mockApi.vet.changePassword).toHaveBeenLastCalledWith({
      current_password: "old-password",
      new_password: "new-password",
      confirm_password: "new-password",
    });
  });
});

describe("administrator veterinarian account creation", () => {
  it("shows account status and creates a login only after the account endpoint succeeds", async () => {
    mockApi.vets.list.mockResolvedValue([
      { veterinar_id: 7, ime: "Ana", prezime: "Test", specijalizacija: "Kućni ljubimci", kontakt: "061" },
    ]);
    mockApi.vets.account.mockResolvedValue({ hasAccount: false, veterinar_id: 7 });
    mockApi.vets.createAccount.mockResolvedValue({ username: "ana" });
    render(<MemoryRouter><ResourcePage kind="vets" role="admin" toast={vi.fn()} /></MemoryRouter>);

    expect(await screen.findByText("Nalog nije kreiran")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Kreiraj nalog" }));
    await screen.findByRole("dialog");
    fireEvent.change(screen.getByLabelText(/Korisničko ime/), { target: { value: "ana" } });
    fireEvent.change(screen.getByLabelText(/Početna lozinka/), { target: { value: "initial-password" } });
    fireEvent.change(screen.getByLabelText(/Potvrda lozinke/), { target: { value: "initial-password" } });
    fireEvent.submit(screen.getByRole("heading", { name: "Kreiraj nalog · Ana Test" }).closest("section").querySelector("form"));

    await waitFor(() => expect(mockApi.vets.createAccount).toHaveBeenCalledWith(7, {
      username: "ana",
      password: "initial-password",
    }));
    expect(await screen.findByText("Nalog je kreiran")).toBeTruthy();
    expect(mockApi.vets.account).toHaveBeenCalledWith(7);
  });
});

describe("archive and owner access", () => {
  it("filters archived admin pets and reactivates one", async () => {
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 4, ime: "Rex", vrsta: "Pas", status: 0, vlasnik_id: 7 },
    ]);
    mockApi.pets.reactivate.mockResolvedValue({});
    vi.spyOn(window, "confirm").mockReturnValue(true);
    render(<MemoryRouter><ResourcePage kind="pets" role="admin" toast={vi.fn()} /></MemoryRouter>);

    await screen.findByRole("combobox", { name: "Filter aktivnih i arhiviranih zapisa" });
    fireEvent.change(screen.getByRole("combobox", { name: "Filter aktivnih i arhiviranih zapisa" }), { target: { value: "archived" } });
    await waitFor(() => expect(mockApi.pets.list).toHaveBeenCalledWith({ status: "archived" }));
    const reactivate = await screen.findByRole("button", { name: "Ponovo aktiviraj: Rex" });
    fireEvent.click(reactivate);
    await waitFor(() => expect(mockApi.pets.reactivate).toHaveBeenCalledWith(4));
  });

  it("shows archived owner pets read-only with a health card", async () => {
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 4, ime: "Rex", vrsta: "Pas", status: 0, tezina: 12 },
    ]);
    mockApi.pets.examinations.mockResolvedValue([]);
    render(<MemoryRouter><ResourcePage kind="pets" role="owner" toast={vi.fn()} /></MemoryRouter>);

    await screen.findByText("Arhivirano · samo čitanje");
    expect(screen.queryByRole("button", { name: "Izmeni: Rex" })).toBeNull();
    expect(screen.queryByRole("button", { name: "Arhiviraj: Rex" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Zdravstveni karton/ }));
    expect(await within(screen.getByRole("dialog")).findByRole("heading", { name: "Rex" })).toBeTruthy();
  });
});

describe("pet health card access", () => {
  it("opens the owner health record from a pet card", async () => {
    mockApi.pets.list.mockResolvedValue([
      { ljubimac_id: 4, ime: "Rex", vrsta: "Pas", kategorija: "Kućni ljubimci", tezina: 12 },
    ]);
    mockApi.pets.examinations.mockResolvedValue([]);
    render(<MemoryRouter><ResourcePage kind="pets" role="owner" toast={vi.fn()} /></MemoryRouter>);

    fireEvent.click(await screen.findByRole("button", { name: /Zdravstveni karton/ }));
    expect(await within(screen.getByRole("dialog")).findByRole("heading", { name: "Rex" })).toBeTruthy();
    expect(screen.getByText("Nema evidentiranih pregleda")).toBeTruthy();
    expect(mockApi.pets.examinations).toHaveBeenCalledWith(4);
  });
});

describe("profile password change", () => {
  it("rejects short and mismatched new passwords without calling the API", async () => {
    mockApi.owners.me.mockResolvedValue({});
    render(<ProfilePage toast={vi.fn()} onPasswordChanged={vi.fn()} />);

    await screen.findByRole("heading", { name: "Promena lozinke" });
    fireEvent.change(screen.getByLabelText("Trenutna lozinka"), { target: { value: "old-password" } });
    fireEvent.change(screen.getByLabelText("Nova lozinka"), { target: { value: "short" } });
    fireEvent.change(screen.getByLabelText("Potvrdi novu lozinku"), { target: { value: "short" } });
    const form = screen.getByRole("heading", { name: "Promena lozinke" }).closest("form");

    fireEvent.submit(form);
    expect(screen.getByRole("alert").textContent).toContain("najmanje 8 karaktera");
    expect(mockApi.owners.changePassword).not.toHaveBeenCalled();

    fireEvent.change(screen.getByLabelText("Nova lozinka"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Potvrdi novu lozinku"), { target: { value: "different-password" } });
    fireEvent.submit(form);
    expect(screen.getByRole("alert").textContent).toContain("identična novoj lozinci");
    expect(mockApi.owners.changePassword).not.toHaveBeenCalled();
  });

  it("calls the success callback only after the API confirms the change", async () => {
    mockApi.owners.me.mockResolvedValue({
      ime: "Mila", prezime: "Test", adresa: "Adresa", tel: "061123456",
      email: "mila@example.com", username: "mila",
    });
    mockApi.owners.changePassword.mockResolvedValue({});
    const onPasswordChanged = vi.fn();
    render(<ProfilePage toast={vi.fn()} onPasswordChanged={onPasswordChanged} />);

    await screen.findByDisplayValue("mila");
    fireEvent.change(screen.getByLabelText("Trenutna lozinka"), { target: { value: "old-password" } });
    fireEvent.change(screen.getByLabelText("Nova lozinka"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Potvrdi novu lozinku"), { target: { value: "new-password" } });
    fireEvent.submit(screen.getByRole("heading", { name: "Promena lozinke" }).closest("form"));

    await waitFor(() => expect(onPasswordChanged).toHaveBeenCalledTimes(1));
    expect(mockApi.owners.changePassword).toHaveBeenCalledWith({
      current_password: "old-password",
      new_password: "new-password",
      confirm_password: "new-password",
    });
  });

  it("keeps the session callback untouched when the password request fails", async () => {
    mockApi.owners.me.mockResolvedValue({});
    mockApi.owners.changePassword.mockRejectedValue(new Error("Current password is incorrect"));
    const onPasswordChanged = vi.fn();
    render(<ProfilePage toast={vi.fn()} onPasswordChanged={onPasswordChanged} />);

    await screen.findByRole("heading", { name: "Promena lozinke" });
    fireEvent.change(screen.getByLabelText("Trenutna lozinka"), { target: { value: "wrong-password" } });
    fireEvent.change(screen.getByLabelText("Nova lozinka"), { target: { value: "new-password" } });
    fireEvent.change(screen.getByLabelText("Potvrdi novu lozinku"), { target: { value: "new-password" } });
    fireEvent.submit(screen.getByRole("heading", { name: "Promena lozinke" }).closest("form"));

    expect((await screen.findByRole("alert")).textContent).toContain("Current password is incorrect");
    expect(onPasswordChanged).not.toHaveBeenCalled();
  });
});
