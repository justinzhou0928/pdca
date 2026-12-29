import { useTranslation } from "react-i18next";
import { useAuth } from "./lib/auth";
import { ProjectProvider } from "./lib/project";
import { Shell } from "./Shell";
import { LoginPage } from "./features/access/LoginPage";
import { ErrorPanel } from "./lib/ui";

export default function App() {
  const { t } = useTranslation();
  const { status, error, refresh } = useAuth();
  if (status === "loading") return <div className="boot">{t("common.loading")}</div>;
  if (status === "error") {
    return (
      <div className="boot">
        <ErrorPanel
          message={t("boot.authError", {
            message: error ?? t("errors.authServiceUnavailable"),
          })}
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
