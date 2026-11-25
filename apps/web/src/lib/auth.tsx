import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { useQueryClient } from "@tanstack/react-query";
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
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);

  const refresh = useCallback(async () => {
    const current = await getSession();
    setUser(current);
    setStatus(current ? "authed" : "anon");
  }, []);

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => {
      // 会话过期：旧账号的缓存必须清掉，否则下一个登录者会看到上一人的数据
      queryClient.clear();
      void refresh();
    };
    window.addEventListener("pdca:unauthorized", onUnauthorized);
    return () => window.removeEventListener("pdca:unauthorized", onUnauthorized);
  }, [refresh, queryClient]);

  const signInWith = useCallback(async (email: string, password: string) => {
    const error = await signIn(email, password);
    if (error) return error;
    // 登录成功后先清空上一账号的查询缓存，再拉新会话，避免跨账号短暂展示旧数据
    queryClient.clear();
    await refresh();
    return null;
  }, [refresh, queryClient]);

  const signOutOf = useCallback(async () => {
    await signOut();
    queryClient.clear();
    setUser(null);
    setStatus("anon");
  }, [queryClient]);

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
