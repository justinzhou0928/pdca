import type { Item } from "@pdca/shared";
import { ItemCard } from "./ItemCard";

interface ItemGroupProps {
  title: string;
  tone?: "default" | "alert" | "quiet";
  items: Item[];
  emptyText: string;
  onStart?: (id: number) => void;
  startingId?: number | null;
  showStatus?: boolean;
}

export function ItemGroup({
  title,
  tone = "default",
  items,
  emptyText,
  onStart,
  startingId,
  showStatus = false,
}: ItemGroupProps) {
  return (
    <section className={tone === "alert" ? "section section--alert" : "section"}>
      <header className="section__head">
        <h2 className="section__title">{title}</h2>
        <span className="section__count">{String(items.length).padStart(2, "0")}</span>
      </header>

      {items.length === 0 ? (
        <p className="section__empty">{emptyText}</p>
      ) : (
        <div>
          {items.map((item) => (
            <ItemCard
              key={item.id}
              item={item}
              onStart={onStart}
              starting={startingId === item.id}
              showStatus={showStatus}
            />
          ))}
        </div>
      )}
    </section>
  );
}