import { createContext, useCallback, useContext, useEffect, useMemo, useState } from "react";
import { apiUrl } from "@/lib/api";

const AuthContext = createContext(null);

async function readSession() {
  const response = await fetch(apiUrl("/api/auth/me"), { credentials: "include" });
  if (!response.ok) throw new Error("Could not check your GitHub sign-in.");
  return response.json();
}

export const authQuery = {
  queryKey: ["auth", "me"],
  queryFn: async () => {
    try {
      const result = await readSession();
      return { user: result.user || null, error: null };
    } catch (error) {
      return { user: null, error };
    }
  },
};

export function AuthProvider({ children }) {
  const [user, setUser] = useState(null);
  const [isLoadingAuth, setLoading] = useState(true);
  const [authError, setAuthError] = useState(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      const result = await readSession();
      setUser(result.user || null);
      setAuthError(null);
      return { user: result.user || null, error: null };
    } catch (error) {
      setUser(null);
      setAuthError(error);
      return { user: null, error };
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { refresh(); }, [refresh]);

  const logout = useCallback(async () => {
    await fetch(apiUrl("/api/auth/logout"), { method: "POST", credentials: "include" });
    setUser(null);
  }, []);

  const navigateToLogin = useCallback(() => {
    window.location.assign(apiUrl("/api/auth/login"));
  }, []);

  const value = useMemo(() => ({
    user,
    isAuthenticated: Boolean(user),
    isLoadingAuth,
    authError,
    refresh,
    logout,
    navigateToLogin,
  }), [user, isLoadingAuth, authError, refresh, logout, navigateToLogin]);

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
