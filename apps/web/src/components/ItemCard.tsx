import { useState } from "react";
import { Link } from "react-router-dom";
import dayjs from "dayjs";
import type { Item } from "@pdca/shared";
import { formatDue } from "../lib/format";
import { STATUS_TEXT } from "../lib/labels";

interface ItemCardProps {
  item: Item;
  onStart?: (id: number) => void;
  starting?: boolean;
  showCheck?: boolean;
  showLog?: boolean;
  onEditDue?: (id: number, dueAt: number | null) => void;
  onTag?: (tag: string) => void;
  showStatus?: boolean;
  showArchived?: boolean;
}

function DuePill({
  item,
  onEditDue,
}: {
  item: Item;
  onEditDue?: (id: number, dueAt: number | null) => void;
}) {
  const due = formatDue(item.dueAt);
  const [editing, setEditing] = useState(false);
  const className = due.overdue ? "due due-btn due--late" : "due due-btn";

  if (!onEditDue || item.archivedAt !== null || item.status === "done") {
    return <span className={due.overdue ? "due due--late" : "due"}>{due.text}</span>;
  }

  if (editing) {
    return (
      <input
        className="due-editor"
        type="date"
        autoFocus
        aria-label="修改截止日期"
        defaultValue={item.dueAt === null ? "" : dayjs(item.dueAt).format("YYYY-MM-DD")}
        onChange={(event) => {
          const value = event.target.value;
          onEditDue(item.id, value ? dayjs(value).endOf("day").valueOf() : null);
          setEditing(false);
        }}
        onBlur={() => setEditing(false)}
        onKeyDown={(event) => {
          if (event.key === "Escape") setEditing(false);
        }}
      />
    );
  }

  return (
    <button
      type="button"
      className={className}
      title="修改截止日期"
      onClick={() => setEditing(true)}
    >
      {due.text}
    </button>
  );
}

export function ItemCard({
  item,
  onStart,
  starting = false,
  showCheck = false,
  showLog = false,
  onEditDue,
  onTag,
  showStatus = false,
  showArchived = false,
}: ItemCardProps) {
  const canStart = item.status === "plan" && item.archivedAt === null;
  const canAct = item.archivedAt === null && item.status === "doing";

  return (
    <article className="row">
      <span className={`row__dot row__dot--${item.status}`} aria-hidden="true" />
      <div className="row__body">
        <div className="row__line">
          <Link to={`/items/${item.id}`} className="row__title">
            {item.title}
          </Link>
          {showStatus && (
            <span className={`row__status row__status--${item.status}`}>
              {STATUS_TEXT[item.status]}
            </span>
          )}
          {showArchived && item.archivedAt !== null && (
            <span className="row__status">已归档</span>
          )}
        </div>

        {item.goal && <p className="row__goal">{item.goal}</p>}

        <div className="row__meta">
          <DuePill item={item} onEditDue={onEditDue} />
          {item.priority === 1 && (!item.dueAt || !formatDue(item.dueAt).overdue) && (
            <span className="flag">高优先级</span>
          )}
          {item.tags.length > 0 && (
            <span className="tags">
              {item.tags.map((tag) =>
                onTag ? (
                  <button
                    key={tag}
                    type="button"
                    className="tag-btn"
                    onClick={() => onTag(tag)}
                    title={`只看 #${tag}`}
                  >
                    #{tag}
                  </button>
                ) : (
                  <span key={tag}>#{tag}</span>
                ),
              )}
            </span>
          )}
        </div>
      </div>

      <div className="row__actions">
        {onStart && canStart && (
          <button
            type="button"
            className="btn btn--line btn--sm"
            onClick={() => onStart(item.id)}
            disabled={starting}
          >
            {starting ? "启动中" : "开始"}
          </button>
        )}
        {showCheck && canAct && (
          <Link to={`/items/${item.id}#check`} className="btn btn--line btn--sm">
            去检查
          </Link>
        )}
        {showLog && canAct && (
          <Link to={`/items/${item.id}#log`} className="btn btn--text">
            记录
          </Link>
        )}
      </div>
    </article>
  );
}
