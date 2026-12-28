import { useAuth } from "./lib/auth";
import { ProjectProvider } from "./lib/project";
import { Shell } from "./Shell";
import { LoginPage } from "./features/access/LoginPage";
import { ErrorPanel } from "./lib/ui";

export default function App() {
  const { status, error, refresh } = useAuth();
  if (status === "loading") return <div className="boot">正在载入…</div>;
  if (status === "error") {
    return (
      <div className="boot">
        <ErrorPanel
          message={`登录状态检查失败：${error ?? "认证服务暂时不可用"}`}
          onRetry={() => void refresh()}
        />
      </div>
    );
  }
  if (status === "anonymous") return <LoginPage />;
  return (
    <ProjectProvider>
      <Shell />
    </ProjectProvider>
  );
}
