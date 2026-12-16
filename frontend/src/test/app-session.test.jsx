// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { MemoryRouter } from "react-router-dom";
import App from "../App.jsx";

vi.mock("../pages/HomePage.jsx", () => ({ default: () => <div>home screen</div> }));
vi.mock("../pages/AuthPage.jsx", () => ({
  default: ({ initialMessage }) => <div>{initialMessage || "login screen"}</div>,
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
vi.mock("../pages/ResourcePage.jsx", () => ({ default: () => <div>resource</div> }));
vi.mock("../pages/ReservationPage.jsx", () => ({ default: () => <div>reservations</div> }));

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

describe("application session", () => {
  it("restores a stored session and removes it when the user logs out", () => {
    seedSession();
    render(<MemoryRouter initialEntries={["/dashboard"]}><App /></MemoryRouter>);

    expect(screen.getByText("dashboard for owner")).toBeTruthy();
    fireEvent.click(screen.getAllByRole("button", { name: "Odjavi se" })[0]);

    expect(screen.queryByText("dashboard for owner")).toBeNull();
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
    render(<MemoryRouter initialEntries={["/profile"]}><App /></MemoryRouter>);

    fireEvent.click(screen.getByRole("button", { name: "Simulate unsuccessful password change" }));
    expect(screen.getByRole("button", { name: "Simulate successful password change" })).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBe("session-token");
    expect(localStorage.getItem("vet-session")).not.toBeNull();

    fireEvent.click(screen.getByRole("button", { name: "Simulate successful password change" }));
    expect(await screen.findByText("Lozinka je uspešno promenjena. Iz sigurnosnih razloga, prijavite se ponovo.")).toBeTruthy();
    expect(localStorage.getItem("vet-token")).toBeNull();
    expect(localStorage.getItem("vet-session")).toBeNull();
  });
});
