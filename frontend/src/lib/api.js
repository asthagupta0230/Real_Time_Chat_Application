export const API_URL = (import.meta.env.VITE_API_URL || "http://localhost:5000").replace(/\/$/, "");

async function request(path, { token, ...options } = {}) {
  let response;
  try {
    response = await fetch(`${API_URL}${path}`, {
      ...options,
      headers: {
        ...(options.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...options.headers,
      },
    });
  } catch {
    throw new Error(`Could not reach the chat server at ${API_URL}. Check that the backend is running.`);
  }

  const payload = await response.json().catch(() => ({}));
  if (!response.ok) {
    const error = new Error(payload.message || `Request failed (${response.status})`);
    error.status = response.status;
    throw error;
  }
  return payload;
}

export const api = {
  register: (details) => request("/api/auth/register", {
    method: "POST",
    body: JSON.stringify(details),
  }),
  login: (credentials) => request("/api/auth/login", {
    method: "POST",
    body: JSON.stringify(credentials),
  }),
  profile: (token) => request("/api/auth/profile", { token }),
  user: (token, userId) => request(`/api/users/${encodeURIComponent(userId)}`, { token }),
  messages: (token, userId, options = {}) => {
    const params = new URLSearchParams();
    if (options.limit) params.set("limit", String(options.limit));
    if (options.before) params.set("before", options.before);
    if (options.beforeId) params.set("beforeId", options.beforeId);
    const suffix = params.toString() ? `?${params.toString()}` : "";
    return request(`/api/messages/${encodeURIComponent(userId)}${suffix}`, { token });
  },
};
