import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import type { RuntimeStatus } from "@pdca/shared";
import App from "./App";
import { getRuntimeStatus } from "./api/runtime";
import { SetupPage } from "./features/access/SetupPage";
import { AuthProvider } from "./lib/auth";
import { RuntimeProvider } from "./lib/runtime";
import { ToastProvider } from "./lib/toast";
import i18n, { applyInstanceDefaultLocale } from "./i18n";
import "./styles.css";

const queryClient = new QueryClient({
  defaultOptions: {
    queries: {
      retry: 1,
      staleTime: 10_000,
      refetchOnWindowFocus: false,
    },
  },
});

const root = document.getElementById("root");
if (!root) throw new Error("Missing #root mount point");

function Root() {
  const { t } = useTranslation();
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  function check(): void {
    setRuntime(null);
    setError(null);
    void getRuntimeStatus()
      .then(async (status) => {
        await applyInstanceDefaultLocale(status.defaultLocale);
        setRuntime(status);
      })
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : i18n.t("errors.network"));
      });
  }

  useEffect(check, []);

  if (!runtime && !error) return <div className="boot">{t("boot.checking")}</div>;
  if (!runtime) {
    return (
      <div className="boot">
        <div className="card empty-panel">
          <strong>{t("boot.unavailable")}</strong>
          <p>{error}</p>
          <button className="btn btn--primary" type="button" onClick={check}>
            {t("common.retry")}
          </button>
        </div>
      </div>
    );
  }
  if (runtime.setupRequired) {
    return <SetupPage stage={runtime.setupStage ?? "database"} onConfigured={check} />;
  }
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RuntimeProvider
          desktop={runtime.desktop}
          dataDir={runtime.dataDir}
          logDir={runtime.logDir}
        >
          <AuthProvider>
            <BrowserRouter>
              <App />
            </BrowserRouter>
          </AuthProvider>
        </RuntimeProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
