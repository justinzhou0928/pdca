import * as DropdownMenu from "@radix-ui/react-dropdown-menu";
import { useProject } from "../lib/project";
import { Icon } from "../lib/ui";

export function ProjectSwitcher({
  onNew,
  onSettings,
  onAfterSelect,
}: {
  onNew: () => void;
  onSettings: () => void;
  onAfterSelect?: () => void;
}) {
  const { projects, currentProject, selectProject, can } = useProject();

  function choose(id: string): void {
    if (id !== currentProject?.id) selectProject(id);
    onAfterSelect?.();
  }

  // 用共享能力矩阵判断只读身份，避免自己猜角色。
  const readOnly = Boolean(currentProject) && !can("work_item:create");

  return (
    <div className="project-switch-wrap">
      <DropdownMenu.Root modal={false}>
        <DropdownMenu.Trigger asChild>
          <button
            className="project-switch"
            type="button"
            aria-label={currentProject ? `当前项目：${currentProject.name}，切换项目` : "选择项目"}
          >
            <span className="project-tile">{currentProject?.name.slice(0, 1) || "项"}</span>
            <span className="project-switch__copy">
              <strong>{currentProject?.name ?? "选择项目"}</strong>
              <small>{readOnly ? "只读成员" : "项目工作台"}</small>
            </span>
            <Icon name="chevron-down" className="project-switch__chevron" />
          </button>
        </DropdownMenu.Trigger>

        <DropdownMenu.Portal>
          <DropdownMenu.Content
            className="project-menu"
            align="start"
            sideOffset={6}
            collisionPadding={8}
          >
            <DropdownMenu.Label className="project-menu__caption">切换项目</DropdownMenu.Label>
            {projects.map((project) => (
              <DropdownMenu.Item
                key={project.id}
                className={`project-menu__item${project.id === currentProject?.id ? " is-active" : ""}`}
                onSelect={() => choose(project.id)}
              >
                <span className="project-menu__dot" />
                <span>{project.name}</span>
                {project.id === currentProject?.id && <Icon name="check" />}
              </DropdownMenu.Item>
            ))}
            <DropdownMenu.Separator className="project-menu__divider" />
            <DropdownMenu.Item className="project-menu__item" onSelect={onNew}>
              <Icon name="plus" />
              <span>新建项目</span>
            </DropdownMenu.Item>
            <DropdownMenu.Item
              className="project-menu__item"
              disabled={!currentProject}
              onSelect={onSettings}
            >
              <Icon name="settings" />
              <span>项目设置</span>
            </DropdownMenu.Item>
          </DropdownMenu.Content>
        </DropdownMenu.Portal>
      </DropdownMenu.Root>
    </div>
  );
}
