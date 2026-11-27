import { useEffect, useState } from "react";

/** 输入防抖：搜索框每次击键都请求会让列表抖动，也会给后端制造无谓压力。 */
export function useDebouncedValue<T>(value: T, delay = 300): T {
  const [debounced, setDebounced] = useState(value);

  useEffect(() => {
    const timer = window.setTimeout(() => setDebounced(value), delay);
    return () => window.clearTimeout(timer);
  }, [value, delay]);

  return debounced;
}