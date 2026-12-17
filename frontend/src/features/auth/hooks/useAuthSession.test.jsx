import { StrictMode } from "react";
import { act, renderHook, waitFor } from "@testing-library/react";
import { beforeEach, describe, expect, it, vi } from "vitest";
import { api } from "../../../lib/api.js";
import useAuthSession from "./useAuthSession.js";

vi.mock("../../../lib/api.js", () => ({
  api: {
    login: vi.fn(),
    register: vi.fn(),
    profile: vi.fn(),
  },
}));

const SESSION_KEY = "still.session";
const savedUser = { id: "user-1", username: "Alex", email: "alex@example.com" };

beforeEach(() => {
  sessionStorage.clear();
  vi.resetAllMocks();
});

describe("useAuthSession", () => {
  it("starts signed out when there is no stored session", () => {
    const { result } = renderHook(() => useAuthSession());

    expect(result.current.session).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.authStatus).toBe("signed-out");
    expect(api.profile).not.toHaveBeenCalled();
  });

  it("restores and verifies a stored session", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: "saved-token", user: { id: "old-user" } }));
    api.profile.mockResolvedValue({ user: savedUser });

    const { result } = renderHook(() => useAuthSession());

    expect(result.current.authStatus).toBe("checking");
    await waitFor(() => expect(result.current.authStatus).toBe("signed-in"));
    expect(api.profile).toHaveBeenCalledWith("saved-token");
    expect(result.current.user).toEqual(savedUser);
    expect(JSON.parse(sessionStorage.getItem(SESSION_KEY))).toEqual({
      token: "saved-token",
      user: savedUser,
    });
  });

  it("clears an invalid or expired stored session", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: "expired-token", user: savedUser }));
    api.profile.mockRejectedValue(Object.assign(new Error("Expired"), { status: 401 }));

    const { result } = renderHook(() => useAuthSession());

    await waitFor(() => expect(result.current.authStatus).toBe("signed-out"));
    expect(result.current.session).toBeNull();
    expect(result.current.user).toBeNull();
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it("stores the session and user after a successful login", async () => {
    api.login.mockResolvedValue({ token: "new-token", user: savedUser });
    api.profile.mockResolvedValue({ user: savedUser });
    const { result } = renderHook(() => useAuthSession());

    await act(async () => {
      await result.current.login({ email: savedUser.email, password: "password" });
    });

    expect(api.login).toHaveBeenCalledWith({ email: savedUser.email, password: "password" });
    expect(result.current.authStatus).toBe("signed-in");
    expect(result.current.user).toEqual(savedUser);
    expect(JSON.parse(sessionStorage.getItem(SESSION_KEY))).toEqual({
      token: "new-token",
      user: savedUser,
    });
  });

  it("propagates login failures without creating a session", async () => {
    api.login.mockRejectedValue(new Error("Invalid email or password"));
    const { result } = renderHook(() => useAuthSession());
    let loginError;

    await act(async () => {
      try {
        await result.current.login({ email: savedUser.email, password: "wrong" });
      } catch (error) {
        loginError = error;
      }
    });

    expect(loginError.message).toBe("Invalid email or password");
    expect(result.current.authStatus).toBe("signed-out");
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it("registers without changing the authentication session", async () => {
    const details = { username: "Alex", email: savedUser.email, password: "password" };
    api.register.mockResolvedValue({ message: "User registered successfully" });
    const { result } = renderHook(() => useAuthSession());

    await expect(result.current.register(details)).resolves.toEqual({ message: "User registered successfully" });

    expect(api.register).toHaveBeenCalledWith(details);
    expect(result.current.authStatus).toBe("signed-out");
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it("clears the stored session and authenticated user on logout", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: "saved-token", user: savedUser }));
    api.profile.mockResolvedValue({ user: savedUser });
    const { result } = renderHook(() => useAuthSession());
    await waitFor(() => expect(result.current.authStatus).toBe("signed-in"));

    act(() => result.current.logout());

    expect(result.current.session).toBeNull();
    expect(result.current.user).toBeNull();
    expect(result.current.authStatus).toBe("signed-out");
    expect(sessionStorage.getItem(SESSION_KEY)).toBeNull();
  });

  it("keeps a saved user and surfaces the existing fallback error when profile verification fails", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: "saved-token", user: savedUser }));
    api.profile.mockRejectedValue(Object.assign(new Error("Unavailable"), { status: 503 }));

    const { result } = renderHook(() => useAuthSession());

    await waitFor(() => expect(result.current.authError).toBe(
      "The server couldn’t verify your profile. Trying the saved account while it reconnects.",
    ));
    expect(result.current.authStatus).toBe("signed-in");
    expect(result.current.user).toEqual(savedUser);
    expect(JSON.parse(sessionStorage.getItem(SESSION_KEY))).toEqual({
      token: "saved-token",
      user: savedUser,
    });
  });

  it("shares one profile request across StrictMode effect replays", async () => {
    sessionStorage.setItem(SESSION_KEY, JSON.stringify({ token: "saved-token", user: savedUser }));
    let resolveProfile;
    api.profile.mockReturnValue(new Promise((resolve) => { resolveProfile = resolve; }));
    const wrapper = ({ children }) => <StrictMode>{children}</StrictMode>;

    const { result } = renderHook(() => useAuthSession(), { wrapper });

    expect(api.profile).toHaveBeenCalledTimes(1);
    await act(async () => resolveProfile({ user: savedUser }));
    await waitFor(() => expect(result.current.authStatus).toBe("signed-in"));
    expect(api.profile).toHaveBeenCalledTimes(1);
  });
});
