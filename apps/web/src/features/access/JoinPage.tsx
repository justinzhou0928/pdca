import { useEffect, useRef, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import { ApiError, projectsApi } from "../../api/client";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { Loading } from "../../lib/ui";

/** Accepts a one-time project invite for the signed-in user, then opens that project. */
export function JoinPage() {
  const [searchParams] = useSearchParams();
  const token = searchParams.get("token")?.trim() ?? "";
  const navigate = useNavigate();
  const toast = useToast();
  const { refreshProjects, selectProject } = useProject();
  const attempted = useRef<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!token) {
      setError("邀请链接不完整");
      return;
    }
    if (attempted.current === token) return;
    attempted.current = token;
    let active = true;
    void (async () => {
      try {
        const result = await projectsApi.acceptInvite(token);
        await refreshProjects();
        selectProject(result.project.id);
        toast.showToast(`已加入项目：${result.project.name}`);
        navigate("/today", { replace: true });
      } catch (cause) {
        if (active) {
          setError(cause instanceof ApiError ? cause.message : "接受邀请失败，请重试");
        }
      }
    })();
    return () => {
      active = false;
    };
  }, [navigate, refreshProjects, selectProject, toast, token]);

  if (!error) return <Loading />;

  return (
    <div className="page">
      <div className="card empty-panel">
        <strong>无法接受邀请</strong>
        <p>{error}</p>
        <p className="form-hint">请确认链接完整且未过期，或让项目所有者重新生成邀请链接。</p>
        <div style={{ marginTop: 14 }}>
          <Link className="btn btn--primary" to="/today">
            返回工作台
          </Link>
        </div>
      </div>
    </div>
  );
}
