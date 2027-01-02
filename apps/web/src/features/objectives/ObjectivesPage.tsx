import { useEffect, useMemo, useState } from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { useTranslation } from "react-i18next";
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
  { value: "active", label: "objectives.lens.active" },
  { value: "caution", label: "objectives.lens.caution" },
  { value: "closed", label: "objectives.lens.closed" },
  { value: "all", label: "objectives.lens.all" },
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
  const { t } = useTranslation();
  const { currentProject, can } = useProject();
  const queryClient = useQueryClient();
  const toast = useToast();
  const [searchParams, setSearchParams] = useSearchParams();
  const q = (searchParams.get("q") ?? "").trim().toLowerCase();
  useEffect(() => {
    if (q) setLens("all");
  }, [q]);
  const [lens, setLens] = useState<Lens>("active");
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
        message={t("objectives.page.loadFailed", { message: query.error.message })}
        onRetry={() => void query.refetch()}
      />
    );
  }

  return (
    <div className="page">
      <PageHero
        icon="target"
        eyebrow={t("objectives.hero.eyebrow")}
        title={t("objectives.hero.title")}
        subtitle={t("objectives.page.subtitle")}
        actions={
          can("objective:create") ? (
            <button className="btn btn--primary" type="button" onClick={() => setCreating(true)}>
              <Icon name="plus" /> {t("objectives.page.create")}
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
            {t(option.label)} <b>{counts[option.value]}</b>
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
            {t("objectives.page.filter.search", { query: q })}
          </button>
        )}
        <span className="filter-note">
          <Icon name="bell" /> {t("objectives.page.waiting", { count: waiting })}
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
          <strong>
            {all.length === 0
              ? t("objectives.page.empty.title")
              : t("objectives.page.emptyFiltered.title")}
          </strong>
          {all.length === 0
            ? t("objectives.page.empty.body")
            : t("objectives.page.emptyFiltered.body")}
        </div>
      )}

      {creating && (
        <ObjectiveDialog
          onClose={() => setCreating(false)}
          onSaved={() => {
            setCreating(false);
            if (currentProject) void invalidateProjectViews(queryClient, currentProject.id);
            toast.showToast(t("objectives.page.created"));
          }}
        />
      )}
    </div>
  );
}
