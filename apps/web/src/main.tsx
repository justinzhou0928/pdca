import React, { useEffect, useState } from "react";
import ReactDOM from "react-dom/client";
import { BrowserRouter } from "react-router-dom";
import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import dayjs from "dayjs";
import "dayjs/locale/zh-cn";
import App from "./App";
import { getSetupStatus } from "./api/setup";
import { SetupPage } from "./features/access/SetupPage";
import { AuthProvider } from "./lib/auth";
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
  const [state, setState] = useState<"loading" | "required" | "ready" | "error">("loading");
  const [error, setError] = useState<string | null>(null);

  function check(): void {
    setState("loading");
    setError(null);
    void getSetupStatus()
      .then((status) => setState(status.setupRequired ? "required" : "ready"))
      .catch((cause: unknown) => {
        setError(cause instanceof Error ? cause.message : "无法连接服务");
        setState("error");
      });
  }

  useEffect(check, []);

  if (state === "loading") return <div className="boot">正在检查运行环境…</div>;
  if (state === "error") {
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
  if (state === "required") return <SetupPage onConfigured={() => setState("ready")} />;
  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <AuthProvider>
          <BrowserRouter>
            <App />
          </BrowserRouter>
        </AuthProvider>
      </ToastProvider>
    </QueryClientProvider>
  );
}

ReactDOM.createRoot(root).render(
  <React.StrictMode>
    <Root />
  </React.StrictMode>,
);
