import { useEffect, useRef, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { useTranslation } from "react-i18next";
import { remindersApi } from "../api/client";
import { formatDateTime } from "../lib/format";
import { useProject } from "../lib/project";
import { useRuntime } from "../lib/runtime";

const SEEN_KEY = "pdca.notified-reminders";

function readSeen(): Record<string, boolean> {
  try {
    return JSON.parse(window.sessionStorage.getItem(SEEN_KEY) ?? "{}") as Record<string, boolean>;
  } catch {
    return {};
  }
}

/** Desktop-only bridge from due in-app reminders to the OS notification center. */
export function DesktopReminderNotifier() {
  const { desktop } = useRuntime();
  if (!desktop) return null;
  return <DesktopReminderNotifierInner />;
}

function DesktopReminderNotifierInner() {
  const { t } = useTranslation();
  const { currentProject } = useProject();
  const projectId = currentProject?.id;
  const itemsQuery = useQuery({
    queryKey: ["reminders", projectId],
    queryFn: () => remindersApi.listDue(projectId!),
    enabled: Boolean(projectId),
    refetchInterval: 60_000,
  });
  const permission = useRef<boolean | null>(null);
  const busy = useRef(false);
  const rerun = useRef(false);
  const [tick, setTick] = useState(0);
  const items = itemsQuery.data?.items;

  useEffect(() => {
    void tick;
    if (!items || items.length === 0) return;
    if (busy.current) {
      rerun.current = true;
      return;
    }
    busy.current = true;
    void (async () => {
      try {
        const plugin = await import("@tauri-apps/plugin-notification");
        let granted = permission.current;
        if (granted === null) {
          granted = await plugin.isPermissionGranted();
          if (!granted) granted = (await plugin.requestPermission()) === "granted";
          permission.current = granted;
        }
        if (!granted) return;
        const seen = readSeen();
        let changed = false;
        for (const item of items) {
          const key = `${item.id}:${item.remindAt}`;
          if (seen[key]) continue;
          seen[key] = true;
          changed = true;
          try {
            plugin.sendNotification({
              title: t("notification.title"),
              body: t("notification.body", {
                title: item.title,
                due: item.dueAt ? formatDateTime(item.dueAt) : t("reminders.noDueDate"),
              }),
            });
          } catch {
            seen[key] = false;
          }
        }
        if (changed) {
          try {
            window.sessionStorage.setItem(SEEN_KEY, JSON.stringify(seen));
          } catch {
            // Storage may be unavailable; in-memory query state still prevents duplicate sends.
          }
        }
      } catch {
        // The desktop bridge is optional; in-app reminders remain available.
      } finally {
        busy.current = false;
        if (rerun.current) {
          rerun.current = false;
          setTick((value) => value + 1);
        }
      }
    })();
  }, [items, t, tick]);

  return null;
}
