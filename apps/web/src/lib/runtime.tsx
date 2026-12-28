import { createContext, useContext, type ReactNode } from "react";

interface RuntimeContextValue {
  desktop: boolean;
}

const RuntimeContext = createContext<RuntimeContextValue | null>(null);

export function RuntimeProvider({
  desktop,
  children,
}: RuntimeContextValue & { children: ReactNode }) {
  return <RuntimeContext.Provider value={{ desktop }}>{children}</RuntimeContext.Provider>;
}

export function useRuntime(): RuntimeContextValue {
  const value = useContext(RuntimeContext);
  if (!value) throw new Error("useRuntime 必须在 RuntimeProvider 内使用");
  return value;
}
