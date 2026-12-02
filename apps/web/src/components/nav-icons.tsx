/** 侧栏与顶栏共用的线性图标，避免引入图标库。 */
export type NavIconName =
  | "today"
  | "items"
  | "act"
  | "weekly"
  | "export"
  | "users"
  | "collapse";

export function NavIcon({ name, size = 15 }: { name: NavIconName; size?: number }) {
  const common = {
    width: size,
    height: size,
    viewBox: "0 0 16 16",
    fill: "none",
    stroke: "currentColor",
    strokeWidth: 1.4,
    strokeLinecap: "round" as const,
    strokeLinejoin: "round" as const,
    "aria-hidden": true,
  };

  switch (name) {
    case "today":
      return (
        <svg {...common}>
          <rect x="2.5" y="3.5" width="11" height="10" rx="2" />
          <path d="M2.5 6.5h11M5.5 2.5v2M10.5 2.5v2" />
          <path d="M5.5 9.5h2M5.5 11.5h4" />
        </svg>
      );
    case "items":
      return (
        <svg {...common}>
          <path d="M3 4.5h10M3 8h10M3 11.5h7" />
          <circle cx="1.4" cy="4.5" r="0.6" fill="currentColor" stroke="none" />
          <circle cx="1.4" cy="8" r="0.6" fill="currentColor" stroke="none" />
          <circle cx="1.4" cy="11.5" r="0.6" fill="currentColor" stroke="none" />
        </svg>
      );
    case "act":
      return (
        <svg {...common}>
          <path d="M8 2.5v3.2M8 10.3v3.2M2.5 8h3.2M10.3 8h3.2" />
          <path d="M4.2 4.2 6 6M10 10l1.8 1.8M11.8 4.2 10 6M6 10l-1.8 1.8" />
        </svg>
      );
    case "weekly":
      return (
        <svg {...common}>
          <path d="M2.5 12.5V7M6 12.5V3.5M9.5 12.5V8.5M13 12.5V5.5" />
        </svg>
      );
    case "export":
      return (
        <svg {...common}>
          <path d="M8 2.5v7M5.2 6.7 8 9.5l2.8-2.8M2.8 12.5h10.4" />
        </svg>
      );
    case "users":
      return (
        <svg {...common}>
          <circle cx="6" cy="5.5" r="2.3" />
          <path d="M2 13c0-2.2 1.8-3.6 4-3.6s4 1.4 4 3.6" />
          <path d="M11 4.2a2 2 0 0 1 0 3.6M12 9.6c1.2.5 2 1.6 2 3.4" />
        </svg>
      );
    case "collapse":
      return (
        <svg {...common}>
          <path d="M9.5 4 5.5 8l4 4M3 2.5v11" />
        </svg>
      );
  }
}