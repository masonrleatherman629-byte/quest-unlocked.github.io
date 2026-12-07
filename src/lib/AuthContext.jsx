import { createContext, useContext, useMemo } from "react";

const AuthContext = createContext(null);

// GitHub Pages is static hosting: there is no authentication server. Keep the
// existing UI consumers stable while clearly treating every visitor as signed out.
export const authQuery = {
  queryKey: ["auth", "me"],
  queryFn: async () => ({ user: null, error: null }),
};

export function AuthProvider({ children }) {
  const value = useMemo(
    () => ({
      user: null,
      isAuthenticated: false,
      isLoadingAuth: false,
      authError: null,
      refresh: async () => ({ user: null, error: null }),
      logout: () => {},
      navigateToLogin: () => {},
    }),
    [],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used within <AuthProvider>");
  return ctx;
}
