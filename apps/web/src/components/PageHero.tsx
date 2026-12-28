import type { ReactNode } from "react";
import { Icon } from "../lib/ui";

interface PageHeroProps {
  icon: string;
  eyebrow?: ReactNode;
  title: ReactNode;
  subtitle?: ReactNode;
  beforeTitle?: ReactNode;
  meta?: ReactNode;
  actions?: ReactNode;
  variant?: "today" | "detail";
}

/**
 * Shared page header: brand-tinted icon tile, gradient kicker and a clear title.
 * List pages use it as the main page heading; Today compresses it into a compact hero.
 */
export function PageHero({
  icon,
  eyebrow,
  title,
  subtitle,
  beforeTitle,
  meta,
  actions,
  variant,
}: PageHeroProps) {
  return (
    <header className={`page-hero${variant ? ` page-hero--${variant}` : ""}`}>
      <div className="page-hero__main">
        <span className="page-hero__icon" aria-hidden="true">
          <Icon name={icon} />
        </span>
        <div className="page-hero__copy">
          {eyebrow ? (
            <div className="page-hero__kicker">
              <span className="eyebrow">{eyebrow}</span>
            </div>
          ) : null}
          {beforeTitle}
          <h1>{title}</h1>
          {subtitle ? <p className="page-subtitle">{subtitle}</p> : null}
        </div>
      </div>
      {meta || actions ? (
        <div className="page-hero__side">
          {meta ? <div className="page-hero__meta">{meta}</div> : null}
          {actions ? <div className="heading-actions page-hero__actions">{actions}</div> : null}
        </div>
      ) : null}
    </header>
  );
}
