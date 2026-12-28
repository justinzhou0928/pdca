import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, transfersApi } from "../../api/client";
import { useAuth } from "../../lib/auth";
import { formatDateTime } from "../../lib/format";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Icon } from "../../lib/ui";

/** 目标账号登录后确认一次性所有权转移链接。 */
export function TransferPage() {
  const [searchParams] = useSearchParams();
  const navigate = useNavigate();
  const toast = useToast();
  const { user } = useAuth();
  const { refreshProjects, selectProject } = useProject();
  const token = searchParams.get("token")?.trim() ?? "";
  const projectName = searchParams.get("project")?.trim() || "待转移项目";
  const targetAccount = searchParams.get("account")?.trim() || user?.email || "当前登录账号";
  const expiresValue = Number(searchParams.get("expires"));
  const expiresAt = Number.isFinite(expiresValue) && expiresValue > 0 ? expiresValue : null;
  const [error, setError] = useState<string | null>(token ? null : "所有权转移确认链接不完整");
  const [busy, setBusy] = useState(false);
  const expired = expiresAt !== null && expiresAt <= Date.now();

  async function confirm(): Promise<void> {
    if (!token || busy || expired) return;
    if (expiresAt !== null && expiresAt <= Date.now()) {
      setError("确认链接已过期，请联系管理员重新生成");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      const result = await transfersApi.accept(token);
      await refreshProjects().catch(() => undefined);
      selectProject(result.projectId);
      toast.showToast(`已接管项目：${projectName}`);
      navigate("/today", { replace: true });
    } catch (cause) {
      setError(cause instanceof ApiError ? cause.message : "确认转移失败，请检查网络后重试");
    } finally {
      setBusy(false);
    }
  }

  const displayError = expired ? "确认链接已过期，请联系管理员重新生成" : error;

  return (
    <div className="page">
      <div className="card empty-panel transfer-card">
        <div className="transfer-card__icon">
          <Icon name="target" />
        </div>
        <div className="eyebrow">项目所有权转移 · OWNERSHIP</div>
        <h1>
          {projectName === "待转移项目" ? "确认项目所有权转移" : `确认接管项目「${projectName}」`}
        </h1>
        <p>管理员邀请将项目所有权转移给你当前登录的账号。只有目标账号本人确认后才会生效。</p>
        <div className="transfer-summary">
          <div>
            <span>项目</span>
            <strong>{projectName}</strong>
          </div>
          <div>
            <span>目标账号</span>
            <strong>{targetAccount}</strong>
          </div>
          <div>
            <span>确认有效期</span>
            <strong>{expiresAt ? formatDateTime(expiresAt) : "以服务端校验为准"}</strong>
          </div>
        </div>
        {displayError && (
          <div className="alert" role="alert">
            {displayError}
          </div>
        )}
        <div className="transfer-actions">
          <Link className="btn btn--ghost" to="/today">
            暂不确认，返回工作台
          </Link>
          <button
            className="btn btn--primary"
            type="button"
            disabled={!token || busy || expired}
            onClick={() => void confirm()}
          >
            <Icon name="check" /> {busy ? "确认中…" : "确认接受所有权转移"}
          </button>
        </div>
        <p className="form-hint">
          链接 24 小时内有效且只能使用一次。确认后你将成为项目所有者，原所有者保留为可编辑成员。
          如果当前登录的不是目标账号，请先退出后换用 {targetAccount} 登录。
        </p>
      </div>
    </div>
  );
}
