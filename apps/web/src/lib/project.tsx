import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from "react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { can, type Capability, type ProjectSummary } from "@pdca/shared";
import { projectsApi, setCurrentProjectId } from "../api/client";

const CURRENT_PROJECT_KEY = "pdca.project.id";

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
  const [storedId, setStoredId] = useState<string | null>(() => localStorage.getItem(CURRENT_PROJECT_KEY));
  const projectsQuery = useQuery({
    queryKey: ["projects"],
    queryFn: projectsApi.list,
  });

  const projects = projectsQuery.data ?? [];
  const currentProject =
    projects.find((project) => project.id === storedId) ?? projects[0] ?? null;

  // The API client reads this module value synchronously. Keep it in step with the render
  // that is about to mount project-scoped queries.
  setCurrentProjectId(currentProject?.id ?? null);

  useEffect(() => {
    if (!currentProject) return;
    if (storedId !== currentProject.id) setStoredId(currentProject.id);
    localStorage.setItem(CURRENT_PROJECT_KEY, currentProject.id);
  }, [currentProject, storedId]);

  const selectProject = useCallback(
    (projectId: string) => {
      setCurrentProjectId(projectId);
      setStoredId(projectId);
      localStorage.setItem(CURRENT_PROJECT_KEY, projectId);
      // Queries are project-id scoped; remove stale inactive project caches on switch.
      void queryClient.removeQueries({
        predicate: (query) => query.queryKey[0] !== "projects" && query.queryKey.length > 0,
      });
    },
    [queryClient],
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
    [projects, currentProject, projectsQuery.isPending, projectsQuery.isError, projectsQuery.error, selectProject, refreshProjects],
  );

  return <ProjectContext.Provider value={value}>{children}</ProjectContext.Provider>;
}

export function useProject(): ProjectContextValue {
  const value = useContext(ProjectContext);
  if (!value) throw new Error("useProject 必须在 ProjectProvider 内使用");
  return value;
}
