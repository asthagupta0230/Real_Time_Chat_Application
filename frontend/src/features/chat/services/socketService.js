import { io } from "socket.io-client";
import { API_URL } from "../../../lib/api.js";

export function createSocketService(createSocket = io, url = API_URL) {
  let connection = null;
  let status = "offline";
  const statusListeners = new Set();

  const updateStatus = (nextStatus) => {
    status = nextStatus;
    statusListeners.forEach((listener) => listener(status));
  };

  const dispose = (current) => {
    if (connection !== current) return;
    connection = null;
    current.socket.off("connect", current.onConnect);
    current.socket.off("disconnect", current.onDisconnect);
    current.socket.off("connect_error", current.onConnectError);
    current.socket.disconnect();
    updateStatus("offline");
  };

  return {
    connect({ userId, token }) {
      if (!userId || !token) return null;
      const sessionKey = `${String(userId)}:${token}`;

      if (connection?.sessionKey === sessionKey) {
        connection.releaseVersion += 1;
        return connection.socket;
      }

      if (connection) dispose(connection);
      updateStatus("connecting");

      const socket = createSocket(url, { auth: { token } });
      const current = {
        sessionKey,
        socket,
        releaseVersion: 0,
        onConnect: null,
        onDisconnect: null,
        onConnectError: null,
      };
      current.onConnect = () => {
        if (connection === current) updateStatus("connected");
      };
      current.onDisconnect = () => {
        if (connection === current) updateStatus("offline");
      };
      current.onConnectError = () => {
        if (connection === current) updateStatus("error");
      };
      connection = current;
      socket.on("connect", current.onConnect);
      socket.on("disconnect", current.onDisconnect);
      socket.on("connect_error", current.onConnectError);
      return socket;
    },

    getSocket() {
      return connection?.socket || null;
    },

    getConnectionStatus() {
      return status;
    },

    subscribeToConnectionStatus(listener) {
      statusListeners.add(listener);
      listener(status);
      return () => statusListeners.delete(listener);
    },

    release(sessionKey) {
      const current = connection;
      if (!current || (sessionKey && current.sessionKey !== sessionKey)) return;
      const releaseVersion = ++current.releaseVersion;
      queueMicrotask(() => {
        if (connection === current && current.releaseVersion === releaseVersion) dispose(current);
      });
    },

    disconnect(sessionKey) {
      if (!connection || (sessionKey && connection.sessionKey !== sessionKey)) return;
      dispose(connection);
    },
  };
}

export const socketService = createSocketService();
