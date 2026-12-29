/** Supported interface locales. Language, content language and business timezone are independent. */
export const SUPPORTED_LOCALES = ["zh-CN", "en"] as const;

export type SupportedLocale = (typeof SUPPORTED_LOCALES)[number];

export const DEFAULT_LOCALE: SupportedLocale = "en";
export const LOCALE_STORAGE_KEY = "pdca.locale";

export function isSupportedLocale(value: unknown): value is SupportedLocale {
  return value === "zh-CN" || value === "en";
}

/** Map browser language tags to a supported locale without assuming a primary language. */
export function normalizeLocale(value: string | null | undefined): SupportedLocale | null {
  if (!value) return null;
  const tag = value.trim().toLowerCase().replace(/_/g, "-");
  if (tag === "zh" || tag.startsWith("zh-")) return "zh-CN";
  if (tag === "en" || tag.startsWith("en-")) return "en";
  return null;
}

/** First matching supported locale in a preference list, or null when none match. */
export function matchLocale(values: readonly string[]): SupportedLocale | null {
  for (const value of values) {
    const match = normalizeLocale(value);
    if (match) return match;
  }
  return null;
}
