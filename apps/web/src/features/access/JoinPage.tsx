import { useCallback, useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
import type { ProjectDetail } from "@pdca/shared";
import { ApiError, projectsApi } from "../../api/client";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Loading } from "../../lib/ui";

/** Accepts a one-time project invite for the signed-in user, then opens that project. */
export function JoinPage() {
  const { t } = useTranslation();
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshProjects, selectProject } = useProject();
  const [error, setError] = useState<string | null>(null);
  const requestRef = useRef(0);
  const accepted = useRef<{ token: string; promise: Promise<ProjectDetail> } | null>(null);
  const callbacks = useRef({ refreshProjects, selectProject, navigate, toast });

  useEffect(() => {
    callbacks.current = { refreshProjects, selectProject, navigate, toast };
  });

  const start = useCallback(async () => {
    if (!token) {
      setError(t("join.incomplete"));
      return;
    }
    const requestId = requestRef.current + 1;
    requestRef.current = requestId;
    setError(null);
    try {
      // 一次性令牌只能消费一次：StrictMode 双执行、回调变化或“接受成功但刷新列表失败”后的
      // 重试都复用同一个请求，只有真正失败时才清除以便再次尝试。
      let pending = accepted.current;
      if (!pending || pending.token !== token) {
        const request = projectsApi.acceptInvite(token);
        pending = { token, promise: request };
        accepted.current = pending;
        void request.catch(() => {
          if (accepted.current === pending) accepted.current = null;
        });
      }
      const project = await pending.promise;
      await callbacks.current.refreshProjects();
      if (requestRef.current !== requestId) return;
      callbacks.current.selectProject(project.project.id);
      callbacks.current.toast.showToast(t("join.joined", { name: project.project.name }));
      callbacks.current.navigate("/today", { replace: true });
    } catch (cause) {
      if (requestRef.current === requestId) {
        setError(cause instanceof ApiError ? cause.message : t("join.failed"));
      }
    }
  }, [t, token]);

  useEffect(() => {
    void start();
    return () => {
      requestRef.current += 1;
    };
  }, [start]);

  if (!error) return <Loading />;

  return (
    <div className="page">
      <div className="card empty-panel">
        <strong>{t("join.title")}</strong>
        <p>{error}</p>
        <p className="form-hint">{t("join.hint")}</p>
        <div style={{ marginTop: 14, display: "flex", gap: 8 }}>
          <button className="btn" type="button" onClick={() => void start()}>
            {t("common.retry")}
          </button>
          <Link className="btn btn--primary" to="/today">
            {t("join.back")}
          </Link>
        </div>
      </div>
    </div>
  );
}
