import { createContext, useContext, type ReactNode } from "react";

interface RuntimeContextValue {
  desktop: boolean;
  dataDir?: string;
  logDir?: string;
}

const RuntimeContext = createContext<RuntimeContextValue | null>(null);

export function RuntimeProvider({
  desktop,
  dataDir,
  logDir,
  children,
}: RuntimeContextValue & { children: ReactNode }) {
  return (
    <RuntimeContext.Provider value={{ desktop, dataDir, logDir }}>
      {children}
    </RuntimeContext.Provider>
  );
}

export function useRuntime(): RuntimeContextValue {
  const value = useContext(RuntimeContext);
  if (!value) throw new Error("useRuntime must be used inside RuntimeProvider");
  return value;
}
