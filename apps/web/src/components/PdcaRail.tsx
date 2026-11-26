import { Link, NavLink, useLocation } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import { api } from "../api/client";
import { useAuth } from "../lib/auth";
import { WheelMark } from "./WheelMark";

interface StageBlockProps {
  to: string;
  letter: string;
  en: string;
  cn: string;
  desc: string;
  linkTo: string;
  linkText: string;
  count: number | null;
  countLabel: string;
}

function StageBlock({
  to,
  letter,
  en,
  cn,
  desc,
  linkTo,
  linkText,
  count,
  countLabel,
}: StageBlockProps) {
  return (
    <li className="pdca__item">
      <NavLink
        to={to}
        className={({ isActive }) =>
          isActive ? "pdca-stage pdca-stage--on" : "pdca-stage"
        }
      >
        <span className="pdca-stage__letter" aria-hidden="true">
          {letter}
        </span>
        <span className="pdca-stage__body">
          <span className="pdca-stage__en">{en}</span>
          <span className="pdca-stage__cn">{cn}</span>
          <span className="pdca-stage__desc">{desc}</span>
        </span>
      </NavLink>

      <div className="pdca-stage__foot">
        <Link to={linkTo} className="pdca-stage__link">
          {linkText}
        </Link>
        <span className="pdca-stage__count">
          {count === null ? "—" : count} {countLabel}
        </span>
      </div>
    </li>
  );
}

/**
 * 戴明环主轴：Plan / Do / Check / Act 四段各对应一类真实工作。
 */
export function PdcaRail() {
  const { user } = useAuth();
  const location = useLocation();
  const stageIndex = ["/plan", "/do", "/check", "/act"].findIndex((path) =>
    location.pathname.startsWith(path),
  );
  const stages = useQuery({
    queryKey: ["dashboard", "stages"],
    queryFn: api.stages,
  });

  const counts = stages.data;
  const plan = counts ? counts.plan : null;
  const doing = counts ? counts.doing : null;
  const reviewable = counts ? counts.reviewable : null;
  const openActions = counts ? counts.actionsOpen : null;

  return (
    <nav className="nav pdca" aria-label="PDCA 戴明环">
      <header className="pdca__head">
        <WheelMark active={stageIndex} size={44} />
        <div className="pdca__ident">
          <span className="pdca__mark">PDCA</span>
          <span className="pdca__sub">戴明环工作台</span>
        </div>
      </header>

      <ol className="pdca__wheel">
        <StageBlock
          to="/plan"
          letter="P"
          en="PLAN"
          cn="计划"
          desc="写清楚下一轮要做什么、做到什么程度"
          linkTo="/plan"
          linkText="计划中事项"
          count={plan}
          countLabel="条"
        />
        <StageBlock
          to="/do"
          letter="D"
          en="DO"
          cn="执行"
          desc="只推进已经开始的事，边做边留记录"
          linkTo="/do"
          linkText="执行中事项"
          count={doing}
          countLabel="条执行中"
        />
        <StageBlock
          to="/check"
          letter="C"
          en="CHECK"
          cn="检查"
          desc="对照预期结果检查，写清偏差与原因"
          linkTo="/check"
          linkText="检查队列"
          count={reviewable}
          countLabel="条待检查"
        />
        <StageBlock
          to="/act"
          letter="A"
          en="ACT"
          cn="改进"
          desc="把偏差沉淀成改进项，再变回下一轮计划"
          linkTo="/act"
          linkText="改进项"
          count={openActions}
          countLabel="条待转化"
        />
      </ol>

      <div className="pdca__tools">
        <Link to="/today" className="pdca__tool">
          今日总览
        </Link>
        <Link to="/items" className="pdca__tool">
          全部事项
        </Link>
        {user?.role === "admin" && (
          <Link to="/admin/users" className="pdca__tool">
            账号
          </Link>
        )}
      </div>

      <p className="pdca__note">
        改进项回到计划，一轮才走完。
      </p>
    </nav>
  );
}
