// @vitest-environment jsdom
import { beforeEach, describe, expect, it, vi } from "vitest";

const mockHttp = vi.hoisted(() => ({
  request: vi.fn(),
  interceptors: {
    request: { use: vi.fn() },
    response: { use: vi.fn() },
  },
}));

vi.mock("axios", () => ({
  default: {
    create: vi.fn(() => mockHttp),
    get: vi.fn(),
  },
}));

import api, { getApiError } from "../api.js";

describe("API error and session handling", () => {
  beforeEach(() => {
    localStorage.clear();
    mockHttp.request.mockClear();
  });

  it("formats field-level API validation errors", () => {
    expect(getApiError({
      response: {
        data: {
          message: "Invalid data.",
          errors: { email: ["Already used"], password: "Too short" },
        },
      },
    })).toBe("email: Already used password: Too short");
  });

  it("maps HTTP and network failures to understandable Serbian messages", () => {
    expect(getApiError({ response: { status: 409, data: {} } })).toBe("Došlo je do konflikta. Provjerite dostupnost i pokušajte ponovo.");
    expect(getApiError({ response: { status: 429, data: {} } })).toBe("Previše pokušaja. Pokušajte ponovo kasnije.");
    expect(getApiError({ message: "Network Error" })).toBe("Nije moguće uspostaviti vezu sa serverom. Provjerite internet konekciju i pokušajte ponovo.");
  });

  it("dispatches session expiry only for authenticated private 401 responses", async () => {
    const [, rejectResponse] = mockHttp.interceptors.response.use.mock.calls[0];
    localStorage.setItem("vet-token", "token");
    const expired = vi.fn();
    window.addEventListener("paws:session-expired", expired);
    const privateError = {
      config: { url: "/pets", headers: { Authorization: "Bearer token" } },
      response: { status: 401 },
    };

    await expect(rejectResponse(privateError)).rejects.toBe(privateError);
    expect(expired).toHaveBeenCalledTimes(1);

    const publicError = {
      config: { url: "/login", headers: { Authorization: "Bearer token" } },
      response: { status: 401 },
    };
    await expect(rejectResponse(publicError)).rejects.toBe(publicError);
    expect(expired).toHaveBeenCalledTimes(1);

    const unauthenticatedError = {
      config: { url: "/pets", headers: {} },
      response: { status: 401 },
    };
    await expect(rejectResponse(unauthenticatedError)).rejects.toBe(unauthenticatedError);
    expect(expired).toHaveBeenCalledTimes(1);

    const forbiddenError = {
      config: { url: "/vet/me", headers: { Authorization: "Bearer token" } },
      response: { status: 403 },
    };
    await expect(rejectResponse(forbiddenError)).rejects.toBe(forbiddenError);
    expect(expired).toHaveBeenCalledTimes(1);

    const sharedLoginError = {
      config: { url: "/login", headers: { Authorization: "Bearer token" } },
      response: { status: 401 },
    };
    await expect(rejectResponse(sharedLoginError)).rejects.toBe(sharedLoginError);
    expect(expired).toHaveBeenCalledTimes(1);

    const staleSessionError = {
      config: { url: "/pets", headers: { Authorization: "Bearer previous-token" } },
      response: { status: 401 },
    };
    await expect(rejectResponse(staleSessionError)).rejects.toBe(staleSessionError);
    expect(expired).toHaveBeenCalledTimes(1);
    window.removeEventListener("paws:session-expired", expired);
  });

  it("uses the shared login endpoint and veterinarian portal endpoints", async () => {
    mockHttp.request.mockImplementation((config) => Promise.resolve({ data: config }));
    await api.login({ username: "ana", password: "password-123" });
    await api.vet.me();
    await api.vet.reservations();
    await api.vet.medicines();
    await api.vet.changePassword({ current_password: "old-password" });
    await api.vets.createAccount(7, { username: "ana", password: "password-123" });
    await api.examinations.list({ ljubimac_id: 3, od: "2026-03-01", do: "" });
    await api.examinations.get(9);
    await api.examinations.create({ rezervacija_id: 4 });
    await api.pets.examinations(3, { od: "2026-03-01" });

    expect(mockHttp.request.mock.calls.map(([config]) => [config.method, config.url])).toEqual([
      ["post", "/login"],
      ["get", "/vet/me"],
      ["get", "/vet/me/reservations"],
      ["get", "/vet/medicines"],
      ["put", "/vet/me/password"],
      ["post", "/vets/7/account"],
      ["get", "/examinations?ljubimac_id=3&od=2026-03-01"],
      ["get", "/examinations/9"],
      ["post", "/examinations"],
      ["get", "/pets/3/examinations?od=2026-03-01"],
    ]);
  });

  it("uses the authenticated notification endpoints", async () => {
    mockHttp.request.mockClear();
    mockHttp.request.mockImplementation((config) => Promise.resolve({ data: config }));
    await api.notifications.list({ filter: "unread", limit: 20, offset: 0 });
    await api.notifications.unreadCount();
    await api.notifications.markRead("65b123456789012345678901");
    await api.notifications.markAllRead();

    expect(mockHttp.request.mock.calls.map(([config]) => [config.method, config.url])).toEqual([
      ["get", "/notifications?filter=unread&limit=20&offset=0"],
      ["get", "/notifications/unread-count"],
      ["patch", "/notifications/65b123456789012345678901/read"],
      ["patch", "/notifications/read-all"],
    ]);
  });

  it("shares simultaneous GET requests made with the same session token", async () => {
    localStorage.setItem("vet-token", "owner-session-token");
    let resolveRequest;
    mockHttp.request.mockImplementationOnce(() => new Promise((resolve) => {
      resolveRequest = resolve;
    }));

    const firstRequest = api.notifications.unreadCount();
    const secondRequest = api.notifications.unreadCount();
    await Promise.resolve();

    expect(mockHttp.request).toHaveBeenCalledTimes(1);
    resolveRequest({ data: { unreadCount: 3 } });
    await expect(Promise.all([firstRequest, secondRequest])).resolves.toEqual([
      { unreadCount: 3 },
      { unreadCount: 3 },
    ]);
  });

  it("retries one transient GET server failure", async () => {
    localStorage.setItem("vet-token", "current-token");
    const serverError = Object.assign(new Error("Unavailable"), {
      response: { status: 503 },
    });
    mockHttp.request.mockRejectedValueOnce(serverError)
      .mockResolvedValueOnce({ data: { unreadCount: 1 } });

    await expect(api.notifications.unreadCount()).resolves.toEqual({ unreadCount: 1 });
    expect(mockHttp.request).toHaveBeenCalledTimes(2);
  });

  it("uses the current token or pins the token captured for a GET", () => {
    const [prepareRequest] = mockHttp.interceptors.request.use.mock.calls[0];
    localStorage.setItem("vet-token", "current-token");

    expect(prepareRequest({ headers: {} }).headers.Authorization).toBe("Bearer current-token");
    expect(prepareRequest({
      headers: {},
      pawsSessionToken: "captured-token",
    }).headers.Authorization).toBe("Bearer captured-token");
  });

  it("does not retry a GET after the session token changes", async () => {
    localStorage.setItem("vet-token", "previous-token");
    const serverError = Object.assign(new Error("Unavailable"), {
      response: { status: 503 },
    });
    mockHttp.request.mockImplementationOnce(() => {
      localStorage.setItem("vet-token", "new-token");
      return Promise.reject(serverError);
    });

    await expect(api.notifications.unreadCount()).rejects.toBe(serverError);
    expect(mockHttp.request).toHaveBeenCalledTimes(1);
  });
});
