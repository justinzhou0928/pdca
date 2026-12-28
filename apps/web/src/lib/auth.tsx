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
      setStatus("loading");
      setError(null);

      const promise = (async () => {
        try {
          const current = await getSession(controller.signal);
          if (generation !== generationRef.current) return;
          setUser(current);
          setStatus(current ? "authenticated" : "anonymous");
          setError(null);
        } catch (cause) {
          if (generation !== generationRef.current || controller.signal.aborted) return;
          setUser(null);
          setError(
            cause instanceof AuthRequestError
              ? cause.message
              : "无法读取登录状态，请检查网络后重试",
          );
          setStatus("error");
        } finally {
          if (refreshRef.current?.generation === generation) refreshRef.current = null;
        }
      })();

      refreshRef.current = { generation, controller, promise };
      return promise;
    },
    [cancelInFlightRefresh],
  );

  useEffect(() => {
    void refresh();
    const onUnauthorized = () => {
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
    try {
      await signOut();
    } catch (cause) {
      return cause instanceof Error ? cause.message : "退出登录失败，请稍后重试";
    }
    // 退出成功后再切断退出期间可能新发起的会话恢复请求，避免旧响应覆盖匿名态。
    generationRef.current += 1;
    cancelInFlightRefresh();
    queryClient.clear();
    setUser(null);
    setError(null);
    setStatus("anonymous");
    return null;
  }, [cancelInFlightRefresh, queryClient]);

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
