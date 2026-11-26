import { Link, NavLink, useLocation, useSearchParams } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";

/**
 * 任务中心导航：今日 / 全部事项 / 改进项三个主面，
 * P·D·C 降级为事项页的"阶段透镜"（筛选），A 是跨任务的改进池。
 * 戴明环签名元素保留在顶部，随当前透镜点亮对应弧段。
 */
export function PdcaRail() {
  const { user } = useAuth();
  const location = useLocation();
  const [searchParams] = useSearchParams();
  const stages = useQuery({
    queryKey: ["dashboard", "stages"],
    queryFn: api.stages,
  });

  const counts = stages.data;
  const stage = location.pathname === "/items" ? searchParams.get("stage") : null;
  const wheelActive =
    stage === "plan" ? 0 : stage === "doing" ? 1 : stage === "check" ? 2 : location.pathname === "/act" ? 3 : -1;

  const lensClass = (value: string): string =>
    stage === value ? "pdca-lens pdca-lens--on" : "pdca-lens";

  return (
    <nav className="nav pdca" aria-label="主导航">
      <header className="pdca__head">
        <WheelMark active={wheelActive} size={44} />
        <div className="pdca__ident">
          <span className="pdca__mark">PDCA</span>
          <span className="pdca__sub">戴明环工作台</span>
        </div>
      </header>

      <div className="pdca__nav">
        <NavLink to="/today" className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}>
          今日总览
        </NavLink>
        <NavLink to="/items" className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}>
          全部事项
        </NavLink>
        <NavLink to="/act" className={({ isActive }) => (isActive ? "pdca-nav pdca-nav--on" : "pdca-nav")}>
          改进项
        </NavLink>
      </div>

      <div className="pdca__lenses">
        <span className="pdca__lenses-title">阶段透镜</span>
        <Link to="/items?stage=plan" className={lensClass("plan")}>
          <span className="pdca-lens__letter">P</span>
          <span className="pdca-lens__label">计划中</span>
          <span className="pdca-lens__count">{counts ? counts.plan : "—"}</span>
        </Link>
        <Link to="/items?stage=doing" className={lensClass("doing")}>
          <span className="pdca-lens__letter">D</span>
          <span className="pdca-lens__label">执行中</span>
          <span className="pdca-lens__count">{counts ? counts.doing : "—"}</span>
        </Link>
        <Link to="/items?stage=check" className={lensClass("check")}>
          <span className="pdca-lens__letter">C</span>
          <span className="pdca-lens__label">该检查了</span>
          <span className="pdca-lens__count">{counts ? counts.reviewable : "—"}</span>
        </Link>
      </div>

      <div className="pdca__tools">
        <Link to="/weekly" className="pdca__tool">
          本周回顾
        </Link>
        {user?.role === "admin" && (
          <Link to="/admin/users" className="pdca__tool">
            账号
          </Link>
        )}
      </div>

      <p className="pdca__note">
        一个任务走完 P→D→C→A 一轮；改进项回到计划，环才闭合。
      </p>
    </nav>
  );
}
