import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import type { RuntimeStatus } from "@pdca/shared";
import App from "./App";
import { getRuntimeStatus } from "./api/runtime";
import { SetupPage } from "./features/access/SetupPage";
import { AuthProvider } from "./lib/auth";
import { RuntimeProvider } from "./lib/runtime";
import { ToastProvider } from "./lib/toast";
import "./styles.css";

dayjs.locale("zh-cn");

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
if (!root) throw new Error("缺少 #root 挂载点");

function Root() {
  const [runtime, setRuntime] = useState<RuntimeStatus | null>(null);
  const [error, setError] = useState<string | null>(null);

  function check(): void {
    setRuntime(null);
    setError(null);
    void getRuntimeStatus()
      .then(setRuntime)
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "无法连接服务");
      });
  }

  useEffect(check, []);

  if (!runtime && !error) return <div className="boot">正在检查运行环境…</div>;
  if (!runtime) {
    return (
      <div className="boot">
        <div className="card empty-panel">
          <strong>无法连接服务</strong>
          <p>{error}</p>
          <button className="btn btn--primary" type="button" onClick={check}>
            重试
          </button>
        </div>
      </div>
    );
  }
  if (runtime.setupRequired) {
    return (
      <SetupPage
        stage={runtime.setupStage ?? "database"}
        onConfigured={check}
      />
    );
  }
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <RuntimeProvider desktop={runtime.desktop}>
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
