import { describe, expect, it, vi } from "vitest";
import { createSocketService } from "./socketService.js";

function createFakeSocket() {
  const listeners = new Map();
  return {
    connected: false,
    on: vi.fn((event, listener) => {
      if (!listeners.has(event)) listeners.set(event, new Set());
      listeners.get(event).add(listener);
    }),
    off: vi.fn((event, listener) => listeners.get(event)?.delete(listener)),
    disconnect: vi.fn(),
    fire(event, payload) {
      listeners.get(event)?.forEach((listener) => listener(payload));
    },
  };
}

describe("socketService", () => {
  it("creates one authenticated socket for repeated calls in the same session", () => {
    const socket = createFakeSocket();
    const createSocket = vi.fn(() => socket);
    const service = createSocketService(createSocket, "https://chat.example");

    const first = service.connect({ userId: "user-1", token: "token-a" });
    const second = service.connect({ userId: "user-1", token: "token-a" });

    expect(second).toBe(first);
    expect(service.getSocket()).toBe(socket);
    expect(createSocket).toHaveBeenCalledTimes(1);
    expect(createSocket).toHaveBeenCalledWith("https://chat.example", { auth: { token: "token-a" } });
  });

  it("tracks connection status and lets listeners unsubscribe", () => {
    const socket = createFakeSocket();
    const service = createSocketService(() => socket, "https://chat.example");
    const listener = vi.fn();
    const unsubscribe = service.subscribeToConnectionStatus(listener);
    service.connect({ userId: "user-1", token: "token-a" });
    socket.fire("connect");
    socket.fire("disconnect");
    unsubscribe();
    socket.fire("connect");

    expect(listener.mock.calls.map(([status]) => status)).toEqual(["offline", "connecting", "connected", "offline"]);
    expect(service.getConnectionStatus()).toBe("connected");
  });

  it("replaces a socket when the authenticated user or token changes", () => {
    const sockets = [createFakeSocket(), createFakeSocket(), createFakeSocket()];
    let socketIndex = 0;
    const createSocket = vi.fn(() => sockets[socketIndex++]);
    const service = createSocketService(createSocket, "https://chat.example");
    const first = service.connect({ userId: "user-1", token: "token-a" });

    const second = service.connect({ userId: "user-2", token: "token-b" });
    expect(first.disconnect).toHaveBeenCalledTimes(1);
    expect(service.getSocket()).toBe(second);

    const third = service.connect({ userId: "user-2", token: "token-c" });
    expect(second.disconnect).toHaveBeenCalledTimes(1);
    expect(service.getSocket()).toBe(third);
    expect(createSocket).toHaveBeenCalledTimes(3);
  });

  it("cancels a pending release when StrictMode replays the same session effect", async () => {
    const socket = createFakeSocket();
    const createSocket = vi.fn(() => socket);
    const service = createSocketService(createSocket, "https://chat.example");

    service.connect({ userId: "user-1", token: "token-a" });
    service.release("user-1:token-a");
    service.connect({ userId: "user-1", token: "token-a" });
    await Promise.resolve();

    expect(createSocket).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).not.toHaveBeenCalled();
  });

  it("reuses the socket after a transient disconnect for built-in reconnection", () => {
    const socket = createFakeSocket();
    const createSocket = vi.fn(() => socket);
    const service = createSocketService(createSocket, "https://chat.example");

    service.connect({ userId: "user-1", token: "token-a" });
    socket.fire("disconnect");
    const reconnectedSession = service.connect({ userId: "user-1", token: "token-a" });
    socket.fire("connect");

    expect(reconnectedSession).toBe(socket);
    expect(createSocket).toHaveBeenCalledTimes(1);
    expect(socket.disconnect).not.toHaveBeenCalled();
    expect(service.getConnectionStatus()).toBe("connected");
  });

  it("disconnects after the owning session releases the socket", async () => {
    const socket = createFakeSocket();
    const service = createSocketService(() => socket, "https://chat.example");
    service.connect({ userId: "user-1", token: "token-a" });

    service.release("user-1:token-a");
    await Promise.resolve();

    expect(socket.disconnect).toHaveBeenCalledTimes(1);
    expect(service.getSocket()).toBeNull();
    expect(service.getConnectionStatus()).toBe("offline");
  });
});
