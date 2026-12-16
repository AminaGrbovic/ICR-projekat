// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import AuthPage from "../pages/AuthPage.jsx";
import ProfilePage from "../pages/ProfilePage.jsx";
import PasswordInput from "../components/PasswordInput.jsx";

const mockApi = vi.hoisted(() => ({
  login: vi.fn(),
  register: vi.fn(),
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
