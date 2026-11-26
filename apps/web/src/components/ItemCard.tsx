import { Link } from "react-router-dom";
import type { Item } from "@pdca/shared";
import { formatDue } from "../lib/format";
import { STATUS_TEXT } from "../lib/labels";

interface ItemCardProps {
  item: Item;
  onStart?: (id: number) => void;
  starting?: boolean;
  showStatus?: boolean;
  showArchived?: boolean;
}

export function ItemCard({
  item,
  onStart,
  starting = false,
  showStatus = false,
  showArchived = false,
}: ItemCardProps) {
  const due = formatDue(item.dueAt);
  const canStart = item.status === "plan" && item.archivedAt === null;

  return (
    <article className="row">
      <div className="row__body">
        <Link to={`/items/${item.id}`} className="row__title">
          {item.title}
        </Link>

        {item.goal && <p className="row__goal">{item.goal}</p>}

        <div className="row__meta">
          <span className={due.overdue ? "due due--late" : "due"}>{due.text}</span>
          {item.priority === 1 && !due.overdue && <span className="flag">高优先级</span>}
          {showStatus && (
            <span className="row__status">{STATUS_TEXT[item.status]}</span>
          )}
          {showArchived && item.archivedAt !== null && (
            <span className="row__status">已归档</span>
          )}
          {item.tags.length > 0 && (
            <span className="tags">{item.tags.map((tag) => `#${tag}`).join("  ")}</span>
          )}
        </div>
      </div>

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
    </article>
  );
}
