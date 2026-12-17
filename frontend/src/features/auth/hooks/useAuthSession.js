import { useEffect, useRef, useState } from "react";
import { api } from "../../../lib/api.js";

const SESSION_KEY = "still.session";
const PROFILE_FALLBACK_ERROR = "The server couldn’t verify your profile. Trying the saved account while it reconnects.";

function readSession() {
  try {
    const stored = sessionStorage.getItem(SESSION_KEY);
    return stored ? JSON.parse(stored) : null;
  } catch {
    return null;
  }
}

export default function useAuthSession() {
  const [session, setSession] = useState(readSession);
  const [user, setUser] = useState(null);
  const [authStatus, setAuthStatus] = useState(() => session?.token ? "checking" : "signed-out");
  const [authError, setAuthError] = useState("");
  const profileRequestRef = useRef(null);

  useEffect(() => {
    if (!session?.token) {
      setAuthStatus("signed-out");
      setUser(null);
      setAuthError("");
      return undefined;
    }

    let cancelled = false;
    setAuthStatus("checking");
    setAuthError("");

    let profileRequest = profileRequestRef.current;
    if (!profileRequest || profileRequest.token !== session.token) {
      profileRequest = { token: session.token, promise: api.profile(session.token) };
      profileRequestRef.current = profileRequest;
    }

    profileRequest.promise.then(({ user: profile }) => {
      if (cancelled) return;
      sessionStorage.setItem(SESSION_KEY, JSON.stringify({ ...session, user: profile }));
      setUser(profile);
      setAuthStatus("signed-in");
    }).catch((error) => {
      if (cancelled) return;
      if (session.user && error.status !== 401 && error.status !== 404) {
        setUser(session.user);
        setAuthStatus("signed-in");
        setAuthError(PROFILE_FALLBACK_ERROR);
        return;
      }
      sessionStorage.removeItem(SESSION_KEY);
      setSession(null);
      setUser(null);
      setAuthStatus("signed-out");
    }).finally(() => {
      if (profileRequestRef.current?.promise === profileRequest.promise) {
        profileRequestRef.current = null;
      }
    });

    return () => { cancelled = true; };
  }, [session?.token]);

  const login = async (credentials) => {
    const result = await api.login(credentials);
    if (!result.token || !result.user) throw new Error("The server did not return a sign-in token.");
    const nextSession = { token: result.token, user: result.user };
    sessionStorage.setItem(SESSION_KEY, JSON.stringify(nextSession));
    setSession(nextSession);
    setUser(result.user);
    setAuthError("");
    setAuthStatus("signed-in");
  };

  const register = (details) => api.register(details);

  const logout = () => {
    sessionStorage.removeItem(SESSION_KEY);
    setSession(null);
    setUser(null);
    setAuthError("");
    setAuthStatus("signed-out");
  };

  return { session, user, authStatus, authError, login, register, logout };
}
