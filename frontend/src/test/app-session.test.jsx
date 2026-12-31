// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import App from "../App.jsx";

vi.mock("../pages/HomePage.jsx", () => ({ default: () => <div>home screen</div> }));
vi.mock("../pages/AuthPage.jsx", () => ({
  default: ({ initialMessage }) => <div>login screen{initialMessage && <span>{initialMessage}</span>}</div>,
}));
vi.mock("../pages/Dashboard.jsx", () => ({
  default: ({ session }) => <div>dashboard for {session.role}</div>,
}));
vi.mock("../pages/ProfilePage.jsx", () => ({
  default: ({ onPasswordChanged }) => (
    <div>
      <button onClick={() => {}}>Simulate unsuccessful password change</button>
      <button onClick={onPasswordChanged}>Simulate successful password change</button>
    </div>
  ),
}));
vi.mock("../pages/VetProfilePage.jsx", () => ({
  default: ({ onPasswordChanged }) => <button onClick={onPasswordChanged}>Change veterinarian password</button>,
}));
vi.mock("../pages/ResourcePage.jsx", () => ({ default: () => <div>resource</div> }));
vi.mock("../pages/ReservationPage.jsx", () => ({ default: () => <div>reservations</div> }));
vi.mock("../api.js", () => ({
  default: {
    notifications: {
      list: vi.fn().mockResolvedValue({ notifications: [], unreadCount: 0, total: 0, limit: 20, offset: 0 }),
      unreadCount: vi.fn().mockResolvedValue({ unreadCount: 0 }),
      markRead: vi.fn(),
      markAllRead: vi.fn(),
    },
  },
  getApiError: vi.fn(() => "Greška"),
}));

afterEach(() => {
  cleanup();
  localStorage.clear();
});

function seedSession() {
  localStorage.setItem("vet-token", "session-token");
  localStorage.setItem("vet-session", JSON.stringify({
    role: "owner",
    user: { username: "mila", ime: "Mila" },
  }));
}

function seedVetSession() {
  localStorage.setItem("vet-token", "vet-session-token");
  localStorage.setItem("vet-session", JSON.stringify({
    role: "vet",
    user: { username: "ana", ime: "Ana" },
  }));
}

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

describe("application session", () => {
  it("restores a stored session and removes it when the user logs out", () => {
    seedSession();
    render(<MemoryRouter initialEntries={["/dashboard"]}><App /><LocationProbe /></MemoryRouter>);

    expect(screen.getByText("dashboard for owner")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Odjavi se" })[0]);

    expect(screen.queryByText("dashboard for owner")).toBeNull();
    expect(screen.getByTestId("current-path").textContent).toBe("/login");
    expect(screen.getByText("login screen")).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });

  it("clears the stored session and redirects after a session-expired event", () => {
    seedSession();
    render(<MemoryRouter initialEntries={["/dashboard"]}><App /></MemoryRouter>);

    act(() => window.dispatchEvent(new Event("paws:session-expired")));

    expect(screen.getByText("login screen")).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });

  it("preserves the session after a failed password change and logs out with the security message on success", async () => {
    seedSession();
    render(<MemoryRouter initialEntries={["/profile"]}><App /><LocationProbe /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Simulate unsuccessful password change" }));
    expect(screen.getByRole("button", { name: "Simulate successful password change" })).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBe("session-token");
    expect(localStorage.getItem("vet-session")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Simulate successful password change" }));
    expect(await screen.findByText("Lozinka je uspešno promenjena. Iz sigurnosnih razloga, prijavite se ponovo.")).toBeTruthy();
    expect(screen.getByTestId("current-path").textContent).toBe("/login");
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });

  it("shows the veterinarian navigation and blocks owner-only routes", () => {
    seedVetSession();
    render(<MemoryRouter initialEntries={["/pets"]}><App /></MemoryRouter>);

    expect(screen.getByText("dashboard for vet")).toBeTruthy();
    expect(screen.getAllByRole("link", { name: "Termini" }).length).toBeGreaterThan(0);
    expect(screen.getAllByRole("link", { name: "Moj profil" }).length).toBeGreaterThan(0);
    expect(screen.queryByRole("link", { name: "Ljubimci" })).toBeNull();
    expect(screen.queryByRole("link", { name: "Veterinari" })).toBeNull();
  });

  it("redirects an expired veterinarian session to the shared login", () => {
    seedVetSession();
    render(<MemoryRouter initialEntries={["/dashboard"]}><App /><LocationProbe /></MemoryRouter>);

    expect(screen.getByTestId("current-path").textContent).toBe("/dashboard");
    expect(screen.getByText("dashboard for vet")).toBeTruthy();
    act(() => window.dispatchEvent(new Event("paws:session-expired")));

    expect(screen.getByTestId("current-path").textContent).toBe("/login");
    expect(screen.getByText("login screen")).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });

  it("returns a veterinarian to the shared login after changing the password", () => {
    seedVetSession();
    render(<MemoryRouter initialEntries={["/profile"]}><App /><LocationProbe /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Change veterinarian password" }));

    expect(screen.getByTestId("current-path").textContent).toBe("/login");
    expect(screen.getByText("login screen")).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });
});
