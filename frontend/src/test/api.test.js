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

import { getApiError } from "../api.js";

describe("API error and session handling", () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it("formats field-level API validation errors", () => {
    expect(getApiError({
      response: {
        data: {
          message: "Invalid data.",
          errors: { email: ["Already used"], password: "Too short" },
        },
      },
    })).toBe("Invalid data. email: Already used password: Too short");
  });

  it("dispatches session expiry only for authenticated private 401 responses", async () => {
    const [, rejectResponse] = mockHttp.interceptors.response.use.mock.calls[0];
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
    window.removeEventListener("paws:session-expired", expired);
  });
});
