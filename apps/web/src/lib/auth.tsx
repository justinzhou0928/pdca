import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useQueryClient } from "@tanstack/react-query";
import { AuthRequestError, getSession, signOut, type AuthUser } from "../api/auth";
import { advanceAuthEpoch, currentAuthEpoch } from "../api/client";

export type AuthStatus = "loading" | "authenticated" | "anonymous" | "error";

interface RefreshOptions {
  /** 登录成功后强制开启新请求，避免复用在途的旧匿名请求。 */
  force?: boolean;
}

export interface AuthContextValue {
  status: AuthStatus;
  user: AuthUser | null;
  error: string | null;
  refresh: (options?: RefreshOptions) => Promise<void>;
  /** 成功退出返回 null；服务端失败时保留登录态并返回可展示的中文错误。 */
  signOutOf: () => Promise<string | null>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [status, setStatus] = useState<AuthStatus>("loading");
  const [user, setUser] = useState<AuthUser | null>(null);
  const [error, setError] = useState<string | null>(null);
  const statusRef = useRef<AuthStatus>("loading");
  const userRef = useRef<AuthUser | null>(null);
  const generationRef = useRef(0);
  const refreshRef = useRef<{
    generation: number;
    controller: AbortController;
    promise: Promise<void>;
  } | null>(null);
  const unauthorizedHandlingRef = useRef(false);

  const cancelInFlightRefresh = useCallback(() => {
    refreshRef.current?.controller.abort();
    refreshRef.current = null;
  }, []);

  const applySession = useCallback((next: AuthUser | null) => {
    const previousId = userRef.current?.id ?? null;
    const nextId = next?.id ?? null;
    if (previousId !== nextId) advanceAuthEpoch();
    userRef.current = next;
    setUser(next);
    const nextStatus: AuthStatus = next ? "authenticated" : "anonymous";
    statusRef.current = nextStatus;
    setStatus(nextStatus);
  }, []);

  const refresh = useCallback(
    (options?: RefreshOptions): Promise<void> => {
      const active = refreshRef.current;
      if (active && !options?.force) return active.promise;
      if (active) {
        cancelInFlightRefresh();
      }

      const generation = generationRef.current + 1;
      generationRef.current = generation;
      const controller = new AbortController();
      statusRef.current = "loading";
      setStatus("loading");
      setError(null);

      const promise = (async () => {
        try {
          const current = await getSession(controller.signal);
          if (generation !== generationRef.current) return;
          applySession(current);
          setError(null);
        } catch (cause) {
          if (generation !== generationRef.current || controller.signal.aborted) return;
          if (userRef.current) advanceAuthEpoch();
          userRef.current = null;
          setUser(null);
          setError(
            cause instanceof AuthRequestError
              ? cause.message
              : "无法读取登录状态，请检查网络后重试",
          );
          statusRef.current = "error";
          setStatus("error");
        } finally {
          if (refreshRef.current?.generation === generation) refreshRef.current = null;
        }
      })();

      refreshRef.current = { generation, controller, promise };
      return promise;
    },
    [applySession, cancelInFlightRefresh],
  );

  useEffect(() => {
    void refresh();
    const onUnauthorized = (event: Event) => {
      const detail = (event as CustomEvent<{ epoch?: number }>).detail;
      // A 401 from a request issued for an older session (or before login completed) must
      // not clear the current user's cache or restart their session.
      if (statusRef.current !== "authenticated") return;
      if (detail?.epoch !== currentAuthEpoch()) return;
      // 同一批并发查询常会同时返回 401：只清理一次缓存并复用同一次 refresh。
      if (unauthorizedHandlingRef.current) return;
      unauthorizedHandlingRef.current = true;
      queryClient.clear();
      void refresh().finally(() => {
        unauthorizedHandlingRef.current = false;
      });
    };
    window.addEventListener("pdca:unauthorized", onUnauthorized);
    return () => {
      window.removeEventListener("pdca:unauthorized", onUnauthorized);
      generationRef.current += 1;
      cancelInFlightRefresh();
    };
  }, [cancelInFlightRefresh, queryClient, refresh]);

  const signOutOf = useCallback(async (): Promise<string | null> => {
    // 先让在途的会话恢复请求失效，避免退出期间旧响应把状态写回来。
    generationRef.current += 1;
    cancelInFlightRefresh();
    advanceAuthEpoch();
    try {
      await signOut();
    } catch (cause) {
      // Aborting a 401 refresh must not leave the provider stuck in loading when sign-out
      // itself fails; restore the session state from the server.
      if (statusRef.current === "loading") void refresh({ force: true });
      return cause instanceof Error ? cause.message : "退出登录失败，请稍后重试";
    }
    // 退出成功后再切断退出期间可能新发起的会话恢复请求，避免旧响应覆盖匿名态。
    generationRef.current += 1;
    cancelInFlightRefresh();
    advanceAuthEpoch();
    queryClient.clear();
    userRef.current = null;
    setUser(null);
    setError(null);
    statusRef.current = "anonymous";
    setStatus("anonymous");
    return null;
  }, [cancelInFlightRefresh, queryClient, refresh]);

  return (
    <AuthContext.Provider value={{ status, user, error, refresh, signOutOf }}>
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth 必须在 AuthProvider 内使用");
  return ctx;
}
