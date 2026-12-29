import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import { ApiError, transfersApi } from "../../api/client";
import { useAuth } from "../../lib/auth";
import { formatDateTime } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Icon } from "../../lib/ui";

/** 目标账号登录后确认一次性所有权转移链接。 */
export function TransferPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { refreshProjects, selectProject } = useProject();
  const token = searchParams.get("token")?.trim() ?? "";
  const projectName = searchParams.get("project")?.trim();
  const targetAccount =
    searchParams.get("account")?.trim() || user?.email || t("transfer.defaultAccount");
  const expiresValue = Number(searchParams.get("expires"));
  const expiresAt = Number.isFinite(expiresValue) && expiresValue > 0 ? expiresValue : null;
  const [error, setError] = useState<string | null>(token ? null : t("transfer.incomplete"));
  const [busy, setBusy] = useState(false);
  const expired = expiresAt !== null && expiresAt <= Date.now();

  async function confirm(): Promise<void> {
    if (!token || busy || expired) return;
    if (expiresAt !== null && expiresAt <= Date.now()) {
      setError(t("transfer.expired"));
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await transfersApi.accept(token);
      await refreshProjects().catch(() => undefined);
      selectProject(result.projectId);
      toast.showToast(
        t("transfer.accepted", { projectName: projectName ?? t("transfer.defaultProject") }),
      );
      navigate("/today", { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : t("transfer.failed"));
    } finally {
      setBusy(false);
    }
  }

  const displayError = expired ? t("transfer.expired") : error;

  return (
    <div className="page">
      <div className="card empty-panel transfer-card">
        <div className="transfer-card__icon">
          <Icon name="target" />
        </div>
        <div className="eyebrow">{t("transfer.eyebrow")}</div>
        <h1>
          {projectName ? t("transfer.titleProject", { projectName }) : t("transfer.titleDefault")}
        </h1>
        <p>{t("transfer.body")}</p>
        <div className="transfer-summary">
          <div>
            <span>{t("transfer.project")}</span>
            <strong>{projectName ?? t("transfer.defaultProject")}</strong>
          </div>
          <div>
            <span>{t("transfer.account")}</span>
            <strong>{targetAccount}</strong>
          </div>
          <div>
            <span>{t("transfer.expires")}</span>
            <strong>{expiresAt ? formatDateTime(expiresAt) : t("transfer.expiresFallback")}</strong>
          </div>
        </div>
        {displayError && (
          <div className="alert" role="alert">
            {displayError}
          </div>
        )}
        <div className="transfer-actions">
          <Link className="btn btn--ghost" to="/today">
            {t("transfer.decline")}
          </Link>
          <button
            className="btn btn--primary"
            type="button"
            disabled={!token || busy || expired}
            onClick={() => void confirm()}
          >
            <Icon name="check" /> {busy ? t("transfer.confirming") : t("transfer.confirm")}
          </button>
        </div>
        <p className="form-hint">{t("transfer.hint", { account: targetAccount })}</p>
      </div>
    </div>
  );
}
