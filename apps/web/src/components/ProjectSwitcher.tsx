import { useState } from "react";
import { useProject } from "../lib/project";
import { Icon } from "../lib/ui";

export function ProjectSwitcher({
  onNew,
  onSettings,
}: {
  onNew: () => void;
  onSettings: () => void;
}) {
  const { projects, currentProject, selectProject } = useProject();
  const [open, setOpen] = useState(false);

  function choose(id: string): void {
    setOpen(false);
    if (id !== currentProject?.id) selectProject(id);
  }

  return (
    <div className="project-switch-wrap">
      <button
        className="project-switch"
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((value) => !value)}
      >
        <span className="project-tile">{currentProject?.name.slice(0, 1) || "项"}</span>
        <span className="project-switch__copy">
          <strong>{currentProject?.name ?? "选择项目"}</strong>
          <small>{currentProject?.role === "viewer" ? "只读成员" : "项目工作台"}</small>
        </span>
        <Icon name="chevron-down" className="project-switch__chevron" />
      </button>

      {open && (
        <>
          <div className="sidebar-scrim" onClick={() => setOpen(false)} />
          <div className="project-menu" role="menu">
            <div className="project-menu__caption">切换项目</div>
            {projects.map((project) => (
              <button
                key={project.id}
                className={`project-menu__item${project.id === currentProject?.id ? " is-active" : ""}`}
                type="button"
                role="menuitem"
                onClick={() => choose(project.id)}
              >
                <span className="project-menu__dot" />
                <span>{project.name}</span>
                {project.id === currentProject?.id && <Icon name="check" />}
              </button>
            ))}
            <div className="project-menu__divider" />
            <button
              className="project-menu__item"
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onNew();
              }}
            >
              <Icon name="plus" />
              <span>新建项目</span>
            </button>
            <button
              className="project-menu__item"
              type="button"
              role="menuitem"
              disabled={!currentProject}
              onClick={() => {
                setOpen(false);
                onSettings();
              }}
            >
              <Icon name="settings" />
              <span>项目设置</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
