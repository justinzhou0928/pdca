import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { getSession, signIn, signOut, type AuthUser } from "../api/auth";

type AuthStatus = "loading" | "authed" | "anon";

interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  refresh: () => Promise<void>;
  signInWith: (email: string, password: string) => Promise<string | null>;
  signOutOf: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);

  const refresh = useCallback(async () => {
    const current = await getSession();
    setUser(current);
    setStatus(current ? "authed" : "anon");
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => void refresh();
    window.addEventListener("pdca:unauthorized", onUnauthorized);
    return () => window.removeEventListener("pdca:unauthorized", onUnauthorized);
  }, [refresh]);

  const signInWith = useCallback(async (email: string, password: string) => {
    const error = await signIn(email, password);
    if (error) return error;
    await refresh();
    return null;
  }, [refresh]);

  const signOutOf = useCallback(async () => {
    await signOut();
    setUser(null);
    setStatus("anon");
  }, []);

  return (
    <AuthContext.Provider value={{ status, user, refresh, signInWith, signOutOf }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth 必须在 AuthProvider 内使用");
  return ctx;
}
