// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { MemoryRouter, useLocation } from "react-router-dom";

const mockNotificationsApi = vi.hoisted(() => ({
  list: vi.fn(),
  unreadCount: vi.fn(),
  markRead: vi.fn(),
  markAllRead: vi.fn(),
}));

vi.mock("../api.js", () => ({
  default: { notifications: mockNotificationsApi },
  getApiError: vi.fn(() => "Notifikacije trenutno nisu dostupne."),
}));

import NotificationBell from "../components/NotificationBell.jsx";

const notice = {
  notification_id: "65b123456789012345678901",
  type: "reservation_requested",
  title: "Novi zahtjev za termin",
  description: "Rex · 12. avgust 2026. Termin čeka potvrdu.",
  rezervacija_id: 23,
  ljubimac_id: 9,
  is_read: false,
  read_at: null,
  createdAt: "2026-08-11T12:00:00.000Z",
};

function LocationProbe() {
  const location = useLocation();
  return <output data-testid="location">{`${location.pathname}${location.search}`}</output>;
}

function renderBell(toast = vi.fn()) {
  render(
    <MemoryRouter initialEntries={["/dashboard"]}>
      <NotificationBell role="admin" toast={toast} />
      <LocationProbe />
    </MemoryRouter>
  );
  return toast;
}

describe("notification bell", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockNotificationsApi.list.mockResolvedValue({
      notifications: [notice],
      unreadCount: 1,
      total: 1,
      limit: 20,
      offset: 0,
    });
    mockNotificationsApi.unreadCount.mockResolvedValue({ unreadCount: 1 });
    mockNotificationsApi.markRead.mockResolvedValue({
      notification: { ...notice, is_read: true, read_at: "2026-08-11T13:00:00.000Z" },
    });
    mockNotificationsApi.markAllRead.mockResolvedValue({ modifiedCount: 1 });
  });

  afterEach(() => cleanup());

  it("loads the scoped feed, marks an item read, and navigates to its internal record", async () => {
    renderBell();
    await waitFor(() => expect(mockNotificationsApi.unreadCount).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Notifikacije, 1 nepročitanih" }));

    expect(await screen.findByText("Novi zahtjev za termin")).toBeTruthy();
    expect(mockNotificationsApi.list).toHaveBeenCalledWith({ filter: "all", limit: 20, offset: 0 });
    fireEvent.click(screen.getByRole("button", { name: /Novi zahtjev za termin/ }));

    await waitFor(() => expect(mockNotificationsApi.markRead).toHaveBeenCalledWith(notice.notification_id));
    await waitFor(() => expect(screen.getByTestId("location").textContent).toBe("/reservations?reservation_id=23"));
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("marks the user's notifications read and clears the unread badge", async () => {
    renderBell();
    await waitFor(() => expect(mockNotificationsApi.unreadCount).toHaveBeenCalled());
    fireEvent.click(screen.getByRole("button", { name: "Notifikacije, 1 nepročitanih" }));
    fireEvent.click(await screen.findByRole("button", { name: "Označi sve kao pročitano" }));

    await waitFor(() => expect(mockNotificationsApi.markAllRead).toHaveBeenCalledTimes(1));
    await waitFor(() => expect(screen.getByRole("button", { name: "Notifikacije" })).toBeTruthy());
  });

  it("surfaces an unavailable initial unread count instead of hiding the failure", async () => {
    const toast = vi.fn();
    mockNotificationsApi.unreadCount.mockRejectedValueOnce(new Error("offline"));

    renderBell(toast);

    await waitFor(() => {
      expect(toast).toHaveBeenCalledWith("Notifikacije trenutno nisu dostupne.", "error");
    });
  });

  it("shows a loading state while the initial unread count is pending", async () => {
    let resolveCount;
    mockNotificationsApi.unreadCount.mockReturnValueOnce(new Promise((resolve) => {
      resolveCount = resolve;
    }));

    renderBell();

    expect(screen.getByRole("button", { name: "Notifikacije" }).getAttribute("aria-busy")).toBe("true");
    resolveCount({ unreadCount: 0 });
    await waitFor(() => {
      expect(screen.getByRole("button", { name: "Notifikacije" }).getAttribute("aria-busy")).toBe("false");
    });
  });
});
