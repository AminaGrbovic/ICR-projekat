// @vitest-environment jsdom
import { afterEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";
import App from "../App.jsx";

const mockApi = vi.hoisted(() => ({
  health: vi.fn(),
  vetsCount: vi.fn(),
  pets: { list: vi.fn() },
  reservations: { list: vi.fn() },
  vet: { reservations: vi.fn() },
  owners: { list: vi.fn() },
  notifications: {
    list: vi.fn(),
    unreadCount: vi.fn(),
    markRead: vi.fn(),
    markAllRead: vi.fn(),
  },
  authenticatedRequests: [],
}));

vi.mock("../api.js", () => ({
  default: mockApi,
  getApiError: (error) => error?.message || "Unexpected error",
}));

vi.mock("../pages/AuthPage.jsx", () => ({
  default: ({ onSignIn }) => (
    <div>
      {["owner", "vet", "admin"].map((role) => {
        const accountKey = role === "vet" ? "vet" : role;
        const account = { username: `${role}-user`, ime: "Test" };
        return (
          <button
            type="button"
            key={role}
            onClick={() => onSignIn({
              role,
              token: `${role}-jwt`,
              [accountKey]: account,
            })}
          >
            Prijavi se kao {role}
          </button>
        );
      })}
    </div>
  ),
}));

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="current-path">{location.pathname}</output>;
}

function trackedPrivateResponse(value) {
  return vi.fn(() => {
    const session = JSON.parse(localStorage.getItem("vet-session") || "null");
    mockApi.authenticatedRequests.push({
      token: localStorage.getItem("vet-token"),
      role: session?.role,
    });
    return Promise.resolve(value);
  });
}

function setupApiResponses() {
  mockApi.health.mockResolvedValue({ status: "ok" });
  mockApi.vetsCount.mockResolvedValue({ count: 2 });
  mockApi.pets.list.mockImplementation(trackedPrivateResponse([]));
  mockApi.reservations.list.mockImplementation(trackedPrivateResponse([]));
  mockApi.vet.reservations.mockImplementation(trackedPrivateResponse([]));
  mockApi.owners.list.mockImplementation(trackedPrivateResponse([]));
  mockApi.notifications.unreadCount.mockImplementation(
    trackedPrivateResponse({ unreadCount: 0 }),
  );
  mockApi.notifications.list.mockResolvedValue({
    notifications: [],
    unreadCount: 0,
    total: 0,
    limit: 20,
    offset: 0,
  });
}

afterEach(() => {
  cleanup();
  localStorage.clear();
  mockApi.authenticatedRequests.length = 0;
  vi.clearAllMocks();
});

describe("authenticated startup", () => {
  it.each(["owner", "vet", "admin"])(
    "loads the %s dashboard and notification count only after its session is stored",
    async (role) => {
      setupApiResponses();
      render(
        <MemoryRouter initialEntries={["/login"]}>
          <App />
          <LocationProbe />
        </MemoryRouter>,
      );

      fireEvent.click(screen.getByRole("button", { name: `Prijavi se kao ${role}` }));

      await waitFor(() => {
        expect(screen.getByTestId("current-path").textContent).toBe("/dashboard");
      });
      if (role === "vet") {
        expect(await screen.findByText("Termini danas")).toBeTruthy();
        expect(mockApi.vet.reservations).toHaveBeenCalledTimes(1);
      } else {
        expect(await screen.findByText(/PAWS server je povezan/)).toBeTruthy();
        expect(mockApi.health).toHaveBeenCalledTimes(1);
        expect(mockApi.vetsCount).toHaveBeenCalledTimes(1);
        expect(mockApi.pets.list).toHaveBeenCalledTimes(1);
        expect(mockApi.reservations.list).toHaveBeenCalledTimes(1);
        expect(mockApi.owners.list).toHaveBeenCalledTimes(role === "admin" ? 1 : 0);
      }

      expect(mockApi.notifications.unreadCount).toHaveBeenCalledTimes(1);
      expect(mockApi.authenticatedRequests.length).toBeGreaterThan(0);
      expect(mockApi.authenticatedRequests.every((request) => (
        request.token === `${role}-jwt` && request.role === role
      ))).toBe(true);
    },
  );
});
