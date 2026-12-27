import { useAuth } from "./lib/auth";
import { ProjectProvider } from "./lib/project";
import { Shell } from "./Shell";
import { LoginPage } from "./features/access/LoginPage";

export default function App() {
  const { status } = useAuth();
  if (status === "loading") return <div className="boot">正在载入…</div>;
  if (status === "anon") return <LoginPage />;
  return (
    <ProjectProvider>
      <Shell />
    </ProjectProvider>
  );
}
