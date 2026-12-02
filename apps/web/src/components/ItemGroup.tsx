import type { Item } from "@pdca/shared";
import { ItemCard } from "./ItemCard";

interface ItemGroupProps {
  title: string;
  tone?: "default" | "alert" | "quiet";
  items: Item[];
  emptyText: string;
  onStart?: (id: number) => void;
  startingId?: number | null;
  showCheck?: boolean;
  showLog?: boolean;
  onEditDue?: (id: number, dueAt: number | null) => void;
  onTag?: (tag: string) => void;
  showStatus?: boolean;
  /** 队列面板里为空的组直接隐藏，减少空行。 */
  hideEmpty?: boolean;
}

export function ItemGroup({
  title,
  tone = "default",
  items,
  emptyText,
  onStart,
  startingId,
  showCheck = false,
  showLog = false,
  onEditDue,
  onTag,
  showStatus = false,
  hideEmpty = false,
}: ItemGroupProps) {
  if (hideEmpty && items.length === 0) return null;

  return (
    <section className={tone === "alert" ? "section section--alert" : "section"}>
      <header className="section__head">
        <h2 className="section__title">{title}</h2>
        <span className="section__count">{String(items.length).padStart(2, "0")}</span>
      </header>

      {items.length === 0 ? (
        <p className="section__empty">{emptyText}</p>
      ) : (
        <div className="section__rows">
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onStart={onStart}
              starting={startingId === item.id}
              showCheck={showCheck}
              showLog={showLog}
              onEditDue={onEditDue}
              onTag={onTag}
              showStatus={showStatus}
            />
          ))}
        </div>
      )}
    </section>
  );
}