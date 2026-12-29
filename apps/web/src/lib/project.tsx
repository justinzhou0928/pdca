import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { useLocation, useNavigate } from "react-router-dom";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { can, type Capability, type ProjectSummary } from "@pdca/shared";
import { projectsApi } from "../api/client";
import { removeProjectScopedQueries } from "./cache";
import { safeProjectRouteAfterSwitch } from "./project-route";

interface ProjectContextValue {
  projects: ProjectSummary[];
  currentProject: ProjectSummary | null;
  isLoading: boolean;
  error: string | null;
  selectProject: (projectId: string) => void;
  refreshProjects: () => Promise<void>;
  can: (capability: Capability) => boolean;
}

const ProjectContext = createContext<ProjectContextValue | null>(null);

export function ProjectProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const location = useLocation();
  const navigate = useNavigate();
  const [selectedProjectId, setSelectedProjectId] = useState<string | null>(() =>
    localStorage.getItem("pdca.project.id"),
  );
  const previousProjectIdRef = useRef<string | null>(null);
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: projectsApi.list,
  });

  const projects = projectsQuery.data ?? [];
  const currentProject =
    projects.find((project) => project.id === selectedProjectId) ?? projects[0] ?? null;

  useEffect(() => {
    if (currentProject) localStorage.setItem("pdca.project.id", currentProject.id);
  }, [currentProject]);

  // A selected project can disappear without an explicit switch (archived/removed elsewhere).
  // Treat that fallback like a project switch so stale detail routes and caches are cleared.
  const currentProjectId = currentProject?.id ?? null;
  useEffect(() => {
    const previous = previousProjectIdRef.current;
    previousProjectIdRef.current = currentProjectId;
    if (previous === null || previous === currentProjectId) return;
    removeProjectScopedQueries(queryClient);
    const safeRoute = safeProjectRouteAfterSwitch(location.pathname);
    if (safeRoute) navigate(safeRoute, { replace: true });
  }, [currentProjectId, location.pathname, navigate, queryClient]);

  const selectProject = useCallback(
    (projectId: string) => {
      if (projectId === currentProject?.id) return;
      setSelectedProjectId(projectId);
      // 只清理项目作用域缓存，保留 projects / admin 等全局缓存。
      removeProjectScopedQueries(queryClient);
      const safeRoute = safeProjectRouteAfterSwitch(location.pathname);
      if (safeRoute) navigate(safeRoute, { replace: true });
    },
    [currentProject?.id, location.pathname, navigate, queryClient],
  );

  const refreshProjects = useCallback(async () => {
    await projectsQuery.refetch();
  }, [projectsQuery]);

  const value = useMemo<ProjectContextValue>(
    () => ({
      projects,
      currentProject,
      isLoading: projectsQuery.isPending,
      error: projectsQuery.isError ? projectsQuery.error.message : null,
      selectProject,
      refreshProjects,
      can: (capability) => (currentProject ? can(currentProject.role, capability) : false),
    }),
    [
      projects,
      currentProject,
      projectsQuery.isPending,
      projectsQuery.isError,
      projectsQuery.error,
      selectProject,
      refreshProjects,
    ],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject must be used inside ProjectProvider");
  return value;
}
