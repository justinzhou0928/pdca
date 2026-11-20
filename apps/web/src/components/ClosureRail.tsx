import { Link } from "react-router-dom";
import { useQuery } from "@tanstack/react-query";
import dayjs from "dayjs";
import { api } from "../api/client";

const REASON_TEXT: Record<string, string> = {
  overdue: "已过期",
  noLog: "无执行记录",
};

export function ClosureRail() {
  const query = useQuery({ queryKey: ["dashboard", "closure"], queryFn: api.closure });

  if (query.isPending) {
    return (
      <aside className="rail" aria-label="本周闭环">
        <p className="rail__note">正在汇总本周闭环。</p>
      </aside>
    );
  }

  if (query.isError) {
    return (
      <aside className="rail" aria-label="本周闭环">
        <p className="rail__note">闭环数据加载失败：{query.error.message}</p>
      </aside>
    );
  }

  const data = query.data;
  const achievement =
    data.week.reviews === 0
      ? "无"
      : `${Math.round((data.week.achieved / data.week.reviews) * 100)}%`;

  return (
    <aside className="rail" aria-label="本周闭环">
      <header className="rail__head">
        <h2 className="rail__title">本周闭环</h2>
        <span className="rail__range">
          {dayjs(data.period.from).format("MM.DD")} - {dayjs(data.period.to).format("MM.DD")}
        </span>
      </header>

      <div className="closure-stats">
        <div className="closure-stat">
          <span className="closure-stat__value">{data.week.planned}</span>
          <span className="closure-stat__label">新增计划</span>
        </div>
        <div className="closure-stat">
          <span className="closure-stat__value">{data.week.logs}</span>
          <span className="closure-stat__label">执行记录</span>
        </div>
        <div className="closure-stat">
          <span className="closure-stat__value">{data.week.reviews}</span>
          <span className="closure-stat__label">复盘</span>
        </div>
        <div className="closure-stat">
          <span className="closure-stat__value">{achievement}</span>
          <span className="closure-stat__label">达成</span>
        </div>
      </div>

      <section className="rail-block">
        <header className="rail-block__head">
          <h3 className="rail-block__title">待收口</h3>
          <span className="rail-block__count">
            {String(data.needsCloseCount).padStart(2, "0")}
          </span>
        </header>

        {data.needsClose.length === 0 ? (
          <p className="rail-block__empty">进行中的事项都已复盘或有记录。</p>
        ) : (
          data.needsClose.map((entry) => (
            <Link
              key={entry.item.id}
              to={`/items/${entry.item.id}`}
              className={
                entry.reasons.includes("overdue")
                  ? "rail-item rail-item--late"
                  : "rail-item"
              }
            >
              <span className="rail-item__title">{entry.item.title}</span>
              <span className="rail-item__meta">
                {entry.reasons.map((reason) => REASON_TEXT[reason]).join(" · ")}
              </span>
            </Link>
          ))
        )}
      </section>

      <section className="rail-block">
        <header className="rail-block__head">
          <h3 className="rail-block__title">改进项</h3>
          <span className="rail-block__count">
            {String(data.openActionCount).padStart(2, "0")}
          </span>
        </header>

        {data.openActions.length === 0 ? (
          <p className="rail-block__empty">没有待转化的改进项。</p>
        ) : (
          data.openActions.map((action) => (
            <Link
              key={action.id}
              to={`/items/${action.itemId}`}
              className="rail-item rail-item--action"
            >
              <span className="rail-item__title">{action.content}</span>
              <span className="rail-item__meta">来自 {action.itemTitle}</span>
            </Link>
          ))
        )}
      </section>

      <p className="rail__note">复盘里写下的下一步，会沉淀到这里，成为下一轮计划的来源。</p>
    </aside>
  );
}
