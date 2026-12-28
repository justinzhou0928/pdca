import { useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import type { ObjectiveSummary } from "@pdca/shared";
import { objectivesApi } from "../../api/client";
import { invalidateProjectViews } from "../../lib/cache";
import { useProject } from "../../lib/project";
import { useToast } from "../../lib/toast";
import { ErrorPanel, Icon, Loading } from "../../lib/ui";
import { PageHero } from "../../components/PageHero";
import { ObjectiveCard } from "./ObjectiveCard";
import { ObjectiveDialog } from "./ObjectiveDialog";

type Lens = "all" | "active" | "caution" | "closed";

const LENSES: Array<{ value: Lens; label: string }> = [
  { value: "all", label: "全部" },
  { value: "active", label: "进行中" },
  { value: "caution", label: "需要关注" },
  { value: "closed", label: "已关闭" },
];

function matchesLens(objective: ObjectiveSummary, lens: Lens): boolean {
  if (lens === "active") {
    return ["on_track", "caution", "off_track"].includes(objective.status);
  }
  if (lens === "caution") return objective.status === "caution" || objective.status === "off_track";
  if (lens === "closed") return objective.status === "achieved" || objective.status === "cancelled";
  return true;
}

export function ObjectivesPage() {
  const { currentProject, can } = useProject();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();
  const [lens, setLens] = useState<Lens>("all");
  const [creating, setCreating] = useState(false);

  const query = useQuery({
    queryKey: ["objectives", currentProject?.id],
    queryFn: () => objectivesApi.list(currentProject!.id),
    enabled: Boolean(currentProject),
  });

  const all = query.data ?? [];
  const counts = useMemo(
    () => ({
      all: all.length,
      active: all.filter((item) => matchesLens(item, "active")).length,
      caution: all.filter((item) => matchesLens(item, "caution")).length,
      closed: all.filter((item) => matchesLens(item, "closed")).length,
    }),
    [all],
  );
  const visible = all.filter((objective) => {
    if (!matchesLens(objective, lens)) return false;
    if (!q) return true;
    return `${objective.title}\n${objective.description ?? ""}\n${objective.successCriteria}`
      .toLowerCase()
      .includes(q);
  });
  const waiting = all.filter(
    (objective) =>
      ["on_track", "caution", "off_track"].includes(objective.status) &&
      objective.nextCheckAt !== null &&
      objective.nextCheckAt <= Date.now() + 7 * 86_400_000,
  ).length;

  if (query.isPending) return <Loading />;
  if (query.isError) {
    return (
      <ErrorPanel
        message={`目标加载失败：${query.error.message}`}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <div className="page">
      <PageHero
        icon="target"
        eyebrow="目标 · Objectives"
        title="我们要达成什么"
        subtitle="先对齐结果，再把工作拆成任务；用检查决定下一步，而不是把进度留给猜测。"
        actions={
          can("objective:create") ? (
            <button className="btn btn--primary" type="button" onClick={() => setCreating(true)}>
              <Icon name="plus" /> 新建目标
            </button>
          ) : undefined
        }
      />

      <div className="filter-bar">
        {LENSES.map((option) => (
          <button
            key={option.value}
            className={`filter-chip${lens === option.value ? " is-active" : ""}`}
            type="button"
            onClick={() => setLens(option.value)}
          >
            {option.label} <b>{counts[option.value]}</b>
          </button>
        ))}
        {q && (
          <button
            className="filter-chip"
            type="button"
            onClick={() => {
              const next = new URLSearchParams(searchParams);
              next.delete("q");
              setSearchParams(next);
            }}
          >
            搜索：{q}
          </button>
        )}
        <span className="filter-note">
          <Icon name="bell" /> {waiting} 个目标等待检查
        </span>
      </div>

      {visible.length > 0 ? (
        <div className="objective-grid">
          {visible.map((objective) => (
            <ObjectiveCard key={objective.id} objective={objective} />
          ))}
        </div>
      ) : (
        <div className="card empty-panel">
          <strong>{all.length === 0 ? "还没有目标" : "没有符合条件的目标"}</strong>
          {all.length === 0
            ? "先定义一个要达成的结果。它将成为任务、检查和复盘的中心。"
            : "换一个筛选条件，或者清除搜索再试。"}
        </div>
      )}

      {creating && (
        <ObjectiveDialog
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            if (currentProject) void invalidateProjectViews(queryClient, currentProject.id);
            toast.showToast("目标已创建");
          }}
        />
      )}
    </div>
  );
}
